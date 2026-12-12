/* SPDX-License-Identifier: MIT */
#define _POSIX_C_SOURCE 200809L
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/signalfd.h>
#include <time.h>
#include <unistd.h>

typedef struct _snd_pcm snd_pcm_t;
typedef unsigned long pcm_frames;
typedef long pcm_result;

enum {
    playback = 0, capture = 1, open_nonblocking = 1, signed_le16 = 2, interleaved = 3,
    channels = 2, rate = 48000, frame_bytes = channels * 2,
    capture_rate = 24000, capture_frames = capture_rate / 50
};

static void report_alsa(unsigned long long accepted, unsigned long long waits,
                        unsigned long long recoveries, int state)
{
    struct timespec now;
    long long ms = clock_gettime(CLOCK_MONOTONIC, &now) == 0
        ? (long long)now.tv_sec * 1000 + now.tv_nsec / 1000000 : -1;
    printf("alsa %llu %llu %llu %d %lld\n", accepted, waits, recoveries, state, ms);
    fflush(stdout);
}

static int wait_pcm(struct pollfd *fds, nfds_t count, int timeout)
{
    int result;
    do { result = poll(fds, count, timeout); } while (result < 0 && errno == EINTR);
    return result;
}

static int capture_pcm(snd_pcm_t *pcm, pcm_result (*read_pcm)(snd_pcm_t *, void *, pcm_frames),
                       int (*recover)(snd_pcm_t *, int, int), int stop_fd)
{
    const int flags = fcntl(STDOUT_FILENO, F_GETFL);
    if (flags < 0 || fcntl(STDOUT_FILENO, F_SETFL, flags | O_NONBLOCK) < 0) return 6;
    struct pollfd output[] = {{stop_fd, POLLIN, 0}, {STDOUT_FILENO, POLLOUT, 0}};
    unsigned char bytes[capture_frames * 2];
    unsigned retries = 0;
    for (;;) {
        int wake = wait_pcm(output, 1, 0);
        if (wake != 0) return wake > 0 ? 0 : 6;
        pcm_result frames = read_pcm(pcm, bytes, capture_frames);
        if (frames <= 0) {
            if (frames && frames != -EAGAIN && recover(pcm, (int)frames, 1) < 0) return 7;
            if (++retries >= 400) return 8;
            wake = wait_pcm(output, 1, 10);
            if (wake != 0) return wake > 0 ? 0 : 6;
            continue;
        }
        if (frames > capture_frames) return 7;
        retries = 0;
        const size_t length = (size_t)frames * 2;
        for (size_t at = 0; at < length;) {
            if (wait_pcm(output, 2, -1) < 0) return 6;
            if (output[0].revents) return 0;
            if (output[1].revents & (POLLERR | POLLHUP | POLLNVAL)) return 6;
            ssize_t sent = write(STDOUT_FILENO, bytes + at, length - at);
            if (sent > 0) at += (size_t)sent;
            else if (!sent || (errno != EAGAIN && errno != EINTR)) return 6;
        }
    }
}

int main(int argc, char **argv)
{
    const int recording = argc > 1 && strcmp(argv[1], "--capture") == 0;
    if (argc != (recording ? 3 : 2) || !argv[recording ? 2 : 1][0]) return 2;
    // Keep cancellation readable even if an ALSA plugin starts other threads.
    sigset_t stop_signals;
    sigemptyset(&stop_signals);
    sigaddset(&stop_signals, SIGTERM);
    if (sigprocmask(SIG_BLOCK, &stop_signals, NULL) < 0 || signal(SIGPIPE, SIG_IGN) == SIG_ERR) return 3;
    const int stop_fd = signalfd(-1, &stop_signals, SFD_CLOEXEC);
    if (stop_fd < 0) return 3;
    struct pollfd input[] = {{stop_fd, POLLIN, 0}, {STDIN_FILENO, POLLIN, 0}};

    const char *clock_option = getenv("BMWLAUNCHER_TDT_PCM_CLOCK");
    int report_clock = clock_option && strcmp(clock_option, "1") == 0;
    const char *diag_option = getenv("BMWLAUNCHER_TDT_PCM_DIAG");
    int report_diag = diag_option && strcmp(diag_option, "1") == 0;
    void *alsa = dlopen("libasound.so.2", RTLD_NOW | RTLD_LOCAL);
    if (!alsa) return 3;

    int (*open_pcm)(snd_pcm_t **, const char *, int, int) = dlsym(alsa, "snd_pcm_open");
    int (*setup)(snd_pcm_t *, int, int, unsigned, unsigned, int, unsigned) = dlsym(alsa, "snd_pcm_set_params");
    int (*nonblock)(snd_pcm_t *, int) = dlsym(alsa, "snd_pcm_nonblock");
    int (*state_pcm)(snd_pcm_t *) = dlsym(alsa, "snd_pcm_state");
    pcm_result (*write_pcm)(snd_pcm_t *, const void *, pcm_frames) = dlsym(alsa, "snd_pcm_writei");
    pcm_result (*read_pcm)(snd_pcm_t *, void *, pcm_frames) = recording ? dlsym(alsa, "snd_pcm_readi") : NULL;
    pcm_result (*available_frames)(snd_pcm_t *) = dlsym(alsa, "snd_pcm_avail_update");
    int (*delay_pcm)(snd_pcm_t *, pcm_result *) = report_clock ? dlsym(alsa, "snd_pcm_delay") : NULL;
    int (*recover)(snd_pcm_t *, int, int) = dlsym(alsa, "snd_pcm_recover");
    int (*drop_pcm)(snd_pcm_t *) = dlsym(alsa, "snd_pcm_drop");
    int (*close_pcm)(snd_pcm_t *) = dlsym(alsa, "snd_pcm_close");
    if (!open_pcm || !setup || !recover || !close_pcm || (recording ? !read_pcm || !nonblock : !write_pcm)) return 3;

    snd_pcm_t *pcm = NULL;
    int error = open_pcm(&pcm, argv[recording ? 2 : 1], recording ? capture : playback,
                         recording ? open_nonblocking : 0);
    if (error < 0) {
        fprintf(stderr, "tdt-pcm: open=%d\n", error);
        return 4;
    }
    error = setup(pcm, signed_le16, interleaved, recording ? 1 : channels, recording ? capture_rate : rate, 1, 120000);
    if (error < 0) {
        fprintf(stderr, "tdt-pcm: format=%d\n", error);
        close_pcm(pcm);
        return 5;
    }
    // Keep PCM transfers interruptible once the device is configured.
    if (nonblock) {
        error = nonblock(pcm, 1);
        if (error < 0) {
            fprintf(stderr, "tdt-pcm: nonblock=%d\n", error);
            close_pcm(pcm);
            return 5;
        }
    }
    if (recording) {
        int status = capture_pcm(pcm, read_pcm, recover, stop_fd);
        if (drop_pcm) drop_pcm(pcm);
        close_pcm(pcm);
        dlclose(alsa);
        close(stop_fd);
        return status;
    }
    unsigned char bytes[4096];
    unsigned long long accepted = 0, last_report = 0;
    unsigned long long last_diag = 0, eagain = 0, recoveries = 0;
    size_t kept = 0;
    int status = 0, cancelled = 0;
    if (wait_pcm(input, 1, 0) > 0) cancelled = 1;
    else {
        puts("ready");
        fflush(stdout);
    }
    while (!cancelled) {
        if (wait_pcm(input, 2, -1) < 0) { status = 6; break; }
        if (input[0].revents) { cancelled = 1; break; }
        ssize_t got = read(STDIN_FILENO, bytes + kept, sizeof(bytes) - kept);
        if (got == 0) break;
        if (got < 0) {
            if (errno == EINTR) continue;
            status = 6;
            break;
        }

        size_t size = kept + (size_t)got;
        pcm_frames frames = size / frame_bytes;
        pcm_frames at = 0;
        unsigned retries = 0;
        while (at < frames) {
            pcm_result count = write_pcm(pcm, bytes + at * frame_bytes, frames - at);
            if (count == -EAGAIN) eagain++;
            if (count == -EAGAIN && available_frames) {
                // A nonblocking write can require more space than the current slot.
                // Try the reported part once. The ring can change before we write.
                pcm_result room = available_frames(pcm);
                if (room > 0 && (pcm_frames)room < frames - at) {
                    count = write_pcm(pcm, bytes + at * frame_bytes, (pcm_frames)room);
                    if (count == -EAGAIN) eagain++;
                }
                else if (room < 0)
                    count = room;
            }
            if (count > 0) {
                at += (pcm_frames)count;
                accepted += (pcm_frames)count;
                if (report_diag && accepted - last_diag >= rate / 2) {
                    report_alsa(accepted, eagain, recoveries, state_pcm ? state_pcm(pcm) : -1);
                    last_diag = accepted;
                }
                if (delay_pcm && accepted - last_report >= rate / 20) {
                    pcm_result delay;
                    last_report = accepted;
                    if (delay_pcm(pcm, &delay) == 0 && delay >= 0 && delay <= rate &&
                        (unsigned long long)delay <= accepted) {
                        printf("pcm %llu %ld\n", accepted, delay);
                        fflush(stdout);
                    }
                }
                retries = 0;
                continue;
            }
            if (count && count != -EAGAIN) {
                error = recover(pcm, (int)count, 1);
                if (error < 0) {
                    if (state_pcm) fprintf(stderr, "tdt-pcm: state=%d\n", state_pcm(pcm));
                    fprintf(stderr, "tdt-pcm: write=%ld\ntdt-pcm: recover=%d\n", count, error);
                    status = 7;
                    break;
                }
                recoveries++;
            }
            if (++retries >= 100) {
                if (state_pcm) fprintf(stderr, "tdt-pcm: state=%d\n", state_pcm(pcm));
                fprintf(stderr, "tdt-pcm: stall=%ld\n", count);
                status = 8;
                break;
            }
            int wake = wait_pcm(input, 1, 10);
            if (wake > 0) { cancelled = 1; break; }
            if (wake < 0) { status = 6; break; }
        }
        if (status || cancelled) break;
        kept = size % frame_bytes;
        for (size_t i = 0; i < kept; i++) bytes[i] = bytes[frames * frame_bytes + i];
    }
    if (cancelled && drop_pcm) drop_pcm(pcm);
    if (!cancelled && report_diag) report_alsa(accepted, eagain, recoveries, state_pcm ? state_pcm(pcm) : -1);
    close_pcm(pcm);
    dlclose(alsa);
    close(stop_fd);
    return status;
}
