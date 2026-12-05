'use strict';

// Observación puntual con los proxies tipados del SDK OAP de la unidad.
const fs = require('fs');
const path = require('path');
const projection = 'de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager';
const guiding = 'de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding';

async function guidanceState(proxy) {
    const active = await proxy.projectedGuidanceActive.getValue(2000);
    const metadata = await proxy.projectedGuidanceMetadataAvailable.getValue(2000);
    if (typeof active !== 'boolean' || typeof metadata !== 'boolean') throw new Error('Estado AA desconocido');
    return { active, metadata };
}

function describe(point) {
    const p = point && point.position;
    return {
        cargador: point && typeof point.isChargingStation === 'boolean' ? point.isChargingStation : null,
        destinoFinal: point && typeof point.isCheckeredFlag === 'boolean' ? point.isCheckeredFlag : null,
        posicionValida: !!(p && p.coordinatesValid === true &&
            Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 &&
            Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180)
    };
}

async function observe(builders) {
    const manager = await builders.buildAndInitTypedProxy(projection, 'AndroidAutoProjectedManagerInst1', { timeoutMs: 2500 });
    try {
        const before = await guidanceState(manager);
        if (!before.active) return { estado: 'sin-guiado-AA' };
        if (!before.metadata) return { estado: 'sin-metadatos-AA' };
        const route = await builders.buildAndInitTypedProxy(guiding, 'Main_Instance', { timeoutMs: 2500 });
        try {
            const points = await route.waypoints.getValue(2000);
            const after = await guidanceState(manager);
            if (!after.active || !after.metadata) return { estado: 'guiado-o-metadatos-perdidos' };
            if (!Array.isArray(points)) throw new Error('Lista de destinos desconocida');
            return { estado: 'lectura-proyectada', destinos: points.map(describe) };
        } finally {
            await route.dispose();
        }
    } finally {
        await manager.dispose();
    }
}

if (require.main === module) {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--sdk' || !path.isAbsolute(args[1])) {
        fs.writeSync(2, 'Uso: node Observar-Parada-AA.js --sdk RUTA_ABSOLUTA_SOMEIP_BUILDERS\n');
        process.exit(1);
    }
    const deadline = setTimeout(() => {
        fs.writeSync(2, 'Tiempo agotado al consultar el guiado proyectado.\n');
        process.exit(2);
    }, 20000);
    Promise.resolve().then(() => observe(require(args[1]))).then(result => {
        clearTimeout(deadline);
        fs.writeSync(1, JSON.stringify(result) + '\n');
        process.exit(0);
    }, () => {
        clearTimeout(deadline);
        fs.writeSync(2, 'No se pudo leer el guiado con este SDK, sus permisos y los servicios disponibles.\n');
        process.exit(1);
    });
}

module.exports = { projection, guiding, observe };
