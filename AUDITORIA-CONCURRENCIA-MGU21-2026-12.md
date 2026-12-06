# BMWLauncher MGU21 · auditoría de concurrencia y rendimiento

6 de diciembre de 2026. Referencia nueva `b73a0351adf6d01507f2ed3525b5beca06839bd4` (`origin/main`, 0.2.64). Cambios en `codex/auditoria-concurrencia-mgu21`. Se repitieron los ensayos desde esa base. La PR #87 corresponde a otro lote y queda fuera de las mediciones comparativas. La #83 sigue en borrador y depende de comprobar el receptor BMW.

## Hallazgos y correcciones

| Prioridad | Causa comprobada | Cambio y verificación |
| --- | --- | --- |
| Importante | El reproductor pedía el MPD al abrir la lista maestra y volvía a pedirlo para audio y vídeo. Cada petición repetía descarga, selección y análisis. | El relay consume una vez por pista la representación seleccionada en la maestra, dentro de un segundo, para la misma fuente y calidad. Siguiente consulta de la pista vuelve al MPD en directo. Tres lecturas iniciales pasan a una. En la prueba con FFmpeg real se alcanzaron 130 fotogramas publicados en ambas revisiones. |
| Importante | Al dejar de necesitar la previsión se invalidaba el resultado y ambas descargas quedaban vivas. Un fallo del pronóstico también podía dejar activa la consulta de localidad. | Un propietario por petición coordina cancelación de Open-Meteo e IGN al ocultar el último consumidor, perder el GPS, desplazarse al menos 1 km o fallar el pronóstico. Se desechan respuestas obsoletas antes de analizarlas. Se mantienen frecuencia, distancias, respaldo de caché y actualización del cuadro cuando solo se oculta la central. La regresión pasó de cero cancelaciones a dos. |
| Moderada | Cada rumbo o encuadre nuevo repetía la conversión Mercator de todos los puntos de la ruta. Los vectores temporales de sus extremos se generaban en cada segmento. | Una conversión por geometría y dos pares reutilizados por cuadro. Se conserva el recorte, la perspectiva, el orden y color de las órdenes. El búfer cuesta 16 bytes por punto, 187,5 KiB con 12.000 puntos, y se suelta al ocultar, sustituir o retirar la ruta. |
| Moderada | El transporte del relay podía entregar un cuerpo después de cancelar. Las notificaciones tardías pasaban por la lógica de respuesta aunque la sesión ya estuviera cerrada. | El cuerpo recién llegado se destruye si la petición terminó. Los eventos tardíos omiten la acumulación de datos. Una prueba con flujo local entrega la respuesta deliberadamente después del cierre. |
| Menor | La previsión anterior conservaba un aviso de 9 px en el pie de la tarjeta y se confundía fácilmente con el estado actualizado. | Indicador estático de 14 px «Sin actualizar» junto al título, con hueco reservado para que una localidad larga se recorte antes del indicador. Se distingue de la ausencia total de previsión y no añade animación ni peticiones. |

No se identificó un fallo crítico nuevo reproducible en el banco. La convivencia física con el cuadro, HUD, climatización y cámaras sigue siendo una condición de validación para una versión instalada.

## Arquitectura, calidad y seguridad

| Área | Inventario y comprobación |
| --- | --- |
| OAP, RHMI, renderer, mando y panel de radio | App oficial y panel de radio de ensayo, servicio `javi-carlab`, sesión DriveHub, compositor, capas y arrendamientos. Se revisó dónde se decide la visibilidad y quién tiene potestad de renovar el permiso de 700 ms. Los ensayos locales de foco, ocultación, restauración y pérdida de contexto pasan. La exclusividad del mando con Hmi8 y la reacción real de cámaras, clima y avisos requieren vehículo. |
| Cartografía, guiado y cockpit | La geometría del guiado procede de BMW y la cartografía sigue en NDS local. Se comprobó la identidad de la ruta en el modelo, su invalidación al desaparecer y la igualdad de las órdenes gráficas de los fotogramas. Se mantienen el zoom ligado a velocidad, la transición existente, los tres estilos de indicador, la estrategia de teselas, los radares adaptativos, la búsqueda original de puntos de recarga y los límites del cockpit. Las vistas de navegación del banco público son simuladas. El mapa local completo, la legibilidad junto a testigos y HUD y los cambios de dirección con GPS real requieren MGU. |
| Proyección y tarjetas | Android Auto conserva el receptor BMW, la geometría táctil y la recuperación del último fotograma. DriveHub mantiene Trayecto, Tiempo, Noticias, Radio FM/DAB, TDT, Asistente, Energía, datos del coche, ajustes y diagnóstico. Se revisaron las pruebas de vistas normales y altas, desplazamiento, cambio de foco, reconexión y carga de datos bajo demanda. La mejora visual de esta revisión se limita a la previsión anterior. |
| Telemetría y red | Tiempo y localidad comparten el dueño de la consulta con los consumidores central/cuadro, mantienen la distinción entre dato anterior y actual y usan presupuesto y cadencia existentes. Se revisaron los límites de descarga, DNS de uplink, HTTPS, selección de medio, redirecciones, credenciales y los puntos de cancelación de Noticias, TDT y Asistente. Los presupuestos del asistente y las consultas de pago se verificaron con dobles de prueba. En estos ensayos, cero llamadas reales de pago. Caducidad y escala de telemetría se verifican con muestras, sin activar preacondicionamiento. |
| TDT y audio | El adaptador solo comparte metadatos de arranque. El reloj monotónico, las colas, MGVF, foco y los caminos de software y VA-API se conservan. Se comprobó la clausura del relay y el fotograma publicado con FFmpeg en Windows. El audio, ALSA, SmartX y la aceleración en MGU siguen pendientes de prueba física. |
| Nativos y Store | Se revisaron `javi-aa-format`, `javi-ccu-gate`, `javi-render-climate`, los binarios de `javi-carlab`, los manifiestos y las comprobaciones CI existentes. Nueve ELF x86-64 inspeccionados con LLVM. Las dependencias dinámicas requieren hasta GLIBC 2.27 para VA-API, sin requisito GLIBCXX detectado en estos nueve artefactos. Las bibliotecas y los ejecutables estáticos tienen su propio tipo ELF. El empaquetador oficial comprobó cinco componentes y el enlace simulado de 22 módulos OAP. Los archivos nativos y sus versiones permanecen como en la referencia. |

Node 8.16.2 es requisito de iDrive y su rama está fuera de mantenimiento. La compatibilidad comprobada localmente no elimina el riesgo del runtime. El FFmpeg distribuido figura como 9.0.2 en su receta. El reproductor de prueba usa 7.1 para Windows, por lo que su resultado acredita el protocolo local y el avance de los fotogramas. [Ciclo de soporte de Node.js](https://nodejs.org/en/about/eol) · [Avisos de FFmpeg](https://ffmpeg.org/security.html) · [Receta de binarios](native/javi-carlab/bin/SOURCES.txt)

Mover la cámara o la lógica de producto a C++ añadiría un transporte y una representación duplicada. El ahorro comprobado procedía de repetir menos transformaciones en JS. El dibujo sigue enviando órdenes al compositor original de la app. Sin medida de GPU en la unidad, tampoco hay evidencia para cambiar el protocolo o los límites de vídeo.

## Medición reproducible

Windows x86-64, Node 8.16.2 para las pruebas de rendimiento del código instalado. Node 24.12.0 para pruebas y cobertura. Los plazos al `Recorder` terminan en la lista de dibujo, antes del IPC, la GPU y la pantalla. Las métricas se recogieron fuera del vehículo.

| Medida | Base | Candidato |
| --- | ---: | ---: |
| Ruta de 12.000 puntos con cámara en movimiento, p50 mediana en cinco rondas | 3,88 ms | 3,24 ms |
| Ruta, p95 mediana en cinco rondas | 6,06 ms | 5,05 ms |
| Ruta, mediana de los máximos | 9,85 ms | 8,44 ms |
| Ruta, peor fotograma de todos los ensayos | 10,92 ms | 11,89 ms |
| Órdenes gráficas de cada ronda de 200 fotogramas | 7.421.404 palabras | 7.421.404 palabras |
| Hash acumulado de las órdenes, incluida geometría y colores | 3829961254 | 3829961254 |
| Atlas retenido tras cinco aperturas y cierres | 0 bytes | 0 bytes |
| Peticiones MPD al abrir audio y vídeo en la prueba aislada | 3 | 1 |
| Lecturas totales en el recorrido TDT con FFmpeg de Windows | 20 | 18–30 según la carga del banco |
| Cancelaciones al ocultar la última vista del pronóstico | 0 de 2 | 2 de 2 |
| Suite completa | 683/683 | 688/688 |
| Cobertura de líneas, ramas y funciones de los JS medidos | 92,15 % / 84,62 % / 86,26 % | 92,33 % / 84,71 % / 86,38 % |

El tiempo transcurrido al preparar las órdenes de la ruta bajó alrededor del 17 % en p50 y p95 en este banco. Dos de las cinco rondas registraron un p50 peor y el máximo absoluto subió. Se conservan las diez muestras originales para que se pueda distinguir el ahorro típico de los picos del PC. [Rondas alternas de dibujo](evidencias/auditoria-concurrencia-mgu21/ruta-windows.json)

El ensayo de sesión hace tres aperturas, alterna tarjetas, interactúa y cierra con datos sintéticos. Se repitió dos veces por versión. En las cuatro sesiones hubo 156 entradas, cero peticiones de red y cero fotogramas ocultos. La variación entre rondas impide atribuir una mejora global a estos cambios.

| Sesión combinada, intervalo de dos ejecuciones por versión | Base | Candidato |
| --- | ---: | ---: |
| Primera orden de apertura fría | 62,1–179,4 ms | 34,4–45,1 ms |
| Primera orden de apertura caliente | 2,0–7,7 ms | 2,1–3,2 ms |
| Entrada→Recorder, p50 | 46,9–47,4 ms | 44,9–46,5 ms |
| Entrada→Recorder, p95 | 50,4–54,4 ms | 49,7–109,1 ms |
| Entrada→Recorder, máximo | 133,7–265,2 ms | 56,5–170,2 ms |
| Retraso de bucle, p50 | 5,85–5,99 ms | 5,89–6,01 ms |
| Retraso de bucle, p95 | 8,33–19,05 ms | 10,30–33,21 ms |
| Retraso de bucle, máximo | 177,04–294,66 ms | 31,21–177,48 ms |
| RSS pico | 63,7–66,5 MiB | 59,7–63,3 MiB |
| CPU total del proceso, usuario + sistema | 1,83–2,28 s | 1,61–2,72 s |

Estas muestras no demuestran reducción de RSS o CPU en sesiones largas. En ocho aperturas y cierres con GC explícito, ambos lados tardaron unos 46,5 s y acabaron con 8,61 y 8,62 MiB de heap usado. El RSS máximo pasó de 65,38 a 66,11 MiB. Hubo cero peticiones de red y cero fotogramas ocultos. Ocho ciclos permiten comparar el cierre local. Las sesiones de horas en la MGU quedan pendientes. [Ocho ciclos por versión](evidencias/auditoria-concurrencia-mgu21/cierres-windows.json) [Sesiones e interacción](evidencias/auditoria-concurrencia-mgu21/sesiones-windows.json)

```powershell
node --test emulator/split/*.test.js
node --test --experimental-test-coverage --test-coverage-include='native/javi-carlab/*.js' --test-coverage-include='apps/javi_carlauncher/*.js' emulator/split/*.test.js
& "$env:TEMP/bmwlauncher-node-v8.16.2/node.exe" tools/Medir-DibujoNavegacion.js CHECKOUT --movimiento
& "$env:TEMP/bmwlauncher-node-v8.16.2/node.exe" tools/Medir-Sesion.js CHECKOUT 3 180
node tools/Probar-DASH-TDT.js RUTA_FFMPEG_PC
node tools/Verificar-PaquetesStore.js RUTA_STORE CHECKOUT 0.2.64
```

La combinación temporal de esta rama con la PR #87 pasó **695/695 pruebas**. Se verificó en un árbol local independiente y no altera el estado de las PR. Sintaxis y carga de los **149 JS de los manifiestos** en Node 8.16.2, con sustitutos locales para los puertos propietarios. La prueba de FFmpeg produjo 130 fotogramas del anillo con ambos checkouts y cero vaciados de búfer. Las muestras de primer fotograma fueron 1.142 ms en la base y entre 392 y 1.754 ms en el candidato. La ejecución con dos suites en paralelo aumentó el tiempo y los descartes de reproducción. La métrica comparativa estable de red procede de la prueba de tres listas, repetida sin conexión externa.

## Evidencia visual

Capturas producidas por el renderer de software con previsión sintética de Alcobendas. El aviso se mantiene visible junto al nombre de localidad, por encima de los datos y fuera de la franja inferior. Se inspeccionaron los perfiles normal y alto. La prueba de regresión verifica también un topónimo largo y el estado sin previsión. Se generaron las vistas de navegación, DriveHub, radio, asistente y preacondicionamiento con sus herramientas de emulación. Las capturas de referencia de radar y marcadores permanecen en la auditoría de 0.2.64.

- 1960 × 520. [Antes](evidencias/auditoria-concurrencia-mgu21/tiempo-normal-antes.png) · [Después](evidencias/auditoria-concurrencia-mgu21/tiempo-normal-despues.png)
- 1960 × 572. [Antes](evidencias/auditoria-concurrencia-mgu21/tiempo-alto-antes.png) · [Después](evidencias/auditoria-concurrencia-mgu21/tiempo-alto-despues.png)
- [Radar en BMW y AA](evidencias/auditoria-2026-12/radar.jpg) · [Tres indicadores de día y noche](evidencias/auditoria-2026-12/marcadores-dia-noche.png)

## Skills y segunda revisión

| Skill comprobada en sesión | Aplicación |
| --- | --- |
| `full-project-audit` | Matriz por subsistema, comparación desde main y severidad por fallo reproducible. |
| `bmw-mgu-expert` | Contratos locales NDS, OAP, visibilidad, interacción y multimedia. |
| `security-best-practices` | Revisión defensiva de límites, TLS, cancelación tardía y soporte de runtime. |
| `api-cost-control` | Conteo de solicitudes, uso de transportes falsos y revisión de cadencias y cachés. |
| `intelligent-testing` | Pruebas que fallaban en la base, paridad de geometría, casos de cierre y validación de Node 8. |
| `thermos:thermo-nuclear-code-quality-review` y `thermos:thermo-nuclear-review` | Segunda pasada del diff por fronteras de módulos, ciclo de vida, seguridad defensiva y regresiones. |
| `impeccable`, `ui-ux-pro-max`, `premium-ui-design` | Auditoría del estado sin conexión, tamaño, claridad y contraste en ambos perfiles. El renderer del producto y el emulador son la fuente de las capturas. |

Se volvieron a recorrer las rutas de ocultación, caducidad, falta de pronóstico, cambio de fuente, error de transporte y recreación de la sesión. La revisión de segunda pasada añadió la cancelación de IGN al fallar el pronóstico y la prueba de cuerpo tardío de DASH. También unificó el cierre del transporte ante error, timeout y fin de sesión y comprobó que la caché de ruta utiliza una identidad que el modelo cambia al reemplazar la geometría, y que un topónimo largo no invade el aviso. Al repetir la suite bajo carga aparecieron dos pruebas intermitentes en AA. El simulador de reconexión inyectaba píxeles directamente en el decodificador y omitía la señal de salud del capturador. La prueba con worker real iniciaba el cierre antes de confirmar el fallo de captura. Ahora simulan esa señal y esperan la confirmación correspondiente. Se conservan las comprobaciones del anillo anterior, la retirada incierta, el código de salida y la ausencia de vídeo. Los plazos de producción de AA no cambiaron. La validación no requiere datos personales, hardware ni servicios facturables.

## Pendiente, distribución y reversión

- Quedan pendientes en MGU21 el tiempo de GPU, memoria compartida y sesiones largas, el arbitraje de foco con Hmi8, la franja de iDrive y las cámaras, la proyección desde el teléfono, el audio por altavoces y el micrófono. También requiere coche reproducir una ruta BMW con paradas de carga y comprobar qué datos consume Maps del sensor 6.
- Esta rama conserva la versión 0.2.64 para comparar con la publicada. El paquete se comprobó localmente. La versión publicada queda como referencia de reversión. Una vez integrada la rama, revertir su commit devuelve los cuatro comportamientos al estado anterior sin migrar preferencias, rutas ni cachés. La prueba no cambia la instalación del vehículo.
