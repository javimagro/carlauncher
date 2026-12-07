'use strict';

const { makeLayer } = require('./vendor/kit_record');

const styles = [
    { id: 'arrow', name: 'Flecha 3D' },
    { id: 'i4', name: 'i4 en perspectiva' },
    { id: 'top', name: 'Coche cenital' }
];
const upright = new Map();
const size = 64;

// All models share the GPS anchor at ground level. Project height after rotating
// the footprint so the roof, bevel and lamps stay above the road at every heading.
function paint(cv, style, cx, cy, bearing, night, streetArrow) {
    const angle = bearing * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const tilt = style === 'top' ? 1 : style === 'i4' ? .55 : streetArrow ? .33 : .81;
    const width = style === 'i4' ? 1.24 : streetArrow ? .77 : 1;
    const vertex = ([x, y, z = 0]) => [cx + (x * cos - y * sin) * width - (style === 'i4' ? z * .22 : 0),
        cy + (x * sin + y * cos) * tilt - z];
    function face(points, first, second, third) {
        const p = points.map(vertex);
        if (p.length === 3) return cv.triangle(p, first, second || first, third || second || first);
        const colors = points.map(a => a[0] <= 0 ? first : second || first);
        for (let i = 2; i < p.length; i++) cv.triangle([p[0], p[i - 1], p[i]], colors[0], colors[i-1], colors[i]);
    }
    function stroke(points, width, color) { cv.polyline(points.map(vertex), width, color); }
    function shadow(outline) {
        const projected = outline.map(vertex).map(([x, y]) => [x + 2, y + 3]);
        for (let i = 2; i < projected.length; i++)
            cv.triangle([projected[0], projected[i - 1], projected[i]], [11, 17, 26, 95]);
        cv.polyline(projected.concat([projected[0]]), 4, [11, 17, 26, 42]);
    }
    if (style === 'arrow') {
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
        return;
    }
    if (style === 'top') {
        const outline = [[-6,-26],[6,-26],[10,-23],[12,-15],[12,17],[10,23],[6,26],[-6,26],[-10,23],[-12,17],[-12,-15],[-10,-23]];
        shadow(outline);
        face(outline, '#E6EAEB', '#ACB9C0', '#E0E5E7');
        stroke(outline.concat([outline[0]]), 1.5, night ? '#849399' : '#414F58');
        face([[-9,-10],[-6,-13],[6,-13],[9,-10],[8,14],[5,17],[-5,17],[-8,14]], '#152B38', '#263D4C', '#102632');
        face([[-7,-5],[-5,-8],[5,-8],[7,-5],[6,7],[4,10],[-4,10],[-6,7]], '#B7C7CF', '#DCE2E3', '#B4BFC6');
        stroke([[-8,-19],[-6,-24],[-2,-24]], 1.7, '#F8FCF6');
        stroke([[8,-19],[6,-24],[2,-24]], 1.7, '#F8FCF6');
        stroke([[-9,18],[-8,21],[-4,22]], 2, '#BA393B');
        stroke([[9,18],[8,21],[4,22]], 2, '#BA393B');
        return;
    }
    // Long bonnet, low fastback roof and full-width rear shoulders of the i4.
    // Each station describes the outer sill, waist and upper surface.
    const body = [[-27,6,3],[-25,10,4],[-20,12,5],[-10,13,6],[4,12,6],[15,14,6],[23,13,6],[27,9,5]];
    const footprint = body.map(([y,w]) => [-w,y]).concat(body.slice().reverse().map(([y,w]) => [w,y]));
    shadow(footprint);
    const faces = [];
    function panel(vertices, colors) {
        const depth = vertices.reduce((sum,p) => sum + p[0] * sin + p[1] * cos, 0) / vertices.length;
        faces.push({ vertices, colors, depth });
    }
    const paintBlue = night ? '#73BCEB' : '#65AFE0', edgeBlue = '#2C638C';
    for (let i = 1; i < body.length; i++) {
        const [y0,w0,z0] = body[i - 1], [y1,w1,z1] = body[i];
        for (const s of [-1,1]) {
            panel([[s*w0,y0,z0],[s*w1,y1,z1],[s*(w1-1),y1,1],[s*(w0-1),y0,1]], [edgeBlue, '#1E4665', '#122F47']);
        }
        panel([[-w0,y0,z0],[w0,y0,z0],[w1,y1,z1],[-w1,y1,z1]], [paintBlue, '#357DAF', '#609EC8']);
    }
    function drawPanels() {
        faces.sort((a,b) => a.depth - b.depth).forEach(p => face(p.vertices, p.colors[0], p.colors[1], p.colors[2]));
        faces.length = 0;
    }
    drawPanels();
    for (const side of [-1, 1]) {
        stroke([[side*5,-24,4],[side*8,-18,5],[side*9,-12,6]], 1, '#A6D2EA');
        face([[side*10,-7,7],[side*16,-8,7],[side*16,-5,7],[side*11,-4,7]], '#375B72','#AFCCE0');
    }
    const cabin = [[-13,11,6],[-3,8,14],[5,8,14],[18,11,6]];
    for (let i = 1; i < cabin.length; i++) {
        const [y0,w0,z0] = cabin[i-1], [y1,w1,z1] = cabin[i];
        for (const s of [-1,1]) panel([[s*11,y0,6],[s*11,y1,6],[s*w1,y1,z1],[s*w0,y0,z0]], ['#172F42','#35566D']);
        panel([[-w0,y0,z0],[w0,y0,z0],[w1,y1,z1],[-w1,y1,z1]],
            i === 2 ? ['#629CC0','#2F6488'] : ['#122B3D','#3D5D72']);
    }
    panel([[-9,-27,3],[9,-27,3],[8,-27,0],[-8,-27,0]], ['#294D68','#1A344C']);
    panel([[-9,27,5],[9,27,5],[9,27,0],[-9,27,0]], ['#417FAD','#254E73']);
    drawPanels();
    stroke([[-7,-3,14],[-7,5,14],[-10,15,8]], 1, '#A0C3D9');
    stroke([[7,5,14],[10,15,8]], 1, '#6996B0');
    // Only the lamps on the visible end face are on top of the body.
    if (cos > 0) {
        stroke([[-11,22,6],[-8,25,6],[-3,25,6]], 2, '#FF7469');
        stroke([[11,22,6],[8,25,6],[3,25,6]], 2, '#FF7469');
        stroke([[-11,21,6],[-6,22,7],[6,22,7],[11,21,6]], 1, '#225879');
        stroke([[-5,27,2],[5,27,2]], 1.2, '#162F43');
    } else {
        stroke([[-10,-23,5],[-7,-26,4],[-3,-26,4]], 1.8, '#E6F9FF');
        stroke([[10,-23,5],[7,-26,4],[3,-26,4]], 1.8, '#E6F9FF');
    }
}

function drawVehicleMarker(cv, style, x, y, bearing, night, perspectiveMap) {
    if (!styles.some(option => option.id === style)) style = 'arrow';
    const streetArrow = style === 'arrow' && perspectiveMap;
    if (bearing % 360) return paint(cv, style, x, y, bearing, night, streetArrow);
    // One bounded, application-lifetime layer per style and illumination. Both
    // displays normally face forward; a panned camera keeps its exact angle.
    const key = (streetArrow ? 'street-arrow' : style) + (night ? '-night' : '-day');
    let layer = upright.get(key);
    if (!layer) {
        layer = makeLayer(size, size, recorder => paint(recorder, style, size / 2, size / 2, 0, night, streetArrow));
        upright.set(key, layer);
    }
    cv.blit(layer, x - size / 2, y - size / 2);
}

module.exports = { styles, drawVehicleMarker };
