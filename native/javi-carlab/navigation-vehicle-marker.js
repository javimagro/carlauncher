'use strict';

const { makeLayer } = require('./vendor/kit_record');

const upright = new Map();
const grayscale = new Map();
const size = 64;
function navigationMarkerScale(orientation) {
    return orientation === 'heading' ? 1.26 : 1.9;
}

// Rotate the arrow's footprint around its GPS anchor before projecting the bevel.
function gray(color) {
    let value = grayscale.get(color);
    if (!value) {
        const rgb = parseInt(color.slice(1), 16);
        const light = Math.round((rgb >> 16) * .2126 + (rgb >> 8 & 255) * .7152 + (rgb & 255) * .0722);
        value = [light, light, light, 255];
        grayscale.set(color, value);
    }
    return value;
}
function paint(cv, cx, cy, bearing, night, streetArrow, scale, estimated) {
    const angle = bearing * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const tilt = streetArrow ? .33 : .81, width = streetArrow ? .69 : 1;
    const vertex = ([x, y, z = 0]) => [cx + (x * cos - y * sin) * width * scale,
        cy + ((x * sin + y * cos) * tilt - z) * scale];
    function face(points, first, second, third) {
        if (estimated) {
            first = gray(first); second = second && gray(second); third = third && gray(third);
        }
        const p = points.map(vertex);
        if (p.length === 3) return cv.triangle(p, first, second || first, third || second || first);
        const colors = points.map(a => a[0] <= 0 ? first : second || first);
        for (let i = 2; i < p.length; i++) cv.triangle([p[0], p[i - 1], p[i]], colors[0], colors[i-1], colors[i]);
    }
    function stroke(points, width, color) { cv.polyline(points.map(vertex), width * scale, estimated ? gray(color) : color); }
    function shadow(outline) {
        const projected = outline.map(vertex).map(([x, y]) => [x + 2 * scale, y + 3 * scale]);
        for (let i = 2; i < projected.length; i++)
            cv.triangle([projected[0], projected[i - 1], projected[i]], [11, 17, 26, 95]);
        cv.polyline(projected.concat([projected[0]]), 4 * scale, [11, 17, 26, 42]);
    }
    const foot = [[0,-28],[22,20],[0,9],[-22,20]];
    if (streetArrow) {
        const crown = foot.map(([x, y]) => [x, y, 2]);
        shadow(foot);
        face([foot[3], foot[2], crown[2], crown[3]], '#A13B22', '#CB4621');
        face([foot[2], foot[1], crown[1], crown[2]], '#823521', '#AD3D21');
        face([crown[0], crown[3], crown[2]], '#FFC069', '#FC681D', '#F28A39');
        face([crown[0], crown[2], crown[1]], '#FF9C4B', '#EB6321', '#CE4220');
        stroke([crown[0], crown[3]], 0.9, night ? '#FFD193' : '#FFC477');
        return;
    }
    const bevel = foot.map(([x,y]) => [x * .94, y * .94, 3]);
    const ridge = [0,8,9];
    shadow(foot);
    foot.forEach((a,i) => {
        const j = (i + 1) % 4;
        face([a,foot[j],bevel[j],bevel[i]], i < 2 ? '#833515' : '#AF4A1C');
    });
    face([bevel[0],bevel[3],ridge], night ? '#FFBE73' : '#FFCF91', '#F46A32', '#FFB050');
    face([bevel[0],ridge,bevel[1]], '#FFD19A', '#FF8438', '#BE4524');
    face([bevel[1],ridge,bevel[2]], '#AA491C', '#D97025', '#873D1E');
    face([bevel[2],ridge,bevel[3]], '#9D491D', '#F7AB4F', '#C76829');
    // A narrow satin-metal chamfer separates the enamel crown from its base.
    for (const side of [-1, 1]) {
        face([[0,-26.4,3],[side*20.7,18.8,3],[side*17.8,15.9,4.5],[0,-23.8,4.5]],
            side < 0 ? '#FAE5C1' : '#B67544', '#CA8C51');
    }
    stroke(bevel.concat([bevel[0]]), 1.25, '#723919');
    stroke([bevel[0],ridge], 1.6, night ? '#FFD99E' : '#FFF0BF');
}

function drawVehicleMarker(cv, x, y, bearing, night, streetArrow, scale = 1, estimated = false) {
    if (bearing % 360) return paint(cv, x, y, bearing, night, streetArrow, scale, estimated);
    // The upright layer is reused per perspective, illumination and size. Both
    // displays normally face forward; a panned camera keeps its exact angle.
    const key = (streetArrow ? 'street' : 'raised') + (night ? '-night-' : '-day-') + scale + ',' + estimated;
    const side = Math.ceil(size * scale), center = side / 2;
    let layer = upright.get(key);
    if (!layer) {
        layer = makeLayer(side, side, recorder => paint(recorder, center, center, 0, night, streetArrow, scale, estimated));
        upright.set(key, layer);
    }
    cv.blit(layer, x - center, y - center);
}

module.exports = { drawVehicleMarker, navigationMarkerScale };
