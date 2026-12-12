'use strict';

const path = require('path');
const { tileId, tileOrigin, tileParents } = require('./cockpit-nds-tiles');
const { localPoiStyle } = require('./map-style');
const { distance } = require('./navigation-model');
const { world } = require('./navigation-map');
const { containsSurface } = require('./navigation-surface-labels');

const degrees = 360 / 0x100000000;
const cellSize = 1 << 18;
const maxCells = 12;
const maxCulturalCandidates = 24, culturalSiteCacheLimit = 96;
const culturalTerms = new Map([['banys', 'banos'], ['almirall', 'almirante'], ['roques', 'rocas']]);
const siteRelationCategories = new Set([11030, 11040, 14010, 16020, 17020, 20030, 20040]);
const poiCommands = ['map-pois-with-sports-sites', 'map-pois-with-protected-sites', 'map-pois-with-site-relations',
    'map-pois-with-commercial-accesses', 'map-pois-with-facilities', 'map-pois'];

function scenicKind(name) {
    const place = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/^(?:(?:el|la|los|las|les|es|sa|ses)\s+|[ls]['’])/, '');
    if (/^mirad(?:or|ouro)(?:\s|$)/.test(place)) return 'viewpoint';
    if (/^(?:playas?|platges|platja|platgetes|playeta)(?:\s|$)/.test(place)) return 'beach';
    if (/^(?:cala|cales|calo|caleta)(?:\s|$)/.test(place)) return 'cove';
}

function maritimeKind(name) {
    const place = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/^(?:puerto|port|marina|darsena|embarcadero)(?:\s|$)/.test(place)) return 'harbor';
    if (/^(?:real |reial )?club (?:nautic[oa]?|maritim[oa]?|de mar|de regatas)\b/.test(place)) return 'nautical-club';
}

function isFortification(name) {
    return /^(?:castillo|castell)\s+\S/i.test(name) &&
        !/\b(?:ayuntamiento|ajuntament)\b/i.test(name);
}

function outdoorKind(name) {
    const place = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/^(?:(?:parque|parc|p\.) (?:natural|regional|nacional|reg\.|nac\.)|reserva natural)(?:\s|$)/.test(place)) return 'reserve';
    if (/^(?:parque|parc) (?:industrial|empresarial|comercial|tematic[oa]?|acuatic[oa]?|de atracciones|de bomberos)\b/.test(place)) return false;
    if (/^(?:parque|parc)(?:\s|$)/.test(place)) return 'park';
    if (/^(?:(?:antiguos|antics) )?(?:jardin(?:es)?|jardins?) (?:(?:de|del|botanic[oa]?|museo)\b|[ds]['’])/.test(place)) return 'garden';
    if (/^(?:jardin(?:es)?|jardins?)\b/.test(place)) return false;
}

function activityAreaName(name) {
    const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
    const industrial = /^(?:(?:poligono?|pol|parc|parque|zona|area) industrial|p i|pol ind|p ind|z i) (.+)$/.exec(plain);
    const business = /^(?:parc|parque) empresarial (.+)$/.exec(plain);
    const match = industrial || business;
    if (!match) return;
    const title = match[1].replace(/^(?:d['’]|(?:de(?: la| los| las| les)?|del|dels) )/, '');
    if (title) return { kind: industrial ? 'industry' : 'business', title };
}

function roadsideKind(name, hasServices) {
    const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/^(?:area de descanso|rest area)\b/.test(plain)) return 'rest';
    if (hasServices || /^area de servicios?\b/.test(plain)) return 'service';
}

function motorwayExit(name) {
    const numbered = /^(.*\S),\s*(\d{1,4}(?:-?[A-Z]{1,3}| (?:NORTE|SUR|ESTE|OESTE))?|(?:NORTE|SUR|ESTE|OESTE)\s*\d{1,4})$/i.exec(name);
    if (numbered) return { name: 'Salida ' + numbered[2] + ' · ' + numbered[1], exitNumber: numbered[2] };
    const unnamed = /^HIGHWAY EXIT\s+(.+)$/i.exec(name);
    if (unnamed) return { name: /^\d+$/.test(unnamed[1]) ? 'Salida de autovía' : 'Salida · ' + unnamed[1], exitNumber: '' };
}

function mergeCommercialAliases(points) {
    const commerce = new Map(), result = [];
    for (const point of points) {
        if (point.category !== 17020) {
            result.push(point);
            continue;
        }
        const name = point.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
            .replace(/\./g, ' ').replace(/\s+/g, ' ').trim()
            .replace(/^(?:(?:centro|centre|parque|parc) comercial|c c) /, '');
        if (!commerce.has(name)) commerce.set(name, []);
        const grouped = commerce.get(name), same = grouped.findIndex(other => distance(other, point) <= 100);
        if (same < 0) grouped.push(point);
        else if (point.id < grouped[same].id) grouped[same] = point;
    }
    for (const sites of commerce.values()) result.push(...sites);
    return result;
}

function amusementParkSurfaces(tiles, keys) {
    const surfaces = new Map();
    for (const [key, { terrain }] of tiles) {
        if (!keys.includes(key)) continue;
        const parks = terrain.filter(mesh => mesh.kind === 'amusementPark');
        if (parks.length) surfaces.set(key, parks);
    }
    return surfaces;
}

function amusementParkName(name) {
    return name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f\s.'’()-]/g, '');
}

function confirmAmusementParks(points, surfaces) {
    if (!points.some(point => point.category === 20060)) return points;
    const aliases = new Map(), projected = new Map(), step = cellSize * degrees;
    return points.filter(point => {
        if (point.category !== 20060) return true;
        const key = tileId(13, Math.floor(point.longitude / step), Math.floor(point.latitude / step));
        const parks = surfaces.get(key);
        if (!parks) return false;
        if (!projected.has(key)) projected.set(key, parks.map(park => ({
            points: park.points.map(vertex => ({ mercator: world(vertex, 0) }))
        })));
        const position = world(point, 0);
        if (!projected.get(key).some(park => containsSurface(park, position))) return false;

        const name = amusementParkName(point.name);
        if (!aliases.has(name)) aliases.set(name, []);
        const nearby = aliases.get(name);
        if (nearby.some(other => distance(other, point) <= 75)) return false;
        nearby.push(point);
        return true;
    });
}

function decodePois(buffer, keys, member) {
    const cells = new Map(keys.map(key => [key, []]));
    let at = 0;
    while (at < buffer.length) {
        if (at + 8 > buffer.length) throw Error('NDS POI header');
        const id = buffer.readUInt32LE(at), size = buffer.readUInt32LE(at + 4);
        at += 8;
        if (!id || size < 13 || size > 220 || at + size > buffer.length) throw Error('NDS POI record');
        const code = buffer.readUInt32LE(at), category = code & 0x1fffffff;
        const east = buffer.readInt32LE(at + 4), north = buffer.readInt32LE(at + 8);
        const hasAccess = !!(code & 0x80000000), hasServices = !!(code & 0x40000000), hasSite = !!(code & 0x20000000);
        const nameOffset = hasAccess ? 20 : hasSite ? 16 : 12;
        if (size <= nameOffset || size > nameOffset + 200 || hasAccess && category !== 219 ||
            hasServices && category !== 11020 || hasSite && !siteRelationCategories.has(category))
            throw Error('NDS POI record');
        const key = tileId(13, Math.floor(east / cellSize), Math.floor(north / cellSize));
        const cell = cells.get(key);
        if (!cell || Math.abs(north) >= 0x40000000) throw Error('NDS POI coordinates');
        const name = buffer.toString('utf8', at + nameOffset, at + size).trim();
        if (name && name.length <= 120 && !/[\x00-\x1f\x7f\ufffd]/.test(name)) {
            const point = { category, name, latitude: north * degrees, longitude: east * degrees };
            if (category === 219) Object.assign(point, motorwayExit(name));
            if (category === 11020) point.roadside = roadsideKind(name, hasServices);
            if (hasAccess) {
                const tile = buffer.readUInt32LE(at + 12), link = buffer.readUInt32LE(at + 16);
                if (tile >= 0x20000000 && tile < 0x40000000 && link < 32768) point.exitAccess = { tile, id: link };
            }
            if ((category === 21060 || category === 21090) && isFortification(name)) point.fortification = true;
            const scenic = category === 21090 && scenicKind(name);
            if (scenic) point.scenic = scenic;
            const maritime = category === 20070 && maritimeKind(name);
            if (maritime) point.maritime = maritime;
            if (category === 20030) point.outdoor = outdoorKind(name);
            if (category === 15020) {
                const area = activityAreaName(name);
                if (area) point.activity = area.kind;
            }
            const style = localPoiStyle(point);
            const protectedCandidate = !style && hasSite && category === 20030 && point.outdoor !== false && !scenicKind(name);
            if (style || protectedCandidate) {
                const type = style ? style.type : 'poi';
                point.id = member + ':' + id + ':' + type;
                if (protectedCandidate) point.protectedCandidate = true;
                if (hasSite) {
                    const parent = buffer.readUInt32LE(at + 12);
                    if (!parent || parent === id && category !== 20030) throw Error('NDS POI facility parent');
                    const site = member + ':' + parent + ':' + type;
                    if (category === 20030) {
                        if (parent !== id) point.outdoorSite = site;
                    } else point.facilityParent = site;
                    if (category === 17020) point.mapLabel = name.replace(/^.*-(?=(?:entrada|puerta|acceso) )/i, '');
                }
                cell.push(point);
            }
        }
        at += size;
    }
    return cells;
}

function poiCell(point) {
    return tileId(13, Math.floor(point.longitude / (degrees * cellSize)),
        Math.floor(point.latitude / (degrees * cellSize)));
}

function confirmProtectedSites(points, tiles, incompleteTerrain) {
    if (!points.some(point => point.protectedCandidate)) return { points, pending: [] };
    const loaded = new Map(tiles), projected = new Map(), incomplete = new Set(incompleteTerrain);
    const confirmed = [], pending = [];
    for (const point of points) {
        if (!point.protectedCandidate) {
            confirmed.push(point);
            continue;
        }
        const at = world(point, 0);
        for (const key of tileParents(poiCell(point), 11)) {
            // A partial detailed tile cannot settle whether the point
            // belongs to the protected area or let its parent override it.
            if (incomplete.has(key)) {
                pending.push(point.id);
                break;
            }
            if (!projected.has(key)) {
                const tile = loaded.get(key);
                const terrain = tile && tile.terrain;
                const coversLand = terrain && terrain.some(mesh => mesh.kind === 'land' || mesh.kind === 'protected');
                projected.set(key, coversLand ? terrain.filter(mesh => mesh.kind === 'protected').map(mesh => ({
                    points: mesh.points.map(vertex => ({ mercator: world(vertex, 0) }))
                })) : undefined);
            }
            const areas = projected.get(key);
            if (!areas) continue;
            // Use the nearest available BMD level that carries land coverage.
            // A coarser polygon must not override its more precise boundary.
            if (areas.some(area => containsSurface(area, at))) {
                const site = Object.assign({}, point, { outdoor: 'reserve' });
                delete site.protectedCandidate;
                confirmed.push(site);
            }
            break;
        }
    }
    return { points: confirmed, pending };
}

function mergeCulturalAliases(points) {
    const exhibitions = new Map(), landmarks = new Map(), information = new Map();
    const title = point => point.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
    for (const point of points) {
        const index = point.category === 21010 ? exhibitions : point.category === 21060 ? landmarks :
            point.category === 21090 && !point.scenic ? information : undefined;
        if (!index) continue;
        const key = title(point);
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(point);
    }
    if (!exhibitions.size && !landmarks.size) return points;
    const nearLandmark = (site, alias) => (!alias.fortification || site.fortification) &&
        distance(site, alias) <= (alias.fortification ? 60 : 45);
    return points.filter(point => {
        if (point.category !== 21060 && point.category !== 21070 && point.category !== 21090) return true;
        const key = title(point), exhibits = exhibitions.get(key);
        if (exhibits && exhibits.filter(site => distance(site, point) <= 70).length === 1) return false;
        if (point.category !== 21090 || point.scenic) return true;
        const sites = landmarks.get(key);
        if (!sites) return true;
        const matches = sites.filter(site => nearLandmark(site, point));
        // Keep separate pins when either side has more than one candidate.
        return matches.length !== 1 || information.get(key).some(alias => alias !== point && nearLandmark(matches[0], alias));
    });
}

function nearestPois(points, centre) {
    if (!centre) return [];
    const longitudeWeight = Math.cos(centre[0] / 1e6 * Math.PI / 180);
    const byCategory = new Map(), filtered = [];
    const score = point => {
        const longitudeDelta = ((point.longitude * 1e6 - centre[1] + 540e6) % 360e6) - 180e6;
        return Math.hypot(point.latitude * 1e6 - centre[0], longitudeDelta * longitudeWeight) -
            localPoiStyle(point).priority * 180;
    };
    const ranked = mergeCulturalAliases(points).map(point => ({ point, score: score(point) }))
        .sort((a, b) => a.score - b.score || (a.point.id < b.point.id ? -1 : 1));
    for (const { point } of ranked) {
        const alternate = point.outdoorSite || point.facilityParent && point.category !== 11030 && point.category !== 11040;
        const category = point.scenic ? localPoiStyle(point).glyph : alternate ? -point.category : point.category;
        const count = byCategory.get(category) || 0;
        if (count >= 12) continue;
        byCategory.set(category, count + 1);
        filtered.push(point);
        if (filtered.length === 112) break;
    }
    return filtered;
}

function translatedCulturalTitle(name) {
    const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    if (!/^(?:banys|banos|casa) /.test(plain)) return;
    const words = plain.split(/[\s'’]+/).filter(word => !/^(?:de|del|dels|el|la|las|les|los|l)$/.test(word));
    if (words.length >= 2) return { literal: words.join(' '),
        equivalent: words.map(word => culturalTerms.get(word) || word).join(' ') };
}

function culturalSitesFromPacket(buffer, requested, member) {
    const sites = new Map(Array.from(requested.keys(), id => [id, []]));
    let at = 0;
    while (at < buffer.length) {
        if (at + 8 > buffer.length) throw Error('NDS cultural site header');
        const id = String(buffer.readUInt32LE(at)), size = buffer.readUInt32LE(at + 4);
        at += 8;
        const group = sites.get(id);
        if (!group || group.length >= 8 || size < 13 || size > 212 || at + size > buffer.length)
            throw Error('NDS cultural site record');
        const nativeId = buffer.readUInt32LE(at), north = buffer.readInt32LE(at + 8);
        const name = buffer.toString('utf8', at + 12, at + size).trim();
        if (!nativeId || name.length > 120 || !name || /[\x00-\x1f\x7f\ufffd]/.test(name) || Math.abs(north) >= 0x40000000)
            throw Error('NDS cultural site');
        const pointId = member + ':' + nativeId + ':poi';
        if (group.some(point => point.id === pointId)) throw Error('NDS repeated cultural site');
        group.push({ id: pointId, name, category: 21060, latitude: north * degrees, longitude: buffer.readInt32LE(at + 4) * degrees });
        at += size;
    }
    return sites;
}

function createLocalPoiSource(run) {
    const cache = new Map(), culturalSites = new Map();
    let product;
    return async function read(files, version, current = () => true) {
        const empty = { points: [], incomplete: [] };
        if (!current()) return empty;
        if (product !== version) { cache.clear(); culturalSites.clear(); product = version; }
        const fresh = () => product === version && current();
        const byMember = [], incomplete = new Set();
        for (const [file, ids] of files) {
            if (byMember.length >= 3) break;
            const member = path.basename(file);
            const keys = Array.from(ids).filter(id => tileOrigin(id).level === 13).slice(0, maxCells);
            const missing = keys.filter(key => {
                const id = member + ':' + key, points = cache.get(id);
                if (!points) return true;
                cache.delete(id);
                cache.set(id, points);
                return false;
            });
            byMember.push({ file, member, keys, missing });
        }
        for (const { file, member, missing } of byMember) {
            if (!missing.length) continue;
            const coordinates = missing.map(key => {
                const { x, y } = tileOrigin(key);
                return x + ':' + y;
            });
            let cells;
            try {
                const args = [file].concat(coordinates);
                for (const command of poiCommands) {
                    try {
                        const bytes = await run([command].concat(args));
                        if (!fresh()) return empty;
                        cells = decodePois(bytes, missing, member);
                        break;
                    } catch (error) {
                        // Previous readers return status 1 for an unknown command.
                        if (!fresh()) return empty;
                        if (error.code !== 1 || command === 'map-pois') throw error;
                    }
                }
            }
            catch (_) { /* A read failure leaves these cells eligible for retry. */ }
            if (!fresh()) return empty;
            if (!cells) {
                for (const id of missing) incomplete.add(id);
                continue;
            }
            for (const [id, pois] of cells) cache.set(member + ':' + id, pois);
            while (cache.size > 48) cache.delete(cache.keys().next().value);
        }
        const selected = new Map();
        for (const { member, keys } of byMember) {
            for (const key of keys) {
                for (const item of cache.get(member + ':' + key) || []) {
                    const old = selected.get(item.id);
                    if (!old) {
                        selected.set(item.id, item);
                        continue;
                    }
                    const previousStyle = localPoiStyle(old), nextStyle = localPoiStyle(item);
                    if (nextStyle && (!previousStyle || nextStyle.priority > previousStyle.priority)) selected.set(item.id, item);
                }
            }
        }
        for (const { file, member, keys } of byMember) {
            const aliases = new Map();
            for (const point of selected.values()) {
                if (point.category !== 15060 || !point.id.startsWith(member + ':')) continue;
                const title = translatedCulturalTitle(point.name);
                if (title) aliases.set(point.id.split(':')[1], { point, title });
                if (aliases.size >= maxCulturalCandidates) break;
            }
            if (!aliases.size) continue;
            const requested = new Map(Array.from(aliases).filter(([, alias]) => !culturalSites.has(alias.point.id)));
            if (requested.size) {
                let sites;
                try {
                    const bytes = await run(['poi-cultural-sites', file].concat(Array.from(requested.keys())));
                    if (!fresh()) return empty;
                    sites = culturalSitesFromPacket(bytes, requested, member);
                } catch (_) {
                    // Without verifiable native candidates retain the catalogue points.
                }
                if (!fresh()) return empty;
                if (sites) for (const [nativeId, alias] of requested) culturalSites.set(alias.point.id, sites.get(nativeId));
            }
            const byMonument = new Map();
            for (const { point, title } of aliases.values()) {
                const matches = (culturalSites.get(point.id) || []).filter(site => {
                    if (!keys.includes(poiCell(site)) || distance(point, site) > 5) return false;
                    const candidate = translatedCulturalTitle(site.name);
                    return candidate && candidate.equivalent === title.equivalent && candidate.literal !== title.literal;
                });
                for (const monument of matches) {
                    const unique = matches.length === 1 && !byMonument.has(monument.id);
                    byMonument.set(monument.id, unique ? { alias: point, monument } : undefined);
                }
            }
            for (const [id, pair] of byMonument) {
                if (!pair) continue;
                selected.delete(pair.alias.id);
                if (!selected.has(id)) selected.set(id, pair.monument);
            }
            while (culturalSites.size > culturalSiteCacheLimit) culturalSites.delete(culturalSites.keys().next().value);
        }
        return { points: mergeCommercialAliases(selected.values()), incomplete: Array.from(incomplete) };
    };
}

module.exports = { createLocalPoiSource, decodePois, amusementParkSurfaces, amusementParkName, activityAreaName,
    confirmAmusementParks, confirmProtectedSites, maxCells, poiCell, nearestPois };
