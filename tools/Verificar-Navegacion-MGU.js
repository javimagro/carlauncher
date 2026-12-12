'use strict';

// Local verification against the privately extracted catalog, never copy the catalog into the repo.
const fs = require('fs');
const assert = require('assert');
const { services, instance } = require('../apps/javi_carlauncher/navegacion-bmw');
const { contracts } = require('../apps/javi_carlauncher/navegacion-acciones');
const displayServices = require('../apps/javi_carlauncher/navegacion-pantallas').services;
const manifest = require('../apps/javi_carlauncher/package/manifest.json');
const catalog = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const expected = {};
function inherited(c, section, name) {
    return c && (c[section] && c[section][name] || c.extends && inherited(catalog.interfaces[c.extends], section, name));
}
for (const d of Object.keys(services).map((k) => services[k]).concat(Object.keys(contracts).map((k) => contracts[k]), Object.keys(displayServices).map((k) => displayServices[k]))) {
    const c = catalog.interfaces[d.name];
    assert(c, d.name);
    const usedInstance = d.instance || instance;
    assert.strictEqual(catalog.instanceIDs[d.name][usedInstance], usedInstance === '1' ? 1 : 128);
    const permissions = expected[d.name] || (expected[d.name] = { instances: [usedInstance] });
    if (d.attributes) {
        permissions.attributes = permissions.attributes || {};
        const fields = Array.isArray(d.attributes) ? d.attributes : Object.keys(d.attributes);
        for (const name of fields) {
            const mode = Array.isArray(d.attributes) ? 'rs' : d.attributes[name];
            assert(c.fields[name].getter && (!mode.includes('s') || c.fields[name].notifier) && (!mode.includes('w') || c.fields[name].setter), name);
            const combined = (permissions.attributes[name] || '') + mode;
            permissions.attributes[name] = 'rsw'.split('').filter((m) => combined.includes(m)).join('');
        }
    }
    if (d.methods) { permissions.methods = Array.from(new Set((permissions.methods || []).concat(d.methods))); d.methods.forEach((m) => assert(inherited(c, 'methods', m), d.name + '.' + m)); }
    if (d.broadcasts) { permissions.broadcasts = Array.from(new Set((permissions.broadcasts || []).concat(d.broadcasts))); d.broadcasts.forEach((e) => assert(inherited(c, 'events', e), e)); }
}
Object.keys(expected).forEach((name) => {
    if (name === displayServices.hud.name) { // Also used by vehicle telemetry.
        assert.deepStrictEqual(manifest.proxies[name].instances, expected[name].instances);
        Object.keys(expected[name].attributes).forEach((a) => assert.strictEqual(manifest.proxies[name].attributes[a], expected[name].attributes[a]));
    } else assert.deepStrictEqual(manifest.proxies[name], expected[name]);
});
const routing = catalog.interfaces[services.routing.name];
assert.deepStrictEqual(routing.methods.exportActiveRoute.inputs.map((p) => p.name), ['referencingMethod']);
assert.strictEqual(routing.events.routeExported.outputs.find((p) => p.name === 'encodedRoute').dataRef, 'ByteBuffer');
const types = catalog.datatypes;
const ns = 'de.bmw.infotainment.navigation.';
const positioning = ns + 'positioning.Positioning', chassis = 'de.bmw.chassis.SpeedAcceleration';
assert.strictEqual(catalog.instanceIDs[positioning].Main_Instance, 128);
assert.strictEqual(catalog.interfaces[positioning].fields.currentLocation.getter.id, 1);
assert.strictEqual(catalog.interfaces[positioning].fields.currentLocation.notifier.id, 32769);
assert.strictEqual(catalog.interfaces[positioning].fields.currentLocation.dataRef, ns + 'PositioningTypes.CurrentLocation');
assert.strictEqual(manifest.proxies[positioning].attributes.currentLocation, 'rs');
assert.strictEqual(catalog.instanceIDs[chassis]['1'], 1);
assert.strictEqual(catalog.interfaces[chassis].fields.drivingDirection.getter.id, 1);
assert.strictEqual(catalog.interfaces[chassis].fields.drivingDirection.notifier.id, 32782);
assert.strictEqual(manifest.proxies[chassis].attributes.drivingDirection, 'rs');
assert.strictEqual(types[ns + 'NaviCommonTypes.DirectionAbsolute'].dataRef, ns + 'CommonTypes.Angle');
assert.strictEqual(types[ns + 'PositioningTypes.CurrentLocation'].members.find(m => m.name === 'heading').dataRef,
    ns + 'NaviCommonTypes.DirectionAbsolute');
assert.strictEqual(types[ns + 'RoutingTypes.ReferencingMethod'].items.POLYLINE, 3);
assert(types[ns + 'RoutingTypes2.RouteTripDefinition'].members.some((m) => m.name === 'routeIdentifer'));
assert(types[ns + 'GuidingTypes.DestinationInfo'].members.some((m) => m.name === 'isChargingStation'));
assert(types[ns + 'RoutingTypes.ERoutePreference'].members.some((m) => m.name === 'minSoCAtFinalDestination'));
const poi = catalog.interfaces[contracts.poi.name], fts = catalog.interfaces[contracts.search.name];
assert.strictEqual(fts.methods.setConfiguration.methodId, 56);
assert.deepStrictEqual(fts.methods.setConfiguration.inputs.map((p) => p.name), ['sessionID', 'searchConfigurations']);
const configuration = types[ns + 'FreeTextSearchTypes.SearchConfiguration'];
assert.strictEqual(configuration.type, 'map');
assert.strictEqual(configuration.keyDataRef, 'Utf8D');
assert.strictEqual(configuration.valueDataRef, ns + 'FreeTextSearchTypes.SearchParameter');
assert.strictEqual(types[configuration.valueDataRef].type, 'union');
assert(types[configuration.valueDataRef].members.some((m) => m.name === 'stringParam' && m.dataRef === 'Utf8D'));
for (const pair of [[fts, 'createSession'], [poi, 'createPOISearchSession'], [catalog.interfaces[contracts.guidance.name], 'stopGuidance']]) {
    assert.deepStrictEqual(pair[0].methods[pair[1]].inputs, [], pair[1] + ' must use the no-input SDK signature');
}
function member(type, name) { return types[type].members.find((m) => m.name === name).dataRef; }
const routeInfoKeys = types[ns + 'RoutingTypes.RouteInfoKey'].items;
assert.strictEqual(routeInfoKeys.CHARGING_INFO, 17);
assert.strictEqual(routeInfoKeys.TRAFFIC_STATUS, 9);
const routeInfoUpdate = catalog.interfaces[services.trips.name].events.routeInfoUpdate;
assert.strictEqual(routeInfoUpdate.outputs[0].dataRef, ns + 'NaviCommonTypes.RouteIdentifier');
assert.strictEqual(routeInfoUpdate.outputs[1].dataRef, ns + 'RoutingTypes2.RouteInfoElement');
assert.strictEqual(member(ns + 'RoutingTypes.RouteInfoValues', 'trafficStatus'), ns + 'RoutingTypes.TrafficStatus');
assert.strictEqual(member(ns + 'RoutingTypes.TrafficStatus', 'roadBlocked'), 'Bool');
assert.strictEqual(member(ns + 'RoutingTypes.TrafficStatus', 'delay'), ns + 'NavigationDataTypes.Duration');
assert.deepStrictEqual(types[ns + 'RoutingTypes.TrafficOnrouteStatus'].items, { GREEN: 1, YELLOW: 2, RED: 3 });
const trafficValidation = ns + 'TrafficSituationValidationDataTypes.';
assert.strictEqual(member(ns + 'RoutingTypes.TrafficStatus', 'trafficSituationValidation'), trafficValidation + 'TrafficSituationValidation');
assert.strictEqual(member(trafficValidation + 'TrafficSituationValidation', 'trafficSituation'), trafficValidation + 'TrafficSituation');
const trafficSituation = types[trafficValidation + 'TrafficSituation'].items;
assert.deepStrictEqual(trafficSituation, { FREE_FLOW_TRAFFIC: 1, HEAVY_TRAFFIC: 2, SLOW_TRAFFIC: 3,
    QUEUING_TRAFFIC: 4, STATIONARY_TRAFFIC: 5 });
const segmentStatus = types[ns + 'RoutingTypes.DestinationStatus'].items;
assert.deepStrictEqual([segmentStatus.ACTIVATED, segmentStatus.UPCOMING], [2, 4]);
const timebase = types[ns + 'TimeDataTypes.Timebase'].items;
assert.deepStrictEqual([timebase.MILLISECONDS, timebase.SECONDS, timebase.MINUTES, timebase.HOURS], [1, 2, 3, 4]);
assert.strictEqual(poi.events.searchStatus.outputs.find((m) => m.name === 'searchState').dataRef, ns + 'POISearchTypes.SearchState');
assert.strictEqual(member(ns + 'POISearchTypes.SearchState', 'searchStatus'), ns + 'NaviCommonTypes.SearchStatus');
assert.strictEqual(fts.events.searchStatus.outputs.find((m) => m.name === 'searchState').dataRef, ns + 'NaviCommonTypes.SearchStatus');
assert.strictEqual(types[ns + 'NaviCommonTypes.SearchStatus'].items.FINISHED, 3);
assert.strictEqual(member(ns + 'POICategoryTreeTypes.POICategoryItem', 'categoryId'), ns + 'NavigationDataTypes.PoiCategoryId');
assert.strictEqual(types[ns + 'POISearchTypes.SpecialCategoryType'].items.CHARGING_STATION, 3);
assert.strictEqual(member(ns + 'POISearchTypes.POIResultList', 'poiResultElement'), ns + 'POISearchTypes.POIResultElement');
assert.strictEqual(types[ns + 'POISearchTypes.SpecialCategoryType'].items.PARKING_ASSISTANT, 1);
assert.strictEqual(types[ns + 'POISearchTypes.SpecialCategoryType'].items.CHARGING_STATION, 3);
assert.strictEqual(catalog.interfaces[services.guidance.name].fields.currentRoad.dataRef, ns + 'GuidingTypes.Description');
assert.strictEqual(types['de.bmw.infotainment.util.ListTypes.ListKey'].dataRef, 'UInt32');
const detailValue = ns + 'POISearchTypes.POIDetailValue';
assert.strictEqual(member(detailValue, 'attributeValue'), ns + 'POICategoryTreeTypes.POICategoryAttribute');
assert.strictEqual(member(detailValue, 'attributeList'), ns + 'POISearchTypes.POIAttributeList');
assert.deepStrictEqual(poi.methods.setRoute.inputs.map(m => m.name), ['sessionID', 'routeIdentifier']);
assert.strictEqual(member(ns + 'POISearchTypes.POIResultElement', 'sideOfRoute'), ns + 'POISearchTypes.SideOfRoute');
assert.deepStrictEqual(catalog.interfaces[contracts.guidance.name].methods.startGuidance2.inputs.map(m => m.name), ['route', 'startGuidanceInfo']);
assert.deepStrictEqual(poi.methods.registerPoiDetail.inputs.map(m => m.name), ['sessionID', 'poiID']);
assert.strictEqual(poi.events.poiDetailUpdated.outputs[0].dataRef, ns + 'POISearchTypes.PoiDetailList');
assert.strictEqual(member(ns + 'POISearchTypes.PoiDetailList', 'handle'), ns + 'NaviCommonTypes.SessionID');
assert.strictEqual(member(ns + 'GuidingTypes.DestinationManeuver', 'chargingInfo'), ns + 'GuidingTypes.OptionalChargingStationInfo');
assert.deepStrictEqual(types[ns + 'NavigationDataTypes.ChargingStationAvailability'].items, { AVAILABLE: 3, SCARCE: 2, UNAVAILABLE: 1, UNKNOWN: 0 });
const rendered = catalog.interfaces[displayServices.rendered.name], gt = ns + 'GuidingTypes.';
const guidance = catalog.interfaces[services.guidance.name];
const routeChanged = guidance.events.activeRouteChanged;
assert.strictEqual(routeChanged.eventId, 32802);
assert.deepStrictEqual(routeChanged.eventgroups, [34]);
assert.strictEqual(routeChanged.selective, false);
assert.deepStrictEqual(routeChanged.outputs, [{ name: 'routeChangeCause', dataRef: gt + 'RouteChangeCause' }]);
assert.deepStrictEqual(types[gt + 'RouteChangeCause'].items, { DESTINATION_CHANGED: 1, DEVIATION: 2, DETOUR: 3 });
assert.strictEqual(guidance.fields.conclusiveDart.dataRef, gt + 'ConclusiveDart');
assert.strictEqual(member(gt + 'ConclusiveDart', 'maneuver'), gt + 'GuidanceEventUnion');
assert.strictEqual(member(gt + 'GuidanceEventUnion', 'branch'), gt + 'Branch');
assert.strictEqual(member(gt + 'GuidanceEventUnion', 'intersection'), gt + 'Intersection');
assert.strictEqual(member(gt + 'Intersection', 'roadlinks'), gt + 'OptionalRoadLinks');
assert.strictEqual(member(gt + 'GuidanceEventUnion', 'roundabout'), gt + 'Roundabout');
assert.strictEqual(member(gt + 'Roundabout', 'roadlinks'), gt + 'OptionalRoadLinks');
assert.strictEqual(member(gt + 'Branch', 'roadlinks'), gt + 'OptionalRoadLinks');
assert.strictEqual(member(gt + 'OptionalRoadLinks', 'value'), gt + 'RoadLinks');
const branch = types[gt + 'BranchType'].items;
assert.deepStrictEqual([branch.HIGHWAY_OUT_LEFT, branch.HIGHWAY_OUT_RIGHT, branch.HIGHWAY_OUT_STRAIGHT], [6, 7, 8]);
assert.strictEqual(member(gt + 'RoadLinks', 'entryLink'), gt + 'LinkInfo');
assert.strictEqual(member(gt + 'RoadLinks', 'exitLink'), gt + 'LinkInfo');
assert.strictEqual(member(gt + 'RoadLinks', 'turningPoint'), ns + 'NavigationDataTypes.Wgs84Coordinate3D');
const eventList = catalog.interfaces[ns + 'guiding.GuidanceEventList'].methods.queryContent;
assert.strictEqual(eventList.methodId, 4);
assert.deepStrictEqual(eventList.outputs.map(p => p.dataRef),
    [gt + 'GuidanceEventListError', gt + 'ViewContent', gt + 'GuidingDistances']);
assert.strictEqual(member(gt + 'ViewContent', 'eventsInView'), gt + 'GuidanceEventUnion');
assert.strictEqual(member(gt + 'GuidanceEventUnion', 'trafficFlowItem'), gt + 'TrafficFlowItem');
assert.strictEqual(types[gt + 'TrafficFlowItem'].extends, gt + 'GuidanceRangedEvent');
assert.strictEqual(types[gt + 'GuidanceRangedEvent'].extends, gt + 'GuidanceEvent');
assert.strictEqual(member(gt + 'GuidanceRangedEvent', 'length'), 'Double');
assert.strictEqual(member(gt + 'GuidanceEvent', 'distanceToDestination'), 'Double');
assert.strictEqual(member(gt + 'GuidanceEvent', 'unreliable'), 'Bool');
assert.strictEqual(member(gt + 'GuidanceEvent', 'sourceId'), gt + 'SourceId');
assert.strictEqual(types[gt + 'SourceId'].type, 'union');
assert.deepStrictEqual(types[gt + 'TrafficFlow'].items, { GRAY: 1, GREEN: 2, INVISIBLE: 0, ORANGE: 4, RED: 5, YELLOW: 3 });
const anchor = ns + 'MapControlTypes.MapElementActiveRoute', distanceType = ns + 'NaviCommonTypes.Distance';
assert.strictEqual(member(anchor, 'coordinate'), ns + 'NavigationDataTypes.Wgs84Coordinate3D');
assert.strictEqual(member(anchor, 'routeIdentifier'), ns + 'NaviCommonTypes.RouteIdentifier');
assert.strictEqual(member(anchor, 'tripSegmentId'), ns + 'NavigationDataTypes.TripSegmentID');
assert.strictEqual(member(anchor, 'distanceToFinalDestination'), distanceType);
assert.strictEqual(member(anchor, 'distanceToNextDestination'), distanceType);
assert.strictEqual(member(distanceType, 'rawLengthMeter'), 'Double');
assert.strictEqual(member(anchor, 'distanceCCPToFinalDestination'), distanceType);
const widget = catalog.interfaces[ns + 'trafficwidget.TrafficWidget'].fields.trafficLineForActiveGuidedRoute;
const wt = ns + 'TrafficWidgetDataTypes.';
assert.deepStrictEqual([widget.getter.id, widget.notifier.id, widget.notifier.eventgroups], [1, 0x8001, [1]]);
assert.strictEqual(widget.dataRef, wt + 'TrafficLine');
assert.strictEqual(member(wt + 'TrafficLine', 'items'), wt + 'TrafficItem');
assert.strictEqual(member(wt + 'TrafficItem', 'trafficFlow'), wt + 'TrafficFlow');
for (const name of ['ccpDistanceToHorizont', 'length'])
    assert.strictEqual(member(wt + 'TrafficLine', name), 'Float');
for (const name of ['startDistanceToHorizont', 'endDistanceToHorizont'])
    assert.strictEqual(member(wt + 'TrafficFlow', name), 'Float');
assert.strictEqual(member(wt + 'TrafficFlow', 'levelOfService'), ns + 'TrafficDataTypes.LevelOfService');
assert.deepStrictEqual(types[ns + 'TrafficDataTypes.LevelOfService'].items, {
    TRAFFIC_FLOW_UNKNOWN: 1, FREE_TRAFFIC_FLOW: 2, HEAVY_TRAFFIC: 3, SLOW_TRAFFIC: 4, QUEUING_TRAFFIC: 5,
    STATIONARY_TRAFFIC: 6, NO_TRAFFIC_FLOW: 7
});
const export2 = catalog.interfaces[services.trips.name].methods.exportActiveRoute;
assert.deepStrictEqual(export2.inputs.map(p => [p.name, p.dataRef]),
    [['referencingMethod', ns + 'RoutingTypes.ReferencingMethod'], ['encodingDistance', distanceType]]);
assert.strictEqual(member(gt + 'LinkInfo', 'linkDescriptor'), ns + 'NDSTypes.LinkDescriptor');
assert.strictEqual(member(gt + 'LinkInfo', 'startPointCoordinate'), ns + 'NavigationDataTypes.Wgs84Coordinate3D');
assert.strictEqual(member(gt + 'LinkInfo', 'endPointCoordinate'), ns + 'NavigationDataTypes.Wgs84Coordinate3D');
assert.strictEqual(member(ns + 'NDSTypes.LinkDescriptor', 'linkId'), ns + 'NDSTypes.LinkId');
assert.strictEqual(member(ns + 'NDSTypes.TileDescriptor', 'tileId'), ns + 'NDSTypes.TileId');
const voice = catalog.interfaces[contracts.guidance.name].fields.voiceGuidanceEnabled;
assert.strictEqual(voice.dataRef, 'Bool');
assert.deepStrictEqual([voice.getter.id, voice.setter.id, voice.notifier.id, voice.notifier.eventgroups], [18, 19, 32784, [16]]);
assert.deepStrictEqual(types[gt + 'DisplayType'].items, { CID: 1, HUD: 3, IC: 2, NONE: 0 });
const nativeTypes = require('../native/javi-carlab/navigation-displays').types;
Object.keys(nativeTypes).forEach((name, index) => assert.strictEqual(types[gt + 'RenderedContentType'].items[name], index));
for (const method of ['getViewConfig', 'getViewContent']) assert.deepStrictEqual(rendered.methods[method].inputs.map((p) => p.name), ['viewId']);
assert.strictEqual(member(gt + 'RenderedContentConfig', 'targetUI'), gt + 'DisplayType');
assert.strictEqual(member(gt + 'RenderedContent', 'configSequenceId'), gt + 'SequenceNumber');
assert.strictEqual(member(gt + 'RenderedContent', 'type'), gt + 'RenderedContentFullType');
assert.strictEqual(member(gt + 'RenderedContent', 'preview'), 'Bool');
const inf = 'de.bmw.infotainmenttypes.InfotainmentTypes.';
assert.strictEqual(catalog.interfaces[displayServices.hud.name].fields.statusHUDSelection.dataRef, inf + 'StatusHUDSelection2Wrapper');
assert.strictEqual(types[inf + 'StatusBacklightHUD3'].items.HUD_ANZEIGEBEREIT, 2);
assert.strictEqual(types[inf + 'StandscreenHUD'].items.NAVIGATIONSKARTE, 1);
console.log('Navegación: ' + Object.keys(expected).length + ' interfaces; permisos, ruta, HUD/cuadro, tipos de escena y secuencias verificados.');
