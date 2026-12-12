"""Exercise the actual packaged Linux x86-64 helper against a synthetic ALSA ring."""
import os
from pathlib import Path
import re
import select
import subprocess
import sys
import tempfile


def check(command, directory):
    sample = bytes((pos * 37 + 11) % 256 for pos in range(192000))
    for scenario in ("slots", "xrun", "avail-xrun", "full", "stale", "no-api", "clock", "no-delay"):
        library = directory / ("optional" if scenario == "no-api" else "normal")
        received = directory / (scenario + ".pcm")
        clock = scenario in ("clock", "no-delay", "no-api")
        env = dict(os.environ, LD_LIBRARY_PATH=str(library), PCM_TEST_OUTPUT=str(received),
                   BMWLAUNCHER_TDT_PCM_CLOCK="1" if clock else "0", BMWLAUNCHER_TDT_PCM_DIAG="1")
        result = subprocess.run([*command, scenario], input=sample, capture_output=True,
                                env=env, cwd=library, timeout=8)
        stalled = scenario in ("full", "stale")
        assert result.returncode == (8 if stalled else 0), (scenario, result.stderr)
        lines = result.stdout.splitlines()
        assert lines[0] == b"ready", scenario
        reports = [line.split() for line in lines if line.startswith(b"alsa ")]
        assert reports and all(len(row) == 6 for row in reports), scenario
        times = [int(row[-1]) for row in reports]
        assert times == sorted(times) and times[0] >= 0, scenario
        _, frames, eagain, recoveries, state, _ = reports[-1]
        assert int(frames) == (0 if stalled else 48000) and int(state) == 3, scenario
        assert int(recoveries) == int(scenario in ("xrun", "avail-xrun")), scenario
        if stalled:
            assert int(eagain) >= 100, scenario
        lines = [line for line in lines if not line.startswith(b"alsa ")]
        if scenario == "clock":
            previous = 0
            for line in lines[1:]:
                tag, accepted, delay = line.split()
                accepted = int(accepted)
                assert tag == b"pcm" and delay == b"512", line
                assert previous + 2400 <= accepted <= previous + 3424, line
                previous = accepted
            assert 45000 <= previous <= 48000, previous
        else:
            assert len(lines) == 1, scenario
        assert received.read_bytes() == (b"" if stalled else sample), scenario
        counts = re.search(rb"fixture: writes=(\d+) recoveries=(\d+)", result.stderr)
        assert counts, (scenario, result.stderr)
        assert b"fixture: drop" not in result.stderr, scenario
        writes, recoveries = map(int, counts.groups())
        assert recoveries == int(scenario in ("xrun", "avail-xrun")), scenario
        if stalled:
            assert 100 <= writes <= 200 and b"stall=" in result.stderr, (scenario, writes)
        print(scenario, "OK", flush=True)

    for scenario in ("cancel-idle", "cancel-blocked"):
        library = directory / "normal"
        received = directory / (scenario + ".pcm")
        env = dict(os.environ, LD_LIBRARY_PATH=str(library), PCM_TEST_OUTPUT=str(received))
        process = subprocess.Popen([*command, scenario], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, env=env, cwd=library)
        try:
            assert select.select([process.stdout], [], [], 5)[0], scenario
            assert process.stdout.readline() == b"ready\n", scenario
            if scenario == "cancel-blocked":
                process.stdin.write(sample[:3840])
                process.stdin.flush()
                assert select.select([process.stderr], [], [], 5)[0], scenario
                assert process.stderr.readline() == b"fixture: waiting\n", scenario
            # Keep stdin open until the child exits, so EOF cannot pass this by closing normally.
            process.terminate()
            assert process.wait(timeout=0.5) == 0, scenario
            stderr = process.stderr.read()
            assert re.search(rb"fixture: drop\nfixture: writes=\d+ recoveries=0\n", stderr), (scenario, stderr)
            assert received.read_bytes() == b"", scenario
            print(scenario, "OK", flush=True)
        finally:
            if process.poll() is None:
                process.kill()
            process.communicate()

    for scenario in ("capture-samples", "capture-empty"):
        library = directory / "normal"
        env = dict(os.environ, LD_LIBRARY_PATH=str(library), PCM_TEST_OUTPUT=str(directory / scenario),
                   BMWLAUNCHER_TDT_PCM_CLOCK="1", BMWLAUNCHER_TDT_PCM_DIAG="1")
        process = subprocess.Popen([*command, "--capture", scenario], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, env=env, cwd=library)
        try:
            if scenario == "capture-samples":
                pcm = bytearray()
                while len(pcm) < 1920:
                    assert select.select([process.stdout], [], [], 5)[0], scenario
                    part = os.read(process.stdout.fileno(), 1920 - len(pcm))
                    assert part, scenario
                    pcm.extend(part)
                assert pcm == sample[:1920], scenario
            else:
                assert select.select([process.stderr], [], [], 5)[0], scenario
                assert process.stderr.readline() == b"fixture: waiting\n", scenario
            process.terminate()
            assert process.wait(timeout=0.5) == 0, scenario
            remainder, stderr = process.communicate()
            if scenario == "capture-empty":
                assert remainder == b"", scenario
            expected = 1 if scenario == "capture-samples" else 0
            assert re.search(rb"fixture: drop\nfixture: writes=\d+ recoveries=%d\n" % expected, stderr), (scenario, stderr)
            print(scenario, "OK", flush=True)
        finally:
            if process.poll() is None:
                process.kill()
            process.communicate()


if __name__ == "__main__":
    binary = Path(sys.argv[1]).resolve(strict=True)
    fixture = Path(__file__).resolve().parent / "test" / "pcm-asound.c"
    with tempfile.TemporaryDirectory() as work:
        directory = Path(work)
        for name in ("normal", "optional"):
            library = directory / name
            library.mkdir()
            flags = ["-DNO_AVAIL"] if name == "optional" else []
            subprocess.run(["cc", "-std=c11", "-Wall", "-Wextra", "-Werror", "-fPIC", "-shared",
                            *flags, str(fixture), "-o", str(library / "libasound.so.2")], check=True)
        check(["/lib64/ld-linux-x86-64.so.2", str(binary)], directory)
