'use strict';

const names = ['NONE', 'STRAIGHT_ON', 'LEFT', 'SLIGHT_LEFT', 'HARD_LEFT', 'RIGHT', 'SLIGHT_RIGHT', 'HARD_RIGHT', 'UTURN_RIGHT', 'UTURN_LEFT'];
function description(value) {
    return value && Array.isArray(value.elements) ? value.elements.map((e) => typeof e.text === 'string' ? e.text : '')
        .filter(Boolean).join(' ').replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 140) : '';
}
function roadPoint(point) {
    if (point && point.coordinatesValid === true && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 &&
        Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180)
        return { latitude: point.latitude, longitude: point.longitude };
}
function exitLink(value) {
    if (!value || !value.linkDescriptor) return;
    const { tileDescriptor, linkId } = value.linkDescriptor;
    const tile = tileDescriptor && tileDescriptor.tileId;
    if (!Number.isInteger(tile) || tile < 0x20000000 || tile >= 0x40000000 ||
        !Number.isInteger(linkId) || linkId < 0 || linkId >= 32768) return;
    const from = roadPoint(value.startPointCoordinate), to = roadPoint(value.endPointCoordinate);
    if (from && to && (from.latitude !== to.latitude || from.longitude !== to.longitude)) return { tile, id: linkId, from, to };
}
function instruction(dart) {
    const u = dart && dart.maneuver;
    if (!u) return null;
    const kind = ['intersection', 'roundabout', 'branch', 'destinationManeuver'].find((key) => u[key]);
    if (!kind || u[kind].unreliable === true) return null;
    const item = u[kind], distance = item.formattedDistance && item.formattedDistance.rawDistance;
    let direction = typeof item.direction === 'number' ? names[item.direction] : item.direction;
    if (kind === 'branch') {
        const branch = item.branchType;
        if ([1, 3, 6, 9, 11, 'BRANCH_LEFT', 'HIGHWAY_IN_LEFT', 'HIGHWAY_OUT_LEFT', 'FORK_LEFT', 'TRIPLE_FORK_LEFT'].includes(branch)) direction = 'SLIGHT_LEFT';
        else if ([2, 4, 7, 10, 12, 'BRANCH_RIGHT', 'HIGHWAY_IN_RIGHT', 'HIGHWAY_OUT_RIGHT', 'FORK_RIGHT', 'TRIPLE_FORK_RIGHT'].includes(branch)) direction = 'SLIGHT_RIGHT';
        else direction = [5, 8, 13, 'HIGHWAY_IN_STRAIGHT', 'HIGHWAY_OUT_STRAIGHT', 'TRIPLE_FORK_STRAIGHT'].includes(branch) ? 'STRAIGHT_ON' : 'NONE';
    }
    const result = { kind, direction: names.includes(direction) ? direction : 'NONE',
        metres: Number.isFinite(distance) && distance >= 0 ? distance : null,
        road: description(item.description), exit: kind === 'roundabout' && Number.isInteger(item.exitNumber) ? item.exitNumber : null };
    const roads = item.roadlinks && item.roadlinks.value;
    if (kind === 'branch' && [6, 7, 8, 'HIGHWAY_OUT_LEFT', 'HIGHWAY_OUT_RIGHT', 'HIGHWAY_OUT_STRAIGHT'].includes(item.branchType)) {
        result.highwayExit = true;
        if (roads) {
            const outgoing = exitLink(roads.exitLink), incoming = exitLink(roads.entryLink);
            if (outgoing) outgoing.outgoing = true;
            const links = [outgoing, incoming].filter(Boolean);
            if (links.length) result.exitLinks = links;
        }
        const junction = roads && roadPoint(roads.turningPoint);
        if (junction) result.exitPoint = junction;
    } else if (roads && (kind === 'intersection' || kind === 'branch')) {
        const junction = roadPoint(roads.turningPoint);
        if (junction) result.turnPoint = junction;
    } else if (kind === 'roundabout' && roads && roads.exitLink) {
        const from = roadPoint(roads.exitLink.startPointCoordinate), to = roadPoint(roads.exitLink.endPointCoordinate);
        if (from && to) result.roundaboutExit = { from, to };
    }
    const charging = kind === 'destinationManeuver' && item.chargingInfo && item.chargingInfo.value;
    if (charging) {
        const availability = ['UNKNOWN', 'UNAVAILABLE', 'SCARCE', 'AVAILABLE'];
        const plugs = ['', 'TYPE1', 'TYPE2', 'GBT_AC', 'GBT_DC', 'CHADEMO', 'COMBO1', 'COMBO2'];
        const status = typeof charging.availability === 'number' ? availability[charging.availability] : charging.availability;
        result.charging = { availability: availability.includes(status) ? status : 'UNKNOWN',
            plugs: Array.isArray(charging.plugTypes) ? Array.from(new Set(charging.plugTypes.slice(0, 12)
                .map(v => typeof v === 'number' ? plugs[v] : v).filter(v => v && plugs.includes(v)))) : [] };
    }
    return result;
}
module.exports = { instruction, description };
