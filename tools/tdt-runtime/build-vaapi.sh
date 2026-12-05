#!/bin/sh
# Ubuntu 18.04 glibc. Only the FFmpeg executable is distributed.
set -eu
out="$PWD/tdt-gpu-build"
mkdir -p "$out"
work=$(mktemp -d)
cd "$work"
apt-get update -qq
apt-get install -qy --no-install-recommends build-essential pkg-config libdrm-dev \
    autoconf automake libtool ca-certificates curl
curl -fsSL --retry 3 https://codeload.github.com/intel/libva/tar.gz/refs/tags/1.8.3 -o libva.tar.gz
echo '5ac4b0156c39cbca78913ebc0ff823b1abd5faa41121204c0707d62c27f07285  libva.tar.gz' | sha256sum -c -
tar -xf libva.tar.gz
cd libva-1.8.3
autoreconf -fi
./configure --prefix=/usr/local --disable-x11 --disable-glx --disable-egl --disable-wayland --disable-docs
make -j "$(nproc)" && make install
ldconfig
cd "$work"
curl -fsSL --retry 3 https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/refs/tags/n9.0.2 -o ffmpeg.tar.gz
echo '6e374ed621e48faa40639307dff48ba6fe574a509977956d2cce9669b7cc27e9  ffmpeg.tar.gz' | sha256sum -c -
tar -xf ffmpeg.tar.gz
cd FFmpeg-n9.0.2
# Configure executes its test programs; Ubuntu's loader lives in /lib64.
test -e /lib/ld-linux-x86-64.so.2 || ln -s /lib64/ld-linux-x86-64.so.2 /lib/ld-linux-x86-64.so.2
./configure --arch=x86_64 --cpu=generic --disable-everything --disable-autodetect \
    --disable-network --disable-doc --disable-debug --disable-ffplay --disable-ffprobe \
    --disable-avdevice --disable-x86asm --enable-version3 --enable-vaapi \
    --enable-protocol=pipe --enable-demuxer=mpegts --enable-parser=h264 \
    --enable-decoder=h264 --enable-hwaccel=h264_vaapi --enable-muxer=rawvideo \
    --enable-encoder=rawvideo --enable-filter=fps,scale_vaapi,hwdownload,format,pad \
    --extra-ldflags='-Wl,--dynamic-linker=/lib/ld-linux-x86-64.so.2 -Wl,-z,now' || { tail -60 ffbuild/config.log; exit 1; }
make -j "$(nproc)" ffmpeg
install -m755 ffmpeg "$out/tdt-vaapi"
readelf -h ffmpeg | grep 'Advanced Micro Devices X86-64'
readelf -lW ffmpeg | grep '/lib/ld-linux-x86-64.so.2'
readelf -d ffmpeg | grep 'libva.so.1]'
readelf -d ffmpeg | grep 'libva-drm.so.1]'
if readelf -d ffmpeg | grep -E 'libva(-drm)?.so.2|RPATH|RUNPATH'; then exit 1; fi
latest=$(readelf --version-info ffmpeg | grep -oE 'GLIBC_[0-9.]+' | sort -Vu | tail -1 | cut -d_ -f2)
test "$(printf '%s\n' "$latest" 2.27 | sort -V | tail -1)" = '2.27'
./ffmpeg -hide_banner -hwaccels | grep -Fx vaapi
./ffmpeg -hide_banner -filters | grep ' scale_vaapi '
./ffmpeg -hide_banner -demuxers | grep ' mpegts '
sha256sum "$out/tdt-vaapi"
