/* SPDX-License-Identifier: MIT */
#define _FILE_OFFSET_BITS 64
#define _POSIX_C_SOURCE 200809L
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sqlite3.h>
#include <zstd.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#ifndef fseeko
#define fseeko _fseeki64
#define ftello _ftelli64
#endif
#endif

enum { PAGE = 65536, INDEX_AT = 200, MAX_TILES = 72, MAX_BYTES = 8 * 1024 * 1024 };

struct nds_file {
    sqlite3_file file;
    FILE *source;
    sqlite3_int64 length;
    uint32_t pages;
    uint32_t cached_page;
    unsigned reads;
    unsigned char *cached;
    unsigned char *compressed;
    ZSTD_DCtx *decoder;
};

static uint64_t be(const unsigned char *p, unsigned n) {
    uint64_t value = 0;
    while (n--) value = (value << 8) | *p++;
    return value;
}

static int read_at(struct nds_file *f, uint64_t offset, void *target, size_t count) {
    return offset <= (uint64_t)f->length && count <= (uint64_t)f->length - offset &&
        !fseeko(f->source, (sqlite3_int64)offset, SEEK_SET) && fread(target, 1, count, f->source) == count;
}

static int nds_page(struct nds_file *f, uint32_t page) {
    if (f->cached_page == page) return 1;
    if (++f->reads > 2048) return 0;
    f->cached_page = 0;
    unsigned char record[8];
    if (!read_at(f, INDEX_AT + (uint64_t)(page - 1) * 8, record, sizeof(record))) return 0;
    if (!be(record, 8) && page != 1) memset(f->cached, 0, PAGE);
    else {
        uint64_t offset = be(record, 5);
        size_t size = (size_t)(be(record + 5, 3) >> 7);
        if (offset < INDEX_AT + (uint64_t)f->pages * 8 || !size ||
            !read_at(f, offset, f->compressed, size + 6) ||
            be(f->compressed, 4) >> 1 != page) return 0;
        const unsigned char *frame = f->compressed + 6;
        if (ZSTD_findFrameCompressedSize(frame, size) != size ||
            ZSTD_decompressDCtx(f->decoder, f->cached, PAGE, frame, size) != PAGE) return 0;
    }
    f->cached_page = page;
    return 1;
}

static int nds_close(sqlite3_file *file) {
    struct nds_file *f = (struct nds_file *)file;
    ZSTD_freeDCtx(f->decoder);
    free(f->compressed);
    free(f->cached);
    if (f->source) fclose(f->source);
    return SQLITE_OK;
}

static int nds_read(sqlite3_file *file, void *destination, int bytes, sqlite3_int64 offset) {
    struct nds_file *f = (struct nds_file *)file;
    unsigned char *buffer = destination;
    sqlite3_int64 limit = (sqlite3_int64)f->pages * PAGE;
    if (offset < 0 || bytes < 0) return SQLITE_IOERR_READ;
    while (bytes > 0 && offset < limit) {
        int within = (int)(offset % PAGE);
        int copy = PAGE - within < bytes ? PAGE - within : bytes;
        if (!nds_page(f, (uint32_t)(offset / PAGE) + 1)) return SQLITE_IOERR_READ;
        memcpy(buffer, f->cached + within, (size_t)copy);
        buffer += copy;
        offset += copy;
        bytes -= copy;
    }
    if (!bytes) return SQLITE_OK;
    memset(buffer, 0, (size_t)bytes);
    return SQLITE_IOERR_SHORT_READ;
}

static int nds_size(sqlite3_file *file, sqlite3_int64 *size) {
    *size = (sqlite3_int64)((struct nds_file *)file)->pages * PAGE;
    return SQLITE_OK;
}

static int nds_lock(sqlite3_file *file, int flag) { (void)file; (void)flag; return SQLITE_OK; }
static int nds_control(sqlite3_file *file, int op, void *arg) { (void)file; (void)op; (void)arg; return SQLITE_NOTFOUND; }
static int nds_characteristics(sqlite3_file *file) { (void)file; return SQLITE_IOCAP_IMMUTABLE; }

static const sqlite3_io_methods nds_methods = {
    .iVersion = 1, .xClose = nds_close, .xRead = nds_read, .xFileSize = nds_size,
    .xLock = nds_lock, .xUnlock = nds_lock, .xFileControl = nds_control,
    .xDeviceCharacteristics = nds_characteristics
};

static int nds_open(sqlite3_vfs *vfs, const char *path, sqlite3_file *file, int flags, int *out) {
    (void)vfs;
    struct nds_file *f = (struct nds_file *)file;
    memset(f, 0, sizeof(*f));
    if (!path || !(flags & SQLITE_OPEN_MAIN_DB) || !(flags & SQLITE_OPEN_READONLY)) return SQLITE_CANTOPEN;
    f->source = fopen(path, "rb");
    unsigned char header[INDEX_AT];
    if (!f->source || fseeko(f->source, 0, SEEK_END) || (f->length = ftello(f->source)) < INDEX_AT ||
        !read_at(f, 0, header, sizeof(header)) || memcmp(header, "ZV-zstd\0", 8) || be(header + 16, 2) != 1)
        goto failed;
    f->pages = (uint32_t)be(header + 28, 4);
    if (!f->pages || (uint64_t)f->pages * 8 + INDEX_AT > (uint64_t)f->length) goto failed;
    f->cached = malloc(PAGE);
    f->compressed = malloc(2 * PAGE + 6);
    f->decoder = ZSTD_createDCtx();
    if (!f->cached || !f->compressed || !f->decoder || !nds_page(f, 1) ||
        memcmp(f->cached, "SQLite format 3\0", 16) || be(f->cached + 16, 2) != 1) goto failed;
    file->pMethods = &nds_methods;
    if (out) *out = SQLITE_OPEN_READONLY | SQLITE_OPEN_MAIN_DB;
    return SQLITE_OK;
failed:
    nds_close(file);
    return SQLITE_CANTOPEN;
}

static int read_index(sqlite3 *db) {
    const char *sql =
        "SELECT DISTINCT c.levelNumber,c.southWestTileId,c.numColumns,c.numRows,coalesce(v.uri,u.uri) "
        "FROM tileContentIndexTable c JOIN urBuildingBlockVersionTable u "
        "USING(updateRegionId,updateAreaId,buildingBlockId) JOIN bBlockCompVersionTable v "
        "USING(updateRegionId,updateAreaId,buildingBlockId) "
        "WHERE c.levelNumber IN (9,11,13,15) AND c.updateAreaId=-1 AND c.buildingBlockId=1 "
        "AND v.tableName='bmdTileTable' COLLATE NOCASE LIMIT 8192";
    sqlite3_stmt *rows = NULL;
    int ok = sqlite3_prepare_v2(db, sql, -1, &rows, NULL) == SQLITE_OK;
    int rc = SQLITE_ERROR;
    if (ok) while ((rc = sqlite3_step(rows)) == SQLITE_ROW) {
        const char *uri = (const char *)sqlite3_column_text(rows, 4);
        if (!uri || strpbrk(uri, "\t\r\n") || strlen(uri) > 160) continue;
        if (printf("%d\t%d\t%d\t%d\t%s\n", sqlite3_column_int(rows, 0), sqlite3_column_int(rows, 1),
                   sqlite3_column_int(rows, 2), sqlite3_column_int(rows, 3), uri) < 0) break;
    }
    sqlite3_finalize(rows);
    return ok && rc == SQLITE_DONE;
}

static int read_tiles(sqlite3 *db, int count, char **args) {
    sqlite3_stmt *tile = NULL;
    int ok = count > 0 && count <= MAX_TILES &&
        sqlite3_prepare_v2(db, "SELECT ndsData FROM bmdTileTable WHERE id=?1", -1, &tile, NULL) == SQLITE_OK;
    size_t written = 0;
    for (int i = 0; ok && i < count; ++i) {
        char *end;
        long long id = strtoll(args[i], &end, 10);
        if (end == args[i] || *end || id < INT32_MIN || id > INT32_MAX) { ok = 0; break; }
        sqlite3_bind_int64(tile, 1, id);
        int step = sqlite3_step(tile);
        if (step == SQLITE_ROW) {
            size_t bytes = (size_t)sqlite3_column_bytes(tile, 0);
            if (bytes > 1) {
                if (bytes > 2 * 1024 * 1024 || written + bytes + 8 > MAX_BYTES) { ok = 0; break; }
                unsigned char header[8];
                for (unsigned j = 0; j < 4; ++j) {
                    header[j] = (unsigned char)((uint32_t)id >> (j * 8));
                    header[4 + j] = (unsigned char)(bytes >> (j * 8));
                }
                ok = fwrite(header, 1, 8, stdout) == 8 &&
                     fwrite(sqlite3_column_blob(tile, 0), 1, bytes, stdout) == bytes;
                written += bytes + 8;
            }
        } else if (step != SQLITE_DONE) ok = 0;
        if (sqlite3_reset(tile) != SQLITE_OK) ok = 0;
    }
    sqlite3_finalize(tile);
    return ok;
}

int main(int argc, char **argv) {
    if (argc < 3) return 2;
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    sqlite3_vfs *standard = sqlite3_vfs_find(NULL);
    if (!standard) return 1;
    sqlite3_vfs nds = *standard;
    nds.zName = "bmw-nds";
    nds.szOsFile = (int)sizeof(struct nds_file);
    nds.xOpen = nds_open;
    if (sqlite3_vfs_register(&nds, 0) != SQLITE_OK) return 1;
    sqlite3 *db = NULL;
    int opened = sqlite3_open_v2(argv[2], &db, SQLITE_OPEN_READONLY, nds.zName);
    if (opened != SQLITE_OK) { sqlite3_close(db); return 1; }
    int ok = sqlite3_exec(db, "PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-4096;",
                          NULL, NULL, NULL) == SQLITE_OK;
    if (ok) {
        if (argc == 3 && !strcmp(argv[1], "index")) ok = read_index(db);
        else if (!strcmp(argv[1], "tiles")) ok = read_tiles(db, argc - 3, argv + 3);
        else ok = 0;
    }
    sqlite3_close(db);
    return ok && !fflush(stdout) ? 0 : 1;
}
