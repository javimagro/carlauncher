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

#define INDEX_QUERY \
    "SELECT DISTINCT c.levelNumber,c.southWestTileId,c.numColumns,c.numRows,coalesce(v.uri,u.uri) " \
    "FROM tileContentIndexTable c JOIN urBuildingBlockVersionTable u " \
    "USING(updateRegionId,updateAreaId,buildingBlockId) JOIN bBlockCompVersionTable v " \
    "USING(updateRegionId,updateAreaId,buildingBlockId) " \
    "WHERE c.levelNumber IN (7,9,11,13,15) AND c.updateAreaId=-1 AND c.buildingBlockId=1 " \
    "AND v.tableName='bmdTileTable' COLLATE NOCASE"

static int read_index(sqlite3 *db, int main_map) {
    // Resolve each member once. Joining the member tables after the tile scan
    // repeats that work for every detail rectangle in a continental product.
    const char *map_sql = "WITH members AS MATERIALIZED ("
        "SELECT updateRegionId,updateAreaId,buildingBlockId,coalesce(v.uri,u.uri) AS uri "
        "FROM urBuildingBlockVersionTable u JOIN bBlockCompVersionTable v "
        "USING(updateRegionId,updateAreaId,buildingBlockId) "
        "WHERE u.updateAreaId=-1 AND u.buildingBlockId=1 AND v.tableName='bmdTileTable' COLLATE NOCASE) "
        "SELECT DISTINCT c.levelNumber,c.southWestTileId,c.numColumns,c.numRows,members.uri "
        "FROM tileContentIndexTable c JOIN members USING(updateRegionId,updateAreaId,buildingBlockId) "
        "WHERE c.levelNumber IN (7,9,11,13,15)";
    const char *sql = main_map ? map_sql : INDEX_QUERY " LIMIT 8192";
    sqlite3_stmt *rows = NULL;
    int ok = sqlite3_prepare_v2(db, sql, -1, &rows, NULL) == SQLITE_OK;
    int rc = SQLITE_ERROR;
    size_t written = 0;
    char member[161] = "";
    if (ok) while ((rc = sqlite3_step(rows)) == SQLITE_ROW) {
        const char *uri = (const char *)sqlite3_column_text(rows, 4);
        if (!uri || !*uri || strpbrk(uri, "\t\r\n") || strlen(uri) >= sizeof(member)) continue;
        if (main_map && strcmp(member, uri)) {
            strcpy(member, uri);
            int header = printf("@%s\n", member);
            if (header < 0) break;
            written += (size_t)header;
        }
        int bytes = printf("%d\t%d\t%d\t%d%s%s\n", sqlite3_column_int(rows, 0), sqlite3_column_int(rows, 1),
                           sqlite3_column_int(rows, 2), sqlite3_column_int(rows, 3), main_map ? "" : "\t", main_map ? "" : uri);
        if (bytes < 0) break;
        written += (size_t)bytes;
        if (written > MAX_BYTES) break;
    }
    sqlite3_finalize(rows);
    return ok && rc == SQLITE_DONE;
}

static void put32(unsigned char *bytes, uint32_t value) {
    for (unsigned j = 0; j < 4; ++j) bytes[j] = (unsigned char)(value >> (j * 8));
}

static int write_header(uint32_t id, size_t bytes, size_t *written) {
    if (bytes > 2 * 1024 * 1024 || *written + bytes + 8 > MAX_BYTES) return 0;
    unsigned char header[8];
    put32(header, id);
    put32(header + 4, (uint32_t)bytes);
    *written += bytes + 8;
    return fwrite(header, 1, 8, stdout) == 8;
}

static int write_blob(sqlite3_stmt *row, int column, uint32_t id, size_t *written) {
    size_t bytes = (size_t)sqlite3_column_bytes(row, column);
    return bytes <= 1 || (write_header(id, bytes, written) &&
        fwrite(sqlite3_column_blob(row, column), 1, bytes, stdout) == bytes);
}

static int read_blobs(sqlite3 *db, int count, char **args, const char *sql, int map_tiles) {
    sqlite3_stmt *tile = NULL;
    int ok = count > 0 && count <= MAX_TILES && sqlite3_prepare_v2(db, sql, -1, &tile, NULL) == SQLITE_OK;
    size_t written = 0;
    int64_t minimum = map_tiles ? INT32_MIN : 0;
    int64_t maximum = map_tiles ? (int64_t)INT32_MAX : (int64_t)UINT32_MAX;
    for (int i = 0; ok && i < count; ++i) {
        char *end;
        long long id = strtoll(args[i], &end, 10);
        if (end == args[i] || *end || id < minimum || id > maximum) { ok = 0; break; }
        sqlite3_bind_int64(tile, 1, id);
        int step = sqlite3_step(tile);
        if (step == SQLITE_ROW) ok = write_blob(tile, 0, (uint32_t)id, &written);
        else if (step != SQLITE_DONE) ok = 0;
        if (sqlite3_reset(tile) != SQLITE_OK) ok = 0;
    }
    sqlite3_finalize(tile);
    return ok;
}

static int read_routing(sqlite3 *db, int count, char **args, int with_levels) {
    const char *base_sql = "SELECT m.ndsData,a.ndsData,a.nameAttributeLayer FROM routingTileTable m "
        "JOIN routingAuxTileTable a USING(id) "
        "WHERE m.id=?1 AND m.versionId=a.versionId AND length(m.ndsData)>2 AND length(a.ndsData)>2";
    const char *levels_sql = "SELECT m.ndsData,a.ndsData,a.nameAttributeLayer,a.guidanceAttributeLayer FROM routingTileTable m "
        "JOIN routingAuxTileTable a USING(id) "
        "WHERE m.id=?1 AND m.versionId=a.versionId AND length(m.ndsData)>2 AND length(a.ndsData)>2";
    sqlite3_stmt *tile = NULL;
    if (count < 1 || count > 4) return 0;
    const int has_levels = with_levels && sqlite3_prepare_v2(db, levels_sql, -1, &tile, NULL) == SQLITE_OK;
    int ok = has_levels || sqlite3_prepare_v2(db, base_sql, -1, &tile, NULL) == SQLITE_OK;
    size_t written = 0;
    for (int i = 0; ok && i < count; ++i) {
        char *end;
        const long long id = strtoll(args[i], &end, 10);
        if (end == args[i] || *end || id < (1LL << 29) || id >= (1LL << 30)) { ok = 0; break; }
        sqlite3_bind_int64(tile, 1, id);
        const int step = sqlite3_step(tile);
        if (step == SQLITE_ROW) {
            const size_t topology = (size_t)sqlite3_column_bytes(tile, 0);
            const size_t geometry = (size_t)sqlite3_column_bytes(tile, 1);
            const size_t names = (size_t)sqlite3_column_bytes(tile, 2);
            const size_t levels = has_levels ? (size_t)sqlite3_column_bytes(tile, 3) : 0;
            unsigned char length[12];
            const size_t fields = with_levels ? 12 : 8;
            put32(length, (uint32_t)topology);
            put32(length + 4, (uint32_t)geometry);
            put32(length + 8, (uint32_t)names);
            ok = write_header((uint32_t)id, fields + topology + geometry + names + levels, &written) &&
                fwrite(length, 1, fields, stdout) == fields &&
                fwrite(sqlite3_column_blob(tile, 0), 1, topology, stdout) == topology &&
                fwrite(sqlite3_column_blob(tile, 1), 1, geometry, stdout) == geometry &&
                (!names || fwrite(sqlite3_column_blob(tile, 2), 1, names, stdout) == names) &&
                (!levels || fwrite(sqlite3_column_blob(tile, 3), 1, levels, stdout) == levels);
        } else if (step != SQLITE_DONE) ok = 0;
        if (sqlite3_reset(tile) != SQLITE_OK) ok = 0;
    }
    sqlite3_finalize(tile);
    return ok;
}

static int read_trees(sqlite3 *db) {
    const char *sql = "SELECT spatialSubTreeId,spatialTreeBlob FROM spatialSubTreeTable ORDER BY spatialSubTreeId LIMIT 256";
    sqlite3_stmt *rows = NULL;
    int ok = sqlite3_prepare_v2(db, sql, -1, &rows, NULL) == SQLITE_OK, rc = SQLITE_ERROR;
    size_t written = 0;
    if (ok) while ((rc = sqlite3_step(rows)) == SQLITE_ROW) {
        sqlite3_int64 id = sqlite3_column_int64(rows, 0);
        if (id < 0 || id > UINT32_MAX || !write_blob(rows, 1, (uint32_t)id, &written)) break;
    }
    sqlite3_finalize(rows);
    return ok && rc == SQLITE_DONE;
}

static int read_map_names(sqlite3 *db, int neighbourhoods) {
    /* Keep independent budgets so a dense set of landmarks cannot starve the
     * municipality and settlement hierarchy. The worker decodes both later. */
    const char *sql = "SELECT namedObjectId,ndsData FROM namedObjectTable "
        "WHERE CASE substr(ndsData,1,2) "
        "WHEN x'000e' THEN length(ndsData) BETWEEN 21 AND 160 "
        "WHEN x'0009' THEN length(ndsData) BETWEEN 24 AND 512 "
        "WHEN x'000a' THEN length(ndsData) BETWEEN 24 AND 512 "
        "WHEN x'0015' THEN ?1 AND length(ndsData) BETWEEN 21 AND 512 END";
    sqlite3_stmt *rows = NULL;
    int ok = sqlite3_prepare_v2(db, sql, -1, &rows, NULL) == SQLITE_OK &&
        sqlite3_bind_int(rows, 1, neighbourhoods) == SQLITE_OK, rc = SQLITE_ERROR;
    size_t written = 0;
    const unsigned limits[3] = {8192, 8192, neighbourhoods ? 1024 : 0};
    unsigned counts[3] = {0, 0, 0};
    int full = 0;
    if (ok) while ((rc = sqlite3_step(rows)) == SQLITE_ROW) {
        const unsigned char *blob = sqlite3_column_blob(rows, 1);
        sqlite3_int64 id = sqlite3_column_int64(rows, 0);
        if (!blob || id <= 0 || id > UINT32_MAX) { ok = 0; break; }
        const unsigned group = blob[1] == 21 ? 2 : blob[1] == 14;
        if (counts[group] >= limits[group]) continue;
        if (!write_blob(rows, 1, (uint32_t)id, &written)) { ok = 0; break; }
        ++counts[group];
        full = counts[0] == limits[0] && counts[1] == limits[1] && counts[2] == limits[2];
        if (full) break;
    }
    sqlite3_finalize(rows);
    return ok && (rc == SQLITE_DONE || full);
}

static int read_relief_metadata(sqlite3 *db) {
    const char *sql = "SELECT u.buildingBlockId,u.buildingBlockMetadata FROM urBuildingBlockVersionTable u "
        "JOIN buildingBlockTable b USING(buildingBlockId) WHERE u.updateAreaId=-1 AND b.buildingBlockType=8 LIMIT 1";
    sqlite3_stmt *row = NULL;
    size_t written = 0;
    int ok = sqlite3_prepare_v2(db, sql, -1, &row, NULL) == SQLITE_OK && sqlite3_step(row) == SQLITE_ROW &&
        write_blob(row, 1, (uint32_t)sqlite3_column_int(row, 0), &written);
    sqlite3_finalize(row);
    return ok;
}

static uint32_t morton_axis(uint64_t code) {
    uint32_t axis = 0;
    for (unsigned bit = 0; bit < 32; ++bit) axis |= (uint32_t)((code >> (2 * bit)) & 1) << bit;
    return axis;
}

static sqlite3_int64 poi_morton(int32_t east, int32_t north) {
    uint64_t code = 0;
    for (unsigned bit = 0; bit < 32; ++bit) {
        code |= (uint64_t)(((uint32_t)east >> bit) & 1) << (2 * bit);
        code |= (uint64_t)(((uint32_t)north >> bit) & 1) << (2 * bit + 1);
    }
    return code > INT64_MAX ? INT64_MIN + (sqlite3_int64)(code & INT64_MAX) : (sqlite3_int64)code;
}

static int write_poi_cell(sqlite3_stmt *rows, sqlite3_int64 low, sqlite3_int64 high, size_t *written) {
    if (sqlite3_bind_int64(rows, 1, low) != SQLITE_OK || sqlite3_bind_int64(rows, 2, high) != SQLITE_OK) return 0;
    const int has_detail_column = sqlite3_column_count(rows) == 5;
    int rc;
    while ((rc = sqlite3_step(rows)) == SQLITE_ROW) {
        sqlite3_int64 id = sqlite3_column_int64(rows, 0);
        uint64_t coordinate = (uint64_t)sqlite3_column_int64(rows, 2);
        const unsigned char *name = sqlite3_column_text(rows, 3);
        int size = sqlite3_column_bytes(rows, 3);
        if (id <= 0 || id > UINT32_MAX || !name || size < 1 || size > 200) continue;
        uint32_t category = (uint32_t)sqlite3_column_int(rows, 1);
        uint64_t detail = has_detail_column ? (uint64_t)sqlite3_column_int64(rows, 4) : 0;
        unsigned char payload[20];
        size_t bytes = 12;
        if (category == 219 && detail) {
            // The high bit marks the two routing IDs that precede the exit name.
            category |= UINT32_C(0x80000000);
            put32(payload + 12, (uint32_t)(detail >> 16));
            put32(payload + 16, (uint32_t)(detail & UINT32_C(0xffff)));
            bytes = sizeof(payload);
        } else if (category == 11020 && detail == 1) {
            // A type-0 child POI confirms a service. The record length stays the same.
            category |= UINT32_C(0x40000000);
        } else if ((category == 11030 || category == 11040 || category == 14010 || category == 16020 ||
            category == 17020 || category == 20030 || category == 20040) &&
            detail && detail <= UINT32_MAX) {
            // Type-0 relation to a facility or park.
            category |= UINT32_C(0x20000000);
            put32(payload + 12, (uint32_t)detail);
            bytes += 4;
        }
        put32(payload, category);
        put32(payload + 4, morton_axis(coordinate));
        put32(payload + 8, morton_axis(coordinate >> 1));
        if (!write_header((uint32_t)id, bytes + (size_t)size, written) ||
            fwrite(payload, 1, bytes, stdout) != bytes ||
            fwrite(name, 1, (size_t)size, stdout) != (size_t)size) return 0;
    }
    return rc == SQLITE_DONE && sqlite3_reset(rows) == SQLITE_OK;
}

#define POI_NAME(alias) "(SELECT nameString FROM poiNameStringCollTable n WHERE n.poiId=" alias ".poiId " \
    "AND n.nameStringRelationType=6 AND n.nameStringUsageType=2 ORDER BY n.seqNr LIMIT 1)"
#define POI_COLUMNS "SELECT poiId,catId,mortonCode," POI_NAME("p") " AS name "
#define POI_CELL "FROM poiTable p WHERE mortonCode BETWEEN ?1 AND ?2 "
#define POI_BY_CELL POI_COLUMNS POI_CELL
#define POI_EXITS "AND catId=219 ORDER BY mortonCode,poiId LIMIT 12"
#define POI_REST_AREAS "AND catId=11020 ORDER BY mortonCode,poiId LIMIT 8"
#define POI_LOCAL_RAIL "AND catId=14050 "
#define POI_RAIL_BUDGET "ORDER BY mortonCode,poiId LIMIT 32"
#define POI_GENERAL POI_BY_CELL \
    "AND catId IN (11020,11030,11040,12000,13000,14010,14030,14050,14060,14080,15030,16020," \
    "20020,20040,20050,20070,21060,21070,21090) ORDER BY mortonCode LIMIT 128"
#define POI_GENERAL_FILTER ") visible WHERE catId NOT IN (11020,14050)"
#define POI_OUTDOORS POI_BY_CELL "AND catId=20030 ORDER BY mortonCode,poiId LIMIT 32"

enum poi_query {
    LEGACY_POIS, FACILITY_POIS, COMMERCIAL_ACCESS_POIS, SITE_RELATION_POIS, PROTECTED_SITE_POIS, SPORTS_SITE_POIS
};

// A type-0 link and an exact primary name tie these two sports categories
// together. Other facilities in the same stadium retain their own points.
#define POI_SPORT_PARENT "(SELECT CASE WHEN COUNT(DISTINCT r.parentPoiId)=1 THEN MIN(r.parentPoiId) END " \
    "FROM poiRelationTable r JOIN poiTable parent ON parent.poiId=r.parentPoiId AND parent.catId=20050 " \
    "WHERE r.childPoiId=visible.poiId AND r.relationType=0 AND r.parentPoiId BETWEEN 1 AND 4294967295 " \
    "AND " POI_NAME("parent") "=visible.name)"
#define POI_SPORT_RELATION "WHEN catId=20040 THEN " POI_SPORT_PARENT " "
// Spread the extra points across the cell before filling from dense subcells.
#define POI_SUPPLEMENT(categories, limit) POI_BY_CELL \
    "AND catId IN (" categories ") AND poiId NOT IN (SELECT poiId FROM (" POI_GENERAL ")) " \
    "ORDER BY ROW_NUMBER() OVER (PARTITION BY mortonCode >> 30,catId ORDER BY mortonCode,poiId)," \
    "mortonCode,poiId LIMIT " limit

static int read_pois(sqlite3 *db, int count, char **args, enum poi_query query) {
    // Resolve relations only for points already selected within the cell budget.
#define POI_PARENTS(categories, extra) "SELECT visible.*, CASE " extra "WHEN catId IN (" categories ") THEN (" \
        "SELECT CASE WHEN COUNT(DISTINCT r.parentPoiId)=1 THEN MIN(r.parentPoiId) END FROM poiRelationTable r " \
        "JOIN poiTable parent ON parent.poiId=r.parentPoiId AND parent.catId=visible.catId " \
        "WHERE r.childPoiId=visible.poiId AND r.relationType=0 AND r.parentPoiId<>visible.poiId " \
        "AND r.parentPoiId BETWEEN 1 AND 4294967295) END FROM (" POI_GENERAL POI_GENERAL_FILTER
    const char *parents_sql = query == SPORTS_SITE_POIS ? POI_PARENTS("11030,11040,14010,16020", POI_SPORT_RELATION) :
        query == LEGACY_POIS ? POI_PARENTS("11030,11040", "") : POI_PARENTS("11030,11040,14010,16020", "");
#undef POI_PARENTS
    const char *areas_sql = POI_COLUMNS
        ", EXISTS(SELECT 1 FROM poiRelationTable r JOIN poiTable child ON child.poiId=r.childPoiId "
        "AND child.catId IN (12000,13000,19030) WHERE r.parentPoiId=p.poiId AND r.relationType=0 "
        "AND r.childPoiId<>p.poiId) " POI_CELL POI_REST_AREAS;
    // In this product 17020 includes individual shops and entrances. Only a
    // parent record represents the commercial site for the overview.
    const char *commercial_sql = POI_BY_CELL
        "AND catId=17020 AND EXISTS(SELECT 1 FROM poiRelationTable r WHERE r.parentPoiId=p.poiId AND r.relationType=0) "
        "AND NOT EXISTS(SELECT 1 FROM poiRelationTable r WHERE r.childPoiId=p.poiId AND r.relationType=0) "
        "ORDER BY mortonCode LIMIT 8";
    // This same relation also links ordinary shops to a site. Include only
    // named entrances of an unambiguous top-level commercial site.
    const char *commercial_access_sql = "SELECT * FROM (SELECT entrances.*, ("
        "SELECT CASE WHEN COUNT(DISTINCT r.parentPoiId)=1 THEN MIN(r.parentPoiId) END FROM poiRelationTable r "
        "JOIN poiTable parent ON parent.poiId=r.parentPoiId AND parent.catId=17020 "
        "WHERE r.childPoiId=entrances.poiId AND r.relationType=0 "
        "AND r.parentPoiId BETWEEN 1 AND 4294967295 AND r.parentPoiId<>entrances.poiId "
        "AND NOT EXISTS(SELECT 1 FROM poiRelationTable higher WHERE higher.childPoiId=r.parentPoiId AND higher.relationType=0)"
        ") AS site FROM (" POI_BY_CELL "AND catId=17020) entrances "
        "WHERE instr(lower(name),'-entrada ')>0 OR instr(lower(name),'-puerta ')>0 OR instr(lower(name),'-acceso ')>0) "
        "WHERE site IS NOT NULL ORDER BY mortonCode,poiId LIMIT 8";
    // Keep this mixed leisure category separate from the primary POI budget.
    // The map checks membership in the matching BMD surface before labelling it.
    const char *leisure_sql = POI_BY_CELL
        "AND catId=20060 ORDER BY mortonCode,poiId LIMIT 8";
    // A named park can have several anchors, far apart. An exact shared
    // primary name and a unique same-category parent distinguish these
    // anchors from named facilities or other places under that parent.
#define OUTDOOR_PARENT "(SELECT CASE WHEN COUNT(DISTINCT r.parentPoiId)=1 THEN MIN(r.parentPoiId) END FROM poiRelationTable r " \
        "JOIN poiTable parent ON parent.poiId=r.parentPoiId AND parent.catId=20030 " \
        "WHERE r.childPoiId=visible.poiId AND r.relationType=0 " \
        "AND r.parentPoiId BETWEEN 1 AND 4294967295 AND r.parentPoiId<>visible.poiId " \
        "AND " POI_NAME("parent") "=visible.name " \
        "AND NOT EXISTS(SELECT 1 FROM poiRelationTable higher WHERE higher.childPoiId=r.parentPoiId AND higher.relationType=0))"
    // The primary point needs proof of the site link even when only its own
    // cell is queried. Only this command may tag that point with its own ID.
    const char *outdoor_sites_sql = query >= PROTECTED_SITE_POIS ?
        "SELECT visible.*, COALESCE(" OUTDOOR_PARENT ", CASE WHEN "
        "NOT EXISTS(SELECT 1 FROM poiRelationTable higher WHERE higher.childPoiId=visible.poiId AND higher.relationType=0) "
        "AND EXISTS(SELECT 1 FROM poiRelationTable r JOIN poiTable child ON child.poiId=r.childPoiId AND child.catId=20030 "
        "WHERE r.parentPoiId=visible.poiId AND r.relationType=0 AND r.childPoiId<>visible.poiId "
        "AND " POI_NAME("child") "=visible.name "
        "AND NOT EXISTS(SELECT 1 FROM poiRelationTable other WHERE other.childPoiId=child.poiId "
        "AND other.relationType=0 AND other.parentPoiId<>visible.poiId)) THEN visible.poiId END) "
        "FROM (" POI_OUTDOORS ") visible" :
        "SELECT visible.*, " OUTDOOR_PARENT " FROM (" POI_OUTDOORS ") visible";
#undef OUTDOOR_PARENT
    // Keep the cultural entries in dense city cells for distance ranking in the map worker.
    const char *culture_sql = POI_BY_CELL
        "AND catId IN (15060,21080) ORDER BY mortonCode,poiId LIMIT 48";
    // Dense cells can fill the general budget before reaching these sites.
    const char *landmarks_sql = POI_SUPPLEMENT("21060,21090", "128");
    const char *sports_sql = "SELECT visible.*, CASE " POI_SPORT_RELATION "END FROM ("
        POI_SUPPLEMENT("20040,20050", "32") ") visible";
    const char *exhibitions_sql = POI_BY_CELL
        "AND catId=21010 ORDER BY mortonCode,poiId LIMIT 12";
    const char *town_halls_sql = POI_BY_CELL
        "AND catId=15100 ORDER BY mortonCode,poiId LIMIT 8";
    const char *activity_sql = POI_BY_CELL
        "AND catId=15020 ORDER BY mortonCode,poiId LIMIT 12";
    // A type-0 relation links an access to the named station in the same category.
    const char *rail_sql = POI_BY_CELL POI_LOCAL_RAIL
        "AND NOT EXISTS(SELECT 1 FROM poiRelationTable r JOIN poiTable parent ON parent.poiId=r.parentPoiId "
        "AND parent.catId=p.catId JOIN poiNameStringCollTable n ON n.poiId=parent.poiId "
        "AND n.nameStringRelationType=6 AND n.nameStringUsageType=2 AND length(trim(n.nameString)) BETWEEN 1 AND 120 "
        "AND length(CAST(n.nameString AS BLOB))<=200 "
        "WHERE r.childPoiId=p.poiId AND r.relationType=0 AND r.parentPoiId<>p.poiId) " POI_RAIL_BUDGET;
    const char *exit_sql = POI_COLUMNS
        ", (SELECT CASE WHEN COUNT(*)=1 THEN MIN(tileId*65536+linkId) END FROM poiLinkAccessTable a "
        "WHERE a.poiId=p.poiId AND tileId BETWEEN 536870912 AND 1073741823 AND linkId BETWEEN 0 AND 32767) "
        POI_CELL POI_EXITS;
    sqlite3_stmt *rows = NULL, *commercial = NULL, *commercial_access = NULL, *leisure = NULL, *outdoors = NULL;
    sqlite3_stmt *culture = NULL, *exhibitions = NULL, *town_halls = NULL, *activity = NULL, *rail = NULL, *exits = NULL, *areas = NULL;
    sqlite3_stmt *landmarks = NULL, *sports = NULL;
    int ok = count > 0 && count <= 12 && sqlite3_prepare_v2(db, leisure_sql, -1, &leisure, NULL) == SQLITE_OK &&
        sqlite3_prepare_v2(db, culture_sql, -1, &culture, NULL) == SQLITE_OK &&
        sqlite3_prepare_v2(db, exhibitions_sql, -1, &exhibitions, NULL) == SQLITE_OK &&
        sqlite3_prepare_v2(db, town_halls_sql, -1, &town_halls, NULL) == SQLITE_OK &&
        sqlite3_prepare_v2(db, activity_sql, -1, &activity, NULL) == SQLITE_OK;
    if (ok && query >= SITE_RELATION_POIS && sqlite3_prepare_v2(db, outdoor_sites_sql, -1, &outdoors, NULL) != SQLITE_OK) {
        sqlite3_finalize(outdoors);
        outdoors = NULL;
    }
    if (ok && !outdoors) ok = sqlite3_prepare_v2(db, POI_OUTDOORS, -1, &outdoors, NULL) == SQLITE_OK;
    if (ok && sqlite3_prepare_v2(db, parents_sql, -1, &rows, NULL) != SQLITE_OK) {
        sqlite3_finalize(rows);
        rows = NULL;
        ok = sqlite3_prepare_v2(db, "SELECT * FROM (" POI_GENERAL POI_GENERAL_FILTER, -1, &rows, NULL) == SQLITE_OK;
    }
    if (ok && sqlite3_prepare_v2(db, areas_sql, -1, &areas, NULL) != SQLITE_OK) {
        sqlite3_finalize(areas);
        areas = NULL;
        ok = sqlite3_prepare_v2(db, POI_BY_CELL POI_REST_AREAS, -1, &areas, NULL) == SQLITE_OK;
    }
    if (ok && sqlite3_prepare_v2(db, rail_sql, -1, &rail, NULL) != SQLITE_OK) {
        sqlite3_finalize(rail);
        rail = NULL;
        ok = sqlite3_prepare_v2(db, POI_BY_CELL POI_LOCAL_RAIL POI_RAIL_BUDGET, -1, &rail, NULL) == SQLITE_OK;
    }
    if (ok && sqlite3_prepare_v2(db, exit_sql, -1, &exits, NULL) != SQLITE_OK) {
        sqlite3_finalize(exits);
        exits = NULL;
        ok = sqlite3_prepare_v2(db, POI_BY_CELL POI_EXITS, -1, &exits, NULL) == SQLITE_OK;
    }
    // Members without POI relationships retain the established POI list.
    if (ok && sqlite3_prepare_v2(db, commercial_sql, -1, &commercial, NULL) != SQLITE_OK) {
        sqlite3_finalize(commercial);
        commercial = NULL;
    }
    if (ok && commercial && query >= COMMERCIAL_ACCESS_POIS)
        ok = sqlite3_prepare_v2(db, commercial_access_sql, -1, &commercial_access, NULL) == SQLITE_OK;
    if (ok && query >= PROTECTED_SITE_POIS)
        ok = sqlite3_prepare_v2(db, landmarks_sql, -1, &landmarks, NULL) == SQLITE_OK;
    if (ok && query == SPORTS_SITE_POIS && sqlite3_prepare_v2(db, sports_sql, -1, &sports, NULL) != SQLITE_OK) {
        sqlite3_finalize(sports);
        sports = NULL;
        ok = sqlite3_prepare_v2(db, POI_SUPPLEMENT("20040,20050", "32"), -1, &sports, NULL) == SQLITE_OK;
    }
    size_t written = 0;
    for (int i = 0; ok && i < count; ++i) {
        char *end, *next;
        long x = strtol(args[i], &end, 10);
        if (end == args[i] || *end != ':' || x < -8192 || x >= 8192) { ok = 0; break; }
        long y = strtol(end + 1, &next, 10);
        if (next == end + 1 || *next || y < -4096 || y >= 4096) { ok = 0; break; }
        const int32_t step = 1 << 18;
        int32_t east = (int32_t)(x * step), north = (int32_t)(y * step);
        sqlite3_int64 low = poi_morton(east, north);
        sqlite3_int64 high = poi_morton(east + (step - 1), north + (step - 1));
        ok = write_poi_cell(rows, low, high, &written) &&
            (!commercial || write_poi_cell(commercial, low, high, &written)) &&
            write_poi_cell(leisure, low, high, &written) &&
            write_poi_cell(exits, low, high, &written) &&
            write_poi_cell(areas, low, high, &written) &&
            write_poi_cell(culture, low, high, &written) &&
            write_poi_cell(exhibitions, low, high, &written) &&
            write_poi_cell(rail, low, high, &written) &&
            write_poi_cell(outdoors, low, high, &written) &&
            write_poi_cell(town_halls, low, high, &written) &&
            write_poi_cell(activity, low, high, &written) &&
            (!commercial_access || write_poi_cell(commercial_access, low, high, &written)) &&
            (!landmarks || write_poi_cell(landmarks, low, high, &written)) &&
            (!sports || write_poi_cell(sports, low, high, &written));
    }
    sqlite3_finalize(sports);
    sqlite3_finalize(landmarks);
    sqlite3_finalize(exits);
    sqlite3_finalize(areas);
    sqlite3_finalize(culture);
    sqlite3_finalize(exhibitions);
    sqlite3_finalize(town_halls);
    sqlite3_finalize(activity);
    sqlite3_finalize(rail);
    sqlite3_finalize(outdoors);
    sqlite3_finalize(leisure);
    sqlite3_finalize(commercial_access);
    sqlite3_finalize(commercial);
    sqlite3_finalize(rows);
    return ok;
}
#undef POI_SUPPLEMENT
#undef POI_SPORT_RELATION
#undef POI_SPORT_PARENT
#undef POI_NAME
#undef POI_BY_CELL
#undef POI_EXITS
#undef POI_REST_AREAS
#undef POI_LOCAL_RAIL
#undef POI_RAIL_BUDGET
#undef POI_OUTDOORS
#undef POI_CELL
#undef POI_COLUMNS

static int read_cultural_sites(sqlite3 *db, int count, char **args) {
    // Match the access link inside this member. Do not select among an incomplete group.
    const char *sql = "WITH access AS (SELECT min(tileId) tile, min(linkId) link FROM poiLinkAccessTable "
        "WHERE poiId=?1 AND EXISTS(SELECT 1 FROM poiTable p WHERE p.poiId=?1 AND p.catId=15060) "
        "HAVING count(*)=1 AND min(tileId) BETWEEN 536870912 AND 1073741823 AND min(linkId) BETWEEN 0 AND 32767), "
        "sites AS (SELECT p.poiId,p.mortonCode,(SELECT nameString FROM poiNameStringCollTable n WHERE n.poiId=p.poiId "
        "AND n.nameStringRelationType=6 AND n.nameStringUsageType=2 ORDER BY n.seqNr LIMIT 1) AS name "
        "FROM access JOIN poiLinkAccessTable a ON a.tileId=access.tile AND a.linkId=access.link "
        "JOIN poiTable p ON p.poiId=a.poiId AND p.catId=21060 "
        "WHERE (SELECT count(*) FROM poiLinkAccessTable WHERE poiId=p.poiId)=1 ORDER BY p.poiId LIMIT 9) "
        "SELECT * FROM sites WHERE (SELECT count(*) FROM sites)<=8";
    sqlite3_stmt *rows = NULL;
    int ok = count > 0 && count <= 24 && sqlite3_prepare_v2(db, sql, -1, &rows, NULL) == SQLITE_OK;
    size_t written = 0;
    for (int i = 0; ok && i < count; ++i) {
        char *end;
        long long id = strtoll(args[i], &end, 10);
        if (end == args[i] || *end || id < 1 || id > UINT32_MAX) { ok = 0; break; }
        if (sqlite3_bind_int64(rows, 1, id) != SQLITE_OK) { ok = 0; break; }
        int rc = SQLITE_ERROR;
        while (ok && (rc = sqlite3_step(rows)) == SQLITE_ROW) {
            sqlite3_int64 site = sqlite3_column_int64(rows, 0);
            uint64_t coordinate = (uint64_t)sqlite3_column_int64(rows, 1);
            const unsigned char *name = sqlite3_column_text(rows, 2);
            int size = sqlite3_column_bytes(rows, 2);
            if (site <= 0 || site > UINT32_MAX || !name || size < 1 || size > 200) continue;
            unsigned char payload[12];
            put32(payload, (uint32_t)site);
            put32(payload + 4, morton_axis(coordinate));
            put32(payload + 8, morton_axis(coordinate >> 1));
            ok = write_header((uint32_t)id, sizeof(payload) + (size_t)size, &written) &&
                fwrite(payload, 1, sizeof(payload), stdout) == sizeof(payload) &&
                fwrite(name, 1, (size_t)size, stdout) == (size_t)size;
        }
        ok = ok && rc == SQLITE_DONE && sqlite3_reset(rows) == SQLITE_OK;
    }
    sqlite3_finalize(rows);
    return ok;
}

static int read_relief(sqlite3 *db, int count, char **args) {
    const char *sql =
        "SELECT t.tileAltitude,t.tilePatternType,t.ndsData,p.ndsData FROM dtmBdamTileTable t "
        "LEFT JOIN dtmBdamTilePatternTable p ON t.tilePatternId=p.id "
        "WHERE t.id=?1 ORDER BY t.dtmUsageType LIMIT 1";
    sqlite3_stmt *row = NULL;
    int ok = count > 0 && count <= MAX_TILES && sqlite3_prepare_v2(db, sql, -1, &row, NULL) == SQLITE_OK;
    size_t written = 0;
    for (int i = 0; ok && i < count; ++i) {
        char *end;
        long long id = strtoll(args[i], &end, 10);
        if (end == args[i] || *end || id < 0 || id > INT32_MAX) { ok = 0; break; }
        sqlite3_bind_int64(row, 1, id);
        int rc = sqlite3_step(row);
        if (rc == SQLITE_ROW) {
            size_t main_size = (size_t)sqlite3_column_bytes(row, 2), pattern_size = (size_t)sqlite3_column_bytes(row, 3);
            unsigned char metadata[12];
            put32(metadata, (uint32_t)sqlite3_column_int(row, 0));
            put32(metadata + 4, (uint32_t)sqlite3_column_int(row, 1));
            put32(metadata + 8, (uint32_t)main_size);
            ok = write_header((uint32_t)id, sizeof(metadata) + main_size + pattern_size, &written) &&
                fwrite(metadata, 1, sizeof(metadata), stdout) == sizeof(metadata) &&
                (!main_size || fwrite(sqlite3_column_blob(row, 2), 1, main_size, stdout) == main_size) &&
                (!pattern_size || fwrite(sqlite3_column_blob(row, 3), 1, pattern_size, stdout) == pattern_size);
        } else if (rc != SQLITE_DONE) ok = 0;
        if (sqlite3_reset(row) != SQLITE_OK) ok = 0;
    }
    sqlite3_finalize(row);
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
        if (argc == 3 && !strcmp(argv[1], "index")) ok = read_index(db, 0);
        else if (argc == 3 && !strcmp(argv[1], "map-index")) ok = read_index(db, 1);
        else if (!strcmp(argv[1], "tiles")) ok = read_blobs(db, argc - 3, argv + 3,
            "SELECT ndsData FROM bmdTileTable WHERE id=?1", 1);
        else if (!strcmp(argv[1], "map-tiles")) ok = read_blobs(db, argc - 3, argv + 3,
            "SELECT COALESCE(t.ndsData,p.ndsData) FROM bmdTileTable t "
            "LEFT JOIN bmdTilePatternTable p ON t.ndsData IS NULL AND p.tilePatternId=t.tilePatternId "
            "WHERE t.id=?1", 1);
        else if (!strcmp(argv[1], "routing")) ok = read_routing(db, argc - 3, argv + 3, 0);
        else if (!strcmp(argv[1], "routing-with-levels")) ok = read_routing(db, argc - 3, argv + 3, 1);
        else if (argc <= 7 && !strcmp(argv[1], "routing-name-refs")) ok = read_blobs(db, argc - 3, argv + 3,
            "SELECT a.nameAttributeLayer FROM routingAuxTileTable a JOIN routingTileTable m USING(id,versionId) "
            "WHERE a.id=?1 AND length(a.nameAttributeLayer) BETWEEN 2 AND 524288", 0);
        else if (argc == 3 && !strcmp(argv[1], "trees")) ok = read_trees(db);
        else if (argc == 3 && !strcmp(argv[1], "map-names")) ok = read_map_names(db, 0);
        else if (argc == 3 && !strcmp(argv[1], "map-names-with-neighbourhoods")) ok = read_map_names(db, 1);
        else if (!strcmp(argv[1], "road-names")) ok = read_blobs(db, argc - 3, argv + 3,
            "SELECT ndsData FROM namedObjectTable WHERE namedObjectId=?1 "
            "AND substr(ndsData,1,2)=x'000b' AND length(ndsData) BETWEEN 24 AND 512", 0);
        else if (!strcmp(argv[1], "map-pois")) ok = read_pois(db, argc - 3, argv + 3, LEGACY_POIS);
        else if (!strcmp(argv[1], "map-pois-with-facilities")) ok = read_pois(db, argc - 3, argv + 3, FACILITY_POIS);
        else if (!strcmp(argv[1], "map-pois-with-commercial-accesses")) ok = read_pois(db, argc - 3, argv + 3, COMMERCIAL_ACCESS_POIS);
        else if (!strcmp(argv[1], "map-pois-with-site-relations")) ok = read_pois(db, argc - 3, argv + 3, SITE_RELATION_POIS);
        else if (!strcmp(argv[1], "map-pois-with-protected-sites")) ok = read_pois(db, argc - 3, argv + 3, PROTECTED_SITE_POIS);
        else if (!strcmp(argv[1], "map-pois-with-sports-sites")) ok = read_pois(db, argc - 3, argv + 3, SPORTS_SITE_POIS);
        else if (!strcmp(argv[1], "poi-cultural-sites")) ok = read_cultural_sites(db, argc - 3, argv + 3);
        else if (!strcmp(argv[1], "bodies")) ok = read_blobs(db, argc - 3, argv + 3,
            "SELECT bodyGeometryBlob FROM bodyGeometryBlobTable WHERE blobId=?1", 0);
        else if (argc == 3 && !strcmp(argv[1], "relief-metadata")) ok = read_relief_metadata(db);
        else if (!strcmp(argv[1], "relief")) ok = read_relief(db, argc - 3, argv + 3);
        else ok = 0;
    }
    sqlite3_close(db);
    return ok && !fflush(stdout) ? 0 : 1;
}
