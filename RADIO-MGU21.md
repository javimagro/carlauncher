# Radio IP de DriveHub en BMWLauncher

La tarjeta Radio reproduce por Internet. Usa el catálogo, los logos y la guía de DriveHub. La app carga el catálogo empaquetado al arrancar, mantiene el primer dibujo independiente de la red y solicita audio cuando el renderizador confirma la capa central. Al abrirla por primera vez selecciona la primera emisora del catálogo, como DriveHub. En los arranques siguientes recupera la última seleccionada.

## Uso

- **Reproductor.** Muestra la emisora, su logo, la programación disponible, el horario y el progreso. Toca el logo para pausar o continuar. Con el mando se hace mediante pulsación larga. Las barras turquesa son la animación decorativa de DriveHub.
- **Emisoras.** Abre la lista tocando el nombre de la emisora o con una pulsación corta del mando. Gira para recorrer las filas y pulsa para seleccionar. Desde la primera fila, una inclinación hacia arriba abre el foco de filtros. Gira y pulsa para elegir un filtro, e inclina hacia abajo para volver a la lista. La inclinación izquierda vuelve al reproductor.
- **Favoritos.** El corazón junto a la emisora activa añade o quita esa emisora. También está disponible en las filas de la lista. La pulsación larga del mando en la lista actúa sobre la fila enfocada. El filtro Favoritos es exclusivo. Populares, Música y Deportes se combinan por unión, como en DriveHub. Los mandos anterior y siguiente del volante recorren la lista filtrada y vuelven al extremo opuesto cuando llegan al final.
- **Visibilidad.** La emisora sigue sonando al recorrer el carrusel. Entrar en TDTWorld para consultar canales conserva la radio. Sintonizar un canal de TDT detiene la emisora. Al perder la capa central se liberan los recursos y se recupera la emisión elegida al regresar si seguía activa. Una pausa explícita se conserva durante la sesión. Si el coche retira el foco de audio, se puede reanudar manualmente desde Radio.
- **Selector MEDIA.** Un cambio a Radio en iDrive se traduce en Radio IP si la capa de BMWLauncher sigue confirmada y Hmi8 vuelve a acreditar el contexto del launcher tras el cambio. La casita tiene prioridad mientras iDrive confirma la salida. Fuera del launcher sigue sonando el sintonizador del coche. Dentro del launcher, **Ajustes de pantalla → Radio IP** permite volver directamente a la emisora guardada desde Android Auto.
- **Datos privados.** La app guarda favoritos, filtros y última emisora en `radio-ip.json`, por ID estable del catálogo de DriveHub. Las preferencias de Android viven en el dispositivo donde se guardaron. La radio FM/DAB anterior guardaba sus favoritos locales en `radio.json` con otros identificadores. Cada almacén conserva sus propias preferencias.

## Datos y reproducción

La referencia de solo lectura es DriveHub Android, revisión `39688a2`. El catálogo original incluye 930 entradas. El generador aplica la normalización, deduplicación y orden de `RadioStationDeduplicator`, conserva las fuentes alternativas y empaqueta 486 emisoras y 485 logos. Mantiene los IDs y categorías del catálogo y la prioridad de las fuentes primarias. Los logos se reducen a un máximo de 144 × 144 y se leen por posición desde el paquete al mostrarlos. El auxiliar de imágenes existente decodifica un logo cada vez.

```powershell
python tools/Preparar-RadioDriveHub.py D:/Usuarios/javie/StudioProjects/DriveHub
```

`radio-guide.js` pide el XMLTV comprimido a OndaChannels cuando la tarjeta se muestra. El análisis se ejecuta en un auxiliar con límites de tamaño y duración. La vista busca el programa actual por ID, tiene en cuenta el desfase horario de XMLTV y muestra sus horas en la zona de Madrid. En ausencia de un programa vigente, el reproductor indica que la programación no está disponible.

`radio-player.js` coordina cada selección con `radio-stream.js`. FFmpeg decodifica la primera pista de audio. Los fallos de conexión, EOF y ausencia de PCM prueban las alternativas y permiten una ronda de recuperación. El transporte usa el proxy de uplink con el UID OAP. Los puertos especiales quedan limitados a los orígenes anunciados para la emisora en curso. El audio es PCM estéreo de 48 kHz y usa el auxiliar multimedia y el arbitraje de foco de TDT. El OAP lee `MediaSource.sources` y observa `activeSourceId` para reconocer una selección del sintonizador. Solo comunica el tipo de fuente y la hora del informe. La red de emisoras y la guía pueden cambiar. El FFmpeg empaquetado añade el contenedor Ogg para la fuente que lo usa. [Compilación y prueba Ogg/Opus en Linux](https://github.com/javimagro/carlauncher/actions/runs/48777039449).

## Verificación y reversión

```powershell
node --test --test-concurrency=1 emulator/split/*.test.js
node tools/Previsualizar-Radio.js
$env:JAVI_DRIVEHUB_TALL='1'
node tools/Previsualizar-Radio.js
```

Las capturas usan logos reales y una programación de prueba. El simulador en modo `--live` permite probar audio en el PC mediante `ffmpeg` y `ffplay` en la ruta o las variables `JAVI_TDT_FFMPEG` y `JAVI_ASSISTANT_FFPLAY`. Con `--live --mute` el emulador confirma la recepción de PCM y permite ver el estado y la animación sin abrir ningún dispositivo de salida. Se debe validar en el i4 el sonido y el volumen, el retorno a la fuente anterior, las llamadas y los avisos, y el traspaso entre Radio y TDT. Una escritura PCM en el proceso receptor solo acredita la entrega de PCM.

Para volver a FM/DAB, reinstala BMWLauncher y su Motor gráfico de la versión anterior. Los favoritos guardados por esa versión siguen en `radio.json`.
