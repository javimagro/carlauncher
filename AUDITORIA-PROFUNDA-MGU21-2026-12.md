# Auditoría técnica de BMWLauncher para MGU21 · segunda revisión de diciembre

**Referencia 0.2.64, `b73a0351adf6d01507f2ed3525b5beca06839bd4`.** Se reprodujeron y corrigieron fallos en avisos de radar, proyección Android Auto, tema del cuadro, descarga de imágenes y asistente. El banco del candidato pasó 690 pruebas y el lector oficial de Store validó los cinco componentes con sus versiones actuales. Se ensayó en Windows con Node 8.16.2 para el código instalado y Node 24.12.0 para pruebas y capturas.

## Hallazgos corregidos

| Impacto | Causa y efecto | Cambio y regresión |
| --- | --- | --- |
| Alto · asistente | Se perdía el final del turno de Gemini si llegaba mientras una herramienta seguía pendiente. El trabajador admitía otra consulta. Una notificación final repetida de OpenAI podía cerrar el turno antes de mostrar la respuesta. | El trabajador separa reposo, captura y espera. Conserva el fin de turno hasta que queden resueltas o canceladas las herramientas. Ignora duplicados de fin por ID y evita enviar solicitudes superpuestas. Pruebas sobre WebSocket local. |
| Alto · control de recursos | Una serie de pulsaciones tras cuota agotada abría conexiones nuevas. La IPC hacia el auxiliar podía acumular envíos sin confirmación. | La espera de cuota se aplica por proveedor con reloj monotónico. Se respeta `Retry-After` válido con un mínimo de 15 s, o 60 s al faltar la cabecera. La cola IPC admite 24 envíos sin confirmar y cierra con un estado explícito si se satura. La espera no dispara llamadas ni repite comandos. |
| Medio · estabilidad y validación | Un mensaje de proveedor con forma inesperada podía lanzar una excepción en la lectura. | Validación de mensajes, listas y elementos antes de interpretarlos. Las acciones conservan la lista permitida, los límites por turno y las comprobaciones de vigencia. |
| Medio · coste de CPU y disco | Dos posiciones contiguas en celdas distintas podían volver a abrir y reconstruir la misma ventana regional del radar. | El auxiliar conserva las dos últimas ventanas indexadas, con expulsión por uso y limpieza al cerrar. Las 240 muestras del banco mantienen la misma detección y distancia agregada. |
| Medio · latencia de tarjetas | Una imagen obsoleta podía retener la única plaza de descarga o decodificación hasta terminar. Ver otra tarjeta esperaba detrás de ella. | Se cancelan las imágenes invalidadas al cambiar de tarjeta, cubrir la vista o cerrar. Noticias y TDT conservan el transporte cancelable. Si hay un decodificador activo, se espera su salida antes de abrir el siguiente. Las imágenes de radio que siguen visibles conservan su turno. |
| Medio · legibilidad de AA | El aviso de entrada no disponible podía tapar los mandos proyectados. | El aviso usa el margen real o toma una franja inferior. En el mismo fotograma se reajustan imagen y área táctil. El radar conserva su propio espacio y se mantiene el último fotograma en reconexión. [Comparativa en 520 y 572 píxeles](evidencias/auditoria-profunda-mgu21/comparativa-aa.jpg) |
| Medio · consistencia del cuadro | El tema automático tomaba el informe de navegación guardado por el último fotograma central. Si no había fotograma, ignoraba un nuevo tema BMW. | La consulta de tema lee la muestra vigente del mismo modelo que usa navegación. Cambia en el cuadro aunque la central siga oculta. La regresión reproduce día y noche con cero dibujos centrales. |

La prueba del radar con una tabla de límites por carretera no aportó mejora en cinco pasadas emparejadas. Se retiró y se conservó la lógica de detección. La alternativa de reutilizar solo los bloques JSON reducía lecturas, pero todavía reconstruía la región y aumentaba el tiempo y la memoria en esa muestra. La caché de dos regiones evita ambas operaciones en los límites repetidos y acota la retención. Una región nueva sigue teniendo coste de lectura e indexado.

## Cobertura de la revisión

| Área | Comprobación y límite |
| --- | --- |
| Arquitectura y mantenibilidad | Se siguió el flujo OAP/RHMI → sockets locales → servicio → sesión → Recorder → compositor, y el de hijos de vídeo, radar, fotos y asistente. Se revisó propiedad de recursos y las puertas de foco, ocultación y caducidad. Los cambios respetan las responsabilidades de los módulos existentes. |
| Navegación, mapa y cuadro | Pruebas de contratos BMW, búsqueda y fichas POI, maniobras, geografía, posiciones caducadas, rutas y continuidad. El radar conserva la fuente local distribuida y el mapa BMW conserva NDS. La preferencia manual de tema prevalece sobre la automática. |
| Mandos, clima y multimedia | Regresiones del emulador para pérdida de foco, cesión por la casita, capa cubierta, cámara simulada, reconexión, lista AA, reloj MGVF, descarga TDT y colas PCM. La suite y el análisis de ELF cubren el contrato local. La convivencia real con Hmi8, Winston y SmartX requiere el i4. |
| Estabilidad y seguridad defensiva | Se inspeccionaron permisos de sockets, límites JSON e IPC, cancelación, configuración privada, acceso por cuota y telemetría que alimenta pantalla. Se cotejó el cliente `ws@7.5.14` con los boletines del mantenedor, incluida la corrección incorporada en 7.5.14. El código instalado usa el cliente WSS con tamaño máximo de mensaje, sin compresión ni redirecciones. Node 8 está fuera de soporte y es una restricción de la MGU. Se inventariaron los binarios multimedia 9.0.2 frente al registro de FFmpeg. La comprobación de metadatos no certifica el estado de cada parche de decodificador. [Avisos de ws](https://github.com/websockets/ws/security/advisories) · [Soporte de Node.js](https://nodejs.org/en/about/previous-releases) · [Registro de FFmpeg](https://ffmpeg.org/security.html) |
| Producto y diseño | Capturas de estados normal y alto, con navegación, búsqueda de cargadores, teclado, HUD, radar y AA. El banner de controles se verificó con una barra nativa simulada visible debajo de la maniobra. Se comprobó continuidad visual de la reconexión y geometría táctil del radar. La medición de animaciones observa órdenes del Recorder, no barrido ni fotogramas de GPU. |
| Consumo de APIs | Se siguieron noticias, tiempo, catálogo/guía TDT y diálogo del asistente desde el consumidor hasta el transporte. El contador de intentos del asistente usa un doble local, sin credenciales reales. El ahorro monetario queda sin cuantificar porque depende de consumo y facturación. [Gemini Live](https://aistudio.google.com/api-reference/live) · [Costes de Realtime](https://developers.openai.com/api/docs/guides/voice-latency-cost?voice-api=realtime) |
| Alternativas tecnológicas | El cuello de botella reproducido del radar era releer e indexar la misma zona. Acotar la caché en el auxiliar resolvió ese caso con Node 8. La migración del motor a otro runtime o la sustitución del compositor necesitarían una medida física que comparase CPU, GPU, memoria y coste de integración. |

## Resultados comparables

Windows 11 x64. La prueba radar usa 20 muestras de calentamiento y 240 medidas por pasada con el catálogo distribuido. La tabla recoge la mediana de tres pasadas intercaladas, salvo la sesión mixta. Las lecturas son bytes entregados por `readSync` y pueden proceder de la caché de Windows. El RSS del ensayo de radar se toma después del cierre, sin forzar GC.

| Indicador | Referencia | Candidato |
| --- | ---: | ---: |
| Radar, p50 / p95 / máximo mediano (ms) | 0,842 / 72,298 / 102,544 | 0,186 / 0,304 / 1,096 |
| Radar, lecturas y volumen tras calentar | 1.080 / 52.045.680 B | 0 / 0 B |
| Radar, CPU acumulada por pasada | 7,69 s | 0,53 s |
| Radar, avisos y comprobación agregada | 30 / 1.244.520 | 30 / 1.244.520 |
| Radar, RSS final del proceso aislado | 75,09 MiB | 47,69 MiB |
| Asistente, intentos ante 11 pulsaciones con cuota simulada | 11 | 1 |
| Sesión combinada, entrada a Recorder p50 / p95 / máximo (ms) | 45,60 / 57,35 / 100,13 | 46,96 / 56,39 / 69,59 |
| Sesión combinada, retraso del bucle p95 (ms) | 24,86 | 17,88 |
| Sesión combinada, pico de RSS | 68,22 MiB | 70,32 MiB |

En la sesión combinada se simularon tres aperturas de 180 pasos, con telemetría, cambios de tarjeta y oclusión. Ambas revisiones entregaron cero cuadros estando ocultas y cero solicitudes de red. La mediana de entrada y el pico de RSS subieron en el candidato. Los ensayos de interacción y dibujo de ruta muestran dispersión entre pasadas. Queda sin demostrar una mejora global de CPU, latencia o RSS. [Mediciones y entorno](evidencias/auditoria-profunda-mgu21/mediciones.json)

## Pruebas y revisión final

- Cobertura de los módulos JS de la app y del motor, excluido el código vendorizado. Referencia con 683 pruebas, 92,15 % de líneas, 84,63 % de ramas y 86,26 % de funciones. Candidato con **690 pruebas**, 92,24 % de líneas, 84,57 % de ramas y 86,27 % de funciones. Se añadieron siete casos y se ampliaron pruebas existentes. Las ramas añadidas de error y cierre explican parte de la diferencia en porcentaje global.
- Las pruebas dirigidas de AA, mando, navegación y radar pasaron **76 de 76** con el perfil alto. Se generaron 35 capturas por perfil y se inspeccionaron el contraste y los límites del banner en ambos. El banco visual compara los píxeles de DriveHub y la barra con el mismo estado energético.
- Los **149 módulos** instalados pasaron sintaxis y carga desde el contenido declarado con Node 8.16.2. Los puntos de entrada con efectos usan dobles de OAP, HMI y sockets. Se inspeccionaron nueve ELF x86-64 y se confirmó con REA la identidad del renderer empaquetado. Su SHA-256 es `840cde2e83b742a9b548355bd49e32626b3f52c9ffa2305f21beb6027f1b0f06`. El kit oficial de Store empaquetó los cinco componentes y enlazó 22 módulos OAP con un donante sintético.
- La segunda pasada se centró en notificaciones duplicadas, vueltas de turno, memoria y procesos que sobreviven al foco. Se añadió una prueba que mantiene un decodificador vivo después de pedir su terminación y comprueba que el siguiente espera hasta su cierre. Se comprobó también que una respuesta tardía de IPC no repite el mensaje de error.
- Las mediciones GPU/EGL, fotogramas reales, audio, micrófono, cámara, franja nativa, receptor AA y validación de RF siguen pendientes en el coche. Ninguna prueba del banco utilizó un proveedor de pago o escribió en la MGU.

### Reproducción

```powershell
node --test emulator/split/*.test.js
node --test --experimental-test-coverage --test-coverage-include='native/javi-carlab/*.js' --test-coverage-include='apps/javi_carlauncher/*.js' emulator/split/*.test.js
$node8 = "$env:TEMP/bmwlauncher-node-v8.16.2/node.exe"
& $node8 tools/Medir-Radar.js .
& $node8 --expose-gc tools/Medir-Sesion.js . 3 180
$env:JAVI_DRIVEHUB_TALL = '1'
node tools/Previsualizar-Navegacion.js
```

Pasar el checkout de `b73a035` como argumento de los dos medidores permite repetir las mismas cargas sobre la referencia. El caso del banner se guarda como `radar-aa-controles.png`. El candidato mantiene las versiones de los manifiestos para revisión. La distribución anterior sigue disponible como punto de reversión. [BMWLauncher 0.2.64](https://github.com/javimagro/carlauncher/releases/tag/v0.2.64)

## Skills y herramientas empleadas

| Fase | Skill o plugin verificado | Aplicación |
| --- | --- | --- |
| Inventario y contraste | `full-project-audit`, `bmw-mgu-expert` | Alcance, lectura de contratos, desglose por impacto, distinción de evidencia local y física. |
| Pruebas y perfilado | `intelligent-testing` | Fallos reproducidos antes de corregir, dobles de proveedor y MGU, repetición emparejada, perfiles de altura y cobertura. |
| Seguridad y gasto | `security-best-practices`, `api-cost-control` | Validación, revisión de dependencia, límite de IPC, cuota y contador de intentos simulado. |
| Revisión y refinamiento visual | `impeccable`, `ui-ux-pro-max`, `premium-ui-design` | Guías locales comprobadas. `impeccable context` detectó la implementación existente. El buscador local de UX orientó recuperación y movimiento. La dirección conservó la jerarquía BMW, el marco de los paneles y la continuidad. Se usó el renderer del proyecto. |
| Artefactos | `reverse-engineer-anything`, plugin REA y LLVM | Confirmación estática del ELF del renderer y contraste de arquitectura, dependencias, hashes y ABI de los binarios instalados. |
| Repositorio y entrega | Plugin GitHub y Git | Estado de main, ramas pendientes y revisión de cambios publicables. |
