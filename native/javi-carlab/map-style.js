'use strict';

// Semantic categories emitted by the BMW BMD decoder, in paint order.
const terrainOrder = ['sea', 'land', 'protected', 'urban', 'industrialCommercial', 'commercialArea', 'education', 'healthcare',
    'square', 'woodland', 'park', 'gardenSquare', 'cemetery', 'animalPark', 'recreation', 'golfCourse', 'amusementPark',
    'airfield', 'parkingArea', 'runway', 'beach', 'water', 'riverSurface', 'canal', 'coastalWater'];
const roadOrder = ['minorAccess', 'service', 'road', 'local', 'linked', 'collector', 'arterial', 'trunk', 'highway'];
// Projected square pixels for invisible and fully opaque vegetation.
const vegetationFade = { park: [12, 120], gardenSquare: [12, 120], woodland: [8, 80] };
const stops = [10, 12, 14, 16, 18, 19.2];

// Logical pixels at the vehicle plane. The central perspective compresses
// lines in the distance.
const roads = {
    minorAccess: { width: [.22, .30, .44, .85, 1.65, 2.45], min: 17, fade: .65, edge: 0, minScale: .34, drivingFade: .64 },
    service:   { width: [.35, .45, .70, 1.65, 3.2, 4.8], min: 15.1, fade: .60, edge: .46, minScale: .34, drivingFade: .56 },
    road:      { width: [.40, .65, .95, 2.25, 4.1, 6.0], min: 14.65, fade: .60, edge: .60, minScale: .34, drivingFade: .45 },
    local:     { width: [.45, .70, 1.45, 3.45, 5.9, 8.6], min: 14.30, fade: .68, edge: .92, minScale: .34, drivingFade: .36 },
    linked:    { width: [.65, 1.00, 2.10, 4.15, 7.0, 9.8], min: 12.4, fade: .55, edge: 1.02, minScale: .44 },
    collector: { width: [.75, 1.30, 2.75, 5.20, 8.3, 11.6], min: 11.9, fade: .65, edge: 1.23, minScale: .48 },
    arterial:  { width: [1.0, 1.95, 4.10, 7.20, 11.5, 15.7], min: 9, fade: 0, edge: 1.62 },
    trunk:     { width: [1.32, 2.58, 5.15, 8.68, 13.85, 18.6], min: 7, fade: 0, edge: 1.80 },
    highway:   { width: [1.7, 3.25, 6.25, 10.4, 16.8, 22.0], min: 7, fade: 0, edge: 2.0 }
};
// BMW coastal polygons and the marine background can meet at an
// artificial boundary within the same body of water.
const dayMarine = '#95CDE4';
const nightMarine = '#1B4860';
const nightMutedLabel = '#BED0DC';
const day = {
    overviewBackground: '#DDE5E8',
    terrain: { land: '#F0F1E9', urban: '#E8EBE9', industrialCommercial: '#DEE1E7', commercialArea: '#EEE8DA',
        education: '#E8E2ED', healthcare: '#ECDDE1', protected: '#D8E9CC', woodland: '#B3D8B9',
        square: '#DDD9CF', gardenSquare: '#CEE4D1',
        cemetery: '#D6E4D7', animalPark: '#CBE1D6',
        park: '#C4E4C9', recreation: '#BBDDCB', golfCourse: '#CBDFAF', amusementPark: '#D5E3BF',
        airfield: '#DFE3E8', parkingArea: '#CDD5DA', runway: '#BAC5CE',
        beach: '#F2E5C9', sea: dayMarine, coastalWater: dayMarine, water: '#A8D9EE', riverSurface: '#9DD2E7', canal: '#9CCFE3',
        buildingFootprint: '#CFD6D8', commercialFootprint: '#DED7C8', healthcareFootprint: '#D9C6CC',
        terminalFootprint: '#C8D1DA', landmarkFootprint: '#CBC7CB' },
    distance: [238, 245, 248, 28],
    buildings: { roof: [215, 220, 222], wall: [171, 183, 190], contrast: 23 },
    relief: { shade: [50, 64, 77], light: [255, 254, 240] },
    localRoadFadePower: 3,
    road: {
        minorAccess: ['#AEB8AC'],
        service: ['#F8F9F6', '#CFD6D1'], road: ['#F7F9F8', '#C0CBC7'], local: ['#FFFFFF', '#B9C6C1'],
        linked: ['#D6E1E9', '#A5B6C1'], collector: ['#F5F7F8', '#B4C3C8'],
        arterial: ['#D4DFE7', '#9EAFBB'], trunk: ['#C3D1DD', '#90A4B3'], highway: ['#AEBFCC', '#8298A7']
    },
    rail: '#95918C', ferry: '#366683', canalLine: '#73B2C9', roadDirection: '#636F78',
    label: { ink: '#344956', muted: '#4C656E', poi: '#405660', water: '#22546C', halo: '#F4F7F4', route: '#155395', shieldInk: '#FFFFFF' }
};
const night = {
    overviewBackground: '#17232B',
    terrain: { land: '#1E2A2F', urban: '#273542', industrialCommercial: '#343A49', commercialArea: '#3E3A34',
        education: '#393748', healthcare: '#44363D', protected: '#283D36', woodland: '#214638',
        square: '#343D46', gardenSquare: '#2D483F',
        cemetery: '#34463F', animalPark: '#384F47',
        park: '#2A5341', recreation: '#31554C', golfCourse: '#3D553F', amusementPark: '#3B503C',
        airfield: '#303B47', parkingArea: '#2D3B46', runway: '#465768',
        beach: '#484239', sea: nightMarine, coastalWater: nightMarine, water: '#163B51', riverSurface: '#1B465C', canal: '#214B5F',
        buildingFootprint: '#364656', commercialFootprint: '#44423B', healthcareFootprint: '#51424C',
        terminalFootprint: '#435361', landmarkFootprint: '#4B4B58' },
    distance: [32, 49, 66, 34],
    buildings: { roof: [65, 81, 95], wall: [48, 63, 76], contrast: 18 },
    relief: { shade: [9, 20, 32], light: [104, 123, 140] },
    localRoadFadePower: 2,
    road: {
        minorAccess: ['#536758'],
        service: ['#415262', '#293641'], road: ['#506271', '#2D3C49'], local: ['#4C5F70', '#31414F'],
        linked: ['#536A80', '#32485C'], collector: ['#5D7388', '#374C61'],
        arterial: ['#728A9D', '#435B72'], trunk: ['#7E96AA', '#4A647A'], highway: ['#8AA4B8', '#506C81']
    },
    rail: '#827E73', ferry: '#75B2D0', canalLine: '#578EA8', roadDirection: '#D5E2EB',
    label: { ink: '#DFEBF2', muted: nightMutedLabel, poi: nightMutedLabel, water: '#91CBE1', halo: '#22323F', route: '#A9D3FF', shieldInk: '#FFFFFF' }
};
const labelZoomBand = .18;
const poiLabelStyle = { size: 14, min: 16, namedSiteMin: 15.65, selectedPriority: 108 };
const overviewCityZoom = 7 - labelZoomBand;
const placeLabels = {
    municipality: { min: 11.6, max: 16.4, priority: 94, size: 21 },
    settlement: { min: 14.1, max: Infinity, priority: 83, size: 17 },
    neighbourhood: { min: 15.65, max: 17.9, priority: 74, size: 15, drivingReduction: .4 },
    landmark: { min: 14.5, max: Infinity, priority: 68, size: 15, drivingReduction: .55 }
};
const neighbourhoodLabels = {
    11: Object.assign({}, placeLabels.neighbourhood, { min: 14.45, priority: 79, size: 16 }),
    13: Object.assign({}, placeLabels.neighbourhood, { min: 15.3, priority: 76 })
};
const regionalPlaceLabels = {
    3: { min: overviewCityZoom, max: 16.4, priority: 112, size: 25 },
    5: { min: 8.5, max: 16.4, priority: 105, size: 23 },
    7: { min: 10.9, max: 16.4, priority: 99, size: 21 },
    9: { min: 11.35, max: 16.4, priority: 96, size: 21 }
};
const populationSizes = [17, 18, 19, 21, 23, 25];
const regionalPopulationLabels = {};
for (const level of Object.keys(regionalPlaceLabels)) {
    const base = regionalPlaceLabels[level];
    regionalPopulationLabels[level] = populationSizes.map((size, population) => Object.assign({}, base, {
        min: level === '5' && population >= 4 ? overviewCityZoom : base.min,
        size,
        priority: base.priority + (population - 2) * 2
    }));
}
function placeLabelStyle(kind, level, populationClass) {
    if (kind === 'neighbourhood') return neighbourhoodLabels[level] || placeLabels.neighbourhood;
    const ranked = kind === 'municipality' && regionalPlaceLabels[level];
    if (ranked) return regionalPopulationLabels[level][populationClass] || ranked;
    return placeLabels[kind || 'landmark'];
}
const surfaceLabels = {
    water: { min: 12.4, max: Infinity, priority: 68, size: 17 },
    protected: { min: 12.8, max: Infinity, priority: 66, size: 16 },
    industrial: { min: 13.65, max: Infinity, priority: 64, size: 15, drivingReduction: .55 },
    green: placeLabels.landmark
};
const streetLabels = {
    ferry: { min: 11.6, priority: 58, size: 14 },
    watercourse: { min: 12.65, priority: 61, size: 14, water: true },
    canalLine: { min: 13.15, priority: 57, size: 14, water: true },
    trunk: { min: 14.6, shieldMin: 12.35, priority: 75, size: 15 },
    highway: { min: 14.6, shieldMin: 11.6, priority: 77, size: 15 },
    arterial: { min: 14.9, shieldMin: 13.2, priority: 73, size: 15 },
    collector: { min: 15.4, shieldMin: 14.8, priority: 65, size: 14, drivingReduction: .55 },
    linked: { min: 16.8, shieldMin: 17.4, priority: 55, size: 14, drivingReduction: 1 },
    local: { min: 16.6, shieldMin: 17.4, priority: 52, size: 14, drivingReduction: 1 },
    service: { min: 18.3, shieldMin: 18.8, priority: 38, size: 13, drivingReduction: 1 },
    minorAccess: { min: 18.3, shieldMin: 18.8, priority: 35, size: 13, drivingReduction: 1 }
};
const poiGroups = [
    { id: 'road', title: 'Servicios en carretera', types: ['charger', 'parking', 'parking-covered', 'fuel', 'rest-area', 'motorway-exit'] },
    { id: 'transport', title: 'Transporte', types: ['airport', 'bus-station', 'metro', 'rail-station', 'ferry'] },
    { id: 'public-services', title: 'Salud y educación', types: ['hospital', 'education'] },
    { id: 'shopping', title: 'Compras', types: ['shopping'] },
    { id: 'sports-leisure', title: 'Deporte y ocio', types: ['sport', 'golf', 'park', 'amusement-park', 'water-sport'] },
    { id: 'coast', title: 'Costa y náutica', types: ['harbor', 'nautical-club', 'beach', 'cove'] },
    { id: 'heritage', title: 'Cultura y turismo', types: ['viewpoint', 'museum', 'landmark', 'library', 'culture'] },
    { id: 'other', title: 'Otros puntos de BMW', types: ['poi'] }
];
const poiCategories = [].concat(...poiGroups.map(group => group.types));
function poiGroupState(group, preferences) {
    const visible = group.types.filter(type => poiVisible(type, preferences)).length;
    return visible === group.types.length ? 'on' : visible === 0 ? 'off' : 'mixed';
}
function poiVisible(category, preferences) {
    if (!preferences) return true;
    const value = preferences['poi-' + category];
    if (typeof value === 'boolean') return value;
    if (category === 'charger' || category === 'parking' || category === 'fuel') return true;
    const legacy = category === 'parking-covered' ? 'parking' : 'poi';
    return preferences['poi-' + legacy] !== false;
}

const localPoiStyles = {
    11030: { type: 'parking', glyph: 'parking', label: 'Aparcamiento', min: 16.3, priority: 72 },
    11040: { type: 'parking', filter: 'parking-covered', glyph: 'parking', label: 'Aparcamiento cubierto', min: 16.1, priority: 73 },
    12000: { type: 'fuel', glyph: 'fuel', label: 'Gasolinera', min: 15.1, priority: 79 },
    13000: { type: 'charger', glyph: 'chargers', label: 'Estación de carga', min: 15, priority: 87 },
    14010: { type: 'poi', glyph: 'airport', label: 'Aeropuerto', min: 14.4, priority: 90 },
    14030: { type: 'poi', glyph: 'bus-station', label: 'Estación de autobuses', min: 16.2, priority: 67 },
    14050: { type: 'poi', filter: 'metro', glyph: 'rail-station', label: 'Estación de cercanías o metro', min: 15.4, priority: 72 },
    14060: { type: 'poi', glyph: 'ferry', label: 'Terminal de ferris', min: 14.25, priority: 83 },
    14080: { type: 'poi', glyph: 'rail-station', label: 'Estación de ferrocarril', min: 15, priority: 78 },
    15030: { type: 'poi', glyph: 'education', label: 'Universidad', min: 16.4, priority: 65 },
    15060: { type: 'poi', glyph: 'library', label: 'Biblioteca', min: 16.5, priority: 57 },
    15100: { type: 'poi', filter: 'landmark', glyph: 'town-hall', label: 'Ayuntamiento', min: 16.3, priority: 61 },
    16020: { type: 'poi', glyph: 'hospital', label: 'Centro sanitario', min: 14.9, priority: 89 },
    17020: { type: 'poi', glyph: 'shopping', label: 'Recinto comercial', min: 15.3, priority: 64 },
    20020: { type: 'poi', glyph: 'golf', label: 'Campo de golf', min: 16.7, priority: 51 },
    20040: { type: 'poi', glyph: 'sport', label: 'Instalación deportiva', min: 17.1, priority: 49 },
    20050: { type: 'poi', glyph: 'sport', label: 'Instalación deportiva', min: 16.5, priority: 55 },
    20060: { type: 'poi', glyph: 'amusement-park', label: 'Parque de atracciones', min: 15.8, priority: 63 },
    20070: { type: 'poi', glyph: 'water-sport', label: 'Instalación acuática', min: 17.1, priority: 48 },
    21010: { type: 'poi', filter: 'museum', glyph: 'landmark', label: 'Museo o sala de exposiciones', min: 16.3, priority: 65 },
    21060: { type: 'poi', glyph: 'landmark', label: 'Lugar de interés', min: 16.7, priority: 58 },
    21070: { type: 'poi', filter: 'museum', glyph: 'landmark', label: 'Museo o colección', min: 16.3, priority: 62 },
    21080: { type: 'poi', glyph: 'culture', label: 'Centro cultural', min: 16.2, priority: 63 },
    21090: { type: 'poi', filter: 'landmark', glyph: 'info', label: 'Lugar de interés', min: 17.1, priority: 48 }
};
const scenicPoiStyles = {
    beach: { type: 'poi', glyph: 'beach', label: 'Playa', min: 15.4, priority: 56 },
    cove: { type: 'poi', filter: 'cove', glyph: 'beach', label: 'Cala', min: 15.5, priority: 54 },
    viewpoint: { type: 'poi', glyph: 'viewpoint', label: 'Mirador', min: 15.5, priority: 59 }
};
const commercialAccessPoi = Object.assign({}, localPoiStyles[17020], { min: 17.8, priority: 61 });
const maritimePoiStyles = {
    harbor: { type: 'poi', glyph: 'harbor', label: 'Puerto o marina', min: 15.5, priority: 72 },
    'nautical-club': { type: 'poi', filter: 'nautical-club', glyph: 'harbor', label: 'Club náutico', min: 16.35, priority: 59 }
};
const roadsidePoi = { type: 'poi', filter: 'rest-area', glyph: 'info', label: 'Área de carretera', min: 15.15, priority: 75 };
const restAreaPoi = Object.assign({}, roadsidePoi, { glyph: 'rest-area', label: 'Área de descanso', min: 14.8, priority: 76 });
const serviceAreaPoi = Object.assign({}, roadsidePoi, { glyph: 'service-area', label: 'Área de servicio', min: 14.8, priority: 83 });
const exitPoi = { type: 'poi', glyph: 'motorway-exit', label: 'Salida de autovía', min: 14.8, priority: 85 };
const unnamedExitPoi = Object.assign({}, exitPoi, { min: 16.25, priority: 62 });
const metroPoi = Object.assign({}, localPoiStyles[14050], { glyph: 'metro', label: 'Parada de metro o tranvía' });
const commuterPoi = Object.assign({}, localPoiStyles[14050], { label: 'Estación de Cercanías' });
const localRailPoi = Object.assign({}, localPoiStyles[14050], { label: 'Estación de ferrocarril' });
const outdoorPoiStyles = {
    park: { type: 'poi', glyph: 'park', label: 'Parque', min: 16.25, priority: 57 },
    garden: { type: 'poi', glyph: 'park', label: 'Jardín', min: 16.4, priority: 57 },
    reserve: { type: 'poi', glyph: 'park', label: 'Espacio natural protegido', min: 15.1, priority: 66 }
};
const fortificationPoi = { type: 'poi', filter: 'landmark', glyph: 'castle', label: 'Castillo', min: 15.65, priority: 71 };
const industrialPoi = { type: 'poi', filter: 'poi', glyph: 'industry', label: 'Polígono industrial', min: 16.25, priority: 52 };
const businessPoi = Object.assign({}, industrialPoi, { label: 'Parque empresarial' });
function localPoiStyle(point) {
    if (point.category === 17020 && point.facilityParent) return commercialAccessPoi;
    if (point.category === 11020) return point.roadside === 'service' ? serviceAreaPoi :
        point.roadside === 'rest' ? restAreaPoi : roadsidePoi;
    if (point.category === 219 && typeof point.exitNumber === 'string') return point.exitNumber ? exitPoi : unnamedExitPoi;
    if (point.fortification) return fortificationPoi;
    if (point.category === 20030) return outdoorPoiStyles[point.outdoor];
    if (point.category === 15020) return point.activity === 'industry' ? industrialPoi :
        point.activity === 'business' ? businessPoi : undefined;
    if (point.category === 14050 && typeof point.name === 'string') {
        if (/^metro(?:val[eéè]ncia)?(?:[\s-]|$)/i.test(point.name)) return metroPoi;
        if (/^(?:renfe\s+)?cercan[ií]as(?:[\s-]|$)/i.test(point.name)) return commuterPoi;
        if (/^(?:feve|renfe)(?:[\s-]|$)/i.test(point.name)) return localRailPoi;
    }
    return (point.category === 21090 && scenicPoiStyles[point.scenic]) ||
        (point.category === 20070 && maritimePoiStyles[point.maritime]) || localPoiStyles[point.category];
}
function localPoiFilter(style) {
    return style.filter || (style.type === 'poi' ? style.glyph : style.type);
}

const localPoiColors = {
    chargers: ['#136A4A', '#8FDCB7'], fuel: ['#23665E', '#91D6D0'], parking: ['#2F5782', '#A1CAFA'],
    hospital: ['#98374D', '#F6A9B6'], transport: ['#3E527F', '#B4C7F4'],
    landmark: ['#695438', '#E4C698'], castle: ['#695438', '#E4C698'], sport: ['#3D6447', '#ABD1AE'], shopping: ['#765333', '#E5C199'],
    golf: ['#48653E', '#BCD9A0'], library: ['#315D70', '#A3CAD5'], culture: ['#784C72', '#D5B0CC'],
    'town-hall': ['#514773', '#C9BCE8'], industry: ['#455269', '#BCCBDF'],
    beach: ['#216775', '#9CDCE7'], viewpoint: ['#684C80', '#D6BCEB'],
    harbor: ['#285F83', '#91CDEF'], 'water-sport': ['#216775', '#9CDCE7'],
    park: ['#245D45', '#A4D8B6'], 'amusement-park': ['#465B35', '#C6D9A7'],
    'motorway-exit': ['#275487', '#9DC9F2'], 'service-area': ['#235C79', '#9ACEE7'], common: ['#42576C', '#B9CCDB']
};
function localPoiColor(glyph, dark) {
    const group = /^(rail-station|metro|bus-station|airport|ferry)$/.test(glyph) ? 'transport' : glyph;
    return (localPoiColors[group] || localPoiColors.common)[dark ? 1 : 0];
}
const poiZoomFade = .35, landmarkDetailZoom = 18.6;
const poiMapZoom = localPoiStyles[14010].min - poiZoomFade, mapPoiQueryZoom = 15.5;
const roadShieldColors = { european: '#287453', national: '#9D4246', motorway: '#2F5782', regional: '#445F64' };
const route = {
    day: { ink: '#2375CD', edge: '#F5F8FC', arrow: '#ffffff', arrowEdge: '#1553b3' },
    night: { ink: '#74C0FF', edge: '#143A5C', arrow: '#10396b', arrowEdge: '#74C0FF' }
};
const unit = value => Math.max(0, Math.min(1, value));
const interpolate = (a, b, t) => a + (b - a) * unit(t);

function mainWidth(values, zoom) {
    for (let i = 1; i < stops.length; i++) {
        if (zoom <= stops[i]) return interpolate(values[i - 1], values[i], (zoom - stops[i - 1]) / (stops[i] - stops[i - 1]));
    }
    return values[values.length - 1];
}

function withOpacity(color, opacity) {
    if (opacity >= 1) return color;
    if (Array.isArray(color))
        return [color[0], color[1], color[2], Math.round((color.length > 3 ? color[3] : 255) * opacity)];
    const value = Number.parseInt(color.slice(1), 16);
    return [value >>> 16, value >>> 8 & 255, value & 255, Math.round(255 * opacity)];
}

const tunnelPalettes = new WeakMap();
function tunnelColors(profile) {
    let colors = tunnelPalettes.get(profile);
    if (colors) return colors;
    colors = Object.create(null);
    const { mix } = require('./vendor/kit_canvas');
    const ground = profile.terrain.land, strength = .57;
    // Match the tone of a single underground stroke on the base terrain.
    // Its paint remains uniform where consecutive round joins overlap.
    for (const kind of roadOrder) {
        const [ink, casing] = profile.road[kind];
        const bare = mix(ground, ink, strength);
        const border = casing && mix(ground, casing, strength);
        colors[kind] = { ink: border ? mix(border, ink, strength) : bare, bare, casing: border };
    }
    tunnelPalettes.set(profile, colors);
    return colors;
}

function roadOpacity(rule, zoom) {
    return rule.fade ? unit((zoom - rule.min) / rule.fade) : +(zoom >= rule.min);
}

function roadStyles(zoom, profile, detailReduction = 0) {
    const styles = Object.create(null);
    const underground = tunnelColors(profile);
    for (const kind of roadOrder) {
        const rule = roads[kind], colors = profile.road[kind];
        const visibility = roadOpacity(rule, zoom);
        if (!visibility) continue;
        const reduction = 1 - unit(detailReduction * (rule.drivingFade || 0));
        // Help narrow local streets separate from the terrain before their
        // casing becomes visible, with a gentler entry in the night palette.
        const fadePower = kind === 'local' && profile.localRoadFadePower;
        const opacity = (fadePower ? 1 - (1 - visibility) ** fadePower : visibility) * reduction;
        if (!opacity) continue;
        const width = mainWidth(rule.width, zoom);
        const edge = colors[1] && Math.min(rule.edge, Math.max(0, (width - 1.3) * .27));
        const tunnel = underground[kind], tunnelOpacity = visibility * reduction;
        styles[kind] = { ink: withOpacity(colors[0], opacity), width, minScale: rule.minScale,
            casing: edge ? withOpacity(colors[1], opacity) : undefined, edge: edge || 0,
            tunnel: { ink: withOpacity(edge ? tunnel.ink : tunnel.bare, tunnelOpacity),
                casing: edge ? withOpacity(tunnel.casing, tunnelOpacity) : undefined } };
    }
    return styles;
}

function railwayStyle(zoom, profile) {
    const opacity = unit((zoom - 12.6) / 1.1);
    if (!opacity) return;
    return { ink: withOpacity(profile.rail, opacity), width: mainWidth([.35, .50, .83, 1.25, 1.75, 2.15], zoom) };
}

function ferryStyle(zoom, profile) {
    return { ink: withOpacity(profile.ferry, .82), width: mainWidth([1.2, 1.35, 1.5, 1.7, 1.95, 2.2], zoom),
        dash: 6, gap: 8, solidBelow: 0 };
}

function watercourseStyle(zoom, profile) {
    const opacity = unit((zoom - 11.6) / 1.2);
    if (!opacity) return;
    return { ink: withOpacity(profile.terrain.water, opacity), edge: 0,
        width: mainWidth([.48, .85, 1.65, 2.45, 3.25, 4], zoom) };
}

function roadDirectionStyle(zoom, profile) {
    const opacity = unit((zoom - 18) / .64);
    if (opacity) return withOpacity(profile.roadDirection, opacity);
}

function canalStyle(zoom, profile) {
    const opacity = unit(zoom - 10.8);
    if (!opacity) return;
    return { ink: withOpacity(profile.canalLine, opacity), edge: 0,
        width: mainWidth([.60, .98, 1.35, 1.85, 2.45, 3.05], zoom) };
}

function visibleLineKinds(zoom) {
    const kinds = roadOrder.filter(kind => roadOpacity(roads[kind], zoom));
    kinds.push('ferry');
    if (canalStyle(zoom, day)) kinds.push('canalLine');
    if (watercourseStyle(zoom, day)) kinds.push('watercourse');
    if (railwayStyle(zoom, day)) kinds.push('rail');
    return kinds;
}

function routeStyle(zoom, dark) {
    const width = mainWidth([4, 4.4, 5.2, 6, 7.2, 8], zoom);
    return Object.assign({ width, outer: width + 3.5 }, route[dark ? 'night' : 'day']);
}

module.exports = { terrainOrder, roadOrder, vegetationFade, roadStyles, railwayStyle, ferryStyle, watercourseStyle, roadDirectionStyle, canalStyle, visibleLineKinds,
    withOpacity, day, night,
    labelZoomBand, poiLabelStyle, placeLabels, placeLabelStyle, surfaceLabels, streetLabels, roadShieldColors, routeStyle, localPoiStyle, localPoiFilter, localPoiColor,
    poiGroups, poiCategories, poiGroupState, poiVisible, poiZoomFade, landmarkDetailZoom, poiMapZoom, mapPoiQueryZoom };
