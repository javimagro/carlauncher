/* Synthetic output for check-pcm.py. No audio device or ALSA headers needed. */
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static FILE *received;
static const char *scenario;
static unsigned writes, transfers;
static int recovered, recording;
static unsigned captured_bytes;
static const unsigned long slots[] = {256, 288, 384, 640, 672, 992, 1024};

int snd_pcm_open(void **pcm, const char *name, int direction, int flags)
{
    scenario = name;
    recording = strncmp(name, "capture-", 8) == 0;
    received = fopen(getenv("PCM_TEST_OUTPUT"), "wb");
    *pcm = received;
    return received && direction == recording && flags == (recording ? 1 : 0) ? 0 : -EINVAL;
}

int snd_pcm_set_params(void *pcm, int format, int access, unsigned channels,
                       unsigned rate, int resample, unsigned latency)
{
    return pcm && format == 2 && access == 3 && channels == (recording ? 1u : 2u) && rate == (recording ? 24000u : 48000u) &&
           resample == 1 && latency == 120000 ? 0 : -EINVAL;
}

int snd_pcm_nonblock(void *pcm, int mode) { return pcm && mode == 1 ? 0 : -EINVAL; }
int snd_pcm_state(void *pcm) { return pcm ? 3 : -EINVAL; }

static long room(void) { return (long)slots[transfers % (sizeof(slots) / sizeof(slots[0]))]; }

#ifndef NO_AVAIL
long snd_pcm_avail_update(void *pcm)
{
    (void)pcm;
    if (!strcmp(scenario, "full") || !strcmp(scenario, "cancel-blocked")) return 0;
    if (!strcmp(scenario, "avail-xrun") && !recovered) return -EPIPE;
    return room();
}

int snd_pcm_delay(void *pcm, long *delay)
{
    (void)pcm;
    if (!strcmp(scenario, "no-delay")) return -EIO;
    *delay = 512;
    return 0;
}
#endif

long snd_pcm_writei(void *pcm, const void *data, unsigned long frames)
{
    (void)pcm;
    ++writes;
    if (!strcmp(scenario, "cancel-blocked")) {
        if (writes == 1) fputs("fixture: waiting\n", stderr);
        return -EAGAIN;
    }
    if (!strcmp(scenario, "full") || !strcmp(scenario, "stale")) return -EAGAIN;
    if (!strcmp(scenario, "xrun") && !recovered) return -EPIPE;
    if (!strcmp(scenario, "avail-xrun") && !recovered) return -EAGAIN;
    if (!strcmp(scenario, "no-api")) {
        if (writes == 1) return -EAGAIN;
    } else if (frames > (unsigned long)room()) {
        return -EAGAIN;
    }
    /* Also return ordinary short writes to check the caller's byte offset. */
    unsigned long take = frames > 64 && transfers % 3 == 1 ? frames / 2 : frames;
    ++transfers;
    return fwrite(data, 4, take, received) == take ? (long)take : -EIO;
}

int snd_pcm_recover(void *pcm, int error, int quiet)
{
    if (pcm && quiet && error == -EPIPE) { recovered++; return 0; }
    return error;
}

long snd_pcm_readi(void *pcm, void *data, unsigned long frames)
{
    if (!pcm || !recording || frames != 480) return -EINVAL;
    if (writes++ == 0) {
        if (!strcmp(scenario, "capture-empty")) fputs("fixture: waiting\n", stderr);
        return -EAGAIN;
    }
    if (!strcmp(scenario, "capture-empty")) return -EAGAIN;
    if (!recovered) return -EPIPE;
    unsigned char *samples = data;
    const unsigned long count = 160;
    for (unsigned long i = 0; i < count * 2; i++) samples[i] = (unsigned char)(captured_bytes++ * 37 + 11);
    return (long)count;
}

int snd_pcm_close(void *pcm)
{
    (void)pcm;
    fprintf(stderr, "fixture: writes=%u recoveries=%d\n", writes, recovered);
    return fclose(received);
}

int snd_pcm_drop(void *pcm)
{
    if (!pcm) return -EINVAL;
    fputs("fixture: drop\n", stderr);
    return 0;
}
