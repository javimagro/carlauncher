param(
    [Parameter(Mandatory=$true)][string]$Dependencies,
    [string]$Ndk = "$env:LOCALAPPDATA/Android/Sdk/ndk/28.2.13676358",
    [string]$Sysroot = "$env:TEMP/bmw-knob-gcc7",
    [string]$BuildDirectory = "$env:TEMP/bmw-nds-reader-$PID"
)
$ErrorActionPreference = 'Stop'
$sqlite = Join-Path $Dependencies 'sqlite-amalgamation-3500400'
$zstd = Join-Path $Dependencies 'zstd-1.5.7/lib'
$llvm = Join-Path $Ndk 'toolchains/llvm/prebuilt/windows-x86_64/bin'
$linuxHeaders = Join-Path $Ndk 'toolchains/llvm/prebuilt/windows-x86_64/sysroot/usr/include'
$reader = Join-Path $PSScriptRoot 'nds-read.c'
$gnuLib = Join-Path $Sysroot 'lib/x86_64-linux-gnu'
$gnuCrt = Join-Path $Sysroot 'usr/lib/x86_64-linux-gnu'
$destination = Join-Path $PSScriptRoot '../../native/javi-carlab/bin/nds-read'
New-Item -ItemType Directory -Force -Path $BuildDirectory | Out-Null
$parts = @(
    "$zstd/common/debug.c", "$zstd/common/entropy_common.c", "$zstd/common/error_private.c",
    "$zstd/common/fse_decompress.c", "$zstd/common/xxhash.c", "$zstd/common/zstd_common.c",
    "$zstd/decompress/huf_decompress.c", "$zstd/decompress/zstd_ddict.c",
    "$zstd/decompress/zstd_decompress.c", "$zstd/decompress/zstd_decompress_block.c"
)
$buildFlags = @(
    '--target=x86_64-linux-gnu', "--sysroot=$Sysroot", '-std=c11', '-O2', '-fPIE',
    '-fstack-protector-strong', '-ffunction-sections', '-fdata-sections', '-D_GNU_SOURCE',
    '-D_FILE_OFFSET_BITS=64', '-DSQLITE_THREADSAFE=0', '-DSQLITE_OMIT_LOAD_EXTENSION',
    '-DSQLITE_TEMP_STORE=3', '-DZSTD_DISABLE_ASM', '-DZSTD_LEGACY_SUPPORT=0', '-I', $sqlite, '-I', $zstd,
    '-idirafter', $linuxHeaders, '-idirafter', "$linuxHeaders/x86_64-linux-android"
)
$objects = foreach ($source in @($reader, "$sqlite/sqlite3.c") + $parts) {
    $object = Join-Path $BuildDirectory ([IO.Path]::GetFileNameWithoutExtension($source) + '.o')
    $warnings = @(if ($source -eq $reader) { '-Wall','-Wextra','-Werror' } else { '-w' })
    & "$llvm/clang.exe" @buildFlags @warnings -c $source -o $object
    if ($LASTEXITCODE) { throw "No se pudo compilar $source" }
    $object
}
$binary = Join-Path $BuildDirectory 'nds-read'
$link = @(
    '-pie', '-m', 'elf_x86_64', '--dynamic-linker=/lib/ld-linux-x86-64.so.2',
    '--gc-sections', '-z', 'relro', '-z', 'now', '-z', 'noexecstack', '--build-id=sha1', '-o', $binary,
    "$gnuCrt/Scrt1.o", "$gnuCrt/crti.o"
) + $objects + @("$gnuLib/libc-2.27.so", "$gnuLib/libm-2.27.so", "$gnuCrt/libc_nonshared.a", "$gnuCrt/crtn.o")
& "$llvm/ld.lld.exe" @link
if ($LASTEXITCODE) { throw 'No se pudo enlazar el lector NDS' }
$report = & "$llvm/llvm-readelf.exe" -h -l -d --version-info $binary
$metadata = $report -join [Environment]::NewLine
if ($LASTEXITCODE -or $metadata -notmatch 'Advanced Micro Devices X86-64' -or
    $metadata -notmatch '/lib/ld-linux-x86-64.so.2') { throw 'Formato ELF inesperado' }
$versions = [regex]::Matches($metadata, 'GLIBC_(\d+\.\d+)') | ForEach-Object { [version]$_.Groups[1].Value }
if (!$versions -or ($versions | Where-Object { $_ -gt [version]'2.27' })) { throw 'GLIBC no compatible' }
Copy-Item -LiteralPath $binary -Destination $destination -Force
$report | Set-Content -LiteralPath (Join-Path $BuildDirectory 'ELF.txt') -Encoding ascii
Get-FileHash -LiteralPath $reader,$destination -Algorithm SHA256
