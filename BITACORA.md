# Bitácora técnica de BMWLauncher

## 2026-12-12 · Trazado BMW ausente con llegada y maniobra

- Se reprodujeron dos casos con el observador y el modelo reales. Una llamada de exportación que quedaba pendiente bloqueaba las exportaciones posteriores. Una nueva geometría de la misma ruta se descartaba cuando el informe de llegada incluía tiempo y distancia pero omitía las coordenadas del destino.
- El plazo de la exportación se acota y los resultados tardíos solo se aplican a la petición vigente. Una geometría renovada se valida con el último extremo BMW comprobado de esa misma ruta si el informe parcial lo omite. Un cambio o una invalidación de ruta descarta esa referencia.
- Pasaron 163 pruebas dirigidas de navegación, mapa BMW y radares. Los módulos instalados cargaron en Node.js 8.16.2. Se revisó el dibujo con geometría de prueba a 1960 × 572. Falta determinar cuál de los casos corresponde al guiado del i4.

## 2026-12-12 · Ajustes del asistente y filtros de POI

- Los ajustes omiten el identificador de modelo y el editor de clave omite el proveedor. Borrar y Oír voz usan el control de botón común con sus estados de foco y disponibilidad.
- La lista de voces usa un borde interior y enmarca toda la fila de la voz activa. El foco conserva su punto y Anterior y Siguiente usan el control de botón común.
- La lista aprovecha la altura del panel para mostrar cinco voces por página. Los botones se sitúan en la parte inferior. La prueba recorre ambas páginas y comprueba su altura y límites.
- El simulador con datos de prueba precarga tres visitas y una posición simulada en Madrid. Los destinos y sus distancias aparecen debajo del buscador del mapa. El historial de prueba se guarda en un archivo propio.
- Gasolineras, Cargadores y Servicios de carretera tienen interruptores propios. Se conservan las preferencias guardadas por categoría. La prueba conmuta los tres controles y comprueba los marcadores visibles tras cada pulsación.
- Pasaron 66 pruebas de navegación y asistente. Los módulos cargan en Node.js 8.16.2. Se revisaron las capturas a 1960 × 572.

## 2026-12-12 · Radio IP, Noticias, Tiempo y lista de TV

- Radio IP muestra hasta cinco emisoras. La flecha de cabecera devuelve al reproductor mediante toque o pulsación del mando. El foco de la fila y la emisora activa tienen resaltados distintos.
- Noticias conserva la cabecera común. El contador sigue al artículo visible. La fuente, el titular y el resumen quedan alineados arriba con la foto del medio. El simulador con datos de prueba carga una foto local de Nicolas Vigier, CC0, para el primer artículo. [Foto de referencia](https://commons.wikimedia.org/wiki/File:Madrid_(39198052734).jpg)
- Tiempo coloca el estado debajo de la ilustración y agrupa precipitación y viento debajo de las máximas y mínimas. Recupera la línea de cabecera y da más espacio al gráfico por horas de precipitación. TV muestra siete canales con filas, nombres y programación más grandes.
- Se ejecutaron 63 pruebas de Tiempo, Radio IP y DriveHub y se cargaron los módulos con Node.js 8.16.2. Se revisó el simulador a 1960 × 572. El mando físico queda pendiente de comprobar en el coche.

## 2026-12-12 · Tiempo, navegación y medios reales en el emulador

- Atrás restauraba la cámara previa aunque estuviese desplazada. Cerrar podía dejar el encuadre del panel saliente. Al volver al mapa resolvemos ambos con el seguimiento del coche y la animación existente de Centrar. Los retornos entre paneles conservan su propio encuadre.
- La barra de búsqueda y la lista de destinos rápidos comparten 378 píxeles lógicos, frente a los 420 anteriores. La geometría de foco, toque y exclusión de rótulos usa el mismo ancho.
- El panel de llegada reducía los botones verticales durante el guiado. Pasa de 150 a 62 píxeles de alto, con valores e iconos, y deja los botones en 60 × 60 en ambos estados. El aviso de tráfico queda encima sin tapar la fila de acciones.
- `--drivehub --live --mute` usa las fuentes reales sin abrir la salida de audio. Radio espera PCM antes de mostrar «En directo» y animar el vúmetro. Noticias y TDT conservan sus peticiones reales. El reproductor de TV decodifica vídeo sin la salida PCM del navegador en este modo.
- Tiempo conserva la cabecera y la localidad. Una pestaña alterna las horas y los días. La pulsación larga pone el foco en la pestaña, la corta confirma y Atrás retira el foco. La curva y las barras utilizan los datos del proveedor. Los nueve iconos se ajustan por su área visible.

## 2026-12-12 · Fallo de salida durante una conversación

- Al fallar el conversor o la salida PCM, el asistente cerraba también el micrófono y el WebSocket. Un fallo tardío durante una interrupción podía aparecer como un error del micrófono.
- El cliente conserva la captura y la respuesta escrita cuando falla la reproducción. Descarta los fragmentos de audio de esa respuesta y permite abrir de nuevo la salida para el siguiente turno. Un fallo de captura conserva su propio mensaje. Las pruebas simulan la pérdida del conversor, comprueban que se reutiliza el micrófono y verifican que el siguiente turno vuelve a admitir PCM. Queda probar la salida y la captura físicas en el i4.

## 2026-12-12 · Voz detectada entre la interrupción de Gemini y el evento de actividad

- La secuencia simulada con `interrupted` y transcripción provisional, sin `ACTIVITY_START`, cerraba la escucha al cumplirse diez segundos a pesar de que Gemini seguía transcribiendo la voz del usuario.
- El cliente transmite un evento local de actividad cuando Gemini emite texto provisional. El Motor lo usa para renovar el plazo de escucha. Las pruebas verifican 36 segundos de voz simulada tras interrumpir, un solo WebSocket, cierre a los diez segundos de silencio y descarte del audio de la respuesta anterior. Se usaron reloj y WebSocket locales. Queda probar la captura física y qué eventos entrega la sesión real. [Contrato de Gemini Live](https://aistudio.google.com/api-reference/live#BidiGenerateContentServerContent)

## 2026-12-12 · Gong de radar tras la pantalla del teléfono

- Al cubrirse la capa de BMWLauncher, el detector de radar borraba el plazo del gong pendiente. Tras volver a la capa, el gong interrumpido podía perderse o adquirir una ventana nueva para el mismo radar.
- Una superposición temporal conserva la aproximación y su plazo. Se libera el proceso detector y se retira el sonido. Al volver, el gong requiere que una posición nueva confirme el mismo radar dentro del plazo anterior. La prueba simula dos superposiciones, conserva el aviso visual tras agotar el plazo y retira el aviso al pasar el radar. Falta validar la secuencia completa en el i4.

## 2026-12-12 · Pantalla del teléfono antes del aviso de llamada

- Al recibir primero el aviso de capa cubierta del renderer, el Motor cerraba TDT y borraba el canal. La prueba invierte el orden de las señales y reproduce que la sintonización queda perdida al volver de la llamada.
- TDT guarda provisionalmente el directo si el renderer cubre la capa. Solo lo restaura al regresar si BMW confirmó la llamada durante esa transición. La prueba conserva el cierre al volver de una superposición sin llamada y la cancelación si se abandona el launcher. Falta repetir el orden de eventos con el i4.

## 2026-12-12 · Cesión de audio a Android Auto

- La selección de la vista Android Auto suspendía radar, pero la sesión seguía publicando el nivel normal de Radio IP o TDT aunque AudioManager anunciase una ruta `AndroidAutoMedia` activa. El mezclador podía conservar el foco de medios de la aplicación.
- El OAP transmite el estado de esa ruta junto con las rutas de voz. Mientras Android Auto está seleccionado, una conexión multimedia activa silencia la salida propia y libera su foco. La selección de Radio IP recupera la vista BMW. Las regresiones cubren la transición, la pérdida de confirmación, el cierre de Android Auto y la selección desde MEDIA mientras iDrive aún comunica la ruta anterior. Falta probar que el firmware anuncia la transición a tiempo en el i4.

## 2026-12-12 · Reapertura única de una salida PCM lenta

- La traza del i4 separa la apertura de Radio de 36.004 tramas aceptadas/s y la limpia de 47.999. En la primera se mantuvo el búfer lleno y se reprodujo el corte. Otra prueba física observó unas 98 esperas de escritura por segundo durante las aperturas lentas. Una llamada y algunos cambios de fuente devolvieron el sonido limpio al renovar la ruta.
- El mezclador renueva una vez la salida y la concesión del directo cuando se juntan ritmo bajo, cola ALSA ocupada y esperas de escritura durante cuatro segundos. La prueba simula una salida sana con contrapresión, otra a 36.000 tramas/s y una reapertura que sigue lenta. El directo conserva su decodificador y la política excluye el sonido prioritario de esta renovación. Queda medir cuánto tarda la renovación y si recupera el ritmo en el i4.

## 2026-12-12 · Desbordamientos en la cola compartida

- En 11,1 s de Radio IP con cortes, la traza 0.2.92 registró 532.480 tramas de entrada, 418.560 tramas en los bloques del mezclador y el mismo número de tramas en cola al inicio y al final. La diferencia deja un mínimo de 113.920 tramas de entrada descartadas. Esa revisión carecía de un contador del motivo del descarte.
- El Motor registra las tramas descartadas al desbordar la cola de la fuente en reproducción. Las pruebas separan ese contador de los descartes al cambiar de fuente y del relleno añadido por falta de muestras. El analizador conserva el valor desconocido para trazas antiguas. Queda cotejar el contador con el reloj del dispositivo y la audición del i4.

## 2026-12-12 · Avance de ALSA durante los cortes

- Al restar el retardo ALSA en la traza del i4 con 0.2.92, la posición estimada avanzó a 35.978 y 35.943 tramas/s durante los cortes de Radio IP y TDT, y a 48.002 tramas/s cuando Radio volvió a sonar limpia. Durante el primer tramo, el retardo reportado permaneció en 3.072 tramas mientras el productor entregaba 47.971 tramas/s.
- El analizador local añade `playedFramesPerSecond` y distingue la aceptación del avance de la posición. Se verifican el llenado del búfer, el avance cero con informes nuevos, los informes repetidos y los cambios de dispositivo. El origen de la diferencia de ritmo dentro de SmartX sigue pendiente. [Mediciones](TDT-AUDIO-MGU21.md#secuencia-radio-ip-tdt-y-radio-ip-en-el-i4--12-12-2026)

## 2026-12-12 · Casita y selector MEDIA pendientes a la vez

- En la base 0.2.97, iDrive puede aceptar la orden de la casita mientras conserva brevemente el contexto de Android Auto. En ese intervalo, el servicio confirmaba una petición pendiente del selector MEDIA y podía abrir Radio IP al salir.
- Se espera a que se resuelva la salida antes de confirmar una selección de radio. La regresión simula un cambio de fuente durante la petición de la casita y vuelve a leer un contexto AA anterior al definitivo. Queda verificar la transición con el paquete de prueba en el i4.

## 2026-12-12 · Gong durante la recuperación de medios

- Si un radar vigente llegaba mientras Radio IP o TDT esperaba reabrir el dispositivo, el mezclador devolvía un fallo al gong y consumía una de sus oportunidades de aviso. La regresión reproduce la caída del dispositivo y el aviso durante el plazo de espera de la radio.
- El aviso puede adelantar la apertura pendiente cuando la política autoriza el gong. Se conservan el contador de reintentos, la espera de liberación de la salida y la cancelación ante llamada o locución. La prueba comprueba que la nueva salida recibe el gong, se descarta la radio que llegó durante la espera y su productor sigue conectado. Queda oír la transición en el i4.

## 2026-12-12 · Inicio del asistente durante la recuperación de medios

- Si una conversación empezaba mientras Radio IP o TDT esperaba un reintento de salida, el mezclador rechazaba el primer bloque de voz por el plazo heredado de los medios. La regresión reproduce la caída del dispositivo PCM y el inicio de otra conversación durante la espera.
- El cambio a la prioridad del asistente reinicia el plazo de reapertura. Se conserva la espera de cierre del auxiliar y el arbitraje del foco. El banco simulado comprueba que la voz llega al nuevo dispositivo, que Radio permanece conectada sin sonar y que un fallo durante una respuesta conserva el plazo de recuperación de medios. Queda probar esta transición en el i4.

## 2026-12-12 · Radio IP desde el selector MEDIA

- Al elegir Radio en el selector MEDIA del coche después de Android Auto sonaba el sintonizador BMW. El OAP de Radio IP no observaba la selección de medios. El observador recupera los permisos de lectura de `MediaSource` de 036.010.004 y reconoce el sintonizador por el tipo anunciado.
- En local, una notificación con un ID ausente del catálogo entre Android Auto y el sintonizador borraba la confirmación de que la fuente anterior era distinta de Radio. El observador conserva esa confirmación durante el plazo original de tres segundos. Un ID desconocido posterior a una selección de Radio sigue cancelando la petición pendiente. La regresión reproduce la secuencia y demuestra la caducidad de la muestra. Queda comprobar la secuencia real de IDs en el i4.
- El Motor tramita el cambio una vez tras leer un contexto Hmi8 posterior a la selección y confirmar que sigue en la capa del launcher. Reabre la última emisora IP por el foco multimedia existente. El selector de pantalla del launcher añade una acción Radio IP.
- La regresión reproduce la transición desde Android Auto, una lectura de contexto anterior, la salida antes de confirmación y un cambio realizado fuera del launcher. Queda comprobar en el i4 el contexto que anuncia iDrive al usar MEDIA y la conmutación audible de la fuente.

### Carga de la prueba sobre 0.2.96

- En `mgu-deploy` (`54c656a`), la decisión de instalación ID8 clasifica la app de prueba como ya instalada si el coche lleva la 0.2.96 oficial. La comprobación invocó `appDecision` con los datos del paquete generado. El Motor compara los manifiestos con sumas de cada fichero y admite un cambio de contenido con el mismo número. Cambiar solo el Motor deja al OAP oficial sin la observación de `MediaSource`.
- Se empaquetaron las parejas de `0135096` y `6ba68c9` con el lector USB y empaquetador de MGU Store. Se cotejaron los ficheros de origen con Git, los hashes del Motor y el permiso OAP de lectura en la prueba. La restauración del Motor puede usar el artefacto oficial. Para volver a cargar la app con la misma versión hace falta una reinstalación que regenere sus permisos y preserve sus datos. Esa operación sigue pendiente en el coche.
- En el i4 se verificó por Tailscale que la pareja activa es la 0.2.96 oficial. Al elegir Radio desde MEDIA, el usuario oyó la radio BMW y siguió viendo BMWLauncher. La consulta Hmi8 posterior mantuvo el contexto nativo de Android Auto (estado 1, applet 50), que la capa del launcher puede conservar como fondo. Queda probar que la selección llega al observador de la app de prueba y conmuta el audio a Radio IP.
- El catálogo de 036.010.004 confirma `MediaSource` (45249 v1, instancia 1), los getters de `sources` y `activeSourceId`, la notificación de `activeSourceId` y los tipos de sintonizador 1, 2 y 4. Una sonda de solo lectura ejecutada por Tailscale quedó en espera de disponibilidad del servicio y terminó con su plazo. No se observó ningún evento de selección. La prueba pendiente debe usar el proceso OAP instalado con los permisos de lectura del paquete de prueba.
- El Motor en ejecución carecía de `JAVI_ASSISTANT_CAPTURE_DEVICE`. ALSA anunciaba dos entradas de captura Bluetooth. La comprobación no abrió el micrófono ni modificó la unidad.

## 2026-12-12 · TDT tras la pantalla del teléfono

- Si la pantalla del teléfono retiraba la capa, la sesión cerraba el vídeo igual que al salir del launcher. El reproductor de Radio IP conservaba su petición de reproducción, pero TDT perdía el canal en directo que debía reabrir. La regresión simula la llamada con la capa visible, la retirada de la capa y su retorno antes de colgar. El canal no volvía.
- TDT libera el decodificador al ocultarse y conserva el identificador de su directo. Retoma ese canal al confirmar la capa y el fin de llamada. Una salida del launcher o una selección de Radio anulan la espera. La prueba comprueba el retorno y la cancelación al salir durante la pantalla del teléfono.
- La regresión dirigida pasó y los dos módulos cargaron en Node 8.16.2. Queda validar la recuperación de vídeo y sonido en el i4 cuando iDrive abre la pantalla del teléfono.

## 2026-12-12 · Bloques parciales de TDT con la salida PCM lenta

- En el i4, con el canal TDT decodificado por delante, el consumidor aceptaba unas 36.000 tramas/s y el productor entregaba unas 28.000 tramas/s al mezclador. Se reprodujo una pérdida adicional en local usando el reloj de TDT, el mezclador y un consumidor simulado a 36.000 tramas/s. En uno de los escenarios entregaba 28.320 tramas útiles/s y 7.648 de relleno.
- Al esperar a que el productor complete un bloque, el mismo escenario pasó a 35.968 tramas útiles/s y cero de relleno. La espera se limita a 60 ms desde el primer intento y se cancela ante un final de flujo o un aviso prioritario. En el modelo a 48.000 tramas/s se mantuvieron las 48.000 útiles/s. Falta medir el cambio en el i4 y explicar por qué su salida entra en el estado de 36.000 tramas/s.
- En `7e65d5f` pasaron 945 pruebas de la suite completa en Windows, con diez casos Linux omitidos. Pasaron las 42 pruebas del banco de audio Linux. Los módulos cargaron en Node 8.16.2 y el empaquetador Store verificó los cinco componentes 0.2.93. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48958015912)

## 2026-12-12 · Captura antes de conectar con el proveedor

- Una entrada configurada que fallaba podía abrir primero la sesión del proveedor y abortar al fallar ALSA. El trabajador de audio anuncia la disponibilidad al recibir la primera trama PCM completa. El asistente espera esa señal antes de conectar y empieza a enviar PCM tras la confirmación del proveedor. Mientras se abre la sesión se descartan las muestras. La espera de captura está acotada a cinco segundos desde su arranque.
- Las pruebas verifican cero conexiones ante fallo, falta de muestras o llamada durante el arranque. También comprueban que los avisos tardíos no reabren la voz, que una nueva conversación espera a que se libere el micrófono y que la escucha se conserva durante las interrupciones de la respuesta. En `9db8f28` pasaron 943 pruebas en Windows, con diez casos Linux omitidos. Pasaron además 42 pruebas del banco Linux, la carga con Node 8.16.2 y el empaquetado Store de la 0.2.93. Falta validar la ruta PCM real del i4. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48957216559)

## 2026-12-12 · Comparativa en el i4 con la 0.2.92

- El usuario instaló la 0.2.92 durante el ensayo. Se retiró el Motor temporal de la 0.2.90 y se verificó la 0.2.92 original. El usuario reprodujo los cortes también con esa versión. Sobre la 0.2.92 se cargó una copia con el reloj monotónico, el cierre ordenado y la traza, conservando el nuevo relevo de fuentes al sintonizar.
- En la secuencia Radio, TDT y Radio, el usuario oyó cortes en los dos primeros tramos y Radio limpia al final. Las tres aperturas aceptaron 36.004, 36.045 y 47.999 tramas/s. En el primer tramo el productor entregaba 47.971 tramas/s y la cola mantenía 25,6–30,7 kB. Durante TDT había 386–738 kB decodificados en cola y cero lecturas vacías o descartes del trabajador, aunque su entrega al mezclador bajó al seguir el reloj de salida.
- La llamada real cortó la Radio y esta volvió sola al colgar, sin cortes. Se lanzó un gong por el canal de radar con la Radio activa. El usuario oyó la atenuación y el gong, pero pidió más separación. En la copia temporal faltaba el contador de tramas de voz que espera el mezclador, por lo que la finalización del aviso no quedó confirmada.
- El ajuste reduce Radio y TDT al 12,5 % durante el gong y sube la ganancia del aviso de 0,75 a 1,25 cuando comparte salida con medios. Se mantiene la compresión de picos. Se perdió ENET antes de cargar el ajuste. El temporizador de la copia de diagnóstico estaba activo para restaurar la 0.2.92 a las 09:18:15 UTC. No se pudo comprobar el resultado tras desconectar.
- En `a2aead0`, el auxiliar ALSA empaquetado elimina la dependencia de `arecord` para una entrada explícita. Las pruebas Linux verificaron PCM16 mono a 24 kHz, recuperación ante lecturas transitorias y cierre al cancelar. Pasaron 42 pruebas del mezclador. La entrada PCM del habitáculo sigue pendiente de validar y no se activó en el i4. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48955582217)

## 2026-12-12 · Registro compartido de Radio y TDT

- Para medir el corte sin reemplazar el ejecutable durante la prueba, `JAVI_AUDIO_MIX_TRACE=1` activa la captura acotada del propio mezclador. Quedan registrados productor, cola, tramas mezcladas, silencio de relleno, contrapresión y aceptación real de ALSA por apertura. `Analizar-Audio-TDT.js` permite cotejar las medidas alrededor de la hora de un corte.
- La regresión reproduce la diferencia entre un dispositivo que acepta 36.000 tramas/s con cola y un productor lento que deja huecos en una salida que acepta 48.000. En `52fc87d` pasaron 37 pruebas dirigidas en Windows y 42 en el banco Linux, incluida la escritura del registro desde el proceso real con el auxiliar ALSA empaquetado. Carga verificada en Node 8.16.2 y empaquetado Store de los cinco componentes 0.2.91 correcto. Queda recoger una traza en el i4 con este Motor. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48954671096)

## 2026-12-12 · Cierre del dispositivo PCM al cambiar de prioridad

- La rama terminaba el auxiliar con `SIGTERM`. Hasta ese momento, solo el EOF o un error pasaban por `snd_pcm_close`. En el conector SmartX de referencia, el cierre ALSA libera la conexión y el cierre del fichero de exclusividad. [Conector Intel](https://github.com/intel/AVB-AudioModules/blob/master/private/src/alsa_smartx_plugin/IasAlsaSmartXConnector.cpp)
- El auxiliar atiende `SIGTERM` tanto al esperar PCM como al esperar espacio en ALSA. Llama a `snd_pcm_drop` para descartar el búfer y a `snd_pcm_close`. El Motor mantiene el límite de 500 ms antes de forzar la salida de un auxiliar bloqueado. El EOF conserva el recorrido habitual.
- En `274083b` pasaron las dos regresiones de cancelación, las ocho pruebas previas del auxiliar y las 41 del mezclador en Linux. El empaquetador de Store comprobó los cinco componentes y enlazó 22 módulos OAP con un donante sintético. Se verificaron ELF x86-64, intérprete `/lib/ld-linux-x86-64.so.2` y GLIBC hasta 2.17. Queda medir el cierre y las reaperturas en SmartX y comprobar si este cambio afecta a la caída a 36.000 tramas/s. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48953969755)

## 2026-12-12 · Ensayo de audio en el i4 por ENET

- El i4 llevaba el Motor 0.2.86 y Node 8.16.2. Se probaron once archivos JavaScript de `7df4df2` sobre una copia de ese Motor. Se cotejaron los hashes antes y después y la sintaxis en la MGU. La app OAP siguió en su revisión instalada.
- El usuario confirmó Radio IP sin sonido con el vúmetro en movimiento y TDT con vídeo sin sonido. Tras una llamada el vúmetro paró y la radio siguió muda. El Motor registró `audio-timeout`. La TDT seguía recibiendo y presentando vídeo y enviando PCM hacia el mezclador.
- Se retiró el Motor temporal y se verificó el arranque del original. El usuario reprodujo la falta de sonido con 0.2.86. En esta revisión se observó al auxiliar dos veces en espera de futex antes de confirmar la apertura de SmartX. El registro mostró `audio-timeout` y una pérdida de foco. El auxiliar instalado sí dio `ready` con ALSA `null`.
- Una sonda de diagnóstico compilada con Zig 0.14.1 para Linux x86-64 y GLIBC 2.17 confirmó que `snd_pcm_open` devolvía y la configuración SmartX quedaba esperando en `snd_pcm_set_params`. Con `null` terminó correctamente. Se retiró la sonda. Tras el reinicio normal autorizado, volvieron Radio y TDT, ambas entrecortadas con el Motor 0.2.86.
- En la radio, el auxiliar leía entre 174,9 y 186,9 kB/s durante once intervalos de un segundo. Con el reloj monotónico de `99f1de5` el rango fue de 187,7 a 199,6 kB/s en doce intervalos para 192 kB/s nominales. El usuario confirmó Radio IP sin cortes. La muestra de TDT siguió entrecortada y el auxiliar leyó 135,4–153,6 kB/s con esperas de escritura. La cola decodificada conservaba más de 400 kB de PCM y el trabajador no registró descartes ni falta de muestras. No se ha identificado la causa del menor ritmo de SmartX con TDT.
- Durante una llamada real la radio se silenció y volvió sola al colgar. La radio se oyó limpia tras colgar, aunque los cortes reaparecieron al cambiar entre Radio y TDT. En otro ensayo instrumentado hubo Radio entrecortada, TDT limpia y Radio entrecortada después. La fuente seleccionada por sí sola no determina el estado.
- Los dos tramos de Radio con cortes midieron 35.972 y 35.994 tramas/s aceptadas por ALSA. El primer tramo limpio de TDT midió 47.419. El reloj del mezclador se mantuvo en 50 ciclos/s, la cola de Radio rondó 26–31 kB y no hubo relleno de silencio durante esos tramos de Radio. El auxiliar registró 144 esperas/s en el estado degradado. Las cifras de ALSA se calcularon sobre sus informes acumulados, entre la primera y la última muestra de cada proceso.
- Con la misma emisora, se abrió un auxiliar de ensayo con pausa de 2 ms en vez de 10 ms y el mismo presupuesto nominal sin avance. El binario ejecutado se verificó por SHA-256. El usuario siguió oyendo cortes y ALSA aceptó 36.000 tramas/s con 500 esperas/s. Se descartó el cambio. El mismo escalón de unas 36.000 tramas/s ya se había medido con la TDT anterior al mezclador compartido. Queda explicar el cambio de ritmo del consumidor SmartX. [Mediciones previas](TDT-AUDIO-MGU21.md)
- Al acabar, se restauró y verificó el Motor 0.2.86, retirando el auxiliar, la instrumentación, el temporizador y la configuración temporal. El gong, la navegación y el micrófono real siguen pendientes de ensayo audible.
- La suite completa de `830ba81` registró 936 pruebas correctas y nueve omitidas. Una comprobación de disponibilidad de AA falló con carga y pasó al repetir sus seis pruebas en aislamiento. El reloj añade una regresión determinista para el retraso acumulado y el límite de recuperación. [Banco de audio actualizado](https://github.com/javimagro/carlauncher/actions/runs/48952518959)
- Las dos entradas físicas de ALSA se anuncian como captura Bluetooth HFP. El perfil SmartX de voz tiene su propio bloqueo y la app sigue sin entrada configurada ni `arecord`. No se capturó audio del habitáculo.
- La rama se puso al día con `main` en `830ba81`. Conserva los radares en el mapa BMW y refuerza el orden entre locución y alerta. Pasaron 134 pruebas dirigidas en Windows y 40 en Linux. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48951089918)

## 2026-12-11 · Verificación general de la rama de audio

- En `993d0c4`, `node --test --test-timeout=30000 --test-concurrency=1 emulator/split/*.test.js` ejecutó 939 pruebas en Windows. Pasaron 929, se omitieron nueve de Linux y falló `aa-tdt-lease.test.js` al esperar el arranque de Android Auto antes de comprobar la renovación de su conexión. El fallo se repitió al aislar esa prueba en el directorio de trabajo.
- La misma prueba aislada pasó tanto en la base `c7b8b6f` como en `993d0c4` desde la misma carpeta temporal. En ambas ejecuciones hubo cuatro renovaciones y diez fotogramas sintéticos durante el bloqueo de la interfaz. El fallo de la pasada completa queda registrado.
- La revisión de producción `0f395f7` pasó las 39 pruebas del banco PCM de Linux. Quedan la ruta SmartX por altavoces y una entrada PCM utilizable en el i4. La unidad examinada carece de `arecord`. [Banco de audio Linux](https://github.com/javimagro/carlauncher/actions/runs/48859592050)

## 2026-12-11 · Audio y transcripción atrasados en OpenAI Realtime

- Al acabar la intervención del usuario, la sesión volvía a aceptar la salida aunque todavía llegaran mensajes de la respuesta interrumpida. El WebSocket local reproduce el audio anterior antes y después del inicio de la respuesta nueva.
- La sesión registra el identificador de la respuesta activa y lo retira al detectar otra intervención. Audio, transcripción, herramientas y confirmaciones con otro identificador quedan descartados. El micrófono mantiene el envío y el truncado conserva el identificador del elemento de audio. [Protocolo de OpenAI Realtime](https://developers.openai.com/api/reference/resources/realtime#responsecreatedevent)
- En `0f395f7` pasaron 165 pruebas dirigidas en Windows y 39 en el banco PCM de Linux. Ambos módulos cargaron en Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente el ensayo audible en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48859592050)

## 2026-12-11 · Cierre tardío de una respuesta interrumpida en Gemini Live

- La señal de interrupción podía devolver la sesión a escucha antes de llegar el cierre del turno cancelado. Su audio y su cierre podían entrar como parte de la nueva respuesta, incluso si ya había terminado la intervención siguiente.
- La sesión conserva la captura y los eventos de actividad. Descarta los mensajes de la respuesta anterior hasta su marca de fin. La regresión usa un WebSocket local con señales separadas y combinadas. [Protocolo de Gemini Live](https://aistudio.google.com/api-reference/live#BidiGenerateContentServerContent)
- En `014af1e` pasaron 165 pruebas dirigidas en Windows y 39 en el banco PCM de Linux. Ambos módulos cargaron con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente el ensayo audible con el micrófono del i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48858721090)

## 2026-12-11 · Silencio con ruido de fondo durante la escucha

- El nivel PCM podía reiniciar la espera de diez segundos aunque el proveedor no hubiera señalado voz. Se reproduce con ambos proveedores simulados mediante bloques que superaban el umbral anterior.
- La escucha sigue enviando PCM y usa las señales de actividad del proveedor para conservar la sesión mientras el usuario habla. La comprobación de conversación larga conserva 36 segundos de entrada con voz detectada por el proveedor. En ausencia de detección, la sesión termina al cumplir los diez segundos. [Detección de voz de OpenAI](https://developers.openai.com/api/docs/guides/realtime-vad) y [eventos de Gemini Live](https://aistudio.google.com/api-reference/live#VoiceActivity)
- En `368396b` pasaron 164 pruebas dirigidas en Windows y 39 en Linux. Ambos módulos cargaron con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente el ensayo con micrófono real y ruido del habitáculo. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48857885959)

## 2026-12-11 · Confirmación de posición antes del gong de radar

- Si terminaba una locución con una posición nueva pendiente del detector, el gong podía salir en el mismo fotograma usando la detección anterior. El detector podía confirmar después que el radar ya quedaba atrás.
- El sonido espera a que la detección corresponda a la última posición. La regresión reproduce la carrera con navegación BMW y Android Auto, comprueba el gong si el radar sigue delante y verifica su cancelación si ya se ha pasado.
- En `4b35537` pasaron 162 pruebas dirigidas en Windows y 39 en Linux. El banco Linux usa el WAV empaquetado y retrasa la respuesta del detector de forma controlada. El módulo cargó con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente comprobar el resultado por los altavoces del i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48856993079)

## 2026-12-11 · Recuperación de la radio tras un fallo de la salida de voz

- Si el auxiliar PCM fallaba durante una respuesta del asistente, el mezclador cerraba la voz y también el transporte de la radio silenciada. La detección del directo para reintentar dependía de que su ganancia fuera mayor que cero.
- El mezclador conserva el productor en directo durante un fallo recuperable, aunque esté silenciado. Cancela la respuesta interrumpida, respeta la pausa de reintento y reabre con muestras nuevas cuando el programa vuelve a estar habilitado. La regresión reproduce la pérdida del socket y comprueba su recuperación sin reconexión del productor.
- En `99bdfb9` pasaron 162 pruebas dirigidas en Windows y 39 en Linux. El mezclador cargó con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente comprobar la recuperación con la salida real del i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48855778524)

## 2026-12-11 · Retirada de la prueba nativa de TDT sin aviso de fin

- Si el puente recibía la retirada de la ruta sin el aviso previo de fin o error, el reproductor podía quedarse activo y seguir bloqueando al mezclador. Una retirada sin confirmar tampoco habilitaba la comprobación de ausencia de ruta mientras el trabajo seguía marcado como activo.
- La retirada cierra el reproductor de prueba cuando falta el estado terminal. Si aún no se confirma la ausencia de ruta, se mantiene la exclusividad y se espera a la siguiente lectura válida. Las regresiones cubren la limpieza del vídeo y del WAV, y comprueban que una lectura antigua o una ruta aún presente no liberan el audio.
- En `b3465d8` pasaron 161 pruebas dirigidas en Windows y 38 en el banco PCM de Linux. Los dos módulos modificados cargaron con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente comprobar la retirada real en iDrive. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48854244859)

## 2026-12-11 · Llamada durante la respuesta hablada

- El ensayo comunica una llamada entrante desde el observador hasta la sesión del launcher durante una respuesta del asistente. Usa un proveedor y un micrófono simulados, un productor continuo de radio y el FFmpeg y el auxiliar ALSA empaquetados.
- La captura verifica que se descarta el final marcado de la respuesta, se cierra el proceso de micrófono y se mantiene el silencio hasta colgar. La radio vuelve con muestras nuevas y el micrófono queda cerrado.
- En `7a97112` pasaron 38 pruebas en Linux y 57 pruebas dirigidas en Windows. Queda por comprobar la interrupción durante una llamada real en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48852898696)

## 2026-12-11 · Recuperación del directo después de una locución

- Mientras esperaba el fin de una locución para abrir la salida, el mezclador seguía guardando PCM del programa. La regresión reproduce la apertura de ALSA con esas muestras después de la locución, aunque el decodificador todavía no haya entregado audio nuevo.
- Si no hay salida activa, se descarta la cola anterior y el PCM que llega durante la espera. El reloj por fuente sigue contando las muestras recibidas. La reapertura requiere PCM nuevo, mientras una salida activa conserva la atenuación durante la locución.
- En `ff6d040` pasaron 160 pruebas dirigidas en Windows y 37 en Linux. El mezclador cargó con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente comprobar la recuperación por SmartX en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48852178446)

## 2026-12-11 · Locución durante la recuperación de medios

- Al colgar, la radio podía pedir foco. Si empezaba una locución antes de la respuesta de iDrive, la concesión tardía todavía abría PCM durante el guiado.
- El mezclador retira la salida que sigue en apertura al empezar la locución y espera a que termine antes de pedir el foco de nuevo. Una salida ya activa conserva su concesión y aplica la atenuación.
- La regresión retrasa la concesión de medios hasta después de empezar la locución. Reproduce la apertura prematura y comprueba la cancelación, el radar aplazado y la recuperación posterior.
- En `cb97e49` pasaron 160 pruebas dirigidas en Windows y 37 en Linux. El mezclador cargó con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP con donante sintético. Sigue pendiente el arbitraje de foco real en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48851116822)

## 2026-12-11 · Relevo del micrófono entre conversaciones

- Al cerrar y reabrir una conversación, la nueva podía cursar la orden de escucha antes de que terminase el proceso de audio anterior. Un dispositivo de captura exclusivo puede rechazar esa segunda apertura.
- El asistente espera el cierre del auxiliar anterior antes de arrancar la captura. Si se oculta la capa o entra una llamada durante la espera, se descarta la captura pendiente. La regresión reproduce la orden prematura y comprueba la cancelación por llamada.
- En `d9b9971` pasaron 159 pruebas dirigidas en Windows y 36 en Linux. El banco Linux abre dos sesiones consecutivas con un proceso de captura sintético que mantiene acceso exclusivo durante el cierre. El cierre del auxiliar también se comprobó bajo Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP de 22 módulos con donante sintético. Sigue pendiente el micrófono del i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48850178491)

## 2026-12-11 · Reconexión del observador durante una llamada

- Al cerrar el observador, una baja de suscripción sin respuesta podía impedir cerrar el proxy. La conexión OAP siguiente espera esa retirada para volver a recibir estados de llamada y voz.
- La regresión retiene la respuesta de la baja. Comprueba que se cierra el proxy y que una notificación tardía de fin de llamada de la suscripción retirada queda descartada.
- En `f6f2a10` pasaron 158 pruebas dirigidas en Windows y 35 en Linux. El observador cargó con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP de 22 módulos con donante sintético. Sigue pendiente la reconexión con iDrive real. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48848910648)

## 2026-12-11 · Cierre del dispositivo PCM antes de ceder la salida

- Al ceder la salida de Radio al asistente, el mezclador devolvía el foco y podía arrancar otro auxiliar mientras el anterior aún cerraba su dispositivo ALSA.
- La regresión devuelve enseguida el foco del dispositivo simulado y retrasa el cierre del proceso PCM. Antes del cambio se llegaban a iniciar dos auxiliares. Ahora el mezclador espera ambas confirmaciones y la voz llega al nuevo dispositivo una vez cerrado el anterior.
- En `791da53` pasaron 157 pruebas dirigidas en Windows y 34 en Linux. El mezclador cargó con Node 8.16.2. Se verificaron los paquetes locales 0.2.86 y el enlace OAP de 22 módulos con donante sintético. Sigue pendiente confirmar el relevo por SmartX en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48847957410)

## 2026-12-11 · Gong en curso al pasar de Radio a TDT

- El banco Linux alimenta los sockets de Radio y TDT a la vez con señales estéreo distintas y reproduce el WAV de radar empaquetado. La resta de canales identifica el programa y la suma permite seguir el gong en la captura ALSA.
- Al cambiar de Radio a TDT durante el aviso se sigue usando la misma salida. El programa seleccionado mantiene el 25 % de amplitud mientras suena el gong. La radio deja de llegar en cuanto entra la TDT, que recupera el nivel normal al acabar el aviso.
- En `24f42c4` pasaron las 33 pruebas de Linux. En Windows pasaron las 53 disponibles de orquestación y asistente y se omitieron las siete de Linux. Queda por comprobar la transición por SmartX en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48846271246)

## 2026-12-11 · Pausa breve en la salida PCM

- Con la tubería del auxiliar ALSA bloqueada durante 240 ms, el mezclador seguía sacando muestras de su cola. Al llenarse el búfer adicional de 100 ms, retiraba la salida con `audio-pipe` y perdía el final de la voz.
- El mezclador espera a que vuelva a aceptar escrituras y conserva las muestras en las colas acotadas por fuente. Se mantiene la retirada del auxiliar si el bloqueo agota el plazo.
- La regresión reproduce `audio-pipe` antes del cambio. Después verifica la entrega en orden de los ocho bloques y la confirmación del final una vez que avanza el reloj PCM.
- En `ad156d3` pasaron 138 pruebas dirigidas en Windows y 32 en Linux. El mezclador cargó con Node 8.16.2. `node tools/Verificar-PaquetesStore.js RUTA_STORE . 0.2.86` validó los paquetes locales y el enlace OAP de 22 módulos con donante sintético. Sigue pendiente la salida física del i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48845339916)

## 2026-12-11 · Interrupción en conversación en directo

- Con la radio en marcha, un proceso emite PCM de micrófono sintético y un proveedor simulado anuncia que el usuario vuelve a hablar mientras llega una respuesta a ALSA.
- La prueba comprueba que OpenAI recibiría la duración del prefijo de audio reproducido, que se descarta el final marcado de la respuesta y que el micrófono sigue enviando muestras. La segunda respuesta llega a ALSA, la radio sigue silenciada durante la escucha y recupera solo el PCM nuevo al cerrar la sesión.
- En `862473f` pasaron las 31 pruebas del banco Linux con FFmpeg y el auxiliar ALSA empaquetados. En Windows pasaron las 52 disponibles y se omitieron las seis de Linux. Quedan por comprobar el micrófono, el eco y el corte audible en el i4. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48844194231)

## 2026-12-11 · Transición entre medios y voz en el banco ALSA

- La prueba integrada usa el asistente con proveedor simulado, el FFmpeg empaquetado, el socket y el mezclador, y el auxiliar ALSA con salida a un archivo PCM. Comprueba radio y TDT por separado con muestras identificables.
- Durante la respuesta se sigue enviando PCM de medios y se comprueba que la salida contiene la voz y carece de esas muestras. Tras la confirmación del final se envían muestras nuevas y se verifica su reproducción sin recuperar las que caducaron durante el silencio.
- La lectura del archivo de prueba se hace después de reanudar los medios para recoger el último búfer que retiene el complemento de archivo de ALSA. En `9b3f0d6` pasaron las dos transiciones y las 30 pruebas del banco Linux. Las 52 comprobaciones disponibles de asistente y orquestación pasaron en Windows. [Resultados de Linux](https://github.com/javimagro/carlauncher/actions/runs/48843035286)

## 2026-12-11 · Final de la respuesta hablada del asistente

- La espera fija del mezclador podía dar por terminada una respuesta mientras ALSA todavía tenía voz en cola. El volumen de los medios podía recuperarse durante el final de una respuesta escrita con voz.
- La voz comparte la confirmación de avance del gong. Si vence el plazo de 1,2 s se descarta el PCM pendiente y se indica que el final queda sin confirmar. El asistente conserva la respuesta escrita y mantiene el micrófono en la conversación en directo.
- La regresión retrasa el reloj del dispositivo, comprueba el final confirmado y simula la falta de informe hasta verificar la devolución del turno sin un error fatal de salida. Pendiente comprobar la transición audible y el eco en el i4.

## 2026-12-11 · Confirmación de entrega del gong por ALSA

- El mezclador confirmaba el gong tras una espera fija de 180 ms aunque el dispositivo siguiera informando que todas las muestras estaban en cola.
- La entrega se confirma cuando la posición informada por ALSA alcanza el final del gong. Si no hay otro audio, se envían bloques de silencio para que el auxiliar actualice la posición. La espera se limita a 1,2 s y el detector conserva su reintento acotado si la salida no puede confirmar.
- La regresión retiene el gong en el dispositivo de prueba, confirma su reproducción al avanzar el reloj y verifica el fallo acotado si el informe no llega. El ensayo por altavoces sigue pendiente.

## 2026-12-11 · Pérdida del estado de una locución

- Tras 2,5 s sin informes, el nivel de los medios volvía al 100 % aunque la última lectura indicara una ruta de voz activa.
- El motor conserva cada ruta activa hasta recibir su cierre confirmado. La regresión activa BMW y Android Auto, interrumpe los informes y cierra las rutas por separado. La radio y la TDT se mantienen al 25 %, el gong sigue aplazado y el asistente no abre el micrófono hasta que terminan ambas rutas.

## 2026-12-11 · Recuperación de consultas de audio bloqueadas

- Una consulta SOME/IP que no resolvía dejaba ocupado el observador de telefonía o navegación. El teléfono podía quedarse esperando indefinidamente una lectura de fin de llamada.
- Cada consulta tiene un plazo de tres segundos. Al agotarlo, el observador retira el proxy y reintenta dos segundos después de que termine el cierre. Los mensajes tardíos se descartan y la navegación obtiene los identificadores de fuente del nuevo proxy.
- Las pruebas simulan una consulta telefónica bloqueada seguida de una confirmación de fin de llamada, una retirada de suscripción sin respuesta y un catálogo de navegación que llega después de sustituir el proxy.

## 2026-12-11 · Pérdida del estado de una llamada

- Durante una llamada confirmada, tras 2,5 s sin informes del OAP se descartaba el estado y se habilitaban las fuentes. La prueba reproduce la caducidad, un informe sin estado telefónico y la desconexión del enlace.
- El motor conserva el último estado telefónico confirmado hasta recibir otra lectura válida. La radio, la TDT, el radar y el micrófono permanecen silenciados durante la pérdida de señal. Al confirmarse el fin de llamada se recuperan los medios y el micrófono queda disponible para otra pulsación.

## 2026-12-11 · Gong interrumpido antes del siguiente fotograma

- Al entrar una locución o llamada, el mezclador podía cancelar el gong antes de que el detector recibiera el nuevo estado en el siguiente dibujo. El productor podía registrar ese cierre como un fallo de audio y consumir el reintento.
- El motor comunica al detector el cambio de prioridad en el mismo evento. Cierra el productor, invalida su respuesta pendiente y conserva el aviso mientras el radar sigue delante. La regresión simula dos interrupciones con respuestas tardías y confirma que el gong vuelve a sonar y se registra una sola entrega. Pasaron 46 pruebas dirigidas en Windows.

## 2026-12-11 · Progreso de voz al interrumpir al asistente

- El asistente calculaba el tramo reproducido a partir del PCM enviado al mezclador. En la regresión llegaban 120 ms de PCM al dispositivo de prueba, que solo confirmaba 30 ms de avance. El resto podía quedar indebidamente en el historial de OpenAI.
- El mezclador asocia las muestras de voz a la posición del dispositivo y descuenta el retardo ALSA. Al interrumpir, el asistente comunica 30 ms y cierra su salida para descartar el búfer. La prueba recorre el asistente, el socket y el mezclador con un dispositivo ALSA simulado. Falta cotejar la latencia perceptible y el eco en el i4.
- En `a1ab5ea` pasaron 884 pruebas en Windows y se omitieron las tres reservadas a Linux, que se ejecutaron con el auxiliar ALSA empaquetado. Node 8.16.2 cargó los tres módulos modificados y se cotejaron seis ficheros del paquete Motor. [Pruebas de Linux](https://github.com/javimagro/carlauncher/actions/runs/48826615102)

## 2026-12-12 · Salida directa a la pantalla principal de iDrive

- La pulsación corta de la casita cambiaba vistas internas. La pulsación larga pedía el último contexto de iDrive, que podía ser cualquier pantalla.
- La casita solicita el Home nativo de Hmi8 con `hmictl open 20000 4`. Cede el mando de inmediato y espera la transición sin restaurar el contexto anterior de Android Auto. [Referencia de destino](https://github.com/IterioDev/car-apps/blob/ffc5569c7306a6e218fe1eedf6ae58d9bdc5bdd6/tools/iteriodev-screencast/menu.js#L28)
- Las regresiones de emulador cubren el toque desde el mapa, Android Auto, Ajustes y Datos, los gestos cancelados, la confirmación tardía y el error de Hmi8. `node --test --test-timeout=30000 --test-force-exit --test-concurrency=2 emulator/split/*.test.js` pasó 928 casos y omitió 3 de Linux. Pasaron 72 casos dirigidos con el perfil alto y la comprobación de sintaxis en Node 8.16.2. Queda comprobar el mapa de inicio en el i4.

## 2026-12-12 · Escala vertical del toque y captura del mando de Android Auto

- El usuario confirma la barra izquierda y un desfase hacia arriba que aumenta al bajar. El perfil 1.0.10 anunciaba hasta 712 filas y la ruta táctil las comprimía en las 584 del canal MAIN. Se conservan las anchuras de 1340 y 1312 y se negocian 584 filas desde el origen 248. El motor mantiene el búfer a tamaño del panel y el toque recorre el intervalo vertical completo.
- En la lectura del i4 con el mapa visible, el detector estaba en estado de mapa, el filtro Hmi8 cargado y el permiso de visibilidad de AA vigente. Los sockets de datos tenían un cliente, pero el del mando solo estaba a la escucha y faltaba el permiso FrontCCU. El OAP activa el mando al confirmar la visibilidad y el arranque del entorno, liberándolo al ocultar. La prueba reproduce un arranque con recursos RHMI bloqueados.
- Se comprobó el giro en las tarjetas seguido de un toque en AA y la cesión únicamente al detectar listas. Queda la comprobación en el i4 tras instalar el puente 1.0.11.

## 2026-12-12 · Área panorámica para la barra de Android Auto

- El usuario confirma que Android Auto vuelve a llenar el panel con 0.2.94, pero la barra aparece abajo. Antes se observó a la izquierda usando el puente 1.0.8. La consulta por Tailscale, tras confirmar la nueva huella SSH, verificó el motor 0.2.94 y el puente 1.0.9 cargado.
- El puente 1.0.10 recupera los recortes de 1340 × 660 y 1312 × 712. El motor conserva el búfer 1038 × 464 o 1038 × 516 y traduce el toque al recorte confirmado. El puente 1.0.9 sigue admitido mientras iDrive no haya cargado el nuevo formato.
- Se comprobaron los márgenes de los dos modos, la negociación del puente, el traspaso al decodificador y el encuadre con el toque. Queda confirmar la posición de la barra con el teléfono después de cargar 1.0.10.

## 2026-12-12 · El renderizador de iDrive volvía a encajar Android Auto

- El i4 seguía mostrando bandas y los toques cerca de la barra de aplicaciones quedaban desplazados. Una consulta autorizada de solo lectura por Tailscale verificó motor 0.2.93 activo, puente 1.0.8 cargado y búfer de 984 × 534 en el perfil alto. Solo se recuperaron dimensiones y estadísticas de bordes del vídeo.
- El renderizador conserva la proporción del búfer al componer la operación VIDEO. Ajustar solo el rectángulo lógico dejaba la imagen centrada con bandas del 8,4 % en total y el mapeo táctil usaba el ancho completo. La corrección usa la salida de FFmpeg a 1038 × 464 o 1038 × 516 con el recorte original. La vista y el toque encajan según el búfer presentado.
- Las pruebas reproducen el encaje del renderizador, comprueban el tamaño del búfer y cotejan los toques de borde, centro y arrastre. Queda validar la instalación y las pulsaciones con el teléfono conectado al i4.

## 2026-12-12 · Bandas laterales de Android Auto con un puente anterior

- La foto del i4 muestra bandas de aproximadamente el 9 % del ancho entre las dos. En el emulador, el puente 1.0.8 en un panel de 1038 × 464 o 1038 × 516 reproduce bandas del 9,2 % y 8,4 % en total. El perfil 1.0.9 ocupa ambas áreas con escala uniforme. La foto no identifica el puente que estaba cargado.
- El cliente marca los perfiles anteriores confirmados y el dibujo amplía el ancho cuando las bandas laterales ocupan como máximo un 10 % del panel. Conserva todo el fotograma y calcula el toque desde el mismo rectángulo.
- Se reprodujeron las bandas en las pruebas antes del cambio. Las comprobaciones posteriores cubren los perfiles 1.0.2 a 1.0.8, las esquinas, el centro, el arrastre y la coherencia del dato entre procesos. Queda repetir la prueba con un teléfono en el i4.

## 2026-12-12 · Distribución de Tiempo y Radio y continuidad de medios

- El icono principal pasa de 128 a 104 píxeles y la temperatura de 52 a 64. Se compactan los textos y la separación de precipitación y viento. Se ajusta la posición vertical de la fila de previsión al espacio entre la cabecera y las horas solares, con el rótulo y su flecha a la misma altura.
- Se revisaron las capturas del emulador a 1960 × 520 y 1960 × 572 con datos largos. La prueba del carrusel comprueba la posición del rótulo durante la transición y el regreso a las horas. La temperatura y el bloque de precipitación y viento se centran en vertical respecto al icono y sus lecturas inferiores.
- Radio dibuja el logo a 176 píxeles y la lista centrada entre filtros y Volver. La vista y el toque usan las mismas coordenadas, incluidas las listas de un solo resultado. Se retiran el contador y el texto «Emisoras >». El toque sobre el nombre de la emisora y la pulsación corta del mando abren la lista.
- Se reprodujo el corte de Radio al entrar en la lista TDT. La selección de la tarjeta se usaba como fuente del mezclador y al salir de TDT se cerraba el reproductor. La sesión cambia la fuente al pedir reproducción y mantiene el directo de TDT fuera de su tarjeta mientras la capa sigue confirmada. La prueba recorre Radio, Noticias y TDT, verifica la vuelta al mismo vídeo y el relevo al reanudar Radio. Se comprobó la carga en Node 8.16.2. Queda pendiente la comprobación en el i4.

## 2026-12-12 · Tres columnas en la cabecera de Tiempo

- El icono de 160 píxeles ocupaba demasiado espacio en el resumen actual. Pasa a 128 píxeles lógicos. La temperatura aumenta de 46 a 52 píxeles y los datos de precipitación y viento bajan y se dibujan en una columna a la derecha. Los iconos de previsión pasan de 76 a 68 píxeles con textos más pequeños. El bloque de previsión queda centrado entre las condiciones actuales y las horas solares.
- Las pruebas dirigidas de Tiempo y DriveHub pasaron 49 casos. Se comprobó la carga en Node 8.16.2. Las capturas a 1960 × 520 y 1960 × 572 confirman que caben temperaturas negativas y valores largos de precipitación y viento. Queda pendiente verlo en el i4.

## 2026-12-12 · Espacio entre las lecturas de Tiempo

- Los rótulos del tiempo actual llegaban al inicio de la previsión en el perfil normal. Se reservan tres franjas para las lecturas actuales, la previsión y las horas solares. La temperatura, lluvia y viento se agrupan a la derecha y la sensación y las máximas y mínimas quedan debajo del icono principal.
- El icono actual conserva 160 píxeles lógicos y los de la previsión pasan de 60 a 76. Se retiran los separadores entre columnas. El dibujo y el toque comparten los nuevos límites de la previsión deslizable.
- Se revisaron las capturas a 1960 × 520 y 1960 × 572, con temperaturas negativas, viento de tres cifras, municipio largo y datos antiguos. Las pruebas dirigidas de Tiempo y DriveHub pasaron 49 casos. Los módulos cargaron en Node 8.16.2. Queda la comprobación en el i4.

## 2026-12-12 · Radio y ajuste final de Tiempo

- Radio retira la fila inferior de reproducción. Emisoras y el corazón quedan arriba. El logo baja 36 píxeles y el vúmetro decorativo baja 42. Aumenta la tipografía del reproductor y de la lista. El toque del logo y el mando siguen controlando la reproducción.
- Se añadió una comprobación de la alineación de la sensación térmica y las máximas y mínimas con el centro del icono de Tiempo. La prueba comprueba también el hueco vertical y que el valor del viento se vea completo.
- El comprobador visual de Radio compara la zona izquierda en todas las filas de la pantalla. Antes comparaba también parte del carrusel cuando llegaba a la altura de la barra inferior del mapa. Pasaron 26 pruebas dirigidas y se revisaron las capturas en ambos tamaños de pantalla. Queda la comprobación en el i4.

## 2026-12-12 · Recientes del mapa y cabecera de Tiempo

- Los destinos bajo el buscador del mapa principal pierden el recuadro y el relieve individual. Conservan el icono, el texto, la distancia y el área táctil. El foco usa el punto de los controles planos.
- En Tiempo, el icono actual pasa de 87 a 160 píxeles lógicos. La sensación, la máxima y la mínima se centran debajo. La temperatura se desplaza a la derecha y se dibuja a 46 píxeles. Crecen las lecturas de precipitación y viento. El texto se ajusta al ancho disponible para conservar las unidades y la dirección.
- Capturas revisadas a 1960 × 520 y 1960 × 572. El deslizamiento de la previsión se comprobó con `node tools/Previsualizar-Tiempo.js`. La suite del emulador dio 919 aprobadas y 3 omitidas para Linux. Los módulos cargaron en Node 8.16.2. Queda la comprobación en el i4.

## 2026-12-11 · Avisos de radar solo en el mapa BMW

- El detector y su gong se suspenden al cambiar a Android Auto. La proyección conserva todo su rectángulo y el mezclador descarta el PCM de radar pendiente. Al volver al mapa BMW, el detector espera muestras nuevas de GPS antes de confirmar otro aviso.
- `node --test --test-timeout=30000 --test-force-exit --test-concurrency=2 emulator/split/*.test.js` completó 919 pruebas y omitió las tres que requieren la salida de audio Linux empaquetada. El encuadre y el toque se comprobaron también en el perfil alto. Se comprobó la carga de la sesión con Node 8.16.2. Pendiente probar el cambio en el i4.

## 2026-12-11 · Encuadre y toque de Android Auto con la barra inferior

- Al quedar la barra debajo del mapa, el panel pasó de 1038 × 512 y 1038 × 564 a 1038 × 464 y 1038 × 516. El formato anterior dejaba unos 96 y 87 píxeles lógicos sin imagen, respectivamente. El mapeo táctil reutilizaba el origen vertical del fotograma codificado y podía desplazar o descartar toques cerca del borde superior.
- El puente 1.0.9 negocia el tamaño del panel en ambos perfiles. El cliente conserva el recorte correspondiente si Store ha instalado el puente y sigue cargada una versión anterior. Los toques del contenido negociado se traducen desde la imagen visible al relay MAIN. Pendiente cotejar teclado, bordes y arrastres con el teléfono real. [Geometría de Android Auto](ANDROID-AUTO-MGU21.md#panel-izquierdo-con-barra-inferior).
- Compilación con Zig 0.14.1 para Linux x86-64 y GLIBC 2.17, con avisos como errores. El modelo nativo pasó 421 comprobaciones. Se verificaron la carga en Node 8.16.2, las esquinas y el centro de ambos perfiles y el contrato de empaquetado Store.

## 2026-12-11 · Ficha de lugares con el diseño de Carlinkit

- Se cotejó la ficha con el layout y las capturas de BMWLauncher para
  Carlinkit. La cabecera fija muestra el nombre y la valoración. La foto
  panorámica y las acciones preceden al contacto, al horario, a la carga y
  al resto de secciones en un cuerpo desplazable.
- El mapa, los resultados y el itinerario comparten el dibujo. El toque y
  el mando desplazan el cuerpo y el cierre queda separado del control HV.
  La galería carga las miniaturas al entrar en la vista y libera los
  recursos al cambiar de ficha. El botón Web lleva a la dirección del
  establecimiento dentro de la propia ficha.
- En el emulador MGU se comprobaron Casa Carmela y Tesla Supercharger
  Aldaia con el umbral de más de 100 kW. Se verificaron la carga de las
  fotos, el desplazamiento y la lectura de la potencia de 250 kW desde OSM.

## 2026-12-11 · Fichas de puntos de interés y filtro por potencia

- La ficha conserva los datos y la navegación BMW y muestra los datos
  externos obtenidos al seleccionar el POI. La búsqueda de cargadores agrupa
  los candidatos y aplica un umbral estricto con potencia por conector en OSM.
  Una estación sin potencia confirmada queda fuera del filtro.
- Prueba de red con Node 8.16.2 y las coordenadas BMW. Casa Carmela y Hotel
  Las Arenas devolvieron teléfono, dirección, tres fotos y tres reseñas cada
  uno. Casa Carmela devolvió siete días de horarios. Se verificó una imagen
  JPEG de cada ficha. El nodo OSM de Tesla Supercharger Aldaia confirmó
  250 kW CCS y horario 24/7, sin tarifa publicada ni plazas libres en directo.
  [Nodo OSM](https://www.openstreetmap.org/node/12426316169)
- Las regresiones del emulador cubren coincidencias ambiguas, conservación
  de contactos BMW y de disponibilidad real, resultados tardíos y filtrado
  de la lista y sus marcadores. La suite del emulador completó 918 pruebas,
  con 3 omitidas y 0 fallos. Las comprobaciones específicas de POI pasaron
  también tras verificar el respeto a los contactos BMW en atributos de texto.
  Falta validar la salida mediante uplink y la interacción en la MGU física.
  [Contrato y fuentes](NAVEGACION-MGU21.md#información-externa-en-fichas-y-filtro-de-carga)

## 2026-12-11 · Cambio de fuente entre radio y TDT

- Con paquetes pendientes de radio y la TDT todavía cargando, el mezclador elegía radio por la disponibilidad de sus muestras. Una regresión con PCM de ambas fuentes reprodujo el cruce al seleccionar la TDT.
- La selección del carrusel determina la entrada de medios del mezclador. Descarta los paquetes de la fuente saliente aunque siga conectada y vacía el PCM ya enviado si solo contiene medios. Si ya hay un aviso en salida, deja acabar su búfer. La prueba cubre ambos sentidos y la cola IPC conserva el descarte cuando se cambia de tarjeta y se vuelve antes de transmitir la política.
- Pasaron 21 pruebas en Linux con el auxiliar ALSA empaquetado. Node 8.16.2 cargó los cinco módulos del Motor modificados. [Ejecución de Linux](https://github.com/javimagro/carlauncher/actions/runs/48822338366)
- En Windows pasaron 882 pruebas en serie, se omitieron tres reservadas a Linux y el arranque agotó su límite interno de 5 s. La comprobación de carga del Motor admite ahora 15 s para el subproceso y sigue verificando que se alcance la importación del renderer.

## 2026-12-11 · Verificación conjunta de audio

- En la revisión `5a2e31e`, las 20 pruebas de Linux pasaron con el mezclador, FFmpeg y el auxiliar ALSA empaquetados. Incluyen llamadas, voz de navegación BMW y Android Auto, radar aplazado, recuperación del mezclador y control del micrófono. [Ejecución de Linux](https://github.com/javimagro/carlauncher/actions/runs/48817668169)
- En Windows, `node --test --test-timeout=30000 --test-concurrency=1 emulator/split/*.test.js` dio 881 aprobadas, tres omitidas y un fallo por el límite interno de cinco segundos del subproceso que carga el Motor antes de conectarse al renderer. La repetición de ese caso con un margen de 25 segundos pasó y midió 2,9 segundos de carga de módulos y 4,7 segundos para el subproceso en esa pasada.
- Se cotejaron los paquetes OAP y Motor 0.2.85 con los ficheros de la revisión. Node 8.16.2 cargó los módulos de audio y comprobó el código enlazado con donante sintético. Las pruebas por altavoces y con el micrófono del i4 siguen pendientes. [Escenarios y criterios](AUDIO-MGU21.md#comprobar-y-revertir)

## 2026-12-11 · Audio al perder la capa del renderer

- El micrófono podía abrir la conexión durante el inicio de la capa, antes de confirmar que estaba visible. Al recibir `CLOSED`, el temporizador dejaba de dibujar mientras se consultaba el contexto y el audio podía seguir habilitado hasta 850 ms.
- La pérdida de confirmación silencia el mezclador y cierra la captura en el propio evento. La voz solo se habilita con la capa confirmada y requiere otra pulsación cuando vuelve. La espera del contexto sigue disponible para recobrar la superficie.
- Los ensayos recorren el botón real del micrófono, la confirmación del renderer, una llamada sin superposición, la atenuación por voz nativa, `CLOSED` y la vuelta a la capa. Queda verificar la transición con el renderer y el audio del i4.

## 2026-12-11 · Aplazamiento del radar hasta la salida ALSA

- La prueba integrada emite estados de voz BMW y Android Auto por el observador, usa un tramo y un radar sintéticos y comprueba la salida con el WAV incluido, FFmpeg y el auxiliar ALSA empaquetados.
- Con la locución BMW activa, el detector entrega el estado del aviso visual sin abrir la salida. Al terminar la locución, el radar que sigue delante entrega PCM. Si se pasa el radar antes de que termine la voz de Android Auto, no se envía el aviso atrasado.
- Pasaron las comprobaciones dirigidas de audio y radar en Windows y el [ensayo de Linux](https://github.com/javimagro/carlauncher/actions/runs/48814982488). Queda verificar la relación entre las señales de locución y el sonido por los altavoces del i4.

## 2026-12-11 · Interrupciones breves con IPC ocupado

- Una orden breve de llamada o navegación podía desaparecer si el IPC seguía enviando el estado anterior y se recuperaba la prioridad normal antes de terminar el envío. El mezclador tampoco cancelaba un aviso ya abierto hasta recibir más datos o una solicitud de vaciado.
- Con un solo envío en curso, el servicio conserva las restricciones pendientes y el estado más reciente. El mezclador aplica primero las restricciones para cortar los búferes y cerrar los avisos o respuestas interrumpidos.
- Los ensayos retienen la confirmación de IPC mientras el estado vuelve a la normalidad y comprueban que se conserva el corte. También se comprueba que la llamada cierra el socket de un radar activo aunque todavía no haya solicitado vaciado.

## 2026-12-11 · Reemplazo del proceso mezclador

- El servicio iniciaba el mezclador una sola vez. Si terminaba, Radio cerraba su salida y permanecería sin audio aunque reapareciera el socket. La regresión reproduce la desconexión terminal después de simular un nuevo servidor.
- El servicio repone el proceso con reintentos acotados, retira primero el socket anterior y vuelve a aplicar la política actual. Las conexiones de Radio y TDT reintentan el transporte y descartan las muestras recibidas durante la espera. Los avisos y la voz del asistente interrumpidos no se reproducen de nuevo desde el punto de corte.
- En Linux se termina el proceso del mezclador con una llamada ya activa. El sustituto mantiene el silencio hasta el fin de la llamada, recupera el directo con muestras nuevas y retira su socket al cerrar el servicio. Node 8.16.2 y Node moderno pueden emitir `exit` sin `close` tras desconectar IPC con las demás salidas ignoradas. El servicio espera `exit` para confirmar la retirada. [Ejecución en Linux](https://github.com/javimagro/carlauncher/actions/runs/48812800242).

## 2026-12-11 · Recuperación de la salida PCM de Radio y TDT

- Al atascarse el auxiliar PCM con código 8, el mezclador cerraba la conexión de Radio y TDT. Se reprodujo el cierre con un fallo simulado y muestras identificables enviadas durante la espera.
- Los fallos recuperables de escritura o del proceso de salida conservan los productores y reutilizan los reintentos de foco. El mezclador descarta muestras antiguas y retira avisos y respuestas de voz interrumpidos. La nueva salida vuelve a pedir foco cuando la política lo permite.
- Las pruebas comprueban que Radio conserva la conexión, que el audio enviado durante la espera se descarta y que TDT vuelve a escribir PCM tras terminar el auxiliar ALSA de prueba. Queda verificar la recuperación audible en SmartX.

## 2026-12-11 · Retirada confirmada de la prueba de audio BMW

- Al salir de «Prueba BMW · 30 s», la tarjeta dejaba de considerarla activa al cursar el cierre. La salida común podía reanudarse mientras BMW todavía tenía conectada la ruta de prueba.
- El OAP confirma que ha desaparecido su conexión antes de liberar la exclusividad. Si el puente se pierde o la confirmación falla, solo una observación posterior permite liberar la ruta. El asistente espera antes de abrir el micrófono o enviar texto. Se cancela esa espera al ocultar, interrumpir o cambiar de sesión.
- La regresión retrasa la retirada de la ruta después de aceptar la orden. Comprueba que se mantiene la exclusividad, que se descartan confirmaciones de otro trabajo y que el asistente no abre el micrófono durante la retirada. Queda validar la retirada real en iDrive.

## 2026-12-11 · Vaciado de la salida al interrumpir voz y avisos

- La cola del mezclador se vaciaba al cambiar la prioridad, pero quedaba PCM de la respuesta en el auxiliar ALSA. La regresión reproduce que el auxiliar sigue abierto cuando empieza una locución mientras suena el asistente.
- El mezclador descarta esa salida al iniciar la locución y al cerrar el productor del aviso o de la respuesta interrumpida. Espera al cierre del dispositivo antes de seguir y mantiene el foco de medios para continuar con TV y Radio al nivel de la política vigente.
- La prueba retarda el cierre del dispositivo simulado y mide las muestras. Comprueba que ninguna apertura se adelanta al cierre, que la TV continúa atenuada al 25 % durante la locución y que el foco se adquiere una sola vez. Pendiente comprobar la transición audible y la latencia en SmartX del i4.

## 2026-12-11 · Conversación continua del asistente

- El capturador cortaba a los 30 segundos y se cerraba durante cada respuesta. El WebSocket y el micrófono ahora permanecen abiertos al hablar o escuchar la respuesta. El detector de voz del proveedor separa los turnos. Diez segundos de silencio en escucha cierran la sesión hasta la próxima pulsación.
- Si el usuario empieza a hablar durante una respuesta, el auxiliar vacía el PCM y conserva el micrófono. Se invalidan las acciones pendientes del turno interrumpido. Con OpenAI Realtime se trunca la parte pendiente en el historial usando el PCM entregado a la salida como estimación de reproducción.
- Se comprobaron 36 segundos de voz simulada, el cierre a los diez segundos, la reactivación por pulsación y los mensajes WebSocket de ambos proveedores con servidores locales. Queda validar el micrófono, la cancelación de eco y la interrupción audible en el i4.

## 2026-12-11 · Confirmación y recuperación del gong de radar

- El detector daba por reproducido el aviso cuando pidió abrir el reproductor. Una pérdida de foco con el radar como única fuente también podía dejar posteriores avisos en silencio hasta otro cambio del sistema.
- El gong confirma el vaciado del mezclador. Si la salida falla, el detector permite un reintento acotado mientras el radar sigue delante. El mezclador puede volver a solicitar el foco en el siguiente aviso. El registro acota los mensajes de fallo de foco y del dispositivo.

- El FFmpeg distribuido habilitaba PCM como formato de salida, pero carecía del lector de PCM crudo de 16 bits que usan el radar y la voz del asistente. Se recompiló el binario completo con ese lector y se mantuvo el de Ogg de la radio IP. El mezclador confirma el último bloque solo tras vaciar los datos y mantener abierta la salida. Un cierre sin confirmación se trata como fallo.
- La [compilación Linux](https://github.com/javimagro/carlauncher/actions/runs/48799829045) convirtió el WAV real del radar mediante FFmpeg y escribió PCM no nulo en un dispositivo ALSA de prueba tras recuperar el foco. También pasaron los escenarios de TDT, radio Ogg y composición de Android Auto. Node 8.16.2 reprodujo y confirmó el gong con un dispositivo simulado.
- Queda pendiente comprobar el gong por los altavoces del i4 y su prioridad frente a llamada, navegación, radio, TDT y asistente.

## 2026-12-11 · Volumen, casita y controles de navegación

- Radio IP, TDT, radar y asistente ganan un 30 % de amplitud en el mezclador, con compresión de los picos. Las voces originales de navegación dependen de su volumen propio en iDrive.
- La casita desde Android Auto, Herramientas o un subpanel de navegación vuelve al mapa con las tarjetas y guarda esa vista. En el mapa principal conserva la salida a iDrive al mantener pulsado 650 ms. El icono de voz cambia al tocarlo antes de cursar la orden. Recupera el estado confirmado si falla el envío o BMW la rechaza.
- El radio de los accesos redondos baja 1,5 px y la escala de los glifos pasa de 0,84 a 0,79. Favoritos y Recientes usan pestañas y filas de destino. El editor de la clave conserva el enmascarado y reutiliza el teclado inferior de búsqueda. El proveedor activo se distingue en dos pestañas vinculadas a la configuración de OpenAI o Gemini.
- La potencia de carga seleccionada lleva un contorno propio. Se retira el mensaje fijo del editor de clave y se conservan los errores de validación.
- Gemini cambia a `gemini-4-live` siguiendo la migración oficial. Se mantiene la configuración guardada y el modo de conversación predeterminado, con pruebas simuladas de texto, voz y herramientas. [Modelo y migración](https://aistudio.google.com/docs/models/gemini-4-live#migrating)
- Verificación final del commit `1817932`. Pasaron 868 pruebas con `node --test --test-timeout=30000 --test-concurrency=1 emulator/split/*.test.js`. La prueba reservada para Linux pasó con el auxiliar ALSA empaquetado. Se revisaron capturas diurnas y nocturnas a 1960 × 520 y 1960 × 572, la carga de los módulos en Node 8.16.2 y el paquete del Motor. Pendientes la prueba por altavoces del i4 y el acceso de la clave real de Gemini. [Prueba ALSA](https://github.com/javimagro/carlauncher/actions/runs/48796523518)

## 2026-12-11 · Coordinación de audio de BMWLauncher

- Radio IP, TDT, radar y asistente abrían salidas de medios independientes. El radar quedaba en silencio durante la TV para evitar la competencia por el foco. La política central distingue llamada, ruta de voz nativa, turno del asistente y radar vigente. Los cuatro productores usan un mezclador con una salida PCM y foco multimedia propios.
- La llamada silencia y limpia el PCM. Navegación y radar reducen los medios al 25 %. El radar que espera a una locución caduca tras doce segundos o al pasar el punto. El asistente toma prioridad sobre los medios y cede el micrófono ante una llamada o locución. TDT conserva vídeo y usa informes reales del dispositivo cuando se pueden asociar a su PCM.
- Se cotejaron los contratos de lectura de ConnectivityAggregator y CommandControl en el catálogo 036.010.004. En Node 8.16.2, FFmpeg mezcló una muestra MP3 y el WAV de radar en una única salida de prueba, comprobó silencio de llamada y reanudó el PCM. El receptor recibió 103.680 bytes. El OAP enlazó 22 módulos con un donante sintético y el paquete del Motor contiene los cinco módulos del mezclador.
- Pasaron 861 pruebas con `node --test --test-concurrency=1 emulator/split/*.test.js`. Queda cotejar las transiciones con llamadas e instrucciones audibles y comprobar el retorno de volumen y la sincronía de TDT en el i4. [Política, fuentes y reversión](AUDIO-MGU21.md)
- Una respuesta escrita con voz mantiene el silencio de los medios hasta el drenaje, también después del fin de turno del proveedor. Al entrar en el asistente se retira la salida anterior para descartar el PCM de medios pendiente. Pasaron 862 pruebas en Windows y se reservó la prueba ALSA para Linux. En Linux se capturaron muestras PCM escritas por el auxiliar empaquetado y se verificó que la escritura se detiene durante una llamada. [Ejecución en Linux](https://github.com/javimagro/carlauncher/actions/runs/48787032065)
- Al retirar iDrive el foco de medios sin otro cambio de política, el mezclador se quedaba en silencio aunque el decodificador siguiera activo. La regresión reproduce la falta de una segunda adquisición. Las pérdidas recuperables permiten hasta tres reintentos, descartan el PCM recibido en la espera y conservan la conexión con el productor. El modo de llamada y la locución siguen impidiendo adquirir la salida.
- Android Auto conservaba el cartel y silenciaba el radar durante toda la proyección. SmartX de 036.010.004 identifica `AndroidAutoGuidance` y `AndroidAutoVoice` como fuentes distintas de `AndroidAutoMedia`. El observador resuelve las fuentes anunciadas y publica su actividad. Los dos modos de navegación prueban el aviso diferido y su cancelación al pasar el radar. Queda comprobar en el i4 la relación entre el estado de esas conexiones y la voz audible.
- El gong sale con foco temporal de medios al PCM `plug:smartx:MediaSink_AudioOut_Front_CF_48_COMBINED_STEREO_MULTICHANNEL`. En Windows la suite dio 862 pruebas correctas, tres fallos y una prueba reservada para Linux. El guardado de vista, el cierre del decodificador y el arranque desde el manifiesto pasaron al repetirlos por separado. También pasó el arranque hasta el renderer con el paquete final. [Prueba del mezclador en Linux](https://github.com/javimagro/carlauncher/actions/runs/48789394699)

## Mapa principal · mallas compartidas tras un giro

- Al llegar una selección nueva, el mapa redecodificaba todos sus paquetes de edificios. Los paquetes idénticos a los de la última selección válida conservan ahora su malla preparada. Los paquetes reutilizados cuentan para los mismos límites de vértices y caras.
- Si dos respuestas traen la misma secuencia de mallas y la cámara sigue quieta, se conserva también la grabación. Una respuesta malformada mantiene la selección válida. La comparación con el lector BMW real en València reprodujo las mismas órdenes en los dos temas y modos. [Replays y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-mallas-al-renovar-la-vista).
- Pasaron las 56 pruebas de `emulator/split/navigation-bmw-map.test.js` y `emulator/split/navigation-nds-mesh.test.js`. Los módulos de lectura y dibujo pasaron sintaxis y carga con Node 8.16.2.

## Mapa principal · transición de edificios con altura BMW

- En València, al pasar de zoom 16,2 a 16,25 aparecían de golpe 2.177 caras opacas en perspectiva y 382 en planta. Las plantas BMD del terreno ya tenían un fundido. Las mallas con altura usan ahora la misma franja de zoom y su primera carga entra en 240 ms.
- Las mallas se mantienen disponibles al oscilar cerca del umbral. Con la cámara quieta solo cambia la palabra de opacidad de los modelos en el fotograma preparado. La carretera, el resto del mapa y sus controles recuperan el valor normal de opacidad. [Comparación con mallas BMW](MAP_RENDERING_QUALITY_TRACKER.md#transición-de-los-edificios-con-altura).
- Sintaxis y carga comprobadas con Node 8.16.2. La suite del simulador dio 910/913. Agotaron su espera la prueba de sesión en el perfil alto y dos de logotipos de radio. Las tres reprodujeron el mismo fallo al repetirlas con los módulos de `9b0b9bd` cargados en su lugar. La regresión del fundido pasó en la suite y en la repetición aislada.

## Mapa principal · nombres de polígonos y parques empresariales

- Los nombres industriales del catálogo BMW entran a escala de barrio cuando su anclaje cae sobre una superficie industrial/comercial BMW. Se mantiene la posición original y se cede espacio a la ruta y los controles. Un parque empresarial sin la malla correspondiente no cuenta como jardín.
- Cabezo Beaza, Son Oms y Marratxí se dibujaron en los 151 fotogramas de cada replay con cartografía real. Se mantuvo la búsqueda de posición fuera del dibujo por fotograma. [Resultados y coste del etiquetado](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-polígonos-y-parques-empresariales).
- Pasaron 913 pruebas con `node --test --test-concurrency=1 --test-timeout=30000 --test-force-exit emulator/split/*.test.js`. Los módulos de estilos y superficies pasaron sintaxis y carga con Node 8.16.2. Queda medir el coste en el i4.

## Mapa principal · recorte del terreno en perspectiva

- Cuando un vértice cruzaba el plano cercano de la cámara, la malla se volvía a proyectar entera y todos sus triángulos pasaban por el recortador. El mapa reutiliza la proyección anterior al cruce y recorta los triángulos que atraviesan el plano. Los triángulos visibles conservan su orden.
- En 3.100 comparaciones con cartografía BMW y Node 8.16.2, las órdenes de terreno coincidieron palabra a palabra. Una repetición de València 3D registró 2.855 → 901 llamadas al recortador. Los p95 completos variaron entre mediciones. [Mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#el-recorte-del-terreno-en-perspectiva).
- Pasaron 912 pruebas en el PC y la comprobación de sintaxis y carga con Node 8.16.2. Queda medir el coste y la presentación en la MGU.

## Mapa principal · museos y salas de exposiciones de BMW

- La categoría 21010 del miembro NDS incluye museos y salas de exposiciones que quedaban fuera de la lectura. Tiene un cupo propio de doce puntos por tesela y conserva los nombres y coordenadas BMW. Se presenta con el icono y el filtro de museos de «Cultura y turismo».
- En cinco teselas de València, Alicante, Murcia y Palma aparecieron 25 registros de esta categoría, ocho con identificadores que la lectura anterior omitía. Los 595 registros anteriores conservaron sus bytes y orden. [Datos, comprobaciones y capturas](MAP_RENDERING_QUALITY_TRACKER.md#museos-y-salas-de-exposiciones).
- Pasaron 912 pruebas en el PC con `node --test --test-concurrency=1 --test-timeout=30000 --test-force-exit emulator/split/*.test.js`. Los módulos de puntos cargaron con Node 8.16.2. El binario x86-64 pasó la comprobación de las cinco teselas en Linux bajo QEMU. Queda la validación en el i4.

## Mapa principal · nombres de embalses y sierras

- Los rótulos locales «embassament», «pantà» y «s’Albufera» se asocian a una superficie de agua BMW si esta contiene el punto del nombre. «Sierra» y «Serra» se asocian a áreas protegidas cuando la malla lo confirma. Los nombres de poblaciones conservan su categoría.
- Un embalse estrecho puede mostrar su nombre oficial sobre el punto BMW o en su entorno inmediato si el rectángulo no cabe dentro del agua. El color identifica el agua y el rótulo cede ante la ruta y los controles. Se agrupan las variantes de nombre que comparten título, coordenadas y malla.
- El replay de día y noche muestra Sitjar, Guadalest, Maria Cristina y Sierra de Irta. Al acercarse a Maria Cristina queda un solo nombre. La cobertura de la albufera de Menorca solo se pudo cotejar directamente en el miembro BMD. [Evidencia y límites](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-embalses-y-sierras).
- Pasaron 911 pruebas con `node --test --test-concurrency=1 --test-timeout=30000 --test-force-exit emulator/split/*.test.js`. Los módulos de rótulos cargaron con Node 8.16.2. Queda comprobar la presentación en la MGU.

## Mapa principal · aviso de tráfico anclado al ETA

- Con la barra bajo el mapa, la regla que esquivaba el radar podía llevar el aviso de tráfico junto al coche. La burbuja mide 158 × 81 px y se solapa con la esquina superior derecha del ETA. Su posición depende del panel de llegada. El mapa reserva también el espacio de la sombra al distribuir rótulos, iconos y toque.
- En las capturas del simulador, el radar conserva su posición y quedan visibles la duración, la hora y la batería. La prueba registra la posición del aviso con y sin radar y comprueba su espacio en los dos perfiles y con retrasos de 7 min y 2 h y 15 min. Los tres módulos modificados cargan con Node 8.16.2. Queda la revisión en el i4.

## Mapa principal · ancho de la ruta en el borde del panel

- Al mover o girar el mapa, el trazo de la ruta se descartaba cuando su eje salía del panel. El descarte conserva el margen del contorno y el Renderer recorta los píxeles al panel. La espera de mapa sigue usando la presencia del eje dentro de la vista. [Regresión y reproducción](MAP_RENDERING_QUALITY_TRACKER.md#el-trazo-de-la-ruta-en-el-borde-del-mapa).

## Mapa principal · pasos elevados al cambiar la escala y el rumbo

- Los pasos elevados confirmados por BMW conservan el orden cuando las vías aún tienen contornos visibles por debajo de zoom 15,5. El cruce usa el mismo recorte de perspectiva que las vías, por lo que su dibujo sigue siendo válido con un extremo fuera del plano visible.
- En el replay con cartografía BMW el cambio quedó junto a los cruces en nueve ventanas a zoom 15,35. Las 30 comparaciones cercanas de día y noche conservaron las mismas órdenes. [Evidencia y capturas](MAP_RENDERING_QUALITY_TRACKER.md#el-orden-de-los-pasos-elevados-al-alejar-y-girar).

## Mapa principal · transición de los puntos de interés con el zoom

- Los iconos de fondo y sus rótulos aparecen progresivamente antes de alcanzar su escala habitual. Los puntos secundarios conservan la reducción de detalle en marcha. El mapa anticipa la lectura NDS y mantiene los resultados BMW ya recibidos durante la salida del intervalo.
- Una ficha genérica de BMW conserva el icono y la escala de su punto equivalente en NDS. Los marcadores casi transparentes ceden el toque al mapa. [Reproducción y comprobaciones](MAP_RENDERING_QUALITY_TRACKER.md#transición-de-los-iconos-al-cambiar-de-escala).

## Mapa principal · espacio de los avisos y selección de puntos

- Los rótulos tenían en cuenta el radar y la retención, pero se seguían colocando iconos con toque activo debajo de esos avisos. El mapa comparte ahora los límites de los avisos, sus sombras y los controles entre rótulos, iconos y toque.
- Al integrar `main` se conservaron los filtros de puntos. Biblioteca y centro cultural tienen su propio interruptor. Una coincidencia inequívoca hereda el filtro de su categoría y una ficha distinta conserva su identidad aunque comparta coordenadas. [Regresión y capturas](MAP_RENDERING_QUALITY_TRACKER.md#espacio-de-los-avisos-sobre-el-mapa).

## Mapa principal · ficha BMW y continuidad del icono

- La respuesta de puntos próximos de BMW podía sustituir un punto NDS por un icono genérico, desplazarlo o suprimir un lugar distinto por cercanía. Solo se combinan coincidencias únicas de nombre, tipo y posición. El punto conserva su dibujo y abre la ficha BMW si dispone de ella.
- La pulsación sigue siendo válida si la ficha se resuelve antes de levantar el dedo. [Capturas, medidas y límites](MAP_RENDERING_QUALITY_TRACKER.md#el-icono-local-cuando-llega-la-ficha-bmw).

## Mapa principal · continuidad de puntos de interés

- La caché actualiza la antigüedad de las teselas usadas para que la entrada de vecinas no expulse una tesela incluida en la petición.
- El lector distingue una consulta fallida de una tesela vacía. La vista conserva los puntos de las teselas pendientes del mismo producto y los vuelve a pedir a los cinco segundos.
- En la repetición con cartografía BMW de Ondara, el cargador y dos puntos culturales quedaron visibles durante un fallo inyectado. [Prueba y capturas](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-de-puntos-de-interés-con-una-lectura-incompleta).

## Mapa principal · bibliotecas y centros culturales

- Se incorporaron los puntos BMW 15060 y 21080 con iconos y fichas distintos. Una consulta separada mantiene la densidad anterior de los servicios y deja al trabajador ordenar por distancia incluso en las teselas más densas de València.
- El icono de la biblioteca de El Verger busca un lugar junto a su punto cuando coincide con el de un cargador. Se validaron encuadres de Ondara, El Verger y Dénia, y la selección por toque.
- Queda medir el dibujo y la estabilidad en la MGU. [Cotejo y medidas](MAP_RENDERING_QUALITY_TRACKER.md#bibliotecas-y-centros-culturales).

## Continuidad de la red vial al acercar el mapa principal · rama local

- La AP-7 desaparecía al superar el umbral regional mientras el lector aún preparaba el detalle. El mapa principal conserva las vías regionales en caché hasta que la misma región puede seleccionar una red de detalle. El búfer de dibujo se actualiza al cambiar la cobertura aunque la cámara ya se haya detenido.
- La repetición con cartografía BMW de Ondara mantiene 36 trazos de autovía durante la espera y ante un error temporal. Después, el dibujo detallado coincide con 0.2.85 de día y de noche. Las regresiones cubren la sustitución por región y la selección tardía desde caché. Pasaron 882 pruebas de `emulator/split`, la comprobación de carga con Node 8.16.2 y el cotejo de las diez interfaces MGU21. Queda la comprobación en el i4. [Método y medidas](MAP_RENDERING_QUALITY_TRACKER.md#red-vial-de-la-vista-regional).
- La misma transición ocultaba ferris y cauces hasta que llegaba su propia geometría detallada. Cada clase conserva sus líneas BMW regionales por separado. La repetición usa teselas de Dénia y Ondara de día y de noche. Pasaron 77 pruebas de mapa, la carga con Node 8.16.2 y el cotejo de las diez interfaces. En la suite general pasaron 880 de 883. Dos casos de logotipos y uno de arranque del motor agotaron sus plazos en Windows y pasaron al repetir con márgenes locales ampliados, sin editar las pruebas del repositorio.
- Si falta un miembro de líneas en una ventana parcial, el mapa principal conserva el trazado regional que lo atraviesa y mantiene el detalle de las capas independientes. Los bloques de líneas ilegibles quedan pendientes de reintento. En Dénia, al reponer la tesela que faltaba, ambos dibujos detallados coinciden píxel a píxel. Pendiente presentación en la MGU.
- El ferri comparte el punteado entre piezas de la misma referencia BMW con un extremo exacto y no ambiguo. En cuatro travesías de Dénia se conservan todos los segmentos. El guion más largo pasa de 11,54 a 6 px lógicos. El ensayo local separa ese defecto de las lecturas agrupadas que agotaron su plazo.
- El mapa principal conserva las teselas completas si una lectura nativa se interrumpe a mitad de un paquete. La repetición de Dénia reintenta ocho de doce claves y conserva cuatro registros verificados. El resultado completo coincide en los dos temas.

## Barra inferior bajo el mapa · revisión local de 0.2.85

- «Mueve la barra a la derecha y ajusta el mapa del cuadro» (659b9fa) seguía definiendo la posición publicada. El cambio posterior a la izquierda estaba en la copia de diseño. Se recupera en el panel central la barra con batería, autonomía, Inicio, precalentamiento y ajustes. Las tarjetas derechas vuelven a ocupar toda su altura.
- Se recuperaron el selector con cierre circular, la espera animada al seleccionar AA sin adaptador, el fundido del aviso antes de abrir un panel y el desplazamiento de Datos del coche con letra mayor y acceso por Ajustes.
- Con la barra en el panel izquierdo, la altura útil del mapa es 468 o 520 px. El tamaño de los botones de guiado se limita al espacio disponible sobre la llegada. En la variante baja, la burbuja de retención se aparta del radar y de la flecha del coche cuando coinciden los avisos. Los rótulos usan la misma posición.
- Integración local sobre `36677e9` con los cambios recientes de Tiempo, Ajustes y brújula. Pasaron 890 pruebas con `node --test --test-concurrency=1 --test-timeout=30000 emulator/split/*.test.js`. Los diez módulos modificados cargaron con Node 8.16.2. Se revisaron las capturas a 1960 × 520 y 1960 × 572, incluido guiado con radar y retención simultáneos. Queda comprobar en el i4 el tamaño de la proyección y la disposición que negocia Android Auto.
- En la rama de mapa principal el aviso desplazado usa el mismo rectángulo para dibujo, rótulos y toque. La regresión comprueba la región oculta y su liberación al retirar el radar en ambos perfiles. Pasaron 908 de 909 pruebas en la suite integrada. El arranque del motor agotó cinco segundos en Windows y pasó en 2,98 s al repetirlo aislado.
- El servidor de simulación envía el estado de visibilidad al mostrar u ocultar la capa de BMWLauncher. Antes dibujaba la pantalla sin confirmar la capa y Ajustes ignoraba el toque. En el navegador se abrió el selector desde la barra izquierda, se seleccionó AA sin teléfono y se volvió a Datos del coche.

## Tarjeta de llegada del mapa principal

- Durante el guiado, la tarjeta ETA presenta el tiempo en verde a 31 px y las columnas Llegada, Distancia y Batería en peso normal. Conserva los 334 × 150 píxeles lógicos y las zonas táctiles de Finalizar, Añadir parada e Información. Los iconos de las tres acciones se centran entre el separador horizontal y el borde inferior. La batería usa la previsión BMW del destino y muestra un guion cuando falta ese dato.
- En la integración local, el aviso sigue superpuesto a la esquina superior derecha del ETA. El tiempo disponible respeta el margen horizontal de la sombra. Se comprobó el radar junto con la retención de día y de noche a 1960 × 520 y 1960 × 572, con datos sintéticos. Pasaron 83 pruebas de mapa, paneles y radar, y las tres comprobaciones específicas de ETA y radar a la altura ampliada.
- La regresión comprueba la hora al cruzar medianoche, el orden y la alineación de las columnas, la distancia máxima admitida (50000 km), la batería al 0 % y al 100 %, los datos ausentes y las tres acciones. El aviso de tráfico conserva su espacio.
- `node --test --test-concurrency=1 emulator/split/*.test.js`: 885 pruebas correctas. Comprobadas la sintaxis y la carga del módulo en Node 8.16.2. El empaquetador de MGU Store generó el artefacto local del motor y se cotejó el módulo empaquetado con el fichero fuente.
- `node tools/Previsualizar-Navegacion.js --eta` genera capturas en ambos temas con datos sintéticos. Se revisaron las salidas de 1960 × 520 y, con `JAVI_DRIVEHUB_TALL=1`, de 1960 × 572. Con el mismo guiado, la diferencia píxel a píxel queda dentro de la tarjeta y su sombra. Las capturas de entrega se escalaron al encuadre central de 2880 × 960. Pendiente comprobar la presentación y el toque en el i4.

## Brújula facetada del mapa principal

- La brújula de la pantalla central tiene una base circular fija de 48 píxeles lógicos y dos puntas facetadas rojo y plata, separadas por un hueco de 2 píxeles sobre 36 de punta a punta. El fondo translúcido deja ver el mapa.
- La aguja sigue el rumbo de la cámara, que ya interpola por el arco corto. El indicador anterior era solo visual. En el mapa principal, el botón reutiliza la acción de la barra para alternar rumbo 3D, rumbo 2D y norte.
- Capturas diurnas y nocturnas con vías de prueba del emulador a 1960 × 520 y 1960 × 572. El toque y el giro de la cámara se verifican en el emulador. Queda por probar el aspecto y el toque en el i4.

## Ajustes, destinos, Tiempo y brújula

- Ajustes, Asistente y Destinos guardados dibujan las opciones sobre la superficie de la tarjeta y señalan el foco con un punto. Las funciones de proveedor, clave y voz conservan sus propios controles.
- Las categorías de puntos de interés se reúnen en ocho filas. El interruptor de cada grupo aplica la misma visibilidad a todos sus tipos BMW y conserva sus marcadores individuales. Los valores antiguos distintos dentro de un grupo se muestran como estado parcial. Bibliotecas y centros culturales quedan dentro de «Cultura y turismo».
- La salida y la puesta del sol se alinean con el borde derecho de la previsión. Cada hora se centra bajo su título. Las temperaturas y la probabilidad de lluvia se sitúan siete píxeles lógicos más abajo en las previsiones de horas y días. Los avisos ajustan las líneas con un margen simétrico y centran cada una dentro del recuadro.
- La brújula de la central toma la orientación de la cámara y usa una punta roja para el norte. Las regresiones cubren los cuatro rumbos cardinales, el foco y el gesto de los grupos de POI, y la alineación de las horas y los avisos. Pendiente comprobar la lectura y el mando en el i4.

## Ajustes · espacio entre filas y filtros POI del mapa BMW

- Las filas de Ajustes tienen altura, margen vertical y foco propios. Al desplazarse con el mando, el panel mantiene visible la fila enfocada. Los interruptores responden al toque en toda la fila. El acceso a Asistente queda antes de la lista de categorías POI.
- Cada categoría de marcador reconocida por el lector BMW tiene un filtro persistente. El mapa aplica la preferencia al icono, la etiqueta y el área táctil. Los puntos de BMW que llegan sin categoría concreta quedan bajo «Otros puntos de BMW». Si un punto genérico coincide con un punto local identificado y desactivado, se ocultan ambos.
- En Ajustes, el grupo Filtros de cargadores muestra el signo `>` antes de cada valor en kW y conserva la opción «Todos».
- La migración conserva la visibilidad de los ajustes guardados de puntos genéricos y aparcamientos. Se revisaron las capturas a 1960 × 520 y 1960 × 572. La suite general pasó 881 de 883 comprobaciones antes de recuperar el acceso a Asistente. Con el acceso recolocado pasaron 203 de 204 comprobaciones dirigidas y la de escritura pasó al repetirla aislada. Pendiente comprobar la legibilidad y el mando físico en el i4.

## Tiempo · previsión deslizante

- El bloque de previsión queda a la derecha con un margen de 16 píxeles lógicos. Las horas y las temperaturas quedan centradas sobre su icono.
- La tarjeta presentaba las horas y los días a la vez. Ahora arranca con las horas y alterna al tocar la fila. Los días entran desde arriba y el segundo toque recupera las horas. El detalle de precipitación sigue accesible con el gesto vertical.
- Las tres columnas se acercan entre sí y quedan alineadas al lado derecho de la tarjeta. Se retiran los separadores horizontales y se aumenta el espacio entre el título de la previsión y los datos. La salida y la puesta de sol se agrupan a la izquierda en la línea inferior. La prueba de captura comprueba que el deslizamiento solo altera la franja de previsión.
- En la pasada general pasaron 877 de 882 pruebas. La de cierre de Android Auto pasó al repetirla. Las cuatro comprobaciones de pantalla, Radio y arranque pasaron con plazos ampliados solo para la repetición. La versión final superó las pruebas de toque y lluvia, las capturas a 1960 × 520 y 1960 × 572 y la carga con Node 8.16.2. Pendiente comprobar el toque y el dibujo en el i4.

## 2026-12-11 · Radio IP de DriveHub

- La tarjeta Radio pasa del sintonizador del coche al catálogo IP de DriveHub Android 39688a2. Incluye 486 emisoras tras deduplicar, 485 logos, filtros, favoritos, pausa, emisora anterior y siguiente y guía OndaChannels. La última emisora, los filtros y los favoritos se guardan en su propio archivo. [Uso, ciclo de vida y reversión](RADIO-MGU21.md).
- Reproducción por FFmpeg y el destino multimedia de TDT, con alternativas y cierre al perder la capa central. En Windows, FFmpeg entregó PCM a un receptor de prueba con MP3, HLS/AAC y Onda Cero en directo. La prueba descubrió que el cierre por IPC podía omitir la notificación close. El controlador espera la salida del proceso y una regresión verifica dos reproducciones consecutivas.
- Node 8.16.2 comprobó sintaxis y carga. El enlace OAP con un donante sintético resolvió 21 módulos. El simulador generó 24 capturas en ambos formatos y temas, con el mapa y la barra verificados píxel a píxel dentro de cada tema. El proveedor XMLTV devolvió 51 canales del catálogo con programación reciente o próxima.
- Tras incorporar main, la suite en serie dio 847/851 por cuatro tiempos de espera en Android Auto y el formato alto. La repetición de los dos archivos en la rama dio 11/11. Uno de los tiempos de espera de Android Auto se reprodujo al ejecutar esos archivos en main.
- FFmpeg n9.0.2 estático para Linux x86-64 incorpora Ogg. Se verificaron Ogg/Opus a PCM, decodificación con recorte de AA, ELF, pila de 8 MiB y ausencia de dependencias dinámicas. Queda la prueba de altavoces, avisos y foco multimedia en el i4. [Ejecución de Linux](https://github.com/javimagro/carlauncher/actions/runs/48777039449).

## Tiempo · iconos del cuadro y continuidad del pronóstico

- Al cruzar de municipio aparecía «Anterior» delante de la localidad. A los veinte minutos el motor dejaba de mostrar el último pronóstico. El arranque requería una posición GPS cercana para restaurarlo.
- Tarjeta y cuadro recuperan la localidad y el pronóstico guardados al arrancar. La actualización conserva ambos durante pérdidas de GPS, fallos de red y respuestas parciales. Si ya hay localidad, solo se aplica el reemplazo con un municipio confirmado y su pronóstico completo. La tarjeta muestra «Sin actualizar» como estado separado.
- La tarjeta usa el atlas del cuadro. Las previsiones de tres horas y tres días se reparten en columnas que aprovechan todo el ancho útil. Se amplían la hora y el pictograma de salida y puesta de sol. La pantalla de lluvia conserva la selección de días.
- Pasaron 881 pruebas con `node --test --test-concurrency=1 emulator/split/*.test.js`. Los módulos y el atlas cargaron con Node 8.16.2. Se revisaron las capturas de `node tools/Previsualizar-Tiempo.js` a 1960 × 520 y, con `JAVI_DRIVEHUB_TALL=1`, a 1960 × 572. Pendiente comprobar la lectura y el arranque en el i4.

## 0.2.85 · avisos de retención y radar en el mapa principal

- La retención usa una burbuja azul noche con contorno curvo, triángulo ámbar y retraso separado. Si se cruza con un nombre de calle largo en 2D, la etiqueta conserva su eje debajo del coche y baja lo necesario para poder leerse.
- El aviso de radar conserva su posición bajo destinos o maniobra. La tarjeta principal mide 106 px de alto. El límite y la velocidad actual comparten un diámetro exterior de 68 px en el panel principal y 48 px en la variante estrecha. La posición de la velocidad y la sombra quedan reservadas en la animación y en la colocación de rótulos.
- El simulador cubre los perfiles 1960 × 520 y 1960 × 572 con guiado, retención y radar simultáneos, velocidades de dos y tres cifras y retrasos breves y largos. Queda la observación en la MGU del i4.

## Rumbo BMW y continuidad visual sin GPS

- El mapa principal deducía el rumbo de desplazamientos GPS, insuficientes para orientar una flecha con el coche parado. El consumidor usa el rumbo absoluto de `Positioning.currentLocation` y conserva el cálculo entre posiciones como respaldo para el GPS. Se cotejaron los campos, instancias, acceso y permisos con el catálogo MGU21. El nuevo seguimiento usa el rumbo, la velocidad y el sentido confirmado durante una pérdida de GPS. Pinta la flecha existente en gris, indica pérdida de GPS al agotar la estimación y suaviza la recuperación próxima. Cockpit, radar y búsquedas siguen con sus fuentes anteriores.
- La repetición local cubre rumbo en parado, paso 359° a 1°, avance medido, marcha atrás, parada, caducidad de señales y vuelta a GPS. Falta comprobar la señal de rumbo en parado y su continuidad en un túnel real.
- La revisión visual separa el aviso de tráfico en dos líneas cortas, por encima de la tarjeta y 24 px más allá de su borde derecho. El tiempo de llegada conserva su línea y tamaño.

## Ruta activa, radar y llegada en el mapa principal · rama local

- La polilínea activa caducaba tras 60 s aunque el observador siguiera confirmando el mismo guiado. El mapa también la ocultaba al cargar teselas y la recortaba al área de encuadre. Se conserva la exportación validada mientras se confirma la misma ruta y se retira al cambiar de ruta, recalcular o perder el estado. El trazado se dibuja sobre la superficie de navegación durante la carga de cartografía. La última parada de un trayecto BMW identificado por su ruta puede validar el extremo cuando falta temporalmente la ficha de llegada.
- El aviso de radar queda anclado bajo la columna de destinos o maniobra, con sus 420 px de ancho. Las fichas abiertas conservan una posición fija en el área restante. La llegada se alinea al borde visual de la barra vertical y el tráfico va en una pastilla superior. El nombre de la calle usa una pastilla centrada bajo la flecha.
- Las regresiones automatizadas comprobaron la continuidad de la ruta, su descarte al cambiar de handle, las posiciones y la anchura del aviso, la hora y tipografía de llegada y el centrado del nombre de la calle. Las capturas son del simulador. Pendiente comprobar la exportación en el i4 cuando el mapa original sí muestra una ruta.

## Uniones de los túneles en el mapa principal · rama local

- Los remates translúcidos se acumulaban y marcaban los vértices del túnel. A plena visibilidad, el relleno subterráneo usa un tono atenuado uniforme. Las bocas y los cruces a distinto nivel conservan su orden.
- En dos uniones de la A-7 en Lorca, los píxeles del centro igualaron el tono del tramo en los dos temas. Orriols coincide píxel a píxel y los cinco encuadres conservan el número de órdenes. Pasaron 869 pruebas, Node 8.16.2 y el cotejo de diez interfaces. Queda la presentación en la unidad. [Comparativas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#uniformidad-del-trazo-subterráneo).

## Grosor de las vías y contornos en el horizonte · rama local

- En el mapa principal, calles, enlaces y colectoras se estrechan más al alejarse dentro de la perspectiva. Las carreteras principales mantienen su grosor. Los contornos ganan ancho y opacidad de forma gradual cuando la proyección permite distinguirlos.
- En Ondara, el trazo local en la fila 10 pasó de 2,01 a 1,55 px lógicos. Se cotejaron cinco encuadres con cartografía BMW en ambos temas. Pasaron 868 pruebas, Node 8.16.2 y el cotejo de diez interfaces. Queda validar la lectura en marcha y el coste en la unidad. [Comparativa y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#grosor-y-contornos-en-el-horizonte).

## Máscara de costa con lecturas parciales · rama local

- El lector identifica las teselas con miembros pendientes. El mapa principal conserva el fondo de la escala anterior y aplica el relleno marino cuando se completa la máscara de su tesela. Los polígonos BMW disponibles siguen dibujándose.
- En Ondara, los 15 puntos comprobados de la franja del horizonte están en el mar. Una entrega parcial simulada con mallas BMW sí pintaba mar sobre calles. La corrección recuperó el color de la lectura completa en 25.654 de los 25.655 píxeles que cambiaron. Los diez controles con datos completos coinciden, y pasaron 866 pruebas, Node 8.16.2 y el cotejo de diez interfaces. [Reproducción y límites](MAP_RENDERING_QUALITY_TRACKER.md#costa-y-teselas-con-un-miembro-pendiente).

## Cancelación de terreno y retorno al navegador principal · rama local

- Al ocultar el mapa o invalidar una ampliación antes de usarla, el cargador avisa por secuencia y el auxiliar suelta la referencia correspondiente. La reproducción con el lector BMW de Palma devolvió una confirmación vacía al pedir el terreno después de liberarlo y conservó las órdenes del primer cuadro.
- En 843 cuadros locales de València, Ondara y Palma no se volvió al estado de carga tras el primer mapa de cada escena. Se comprobó el callejero en capturas separadas y que el único auxiliar terminase al cerrar. Pasaron 865 pruebas, Node 8.16.2 y el cotejo de diez interfaces. Queda la medición de pantalla y memoria en el i4. [Ensayo y límites](MAP_RENDERING_QUALITY_TRACKER.md#retorno-al-mapa-y-memoria-en-una-reproducción-repetida).

## Terreno pendiente al mover el navegador principal · rama local

- Al mover la cámara a una zona sin teselas, un cuadro sin cobertura podía cambiar las opciones de la petición e invalidar la lectura que ya estaba en marcha. El mapa mantiene el detalle solicitado y, tras grabar el primer cuadro, puede completar una sola vez las superficies visibles pendientes con mallas que el auxiliar ya leyó.
- En el replay BMW de Palma se incorporaron 35.820 vértices. El auxiliar devolvió la ampliación de solo terreno 34 ms después de pedirla en el PC. Pasaron 865 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Queda medir la presentación y la ocupación de caché en la unidad. [Reproducción y medidas](MAP_RENDERING_QUALITY_TRACKER.md#terreno-pendiente-tras-dibujar-una-zona-nueva).

## Reutilización del terreno al renovar el mapa · rama local

- El auxiliar confirma las clases completas del mismo producto NDS que ya están en caché. Si hay margen para otro paquete, puede recuperar clases que el presupuesto inicial dejó pendientes. En Palma se recuperaron 35.820 vértices y se ve más bosque con el mismo encuadre.
- En 450 renovaciones sin cobertura nueva, las órdenes coincidieron palabra a palabra. La respuesta BMD pasó de 663.716 a 6.631 bytes en Palma. Pasaron 862 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Queda medir el uso de caché y la presentación en la unidad. [Comparativa y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-clases-de-terreno-completas).

## Renovación de teselas sin repetir el dibujo · rama local

- El auxiliar confirma las vías BMD ya recibidas del mismo producto y la selección Routing que sigue en caché. Los nombres se actualizan por separado. El dibujo se reutiliza cuando no cambia la geometría. Una confirmación desconocida conserva las vías visibles y provoca un reintento.
- En 360 renovaciones con cartografía BMW de València y Lorca coincidieron las órdenes de dibujo. En PC, el p95 de recibir y dibujar con cámara fija pasó de 14,266 a 1,564 ms y de 15,185 a 0,838 ms, respectivamente. Pasaron 860 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Falta medir durante la conducción en el i4. [Tráfico IPC y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#renovaciones-de-la-misma-geometría).

## Proyección de ferrocarriles y ferris · rama local

- El mapa principal conserva el vértice compartido al pasar de un tramo al siguiente. Mantiene el recorte de perspectiva y la fase de las líneas discontinuas cuando salen del panel. En 2.960 poses de cuatro escenas BMW y en 780 cuadros del mapa completo coinciden todas las órdenes con la referencia.
- El p95 de esta capa en PC baja entre el 16 % y el 23 %. El resultado del mapa completo varía según la escena. Pasaron 858 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Quedan por medir el arranque y la presentación en la unidad. [Perfil y comparación](MAP_RENDERING_QUALITY_TRACKER.md#proyección-de-ferrocarriles-y-ferris).

## Medición de cuadros del mapa central · rama local

- La traza opcional mide por separado el mapa, el cuadro completo de BMWLauncher y la llamada al cliente. El informe local también lee la traza nativa del Renderer 0.6.32 sin sustituir el binario. Distingue cuadros repetidos, recepciones sin dibujo y callbacks del compositor.
- El replay con cartografía BMW produjo 108 cuadros en siete lotes. Se probaron reconexiones, escrituras que devuelven `false` y salida de la vista. Pasaron 857 pruebas, la validación del motor instalado y la carga con Node 8.16.2. Queda capturar el Renderer y comprobar la imagen visible en el i4. [Captura y análisis](MAP_RENDERING_QUALITY_TRACKER.md#medición-del-mapa-central-en-la-unidad).

## Nombres de poblaciones al abrir paneles · rama local

- Si BMW enlaza un municipio y un núcleo del mismo nombre, el navegador principal prueba ambos anclajes cuando hay cobertura y dibuja uno solo. El zoom conserva la preferencia al cerrar el panel. Las tres reproducciones de Silla, San Javier y Alhama de Murcia conservan el nombre en los 120 cuadros cubiertos de cada secuencia. [Captura y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#alternativa-al-cubrir-el-anclaje-de-una-población).
- Pasaron 854 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Queda repetir la apertura y el cierre de paneles con el Renderer de la unidad.

## Rótulos ante entrantes en la costa y en parques · rama local

- Tres filas podían dar por válido un texto que cruzaba un hueco estrecho entre ellas. El mapa principal comprueba la cobertura de todo el rectángulo antes de pintar el rótulo. El Mar Menor queda rotulado dentro del agua, también con su margen. Las cuatro escenas locales mantienen los nombres en los 1.840 cuadros.
- Pasaron 853 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Queda medir el coste y la estabilidad en la unidad. [Comparativa y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#comprobación-del-rectángulo-de-un-rótulo).

## Coste de los rótulos de parques y agua · rama local

- El navegador principal agrupa las filas que comprueba al buscar espacio para el texto. En 1.840 poses de cuatro escenas BMW, los nombres conservan su posición. En Sierra Espuña, el p95 local de la colocación de la superficie pasa de 1,710 a 0,814 ms. Pasaron 852 pruebas, la carga con Node 8.16.2 y el cotejo de diez interfaces. Falta medir la presentación en la unidad. [Comparación en Node 8.16.2](MAP_RENDERING_QUALITY_TRACKER.md#coste-de-comprobar-el-espacio-de-los-rótulos).

## Nombres de parques y agua parcialmente visibles · rama local

- El mapa principal conserva el rótulo asociado a una superficie BMW cuando queda espacio para el texto aunque su anclaje esté fuera del panel. Usa el mismo recorte de perspectiva que el terreno y mantiene el rótulo en su sitio mientras siga cabiendo.
- En cuatro reproducciones con cartografía real de BMW, el nombre se recuperó en los 100 cuadros de cada secuencia. Pasaron 851 pruebas, la carga de los módulos con Node 8.16.2 y el cotejo de diez interfaces. El coste en la MGU y las transiciones con movimiento real quedan pendientes. [Reproducciones, capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#rótulos-de-superficies-al-salir-el-anclaje-del-panel).

## Espacio para los cruces en los nombres de calles · rama local

- El lector de cartografía BMW detecta las uniones de tres o más brazos que comparten un vértice exacto. Los rótulos del mapa principal prefieren dejar espacio en esas uniones y conservan la alternativa anterior cuando el encuadre es estrecho. Se excluyen puentes, túneles, pasos a distinto nivel confirmados y continuaciones casi alineadas.
- En las tres secuencias de ensayo bajan de 2.377 a 1.490 las apariciones de rótulos dentro del margen de una unión detectada. El cálculo de la red se hace en el auxiliar NDS y la interfaz recibe un máximo de 384 puntos. Pasaron 849 pruebas, la carga con Node 8.16.2 y el contraste de diez interfaces. [Capturas, coste y alcance](MAP_RENDERING_QUALITY_TRACKER.md#espacio-de-lectura-en-cruces-a-nivel).

## Estado del tráfico del tramo activo · rama local

- El resumen de BMW ahora usa los cinco estados detallados del catálogo. «Tráfico fluido» requiere confirmación explícita y cede ante demoras, cortes o un estado general más severo. Solo se muestra el aviso del tramo activado. Durante un recálculo con el mismo identificador se descartan los avisos hasta que llega el nuevo trazado.
- Se comprobó el transporte, la tarjeta en dos alturas y los avisos recibidos durante un recálculo. Pasaron 848 pruebas, la carga con Node 8.16.2 y el cotejo del catálogo. Queda validar los extremos reales de los intervalos antes de colorear el trazado. [Evidencia y secuencia pendiente](MAP_RENDERING_QUALITY_TRACKER.md#estado-del-tramo-activo-y-candidatos-para-anclar-el-tráfico).

## Rótulos de calles con alternativas y cambio gradual de posición · rama local

- Un tramo recto cubierto por un panel o por el coche podía impedir que se probara el lado opuesto o un tramo curvo legible. Se añaden esas alternativas con el espacio habitual en calles densas. La desviación máxima respecto al eje impide que una sucesión de aristas cortas justifique un rótulo por el interior de un giro cerrado.
- Con el lector BMW y Node 8.16.2 el mapa recupera rótulos en Lorca, Dénia y València. Los cambios de posición de más de 25 px aplican un fundido de 160 ms y dejan de verse como saltos entre dos cuadros con el texto claramente visible en esas secuencias. Pasaron 847 pruebas y el contraste de diez interfaces. [Capturas, tiempos y alcance](MAP_RENDERING_QUALITY_TRACKER.md#alternativas-en-curvas-y-reubicación-de-nombres).

## Densidad cartográfica durante el seguimiento · rama local

- El autozoom reducía la escala al ganar velocidad. A escala equivalente, el mapa conservaba los mismos rótulos y POI secundarios. Se aplica una transición gradual a esos elementos con la velocidad validada. Las indicaciones de guiado, las salidas, los escudos y los servicios principales mantienen sus reglas. Explorar el mapa a mano recupera toda la información de la escala actual.
- Con la cartografía BMW en el simulador, Quart, Benimaclet y Ondara coinciden píxel a píxel a velocidad cero. A 115 km/h simulados desaparecen dos aparcamientos en Quart y en Benimaclet, con sus rótulos secundarios. Pasaron 845 pruebas, la carga con Node 8.16.2 y el contraste de diez interfaces. [Comparación y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#densidad-según-la-velocidad-de-seguimiento).

## Continuidad de los rótulos de agua al mover el mapa · rama local

- El auxiliar ocultaba el punto nombrado de BMW antes de comprobar si el texto cabía en la línea. Ahora el mapa ofrece primero los tramos y conserva el punto como respaldo. Cuando dos referencias nombran exactamente los mismos vértices, comparten el mismo espacio de etiqueta. La caché de cauces tiene su propio límite y conserva las referencias al llegar una ventana parcial y llena de nombres de calles.
- Con la cartografía BMW en el simulador, el nombre de la acequia del Vedat aparece en 120 de 120 cuadros, frente a 0 de 120 en la referencia. La Séquia de Quart sigue rotulada sobre el cauce y coincide píxel a píxel, como Orriols. Pasaron 844 pruebas, la carga con Node 8.16.2 y el contraste de diez interfaces. [Reproducción y coste](MAP_RENDERING_QUALITY_TRACKER.md#respaldo-del-rótulo-de-agua-al-mover-la-cámara).

## Nombres de ríos y canales en el mapa principal · rama local

- El lector descartaba la referencia que enlaza los trazados de ríos y canales con los nombres del propio catálogo BMW. Se recupera ese enlace por miembro e identificador y se coloca un rótulo sobre el cauce. Ante una colisión, puede pasar al otro lado. Las variantes con los mismos vértices se reducen a un único rótulo estable.
- El lector BMW y el simulador muestran el Segura, el Túria y el canal Júcar–Turia en ambos temas. Orriols coincide píxel a píxel como control. Pasaron 844 pruebas, la carga con Node 8.16.2 y el contraste de diez interfaces. Queda medir la presentación y la estabilidad de los nombres en el i4. [Datos, contraste y tiempos](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-ríos-y-canales-bmw).

## Recálculo con el mismo identificador de ruta · rama local

- El mapa podía mantener el itinerario anterior hasta la siguiente exportación cuando BMW recalculaba con el mismo handle. El puente escucha `Guidance.activeRouteChanged`, retira el trazado y el aviso de tráfico previos y solicita el nuevo. La exportación que ya estaba en curso se descarta o vence antes de volver a pedir la geometría de ese handle.
- En la V-30, un replay con geometría BMW y notificaciones de ensayo mantuvo el mapa base y la llegada durante la renovación. Pasaron 842 pruebas, la carga con Node 8.16.2 y el contraste del catálogo. Quedan la secuencia del i4 y la ubicación del tráfico sobre la ruta. [Contrato y comparación](MAP_RENDERING_QUALITY_TRACKER.md#recálculo-con-el-mismo-identificador-de-ruta).

## Coste del dibujo en panorámicas densas · rama local

- El perfil de V8 identifica la proyección de terreno y vías entre las fases de mayor coste. El navegador usa una operación para las coordenadas de suelo y pantalla y reutiliza el búfer que conserva los rellenos hasta que termina de grabar los bordes.
- En PC con Node 8.16.2, la mediana de València pasa de 16,58 a 14,30 ms y la de l’Albufera de 13,03 a 10,06 ms. Las órdenes coinciden palabra a palabra en los 2.340 cuadros comparados. Pasaron 841 pruebas y el contraste de las diez interfaces. Queda medir el rendimiento en la MGU. [Perfil y comparación](MAP_RENDERING_QUALITY_TRACKER.md#coste-del-dibujo-en-panorámicas-densas).

## Red vial al girar el mapa dentro de la misma ventana · rama local

- Un giro podía mantener la lista de teselas solicitadas y mostrar una zona que había quedado fuera del presupuesto de líneas. El mapa principal completa las teselas recortadas que entran en la proyección o ganan detalle, con una lectura limitada a cuatro teselas. El terreno y los nombres siguen sirviendo la vista actual.
- En el replay de l’Albufera, el lector BMW recuperó 36 tramos principales con una respuesta de 31,6 kB. En Benimaclet se ven las vías recuperadas en ambos temas. Las pruebas cubren cambios de escala y respuestas tardías al girar u ocultar el panel. Pasaron 839 pruebas, la carga con Node 8.16.2 y la comprobación de diez interfaces. [Reproducción](MAP_RENDERING_QUALITY_TRACKER.md#red-vial-al-girar-dentro-de-la-misma-ventana).

## Continuidad de la red vial en panorámica · rama local

- El límite de 40.000 vértices se agotaba en las primeras teselas, en parte con calles locales que quedaban ocultas a esa escala. El lector central reserva espacio para las vías visibles y conserva los tramos completos y sus clases.
- Palma recupera 1.040 tramos principales de la ventana prioritaria frente a 316. l’Albufera recupera la red principal y conserva las travesías. Con la misma red dibujada, reutilizar los colores preparados y simplificar la proyección reduce el coste en PC. Pasaron 838 pruebas y la verificación con Node 8.16.2. Queda medir la presentación en la MGU. [Capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#prioridad-de-las-vías-visibles-en-panorámica).

## Costa y terreno visible en la primera lectura · rama local

- En panorámicas densas, la precarga y las clases de fondo podían ocupar el espacio de la costa y el aeropuerto. El lector central prioriza la máscara de tierra y agua en la proyección visible y asigna el resto por clase y proximidad.
- Palma recupera la bahía y Son Sant Joan en la primera panorámica con el mismo límite de 36.000 vértices. Ondara coincide píxel a píxel. Pasaron 837 pruebas, la carga con Node 8.16.2 y la comprobación de diez interfaces. [Capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#terreno-visible-en-la-primera-lectura).

## Proyección del terreno del navegador principal · rama local

- Cada tira generaba listas temporales para las coordenadas de cámara y pantalla. El navegador reutiliza esas coordenadas y comprueba el descarte por lados en la misma pasada. La prueba cubre el recorte al cruzar el plano cercano y el uso de tiras de distinto tamaño.
- Con Node 8.16.2 se compararon 1.600 fotogramas de Palma, Sierra Espuña, Mar Menor y Benimaclet. Las órdenes coinciden palabra a palabra. En la serie final, el p95 de Palma pasó de 18,19 a 15,44 ms. Pasaron 835 pruebas. Queda medir la presentación en la MGU. [Mediciones](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-coordenadas-del-terreno).

## Continuidad del terreno al acercar el mapa · rama local

- Al acercarse, el auxiliar entregaba superficies que se habían quedado fuera del presupuesto de la panorámica. La caché del mapa principal conservaba la primera versión de la tesela. Ahora incorpora las clases completas que llegan después y mantiene la cobertura al volver a alejar el mapa.
- La comparación de Son Sant Joan recupera el recinto, las pistas y la franja litoral con cartografía BMW. Se comprobó también el reintento de un miembro con terreno dañado. Pasaron 834 pruebas, la carga con Node 8.16.2 y la comprobación de diez interfaces. [Reproducción y coste](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-del-terreno-durante-el-zoom).

## Plazas y lámina fluvial en el mapa principal · rama local

- Los recintos pavimentados, la plaza ajardinada del Río Duero y el agua de la desembocadura del Segura se confundían con el terreno de fondo. El mapa principal dibuja las tres superficies a partir de sus mallas BMD.
- Se cotejaron los contornos con la ortofoto y se reprodujeron tres vistas de día y noche con el lector BMW. Orriols coincide píxel a píxel. Queda la presentación en la MGU. [Datos y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#plazas-y-superficie-del-río-segura).

## Localidades por escala en el mapa principal · rama local

- La vista regional quedaba sin poblaciones antes de cargar los nombres urbanos. El auxiliar cruza los municipios con las referencias BMD de niveles 3, 5, 7 y 9. El mapa aplica esa prioridad y conserva el tratamiento local de los núcleos.
- València, Palma, Alicante y Dénia se verificaron de día y de noche con el lector de cartografía BMW. En València, el filtro redujo la lista regional de 267.352 a 24.902 bytes respecto al envío de todos los nombres de la ventana. Pasaron 832 pruebas, la carga con Node 8.16.2 y la comprobación de las diez interfaces. Queda la comprobación en el i4. [Datos y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#localidades-en-la-vista-regional).

## Red BMW en la vista regional · rama local

- El límite de 64 teselas de detalle podía dejar sin carreteras parte del encuadre. El mapa principal reserva la ventana de nivel 9 y usa su red de 12.889 tramos terrestres. El nivel 11 aporta respaldo en las zonas sin cobertura regional confirmada.
- Comparativas de día y noche en València, Murcia y Baleares. En València aumentó la cobertura de 4 a 17 sectores de 32 y se redujeron los datos de las teselas de 1,65 MB a 0,60 MB. Ondara cercana coincide píxel a píxel. Pasaron 831 pruebas. [Fuente de datos y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#red-vial-de-la-vista-regional).

## Continuidad del callejero de Routing · rama local

- El mapa podía perder calles al releer una tesela con un miembro defectuoso. El auxiliar reutiliza los miembros comprobados y reintenta los pendientes. El cliente conserva el último dibujo ante un fallo completo y aplica una respuesta vacía confirmada.
- Replay de Ciutat Vella con una lectura dañada de forma controlada. Se mantuvieron las 1.783 polilíneas complementarias enviadas. Pasaron 829 pruebas y la comprobación con Node 8.16.2. [Reproducción y datos](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-de-las-calles-de-routing).

## Continuidad de rótulos durante la carga del mapa · rama local

- Una respuesta de nombres del mismo producto podía borrar las vías que omitía aunque siguieran visibles. El navegador principal comparte los textos de BMD y Routing en una caché acotada y conserva las asociaciones de tramos propietarios mientras cambia la ventana.
- En Ciutat Vella, cinco rótulos se mantienen al reproducir una lectura parcial con la cartografía BMW. Se comprobaron también la expulsión de nombres antiguos y el cambio de producto. Pasaron 827 pruebas y la carga con Node 8.16.2. [Ensayo y capturas](MAP_RENDERING_QUALITY_TRACKER.md#nombres-durante-una-lectura-parcial).

## Jerarquía troncal BMW en el navegador principal · rama local

- El navegador agrupaba los tramos BMD de clase 2 y 3 en el mismo estilo arterial. La clase 2 tiene ahora grosor, contraste y visibilidad de escudo propios entre la autovía y la arterial, respetando la clase que indica BMW en cada tramo.
- Comparativas de día y noche en Gandía, Ondara, Benissa y Castellón. Se verificaron el orden del borde, el relleno y los empalmes entre clases en un paso elevado. Pasaron 827 pruebas en cuatro grupos, la carga con Node 8.16.2 y la comprobación de las diez interfaces. [Fuente de datos y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#jerarquía-troncal-bmw).

## Nombres de las travesías de ferri · rama local

- El grupo BMD aporta ocho nombres para los 233 segmentos de ferri analizados. El mapa principal los coloca sobre su itinerario a escala regional y conserva su selección cuando aumenta el detalle costero.
- Capturas de día y noche en Dénia y el paso a Baleares. El control de Orriols coincide píxel a píxel. Pasaron 826 pruebas. [Fuente de datos y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-las-travesías).

## Escudos con numeración regional en el mapa principal · rama local

- El lector descartaba referencias BMW con un prefijo compuesto o con el texto detrás de cabeceras largas. El mapa recupera 60 referencias distintas en E19, incluidas RM-D19, CS-V-6021 y EL-20. Conserva los 1.251 escudos ya leídos en la muestra.
- Comparativas de día y noche en Elche, Murcia y Castellón. Pasaron 826 pruebas, la carga con Node 8.16.2 y la comprobación de las diez interfaces. [Formatos de registro y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#referencias-regionales).

## Canales y acequias en el mapa principal · rama local

- El grupo lineal BMW incluye cauces artificiales que se omitían. Se distinguen del callejero y se recuperan a escala regional, bajo las vías y con una entrada gradual.
- Reproducción con cartografía BMW del canal Xúquer–Túria, el del Campo de Cartagena y Eivissa. Pasaron 826 pruebas, la carga con Node 8.16.2 y la comprobación de las diez interfaces. Pendiente la presentación en la MGU. [Muestras y cobertura](MAP_RENDERING_QUALITY_TRACKER.md#canales-y-acequias-bmw).

## Nombre de la salida de una glorieta · rama local

- En glorietas grandes, la ventana basada en la distancia a la maniobra podía terminar antes de la salida. El mapa principal ancla el nombre al primer extremo del enlace de salida BMW que visita el trazado. Comprueba los dos extremos y el nombre del callejero, y evita un rótulo duplicado de la misma referencia.
- Reproducción en València con un arco BMW de 166 m y un mensaje de ensayo de la salida hacia El Camp de Túria. [Datos, capturas y límites](MAP_RENDERING_QUALITY_TRACKER.md#salida-de-glorieta).

## Sentidos únicos en el mapa principal · rama local

- Los sentidos de circulación pasan del atributo fijo de las vías BMW al mapa central. Las flechas se pintan al acercarse, respetan el sentido del tramo y giran con la cámara. La escala y la densidad visual evitan llenar de marcas los cruces.
- Se cotejó el lector con el firmware original y con una muestra municipal usada como control independiente. Las comprobaciones visuales de l’Eixample y Ciutat Vella incluyen día, noche y una escala general con el mismo dibujo. [Datos, capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#sentidos-únicos).

## Nombre de la próxima calle anclado al cruce BMW · rama local

- En calles cortas, la ventana basada en metros restantes podía pasar de largo y omitir la prioridad del nombre. El navegador principal utiliza el punto WGS84 opcional de la maniobra cuando coincide con la ruta activa y con la distancia comunicada. El nombre sigue sujeto a las comprobaciones de geometría, visibilidad y colisión.
- Se reprodujo el giro de Calle Palau a Calle Avellanas en València con cartografía BMW y un mensaje de ensayo. Pasaron 821 pruebas, la carga con Node 8.16.2 y la verificación del catálogo. Queda comprobar la entrega del dato opcional durante el guiado del i4. [Capturas, contratos y medición](MAP_RENDERING_QUALITY_TRACKER.md#anclaje-al-cruce-bmw).

## Continuidad del guiado ante avisos de otra ruta · rama local

- Un aviso de tráfico opcional incompatible hacía rechazar el mensaje entero. El socket cerraba la conexión de guiado aunque el trazado y la hora de llegada fueran válidos. El receptor descarta ahora el aviso y conserva esos datos.
- El navegador principal comprueba también que la geometría pertenece a la ruta activa. Tras un recálculo espera el trazado nuevo y reconstruye su identidad aunque las coordenadas coincidan.
- El catálogo de la MGU distingue los avisos textuales de los intervalos de flujo. Para validar el anclaje de los intervalos al mapa queda pendiente una captura de guiado que incluya las referencias geográficas de la ruta activa. [Evidencia y comprobaciones](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-del-guiado-ante-avisos-de-otra-ruta).

## Grosor de la ruta en el navegador principal 3D · rama local

- En perspectiva, el callejero BMW estrechaba las calzadas con la distancia y la ruta conservaba una anchura fija. El itinerario sigue ahora la profundidad de la cámara, con un contorno continuo. La anchura cerca del vehículo conserva su valor de referencia.
- Los rótulos comprueban la anchura del tramo visible antes de separarse de la ruta. Se compararon Ondara y la V-30 en ambos temas con la geometría NDS y mensajes de guiado de ensayo. [Comparativa y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#anchura-de-la-ruta-en-perspectiva).

## Puertos, clubes náuticos y terminales en el navegador principal · rama local

- Los puntos BMW de la categoría `20070` mezclan puertos, clubes, piscinas y otras instalaciones acuáticas. Usaban el icono de ferri. Ahora un ancla distingue los puertos y clubes con nombre explícito. El resto usa un símbolo de agua y las terminales `14060` mantienen el barco.
- En el club náutico de Dénia, el aparcamiento podía tapar el pin del club. La vista desplaza el símbolo y dibuja su unión a la coordenada original. Ambos pines comparten un título. En Eivissa se verificó la apertura de la ficha desde el pin. [Clasificación y contraste de superficies](MAP_RENDERING_QUALITY_TRACKER.md#puertos-marinas-y-clubes-náuticos).

## Travesías de ferri y mar abierto en el navegador principal · rama local

- En las comparativas del puerto de Dénia se veían carreteras sobre el agua. BMW codifica los ferris como líneas de la red BMD y también como enlaces de Routing. Ambos lectores reconocen ahora su atributo y el mapa pinta una sola capa marítima discontinua.
- Corregido el fondo terrestre de las teselas BMW reconocidas como mar abierto. Se compararon Dénia, València, Formentera, el paso hacia las Baleares y un control en Orriols con Node 8.16.2. Queda validar la presentación en la unidad. [Geometría, capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#travesías-de-ferri-y-mar-abierto).

## Prioridad de la salida durante el guiado · rama local

- Confirmada la asociación entre los POI de salida y los enlaces NDS. La tarjeta conserva el carácter de salida comunicado por BMW y el mapa principal destaca la placa cuando puede identificar el acceso por enlace o por el nudo de la maniobra.
- Reproducción de Ondara con el trazado BMW y mensaje de guiado de ensayo, más comprobación del lector en Linux. Queda verificar la entrega de `roadlinks` durante el guiado real del i4. [Capturas, contratos y medición](MAP_RENDERING_QUALITY_TRACKER.md#prioridad-de-la-próxima-salida).

## Salidas numeradas en el navegador principal · rama local

- Incorporada la categoría local BMW `219`. Las placas distinguen el número del escudo de la vía, conservan el anclaje BMW y abren la ficha de la salida. Los puntos en ambos sentidos comparten una placa por referencia visible.
- Comparadas las salidas 62 y 63 de la AP-7 y los enlaces de la V-30 y CV-10. El lector Linux recuperó en QEMU los dos puntos de Ondara. [Mediciones, clasificación y límites](MAP_RENDERING_QUALITY_TRACKER.md#salidas-de-autovía-y-autopista).

## Retenciones y atascos en la tarjeta de navegación · rama local

- Confirmados los valores de severidad de `Routing2` en el catálogo MGU21. El navegador principal distingue retención, atasco y corte. La tarjeta ajusta la tipografía para que la duración se pueda leer entera junto al aviso.
- Las pruebas y capturas usan mensajes reproducidos. La consulta de intervalos queda pendiente de una muestra de guiado con geometría e incidencia coincidentes. [Contratos y evidencia](MAP_RENDERING_QUALITY_TRACKER.md#severidad-del-tráfico-e-intervalos-sobre-la-ruta).

## Plantas de edificios singulares en el navegador principal · rama local

- El lector recupera cuatro tipos BMD comprobados con plantas del Catastro. El mapa pinta la Plaza de Toros de València, Sant Agustí, las Torres de Quart, hoteles de Bonaire y la terminal de Castellón con geometría BMW.
- Las plantas se ordenan una sola vez por tesela y se dibujan antes de las vías. Comparadas seis vistas sobre cartografía BMW en Node 8.16.2. Queda validar la presentación en la unidad. [Clasificación y medidas](MAP_RENDERING_QUALITY_TRACKER.md#plantas-de-edificios-singulares).

## Superficies de aparcamiento en el navegador principal · rama local

- El lector BMD incorpora el tipo de superficie `0x40`. Los accesos y el icono de aparcamiento conservan su propio dibujo.
- Comparados larga estancia y Park&Fly con los contornos BMW de dos niveles y con la ortofoto balear. El índice de ensayo permitió cargar ambas zonas con el lector habitual y abrir sus fichas. Falta comprobar el índice activo en el i4. [Capturas, cobertura y límites](MAP_RENDERING_QUALITY_TRACKER.md#superficies-de-aparcamiento).

## Nombres de parques de ocio en el navegador principal · rama local

- Los puntos de la categoría BMW 20060 se comprueban contra el recinto BMD 0x56 antes de usar el icono de parque. Aqualandia puede mantener su propio icono junto al aparcamiento con un solo nombre y el anclaje original.
- Comprobadas capturas de tres parques, la ficha de Terra Mítica y el control del quiosco de Cullera. El auxiliar Linux recuperó los tres nombres y mantuvo la estación de referencia en QEMU. Queda validar la presentación en la unidad. [Evidencia y medidas](MAP_RENDERING_QUALITY_TRACKER.md#nombres-y-fichas-de-parques-de-ocio).

## Parques de ocio y plantas de hospitales en el navegador principal · rama local

- El lector BMD incorpora los recintos de parques de ocio de clase `0x56` y las huellas hospitalarias de detalle de clase `0xb2`. Se dibujan debajo de las calles y tienen color propio en ambos temas.
- El cotejo cubre ocho recintos con POI del catálogo BMW y cuatro plantas hospitalarias con edificios del Catastro. La cartografía instalada aporta todos los vértices del dibujo. [Clasificación y verificación](MAP_RENDERING_QUALITY_TRACKER.md#parques-de-ocio-y-huellas-hospitalarias).

## Conservación de calles entre ventanas del navegador principal · rama local

- Una tesela ya completa se sustituía al recibir otra lectura que recortaba sus vías para cumplir el presupuesto del mensaje. Ahora se conserva la red completa del mismo producto y se sigue aceptando una lectura íntegra cuando solo está disponible una parcial.
- Reproducción con cinco pares de respuestas del lector de producción sobre València. La regresión automatizada comprueba el recorte, la llegada posterior de una tesela completa y el cambio de producto. Queda medir la continuidad durante una transición real en el i4. [Cotejo local](MAP_RENDERING_QUALITY_TRACKER.md#conservación-de-calles-al-renovar-la-cobertura).

## Entradas y salidas de túneles en el mapa principal · rama local

- La unión entre el tramo atenuado y la vía de superficie se marca solo si ambas líneas BMW tienen una continuación identificable. Se elimina el extremo redondeado en ese lado. Una unión entre dos tramos subterráneos conserva el dibujo anterior.
- Se revisaron seis encuadres con el lector de producción en la A-7, la CV-35 y València. Se comprobó el control de Orriols y la continuidad del eje en el rasterizador. Queda validar la presentación en la unidad. [Geometría, capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#entradas-y-salidas-de-túneles).

## Cruces con nivel BMW por intervalo · rama local

- Los intervalos del guiado permiten separar cruces entre los vértices de las vías. En diez cruces de València y la Región de Murcia se verificaron los niveles y las líneas visibles con el lector de producción.
- El relleno conserva el interior de la vía superior en la unión con el trazo normal. El caso de Lorca también conserva el relleno de los dos fragmentos que se solapan. Quedan los accesos a túneles que requieren otros datos y la observación en la MGU. [Capturas, ámbito y medidas](MAP_RENDERING_QUALITY_TRACKER.md#niveles-bmw-por-intervalo).

## Cruces a distinta altura en el mapa principal · rama local

- El lector nativo incorpora el nivel de guiado de BMW. Cuando dos vías de superficie coinciden con los enlaces BMW en un cruce y se confirma qué nivel está arriba, el mapa repinta solo ese tramo. La unión de dos fragmentos exige un extremo común y una correspondencia de ambos brazos.
- Comprobados cuatro cruces con cartografía real de València y la A-7. El ELF entregó tres teselas de guiado en Linux bajo QEMU. Quedan el cotejo en la MGU y las formas de rango fuera del contrato verificado. [Resultados y límites](MAP_RENDERING_QUALITY_TRACKER.md#orden-entre-vías-según-el-nivel-bmw).

## Niveles BMW en cruces de carreteras · investigación local

- El mapa principal ordena superficie, puente y túnel mediante las marcas de BMD. Eso deja cruces sin separar aunque BMW disponga de niveles por enlace en la capa de guiado.
- La sonda `Inspect-NdsRouting.py --road-levels` recupera los niveles originales y verifica sus IDs y posiciones. Se confirmaron 224 cruces puntuales con niveles distintos en el miembro E19, incluidos 192 sin marcas de puente ni túnel. El cotejo inicial encontró ambas líneas BMD en tres de ocho cruces. Queda resolver las líneas partidas y el callejero adicional antes de aplicar esta información al dibujo. [Evidencia y reproducción](NAVEGACION-MGU21.md#nivel-de-un-enlace-en-los-cruces).

## Relieve BMW preparado en el auxiliar · rama local

- Al renovar los nombres o los puntos de interés, el mapa principal recibía de nuevo el relieve y recalculaba sus pendientes en el primer dibujo. El auxiliar calcula la iluminación conjunta de las teselas, conserva la continuidad de sus bordes y omite el paquete si la selección ya está cargada.
- El mapa conserva el último relieve válido del mismo producto durante una lectura incompleta y vuelve a comprobarla transcurridos cinco segundos. Una selección vacía confirmada reemplaza el relieve anterior.
- Con el lector de producción y Node 8.16.2 coincidieron los comandos de relieve en 725 fotogramas. En Guadarrama el p95 local de recepción y preparación pasó de 15,48 a 2,19 ms. Pasaron las 801 pruebas del emulador. Queda medir el cambio de zona en el i4. [Método y resultados](MAP_RENDERING_QUALITY_TRACKER.md#carga-y-continuidad-del-relieve).

## Mallas BMW preparadas en el auxiliar · rama local

- La interfaz del mapa principal recibe la proyección inicial y la iluminación ya calculadas. Los modelos comparten vértices XYZ repetidos y se conservan cuando vuelve la misma selección o llega un paquete inválido.
- En la avenida del Puerto el mensaje de modelos pasó de 226.324 a 143.595 bytes. Coincidieron los comandos de los edificios en 650 poses comparadas. Quedan la presentación y la cadencia de la MGU. [Cotejo y medidas](MAP_RENDERING_QUALITY_TRACKER.md#preparación-de-las-mallas-en-el-auxiliar).

## Renovación de modelos al girar el mapa principal · rama local

- El giro dentro de las mismas teselas podía conservar una selección 3D que dejaba edificios fuera del presupuesto. La cámara puede ahora renovar esa selección por separado, con un mínimo de 800 ms entre lecturas y prioridad para la base.
- El lector de producción recuperó modelos visibles en dos giros de València sin volver a cargar calles ni terreno. Las regresiones cubren la respuesta de otra vista, una lectura incompleta y una selección ya dibujada. [Comparación y medidas](MAP_RENDERING_QUALITY_TRACKER.md#renovación-de-modelos-al-girar-dentro-de-las-mismas-teselas).

## Modelos BMW visibles al frente del presupuesto · rama local

- El orden de las hojas LME podía gastar el cupo en mallas fuera de pantalla. El navegador principal usa su cámara para priorizar los modelos que intersectan el mapa. En la avenida del Puerto se recuperaron seis mallas con altura real y el callejero fue idéntico.
- Sus caras salen en un único lote por cuadro. En 650 poses se verificaron las mismas coordenadas, colores y orden que al emitirlas de una en una. Quedan la presentación y la cobertura en el i4. [Capturas y medidas](MAP_RENDERING_QUALITY_TRACKER.md#prioridad-de-modelos-con-altura-real).

## Separación de los nombres respecto al trazado · rama local

- El mapa principal usa el grosor y la orientación del trazo visible para evitar solapes. Cuando hace falta, los nombres prueban el lado opuesto, reservan espacio para paneles y conservan la última alternativa si sigue siendo válida.
- En 150 poses del cruce Palau–Avellanas se conservaron los nombres sin contactos con la ruta. La comparación de día y de noche mantiene intactos todos los píxeles del trazo. [Comprobaciones y coste](MAP_RENDERING_QUALITY_TRACKER.md#separación-entre-rótulos-y-trazado-activo).

## Rótulos del guiado con geometría densa · rama local

- El mapa principal distingue las visitas cercanas de una ruta por la distancia recorrida. Con geometría densa conserva los rótulos en tramos legibles y descarta las líneas de texto que cortarían una curva cerrada. La prueba reproduce una calle detallada y dos pasadas paralelas.
- En el giro Palau–Avellanas, densificado a 211 vértices, reaparecen los dos nombres de guiado de día y de noche. Se comparó también la preparación con 12.000 vértices de ensayo. [Comparación y medidas](MAP_RENDERING_QUALITY_TRACKER.md#avance-del-guiado-sobre-rutas-de-alta-densidad).

## Calle de la próxima maniobra en el mapa principal · rama local

- El nombre anunciado por BMW obtiene prioridad y tinta de ruta si la vía local con ese nombre coincide con la geometría activa después de la maniobra. Se excluyen coincidencias de texto en una calle paralela, en un cruce y en otra zona. La prueba incluye un tramo formado por piezas cortas consecutivas.
- Se cotejó el giro Palau–Avellanas con cartografía real de València e indicación de ensayo en ambos temas. La tarjeta conserva la instrucción de BMW. Queda validar la coincidencia durante guiado en la unidad. [Método y límites](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-la-próxima-maniobra).

## Rótulos independientes de la prioridad de las teselas · rama local

- El orden de las teselas cambiaba al variar el encuadre aunque la cobertura fuese la misma. Los rótulos mantienen su selección durante esos cambios, con la cartografía y las consultas de dibujo en el orden anterior. La regresión reproduce un cambio de prioridad y el paso posterior a otra zona.
- En Benimaclet el p95 de preparación geográfica bajó de 6,92 a 0,20 ms en el PC. Coincidieron textos, posiciones y giro en 966 poses de seis escenas. El cotejo rasterizado y la segunda medición de València 3D quedan registrados con sus límites. [Resultados](MAP_RENDERING_QUALITY_TRACKER.md#prioridad-de-lectura-y-estabilidad-de-los-rótulos).

## Reutilización de calles y nombres al mover el mapa principal · rama local

- El navegador principal conserva la selección de teselas cuando los identificadores y su orden coinciden. Así evita volver a agrupar geometría y resolver nombres en los movimientos de cámara que conservan la cobertura. La regresión incluye el cambio de zona y la llegada de nuevos nombres.
- En seis escenas BMW, los 966 fotogramas de geometría y las consultas al lector coincidieron. En València 2D, el p95 de generación del mapa y preparación geográfica de rótulos bajó de 11,12 a 6,32 ms en el PC. [Mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-la-selección-de-teselas).

## Menos coste de dibujo en huellas de edificios · rama local

- El navegador principal comparte los vértices BMW de las huellas por tesela y calcula una vez su posición en cada fotograma. En Alicante 3D, el p95 de generación de órdenes del mapa bajó de 22,04 a 15,98 ms en PC. Las 945 secuencias de órdenes coincidieron con las de la referencia.
- Pasaron las 791 pruebas, la comprobación de carga con Node 8.16.2 y el cotejo del paquete local. Queda medir la presentación en la unidad. [Método y resultados](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-la-proyección-de-huellas).

## Playas, calas y miradores en el mapa principal · rama local

- Los nombres explícitos en los registros de interés general de BMW permiten mostrar una sombrilla junto a la costa y unos prismáticos en los miradores. Se conservaron los anclajes BMW y se comprobaron el filtro, la ficha de Punta del Raset y las vistas de Santa Cruz y Baladrar. [Cotejo](MAP_RENDERING_QUALITY_TRACKER.md#puntos-costeros-y-panorámicos).

## Puntos de interés de recintos comerciales · rama local

- La categoría 17020 del NDS incluye tiendas y entradas. El lector selecciona los padres de la relación 0 y reserva un cupo propio. Los alias cercanos se consolidan y el marcador conserva su anclaje al esquivar otros iconos. En el replay de Bonaire se abre la ficha local del centro con cargadores y aparcamientos visibles.
- El ELF final pasó las lecturas con cartografía real y dos variantes de esquema bajo QEMU Linux. Queda comprobar la cadencia y cobertura en la MGU. [Cotejo y medidas](MAP_RENDERING_QUALITY_TRACKER.md#puntos-de-interés-de-recintos-comerciales).

## Huellas de edificios comerciales en el mapa principal · rama local

- Se verificó la clase BMD `0x05` en 29 superficies de nivel 15. El mapa dibuja sus huellas al acercar y mantiene la prioridad de las huellas ordinarias y el terreno. Se comprobó la incorporación de una clase recibida tras otra y el resultado en Bonaire, Nuevo Centro, Thader y Nueva Condomina. [Evidencia y medidas](MAP_RENDERING_QUALITY_TRACKER.md#huellas-de-edificios-comerciales).

## Aparición gradual de la vegetación del navegador principal · rama local

- Los parques y bosques usaban opacidad completa desde el primer dibujo de la tesela. El mapa principal regula la opacidad según el área y la perspectiva, y agrupa las tiras contiguas del mismo tipo y nivel. Se añadió una regresión con un jardín dividido entre teselas. [Método y comprobaciones](MAP_RENDERING_QUALITY_TRACKER.md#aparición-progresiva-de-parques-y-bosques).

## Arenales costeros en el mapa principal · rama local

- La clase BMW `0x88` coincide con playas como la Malvarrosa, el Postiguet y Les Bovetes. La arena se distingue del suelo general y del azul del agua en los dos temas. Se compararon las tres localizaciones en el PC. [Evidencia y medidas](MAP_RENDERING_QUALITY_TRACKER.md#playas-y-dunas).

## Equipamientos urbanos en el mapa principal · rama local

- Se asignaron colores de día y noche a los contornos BMW de hospitales, campus universitarios, cementerios, recintos deportivos y parques de fauna. Los puntos NDS y las referencias oficiales se cotejaron por recinto. Las capas aparecen debajo de vías y símbolos en el navegador principal. [Cotejo](MAP_RENDERING_QUALITY_TRACKER.md#equipamientos-urbanos).

## Zonas de actividad y recintos comerciales en el mapa principal · rama local

- Se contrastaron superficies BMW de nivel 13 con CORINE 2018 en seis zonas. La clase `0x38` coincide entre un 59,6 % y un 87,0 % con polígonos industriales o comerciales. La clase `0x06` identifica recintos comerciales como Bonaire y Nueva Condomina. En Vara de Quart se cotejaron los usos con SIOSE de alta resolución.
- Las dos clases tienen su propio color de día y de noche en el mapa principal. Se compararon las capturas en ocho escenas y se midió el coste de preparación de dibujo. El auxiliar mantiene el límite de vértices y el cuadro conserva las capas anteriores. Queda medir en la MGU. [Resultados y fuentes](MAP_RENDERING_QUALITY_TRACKER.md#zonas-de-actividad-y-recintos-comerciales).

## Accesos de menor jerarquía en el mapa principal · rama local

- Se distinguió la clase 7 de BMW de las vías de servicio de clase 6. El cotejo en seis ventanas del BTN encontró la clase 7 en 1.141 de 1.495 caminos, 457 de 776 tramos peatonales y 380 de 14.349 tramos aptos para vehículos. Se utiliza como jerarquía de dibujo de accesos menores.
- En el mapa principal, el trazo fino aparece progresivamente a partir de zoom 17. El jardín del Turia conserva el detalle al acercar y los caminos dejan de competir con los puentes y las vías principales. Pasaron 786 pruebas y la comprobación de carga con Node 8.16.2. Queda validar la lectura en la MGU. [Capturas y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#accesos-de-menor-jerarquía).

## Nombres de vías que pertenecen a la tesela vecina · rama local

- El índice de vecinas del bloque topológico `0x001` identifica, desde cero, la tesela propietaria de cada fragmento. Se contrastaron los atributos de los 219 enlaces referidos en tres teselas reales. El lector resuelve los nombres y los escudos después de enviar la geometría y agrupa los tramos bajo el identificador de nombre de BMW.
- En cinco capturas con la misma cartografía y el mismo encuadre se comprobó la colocación. En la perspectiva cercana a la frontera reaparece el rótulo de la calle Vergara. El ELF final leyó las dos capas de nombres esperadas bajo QEMU Linux. Pasaron 785 pruebas y la comprobación de carga con Node 8.16.2. Quedan la lectura entre miembros cartográficos distintos y la estabilidad al mover el mapa del i4. [Cotejo y medidas](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-la-tesela-propietaria).

## Calles en el borde de las teselas del navegador principal · rama local

- La geometría ordinaria deja vacío un grupo de enlaces que BMW divide entre teselas. El lector ya dibuja cada fragmento de la geometría extendida en su propia tesela, con sus curvas, clase y estructura. En el límite de las dos teselas de València, los 49 extremos coinciden exactamente a ambos lados.
- En PC se compararon planta y perspectiva de día y de noche. Se conserva el callejero ordinario si falla el bloque extendido. Pasaron 784 pruebas y se comprobó el decodificador con Node 8.16.2. Queda probar el paso de una ventana a otra en la MGU. [Cotejo y medidas](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-en-el-borde-de-las-teselas).

## Nombres del callejero complementario del navegador principal · rama local

- El lector une las referencias de nombre y escudo de `nameAttributeLayer` al identificador estable de cada enlace BMW. Coinciden 6.959 de 6.965 comprobaciones nominales del índice de cruces. La geometría se publica primero y permanece visible si faltan referencias legibles o se descarta una respuesta antigua.
- El dibujo aprovecha tramos contiguos del mismo nombre, clase y altura para la colocación de rótulos. Las capturas equivalentes en Ciutat Vella muestran diez rótulos nuevos en 2D cercano y catorce en 3D cercano, en ambos temas. La perspectiva abierta conserva los nueve de la referencia. Se verificaron Node 8.16.2, 783 pruebas del emulador y dos lecturas del ELF final bajo QEMU Linux. Queda la validación en la MGU. [Cotejo y capturas](MAP_RENDERING_QUALITY_TRACKER.md#rótulos-bmw-del-callejero-complementario).

## Callejero complementario del navegador principal · rama local

- El mapa principal ya usa los puntos de forma y las clases de las teselas de guiado BMW para completar huecos de BMD. El trabajador envía la geometría adicional tras el primer dibujo y verifica coincidencia de traza y altura para conservar las calzadas paralelas y los cruces a distinto nivel.
- Inspeccionadas capturas del renderizador local en València en planta y perspectiva, de día y de noche. Las dos teselas reales se leyeron con el ELF x86-64 bajo QEMU. El replay en el PC registró más comandos y mayor tiempo de dibujo en la escena 3D densa. Queda medir ese coste en el i4 y resolver los bordes entre teselas y los nombres del callejero adicional. [Capturas, comparación y medidas](MAP_RENDERING_QUALITY_TRACKER.md#calles-ausentes-de-la-capa-de-dibujo-en-ciutat-vella).

## Geometría auxiliar de guiado BMW · rama local

- La consulta 25 del motor lee la geometría de `routingAuxTileTable`. La tabla de rangos de la tesela principal asocia los identificadores de los cruces con los registros de forma. La sonda recompone 8.214 tramos con extremos locales y recupera 5.512 puntos de forma de las dos teselas de València.
- La comparación gráfica de Ciutat Vella muestra calles ausentes en BMD. La cobertura de ejes municipales a 6 m pasa del 10,9 % al 94,0 % en esa ventana de diagnóstico. Sigue pendiente integrar el dibujo con las clases y las uniones entre teselas. [Medición y alcance](MAP_RENDERING_QUALITY_TRACKER.md#calles-ausentes-de-la-capa-de-dibujo-en-ciutat-vella).

## Topología de guiado BMW para el navegador principal · rama local

- El centro de València carece de ejes viales en parte de las teselas de dibujo disponibles. La sonda local recupera 8.368 enlaces base de las dos teselas de guiado de la escena. Los 108 cruces del índice BMW de la ventana coinciden exactamente con las coordenadas decodificadas.
- Se revisaron las 9.861 teselas de nivel 13 del miembro E19 y se comprobó el rechazo de cabeceras truncadas. La geometría intermedia de curvas y rotondas sigue pendiente de validar antes de conectar esta fuente al dibujo. [Cotejo y reproducción](MAP_RENDERING_QUALITY_TRACKER.md#calles-ausentes-de-la-capa-de-dibujo-en-ciutat-vella).

## Huellas de edificios BMW en el navegador principal · rama local

- El vacío del centro de València ya existía en el grupo de líneas leído. Las teselas BMW de nivel 15 sí contienen huellas 0x01. En la muestra, el 94 % del trazado municipal de fachadas está a menos de 3 m de su borde.
- Se muestran las huellas al acercar el mapa principal, bajo las vías y con prioridad de envío inferior al terreno. La vista recupera las manzanas. Pasaron 778 pruebas del emulador y la comprobación de carga con Node 8.16.2. Siguen pendientes los ejes viales que faltan y el coste en el i4. [Cotejo y medidas](MAP_RENDERING_QUALITY_TRACKER.md#huellas-de-edificios-bmd-en-el-centro-de-valència).

## Reutilización de rótulos del mapa principal · rama local

- El panel recalculaba las posiciones de los rótulos al repintar la misma cámara. Se reutilizan las posiciones mientras coinciden encuadre, datos BMW, guiado y obstáculos. Los cambios de tema repintan el texto con su nueva paleta.
- Al mover la cámara se reaprovechan las medidas de texto por objeto BMW. En el replay con Node 8.16.2 bajaron de 74.053 a 1.341 en movimiento, y se obtuvieron 24 comparaciones de píxeles idénticas. Pasaron 776 pruebas del emulador y la comprobación de carga con Node 8.16.2. [Mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-la-colocación-y-las-medidas-de-los-rótulos).

## Fundido de rótulos al cambiar de escala · rama local

- El zoom cerca de un umbral hacía desaparecer de golpe el texto y podía cambiar la consulta de nombres a solo escudos. La retención del rótulo y la lectura BMW comparten una banda de 0,18 niveles. El dibujo atenúa el texto progresivamente en esa banda.
- Se reprodujeron ambos fallos y se compararon 540 poses con datos BMW de Lorca, Dénia y València. Hubo 337 entradas y salidas de rótulos locales antes y 205 después. Pasaron 773 pruebas del emulador y la carga con Node 8.16.2. [Mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#estabilidad-de-rótulos-al-cruzar-el-umbral-de-zoom).

## Nombres dentro de superficies del mapa principal · 0.2.84

- Vincula el anclaje del nombre con una superficie de la cartografía BMW. Une las tiras de
  la misma geometría para buscar espacio interior y evita el trazado y las zonas ocupadas.
- La vista mantiene el nombre del Parque de Orriols e incorpora el del Mar Menor, l’Albufera
  y Sierra Espuña en las capturas regionales. [Fuentes y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#rótulos-dentro-de-parques-y-masas-de-agua).

## Identidad de calles y escudos de vías largas · 0.2.84

- El nombre de una calle utiliza el identificador de BMW, su referencia o la continuidad
  por un extremo compartido al detectar duplicados. Una carretera larga puede mostrar
  varios escudos con un intervalo mínimo dependiente del zoom.
- Las muestras de Lorca, Elx y Cartagena conservaron al menos 320 px de separación
  en 360 poses de prueba a escala regional. [Evidencia, mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#identidad-del-nombre-y-repetición-de-escudos).

## Densidad local de nombres de calles y escudos · 0.2.84

- El mapa principal sustituye los topes globales por una reserva de espacio que evita concentrar
  nombres en un mismo sector. Los intentos de colocación de vías largas aprovechan también sus
  extremos visibles.
- El simulador verifica que un sector saturado no agota el espacio del resto y que los escudos
  duplicados siguen separados. [Comparación en tres ciudades y límites](MAP_RENDERING_QUALITY_TRACKER.md#densidad-por-espacio-disponible).

## Estabilidad de nombres durante los giros · 0.2.84

- El giro vertical podía desplazar el rótulo al lado contrario y un tramo recto nuevo podía sustituir un tramo curvo válido. Se conserva el lado y el tramo cuando hay espacio y se prueban desplazamientos cortos al acercarse al borde.
- Tres regresiones específicas, 764 pruebas en total y carga en Node 8.16.2. El mismo replay bajó de 22 a 6 saltos visibles de más de 25 px en 720 poses. [Mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#conservación-del-lado-y-del-tramo-del-nombre).

## Nombres de calles en curvas suaves · 0.2.84

- El nombre se perdía cuando ningún fragmento recto era lo bastante largo. El mapa principal busca un tramo continuo con curvatura acotada y conserva las comprobaciones de colisiones. El texto con halo se reutiliza al cambiar el rumbo.
- Verificación con la regresión de curva suave y giro cerrado, una secuencia de 240 poses por ciudad en Lorca, Dénia y València y capturas emparejadas. [Mediciones y límites](MAP_RENDERING_QUALITY_TRACKER.md#nombres-sobre-curvas-suaves).

## Menos triángulos fuera del mapa principal · 0.2.84

- El Renderer recibía triángulos fuera del panel cuando la tira de terreno completa lo intersectaba. Se conserva el formato y el orden de dibujo y se descarta cada triángulo que quede por completo fuera de un mismo borde.
- Nueve trayectorias sobre cartografía BMW en el PC redujeron el volumen de comandos. Las 18 comparaciones de píxeles dentro del panel fueron idénticas. [Cifras por escena y límites de la prueba](MAP_RENDERING_QUALITY_TRACKER.md#recorte-del-terreno-antes-de-enviarlo-al-renderer).
- Suite aislada 761/761 y carga con Node 8.16.2. Durante el replay paralelo, la prueba de persistencia de ajustes agotó su plazo. Pasó en la suite aislada. Queda medir composición en el i4.

## Precarga del mapa y actualización del servicio · 0.2.83

- El simulador reproducía el arranque en frío al elegir BMW desde Android Auto con una lectura GPS válida. La precarga solo se llamaba con BMW seleccionado y BMWLauncher oculto. El latido de fondo reutiliza ahora la misma instancia para preparar la cartografía mientras se ve Android Auto o iDrive. Con la tesela recibida antes del cambio, el primer cuadro de BMW dibuja el terreno. La lectura sigue dependiendo de disponer de posición y cobertura cartográfica.
- El manifiesto de javi-carlab solicita reiniciar solo javi-carlab.service. El empaquetador de Store conserva esa orden y el instalador oficial la aplica cuando el servicio ya está registrado y cargado en recmgr. La app OAP se actualiza en caliente si MainApp-21 acepta la instalación in situ. Una unidad donde el instalador deba encolar la app o que todavía tenga pendiente un componente de arranque puede seguir requiriendo reiniciar iDrive.
- 760 pruebas del simulador, comprobación con Node 8.16.2 y cinco componentes reprocesados con Store. El mapa conserva las etiquetas de calle al cambiar el encuadre, con medición junto a la [evidencia cartográfica](MAP_RENDERING_QUALITY_TRACKER.md). Queda comprobar en el i4 que cambian la versión de la app y el PID de javi-carlab sin cambiar el inicio de la unidad.

## Mapa principal con capas BMW locales · 0.2.82

- La versión añade jerarquía vial, nombres y escudos, superficies de uso del suelo, cauces, ferrocarril y puntos de interés con ficha local. Distingue puentes y túneles con los atributos confirmados en BMD. El seguimiento y el trazado se dibujan en el mapa principal con cámara continua. El lector compartido conserva la ruta de datos del cuadro.
- El simulador y las muestras locales comprueban estética, colisiones, proyección, filtros y conservación de la geometría. [Mediciones y fuentes de cada capa](MAP_RENDERING_QUALITY_TRACKER.md).
- Pendiente en MGU: comprobar continuidad y cadencia de presentación, detalle con la versión cartográfica instalada, y recepción de tráfico BMW durante guiado.

## Jardines urbanos del mapa principal · 0.2.81

- La clase BMD `0x51` de Europe JOY 2026-4 coincide con grandes parques y jardines del [inventario de València](https://opendata.vlci.valencia.es/es/dataset/espais-verds-espacios-verdes). En el nivel 13 cubre el 89,1 % del Jardín del Turia y el 95,2 % de Cabecera. En Cartagena, las superficies municipales de jardín cotejadas carecen de un polígono equivalente en las teselas disponibles. No se infiere su contorno a partir de un POI.
- El mapa principal dibuja los parques de esta clase con un verde propio, sobre el tejido urbano y por debajo del agua y de las vías. Se reutiliza el canal de cobertura del mapa central. El cuadro mantiene sus clases y sus peticiones.
- Contraste con teselas BMW de València en el emulador y regresiones de decodificación y paleta en ambos temas. Pendiente comprobar la cobertura de cada mapa instalado en el i4. Para volver atrás, instala la app y el motor de la [0.2.80](https://github.com/javimagro/carlauncher/releases/tag/v0.2.80).

## Vegetación, agua y POI del mapa principal · 0.2.80

- El lector BMD ignoraba todas las superficies salvo tierra, tejido urbano y agua. El panel principal pide también la clase `0x82`, contrastada con las zonas arboladas de la muestra de Lorca. El cuadro conserva su petición anterior. El verde de las masas arboladas se separa del terreno natural y el agua gana saturación en los dos temas. No se asigna una clase a los jardines urbanos pequeños sin cotejar su geometría.
- Antes los POI del mapa dependían de resultados de una búsqueda manual. Ahora la vista de calle consulta en segundo plano aparcamientos, cargadores, gasolineras y las categorías visibles que anuncie el servicio BMW. Dibuja únicamente coordenadas válidas y el toque abre la ficha con el destino devuelto por BMW. El buscador y el guiado conservan sus propios estados y sesiones.
- Regresiones de búsqueda aislada, cierre de sesión, respuesta tardía, toque y clases de superficie. Capturas con la costa de Cartagena y la vegetación de Lorca de BMW/NDS. El servicio de POI se comprobó con transporte simulado. Falta verificar las categorías, densidad y permisos efectivos en el i4. Para volver atrás, instala la app y el motor de la [0.2.79](https://github.com/javimagro/carlauncher/releases/tag/v0.2.79).

## Contraste del mapa central · 0.2.79

- El mapa BMW principal separa mejor el agua azul, el terreno natural y el suelo urbano en los dos temas. Las calles conservan su jerarquía de grosores con bordes más definidos, y las vías principales se distinguen en tonos cálidos. El fundido de la vista 3D atenúa menos las vías lejanas.
- Comparación en PC con la misma cartografía BMW/NDS, cámara y posición en los dos temas. Regresiones del emulador para el dibujo y la jerarquía vial. Pendiente comprobar la lectura con el brillo real de la pantalla del coche.

## Calibración del mapa central · 0.2.78

- Las fotografías 59989, 59998 y 59990 sitúan la flecha centrada en la tarjeta, al 75–77 % de la altura del mapa. La captura ampliada desplaza el encuadre lateralmente. El ajuste sobre ejes viales públicos de la captura ampliada estima 1,25 píxeles lógicos/m junto al coche, frente a 0,71 en 0.2.77. Al excluir vías del ajuste se obtienen 1,21–1,36 px/m. Véase [calibración](NAVEGACION-MGU21.md#calibración-del-mapa-central-0278).
- Se adapta el zoom de calle a 17,2, la proyección 3D a 71° y el anclaje al 76,5 % de la altura. La flecha en perspectiva es más baja y conserva un sombreado corto, sin aro. Se reutilizan la interpolación, la paleta y la lectura BMW/NDS. Se conserva el encuadre en planta del itinerario y el perfil del cuadro.
- Regresiones del emulador para escala, anclaje, flecha, arrastre y caché del trazado, más capturas normal y alta con una muestra BMW real de otra zona. Pendiente cotejar BMWLauncher y BMW Maps en el i4 sobre las mismas calles y verificar el ajuste en movimiento. Para volver atrás, instala la app y el motor de la [0.2.77](https://github.com/javimagro/carlauncher/releases/tag/v0.2.77).

## Estabilidad, cámara y navegación · 0.2.77

- El gesto nativo de climatización invalida las lecturas Hmi8 iniciadas antes del gesto. Se conserva la combinación de renderizadores parcheada y se verifica su contrato por capacidad, no por el número de Store.
- El cuadro inicializa la imagen completa al anunciarse o reconectar y conserva su composición en los cambios de escena. Se usa la edad original de la posición, incluido UTC de GNSS cuando es válido. El seguimiento interpola la traslación. El cuadro aplica la curva de Carlinkit y limita las escrituras animadas al ritmo de 6 FPS que anuncia su capa.
- El puente OAP confirma aceptación, rechazo o cancelación de cada operación. La consulta del resumen respeta el plazo de cálculo incluso si el getter queda pendiente. Una suscripción opcional de ruta tardía se retira al expirar y no retiene el resultado del cálculo. El arranque del mapa usa el centro de su panel. Se separan grosores de vías y las zonas de toque comparten geometría con los POI dibujados.
- Base, hashes, disociación zoom OEM/Carlinkit, recorrido del fallo, pruebas, mediciones y protocolo de verificación del i4 en [Estabilidad MGU21](ESTABILIDAD-MGU21.md). Se mantiene pendiente un proveedor autorizado de trazado previo y la calibración OEM en el coche.

## Encuadre de Android Auto, mando y continuidad del cuadro · 0.2.76

- El aviso de entrada reservaba 32 px y recalculaba el vídeo tanto al arrancar como al oscilar `inputReady`. La proyección conserva el mismo encuadre. La disponibilidad sigue limitando el toque.
- Cuando faltaba la primera posición FrontCCU, el filtro podía dejar pasar el primer giro a Hmi8. El OAP anuncia la suscripción activa aunque todavía no haya una posición. Se conserva el vencimiento de 700 ms y se retira la captura al perder el socket. El modo selectivo se activa solo con tres imágenes consecutivas de una lista reconocida y entrada de AA disponible. Una imagen que deja de coincidir devuelve el giro y la pulsación a las tarjetas.
- El mapa del cuadro gana 40 px por abajo. La capa de 1320 × 712 cabe en el límite de altura de 720 px de Cluster renderer 0.8.13. Si el lector reemplaza sus teselas antes de completar la nueva ventana, el compositor puede dibujar las últimas calles útiles dentro de la vista actual. La renovación de foco usa su propia cadencia de 500 ms, con las mismas condiciones de visibilidad y cesión a iDrive.
- Se verifican encuadre y toque en ambos perfiles, alta del mando sin primer giro, cierre de lista, continuidad ante pérdida de teselas, fundido inferior y renovación de foco con `node --test emulator/split/*.test.js`. La causa de la desaparición periódica observada en el i4 queda pendiente de confirmar allí con los estados del renderer. Para volver atrás, instala la app y el motor de la [0.2.75](https://github.com/javimagro/carlauncher/releases/tag/v0.2.75).

## 2026-12-07 · Ficha lateral y movimiento de paneles

- La ficha de un marcador sustituye al itinerario y la flecha Atrás restaura su enfoque, cámara y foco. La ficha se desliza desde la izquierda mientras el itinerario se desvanece. Al volver se invierte la transición.
- Los diálogos de Ajustes y Cargadores entran hacia la derecha y salen hacia la izquierda. Los paneles de navegación se funden. El cartel de radar se desliza hacia abajo al aparecer y hacia arriba al retirarse. Las animaciones usan órdenes del renderer y se limpian al ocultar la vista.
- Pruebas de entrada y salida, sentido de deslizamiento, hueco de la ficha y cámara restaurada. Capturas del simulador para ambas alturas. Para volver a la posición anterior de la ficha, reinstala la app y el motor de la [0.2.74](https://github.com/javimagro/carlauncher/releases/tag/v0.2.74). Fluidez física del i4 pendiente.

## 2026-12-07 · Fichas de puntos del itinerario

- Comparado el flujo de Carlinkit en la revisión 788be1ca. Un toque en una fila del itinerario encuadra el punto sin abrir la ficha. Tocar el marcador abre los detalles sobre el mapa y conserva el itinerario. Se puede cerrar la ficha o recuperar la vista general. En un guiado iniciado por BMWLauncher se conserva el origen conocido.
- La ficha conserva el identificador de POI de BMW para consultar cualquier categoría. Muestra los datos marcados como visibles y las imágenes HTTPS facilitadas en el campo de fotos. Usa el auxiliar de imágenes existente. Cerrar, cambiar de punto o perder la vista cancela la espera y evita sustituir la ficha actual por una respuesta vieja. Para una dirección o un origen sin POI asociado se muestran las coordenadas.
- Se verifica en simulador la diferencia entre tocar fila y marcador, conservación de ruta, respuestas tardías y cancelación de imágenes. Queda probar en el i4 qué campos devuelve BMW. Para volver al comportamiento anterior, reinstala la app y el motor de la [0.2.73](https://github.com/javimagro/carlauncher/releases/tag/v0.2.73).

## 2026-12-07 · Perfil intermedio de Android Auto y ensayo del trazado previo

- La 0.2.71 y la 0.2.72 comparten el mismo perfil MAIN. El puente 1.0.8 usa una ventana intermedia entre los dos perfiles distintos más recientes, de 1340 × 660 en pantalla de 520 px y 1312 × 712 en la de 572 px. Se conserva el flujo 1920 × 1080 y el recorte exacto de imagen y toque. El perfil se activa al cargar el puente actualizado. La ubicación de la barra la decide el teléfono y queda por confirmar en el i4.
- El trazado previo tiene entrada validada y pruebas de sesión en el simulador. Se ha corregido el dibujo del borde blanco que podía tapar el tramo azul en rutas con muchos puntos. Sigue pendiente validar la consulta interna de puntos en la unidad. [Contrato y límites de la vista previa](NAVEGACION-MGU21.md#trazado-antes-de-iniciar-el-guiado--0273).
- Los ensayos locales comprueban encuadre y toque en ambas alturas con `node --test emulator/split/*.test.js`, capturas con `node tools/Previsualizar-Navegacion.js` y la compilación del puente con NDK 28.2, sysroot GNU y Zig 0.14.1. Para volver al perfil anterior, reinstala la app, el motor y el puente de la [0.2.72](https://github.com/javimagro/carlauncher/releases/tag/v0.2.72).

## 2026-12-06 · Itinerario BMW y cálculo local de paradas

- Comparado el panel de ruta de CarLauncher Android y contrastados con el catálogo MGU21 los contratos de búsqueda por ruta, posición lateral, información de tramos y modificación de guiado. Se integra un planificador con sesiones propias y una vista dividida con selección de puntos. El exportador del firmware exige guiado activo para entregar el trazado.
- El simulador cubre compatibilidad, potencia y operador, coste de desvío, insuficiencia de energía, batería fría, filtrado de resultados de otra sesión, cierre y confirmación de una ruta alternativa. Prueba en el i4 pendiente. [Detalle y límites](NAVEGACION-MGU21.md#itinerario-y-propuestas-de-carga-locales--0272).

## 2026-12-06 · Estela del indicador de carga BMW

- La estela crece de 1,6 a 8,4 px con una curva suave y un remate redondeado del mismo grosor. El color y la transparencia se interpolan por vértice, de modo que no hay un salto al unirse a la cabeza. La prueba comprueba la progresión y el final de la animación al aparecer el mapa.
- Pasaron 710 pruebas con `node --test emulator/split/*.test.js` y la carga del módulo en Node 8.16.2. Se capturó en PC en los perfiles de 520 y 572 px. Para volver al indicador anterior, reinstala la app y el motor de la [0.2.70](https://github.com/javimagro/carlauncher/releases/tag/v0.2.70).

## 2026-12-06 · Encuadre del cuadro y controles del mapa BMW

- El mapa del cuadro llega al fundido inferior del widget. Las lecturas ganan 20 px hacia la izquierda y la lluvia dispone de una columna fuera del icono meteorológico. El fondo azul de potencia conserva el 70 % de opacidad y se compone por encima del fondo del mapa y de las lecturas, con el mismo tono a ambos lados de la unión.
- El mapa BMW muestra un aro giratorio con una estela mientras espera el GPS o dibuja el primer mapa. La animación cede al mapa y deja de pedir cuadros al ocultarse. La barra lateral alterna rumbo 3D, rumbo 2D y norte 3D. Desaparecen los botones de vista, Aparcamientos y Datos del mapa. Datos sigue en el selector de pantalla y Centrar aparece tras mover el mapa o usar el zoom manual.
- El marcador predeterminado del mapa central pasa a ser la misma flecha naranja del cuadro. El selector de estilo sigue respetando las preferencias previamente guardadas.
- El buscador y sus tres destinos ocupan 368 px. El micrófono y el acceso de la barra vertical usan el asistente existente. Se retira el botón de texto Asistente del mapa y el zoom pasa a dos círculos separados cerca del borde inferior. Las sugerencias conservan los pesos y el umbral de refresco de CarLauncher Android. Elegir un destino prepara la ruta y espera a Iniciar. La captura de voz real depende de la entrada configurada en la MGU.
- Los botones y paneles del mapa usan un degradado corto y sombra en ambos temas. Las acciones conservan sus áreas de toque y los controles deshabilitados mantienen un fondo plano.
- Se revisó el cálculo con destino único. BMWLauncher ya solicita `eRoutesOn` en la sesión de Routing. La prueba registrada del i4 devolvió `NO_EROUTE` con cero estaciones y la provisión eRoute deshabilitada. [Prueba del cálculo y la provisión](NAVEGACION-MGU21.md#cálculo-nativo-en-una-sesión-nueva--15-11-2026).
- Pasaron 710 pruebas con `node --test emulator/split/*.test.js` y la carga de los módulos cambiados con Node 8.16.2. Se capturaron el cuadro con cartografía real de Lorca y la espera del mapa en los perfiles de 520 y 572 px. Queda la prueba en la MGU. Para volver atrás, reinstala la app y el motor de la [0.2.69](https://github.com/javimagro/carlauncher/releases/tag/v0.2.69).

## 2026-12-06 · Jerarquía de vías en los dos mapas

- El lector BMD agrupaba todas las vías del tipo 1 como `linked`. En el mapa central y en el cuadro compartían un solo grosor. Ahora se lee la jerarquía de la palabra de atributos tanto si viene directamente en el tramo como si se referencia por índice. Cada vista pinta cinco grosores, de los accesos locales a las autopistas, y conserva un estilo base para valores no reconocidos.
- En la captura del cuadro parado en Lorca, una tesela de detalle contenía una línea auxiliar y ocultaba las calles de la tesela base. Ambos mapas conservan esas líneas y buscan el callejero en la tesela superior cuando falte en el nivel de detalle.
- Se contrastaron la distribución por nivel y la geometría con teselas de Europe JOY 2026-4 de Lorca y Cartagena. Se capturaron el cuadro y el panel central de PC, este último en ambos temas. Pasaron 709 pruebas con `node --test emulator/split/*.test.js` y la carga de los cuatro módulos modificados con Node 8.16.2. Las regresiones verifican las dos codificaciones, la propagación por el auxiliar, el orden de grosores al mismo nivel de zoom y la conservación del callejero con líneas auxiliares. Queda probar el resultado en el i4. Para volver atrás, reinstala la app y el motor de la [0.2.68](https://github.com/javimagro/carlauncher/releases/tag/v0.2.68).

## 2026-12-06 · Objetos urbanos y relieve de Europe JOY

- La vista central podía dibujar las superficies BMD, pero no leía los objetos con volumen. Ahora consulta el árbol espacial del miembro regional bajo demanda. Cada hoja selecciona los grupos visibles de un cuerpo y el mapa dibuja sus cubiertas y fachadas. Conserva el primer fotograma de calles sin esperarlos. La vista cenital y el cuadro conservan el mapa plano.
- El lector se compiló con el NDK 28.2, avisos como errores para el fuente propio, ELF x86-64 y GLIBC hasta 2.14. SHA-256 `e8fc07d8aa1b9adbe309ff522d60558192b15b50468be6cad520e6327a552ffe`. En Linux bajo QEMU leyó una tesela BMD, 5.846 bytes de árboles espaciales, 58.696 del cuerpo seleccionado, 114 del catálogo DTM y 2.203 de relieve, incluidas las cabeceras IPC.
- En Windows se verificó la carga con Node 8.16.2. La prueba de extremo a extremo pintó dos grupos de Lorca y uno de Praga sobre una base de calles sintética. Para 2.568 caras visibles de Praga, la preparación de órdenes en PC dio p50 de 3,14 ms y p95 de 4,02 ms en 200 repeticiones. La misma llamada con la capa vacía dio p95 de 0,008 ms. Estas cifras excluyen la reproducción por la GPU.
- Se descargó y verificó el miembro DTM de Europe JOY. La capa de relieve difumina las pendientes reales entre vértices, se carga en paralelo con los edificios y conserva calles y ruta legibles. Se contrastaron 525 teselas de siete zonas y se verificó la escena completa en el emulador con el Teide. [Contrato y datos verificados](NAVEGACION-MGU21.md#relieve-de-europe-joy-en-0268).
- Sigue pendiente medir cobertura y rendimiento en el i4. Para revertir, reinstala la app y el motor de la [0.2.67](https://github.com/javimagro/carlauncher/releases/tag/v0.2.67).

## 2026-12-06 · Acabado del mapa central y primera malla NDS

- El mapa central usa terreno neutro, agua azul y una bruma más clara de día. En perspectiva, el grosor de las calles sigue la profundidad de cámara, con límites para que las del fondo sigan siendo legibles. La vista cenital y el mapa plano del cuadro conservan su proyección y grosor.
- En el laboratorio se reconstruyeron 3.909 triángulos de siete grupos de un cuerpo de Europe JOY. Se comprobó el final del flujo y que cada índice referenciaba un vértice válido. Un grupo de 845 triángulos se dibujó con luz y sombra en un visor aislado. [Formato observado y pendientes](NAVEGACION-MGU21.md#ensayo-local-de-mallas-3d).
- Pasaron 701 pruebas con `node --test emulator/split/*.test.js` y la carga de los tres módulos modificados con Node 8.16.2. Se capturó el mapa central en PC en ambos temas sobre la cartografía local de muestra. El 3D del ensayo aún no se incluye en el mapa instalado y la prueba en la MGU sigue pendiente.

## 2026-12-06 · Cámara, detalle del cuadro y POI BMW

- Si el primer GPS precedía a la velocidad, el cuadro pedía nivel 11 a zoom 13,5. Con el mismo punto de muestra local y sin esa lectura de velocidad, ahora pide nivel 15 a zoom 16,5. Al detenerse acelera el retorno a escala de calle sin aplicar el salto en un solo fotograma. La rotación interpola el arco más corto en 720 ms y el cuadro solicita cuadros intermedios cada 95 ms mientras dura el cambio.
- Si una tesela dependía de dos miembros regionales y uno fallaba, el lector omitía ambas partes. Ahora pinta la parte recibida y reintenta la lectura. Cuando llega la versión completa, incorpora las calles pendientes. Se verificaron tanto la recuperación como la retirada de una respuesta obsoleta en el emulador.
- La pantalla central guarda rumbo 3D, rumbo 2D o norte arriba en BMWLauncher. El autozoom usa velocidad y tolerancia de 4 km/h. Un ajuste manual dura hasta pulsar Centrar. Se reutilizan las sesiones de POI para aparcamientos y se dibuja la calle comunicada por BMW durante el guiado.
- El contrato se contrastó con el catálogo de la MGU21 y se inspeccionó la pantalla central en ambos temas y tamaños con cartografía real de muestra de Malta y POI simulados. La copia NDS de objetos 3D se contrastó mediante CRC y SQLite. REA identificó el ELF, su proveedor profundo no estaba disponible y se contrastaron símbolos, consultas y referencias con LLVM y Capstone. [Capas, contratos y límites](NAVEGACION-MGU21.md#capas-y-cámara-observadas-en-bmw-maps)
- Las pruebas de emulador no miden el encuadre, la cobertura de calles, los POI vivos ni la fluidez en el i4. Queda validar los edificios y la geometría elevada. Para volver atrás, reinstala la app y el motor de la [0.2.65](https://github.com/javimagro/carlauncher/releases/tag/v0.2.65).

## 2026-12-06 · Continuidad de Android Auto y mapa BMW

- En el emulador, una respuesta de contexto incompleta cerraba el vídeo aunque el siguiente sondeo siguiera en AA. Una página nativa breve de climatización también cerraba la proyección y obligaba a abrir MAIN de nuevo. Se reconsulta durante un máximo de 650 ms ante contexto incompleto o transición en el applet AA. La cámara y el clima conservan el vídeo hasta ocho segundos, con el mando y el toque retirados. La entrada se recupera con el contexto y la capa confirmados. Un cambio a otro menú cede el foco.
- El orden de los avisos STATE y CLOSED podía descartar prematuramente la proyección. La regresión invierte ambos eventos y simula que la cámara se retira antes de que el renderer marque la capa visible. El cuadro renueva el foco si solo se tapa la pantalla central. La última evidencia de velocidad cero mantiene la posición durante una interrupción de GPS acotada a dos minutos, incluso si también falta la siguiente lectura de velocidad.
- El mapa central usa una perspectiva más baja y zoom interpolado de 440 ms. Durante la transición se solicitan teselas para el encuadre más amplio. Los cargadores elevados requieren coordenadas resueltas por BMW. El indicador propio del coche marca la vista trasera. Se revisó el mapa de día y noche con cartografía real de muestra de Malta y ambos formatos de pantalla en PC.
- NavigationBasic publica una escena RAMSES propia a una capa IVI. El ensayo del mapa original todavía no produjo una imagen cartográfica. El lector local BMD de esta versión dibuja vías y superficies. Calle actual, parkings y edificios necesitan fuentes adicionales verificadas. [Evidencia de mapa nativo](MAPA-ENSAYO-LOCAL.md) · [SDK de renderizado de BMW Car IT](https://github.com/bmwcarit/ramses-sdk/blob/main/doc/overview.md)
- El asistente conserva el mapa al detectar que falta el micrófono y da un aviso. SpeechSink pertenece al reconocedor nativo en la evidencia disponible. Falta validar una entrada de voz utilizable por BMWLauncher. [Diagnóstico de micrófono](ASISTENTE-MGU21.md#revisión-local-del-15-11-2026--micrófono-pendiente-y-salida-de-voz)
- Se integran las auditorías #87 y #88. El flujo de la barra inferior, la vuelta de cámara, la causa concreta del reinicio al dictar a Gemini y la continuidad del cuadro requieren repetición en el i4. Los cambios se verifican en PC con `node --test emulator/split/*.test.js` y el ZIP se compara con el commit publicado. Para revertir, reinstala la app y el motor de la [0.2.64](https://github.com/javimagro/carlauncher/releases/tag/v0.2.64).

## 2026-12-06 · Segunda auditoría MGU21 sobre 0.2.64

- El radar conserva dos regiones ya indexadas. En Windows y Node 8.16.2, las 240 muestras repetidas cerca del límite pasaron de 1.080 lecturas a cero tras calentar, con los mismos 30 avisos. Se retiró un filtro geométrico adicional al comprobar que no mejoraba el resultado de la caché.
- AA reserva espacio para el aviso de controles, el cuadro sigue el tema BMW con central oculta y los decodificadores de fotos se cancelan y se esperan al cambiar de consumidor. El asistente acota IPC y cuota, rechaza datos inválidos y mantiene el turno hasta terminar sus herramientas.
- Pasaron 690 pruebas con medición de cobertura y 76 en el subconjunto visual del perfil alto. Se comprobaron 149 JS con Node 8.16.2, nueve binarios ELF y los cinco componentes en el kit oficial de Store. [Informe, mediciones y capturas](AUDITORIA-PROFUNDA-MGU21-2026-12.md)

## 2026-12-06 · Auditoría MGU21 y BMWLauncher 0.2.64

- Desde la referencia `baa5011`, una sesión que pedía una imagen conservaba el atlas tras cerrar. Cinco ciclos retenían 39.523.225 bytes. El cierre libera el registro y la apertura de atlas es asíncrona y bajo demanda. La mediana del primer cuadro en seis aperturas calientes del banco en vacío pasó de 117,29 a 3,13 ms.
- Se corrigieron la entrada sin permiso de captura, el rearme durante la salida a iDrive, la selección heredada al recuperar el mando, la caducidad de telemetría futura y el tratamiento de localidad anterior. Se reprodujeron y corrigieron los cierres tardíos de POI, TDT y Noticias. La espera de AA se comprueba visible y oculta mientras se conserva la sesión de vídeo.
- `node --test emulator/split/*.test.js` pasó 683 pruebas en `8d7da2c`. `tools/Medir-Sesion.js`, `tools/Medir-Rendimiento.js`, `tools/Medir-Interaccion.js` y `tools/Medir-DibujoNavegacion.js` registran mediciones de PC. Se verificó con el kit oficial el enlace de 22 módulos OAP y el empaquetado de cinco componentes. Las tres variantes del indicador se probaron sobre NDS locales. [Informe completo, métricas, capturas y vuelta atrás](AUDITORIA-INTEGRAL-MGU21-2026-12.md)
- Siguen pendientes en hardware la franja completa de climatización, las cámaras y testigos originales, la exclusividad de Hmi8, el uso del sensor 6 por Maps, el micrófono, la audición de TDT y los tiempos de la GPU. El sensor 23 sigue en la PR de ensayo.

## 2026-12-05 · Navegación, cargadores, radares y consumo de memoria

- En la búsqueda libre, el receptor rechazaba la fase `configuration` que enviaba OAP. También se reprodujo una parada duplicada después de un fallo al calcular. El receptor admite la fase y el itinerario se actualiza al confirmar BMW el cálculo. Las respuestas tardías se comprueban contra la sesión y la identidad del POI.
- La lista de cargadores muestra los primeros dos datos publicados por BMW. La ficha admite hasta doce con paginación y recibe actualizaciones selectivas mediante una sesión propia. La llegada puede indicar conector y disponibilidad si BMW los entrega. [Contratos de navegación](NAVEGACION-MGU21.md)
- El catálogo y los dos sonidos de CarLauncher funcionan en el banco local en ambos modos. El cartel busca espacio dentro del mapa, se adapta al giro, a listas y al teclado y conserva la proyección completa del teléfono. Se comprobó un radar de semáforo a 158 m con el catálogo distribuido, además de cruces, carriles paralelos, sentido contrario, pérdida de GPS y respuesta tardía. [Detección y procedencia](RADARES-SERVICIOS-BMW.md)
- Cinco aperturas y cierres dejaban 39.523.225 bytes de atlas referenciados por el Renderer. Con liberación explícita quedaron 0 bytes de esas imágenes. Se libera también la caché de geometría central al ocultarla. La flecha se proyecta con base y cresta elevadas. Una ruta ya proyectada se reutiliza mientras se mantengan cámara, trazado, recorte y tema.
- Con Node 8.16.2 en Windows, ruta de 12.000 puntos y 200 dibujos tras calentamiento, se midieron p95 de 4,37 a 0,66 ms en el primer ensayo y de 18,67 a 0,98 ms al repetir al final. Los máximos del primero fueron 7,65 y 8,07 ms. `node tools/Medir-DibujoNavegacion.js RUTA_CHECKOUT` permite repetirlo sobre ambas revisiones. El escenario mide la preparación de comandos de una cámara estable.
- La suite completa pasó 655 pruebas sobre la base integrada `baa5011`. Se verificaron navegación, radio y telemetría contra el catálogo MGU21, los cinco componentes con el kit oficial de Store y el enlace OAP con un donante sintético. Para reproducir la inspección visual, ejecutar `node tools/Previsualizar-Navegacion.js` y repetir con `JAVI_DRIVEHUB_TALL=1` (34 escenarios por formato). En el receptor local de audio se recibieron 201.600 y 105.600 bytes de PCM estéreo a 48 kHz. El banco TDT con un fallo simulado observó 250 cuadros y PCM continuo tras abrir el receptor. Durante la apertura se descartaron 84.212 bytes.
- La comprobación en el i4 requiere contrastar la imagen de la superficie original de NavigationBasic en el panel central, la respuesta real de los POI, el sonido por altavoces y la latencia con el coche y el teléfono conectados. [Ensayos del mapa original](MAPA-ENSAYO-LOCAL.md)

## 2026-12-05 · Franja inferior y continuidad de Android Auto

- La protección del Renderer se aplica de extremo a extremo en la franja inferior de iDrive. Incluye la fila de separación si el gesto ya corresponde al HMI. El toque que pertenece a BMWLauncher sigue en su panel. Se probaron izquierda, centro, derecha y el movimiento que cruza al panel sin levantar el dedo. [82 comprobaciones de toque y compilación Linux](https://github.com/javimagro/carlauncher/actions/runs/47572871163)
- Una pérdida de conexión con AA podía invalidar el último fotograma o sustituirlo por la animación inicial. El panel activo mantiene un solo anillo hasta recibir el nuevo fotograma y muestra un círculo animado sin texto. La regresión reproduce la desconexión, el reinicio del receptor, un reintento de más de un minuto y la liberación del anillo anterior.
- El binario x86-64 usa `/lib/ld-linux-x86-64.so.2` y requiere como máximo GLIBC 2.17. SHA-256 `840cde2e83b742a9b548355bd49e32626b3f52c9ffa2305f21beb6027f1b0f06`. Queda verificar la franja y la reconexión en el i4.

## 2026-12-05 · GPU para el directo de TDTWorld y cortes de sonido

- TDTWorld incorpora decodificación AVC y escalado VA-API a 640 × 360, con NV12 negociado e I420 por software para equipos o canales incompatibles. HLS y DASH comparten la misma selección de vídeo y audio en cada intento. El último cuadro permanece visible durante el cambio. `JAVI_TDT_GPU=off` permite repetir la emisión por software.
- En Linux, `check-playback.sh` verificó PCM idéntico por ambas rutas y cuadros B en el orden original para las dos fuentes HTTPS. `check-pcm.py` comprobó ocho escenarios con el auxiliar distribuido. En el banco HLS de Windows y Node 8.16.2, `Probar-Reproduccion.js` obtuvo 250 cuadros con receptor normal y 520 con `--slow-audio`, sin vaciados y con PCM continuo desde la apertura. [Validación de transporte](https://github.com/javimagro/carlauncher/actions/runs/47574785957) · [Pruebas de ALSA](https://github.com/javimagro/carlauncher/actions/runs/47575606030)
- Para el próximo corte se guardan en RAM 120 muestras o transiciones con hora, ritmo medido por el auxiliar ALSA, foco, descartes, estado del vídeo y contexto de AA. Queda contrastarlo con una escucha en el i4 y medir la carga de la GPU frente a software en el mismo canal. [Recogida y lectura del diagnóstico](TDT-AUDIO-MGU21.md#cómo-localizar-un-corte-oído-en-el-i4)

### Investigación anterior a la implementación

- El usuario sigue oyendo cortes ocasionales. BeeMTube2 acredita H.264 por GPU en iDrive 8 y TVH Player ofrece un productor de televisión en directo para iDrive 7. La revisión de `mgu-render` incluida en la protección de climatización admite NV12 negociado. TDTWorld sigue usando I420 y decodificación software.
- En Windows, al pasar la decodificación a D3D11VA, la mediana de CPU de FFmpeg por 12 s de emisión pasó de 4,312 a 2,187 s con entrada 1080p y de 0,875 a 1,188 s con entrada 360p. El banco HLS con el receptor lento conservó la secuencia de PCM desde la apertura. Quedan por medir VPP, presentación NV12 y la entrega de audio durante un corte actual en el i4. [Fuentes, pruebas y propuesta de integración](TDT-VALIDACION-MGU21.md#gpu-para-el-directo-y-cortes-de-audio--5-de-diciembre-de-2026)

## 2026-12-06 · Concurrencia en Tiempo y TDT, proyección de rutas

- El arranque DASH abría tres veces el MPD para maestra, vídeo y audio. Tiempo descartaba el resultado al ocultarse pero mantenía vivas las dos consultas. Los ensayos sin red externa pasan de tres lecturas a una y de cero a dos cancelaciones. Las consultas de pista posteriores conservan la actualización en directo.
- La ruta de 12.000 puntos separa la conversión geográfica del movimiento de cámara. El p95 mediano de cinco rondas en Windows con Node 8.16.2 pasa de 6,06 a 5,05 ms, con órdenes gráficas idénticas. La previsión anterior muestra «Sin actualizar» en ambos perfiles. [Comandos, capturas, revisión y pendientes](AUDITORIA-CONCURRENCIA-MGU21-2026-12.md)

## 2026-12-05 · La barra de climatización ocultaba la capa

- El equipo seguía viendo un destello al tocar la barra. El Renderer oficial 0.6.32 todavía cierra las capas reclamantes desde el primer toque fuera de la zona de la app. El cambio anterior para Renderer 0.6.15 se distribuía por separado. La recuperación de JS actúa después de ocultar la capa y por sí sola puede acortar el destello.
- La protección de 0.6.32 conserva la capa al iniciar el gesto en la franja nativa de iDrive 8. Mantiene el encaminamiento de todo el gesto y la prioridad de las superficies de cámara y vídeo. MGU Store instala el complemento con un drop-in propio. El lanzador compara la huella del Renderer oficial antes de usar el binario modificado y conserva la ruta oficial si cambia de versión.
- Al retirar la cámara, la capa podía recibir visibilidad antes de que Hmi8 devolviera el contexto. Una muestra transitoria ajena podía invalidar el propietario de MAIN. Se conservan el fotograma y la sesión en coberturas de hasta ocho segundos, con el mando retirado. Si la cobertura dura más, se libera el decodificador y se conserva el retorno hasta comprobar el contexto. Se ensayaron la reapertura, los cambios de orden entre renderer e Hmi8 y una selección deliberada de otro menú.
- El aviso de toque en la franja nativa permite reconocer una página de climatización que se abre sobre BMWLauncher. La página recibe el control hasta cerrarse. Si iDrive devuelve el MAIN de AA que abrió BMWLauncher, se recupera su vista. Una transición a un contexto distinto descarta la recuperación.
- Compilación Linux en Docker sobre Ubuntu 18.04. Las 73 comprobaciones de toque pasaron, incluidas las coordenadas límite y el gesto que cruza de la barra a la app antes de levantar el dedo. El binario x86-64 usa `/lib/ld-linux-x86-64.so.2` y requiere como máximo GLIBC 2.17. SHA-256 `b872712761c42d817f417698f0f259b54ed127767a5c3cef7b0353369cb9ab8d`. Falta la comprobación física en el i4. [Compilación y pruebas](https://github.com/javimagro/carlauncher/actions/runs/47571110070)

## 2026-12-05 · Batería y autonomía reales en Android Auto

- El receptor BMW 23.16.5 de la MGU21 036.010.004 tiene un publicador de nivel y autonomía, pero la llamada original del daemon solo incluye el aviso de reserva. Se comprobó el ABI entre el subobjeto de sensores y la serialización nativa de los tres campos. El registro de sensores admite 1–22, por lo que no se anuncia el modelo eléctrico 23.
- La 0.2.61 publica cada tres segundos el porcentaje mostrado y la autonomía disponible mediante Formato de Android Auto 1.0.7. Conserva el cero, omite la autonomía ausente y descarta muestras de nivel caducadas. La autorización se limita al epoch y generación del formato activo. Un rechazo del informe conserva la sesión de vídeo.
- Se comprobó la ruta de IPC con el trabajador real y un puente simulado, incluida la retirada del formato. Pasaron 421 comprobaciones nativas en Windows y Linux x86-64 mediante QEMU. El preload ELF x86-64 se compiló con avisos como errores y requiere como máximo GLIBC 2.17. El hash está en `tools/aa-format-runtime/SHA256SUMS.txt`. Pendiente observar una ruta con recarga y la recepción del porcentaje en Google Maps en el i4.
- El pronóstico avanzado entrega energía, distancia y potencia previstas. En el contrato comprobado faltan la identidad y las coordenadas del cargador para traspasar la parada a BMW. Consumo, capacidad útil y temperatura HV requieren un receptor compatible con el modelo avanzado. [Contratos del receptor](NAVEGACION-INTERFAZ.md#batería-y-autonomía-en-el-receptor-bmw)

## 2026-12-05 · Asistente durante el guiado BMW y consultas de confort

- Se contrastaron OpenAI y Gemini con CarLauncher Android y el adaptador vigente. El mapa BMW ofrece acceso directo a la conversación. La búsqueda solo abre resultados cuando admite la orden el transporte OAP. El guiado activo continúa y la aplicación deja la selección del destino en pantalla.
- Las herramientas reutilizan Radio FM/DAB, los ajustes de ruta, las cinco preferencias de presentación y la voz del guiado, y el botón de preacondicionamiento HV. Se añadió lectura temporal de climatización, temperatura seleccionada, calefacción, ventanillas e iluminación ambiental. La operación HV mantiene la distinción entre solicitud y feedback del vehículo.
- Se inventariaron 728 interfaces del catálogo privado y se contrastaron los caminos de voz de Hmi8 mediante REA y LLVM. La climatización del habitáculo y las ventanillas tienen controles BMW identificados. Queda verificar identidad y permisos OAP, equipamiento y confirmación física antes de integrarlos como órdenes de BMWLauncher. [Capacidades y evidencia](ASISTENTE-VEHICULO-MGU21.md)
- Verificación local con 637 pruebas del emulador, sintaxis y carga de 10 módulos con Node 8.16.2, contratos de telemetría, navegación y radio, enlace OAP con 21 módulos y donante sintético, y 32 capturas en ambos tamaños y temas. Se conserva la versión del manifiesto. Pendiente comprobar conexión con los proveedores, lectura y órdenes físicas, micrófono y audio en el i4. No hubo conexión ni instalación en la unidad.

## 2026-12-05 · Color y profundidad del mapa BMW

- Se comparó la misma posición y encuadre con la 0.2.58. La paleta da más contraste al agua, el terreno y la zona urbana. Los bordes distinguen las vías del fondo y se rellenan después de trazar los cruces. El degradado de distancia se dibuja sobre la cartografía en perspectiva antes de la ruta, la flecha y los controles.
- Se generaron capturas diurna y nocturna con la muestra regional de BMW. En el encuadre de prueba de 1960 × 520, el registro de dibujo aumenta de unos 98 a 118 kB por fotograma. Queda por medir el coste y la legibilidad en el i4.

## 2026-12-05 · Mapa BMW en la pantalla central

- El modo BMW mostraba un estado de indisponibilidad aunque el cuadro ya dibujaba cartografía válida. La sesión central usa el lector NDS del cuadro, con ventana propia, peticiones acotadas y cierre del auxiliar al cambiar de modo u ocultar el panel. El mapa cubre el panel izquierdo y conserva el resto de la composición.
- Las calles y el agua se dibujan en perspectiva a 61° con zoom inicial 16,4 y rumbo calculado por desplazamiento GPS. La flecha naranja tiene dos caras en degradado y sombra. Las vistas de búsqueda y de ruta completa conservan la cámara en planta.
- Se verificaron ambos perfiles de pantalla y los temas día/noche con cartografía real de una muestra local, posición simulada y el lector regional. Las regresiones cubren la inversión del toque inclinado, los cambios de tema y zoom, los cambios BMW/AA y la cancelación de respuestas al ocultar el panel. Queda por comprobar en el i4 la cobertura, la fluidez y el seguimiento del rumbo.

## 2026-12-05 · Android Auto con controles más grandes

- El formato 1.0.6 reduce MAIN a 1264 × 624 y 1260 × 684, con recortes centrados y pares y búferes de 948 × 468 y 840 × 456. La escala geométrica aumenta un 9,2 % en vista normal y un 8,6 % en vista alta respecto a 1.0.5. El cliente acepta los recortes anteriores si el puente sigue cargado antes del reinicio. El teléfono sigue eligiendo la posición de la barra.
- Se verificaron el encuadre, los extremos táctiles, la detección de listas y el cierre del formato en el emulador. El puente compila con avisos como errores y pasó 406 comprobaciones en Windows y Linux x86-64 mediante QEMU. Su ELF conserva un requisito máximo de GLIBC 2.17. El hash está en `tools/aa-format-runtime/SHA256SUMS.txt`. Pendiente de prueba física con el teléfono.

## 2026-12-05 · Centrado de la temperatura de batería en el cuadro

- En las capturas de la 0.2.55, el bloque con lectura dejaba 16 píxeles de margen respecto al tiempo y 98 respecto a la potencia. Se desplazan 41 píxeles hacia abajo el icono, la cifra, el testigo de precalentamiento, la escala y su aguja. Se amplía la banda de actualización parcial para enviar el bloque completo.
- Las capturas con lectura, de día y de noche con precalentamiento, dejan 57 píxeles arriba y abajo. La captura sin lectura conserva la posición del icono y de la escala. La regresión mide los márgenes y comprueba que las actualizaciones parciales cubren todos los píxeles del bloque. Pasaron las 623 pruebas del emulador y se verificaron sintaxis y carga en Node.js 8.16.2. Pendiente comprobar el encuadre en el i4.

## 2026-12-05 · Estabilidad del zoom y estilo del cuadro de CarLauncher

- CarLauncher `788be1ca` aplica una transición de 450 ms en `CockpitJourneyMapRenderer` y limita el objetivo de `CockpitFreeMapZoom` a 0,3 niveles/s. La 0.2.54 dibujaba directamente cada paso al recibir la muestra de un segundo. La 0.2.55 anima el cambio en el cuadro visible y mantiene las mismas teselas durante cada transición. La animación se cancela al ocultar el cuadro o perder su conexión.
- Se mantiene la escala de BMWLauncher por velocidad en NDS y se añade un margen de 3 km/h sobre la última velocidad aceptada. En 60 muestras a un segundo, con arranque a 20 km/h y oscilación de 19 a 22 km/h, la 0.2.54 hizo 11 cambios y la 0.2.55 hizo cero. El ensayo cubre también un cambio real, los fotogramas intermedios, la estabilización y la retirada del cuadro.
- El mapa conserva las claves de la última ventana con vías visibles mientras llega el siguiente nivel. Solo reutiliza vías todavía en la caché del producto actual que cruzan el encuadre. Si falta GPS después de una posición válida y la velocidad sigue indicando que el coche está parado, se mantiene esa posición hasta dos minutos. Al comenzar a moverse vuelve a aplicarse el plazo normal. Se reprodujeron ambos casos en el simulador. Queda distinguir cuál se produjo en el i4.
- El icono del tiempo gana ancho y se desplaza a la izquierda ampliando su margen de dibujo sobre el mapa. Temperatura exterior y lluvia bajan respecto a la 0.2.54. Se añade Roboto Condensed de peso 400 y 500 únicamente para tiempo, batería y potencia. Atlas preparados con `bake_fonts.py` de MGU Store y Pillow a 44, 80 y 64 px. SHA-256 de la fuente `dace262afcee68a5276f200d8026c57221735c0118ab5fda8c2c0d3dc409a8d0`. La licencia SIL OFL 1.1 está junto al atlas. [Fuente de Google Fonts fijada por revisión](https://github.com/google/fonts/tree/ae50998cbcab558ae1f047ad5c724ec7261980ca/ofl/robotocondensed)

## 2026-12-05 · Ajuste de posición y temperatura exterior en el cuadro

- Respecto a 0.2.53, las lecturas arrancan en x=1245, 30 px a la izquierda. El tamaño previsto de la temperatura exterior pasa de 93 a 80 px. El fondo de potencia, sus cifras y la línea suben 10 px dentro del mismo encuadre. Se comprobó el antes y después en una captura de software con la misma cartografía y posición de ensayo y en las pruebas de geometría del cuadro.

## 2026-12-05 · Indicadores a la izquierda y carreteras al detener el coche

- **Cuadro.** Las lecturas de tiempo, batería y potencia empiezan en x=1275 en vez de x=1305. El conjunto conserva el viewport de 1320 × 672. Se verificaron los extremos de la línea azul y las capturas del mismo punto con cartografía BMW.
- **Mapa.** A zoom 16,5 se reprodujo una tesela detallada con vías fuera del recorte que impedía usar las vías visibles de su tesela anterior. El compositor comprueba por recorte si pudo dibujar alguna vía y consulta los niveles BMW en caché solo cuando el primer trazado queda vacío. Conserva el zoom y el rumbo. Si falta posición o ninguna de las vías disponibles cruza el recorte, el diagnóstico distingue ambos casos. Se ensayó el arranque en parado y el paso por otras teselas con las muestras locales de Malta y Jersey. Falta comparar la base y cobertura exactas del i4.
- **Android Auto.** Formato 1.0.5 con área útil de 1380 × 680 y 1368 × 744 y búferes de 966 × 476 y 912 × 496. Los controles ganan aproximadamente un 6–8 % de escala sobre 1.0.4 si el teléfono mantiene el diseño. Se preserva el encuadre completo, el toque y la compatibilidad con los formatos 1.0.2 a 1.0.4 antes de reiniciar. Android Auto decide la posición de su barra.
- **Verificación.** Suite del emulador, sintaxis Node 8.16.2, 406 comprobaciones nativas en Windows y Linux x86-64 mediante QEMU y verificación del ELF del formato. SHA-256 del puente en `tools/aa-format-runtime/SHA256SUMS.txt`.

## 2026-12-05 · La pantalla de datos queda vacía y el mapa sin posición

- El usuario observa el fallo en 0.2.51. Al simular un fallo de actualización RHMI, se comprobó que la telemetría y la navegación quedaban sin arrancar. Se inicia la lectura pasiva al recibir la inicialización de OAP y se conserva la autorización de las operaciones interactivas. Si ya hay UID registrado y Store aún no ha escrito la ficha RHMI, la telemetría puede usar ese UID. El socket reintenta un cambio de propietario fallido con el mismo UID y rechaza conexiones hasta completar el cambio. Queda confirmar en el coche qué etapa falló.
- Los tamaños previstos del cuadro bajan un 13 % respecto a 0.2.51. Se comprobó una captura con la misma cartografía y posición de ensayo, conservando el tamaño de barras e iconos. Con Renderer estándar, se consulta el contexto sin la demora de 60 ms y se vuelve a mostrar el fotograma disponible antes de redibujar. La fila de diagnóstico distingue el parche que evita el cierre desde el propio Renderer.
- Formato AA 1.0.4 solicita 1460 × 720 y 1472 × 800. Ambos perfiles llenan su panel en las pruebas, con recortes centrados y pares y controles táctiles referenciados al recorte. Se mantiene la compatibilidad con los formatos 1.0.2 y 1.0.3 cargados antes de reiniciar. Android Auto decide la posición de la barra. [Documentación de la barra de Android Auto](https://developers.google.com/cars/design/android-auto/product-experience/system-ui/nav-bar)
- Pasaron 619 pruebas del emulador y 406 del puente en Windows y Linux x86-64 mediante QEMU. Se verificaron los módulos modificados con Node 8.16.2. El puente compila con avisos como errores y requiere como máximo GLIBC 2.17. El hash está en `tools/aa-format-runtime/SHA256SUMS.txt`.

## 2026-12-04 · Escala de las lecturas, climatización y retorno de la cámara

- **Cuadro.** CarLauncher aplica los porcentajes de `fractions_cockpit.xml` y `fractions_cockpit_battery.xml` a la altura de su composición real. BMWLauncher usaba la altura recortada del mapa (622 px). La base pasa a 896 px, el alto anunciado para la escena 2240 × 896. Los tamaños calculados son 43 px de localidad, 107 de temperatura exterior, 54 de lluvia, 65 de temperatura HV, 66 de potencia y 50 de consumo. Cada texto puede reducirse si lo necesita para caber. Se amplía la caja del icono meteorológico y la barra de batería pasa de 4 a 6 px en su tramo fino. Se conservan el encuadre del mapa y el borde derecho del conjunto.
- **Climatización.** Renderer 0.6.15 cierra las capas reclamantes al recibir un toque asignado a Hmi8, incluida su barra de 840 a 959. El parche se limita a la conexión de BMWLauncher en 2880 × 960 y conserva el encaminamiento nativo del gesto. Las reglas de prioridad de cámara permanecen en el compositor.
- **Cámara.** Antes, al ocultarse la capa se abandonaba el contexto que debía recuperar BMWLauncher antes de que terminara el cierre asíncrono de AA. Con el estado de cobertura del Renderer se conservan el origen y la solicitud de visibilidad mientras iDrive muestra la cámara. Se descartan respuestas de contexto iniciadas antes del cambio. La comprobación posterior solo recupera el launcher si iDrive sigue en su AA nativo. Una selección distinta se respeta.
- **Radio.** Se contrastó la captura del 03-12 con los callbacks de foco, ocultación y retirada de DCSM. Identifican el contenido retirado, pero no la escena o motivo que provocó el cambio. Los identificadores de los recursos KOMBI y HUD de Hmi8 no permiten distinguir el evento. Queda localizar esa transición con una traza de ambos extremos antes de filtrar exclusivamente la escena de radio.
- **Verificación.** `node --test --test-concurrency=2 emulator/split/*.test.js` comprueba la geometría, los límites del área dibujada, las bandas parciales, la cesión y el retorno de la cámara y el respeto de otro contexto. Todas las pruebas de prioridad en iDrive siguen pendientes de confirmar en el coche.

## 2026-12-04 · Calles estables, barra de climatización y escala de Android Auto

- **Mapa.** El reparto del límite de 16.000 vértices hacía variar las vías de una misma tesela al añadir otras de precarga. La selección por longitud podía suprimir enlaces cortos de rotondas. Ahora entran teselas de carretera completas según la prioridad visible, con un límite de 40.000 vértices por respuesta. La caché conserva geometría válida del mismo producto y tiene un límite propio. La precarga y la zona visible se presupuestan por separado y el cambio de nivel usa un margen de 0,18 de zoom. Se descartaron del trazado las vías cuyos límites quedan totalmente fuera del mapa.
- **Cobertura.** Se leyeron 655 teselas de líneas de nivel 11 en el fragmento local de prueba y 3.009 teselas de nivel 15 sin grupo de líneas BMD. Se reprodujo el recorte de tramos cortos con un cruce y se compuso la imagen en parado con las muestras reales disponibles. El mapa depende de la geometría local validada. Falta contrastar el nivel de detalle con el navegador original en la ubicación exacta del i4.
- **Unión del cuadro.** Se reprodujo un salto de alfa de 230 a 255 en el borde que aparece en la foto. El mapa empieza a fundirse al llegar al fondo de los indicadores. Los píxeles a ambos lados de la unión coinciden con agua y fondo neutro.
- **Barra inferior.** El renderer envía `CLOSED` al tocar cualquier control nativo fuera de nuestra capa. La sesión solicita una comprobación de contexto en cuanto termina la consulta HMI anterior y conserva vídeo durante un máximo de 850 ms. Retira entradas mientras la capa está oculta. Reutiliza el vídeo si llega la confirmación y libera la sesión cuando iDrive cambia de contexto o se agota el plazo. La cámara y el gesto siguen bajo iDrive. Queda probar el parpadeo residual del renderer y la recuperación en el coche. [Protocolo de mgu-render](https://github.com/robertnisipeanu/mgu-store/blob/main/native/mgu-render/PROTOCOL.md#touch-and-controller)
- **Android Auto.** En el i4 se confirmó la barra izquierda con 1.0.2 y los iconos resultaron pequeños. El formato 1.0.3 pide áreas intermedias de 1608 × 792 y 1596 × 868 con recortes centrados y pares. Los búferes de 1072 × 528 y 1026 × 558 conservan la proporción. El cliente acepta la geometría conocida de 1.0.2 antes del reinicio y fija el marcador del puente durante cada conexión. El binario x86-64 pasó la comprobación GLIBC 2.17 y se conserva su hash en `tools/aa-format-runtime/SHA256SUMS.txt`. [Barra de Android Auto](https://developers.google.com/cars/design/android-auto/product-experience/system-ui/nav-bar)
- **Verificación.** Pasaron 616 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Los módulos de producción pasaron sintaxis y carga en Node 8.16.2. Las capturas a igual zoom y posición en Malta muestran calles secundarias que antes se omitían. Se compiló el puente con avisos como errores y se ejecutaron sus 406 comprobaciones en Windows y en Linux mediante QEMU.

## 2026-12-04 · La 0.2.48 solo muestra el título

- Tras instalar la versión en el i4, BMWLauncher muestra el título y el motor queda sin dibujo. Al reconstruir con MGU Store el kit de la 0.2.48 publicada, `cockpit-map-terrain.js` aparece entre los archivos de origen. El manifiesto de instalación lo omite y el servicio termina con `MODULE_NOT_FOUND` antes de abrir el cliente gráfico.
- La 0.2.49 añade el archivo a `component.json`. La prueba nueva copia solo los archivos del manifiesto a un directorio temporal y comprueba que `service.js` carga hasta el cliente del renderer. Falló con el manifiesto anterior y pasó tras corregirlo. Pasaron 611 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Con el kit oficial de Store extraído y Node 8.16.2 también se comprobó la carga de arranque y se compuso el cuadro con teselas de Malta y Jersey. Falta confirmar el dibujo en el i4.

## 2026-12-04 · La paleta de CarLauncher en las superficies del cuadro

- La 0.2.47 presentaba la costa y el agua interior con el mismo fondo que el suelo. El decodificador BMD ya leía las vías, mientras las superficies están en el grupo `0x40`. La revisión local de `libnav_ndslib.so` siguió el grupo hasta `0x2553a4`. La geometría arranca en coordenadas con signo, continúa con deltas y marca el final de cada tira triangular.
- La comparación de las mallas de Malta y Jersey confirma el contorno terrestre de `0x9f`, las zonas edificadas en `0x34` y depósitos de agua de Jersey en `0x97`. El mapa emplea los valores de `cockpit_google_map_style.json` de CarLauncher `788be1ca`, con fondo natural `#102839`, tejido urbano `#153044` y agua `#176B97`. Las superficies pasan por debajo de las vías y del marcador. [Embalses de Jersey Water](https://www.jerseywater.je/about-us/learn-more/raw-water-storage-reservoirs/)
- El lector incluye el nivel 9 como cobertura de costa al fondo y conserva la selección de carreteras en niveles 11 a 15. El trabajador limita por separado vías y superficies y envía la malla de cada tesela completa. Se prioriza la cobertura de menor detalle si se agota el presupuesto. Las zonas sin superficie identificada se mantienen en el tono natural. Se validaron 255 grupos de superficie de dos muestras con un decodificador local de contraste, incluidas las tiras de nivel 9.
- Verificación con 610 pruebas de `node --test --test-concurrency=2 emulator/split/*.test.js`. Los siete módulos cambiados cargaron en Node 8.16.2. Se capturó el cuadro con costa y embalses en una trayectoria simulada sobre la geometría BMW. Falta contrastar los ríos y los contornos en la unidad.
- `Build-NdsReader.ps1` compiló el lector con Clang del NDK 28.2 y avisos como errores para el fuente propio. El ELF x86-64 usa `/lib/ld-linux-x86-64.so.2`, libc y libm, con GLIBC máxima 2.14. En QEMU leyó el índice de ensayo con nivel 9 y 1.590 bytes de una tesela real. SHA-256 del binario `aed6534eb3eab4d936f66dedcd48ba5caf6a0d112b9dab76b230a7cb254555b7`.

## 2026-12-04 · Rumbo del cuadro y recuperación de Android Auto y TDT

- **Mapa.** En CarLauncher `788be1ca`, `CockpitJourneyMapRenderer` gira la cámara según el rumbo y `cockpit_google_map_style.json` distingue las vías sobre un fondo azul. BMWLauncher copiaba la curva de zoom, mantenía norte arriba y usaba un color de línea. Mantiene el valor 16,5 hasta 10 km/h y las transiciones de 0,3 niveles/s. La nueva curva usa 14,5 a 35, 13,9 a 70, 13,4 a 100 y 13 a 130 km/h. La orientación se estima con pares GPS válidos. El área de teselas gira con el mapa y deja más espacio delante del coche. Los colores distinguen las líneas con una referencia de enrutamiento del resto. Sigue pendiente clasificar polígonos, agua y vías por categoría.
- **Android Auto.** Se reprodujo un fallo de captura después del primer fotograma. El proceso de vídeo retiraba de inmediato el anillo que seguía dibujando el compositor. La integración decide si conserva la última imagen hasta ocho segundos durante el reintento, con aviso y controles suspendidos. Con la sesión nueva, el anillo antiguo se libera al recibir su primer fotograma. Se mantienen los vencimientos y la restauración del formato. El caso real de interrupción en carretera requiere una traza del i4.
- **TDTWorld.** Se reprodujo un arranque sin fotogramas con el reloj de prueba. Se conserva la calidad inicial en enlaces que arrancan bien. Tras un fallo transitorio se intenta una variante más ligera con audio. En HLS se emplea su `BANDWIDTH` y se conserva la lista maestra si la variante depende de pistas externas. DASH inicia por el relay y omite la descarga previa duplicada. Mediaset tiene seis segundos por petición y diferencia un plazo de red agotado de una respuesta sin emisión. Queda verificar cada red y canal en el coche. [HLS RFC 8216](https://www.rfc-editor.org/rfc/rfc8216#section-4.3.4.2) · [Protocolos FFmpeg](https://ffmpeg.org/ffmpeg-protocols.html)
- **Verificación.** Pasaron 607 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Se comprobaron rumbo, cruces de tesela, plazo de la imagen de AA y recuperación y cancelación multimedia. El lector NDS y el compositor generaron capturas con datos de dos muestras BMW bajo Node 8.16.2.

## 2026-12-03 · Perfil ampliado de Android Auto para la prueba en el i4

- El teléfono mantiene el vídeo a 1920 × 1080 y recibe áreas útiles de 1728 × 852 y 1730 × 940. El formato 1.0.2 baja la salida compartida a 1152 × 568 o 1038 × 564. El ajuste al borde y la entrada usan el mismo encuadre. El perfil permite comprobar si el teléfono coloca la barra a la izquierda sin aumentar la resolución codificada.
- Pasaron 599 pruebas del emulador y 406 comprobaciones nativas del puente. Los módulos de Android Auto se cargaron con Node 8.16.2. Queda comprobar la posición de la barra y el toque en el i4 tras instalar y reiniciar.

## 2026-12-03 · Vídeo de TDTWorld en toda la tarjeta

- La tarjeta gana 50 píxeles de alto y 14 de ancho útiles durante la reproducción. Se retiran la cabecera y el botón «Canales». El vídeo llena el rectángulo con escala uniforme y un recorte centrado. La inclinación izquierda abre y cierra la lista; la derecha la cierra y puede seguir girándose la rueda para cambiar de canal. Atrás termina la emisión y vuelve al catálogo.
- Las pruebas comprueban apertura de la lista solo con inclinación izquierda, cambio de canal, propagación del botón Atrás y encuadre del vídeo. Pendiente comprobar el encuadre de emisiones reales en el i4.

## 2026-12-03 · Evaluación de Cluster renderer 0.8.22

- 0.8.22 cambia la cesión ante la vista de ayudas a la conducción en iDrive 7. Las mejoras 0.8.15 y 0.8.17 de consumo, dibujo e inactividad son las candidatas de interés para el i4. 0.8.16 limita el presupuesto de subida desde el primer fotograma y 0.8.20 mejora los registros cuando desaparece el servicio de pantalla. No hay un cambio publicado que reemplace nuestro foco automático del widget en iDrive 8.
- En la etiqueta 0.8.22 (037c2a12), `git apply --check` rechazó el parche local en el cliente JS, `dcsm27_port.h`, `server.cpp` y `server.h`. Se mantiene el renderer 0.8.13 parcheado mientras se prueba Android Auto. Para migrar se necesita adaptar el parche y verificar foco, salida, HUD y llamadas. [Historial de Cluster renderer](https://github.com/robertnisipeanu/idrive-apps/blob/cluster-render%400.8.22/native/cluster-render/CHANGELOG.md)

## 2026-12-03 · Cartografía local que sigue al coche

- La biblioteca original consulta `tileContentIndexTable` por región y nivel, resuelve los URI mediante las tablas de componentes y obtiene únicamente la tesela BMD por ID. `NavigationBasic` contiene una tarea distinta de precarga para routing basada en rectángulo, radio y distancia. Se reproduce la selección cartográfica por índice y se aplica nuestra propia precarga de marcha libre.
- El auxiliar nativo abre la base activa en solo lectura y entrega únicamente las filas BMD de la ventana. El mapa prioriza las teselas visibles, conserva cobertura a ambos lados de los límites regionales y anticipa hasta ocho segundos en la dirección del movimiento, con un límite de desplazamiento de media pantalla. Una caché en memoria evita repetir lecturas y acepta teselas de nivel menos detallado cuando faltan las nuevas. Las respuestas tardías no sustituyen la ventana vigente. La cartografía nunca se descarga de Internet.
- El fondo común mantiene el azul oscuro del mapa al pasar bajo las lecturas. El bloque de potencia, línea y media tiene una capa del mismo color al 70 % de opacidad. Las lecturas quedan encima de la capa. Se reutilizan las proyecciones Mercator de las líneas y las lecturas ya pintadas. La optimización del trazo produjo píxeles idénticos en 650 ensayos de línea frente al código anterior.
- Se compararon 294 BLOB genuinos de dos muestras del i4 con SQLite y se ejecutó el auxiliar Linux en QEMU. Una prueba Node 8.16.2 reprodujo pérdida y recuperación de posición, movimiento y cambio de región con las muestras reales y un índice de producto sintético. Se conservó la imagen al cruzar el límite de tesela. El SSH actual presentó una clave distinta de la verificada, por lo que queda pendiente leer el índice activo de la unidad y probar el rendimiento y la cobertura en el coche.
- Pasaron 598 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. La prueba del lector en QEMU recuperó del índice de ensayo las rutas de ambos miembros y leyó 2.492 bytes de una tesela de Malta, incluidos los 8 bytes de cabecera del intercambio local.

## 2026-12-03 · Proyección sin franjas y separación del cuadro

- Tras mover la barra a la derecha, el formato anterior de Android Auto dejaba bandas arriba y abajo. El puente 1.0.1 negocia contenido de 1038 × 512 o 1038 × 564 en MAIN, manteniendo el origen par de I420. El vídeo y el toque usan juntos el rectángulo resultante. Se comprobó el encaje exacto en los dos perfiles; queda comprobar en el i4 la recomposición del teléfono, el toque y las listas de Maps.
- La escala HV baja 12 píxeles. Potencia, línea azul y consumo medio bajan 50. El lienzo del cuadro crece hacia abajo para mantener todo el texto. La proyección del mapa conserva su altura y el bloque inferior se compone también cuando se actualiza el mapa.
- Pasaron 592 pruebas locales y 406 comprobaciones nativas. Se validó la carga de los módulos cambiados en Node 8.16.2. El ELF x86-64 del puente requiere GLIBC 2.17 como máximo. Su SHA-256 está en `tools/aa-format-runtime/SHA256SUMS.txt`.
- CarLauncher usa degradados elípticos con el mismo color `#300C1C2B` en Tiempo y Potencia. BMWLauncher usa un fondo compartido de opacidad gradual, que deja ver más negro por encima de Potencia cuando no hay cartografía detrás.

## 2026-12-03 · Barra inferior debajo de los paneles derechos

- La barra de energía, Inicio, precalentamiento y Ajustes comparte ahora el ancho de las tarjetas de la derecha. La izquierda gana 48 píxeles de alto en los dos perfiles. Se ajustaron las filas de Trayecto para conservar espacio para la gráfica y la barra sigue mostrando las previsiones de energía de BMW cuando están disponibles.
- La forma del panel cambia, mientras la imagen de Android Auto conserva las dimensiones negociadas del perfil, su proporción y su correspondencia táctil. El lugar de la barra interna lo decide el teléfono. Pendiente comprobar su disposición con la versión instalada en el i4.

## 2026-12-03 · Marcador y zoom del cuadro

- Se retiró el título del mapa y se trasladaron el vector, el anclaje central y la paleta del marcador original naranja de CarLauncher `788be1ca`. El mapa usa los mismos puntos, interpolación y tiempos que `CockpitFreeMapZoom`. El render utilizaba décimas de zoom y ahora conserva las fracciones.
- Pasaron 591 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js` y 54 comprobaciones de interfaz y mapa con `JAVI_DRIVEHUB_TALL=1`. Los módulos instalados modificados cargan en Node 8.16.2. La captura del cuadro confirma el marcador naranja compuesto y la retirada del título.
- Las dos muestras NDS del i4 contienen 77 grupos de líneas válidos. El decodificador experimental extrajo 23.778 polilíneas y permitió dibujar la muestra de Malta con las lecturas del cuadro en el PC. La versión distribuida conserva la geometría de prueba hasta integrar la lectura geográfica acotada. [Evidencia cartográfica](NAVEGACION-MGU21.md#muestras-íntegras-del-i4--03-12-2026).

## 2026-12-03 · Fundido y transparencia de los indicadores del cuadro

- Los recuadros conservan el encuadre exterior de 0.2.40. El margen interior baja de 20 a 6 píxeles para las escalas. La línea azul crece de 307 a 321 píxeles visibles y los tamaños preferidos de las cifras de tiempo, batería y potencia aumentan ligeramente. La temperatura y la lluvia ganan 10 y 16 píxeles de distancia respecto al nombre de la localidad.
- El mapa de prueba se prolonga 120 píxeles por debajo del área de lecturas. La opacidad del fondo baja en Tiempo y batería y aumenta de forma gradual de izquierda a derecha. Las pruebas verifican que el mapa es visible cerca del icono de batería y persiste al actualizar esa banda. Capturas normales y con valores extremos ejecutadas en Node 8.16.2. Pendiente comprobar composición y legibilidad en el i4.
- Pasaron 590 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. En el ensayo local Node 8 con zoom y potencia variables, el p95 de preparación pasó de 29,53 a 37,13 ms. El mayor envío de la secuencia pasó de 2.590.280 a 2.790.920 bytes. El solape se limita a 120 píxeles y un cambio de zoom no reenvía toda la imagen ni las bandas que no cambian.

## 2026-12-03 · Separación de las lecturas del cuadro

- Respecto a 0.2.39, la cifra de potencia sube 20 píxeles y la línea azul sube 9. El consumo medio conserva su línea base. El hueco crece 11 píxeles por encima de la línea y 9 por debajo. La curva de la batería sube 10 píxeles hacia la lectura de temperatura.
- Se compararon capturas con lecturas normales y extremas en Node 8.16.2. En la captura normal quedan 21 píxeles entre la potencia y la línea azul y 15 entre la línea y el consumo medio. La línea conserva 307 píxeles opacos con los mismos extremos horizontales. Pasaron 590 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`.

## 2026-12-03 · Espera animada de conexión con Android Auto

- Se usó el logotipo azul incrustado en la referencia aportada por Javi. Su SVG tiene SHA-256 `14d0400a0be5e9acc5b919b2cbcd1ede900706608cf502f3374de9d60d3bc729`. Se rasterizó a 256 × 262 píxeles con transparencia para el atlas local `aa-logo.rgba.gz`. El atlas incluye el difuminado luminoso que usa el compositor.
- El panel muestra tres ondas y destellos cada cuatro segundos. El texto «Esperando conexión con el teléfono» queda 28 unidades del lienzo por debajo de la zona de animación. El mismo dibujo se comprobó en el área dividida y en un área ampliada de prueba, con los perfiles de 520 y 572 píxeles de alto.
- Pasaron 590 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Las regresiones de UI simulan arranque sin teléfono, primer fotograma válido, pérdida de vídeo, reconexión y ocultación. Los módulos cambiados y las capturas se ejecutaron con Node 8.16.2. Pendiente probar la conexión y reconexión de un teléfono en el i4.

## 2026-12-03 · Espera de Android Auto, anchura del cuadro y municipio del tiempo

- Con la 0.2.37 y el teléfono fuera de alcance, el i4 registró `aa-context-open` y cuatro segundos después `focus-restoration-unconfirmed`. El rechazo de apertura se trataba como una cancelación, aun cuando el contexto fresco permanecía en BMWLauncher. La integración espera la transición en la ventana existente, acepta MAIN si aparece y reintenta si al vencer la ventana el contexto sigue en BMWLauncher. Las cancelaciones y restauraciones no confirmadas mantienen sus comprobaciones. El panel de espera muestra un teléfono y un coche con cinco pulsos azules.
- El viewport sigue midiendo 1320 × 622. El área de lecturas crece 80 píxeles hacia la izquierda. Las lecturas se centran sobre sus escalas. La batería baja 10, la potencia y el divisor bajan 20 y la media gana 5 de margen adicional para dejar visible la línea. En el RGBA local, la línea azul pasa de 227 a 307 píxeles opacos con el mismo extremo derecho. Se compararon capturas de la vista normal y de lecturas con valores extremos, junto a tres fotogramas de la animación.
- En un punto público de Pedrezuela, `bbox` de API-Features incluyó tres municipios y entregó El Molar con `limit=1`. El nuevo `GetFeatureInfo` de [Unidades administrativas del IGN](https://www.ign.es/wms-inspire/unidades-administrativas?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities) devolvió Pedrezuela y la provincia de Madrid en 825 bytes con `propertyName`. El código separa el nivel municipal del provincial y deja el nombre vacío si ambos son inciertos. Una caché anterior puede conservar el pronóstico al arrancar, pero actualiza el nombre con la consulta puntual. La resolución se verificó contra el servicio en el PC. Pasaron 590 pruebas locales y los módulos modificados cargaron con Node 8.16.2. Pendiente comprobar la descarga desde MGU.

## 2026-12-03 · Destello del cuadro en la prueba de radio del HUD

- El i4 ejecutaba BMWLauncher 0.2.37 y Cluster renderer 0.8.13. El SHA-256 de Hmi8 coincide con la copia local analizada. El usuario vio la escena de serie al abrir y al cerrar la lista nativa del HUD.
- Durante la ventana registrada, el renderer recuperó 43204001 tras 1056 ms aparcado y volvió a recuperarlo tras 3506 ms. En la segunda retirada también se leyó brevemente un contexto central distinto. La captura DLT no registró la orden de selección de escena, así que las dos duraciones no identifican por sí solas las dos transiciones de la lista. Sigue pendiente aislar qué petición retira el widget. No se modificó el renderer ni el HUD.

## 2026-12-02 · Selección de destino de la lista de emisoras en Hmi8

- En la misma copia local 036.010.004, la tabla virtual de `CEntICPlaylistActivity` contiene `determineDisplayPolicy`, `hasKombiAndHudStates`, `getIcStateIds` y `getDisplayClusterParams` de las bases de Hmi8. `getStateIds` entrega dos estados de lista distintos. El desensamblado de `getDisplayClusterParams` llama a `getDisplayLocationForStateId` y sigue ramas distintas para las dos ubicaciones. `CIcDisplayLocationConfigService::getAvailableLocations` filtra los destinos según la política y su disponibilidad. La separación ocurre en la selección de estados, además de en los recursos de interfaz.
- La intervención candidata es filtrar la selección de estados de esta actividad únicamente para FM/DAB con BMWLauncher confirmado en pantalla y HUD disponible, conservando el estado nativo del HUD. El estado de la lista de medios no identifica por sí solo la fuente FM/DAB. La actividad también atiende otros medios y la función de política pertenece a una base compartida. Hace falta verificar la fuente y el destino efectivos antes de aplicar el filtro.
- La comprobación estática se hizo con `llvm-nm -D --demangle`, `llvm-objdump -d --demangle` y lectura de la tabla virtual en el segmento ELF. Falta observar si se pide un estado adicional en KOMBI en ambas transiciones. Si solo se pide el estado HUD, el posible descarte del widget se decide más abajo, en el cuadro. La versión 0.2.37 permite probar la recuperación ante la retirada en el i4.

## 2026-12-02 · Separación de la lista de radio del HUD y el cuadro

- En la copia local de Hmi8 para MGU21 036.010.004, SHA-256 `7aa4f8d007ce505fada5572a9643f542e8f8056e7d0ac3d25acc524607d30e20`, `CEntPlayerRadioAllStations` devuelve recursos diferentes para KOMBI (`getSelectionEntryKombiGID`, `0x500000cc`) y HUD (`getSelectionEntryHudGID`, `0x50000719`). Son recursos de interfaz, no identificadores de escena DCSM. `CEntICPlaylistActivity::getStateIds` entrega dos estados y `onStart` pasa por `CICActivityCommonBase::onStart` antes de preparar el contenido. `hideAll` ajusta varios elementos de la misma actividad durante el cierre. La ruta utiliza inicialización y limpieza compartidas. Un bloqueo de toda la actividad afectaría también al HUD.
- REA verificó la identidad del ELF. El proveedor de pseudocódigo devolvió `provider_unavailable`. Los resultados proceden de `llvm-nm -D --demangle` y `llvm-objdump -d --demangle`. La separación de recursos permite buscar una intervención posterior, en la selección de escena del cuadro. Falta demostrar si Hmi8 envía una acción exclusiva del KOMBI o si el propio KOMBI retira el widget al activar o cerrar el HUD.
- La prueba de solo lectura pendiente consiste en correlacionar el contexto de la lista con los eventos `contentHide` y `contentRelease` de `43204001` al abrir y cerrar el HUD en el i4. Comparar con una selección desde la tarjeta Radio de BMWLauncher. Hace falta identificar la categoría o escena que dispara la retirada antes de modificar la ruta. [Renderizador y arbitraje en ID8](https://github.com/robertnisipeanu/idrive-apps/blob/main/native/cluster-render/README.md#idrive-8)

## 2026-12-02 · Recuperación del cuadro al mostrar la radio en el HUD

- En el i4 se veía la pantalla de serie al aparecer y retirarse la lista de emisoras del HUD, con BMWLauncher activo. Al retirar una escena mostrada, la variante de Cluster renderer deja vencer la petición. El protocolo `target` informa de `parked` sin identificar la escena que causó la retirada. La prueba local reproduce el retraso de la aplicación con dos transiciones `shown → parked`, sin atribuir la retirada a un proceso concreto.
- BMWLauncher atiende ese evento mientras la vista central está confirmada, con un mínimo de un segundo entre peticiones rápidas. Mantiene los reintentos espaciados si el cuadro aún no confirma el foco. La prueba cubre ambas transiciones, la repetición de eventos, una respuesta tardía de renovación y la salida al menú. Queda por cotejar `contentHide` y `contentRelease` de `43204001` con el HUD en el i4 y comprobar si aún se ve la transición a la vista de serie.
- Pasaron 586 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Node 8.16.2 cargó el cliente del cuadro y la sesión y comprobó la sintaxis de `service.js`.

## 2026-12-02 · Posición final de las lecturas del cuadro

- El usuario confirma en su i4 que el viewport de 1320 × 622 de la 0.2.35 llega hasta donde quería. Se mantiene ese rectángulo y se desplazan tiempo, batería y potencia 40 píxeles a la izquierda. Baja todo el bloque de potencia 20 píxeles, incluida la media, y la batería baja 10, incluida la curva.
- En Node 8.16.2 se compararon las capturas con la 0.2.35. Los bloques conservan sus formas tras aplicar los desplazamientos, con diferencias de como máximo un nivel RGBA por canal. La línea azul mantiene los 227 píxeles opacos. La proyección del mapa coincide hasta el comienzo del fundido, que termina 40 píxeles antes para dejar sitio a las lecturas.
- Pasaron 585 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Pendiente comprobar la posición ajustada en el i4.

## 2026-12-02 · Prueba de desplazamiento de 100 píxeles en 0.2.35

- Sin ENET disponible, el usuario pide una prueba descargable. La zona de lecturas pasa de x=1325 a x=1425. Recupera el ancho y la separación de iconos de la 0.2.33. El comienzo de la línea azul avanza 100 píxeles respecto a 0.2.34 y el final llega a x=1670. El mapa de muestra llega hasta las lecturas y el fondo se difumina hasta x=1720.
- En Node 8.16.2, la banda completa de telemetría coincide píxel a píxel con 0.2.33 en su nueva posición. La línea azul tiene 227 píxeles opacos. La captura con el área normal documentada muestra todo el bloque. La captura con el recorte M pierde parte de las cifras. Queda por saber cuánto espacio muestra el i4 en la vista usada por el usuario.
- Pasaron 585 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`.

## 2026-12-02 · El margen derecho del cuadro no avanza en el i4

- El usuario observa el mismo corte a la derecha del tiempo, batería y potencia en 0.2.34 y una línea azul más corta. En el RGBA local a `y=664`, la línea opaca ocupa `x=1294…1520` en 0.2.33 y `x=1344…1520` en 0.2.34. La reducción de 227 a 177 píxeles existe antes de que intervenga el cuadro. El ancho que usa el dibujo es `1530 - telemetry.x`, por lo que mover el inicio 50 píxeles a la derecha reduce en 50 el espacio de las lecturas y deja su borde en la misma coordenada.
- El destino `widget` (`43204001`, categoría `43100301`) conserva un lienzo de 2240 × 896 en ambas versiones. Aumentar el tamaño de la imagen enviada no altera la geometría del destino. La documentación del renderer sitúa el borde visible aproximadamente en x=1720 en la vista normal y x=1530 en M. En el i4 falta medir el borde físico de cada vista. El renderer recibe del cuadro `contentSizeChange` con lienzo, rectángulo de categoría, zona segura y layout. En la 0.8.13 los conserva y registra, pero el protocolo de la app solo anuncia dimensiones nominales y estados. [Geometría ID8](https://github.com/robertnisipeanu/idrive-apps/blob/9da968c8644ef4f6bcce174b0836f9f24d8db7fb/native/cluster-render/README.md#idrive-8) · [Recepción del evento](https://github.com/robertnisipeanu/idrive-apps/blob/9da968c8644ef4f6bcce174b0836f9f24d8db7fb/native/cluster-render/src/unit_idrive8.cpp)
- La referencia Carlinkit usa el vídeo auxiliar CarPlay 111 de 1920 × 900. Su `CockpitGeometry` puede proyectar toda la composición con escala uniforme sobre un rectángulo calibrado. La prueba anterior del usuario confirmó que podía verse más allá de la zona segura negociada en ese canal. Sus coordenadas no calibran el destino `widget`. `map` en Cluster renderer es otra oferta (`43204041`), distinta del mapa original de BMW (`43200501`). No hay evidencia de que abrir `map` permita superponer los indicadores sobre el mapa original y conservar su encuadre. [Separación de destinos comprobada en un G87](https://github.com/robertnisipeanu/idrive-apps/issues/164)
- Para resolverlo en el i4, con autorización de lectura vigente, cotejar el layout, el rectángulo y la zona segura que registra Cluster renderer al alternar las vistas. La zona segura y el borde realmente visible pueden diferir. Si esos datos no ubican el corte, medirlo con marcas de coordenadas estacionado antes de cambiar otra vez los tamaños. El perfil ancho tiene que mover ambos extremos de las lecturas conservando su ancho. La variante compacta solo se justifica en una vista con menos espacio medido. No se modificó el código ni se generó una versión durante este diagnóstico.

## 2026-12-02 · Ampliación del viewport del cuadro en 0.2.34

- El cambio de la 0.2.33 apenas se apreciaba en el i4. En las capturas, la potencia y otras cifras ya llegaban al margen derecho del recorte M. El viewport pasa de 1170 a 1270 píxeles y el mapa de 875 a 925. La zona de lecturas se inicia 50 píxeles más a la derecha y el fondo se atenúa antes del margen M.
- En las capturas, la curva de la batería empieza 38 píxeles más a la derecha y el icono del tiempo se acerca al borde derecho. Las cifras pegadas al margen derecho se ajustan al espacio disponible. Comparación sintética con recortes normal y M, municipio largo, temperaturas negativas y precalentamiento activo. Pendiente comprobar el encuadre en el i4.
- Pasaron 585 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Node 8.16.2 cargó el módulo con la nueva anchura de 1270 píxeles.

## 2026-12-02 · Encuadre y fundido del cuadro en 0.2.33

- En el i4, el borde derecho del fondo se veía cortado en la 0.2.32. El encuadre crece 40 píxeles hacia la derecha y el mapa gana 20. El origen de los indicadores se desplaza otros 20 y el fondo se funde con el cuadro. Los textos largos se ajustan al margen del recorte M.
- La batería y su curva bajan 10 píxeles. La cifra de potencia baja 20, el separador 12 y la media 2 para que quede visible dentro del recorte M. Se quitan los rótulos de 0° y 70° de la curva.
- Las capturas de software cubren el recorte normal y el M con lecturas negativas y precalentamiento activo. El fondo se rasteriza una vez y se reutiliza en las actualizaciones de telemetría. Pendiente comprobar el encuadre y el fundido en el i4.
- Pasaron 585 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Ambos módulos del cuadro cargaron con Node 8.16.2.

## 2026-12-02 · Versión de prueba 0.2.32

- Reúne las PR #46, #47 y #48 para la reapertura de Android Auto, la recuperación de la capa al usar climatización y el desplazamiento del cuadro. Pasaron 585 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Los módulos modificados cargan con Node 8.16.2. Pendiente comprobar los tres cambios en el i4.

## 2026-12-02 · Android Auto al volver desde otros menús

- El i4 muestra de forma intermitente «iDrive aún no ha liberado Android Auto» al volver a BMWLauncher. El panel usa ese rótulo para varias retiradas inciertas. En el simulador, el puente anunciaba que MAIN había terminado en un epoch nuevo y limpio, pero el supervisor esperaba una restauración del epoch anterior y se bloqueaba. También se reproducía un bloqueo tras un fallo de limpieza de captura con formato liberado y trabajador cerrado.
- El puente limpio en `off` confirma fin de sesión. El trabajador distingue ese caso de una restauración de márgenes. Si solo falla la limpieza de captura y el trabajador confirma el resto del cierre, el siguiente intento pasa por el guardián y el bloqueo exclusivo de captura. Se conserva el bloqueo ante una restauración incierta o un cierre sin confirmación suficiente.
- Al volver desde un menú cercano se muestra el último fotograma con el rótulo «Reconectando · Última imagen» mientras vuelve el directo. Los controles solo vuelven con la nueva imagen. Pendiente identificar en el i4 cuál era el cierre que provocaba el aviso y comprobar la reapertura con la unidad.
- Pasaron 583 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. La prueba del trabajador comprueba que al aparcar se libera el formato antes de devolver MAIN y solo se conserva el anillo. Los cinco módulos modificados cargan con Node 8.16.2. Se revisó la presentación de la imagen retenida en una captura sintética.

## 2026-12-02 · Cuadro y actualización del tiempo en 0.2.31

- El pronóstico y su nombre se borraban al cruzar el umbral de un kilómetro o perder brevemente la posición. Se conserva el último pronóstico visible hasta que llegan los datos nuevos o cumple veinte minutos. Tarjeta y cuadro comparten el cambio y descartan respuestas tardías de otra zona o sesión.
- El nombre se obtiene de las unidades administrativas del IGN en paralelo a Open-Meteo. Las coordenadas se redondean a tres decimales. Se reutiliza el almacén de certificados del motor para la cadena del IGN. Con Node 8.16.2 se verificaron Madrid, Alcobendas, Barcelona y Navacerrada, y un punto fuera de cobertura conservó su pronóstico sin nombre. [Datos de unidades administrativas del IGN](https://api-features.ign.es/collections/administrativeunit?f=html)
- El mapa gana 25 píxeles de ancho y los indicadores se desplazan 25 a la derecha. Tiempo y batería suben 10. Potencia y separador bajan 20, y la media baja 10 para quedar dentro del recorte M. Se revisaron las capturas normal y M con el renderizador de software. Pasaron 576 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Pendiente la comprobación en el i4.

## 2026-12-02 · La página RHMI se ve al ajustar la climatización

- Al pulsar fuera de la zona reclamada por la capa, `mgu-render` envía `CLOSED`, aunque el contexto de iDrive pueda seguir seleccionado. En el simulador, el siguiente sondeo mantenía `show(true)`, pero la sesión ignoraba la llamada porque su estado lógico ya era visible. Así quedaba expuesta la página RHMI con el aviso fijo de que faltaba el motor.
- La sesión recuerda el cierre táctil y vuelve a mostrar la capa una vez al recibir el mismo contexto. La entrada vuelve cuando el renderer confirma la imagen. Se oculta el texto de la página RHMI en las dos traducciones. Pendiente comprobar la secuencia exacta de eventos de climatización en el i4.
- La regresión fallaba antes del cambio. Después pasaron 577 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Se verificaron Node 8.16.2, las dos descripciones RHMI y el empaquetado con un donante OAP sintético. [Protocolo de mgu-render](https://github.com/robertnisipeanu/mgu-store/blob/main/native/mgu-render/PROTOCOL.md#touch-and-controller)

## 2026-12-02 · Versión de prueba 0.2.30

- La versión reúne las PR #42 y #43. Android Auto arranca al abrir BMWLauncher sin una pulsación, conserva la sesión al volver a pulsar el icono y recupera la vista tras un toque en el borde. Atrás sale del directo de TDT a la lista. El cuadro amplía la composición y separa el icono de batería y la temperatura sin «HV».
- Pasaron 574 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Se comprobó la sintaxis de los módulos cambiados con Node 8.16.2. Falta la prueba de la versión integrada en el i4.

## 2026-12-02 · Separación visible en el cuadro de instrumentos

- El usuario apenas distingue el desplazamiento publicado. El módulo del ZIP 0.2.31 descargado coincide con la etiqueta. En esa versión el límite entre mapa y telemetría se movió 25 píxeles del lienzo. Para una pantalla de 12,3 pulgadas con la proporción del lienzo, son aproximadamente 3,2 mm. No se ha comprobado qué motor estaba activo en el i4. [Ficha técnica de BMW i4](https://www.bmw.com/content/dam/bmw/marketAU/common/images/BMW_i4_Specification_Guide_G26.pdf.asset.1646282088622.pdf#page=3)
- Se amplía el mapa y se desplaza el inicio de la telemetría otros 50 píxeles. La temperatura exterior sube 27 y la cifra de potencia baja 20 respecto a 0.2.31. La temperatura exterior y las etiquetas cercanas al borde derecho se ajustan dentro del recorte M. Se conserva el formato original de las unidades.
- Se compararon capturas normal y M con el renderizador de software bajo Node 8.16.2. La regresión revisa el margen exterior con lecturas largas, coma decimal, ausencia de datos y precalentamiento activo. Pasaron 577 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Falta comprobar la separación física en el i4.

## 2026-12-01 · Atrás durante un directo de TDTWorld en 0.2.29

- El directo se quedaba abierto al pulsar Atrás. Se reprodujeron dos pérdidas de entrada en el OAP. La primera pulsación recibida se descartaba si todavía faltaba el estado inicial del botón. Si iDrive rechazaba la suscripción a los botones, el OAP registraba el fallo sin reintentar.
- El OAP procesa la primera pulsación recibida sin estado previo. Una lectura inicial de un botón ya pulsado sigue siendo una lectura de estado. Atrás se vuelve a suscribir mientras BMWLauncher está visible, con espera creciente, de forma independiente de la rueda. Las notificaciones tardías de un intento rechazado se descartan.
- Las pruebas de `controller-recovery.test.js`, `drivehub.test.js` y `tdtworld.test.js` verifican la recuperación del botón, el regreso a la lista, la parada del reproductor y el canal conservado. Falta repetir con el botón físico en el i4.

## 2026-12-01 · Android Auto a pantalla completa tras un toque

- El usuario observó que algunos toques dejan visible el Android Auto nativo. `mgu-render` cierra la capa cuando un gesto empieza fuera de la zona registrada. En la vista alta `fitArea` deja libre la columna izquierda del área central. Al recibir `CLOSED`, BMWLauncher perdía además el control de MAIN antes de restaurar su contexto.
- La zona táctil cubre todo el ancho durante la altura de la capa. Si `CLOSED` llega con MAIN bajo BMWLauncher, se espera la retirada y se restaura la vista solo si iDrive aún mantiene ese mismo contexto. La cámara, la barra del climatizador y los demás contextos siguen bajo el control de iDrive.
- `display-profile.test.js` comprueba los cuatro bordes con las coordenadas del renderer. `aa-service.test.js` reproduce la capa cerrada y verifica que el servicio recupere la vista y pueda volver a proyectar. Falta comprobar el comportamiento con toques físicos en el i4. [Protocolo del renderer](https://github.com/robertnisipeanu/mgu-store/blob/54c656a/native/mgu-render/PROTOCOL.md#touch-and-controller)

## 2026-12-01 · Pulsación repetida del icono con Android Auto visible

- En el i4, pulsar el icono de BMWLauncher desde la propia app podía dejar Android Auto esperando con el aviso de cierre sin confirmar. En local, el OAP volvía a ordenar la apertura RHMI aunque su capa siguiera visible sobre MAIN. Esa orden puede desplazar el contexto de la proyección y forzar su retirada.
- Las pulsaciones repetidas conservan la vista activa. Durante el traspaso a MAIN se mantiene la comprobación de visibilidad en curso. Para una apertura nueva se consulta la lease si todavía no se ha visto y se comparte la petición mientras está pendiente. Las pruebas de `aa-oap-visibility.test.js` reproducen la orden duplicada anterior y verifican el arranque normal después de salir. Queda por repetir en el i4 y comprobar si vuelve a aparecer el aviso.

## 2026-12-01 · Primera lectura del mando sin pulsar Atrás

- En el i4 con 0.2.29, el panel «Esperando al mando del coche» avanzaba a «Conectando Android Auto» tras pulsar Atrás y llegaba a mostrar el vídeo. El mensaje identifica la espera de la primera muestra válida de la rueda. El evento de Atrás no satisface ese requisito en el motor.
- En local, una notificación inicial con posición reservada `0xffff` impedía la consulta de apoyo. Un getter fallido tampoco se volvía a consultar. El OAP vuelve a pedir una lectura cada 500 ms mientras está visible y falta la primera muestra válida. Mantiene una sola consulta pendiente y renueva el proxy si esa consulta no responde en 2,5 s. Se descartó la respuesta tardía de un proxy retirado y se verificó la pausa de consultas al ocultar.
- La primera muestra de la rueda habilita únicamente la captura exclusiva del mando. El vídeo de AA se abre mientras el contexto y la capa sean válidos. La desconexión del mando retira su captura sin retirar la visibilidad OAP de la que depende la proyección.
- `controller-recovery.test.js` reproduce el bloqueo de la primera muestra. `aa-service.test.js` reproduce la espera de la proyección y verifica que el vídeo arranca antes de cualquier muestra, que la captura se activa al llegar la primera y que se retira al desconectar el mando. `drivehub.test.js` comprueba que Atrás sigue devolviendo el directo de TDT a la lista. Falta repetir el arranque en el i4 con el mando quieto.

## 2026-12-01 · Android Auto espera al arrancar en 0.2.28

- La 0.2.28 cancela ambas suscripciones FrontCCU cuando falla o se atasca la del botón Atrás. Si el socket se abre tras la retirada, el motor no recibe la primera lectura de la rueda y Android Auto sigue esperando aunque FrontCCU sí entregue el giro.
- El plazo de arranque y el reintento del proxy dependen de la rueda. Atrás conserva su propia suscripción y una respuesta tardía se retira al cerrar. Las dos regresiones reproducen la pérdida de la primera muestra con 0.2.28 y verifican el giro y la limpieza tras corregirlo con `node --test emulator/split/controller-recovery.test.js`.
- Pasaron 568 pruebas del simulador. Se cargaron los módulos de arranque del ZIP publicado en Node 8.16.2 y se comprobó en ese runtime que la rueda sigue entregando muestras tras ocho segundos sin respuesta de Atrás. Falta confirmar el mensaje que mostró el i4 y probar la apertura completa en la unidad.

## 2026-12-01 · Escala y recuperación del widget del cuadro

- Comparada la composición de CarLauncher Android `788be1ca`. Usa un 69 % del ancho para mapa, fundido desde el 54 % y ejes comunes para agrupar tiempo, temperatura HV, potencia y consumo. Cluster renderer usa un lienzo ID8 de 2240 × 896, con un recorte más estrecho en M. El mapa de prueba pasa de 594 × 510 a 780 × 622 y las lecturas se dibujan más grandes y separadas dentro de la región visible en normal y M. Se verificaron capturas de ambos recortes.
- El motor agotaba su ventana inicial aunque el renderer llegara tarde. También dejaba de solicitar el widget si el cuadro lo aparcaba después de mostrarlo. Ahora reintenta mientras BMWLauncher sigue visible, con un mínimo de cuatro segundos entre solicitudes, y retira el foco al salir. Se conserva la recuperación acotada durante llamadas. La variante de Cluster renderer debe anunciar `widget_focus: 2` para seleccionar la vista automáticamente.
- La fila del cuadro muestra el icono de batería y la temperatura sin «HV», separados por 24 píxeles. Conserva el ventilador a la izquierda durante el precalentamiento. Se revisaron las capturas con lectura normal, negativa y ausente. Pasaron 569 pruebas del simulador y el renderizado local con Node 8.16.2.
- Las pruebas ejercitan la disponibilidad tardía, un permiso perdido, la recuperación, la cobertura de la vista y la salida. Falta validar en el i4 el tamaño percibido y la selección física del cuadro.

## 2026-11-30 · Candidato de prueba del mapa del cuadro

- El widget mantiene una sola capa. La imagen de 1010 × 510 añade el mapa de prueba a la izquierda de la telemetría y actualiza cada zona por separado. El simulador comprobó que la telemetría conserva sus píxeles y coordenadas anteriores y que variar la velocidad solo redibuja el mapa.
- Se comprobó el tamaño y el envío de rectángulos con el cliente de Cluster renderer bajo Node 8.16.2. En la prueba local con 41 muestras, la preparación del cuadro tuvo p95 de 34,3 ms. Pendiente comprobar composición y rendimiento en el i4.
- La maqueta de calles está identificada en la imagen. Se encontraron teselas y patrones en los fragmentos de BMW, con coordenadas de cobertura verificadas. La geometría de carreteras todavía no forma parte del candidato.

## 2026-11-30 · Cámara de marcha libre para el mapa del cuadro

- El prototipo del simulador centra el coche y aplica los cinco niveles de zoom por velocidad de CarLauncher, su transición gradual y la espera de cuatro segundos antes de acercarse. Se comprobó a 10, 35 y 130 km/h con geometría sintética, fuera del paquete instalado.
- Las extracciones locales confirman los recursos EGO IC de BMW y la lectura de la opción de autozoom en NavigationBasic. Se encontraron páginas indexadas de siete miembros NHE con estadísticas de las tablas de mapa y enrutamiento. El inspector puede validar esas páginas sin cargar todo el fichero. Falta una copia íntegra para descodificar una tesela real. [Detalles y reproducción](NAVEGACION-MGU21.md#continuación--marcha-libre-y-zoom-por-velocidad).

## 2026-11-30 · Lectura de la cartografía NDS para el cuadro

- Se reconstruyeron en SQLite dos catálogos y diez bases regionales a partir de sus páginas ZV-zstd. Pasaron `quick_check`. El inspector local rechaza un fichero truncado y limita la reconstrucción a 512 páginas.
- Las consultas de la biblioteca de BMW separan dibujo, patrones y enrutamiento. Falta una tesela base íntegra para validar carreteras y superficies. Las pruebas se hicieron con copias locales, sin conectar con la MGU. [Hallazgos y límites](NAVEGACION-MGU21.md#cartografía-bmw-directa-para-el-cuadro--30-11-2026).
## 2026-11-30 · Iconos de temperatura HV del cuadro

- La fila usa una batería de coche horizontal con dos bornes y un ventilador azul independiente durante el precalentamiento. Centra el conjunto visible y alinea ambos iconos con la temperatura. Se reutilizan las aspas del botón HV de la pantalla central.
- Revisadas capturas del renderizador de software a escala 1:1 con precalentamiento activo e inactivo y con temperatura negativa o sin lectura. La prueba física en el i4 queda pendiente. La investigación del mapa independiente y las fuentes de datos de AA queda registrada en [Android Auto MGU21](ANDROID-AUTO-MGU21.md#mapa-independiente-para-el-cuadro--30-11-2026).

## 2026-11-30 · Correcciones de la revisión de estabilidad

- Se reunieron las ramas de listas de AA, audio de TDT, permiso de formato y precalentamiento. FrontCCU reintenta tras fallar al arrancar, retira las suscripciones pendientes al cerrar y acepta tramas agrupadas por el socket. El lector HV sustituye un proxy caducado al perder las lecturas e ignora sus avisos tardíos. Una reconexión no repite ninguna orden.
- TDT descarta las imágenes que vencieron mientras el PCM siguió avanzando. Un ensayo interrumpe solo el vídeo y verifica la imagen recuperada y la secuencia exacta de muestras. El ensayo HLS con FFmpeg, pérdida HTTP simulada y sumidero a 36.000 tramas/s entregó 4.991.200 bytes PCM consecutivos a partir de la apertura del sumidero, sin reiniciarlo. Antes de abrirlo descartó 78.448 bytes. Quedan pendientes el audio audible y la sincronía en el i4 con AA visible.
- El análisis de la guía y del índice de imágenes se ejecuta en auxiliares cancelables. En tres comparaciones de un índice de 20.000 entradas con Node 8.16.2 en Windows, la pausa máxima observada en el hilo de interfaz pasó de 300–1.175 ms a 35–91 ms. El resultado completo tardó 0,31–1,19 s antes y 1,09–3,02 s con el auxiliar. Con 6.000 alturas, el p95 local de preparación del dibujo bajó de 3,23 a 2,58 ms al reutilizar la geometría hasta la siguiente muestra.
- El cierre espera la escritura de favoritos y la caché de la guía. El historial limita la lectura a su tamaño admitido y avisa si falla el guardado, conservando el archivo anterior. El asistente solo guarda cancelaciones de solicitudes activas.
- Una lista estática de Maps toma el mando tras 180 ms si el fotograma sigue vigente. La prueba cubre la polaridad oscura sintética, el mapa y el teclado. Queda por contrastar el tema nocturno real. El permiso de formato de AA se adquiere y restaura exclusivamente desde el auxiliar en producción.
- Pasaron 562 pruebas con `node --test --test-concurrency=2 emulator/split/*.test.js`. Los 108 JavaScript propios de las apps y el motor pasaron la comprobación de sintaxis con Node 8.16.2. Se verificaron los auxiliares del manifiesto y la huella del binario PCM.

## 2026-11-30 · Cortes del sonido de TDT y cierre del auxiliar

- En cuatro intentos en el i4, ALSA aceptó entre 35.855 y 36.238 tramas/s frente a las 48.000 previstas. El auxiliar pasó más del 99 % del intervalo medido esperando tras escrituras. El foco BMW siguió concedido hasta que la app agotó sus reintentos y lo liberó. El vídeo continuó a unos 20 fps.
- Se aprovechan los huecos parciales de ALSA, se independiza la entrega de sonido del dibujo y se sigue la posición de audio cuando el dispositivo la comunica. Las pruebas cubren escrituras cortas, pérdida del reloj, recuperación de ALSA, una salida que vuelve a drenar y otra permanentemente bloqueada.
- En Windows se reprodujo una pérdida de 150 ms al retrasar el vídeo 190 ms. El audio corregido coincidió byte a byte con la decodificación de referencia tras abrir la salida. En el i4 quedó restaurado el auxiliar original tras el diagnóstico. El candidato requiere prueba audible con AA visible. [Mediciones y fuentes](TDT-AUDIO-MGU21.md)
- Con un segundo decodificador H.264 y la salida limitada a las 36.000 tramas/s observadas, la versión anterior reprodujo los cuatro cierres del auxiliar. El candidato mantuvo una única salida durante 40,7 s y entregó 5.522.444 bytes consecutivos de la señal sintética. La prueba con una salida completamente bloqueada conservó el vídeo y contabilizó la retirada del auxiliar. El binario final se ejecutó también en Linux x86-64. [Pruebas del auxiliar](https://github.com/javimagro/carlauncher/actions/runs/46485448869)
- En la comprobación final pasaron las 543 pruebas del simulador con un directorio temporal externo al repositorio. Los módulos de reproducción cargaron con Node 8.16.2. Se verificaron los permisos y las huellas de los 134 archivos del motor empaquetado.

## 2026-11-30 · MGU Store ausente y TDT sin imagen en el i4

- La 0.9.48 de MGU Store figuraba como actualización sin confirmar. Seguía el paquete en disco y el gestor conservaba el registro, los datos y el paquete de la 0.9.45. Faltaban tanto la entrada activa como el icono de la tienda. El campo `on` de `id8-live.json` contiene una fecha. Para saber si se puede instalar en marcha se contrastó el estado `ready` con el proceso actual del gestor.
- Se verificó el SHA-256 de la 0.9.48 publicada por el autor antes y después de la transferencia. El gestor instaló esa app en la sesión actual. Se verificaron la versión, el punto de entrada y la presencia en el menú. El usuario confirmó que el icono aparecía y que la tienda abría. iDrive y el gestor conservaron la sesión. [Paquete comprobado](https://github.com/robertnisipeanu/mgu-store/releases/tag/robertn_store%400.9.48)
- Antes de poder sintonizar, el enlace Wi-Fi estaba activo y BMWLauncher tenía acceso a su red. En una medición de 12,5 s con el auxiliar de la app, el catálogo respondió HTTP 200 y entregó 10.952 bytes sin completarse. La negociación TLS con RTVE quedó sin respuesta después de establecer TCP. Posteriormente el usuario sí recibió el canal y se pudo medir el fallo de sonido durante la reproducción.

## 2026-11-30 · Cortes de audio de TDT junto a Android Auto

- En el i4, tras quedarse fijo «El auxiliar no responde», el vídeo de TDT avanzó 515 cuadros en 25,73 s. En la resintonización siguiente BMWLauncher conservó el foco durante cuatro ejecuciones del auxiliar PCM. Los cuatro procesos seguían leyendo entre 143,8 y 145,2 kB/s frente a los 192 kB/s del directo. La app liberó el foco unos 31 s después de adquirirlo, tras finalizar el cuarto proceso. La lectura del identificador de fuente activa no estuvo disponible. [Medición durante la resintonización](TDT-AUDIO-MGU21.md#aviso-permanente-al-resintonizar)
- En otra sintonización con contadores dentro del auxiliar, los cuatro intentos reprodujeron el aviso intermitente seguido de silencio. ALSA aceptó de 35.855 a 36.238 tramas/s de las 48.000 necesarias. En los intervalos medidos, el proceso pasó más del 99 % del tiempo esperando tras `EAGAIN`. El auxiliar original quedó restaurado con su huella y permisos verificados, sin reiniciar iDrive. [Contadores de la salida física](TDT-AUDIO-MGU21.md#aviso-permanente-al-resintonizar)
- Con el reproductor de producción en el PC, retrasar el vídeo 190 ms descartó también 150 ms de audio. Con la misma emisión sintética y sin ese retraso, el descarte por recuperación del vídeo fue cero. En Windows, la decodificación H.264 de AA con GPU redujo el tiempo combinado de CPU de FFmpeg del ensayo de 3,422 a 2,625 s por cada 12 s de emisión. Falta comprobar qué ocurre en el instante del aviso de iDrive. [Escenarios y referencias](TDT-AUDIO-MGU21.md#microcortes-al-retrasarse-la-imagen)
- El simulador en modo directo permite escuchar el canal que reproduce TDTWorld desde el navegador. Se comprobó el audio de La 1 en Chrome y se acotaron las conexiones y la cola de cada pestaña. [Instrucciones de escucha local](README.md#vista-local)
- Pasaron 539 pruebas del simulador y se comprobó la carga del reproductor y del control de foco con Node 8.16.2. En una ejecución simultánea con Chrome falló la prueba de restauración de la vista «Datos» y quedó abierta. Pasó aislada y en la suite completa posterior. El banco de reproducción completó 250 cuadros tanto con la pausa de 650 ms en el hilo de vídeo como con la interfaz aislada. Solo en el primer caso se descartó PCM para recuperar el ritmo de la imagen.

- Ante el aviso de falta de fuente al reproducir TDT con AA visible, se siguieron por separado SmartX/PCM y el foco de BMW. En simulación, la lectura fallida aislada de `DynamicMediaPlayerMedia` se distingue de una pérdida confirmada de foco. El candidato conserva el permiso durante un fallo de lectura, comprueba el siguiente sondeo y se retira ante pérdida confirmada o dos lecturas fallidas.
- Las pruebas de foco ejercitan la recuperación de la lectura, la retirada y el rechazo a readquirir un foco ocupado. La prueba de sonido simultáneo sigue pendiente en el i4. [Resultados y señales de diagnóstico](TDT-AUDIO-MGU21.md#tdt-junto-a-android-auto--30-11-2026)
- Tras activar la revisión ENET, Android Auto registró `bridge-lease-expired` en el i4. El cliente del puente está en el bucle principal y envía una renovación cada 250 ms. Al faltar una durante un segundo solicita restaurar el formato y la integración vuelve a intentar tras confirmar el cierre. Una pausa simulada de 1.050 ms después de la última renovación reprodujo el mismo código y la restauración. En el PC con Node 8.16.2, los máximos de 25 análisis de la guía española y su catálogo de imágenes fueron 23,4 ms y 62,5 ms. El registro disponible no permite atribuir el retraso a la guía, al arranque de FFmpeg o a otra carga del motor en el i4.
## 2026-11-30 · Orden de precalentamiento del botón de BMWLauncher

- El usuario podía activar la batería desde Carga, mientras BMWLauncher mostraba el aviso genérico de orden fallida. Por ENET se observó modo automático, indicador apagado y restricción cero. Al activar desde BMW, el modo pasó a manual más automático y el bit de actividad se encendió unos 5,9 s después. La restricción siguió en cero.
- El esquema instalado define la orden como enumeración con nombre. El getter tipado devuelve nombres, el proxy de la app pasa el argumento al módulo SOME/IP y el manifiesto concede escritura. BMWLauncher enviaba el número 3. La revisión envía el nombre correspondiente y confirma el resultado con el feedback térmico del vehículo. Las pruebas rechazan órdenes numéricas y comprueban activación manual, conservación del automático, desactivación, restricciones y caducidad. [Contrato del botón](TELEMETRIA-MGU21.md#botón-de-preacondicionamiento-hv)
- Pasaron las 535 pruebas del simulador, entre ellas las 13 de precalentamiento. El módulo cargó con Node 8.16.2 y `Verificar-Preacondicionamiento-MGU.js` validó el catálogo. Los 17 módulos propios de la app OAP instalada coincidieron con la fuente de la 0.2.26 antes de preparar el candidato.
- El gestor omitió el primer paquete de prueba porque ya estaba instalada la 0.2.26. Se preparó el candidato OAP con la numeración 0.2.27 y SHA-256 `97f671ac9a8dc529c075d494cc00b253704f822e9ae092756a976a575c43fe66`. El gestor lo validó e instaló en vivo. Se verificó la orden simbólica en la aplicación instalada y se reinició solo el servicio BMWLauncher. Se conserva una copia de retorno de la 0.2.26.

- En la prueba del i4 se observó el apagado. El siguiente encendido no recibió confirmación. La batería marcaba 23 °C, ambos tiempos térmicos estimados valían cero y el menú de Carga de BMW terminó mostrando «Activar» en gris. El estado térmico para carga siguió indicando limitación condicional por frío. Ese indicador y la disponibilidad del botón BMW son datos distintos. Queda comprobar la activación cuando el propio menú la permita.

## 2026-11-30 · Márgenes de los avisos

Los avisos generales pasan de 460 a 508 px de ancho y de 68 a 84 px de alto mínimo. El simulador verificó los tres colores y el texto multilínea en los perfiles de 520 y 572 px. El generador de capturas del botón de batería recibe correctamente la severidad y la hora del aviso. La comprobación visual en la unidad queda pendiente.

## 2026-11-30 · Android Auto agota la espera del fotograma clave

- **Reproducción en la 0.2.26.** Con el teléfono ya conectado a iDrive, BMWLauncher llegó a `video-keyframe-timeout`. Dos intentos instrumentados recibieron 640 y 638 registros AAF1. En cada uno llegó un IDR con SPS y PPS antes del límite de SET. Se descartaron 27 y 28 registros iniciales respectivamente. Durante el plazo de espera llegaron 612 y 607 registros que dependían de un cuadro anterior. El capturador declaró cero pérdidas y el decodificador recibió cero cuadros.
- **Corrección.** El último GOP válido, acotado a 128 cuadros y 2 MiB, puede aportar referencias anteriores a SET si la sesión proporciona su tiempo exacto. El filtro `trim` de FFmpeg usa el PTS del mismo multiplexor MPEG-TS para impedir que el prerrodaje se publique. La primera imagen publicada sigue siendo requisito para habilitar los controles.
- **Verificación.** `node --test --test-concurrency=4 emulator/split/*.test.js` supera 526 pruebas. Sintaxis y carga correctas de ambos módulos en Node 8.16.2. FFmpeg 9.0.2 en Windows decodificó una muestra sintética de 40 cuadros con un solo IDR. Con el filtro solo publicó 10 cuadros blancos posteriores a SET. Sin el filtro salió también el tramo negro anterior. Sin el IDR no salió ningún cuadro. El FFmpeg instalado en el i4 anuncia el filtro.
- **Prueba en el i4.** Con el candidato temporal, el usuario confirmó que el mapa aparece dentro de BMWLauncher. El anillo de 1168 × 580 avanzó de 670 a 689 cuadros entre dos lecturas con un segundo de separación. La rueda respondió al repetir la prueba integrada. El toque todavía falló. Ambos controles funcionaron en Android Auto original a pantalla completa.
- **Vigilancia de vídeo.** Después del primer cuadro se observaron cierres `video-lost` tras el plazo de cuatro segundos sin registros de vídeo. Con una sesión supervisada, el trabajador acepta los informes periódicos del capturador como señal de vida durante las pausas. Conserva las salidas por pérdida de la sesión, por silencio del capturador y por llegada sostenida de datos sin imágenes decodificadas. La variante mantuvo el mapa al dejarlo quieto y la rueda lo actualizó en el i4, según confirmó el usuario. En la ventana medida el anillo avanzó de 566 a 769 cuadros en diez segundos. El escenario con un capturador sano y sin fotogramas se ejercitó por separado en el simulador.
- **Toque.** El contador del auxiliar registró dos pulsaciones y liberaciones, sin rechazos ni error de UDP. La sonda independiente confirmó 52 envíos táctiles y 13 del mando por MAIN, con retorno 0 y sin pérdidas de observación. El usuario vio que al pulsar A se escribía H. La proyección adaptada añadía al toque el margen izquierdo del vídeo. Ahora X se toma del contenido visible y se conserva la referencia vertical de Hmi8. Los ensayos locales comprueban ambos perfiles MAIN. En el i4 se aplicó el ajuste de X en el auxiliar temporal del perfil 1168 × 580, sin reiniciar. El usuario confirmó que el teclado escribe correctamente una letra a cada lado. Se retiró la sonda y se verificaron los hashes de los tres módulos originales.

## 2026-11-30 · El mapa de Android Auto al abrir TDTWorld

El i4 registró `bridge-lease-expired` en una sesión en la que se observó la reconexión del mapa. Faltan marcas de tiempo de la apertura de TDTWorld para identificar qué operación demoró esa renovación en el coche. En la versión 0.2.27 el mismo bucle procesa la apertura del catálogo y renueva el formato del mapa cada 250 ms. El puente caduca al cabo de un segundo.

En el candidato, el proceso de vídeo de AA se encarga del socket y sus renovaciones después de que el servicio confirme el foco. La prueba local abre la tarjeta con un catálogo de un canal. Introduce una pausa de 1.100 ms en la lectura de esa caché. La captura, la salida del decodificador y las respuestas del puente son sintéticas. El proceso auxiliar, el IPC de Node y el anillo de vídeo MGVF son reales.

| Windows, interfaz y auxiliar con Node 8.16.2 | Pausa medida | Renovaciones durante la pausa | Estado al volver a la interfaz |
| --- | ---: | ---: | --- |
| 0.2.27 (`e3f23b6`) | 1.108,3 ms | 0 | `bridge-lease-expired` y reconexión |
| Candidato | 1.112,8 ms | 4 | Misma sesión y superficie. El anillo avanzó 10 fotogramas. |

En esa ejecución, el mayor intervalo entre renovaciones del candidato fue de 295,2 ms. Al ocultar AA se observó una sola restauración. Con otra pausa de 2.200 ms el auxiliar restauró el formato antes de que volviera la interfaz, por su vigilancia de 1,5 s sin señal del servicio. Al cortar el IPC o faltar la confirmación del puente, la integración bloqueó una nueva adquisición. La comprobación reproducible se encuentra en `emulator/split/aa-tdt-lease.test.js`. Acepta `BMW_TEST_AA_REFERENCE` con la ruta de la versión de comparación y `BMW_TEST_AA_NODE` con el ejecutable para el auxiliar.

También se abrió la tarjeta en el PC con la guía española y su catálogo de imágenes en caché (203.449 y 84.280 bytes comprimidos), con las descargas deshabilitadas en el simulador y sin introducir pausas. Las dos versiones completaron la lectura y el análisis de ambos archivos en menos de 140 ms y conservaron la sesión.

La suite completa superó 541 pruebas con `node --test --test-concurrency=1 emulator/split/*.test.js`. Los cinco módulos instalados pasaron la comprobación de sintaxis de Node 8.16.2. El lector de MGU Store empaquetó los cuatro componentes y el enlace OAP con donante sintético resolvió 21 módulos.

Queda abrir TDTWorld varias veces en el i4 con el mapa ya visible, comprobar la continuidad y cotejar la hora de cualquier reconexión con el registro de AA. El ajuste se limita al formato de vídeo. El foco de audio de TDT tiene su propio diagnóstico.

## 2026-11-26 · Publicación de BMWLauncher 0.2.26

- GitHub confirma integradas las PR #25 a #28. Se conservan el foco validado del cuadro, la espera de controles de AA, la última lectura válida y el regreso a la lista de TDTWorld con Back. Se empaqueta desde `d43f6d91b30441035780d083d780ffbd758dff5f`, commit de `main` y de `v0.2.26`. La versión 0.2.25 se reservó para pruebas instaladas en el i4.
- 523 pruebas correctas y sintaxis de 125 módulos bajo Node 8.16.2. El lector de MGU Store valida los cuatro componentes del ZIP de BMWLauncher y enlaza el OAP con un donante sintético. El ZIP separado del cuadro emplea el ejecutable ID8 y el cliente del ensayo físico. El lector empaqueta el componente y la verificación del artefacto lo reconoce como apto para ID8.
- Descargados de nuevo los dos ZIP y `SHA256SUMS.txt`. Coinciden los bytes, el CRC de los archivos y los hashes de publicación. Android Auto y el mando físico de TDTWorld se probarán con la versión instalada. Los ensayos de cartografía y audio del otro checkout quedan fuera de la versión. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.26).

## 2026-11-30 · Pantalla de carga y selector de vista

- Android Auto muestra el texto de la fase sobre negro y una barra indeterminada separada del texto. Los errores conservan su código. El selector negro reúne Android Auto, BMW y Datos del coche sobre el mapa. La barra inferior reúne Inicio, preacondicionamiento y Ajustes.
- La última vista se guarda en `/var/opt/javi-carlab/screen-view` con renombrado atómico. La lectura inicial precede al armado de AA. Se verificaron el cambio de vista y la restauración de Datos en el simulador junto con capturas en 1960 × 520 y 1960 × 572. En el i4 se comprobó la disposición del selector sobre el mapa y la barra inferior con una variante temporal. Los ajustes visuales finales se verificaron en el simulador.
- `node --test --test-concurrency=4 emulator/split/*.test.js` supera 527 pruebas. Los módulos instalados pasan sintaxis en Node 8.16.2.
- La instalación ENET de la PR #30 sola reprodujo `video-keyframe-timeout` y luego un cierre de captura sin confirmar. La instalación conjunta con la PR #29 recuperó imagen y toque, confirmados en el i4. Ante fallos recuperables, la carga conserva el indicador y espera el cierre confirmado antes de reintentar con pausas de 1,5 a 12 segundos. El diagnóstico conserva los códigos en el registro. Los avisos breves usan el mismo fondo negro, borde y texto claro del selector.

## 2026-11-30 · Avisos breves y mando con Android Auto

- El aviso comparte un recuadro negro estrecho centrado verticalmente y admite varias líneas. Su icono usa el azul de carga para información, amarillo para avisos recuperables y rojo para fallos de la operación. Los emisores asignan el nivel al generar el aviso.
- La captura de FrontCCU conserva el giro, la pulsación y los botones en DriveHub mientras se muestra BMWLauncher con Android Auto. La autorización táctil de la proyección es independiente. El selector se maneja por toque en AA y conserva el mando en BMW.
- La integración MAIN recibe vídeo y estados de sesión, sin señal verificada de lista activa. En la documentación del simulador de Google el foco solo distingue vídeo, audio y navegación. La excepción de las listas de cargadores o destinos queda pendiente de identificar y comprobar. [Desktop Head Unit de Android Auto](https://developer.android.com/training/cars/testing/dhu#focus-management)
- El ensayo posterior obtuvo cinco imágenes de MAIN en el i4. Un candidato reconoce las dos clases de lista del perfil claro medido y descarta las tres imágenes de control. Las pruebas incluyen retirada de la captura, pérdida de disponibilidad y devolución del giro sin reutilizar una pulsación de AA. Falta la validación física. [Evidencia y límites](ANDROID-AUTO-MGU21.md#detección-de-listas-de-maps--30-11-2026)

## 2026-11-30 · Cuadro durante llamadas y actualización de Cluster renderer

- Tras actualizar Store y reiniciar, la unidad ejecutaba Cluster renderer 0.8.18. El cliente carecía de la extensión de selección del widget. Se activó la 0.8.13 del ZIP publicado, verificado por SHA-256, y se reiniciaron solo Cluster renderer y BMWLauncher. Se conservó en disco la 0.8.18 para revertir. El usuario confirmó que el widget volvió a seleccionarse al abrir BMWLauncher.
- En la reproducción, iDrive presentó el aviso telefónico y la llamada activa bajo el applet 33, estados 4 y 3. La 0.2.26 liberó el foco del cuadro al ocultar la pantalla central. El renderer dejó el widget en espera. La variante mantiene el permiso durante esos dos estados, permite una recuperación acotada al comienzo y vuelve a solicitar el widget al regresar a BMWLauncher si ya estaba seleccionado.
- En el i4, el foco se perdió con la pantalla de teléfono. La petición al comienzo volvió a mostrar el widget durante unos segundos, hasta que expiró al quedar sin confirmación de iDrive. Al colgar y regresar a BMWLauncher, el widget volvió a mostrarse y la nueva petición se confirmó. Sigue pendiente la continuidad visual durante la llamada. Se restauraron los módulos originales de BMWLauncher tras las pruebas y se verificaron sus hashes. El renderer compatible se mantuvo activo.

## 2026-11-26 · Gráfico de altura de Carlinkit y Back en TDTWorld

- Comparado `TripAltitudeChartView` de DriveHub (`39688a2`). La versión anterior dibujaba un relleno de opacidad uniforme y una línea de 2 px. Ahora usa el cian de la referencia, degradado vertical hasta transparente y trazo de 3 px con uniones redondeadas. La primera lectura muestra el relleno centrado de la referencia. Se compararon perfil variable, una sola lectura y recorrido llano en 1960 × 520 y 1960 × 572.
- El OAP solo observaba la rueda. El catálogo MGU21 036.010.004 y el desensamblado de Hmi8 con Capstone confirman que `statusPushButtonsState.frontOperationButton7` se traduce a `KEY_BACK` (2). El OAP envía una pulsación por flanco y TDTWorld usa el mismo cierre que «Volver», conserva el canal seleccionado y descarta respuestas tardías de la reproducción.
- `node --test --test-concurrency=4 emulator/split/*.test.js` supera 513 pruebas. Sintaxis de los ocho módulos instalados con Node 8.16.2 y carga de los siete que se pueden ejecutar fuera de iDrive. La comparación de píxeles limita los cambios al gráfico en ambos tamaños. Pendiente comprobar la pulsación física y el acabado en el i4.

## 2026-11-26 · Última lectura válida en el cuadro y DriveHub

- Una muestra HV fallida o caducada dejaba sin potencia al cuadro, aunque se hubiera dibujado un valor válido antes. La regresión del motor en segundo plano reproducía `undefined` tras el error.
- La sesión conserva cada medida validada para el cuadro, Trayecto y la franja «Ahora», también al reconectar el socket de telemetría. Admite cero y regeneración, conserva la unidad de cada medida y descarta las muestras retrasadas. Un reinicio de los contadores limpia el viaje anterior. La energía del trayecto se calcula cuando distancia y consumo llegan juntos y son compatibles. El diagnóstico sigue mostrando errores y caducidad, y el guiado, el precalentamiento y el historial reciben la telemetría vigente.
- `node --test --test-concurrency=4 emulator/split/*.test.js` supera 509 pruebas. Los cuatro módulos modificados pasan sintaxis y carga en Node 8.16.2. En el renderizado de software, la imagen del cuadro es idéntica antes y después de que caduquen potencia, temperatura HV y consumo. La pantalla central conserva batería y autonomía mientras el diagnóstico muestra «Sin actualizar». Comprobación física en el i4 pendiente.

## 2026-11-26 · Arranque y diagnóstico de Android Auto sin ENET

- Revisadas las transiciones de visibilidad y mando, `hmictl` y el contexto MAIN, protocolo 3 del formato Cinemo, captura, decodificación, toque y retirada. El emparejamiento del teléfono sigue perteneciendo a iDrive. `aa-capture --check` verifica el perfil y la disponibilidad de la captura, antes del armado real.
- Reproducidas pérdidas transitorias del permiso entre la precomprobación del capturador, su armado y la petición de contexto MAIN. Antes alguna ventana iniciaba captura con un permiso caducado o cancelaba el intento antes de recuperar el mando. Ahora cada transición comprueba sus requisitos vigentes. Si ya existe un intento, espera hasta cuatro segundos por la recuperación y cancela al ocultarse. El panel indica qué requisito falta, incluido el contexto anterior de iDrive, el mando OAP y la capa con toque. No cambia la caducidad del filtro ni se envían órdenes de foco mientras falta el permiso.
- El padre espera el cierre del worker y la entrega de sus mensajes finales antes de clasificar la salida. La pantalla diferencia el primer error del bloqueo por retirada incierta. Se mantienen la restauración del formato, la salida cooperativa y la prohibición de rearmar una captura sin retirada confirmada.
- Cinco casos de regresión fallaban en la base diagnóstica. `node --test --test-concurrency=4 emulator/split/*.test.js` pasa 514/514. Sintaxis de seis módulos instalados y carga de cinco con Node 8.16.2. Se repitieron las pruebas nativas portables ya compiladas, 342 de captura y 406 del puente. Las fuentes y binarios de producción nativos coinciden con `main`; las copias locales de Zig incompletas impidieron recompilar los tests en esta sesión.
- Pendiente con ENET: leer el diagnóstico temporal del i4 tras repetir la apertura con el mando activo. Confirmar la primera etapa que falla y retirar los dos módulos temporales. Los fallos reproducidos en el PC son compatibles con el síntoma, pero el código `capture-stop-unconfirmed` previo por sí solo no identifica la causa física.

## 2026-11-25 · Diagnóstico de capture-stop-unconfirmed en Android Auto

- En el i4 con la variante local 0.2.25, Android Auto integrado pasa de conectando a `capture-stop-unconfirmed`. Por ENET, en lectura, se confirmó `aapd` activo, el módulo de formato cargado y salida 0 al ejecutar `aa-capture --check`. El último registro propio indica 128 ventanas y no había sondas activas ni un dueño del bloqueo al consultar. El journal carecía del error que precedió al cierre.
- El supervisor registra el primer fallo, incluido el errno nativo cuando existe, y registra por separado el cierre que no pudo confirmar. El worker conserva la causa de su cierre y la valida antes de usarla. También registra recuperaciones acotadas y su tamaño solicitado. El bloqueo al no poder verificar la retirada se conserva.
- 508 pruebas del simulador superadas, incluida la regresión de fallo de captura seguido de error de cierre. La mejora es de diagnóstico. Falta obtener un intento con esos registros para localizar el fallo en el i4.
- Tras reiniciar para la prueba del cuadro, el usuario vio «Esperando los controles» y después confirmó «Captura activa» en Datos del coche. Entrar en Datos suspende la proyección. Se activó un registro temporal del worker y el enlace ENET se perdió antes de poder leer un intento posterior. Quedan pendientes la reproducción desde la vista AA con el mando activo, la lectura del registro y la restauración de los dos módulos originales del motor de prueba.

## 2026-11-25 · Mantener el widget durante la apertura de BMWLauncher

- La variante experimental renueva el foco una vez por segundo durante la visibilidad confirmada de BMWLauncher. Un permiso tarda como máximo tres segundos en caducar al interrumpirse la renovación. Si el cuadro no confirma la petición, caduca a los cuatro segundos desde el inicio. Ocultación, cierre, pérdida de foco confirmada o retirada de la escena cancelan la petición. Renovar una petición vencida no vuelve a enfocar. El cliente requiere la capacidad `widget_focus: 2`.
- Pasaron 511 pruebas del simulador y la suite C++ de Cluster renderer 0.8.13. El binario Linux x86-64 verificó GLIBC y GLIBCXX y se instaló temporalmente junto al motor con copias de ambos originales y un reinicio autorizado. [Compilación y artefacto](https://github.com/javimagro/carlauncher/actions/runs/45636767859)
- Prueba física con el i4 parado. Al iniciar en segundo plano, el destino siguió aparcado. En dos aperturas se mostró el widget y permaneció visible hasta que el usuario accionó el volante. El primer foco duró 15,7 segundos hasta el cambio manual. El registro marca pérdida de foco y retirada de la petición, sin reclamarla de nuevo durante esa apertura. En la prueba adicional, salir al menú de iDrive volvió a la vista de velocidad. El usuario aceptó este comportamiento y la variante quedó activa en el i4. Esta prueba acredita foco condicionado a la apertura central, no la persistencia de selección nativa entre arranques.

## 2026-11-25 · Comparar la selección del cuadro y el reloj de TDT

- La lectura `KombiIF.statusKombiSelection` de BMW pasa por los getters y las suscripciones OAP existentes con permiso `rs`. El diagnóstico muestra el código bruto vigente junto al estado de Cluster renderer. Descarta el valor sin asignar `65535` y las muestras caducadas. Para interpretar el código, comparar velocidad → widget → velocidad desde el volante con el renderer original. Si el código no distingue esas vistas, la lectura no sirve para implementar la selección del widget. La prueba física sigue pendiente.
- Verificación local: 511 pruebas con `node --test --test-concurrency=4 emulator/split/*.test.js`, catálogo MGU21 y permisos con `Verificar-Telemetria-MGU.js`, carga de ambos módulos con Node 8.16.2 y revisión de una captura del diagnóstico con código sintético. El lector del cuadro no necesita el renderer experimental y no ejecuta una orden de selección.
- En el i4 se instaló, con autorización, la prueba local 0.2.25 de BMWLauncher y su motor. Se generó sobre el ZIP público 0.2.24 verificado, con los tres archivos del diagnóstico de `ca988c0` y el motor configurado para activarse al reiniciar. `mgu-deploy check --artifact` validó ambos paquetes y enlazó el OAP con el SDK de la unidad. Tras actualizar la app en vivo y reiniciar una vez por NSM, se verificaron la presencia de la app, el motor 0.2.25 activo y la ejecución de Cluster renderer 0.8.13 original. El instalador conserva las copias de seguridad de 0.2.24.
- El usuario leyó `0 → 0 → 0` en `KombiIF.statusKombiSelection` al hacer velocidad → widget → velocidad. La interfaz indicaba en ese orden «Widget en espera», «Widget visible» y «Widget en espera». El registro de Cluster renderer confirma `parked → shown → parked` en la selección manual. Este campo de `KombiIF` no distingue las dos vistas en el i4.
- Consulta de solo lectura mediante `someip.node`, con el i4 parado. `HMIContext2.currentICWidget` devolvió `StateID=0, AppletID=0` con el widget visible y con velocidad. `currentICGraphicalContext` devolvió ceros en ambas vistas. `HMIContext` v1.3 no estuvo disponible en el intervalo de consulta. El catálogo describe `HMIControl.showNextICWidget` con un parámetro de iniciador y sin un identificador de destino. La selección persistente del widget sigue sin una interfaz verificada.
- RideTube hace que el vídeo siga el reloj del audio del reproductor BMW. En este i4 no estaba disponible `OapGenericMedia` en la prueba. La comparación física anterior con SmartX sí midió unas 47.400 muestras/s aceptadas al separar la decodificación, frente a unas 36.000 muestras/s con el reproductor de entonces. La siguiente comparación debe usar el mismo canal y la versión vigente, midiendo el avance PCM, vaciados y sincronía con el reloj de audio. [Evidencia de audio](TDT-AUDIO-MGU21.md#actualización-física-del-14-11-2026--0214)

## 2026-11-25 · Seleccionar el widget al abrir BMWLauncher

- Tras perder la selección en el cierre real del i4, el usuario eligió recuperar el widget al abrir BMWLauncher. El arranque automático del motor sigue ofreciendo y actualizando el widget. La orden de foco se arma al entrar, exige confirmación de la superficie central y se consume una vez por apertura. Si el cliente aún no tiene una oferta aparcada, puede esperar dentro de una ventana de cinco segundos.
- El primer parche compiló y pasó las pruebas C++ en Cluster renderer 0.5.9. La lectura posterior por ENET confirmó que el i4 ya ejecuta 0.8.13 con el mismo contenido anunciado, así que el candidato se actualizó a esa revisión. Negocia `widget_focus` y limita la petición al propietario de la imagen del widget de BMWLauncher. Usa `enableFocusRequest` con identificador propio y `disableFocusRequest` al confirmar, cancelar o agotar el plazo. El ajuste global sigue desactivado. [Parche y prueba de aceptación](tools/cluster-render/README.md)
- `node --test --test-concurrency=4 emulator/split/*.test.js`: 510 pruebas superadas. El simulador cubre arranque en segundo plano, apertura confirmada, caducidad, ocultación, reapertura, recuperación de la misma vista y compatibilidad con el renderer anterior. Node 8.16.2 cargó los módulos y el cliente, y comprobó las órdenes negociadas. La compilación de 0.8.13 pasó la suite C++ de upstream con GCC 7.5 y los controles ELF x86-64, GLIBC y GLIBCXX. SHA-256 del binario `17b1e0d84336f8197cba1dbbf9b6fc91e1179774b829319d812717d19ed25ace`. [Compilación y artefacto](https://github.com/javimagro/carlauncher/actions/runs/45627175253)
- Con el i4 estacionado, se activaron copias de prueba de renderer y BMWLauncher y se reinició la MGU una vez por el Node State Manager, con autorización. Confirmados los procesos, el widget aparcado al arrancar y el nuevo protocolo. Al abrir BMWLauncher a las 13:54:43 UTC, el cuadro mostró el widget tras 562 ms de la solicitud. Confirmó foco y el renderer retiró la petición. El cuadro liberó la asignación 533 ms después y mostró velocidad, según observación del usuario, sin tocar el volante.
- La solicitud DCSM permite mostrar el widget de forma temporal en este caso. El cuadro recupera la selección anterior al retirarla. El catálogo del i4 contiene `KombiIF.kombiSelection` para el paquete de instrumentos, pero el campo de contenido es UInt16 y falta comprobar la correspondencia con la selección manual y con los identificadores DCSM. No se probó ningún setter de BMW. La PR queda en borrador. Se restauraron y comprobaron los enlaces a los archivos originales en disco. Los procesos ya cargados conservan el candidato hasta el próximo arranque normal, sin ejecutar un segundo reinicio.

## 2026-11-25 · YouTube en MGU Store y audio de TDTWorld

- Descargados en el PC Bube y RideTube. Sus catálogos declaran iDrive 7. El catálogo actual de IterioDev carece de la app histórica `mgu-ytplay`. La comparación identifica dos referencias que usan el reloj del audio y una ruta de GPU específica de RideTube. Falta correlacionar los chasquidos del i4 con los contadores PCM, ALSA y foco. [Comparación de vídeo y audio](TDT-AUDIO-MGU21.md#referencias-de-youtube-de-mgu-store--25-11-2026)

## 2026-11-25 · Selección del cuadro tras apagar el i4

- En la comprobación del usuario, con BMWLauncher 0.2.24 el cuadro sigue recibiendo datos fuera de la app, incluso antes de abrirla. Al apagar con la vista personalizada y volver a arrancar, reaparece la vista de velocidad. iDrive conserva la selección de las otras vistas.
- Cluster renderer 0.8.9 (`9dbe31159a8c9c6dccd63c0a19346cb293246932`) registra `contentHide` y `contentRelease` por separado, pero ambos llegan al cliente como `parked`. La confirmación de foco queda en el registro del motor. El cliente puede ofrecer su widget y dibujar en él. El ajuste `id8_widget_focus` solicita foco en cada oferta, sin consultar la última selección. Sigue pendiente identificar una señal que distinga la deselección manual del apagado y una solicitud de foco puntual para ese mismo widget. [Port DCSM](https://github.com/robertnisipeanu/idrive-apps/blob/9dbe31159a8c9c6dccd63c0a19346cb293246932/native/cluster-render/src/dcsm27_port.cpp#L184-L216) · [Proveedor y eventos de foco](https://github.com/robertnisipeanu/idrive-apps/blob/9dbe31159a8c9c6dccd63c0a19346cb293246932/native/cluster-render/src/unit_idrive8.cpp).
- `node --test emulator/split/cockpit.test.js`: dos pruebas superadas de oferta, selección simulada y actualización de datos. El simulador no reproduce la preferencia de arranque de la unidad de instrumentos. No hay una traza de Cluster renderer de este i4 en las capturas locales consultadas.
- Para comparar en el i4, registrar primero el cambio manual widget → vista de serie con el coche encendido y luego el apagado y encendido con el widget seleccionado. Anotar hora y versión de Cluster renderer. Buscar para el identificador del widget los eventos `shown`, `hidden`, `released by the cluster`, `focus` y la siguiente oferta, junto con el arranque o la parada del servicio. Hacer la lectura con autorización vigente. La prueba de aceptación debe repetir el arranque con una vista de serie y comprobar que se conserva, además de comprobar que el mando puede cambiar después de una restauración.

### Lectura por ENET en el i4

- Confirmados BMWLauncher 0.2.24 y Cluster renderer 0.5.9. El registro del renderer está en `/var/opt/cluster-render/log/cluster-render.log` y su estado en `/run/cluster-render/status.txt`. Se leyeron ambos y el estado de systemd por SSH con autorización de solo lectura.
- A las 14:18:29 se mostró el widget y a las 14:18:31 quedó enfocado. En el cambio manual a velocidad, a las 14:18:58 se perdió el foco antes de retirar la asignación, con 567 ms de diferencia. En la primera prueba de apagar y volver a encender desde dentro, con la llave presente, se observó también el orden inverso. El usuario confirmó que la vista personalizada seguía activa al encender en ese caso.
- Kernel, renderer y BMWLauncher mantuvieron el mismo arranque y proceso. El último estado consultado fue `parked` con la capa de BMWLauncher esperando en el renderer. Eso demuestra que la MGU puede seguir ofreciendo el widget al perderse la asignación en el cuadro, sin reiniciar el proceso. El ajuste de foco de la 0.5.9 se lee al ofrecer el contenido y el protocolo de cliente carece de una solicitud puntual. La restauración debe distinguir el nuevo ciclo del cuadro de los cambios manuales y actuar únicamente sobre el widget propio. [Cluster renderer 0.5.9](https://github.com/robertnisipeanu/idrive-apps/blob/d2f9e61ad6985fe2c9b46c94232df30f1cf2a037/native/cluster-render/src/unit_idrive8.cpp#L63-L104).

### Repetición tras salir y cerrar el coche

- A las 14:24:43 la capa personalizada estaba `shown`. El usuario salió con la llave y cerró el coche. Durante la espera solo se observó el estado del adaptador Ethernet local. Al volver, el usuario confirmó que el cuadro mostraba velocidad y a las 14:26:51 el renderer seguía anunciando la misma capa, ahora en `parked`. El kernel y las dos invocaciones de systemd eran las mismas. El tiempo de actividad de la MGU avanzó unos 128 segundos. El ensayo demuestra la pérdida de selección tras salir y cerrar, con continuidad de los servicios de la MGU.
- El registro marca pérdida de foco y ocultación a las 14:24:52.660, una reaparición de 90 ms y retirada de la asignación a las 14:24:53.382. La pérdida de foco precede a la retirada tanto aquí como en el cambio manual. Queda descartado usar ese orden como criterio de restauración.
- La recuperación necesita una señal independiente para delimitar el ciclo del cuadro y una petición de foco puntual sobre el contenido ya ofrecido. Debe funcionar aunque la MGU conserve el mismo proceso y debe ceder ante una nueva selección del conductor. `VehicleCondition.statusConditionVehicle` es un candidato para observar la transición, pendiente de validar su correlación con el cuadro en este i4. Los ensayos fueron de solo lectura.

## 2026-11-20 · Publicación de BMWLauncher 0.2.24

- Integrada la PR #24 en `main`. El commit de la versión es `d473f0d69edd6d08494cd5edb8251bc3bb6dc169`. App y motor 0.2.24, Captura del mando 1.1.0 y Formato de Android Auto 1.0.0. Los ensayos locales de mapa y audio siguen en el checkout antiguo.
- Desde el checkout del commit se comprobaron 508 pruebas, la sintaxis de 125 archivos JS con Node 8.16.2, el lector de MGU Store y el enlace OAP con donante sintético. El paquete conserva el arranque OAP automático, el manifiesto RHMI 0.2.24 y el registro de trayecto en el motor.
- Se verificaron la etiqueta y los dos adjuntos publicados. El ZIP descargado tiene 23.738.022 bytes y SHA-256 `f6f229d71e404804fa58d5d8169d3576bb2c353af07add6dd35d08113070d9f5`. Falta contrastar en el i4 la visibilidad en segundo plano y la recuperación de la selección del cuadro al encender. [Release 0.2.24](https://github.com/javimagro/carlauncher/releases/tag/v0.2.24).

## 2026-11-19 · Trayecto completo al volver a BMWLauncher

- Contrastados `VehicleTripSessionRepository` y `SensorApiJourneyMapper` de BMWLauncher Carlinkit (`427786f4`) y `SensorSnapshotMapper` de DriveHub (`2a7755a`). El resumen BMWLauncher conservaba solo la gráfica de altura en su registro y el detalle de navegación consultaba métricas de previsualización durante el guiado activo. El motor registra ahora el resumen completo del viaje y el detalle enlaza distancia, tiempo, batería de llegada y paradas completadas con la ruta BMW vigente.
- El ensayo del cuadro cambia posición, pronóstico, consumo y potencia con la pantalla central cerrada. `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 508 pruebas. Las regresiones cubren las seis métricas, su caducidad, la escritura del resumen, las paradas completadas y el cambio de ruta. Sintaxis y carga comprobadas con Node 8.16.2. Se revisó el detalle de ruta en las paletas diurna y nocturna del simulador. Sigue pendiente la comprobación en el i4.

## 2026-11-19 · Cuadro y trayecto en segundo plano

- Al salir al menú de iDrive, el ciclo de la pantalla central cerraba Cluster renderer, detenía los observadores OAP y borraba la altura acumulada. La nueva prueba de sesión reproducía la falta de lecturas al arrancar con la pantalla central cerrada.
- El motor ofrece el widget al arrancar y conserva la capa al volver a iDrive. El instalador activa el arranque automático OAP. El historial de altura sigue muestreando al ocultar la pantalla central y se recupera tras un reinicio del motor dentro del mismo arranque, previa comprobación del contador BMW. Las observaciones del guiado continúan y la ruta activa permanece bajo control de BMW.
- `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 505 pruebas. Las regresiones cubren el arranque del cuadro sin abrir BMWLauncher, cambios de visibilidad, potencia bajo demanda, viaje y GPS, guiado activo y bloqueo de órdenes ocultas. Se comprobó la sintaxis de los módulos instalados modificados con Node 8.16.2. La comprobación en el i4 sigue pendiente, incluida la recuperación de la última selección del cuadro tras apagar y encender.

## 2026-11-19 · Integración de BMWLauncher 0.2.23

- Reúne PR19 (AA y TDTWorld), PR20 (energía del i4 y ensayo eléctrico local de AA) y PR21 (Radio FM/DAB). Se conservan las entradas de las tres tareas al resolver los conflictos de bitácora.
- App y motor pasan a 0.2.23. Captura del mando y formato AA mantienen versiones, IDs, dependencias y binarios de la versión anterior. El checkout antiguo permanece intacto. Sus cambios ya integrados o superados y los ensayos de mapa/audio se conservan allí.
- GitHub confirma las PR19–22 integradas. Desde el commit limpio `e21081e` se repitieron 499 pruebas y se verificaron 124 JS instalados con Node 8.16.2. El lector MGU Store validó los cuatro componentes y el enlace OAP sintético. La prueba de reproducción HLS entregó 250 cuadros y PCM al receptor de prueba, con cero reconexiones. Pendiente el contraste de sonido y AA en el i4.
- La etiqueta remota `v0.2.23` apunta al commit probado. El ZIP público de 23.734.734 bytes y la suma descargada coinciden con los archivos verificados. [Release de GitHub](https://github.com/javimagro/carlauncher/releases/tag/v0.2.23).

## 2026-11-19 · Auditoría de la comunicación de Android Auto

- Revisadas la adquisición y devolución de contexto MAIN por `hmictl`, el intercambio del protocolo 3 con el puente Cinemo, las fronteras de sesión y formato de la captura AAF1, la decodificación y la entrega de entrada por InputRelay y Hmi8. El emparejamiento inalámbrico es responsabilidad de la sesión original de iDrive. La muestra de captura disponible tenía un solo IDR en 342 cuadros. Si no llega un IDR válido tras el inicio del ajuste de formato, el diagnóstico es `video-keyframe-timeout`.
- **Devolución de MAIN.** El cierre del servicio detenía las consultas de contexto que la devolución necesitaba para solicitar y confirmar el cambio. Además, la señal de capa oculta del propio cierre abandonaba el contexto antes de devolverlo. Ahora, durante el cierre coordinado, el servicio conserva el propietario y sigue consultando hasta completar la devolución. Impide que una apertura pendiente se ejecute.
- **Retirada táctil.** El propietario podía dar por retirada la entrada antes de recibir el mensaje IPC final o incluso al fallar el envío de la liberación. El auxiliar espera el cierre de IPC y verifica la confirmación local. La devolución de MAIN espera esa retirada además de captura y formato. La falta de confirmación queda como error y bloquea adquirir otra sesión. Una indisponibilidad transitoria con retirada confirmada permite reabrir el panel y arrancar un auxiliar nuevo.
- **Verificación.** Seis regresiones reproducidas antes de corregirlas, incluida la secuencia SIGTERM con ocultación y confirmación HMI simuladas. `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 485/485. Node 8.16.2 pasó sintaxis de los cinco JS instalados modificados y carga de los cuatro módulos. Con Zig 0.14.1 y avisos como errores pasaron los 406 checks nativos portables del puente y los 342 del capturador. Quedan por verificar en el i4 el emparejamiento, el IDR de arranque, la recepción de mandos en Hmi8 y la devolución efectiva tras cerrar.

## 2026-11-19 · Auditoría de canales españoles frente a Carlinkit

- Comparados los 463 registros del catálogo en vivo antes del cambio con los 453 del catálogo español empaquetado por TDTWorld Android en la referencia local `456bb5d` (`channels_es.bin`, SHA-256 `e3913fbf7afb73115b4fbb3691f65d51c96274f275665d9efc076d8b2ba3ce04`). Se cotejaron nombres normalizados e IDs EPG, sin asumir que una coincidencia de guía implica la misma emisión. El catálogo presentaba 238 filas sin HLS/DASH directo admitido; varias se resuelven mediante sus proveedores. Se probaron señales nacionales, autonómicas y las alternativas candidatas de Carlinkit.
- **Mediaset.** Telecinco, FDF, Energy, Divinity, Be Mad y Boing aparecían sin HLS/DASH admitido y carecían de la resolución que ya se había añadido a Cuatro. Los siete reciben su propio código en el conector compartido `tdt-mediaset.js`, con prioridad a cualquier fuente directa existente. Con Node 8.16.2, el proxy TDT local y FFmpeg 9.0.2 todos entregaron audio y 50 fotogramas en dos segundos. En el PC también se comprobaron las seis cadenas Atres, La 1, La 2, 24h, Clan, Teledeporte, TRECE y El Toro TV. laSexta y Mega funcionaron con una alternativa anunciada por Atres.
- **Alternativas abiertas.** EsTuTele, 12TV Alicante, TeleVigo y Cocina Familiar tenían una alternativa HLS en Carlinkit. Se comprobaron imagen identificable, audio y vídeo en el proxy con los parámetros mínimos de la señal. En una toma más larga, 12TV Alicante entregó 149 fotogramas y audio en ocho segundos. Se conservan los límites del proxy y la selección directa primero. Telemadrid y Aragón TV quedan pendientes de fuente compatible validada. Varias señales locales anuncian puertos no estándar o requieren cabeceras del reproductor original.
- **Identidad del canal.** TDTChannels usa en seis grupos el mismo ID EPG para canales con nombre distinto. El catálogo español ya no fusiona sus fuentes, entre ellas Canal Sur Andalucía/Canal Sur 2 Accesible, Teledeporte/+tdp y las ocho ediciones de La 8. El primero conserva su ID y ambos conservan la guía. Las filas pasan de 463 a 475 al refrescar en el PC.
- **Verificación.** `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 479/479, incluido enrutamiento por código, precedencia de fuentes, identidad de señales y preservación de la caché. Node 8.16.2 pasó sintaxis y carga de bibliotecas; el ensayo real usa el proxy TDT y DNS del PC. Falta validar conectividad, imagen y sonido en la MGU.


## 2026-11-19 · Arranque AA y orden de TDTWorld

- En 0.2.22, el usuario confirma sensores correctos y AA original a pantalla completa. Dentro de BMWLauncher, AA termina con un error genérico. Cuatro no se ve y el orden de TDTWorld difiere de Carlinkit.
- **AA.** `bridge-state.c` inicializa `off` con época y generación cero antes de `Begin`. El applet MAIN puede estar visible antes de ese inicio. El cliente anterior rechazaba el aviso inicial como `bridge-status`, reproducido con el mismo JSON y `aa-format.test.js`. Ahora acepta `off` limpio mientras conserva la identidad del proceso y el plazo existente. Solo fija la época cuando arranca la sesión y espera un GET con baseline confirmada antes de SET. Una vez vinculada la época conserva la validación de cambios de sesión y el cierre/restauración. La vista muestra el código acotado del fallo y conserva los códigos de precomprobación de captura. Falta identificar el código real del i4 y probar arranques repetidos.
- **Cuatro.** TDTChannels publica una fila web sin HLS/DASH. La copia Android de TDTWorld (`456bb5d`, `ChannelStreamResolver.java`) obtiene la emisión oficial por sesión anónima de Mediaset y DAI. Se usa esa vía para Cuatro cuando no tiene una fuente directa. En iDrive las solicitudes salen desde el UID OAP y DNS de `mgu-uplink`, con límites y cancelación al retunar u ocultar. No se guarda el manifiesto de sesión ni se registran credenciales. Con Node 8.16.2 y FFmpeg 9.0.2 en Windows, la API autorizó CT y el HLS oficial decodificó 75 fotogramas en tres segundos, incluyendo pista de audio. Falta la prueba en el i4.
- **Orden.** Se aplica la lista por defecto de `CountryCatalogConfig.java` de TDTWorld a los seis países, tanto al catálogo nuevo como a la caché. Los canales sin rango conservan el orden del proveedor y se mantiene el último canal por ID. En el catálogo español en vivo se obtuvieron los 14 prioritarios en el orden de referencia, con Cuatro cuarto. Las preferencias personales solo existen en el dispositivo de origen.
- **Verificación.** `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 476/476. La nueva regresión de AA falla con el módulo de `HEAD` anterior y pasa con la corrección. Node 8.16.2 pasa sintaxis de los siete JS instalados modificados y carga de los seis módulos sin arrancar el servicio. No se ha conectado ni instalado nada en la MGU.

## 2026-11-19 · Prueba local de mensajes eléctricos de Android Auto

- Ante la falta de ENET, `tools/Probar-AA-Energia.js` usa el modelo de lecturas de BMWLauncher y una plantilla tomada directamente del checkout Android de Carlinkit. La plantilla permanece fuera del paquete. Los cuerpos 6 y 23 coinciden con la generación JVM del código Java de Carlinkit para los mismos valores. El sensor 23 completo ocupa 9.538 bytes.
- Se rechazan energía incoherente o caducada y plantillas truncadas. Se conserva el cero válido y se omiten autonomía y temperaturas ausentes. La prueba funciona con Node 8.16.2. `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 480/480. Pendientes el anuncio del modelo energético, la suscripción y envío por la sesión BMW, y la previsión de Google Maps en el i4.

## 2026-11-19 · Capacidad útil del i4 y planificación eléctrica de Carlinkit

- Comparados el receptor AAP y el planificador Google Navigation del BMWLauncher Android de Carlinkit, base `427786f4`. Comparten telemetría, pero las paradas las calcula Maps en AA y el optimizador propio en navegación Android. El receptor BMW de la copia MGU21 rechaza por rango los tipos de sensor 23 y 26 en su registro Cinemo. La ruta `ReportFuel` localizada deja ausentes nivel y autonomía. eRoute de BMW sigue sin devolver paradas en la prueba histórica documentada.
- Portada la lectura de `E5C7` del SME por el proxy TASU existente. Convierte energía disponible y capacidad útil a Wh, mantiene el ciclo de potencia y añade la pareja al diagnóstico en kWh. Refresco de 30 s con vista activa y caducidad de 60 s. La trama de referencia entrega 60,5 y 80,7 kWh. Respuestas truncadas o incoherentes y datos de una sesión retirada se descartan.
- `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 477/477. Sintaxis y carga de los módulos modificados con Node 8.16.2. Falta contrastar la lectura TASU con OBD en el i4 y confirmar la negociación EV con el teléfono y el cálculo de una ruta que precise recarga. [Comparación y estado](NAVEGACION-INTERFAZ.md#planificación-eléctrica-de-carlinkit-y-adaptación-al-i4--19-11-2026).
## 2026-11-30 · Frecuencia de altura y controles del directo

- `TripAltitudeSampleGate` de DriveHub (`39688a2`) y BMWLauncher coincidían en 60 segundos. El getter de posición de BMW ya se consulta cada 10 segundos. Por petición del usuario, el gráfico de BMWLauncher incorpora una altura válida cada 10 segundos y guarda el estado con esa cadencia. Conserva los 6.000 puntos más recientes en un archivo sobrescrito y reduce la geometría a la resolución del gráfico manteniendo los extremos.
- En directo, girar sintoniza aunque esté abierta la lista. Inclinar a la izquierda la abre o la cierra e inclinar a la derecha la cierra. Con la lista abierta, las inclinaciones verticales desplazan la selección y OK sintoniza. El botón físico Atrás vuelve al catálogo y detiene el directo. Se retiró «Volver» del reproductor.
- El estado de apertura, búfer o reconexión presenta un diálogo oscuro con una barra azul indeterminada sobre el área de vídeo y conserva el último fotograma cuando existe. Se mantienen los plazos de recuperación del reproductor. La comprobación física del mando y la recepción queda pendiente.
- Se verificó con `node --test --test-concurrency=3 emulator/split/*.test.js`, Node 8.16.2 y capturas a 1960 × 520 y 1960 × 572.

## 2026-11-19 · Radio FM/DAB al abrir, controles y favoritos de DriveHub

- Se comparó DriveHub Carlinkit (`2a7755a`): tocar una fila sintoniza, el corazón modifica el favorito y el filtro presenta solo las favoritas. En BMWLauncher, anterior y siguiente también sintonizan desde la tarjeta. Se corrigió un toque en una fila vacía que antes podía seleccionar la última emisora. La sintonía vuelve a resolver el ID y la posición BMW si se refresca la lista. Se guardan los favoritos y el filtro en las preferencias existentes.
- La apertura de BMWLauncher activaba las lecturas y no solicitaba la fuente. Ahora solicita una vez la fuente FM/DAB anunciada por BMW tras confirmar la capa y fuera de TDTWorld. Mantiene la última emisora y no abre una salida de audio. Falta confirmar sonido, volumen y reanudación después de TDT en el i4.
- El logo nativo se resuelve también entre listas con distintos identificadores. Se añaden 32 logos de respaldo de DriveHub, 59 nombres de cadena/RDS y preferencia por imagen BMW. Identificación y hashes originales en `radio-logos.json`. Si el catálogo no reconoce la emisora se conserva el icono de radio.
- `node --test --test-concurrency=2 emulator/split/*.test.js` pasó 478/478. Radio 38/38 en perfiles 520 y 572, doce capturas verificadas y 32 logos decodificados con el auxiliar real en Node 8.16.2. `Verificar-Radio-MGU.js` comprobó tres servicios y permisos contra el catálogo MGU21. La reproducción y los logos devueltos por BMW quedan pendientes de comprobación física.

## 2026-11-19 · Unificación y robustez de datos, AA y audio · 0.2.22

- **Síntomas del usuario.** A veces todas las lecturas permanecen esperando hasta reiniciar; AA solo conectó una vez; TDT alterna sonido limpio y chasquidos. No se ha capturado este fallo en la MGU durante el cambio y no se atribuye una causa física única.
- **Causas reproducidas en local.** Un fallo inicial de proxy no se reintentaba; disponibilidad/getter/suscripción sin resolver detenían esa lectura. AA rechazaba una adquisición si caducaba el contexto mientras comprobaba identidad o armaba captura. Ante contrapresión PCM breve se descartaban bloques completos y se continuaba con muestras posteriores.
- **Correcciones.** Generaciones de telemetría con plazo de ocho segundos, reintento a dos segundos, baja/cierre real del SDK, protección de respuestas tardías y reconexión de socket bloqueado. AA espera contexto reciente con cancelación y plazo, conservando los bloqueos por restauración incierta. Cola PCM de hasta 100 ms, orden de muestras, retiro de la salida al desbordar y reintentos existentes; no pausa ni reinicia vídeo. Una confirmación de foco tardía no reabre PCM después de perderlo.
- **Unificación.** Revisados los tres worktrees previos, `main` remoto y la PR16. Integrado el icono reducido (PR16 revisada sin hallazgos). El código pendiente del checkout antiguo ya está integrado o superado por correcciones posteriores: no se restaura el toast duplicado, ni se retiran AA, foco TDT, controles o regresiones nuevas. Se incorporan las notas de investigación de eRoute/RTTI que faltaban. El árbol original y sus cambios locales permanecen intactos. Las sondas y copias privadas no se convierten en funciones de producción.
- **Regresiones.** Suite de referencia: 456/456. Diez de los doce primeros casos nuevos fallan contra los tres módulos originales cargados desde `HEAD` mediante un hook temporal; pasan corregidos. Suite ampliada: `node --test --test-concurrency=4 emulator/split/*.test.js`, 472/472. Incluye descubrimiento inicial, getter detenido, cierre pendiente/fallido, reapertura inmediata tras ocultación, suscripción rechazada/tardía, identidad tardía, cancelación/espera HMI, contrapresión, desbordamiento, EOF y pérdida de foco.
- **Reproducción real en PC.** `Node 8.16.2 tools/Probar-Reproduccion.js FFmpeg-9.0.2.exe`: antes/después, 251/250 cuadros, cero vaciados y cero reconexiones; 13/14 avances durante el bloqueo sintético de UI. Receptor PCM: 2.284.800/2.275.200 bytes. Los contadores periódicos son instantáneas; diferencias de latencia/carga no demuestran una mejora medida en MGU. La regresión determinista de contrapresión conserva los 32 bytes PCM en orden con la cola, frente a pérdida de bloques en el original. No es sonido oído.
- **Compatibilidad.** Los 123 archivos JS instalados pasan sintaxis con Node 8.16.2; cargan los tres módulos de producción modificados.
- **Entrega y límites.** App/motor 0.2.22; mando 1.1.0 y formato 1.0.0 sin cambios binarios. Falta comprobar arranques repetidos, AA original/integrado, alternancia, recuperación tras fallo y TDT prolongada por altavoces en el i4. Sin SSH, instalación ni reinicio. Reversión: app y motor 0.2.21, conservando datos privados. El lector oficial Store en Node 8 acepta los cuatro componentes del candidato y el OAP enlaza 21 módulos con donante sintético; no acredita el SDK real en el coche. El empaquetado final se ejecuta desde el commit integrado limpio y se coteja al publicar.


- **Publicación verificada.** [v0.2.22](https://github.com/javimagro/carlauncher/releases/tag/v0.2.22), commit `8d4b9153ca0e0d3751389643592d6bb3d53725a7`; PR16 y PR17 integradas. Suite final sobre `main` limpio: 472/472. Lector Store acepta app/motor 0.2.22 y preloads 1.1.0/1.0.0; 21 módulos OAP enlazados con donante sintético. ZIP de 166 archivos, 23618809 bytes y SHA-256 `80725275216c5beb03ed1864ea0bbfc23b058e52a2553deb7f8c0d82f4620837`. Etiqueta remota, ZIP y suma descargados y cotejados. Sin PR de código abierta ni cambios de producción pendientes de esta tarea; el checkout antiguo conserva sus cambios locales.

## 2026-11-16 · Tamaño del icono de BMWLauncher

- A petición del usuario, la flecha de navegación se reduce un 10 % dentro del PNG transparente de 140 × 140 px. El escalado de alta calidad se centra con un margen adicional de 7 px por lado.
- Revisada la comparación con el original a 140 y 40 px y comprobado el recurso indicado por el manifiesto en el paquete fuente. Pasaron 456 pruebas con `node --test --test-concurrency=4 emulator/split/*.test.js`. Queda comprobar el tamaño en el menú físico de iDrive.

## 2026-11-15 · Ruta enviada desde My BMW y optimización de carga

- **Lectura en el i4.** Guiado activo con un único destino final y ninguna parada de carga. El resumen clasifica la ruta como normal y local. El mensaje original del teléfono no se capturó.
- **Prueba autorizada.** `Routing2.eRoutesOn` pasó de `false` a `true` y quedó activado. El guiado conservó identidad y destino. La previsión de llegada fue 0 % con `NO_EROUTE`, aunque el segmento tenía optimización habilitada y mínimos de 10 %. `ONLINE_ROUTES`, `EROUTE_CSP` y `EROUTE_LBS` figuraban no disponibles. No se modificó la ruta, el navegador ni las suscripciones.
- **Cálculo nuevo.** Mismo destino en una sesión propia con eRoute activa y reservas 10/10. El motor devolvió una ruta normal y local, `NO_EROUTE`, cero estaciones y un solo destino. Se liberó la sesión y permaneció el guiado original. NavController comprueba provisión `enabled` y `allowed` para eRoute. En ejecución ambos modos eRoute figuraron no disponibles. La causa anterior a esa indisponibilidad sigue sin determinarse. [Comandos, estados y trazabilidad](NAVEGACION-MGU21.md#cálculo-nativo-en-una-sesión-nueva--15-11-2026).
- **Causa inmediata confirmada.** Lectura de secciones de provisión y contraste de `ProvSigned.xml` y `ProvBackUp.xml`: `enabled=false` y `allowed=false` en eRoute, planificador y rutas online. Provisión OTA. El módem BMW estaba conectado por LTE. El respaldo observado tiene las mismas restricciones. Falta determinar por qué BMW provisiona el i4 así. Sin escritura ni compra. [Lecturas de provisión y conectividad](NAVEGACION-MGU21.md#provisión-eroute-y-enlace-de-datos--15-11-2026).
- **Simulación OTA local.** Quince casos pasaron al ejecutar en Unicorn las dos rutinas originales de provisión de NavController con secciones sintéticas. Ambos indicadores en `true` abren la configuración local. El parser también admite una configuración habilitada con dirección vacía, por lo que sigue pendiente validar el servicio y el cálculo con paradas. Sin conexión ni cambios en el vehículo. [Ensayo y límites](NAVEGACION-MGU21.md#simulación-de-una-activación-ota-aceptada).
- **OTA e ISTA.** Ghidra y el desensamblado de `Telematics` sitúan la validación de firma XML y certificado en la ruta OTA. Se identificó una entrada de depuración eRoute que recibe un booleano. El procedimiento de taller de BMW para RTTI separa la comprobación de la suscripción en Dealer Cockpit, el refresco de servicios y el diagnóstico con ISTA. Queda confirmar qué habilitación corresponde al bastidor y si BMW puede emitir una prueba temporal. No se enviaron provisiones, no se ejecutó ISTA contra el coche y no hubo compras. [Trazabilidad y fuentes](NAVEGACION-MGU21.md#firma-ota-y-alcance-de-ista).
- **Cadena del firmante OTA.** Contraste de Ghidra, Capstone y las importaciones ELF: `CryptoUtils` carga una CA raíz del vehículo y certificados intermedios, y usa `X509_verify_cert` con el `SignerCertificate` del XML. La fecha comprobada en esa ruta es la de la firma. Las fuentes públicas examinadas no acreditan un firmante de pruebas para esta MGU21. Sin conexión ni cambios en el i4. [Verificación de la cadena](NAVEGACION-MGU21.md#firma-ota-y-alcance-de-ista).
- **PMO frente a producción.** Con los certificados públicos de PSdZData `036.010.004`, `openssl verify -attime` aceptó PMO con la CA de depuración del kit SSH y lo rechazó con ambas raíces de producción, incluso al presentar la cadena de depuración. `Signing-CA1` pasó como control con `Vehicle-RootCA1`, la raíz que pide `Telematics`. No se usaron claves privadas ni se conectó al vehículo. [Prueba y procedencia](NAVEGACION-MGU21.md#firma-ota-y-alcance-de-ista).
- **Firmante de pruebas.** La revisión de certificados públicos de firmware, PSdZData, diagnosis y almacenes locales no encontró un certificado emitido por `Signing-CA1`. El candidato SWT/FSC de pruebas de 2048 bits falló la validación con `Vehicle-RootCA1` y `Signing-CA1` con error 20. Se abrió el contenedor protegido de ISTA y se verificó que su único certificado es el autofirmado `ISTA-Patcher`, rechazado con error 18 por la cadena de producción. Se contrastaron las comprobaciones separadas del verificador y la copia interna de `ProvSigned.xml` a `ProvBackUp.xml`. Queda sin validar una restauración completa en el vehículo. Sin nueva provisión ni conexión al i4. [Cobertura y límites](NAVEGACION-MGU21.md#firma-ota-y-alcance-de-ista).
- **Prueba en PC con Telematics modificado.** La rama final nativa rechazó la firma inválida con el original y la aceptó en la copia. Se repitió el rechazo después de restaurar el original y cotejar su SHA-256. Los consumidores originales habilitaron eRoute y rutas online, y notificaron configuración TPEG con permisos, URL, intervalo y países. El arnés forzó y comprobó la revocación al cabo de 24 horas simuladas. Sin ejecutar la ruta OTA completa, recibir incidencias o calcular paradas online. No hubo conexión ni cambios en el i4. [Prueba y límites](NAVEGACION-MGU21.md#ensayo-de-eroute-y-rtti-con-la-copia-de-telematics).
- **Respuestas simuladas por loopback.** El manejador OTA nativo recibió el XML sintético y el controlador eRoute admitió tres respuestas protobuf con un cargador inicial, anterior o posterior. Rechazó los controles vacío y malformado. Tráfico pasó los bytes de ensayo al punto de entrada del decodificador solo con privacidad permitida. Falta ejecutar el motor cartográfico y el decodificador para verificar decisiones y visualización en BMW Maps. Sin conexión al i4 ni a BMW. [Prueba y límites](NAVEGACION-MGU21.md#respuestas-de-provisión-ruta-y-tráfico-simuladas-en-el-pc).
- **Búsqueda de datos para el ensayo completo.** El inventario de ambos volúmenes y los archivos de diagnosis localizó solo el `ROOT.NDS` parcial de MGU21 y tres copias del catálogo vacío de Android. Las seis capturas de red pertinentes no aportaron una trama TPEG verificable. Sigue pendiente la reproducción del recálculo y de una incidencia en BMW Maps. Sin conexión al i4. [Inventario y cobertura](NAVEGACION-MGU21.md#respuestas-de-provisión-ruta-y-tráfico-simuladas-en-el-pc).
- **Mapas y muestras en Internet.** Se verificó la referencia Road Map Europe JOY para la MGU21 europea y el índice del ZIP 2026-4. Falta una copia con su contenido NDS verificable y una sesión funcional de BMW Maps en el PC. El decodificador de TISA validó una incidencia de INRIX y 39 mensajes de su muestra de referencia. NavController entregó intactas ambas cargas al adaptador con privacidad permitida y las bloqueó en el control. Siguen pendientes el recálculo y la visualización en BMW Maps. Sin conexión al i4. [Fuentes, reproducción y límites](NAVEGACION-MGU21.md#cartografía-y-tramas-tpeg-tec-publicadas).
- **Torrent y arranque en el PC.** El ZIP parcial de Europe JOY 2026-4 permitió verificar `ROOT.NDS` y el manifiesto `FullUpdate` para `MGU2` europeo. QEMU llegó a consola con el kernel `036.010.004`, la corrección de TSC en memoria y la imagen SD de ensayo. El enlazador bloqueó `NavigationBasic` y `NavigationFully` en `libsys_colibry_net.so.10` y `NavController` en `libdatabasepackage-5.so.5`. Se validó y reprodujo hasta el despachador una incidencia TPEG con caducidad a 24 horas. Quedan pendientes la descarga completa, el arranque de BMW Maps, el recálculo y la visualización. Sin conexión al i4. [Comandos y resultados](NAVEGACION-MGU21.md#descarga-de-europe-joy-y-arranque-de-la-mgu21-en-qemu).
- **Bibliotecas recuperadas.** Se localizaron las dependencias exactas en paquetes SWFK `036.010.004` del PSdZData, se verificaron los tres ejecutables contra las copias del i4 y se repitió el arranque en QEMU. El cargador resolvió los tres procesos. El arranque europeo alcanzó la fase temprana y anuncios de posicionamiento. El torrent continuó activo con el NDS parcial. Siguen pendientes guiado, recálculo y visualización de TPEG. Sin conexión al i4. [Registro del arranque](NAVEGACION-MGU21.md#bibliotecas-originales-y-arranque-de-los-servicios-de-navegación).
- **Guidance y Routing2 recuperados en la VM.** Las trazas reprodujeron el rechazo de las credenciales del router de pruebas. El perfil de loopback y la espera de los anuncios permitieron leer `Guidance` y confirmar `Routing2.eRoutesOn=true` tras la escritura local. El tramo sintético Madrid–Sevilla falló al deserializarse y el control vacío recibió la respuesta de la aplicación. El sintonizador de pruebas emitió la trama TPEG vigente y `Guidance` siguió informando cero incidencias. El torrent siguió activo. Sin conexión al i4. [Diagnóstico y ensayos](NAVEGACION-MGU21.md#diagnóstico-de-guidance-y-routing2-en-la-vm).
- **Destino BMW y servicio de tráfico en la VM.** Se repitió el cálculo con un `NaviContainer` original de 74 bytes y el esquema BMW de `TripDefinition`. `createRoutingSession` agotó el plazo de 55 s. Forzar el predicado de codificación en una copia de `NavController` restableció el anuncio de `TrafficInformation2`. Se activó su interruptor nativo y se verificó `ON_GENERIC` y `MESSAGES_REQUESTED`. La repetición TPEG dejó cero solicitudes al sintonizador y cero incidencias en `Guidance`. Sin conexión al i4. [Reproducción y límites](NAVEGACION-MGU21.md#destino-validado-y-publicación-de-trafficinformation2-en-la-vm).
- **Pendiente.** Obtener una eRoute con parada real en el i4 y probar inserción, adelanto y retirada ante cambios de previsión. Anotar tanto las paradas de BMW como el estado que recibe nuestro panel. [Evidencia y criterios de integración](NAVEGACION-MGU21.md#envío-desde-my-bmw-y-recálculo-de-paradas--15-11-2026).

## 2026-11-15 · ConnectedDrive: vigencia y prueba de tráfico RTTI

- **Estado.** En «Contratado» aparecen el asistente de luz de carretera, el control de crucero activo y los Servicios Remotos, los tres de vigencia ilimitada. En «Disponible» aparecen Connected Package Professional, TCI, RTTI y actualización de mapas. Queda por identificar la fuente de los avisos del cuadro y el HUD que el usuario atribuía a TCI.
- **Evidencia local.** Catálogo 036.010.004 y Hmi8 distinguen interruptor de tráfico, privacidad, disponibilidad y recepción. BMW describe RTTI como servicio en la nube provisionado por vía inalámbrica. No hay una activación local de RTTI caducado verificada ni una prueba de recepción online sin suscripción.
- **Prueba en el i4.** Lectura autorizada por ENET/SSH. Interruptor de tráfico encendido, `ONLINE_TRAFFIC=NOT_AVAILABLE`, privacidad `available=false` con `enabled=true` y `confirmed=true`, receptor `ON_GENERIC` sin mensajes. Sin configuración, instalación ni reinicio. [Contratos, resultados y verificación](RADARES-SERVICIOS-BMW.md#vigencia-y-activación-local-de-rtti--15-11-2026).
- **Ensayo temporal.** En la copia del firmware se contrastó la solicitud de refresco de provisión, los contratos SFA y el parámetro de vigencia de mensajes TPEG de laboratorio. No se encontró una orden de activación temporal de RTTI o TCI vinculada al i4. El parámetro TPEG actúa sobre caducidad de mensajes y no se ensayó en el coche. [Viabilidad de activación temporal](RADARES-SERVICIOS-BMW.md#viabilidad-de-activación-temporal-por-enet).
- **Refresco autorizado.** Se llamó a `updateProvisioning(USER_UPDATE)` por ENET en la MGU y en la unidad telemática. La MGU pasó de `UPDATE_ACTIVE` a `UPDATE_SUCCESS` en la comprobación a los 1,432 s. Tras las solicitudes, RTTI seguía indisponible y sin mensajes. El usuario confirmó que TCI seguía sin contratar. Sin compras, reinicio ni instalación. [Lecturas antes y después](RADARES-SERVICIOS-BMW.md#refresco-de-provisión-por-enet--15-11-2026).
- **Prueba comercial.** El usuario no vio opción a 0 € para su i4. Las fichas públicas españolas de RTTI y Connected Package Professional muestran contratación. Falta confirmación de BMW si dispone de una prueba para ese vehículo fuera de la oferta visible.

## 2026-11-15 · Icono de BMWLauncher en iDrive

- La entrada de BMWLauncher en el menú de aplicaciones de iDrive 8 usaba un cuadrado azul. `carlab.png` pasa a mostrar una flecha blanca de navegación inclinada hacia la derecha, con relieve gris y fondo transparente. El recurso conserva sus 140 × 140 px y la referencia del manifiesto.
- Revisadas las vistas a 40, 64 y 140 px. `node --test --test-concurrency=4 emulator/split/*.test.js` pasó 272 pruebas. Se comprobó que el paquete fuente y el OAP enlazado con donante sintético contienen el mismo PNG que referencia el manifiesto. Queda verlo en el menú del i4.

## 2026-11-15 · Recuperación AA sin borrar la última imagen

- La revisión de PR13 detectó que `aa-integration.stopJob()` anulaba la superficie aunque el productor conservara el último cuadro. Tres regresiones con integración, proceso, worker, productor y anillo reales reproducen la pérdida en el commit previo; se simulan únicamente BMW IPC y los procesos nativos.
- La recuperación desactiva entrada y cierra captura/decodificación, conservando un único anillo visible bajo responsabilidad del padre. El worker cierra su descriptor; el padre retira el archivo al recibir la imagen nueva, ocultar, cerrar o fallar. No se copian píxeles al hilo de interfaz ni se mantienen controles sobre una imagen detenida.
- `node --test --test-concurrency=4 emulator/split/*.test.js`: **456/456**. Se comprueba reemplazo, cancelación y rechazo de formato, incluyendo archivos conservados tras el cierre del worker y eliminación final. El cambio no acredita todavía recuperación física en la MGU; se incluye en la candidata 0.2.21 antes de publicar.

## 2026-11-15 · Preparación 0.2.21 para probar AA instalado

- El usuario solicita publicar la integración AA para probarla con ENET. App/motor0.2.21, filtro1.1.0 y formato1.0.0; se conserva la separación AA/BMW, barra de energía, formato por altura y retirada/restauración de MAIN. No se toca IC.
- **Fallo de instalación comprobado por SSH.** `hmi.service` estaba inactivo; `hmi8.service` ejecutaba Hmi8 sin drop-ins y sin javi-ccu-gate mapeado. El paquete anterior instalaba el filtro en el servicio equivocado. Se cambia únicamente el destino del preload a `hmi8.service`, manteniendo ID, guard y vencimiento. Regresión del manifiesto y validación del paquete deben exigir el servicio real. No se ha aplicado ni reiniciado el coche.
- `/tmp` comprobado root:root1777, aapd activo sin drop-ins experimentales y formato propio todavía no instalado. La instalación de los preloads difiere su carga al próximo arranque completo. No repetir el reinicio aislado de aapd que dejó los controles originales sin respuesta.
- Se integra la PR11 de Radio, revisada sin hallazgos. La copia principal de trabajo conserva cambios locales de otras tareas sin integrar; no se mezclan automáticamente con esta versión. Se publica desde el commit integrado limpio, con paquetes y hash verificados. El estado definitivo de publicación se comunica con el enlace de release.
- **Límite físico:** imagen/toque/rueda con formato ancho y tamaño adaptado se validaron en ensayos separados. Falta comprobarlos juntos en esta revisión instalada, restauración y alternancia repetida. Se distribuye expresamente como prueba, no como validación física completada. El micrófono sigue pendiente.
- **Verificación del candidato.** 453/453 pruebas JS; recompilación del puente con avisos como errores y406 checks portables sin fallos, mismo SHA-256 `f0f863…`. Los cuatro hashes de firmware de su perfil coinciden por lectura SSH. ZIP candidato de166 archivos; el lector oficial Store en Node8.16.2 acepta los cuatro componentes, y genera guard/drop-in para hmi8.service y aapd.service sin reinicio al instalar. Enlace OAP con donante sintético correcto; no acredita ejecución del SDK en la unidad.

## 2026-11-15 · Asistente: micrófono aún sin integrar y foco de respuesta corregido

- **Informe y causa.** El usuario recibe aviso de micrófono no implementado. La entrada física está pendiente: `assistantAudio.capture` permanece nulo sin una ruta explícita validada. No se atribuye a claves/proveedores ni se abre una sesión de pago sin micrófono. Se conserva «Escribir» y el aviso identifica BMWLauncher como origen de la limitación.
- **Corrección de salida.** El asistente no pedía el foco que TDT ya usa y rechazaba `audio-focus-wait` como error. Se activa `bmwFocus` para las respuestas y se tolera la espera antes de abrir PCM. Se reutilizan propiedad, liberación y cancelación existentes. Esta corrección no conecta el micrófono ni demuestra sonido audible del asistente.
- **Investigación local.** SpeechSink recibe micrófonos/referencias de eco a24kHz multicanal según coding10012, ligado al asistente BMW. Falta el perfil activo/PCM/canales y una ruta propia. ExternalDialog2 ofrece texto reconocido mediante una instancia registrada, pero no se ha acreditado una regla de dictado libre. No se ha elegido una entrada de llamadas, AA ni seguridad. Contratos, hashes, direcciones y límites en [ASISTENTE-MGU21.md](ASISTENTE-MGU21.md).
- **Consulta autorizada.** Sonda manual `tools/assistant-runtime/inspect-microphone.js`: ejecutada por stdin y contratos privados generados en PC, sin archivos en MGU ni métodos/setters/eventos. Recognizer v6 disponible en español, estado IDLE/WAKE_UP_WORD; no anuncia MESSAGE_DICTATION y no hay reglas de aplicaciones. ExternalDialogService2 disponible sin cliente activo; SpeechProjectedMode anuncia micrófono pero no asistencia activa. No se grabó audio ni se activó reconocimiento. `arecord`/`aplay` ausentes; ALSA físico solo BT; `natp` tiene mapeado el perfil SpeechSink de2mic+6referencias. Detalle en ASISTENTE-MGU21. SSH se ligó a Ethernet para evitar la ruta Npcap, sin cambiar configuración global.
- **Cierre de diagnóstico.** El binding retuvo vivo el primer proceso tras cerrar sus proxies; se retiró solo nuestra sonda comprobando identidad. El callback de stdout no terminaba en MGU: informe acotado síncrono y salida explícita, confirmada con código0 en una nueva lectura. El componente `natp` se copió al almacén privado para análisis local; no se incluye en Git.
- **Verificación.** La prueba de espera de foco falló antes del cambio y pasa después. Suite completa **452/452**; sintaxis Node8 en cuatro archivos, carga de bibliotecas sin arranque de servicio y cuatro contratos de lectura verificados. `Probar-AudioAsistente.js` entregó 384000 bytes estéreo48k desde96000 bytes mono24k a un receptor local. Revisada captura sintética del aviso. Falta integrar/validar entrada y salida física.
- **Estado y reversión.** Código local, sin publicación ni instalación. Consulta SSH autorizada terminada sin modificar configuración del coche, AA ni cockpit; SSH sigue abierto. Revertir el commit de esta revisión conserva las correcciones previas de navegación/radio/AA. La siguiente petición del usuario pasa a publicar AA; el micrófono no se presenta como terminado.

## 2026-11-15 · Radio: activación al seleccionar y metadatos desde la primera fila BMW

- **Síntoma.** El usuario ya ve emisoras, pero no suenan al pulsarlas y faltan logos. Trabajo local con el firmware descargado, sin ENET/SSH. Referencia inicial: 24 pruebas de Radio correctas; esas pruebas no reproducían los dos desajustes encontrados.
- **Activación contrastada.** Nuestra orden omitía `selectSource` si BMW anunciaba la radio como activa. Hmi8 solicita conexión de audio en cada selección explícita. Se elimina el atajo, manteniendo fuente anunciada→respuesta aceptada→selección por ID/posición BMW. Se distinguen rechazos de fuente/emisora y se cancela la sintonía si se cerró la app. Esta diferencia puede explicar silencio después de una interrupción; no hay confirmación audible de la corrección. No se abre PCM ni se toma TempMedia para Radio.
- **Metadatos y logos.** El cliente paginaba desde 0; la caché Hmi8 rechaza esa posición y el cliente BMW usa posiciones desde 1. Se pagina 1,33… con límite de 500 y se conserva el índice anunciado de cada emisora. La caché de logos conserva databaseID y devuelve Buffer; se mantiene caché→sintonizador y el cotejo de identidad. Se añaden dos diagnósticos acotados por petición (sin fila, sin bytes, error, tamaño o formato) y aviso separado de fallo de decodificación. **No se atribuyen todos los logos vacíos al inicio cero**: falta capturar el contenido que devuelve el coche. Evidencia/anchors/hashes en [RADIO-MGU21.md](RADIO-MGU21.md).
- **Recursos.** Se usa `shutdown()` real del SDK, esperando conexiones y desuscripciones pendientes; cada proxy se cierra una vez. Abrir/ocultar/cerrar la tarjeta sigue sin activar ni detener la radio original.
- **Verificación.** Las regresiones de activación, paginación y cierre fallaron antes de corregirlas. Radio pasa **32/32** y la suite `node --test --test-concurrency=4 emulator/split/*.test.js` **447/447**. Cuatro módulos cargados y comprobados con Node 8.16.2; `Verificar-Radio-MGU.js` valida tres interfaces/permisos y enums. Un PNG sintético atraviesa respuesta, transporte JSON y decodificador aislado real. `Previsualizar-Radio.js` genera seis estados y verifica mapa/barra sin cambios; revisada la captura de emisoras. No es una captura de recepción real.
- **Entrega y pendientes.** Local, sin publicar ni instalar. Falta probar selección por toque/rueda con radio activa y desde otra fuente, continuidad al salir, sonido y logos reales. Para revertir: revertir únicamente el commit de esta revisión; se conservan las correcciones locales anteriores de búsqueda, mapa y AA.

## 2026-11-15 · Búsquedas BMW bloqueadas antes de consultar el navegador

- **Síntoma y causa comprobada.** El usuario no obtenía cargadores ni direcciones. Nuestro helper pasaba `{}` incluso a métodos sin parámetros de entrada. El SDK interpreta el primer argumento de esos métodos como `timeoutMs`; el nativo lo rechaza con `Invalid timeout` antes de enviar la petición. Afectaba a `createSession`, `createPOISearchSession` y al comando explícito `stopGuidance`. Reproducido con el wrapper original aislado y confirmado por desensamblado de `someip.node`; no es una prueba de resultados en el coche. Evidencia, hashes y direcciones en [NAVEGACION-MGU21.md](NAVEGACION-MGU21.md).
- **Corrección.** Los métodos sin entradas se invocan sin argumentos. La búsqueda escrita configura su sesión con `INPUTMETHOD=HAPTIC`, `FEATURE=FTS` y `USECASE=HMI-FTS` antes de buscar, siguiendo el flujo confirmado de Hmi8. Se declara el permiso `setConfiguration` y se valida su tipo contra el catálogo MGU21. Cargadores conserva las categorías anunciadas por el coche.
- **Ciclo de vida.** Se usa `shutdown()` del SDK real, con compatibilidad con `dispose()` de adaptadores. Se esperan las bajas de eventos antes de cerrar el proxy y hay un solo propietario del cierre, también si la inicialización termina tarde. Se conserva el guiado iniciado; cerrar u ocultar búsquedas no lo detiene.
- **Verificación.** Seis regresiones nuevas reprodujeron los fallos antes de corregirlos: firmas sin entradas, cierre real, inicialización tardía, bajas pendientes, configuración previa y configuración rechazada. `node --test --test-concurrency=4 emulator/split/*.test.js`: **439/439**. Sintaxis y carga del módulo con Node **8.16.2** correctas. `node tools/Verificar-Navegacion-MGU.js RUTA_PRIVADA_CATALOGO`: **10 interfaces** verificadas, incluidas firmas, permiso y unión `stringParam`.
- **Estado y límites.** Corrección local, sin publicación, SSH ni cambios en la MGU/cockpit. Falta instalar una versión que la incluya y contrastar resultados de direcciones y cargadores. El dibujo del mapa BMW sigue pendiente de su ensayo independiente; esta corrección no demuestra cartografía visible. Reversión: revertir el commit de esta corrección, conservando los cambios anteriores de mapa y AA.

## 2026-11-15 · Mapa BMW: inicialización propia y confirmación del motor

- **Síntoma de referencia.** La vista propia creaba superficie negra y seguía en DLS 1; no se ha repetido en el coche durante este trabajo. La omisión de objeto 15 ya estaba corregida en una sonda candidata, todavía sin validar por ENET. Se conserva la integración AA local.
- **Hallazgo nuevo.** El flujo normal `MapController::start → ensureMapReadyToRender` del NavController 21.47 pide `INITIALIZATION` (FA94:3B, modo 0x42) con el handle propio y vector vacío. Exige éxito RPC y modo confirmado por handle mediante FA94:8002/grupo 2. Nuestra prueba iba directamente a VISIBLE. Se ha contrastado el pseudocódigo con ensamblador; **no se demuestra todavía que esta diferencia sea la causa única**. Direcciones, hashes y límites en [MAPA-ENSAYO-LOCAL.md](MAPA-ENSAYO-LOCAL.md#15-11-2026--fase-initialization-y-confirmación-de-modo-por-instancia).
- **Implementación local.** Nueva variante manual `--initialize-only`, una sola orden de inicialización y ninguna transición automática a VISIBLE. Suscripción filtrada por servicio, versión, tipo, longitud, handle nuevo y enum. Registro acotado de modo observado y retirada de la suscripción al cerrar. Se conserva la capa transparente, la liberación del handle propio y el supervisor. Si falta ACK del setter, la sonda devuelve 8 tras observar y retirar; no confunde retirada correcta con configuración aceptada.
- **Diagnóstico corregido.** El contador IVI cero también aparecía en mapas originales visibles; ya no se etiqueta como ausencia de cuadros. `imageValidated` sigue falso con contador cero, positivo o aviso de modo: hace falta ver cartografía real en la captura de la superficie propia.
- **Verificación.** `node --test --test-concurrency=4 emulator/split/*.test.js`: **433/433**. Los dos scripts finales cargan y pasan sintaxis con Node 8.16.2. C++14 compila con `-Wall -Wextra -Werror`, incluidas las regresiones constexpr de payload y descarte de eventos ajenos/malformados. ELF x86-64, intérprete Linux esperado, GLIBC ≤2.14 y GLIBCXX ≤3.4.22. SHA-256 **`79891c7fc83e532ed8261daf447dd9e421f324c7b8faf22b523262b779335d8e`**; herramienta y fuentes en `dist/map-manual-initialization/build.json`. El nativo no se ejecutó en Linux/MGU.
- **Pendiente y reversión.** Comparar VISIBLE e INITIALIZATION en instancias nuevas, contrastar ACK/evento, carga/proveedores y píxeles antes de hacer visible una capa. `--run` conserva VISIBLE y `--run-baseline` omite objeto 15. Sin SSH, instalación, cambios al cockpit ni publicación; estas sondas no se empaquetan en Store.

## 2026-11-15 · Integración local AA con formato, reapertura y cierre comprobable

- Tras recuperar el toque y la rueda de AA original con el reinicio completo autorizado, se continúa en local. El último intento de SSH no respondió; no se ha instalado esta integración ni se han ejecutado más pruebas en la MGU.
- Nuevo componente `javi-aa-format` 1.0.0, protocolo 3: preload de Store diferido al arranque completo, ABI/hashes fijados y solo dos perfiles MAIN. Cliente Node 8 con identidad PID/starttime, socket privado, renovación y restauración observada. La nueva conexión puede rearmar después de una restauración limpia mediante epoch/generación/secuencia exactos; no reinicia AA ni reutiliza confirmaciones antiguas. El servidor ignora IC. Fuente propia y licencia MIT, sin SDK ni firmware en el paquete.
- Captura y decodificación se arman por separado. En una muestra privada de 342 cuadros solo había un IDR: esperar otro después de confirmar el formato podía perder el único cuadro inicial. Se conserva el GOP producido durante la negociación, usando la frontera `setStartedNs` de CLOCK_MONOTONIC y el tiempo de captura AAF1; se descartan cuadros anteriores. El vídeo no etiqueta los márgenes: confirmar visualmente la recomposición sigue pendiente.
- La revisión reprodujo y corrigió dos fallos de cierre/vigilancia: una captura terminada por SIGKILL se aceptaba como retirada limpia, y un worker bloqueado podía conservar el estado de reproducción del padre. Ahora se comprueba el resultado real de la captura (incluida la salida 75 de recuperación con su mensaje terminal), se vigila la respuesta desde el padre y se propaga el cierre asíncrono hasta el servicio. La salida normal espera la retirada/restauración con un plazo de 15 s. Al desaparecer la capa se cede el contexto a AA original sin escribir encima de una elección del usuario.
- Verificación final: `node --test --test-concurrency=4 emulator/split/*.test.js`: **430/430**. Incluye la cadena real de módulos cliente/integración/worker/productor con interfaces nativas simuladas, REARM, frontera conservada por IPC, imagen antigua descartada e imagen durante SET conservada. Node 8.16.2 pasa sintaxis, carga y cierre real del worker. El puente pasa **406 comprobaciones portables**, compilación con avisos como errores y validación ELF x86-64/GLIBC ≤2.17. SHA-256: `f0f863bdfac6bf8746fb06f0b822017f5b30afd9bcb319b449b6e3cb50f236c8`.
- El lector oficial de Store acepta los cuatro componentes; el staging local contiene 166 archivos declarados, sin adjuntos ni registros privados. App/motor mantienen por ahora la numeración 0.2.20: este empaquetado es una comprobación local, **no una actualización publicada o instalable como versión nueva**. Falta comprobar permisos reales de `/tmp`, arranque completo con ambos preloads, varios cambios AA/BMW, imagen/toque/rueda conjuntos y cockpit sin cambios. Plan de ensayo y reversión en [tools/aa-format-runtime/TEST-PLAN.md](tools/aa-format-runtime/TEST-PLAN.md); no reiniciar `aapd` aisladamente.

## 2026-11-15 · AA ajustado a la altura: confirmado, controles por resolver

- El puente temporal write aplicó solo los márgenes MAIN 250/250/376/376. La captura 1168×580 muestra un AA recompuesto, con barra inferior. El usuario confirmó tamaño correcto y cockpit sin cambios, pero indicó que no responde al toque ni a la rueda. No se publica como integración terminada.
- El ensayo registró 20 gestos de nuestra capa y 733 cuadros decodificados, con primer ACK del auxiliar a 441 ms; esto no acredita que AA recibiera/procesara las pulsaciones. Se investiga la entrega y el foco antes de cambiar coordenadas por intuición.
- Restauración: done limpio del puente y captura posterior del formato ancho original antes de retirarlo. Override eliminado, aapd original activo y sin el preload experimental; SSH permanece abierto. La app instalada no se sustituyó. Cliente de ensayo: Node 8 y 13 simulaciones, incluida la serialización de GET anteriores al SET. Evidencia y límites en ANDROID-AUTO-MGU21.md.
- La comparación sin puente y con formato original también falla. Auditoría propia: 438 ACK aceptados, 16/406/16 UDP down/move/up, cero rechazos y lease del filtro ausente en 179 muestras. El usuario confirma falta de entrada también en AA original; reconectar el teléfono no la recupera. No se atribuye el fallo al nuevo tamaño. Tras comprobar cero procesos/sondas/preload propios y configuración original, se pidió y obtuvo autorización separada para reiniciar la MGU. Después del arranque se verificó aapd original activo, sin override, y el usuario confirmó toque y rueda recuperados. No repetir el reinicio aislado de AA: el análisis estático señala posible fallo al recrear InputRelay ante UUID ya existente, aún sin código de error observado en vivo.

## 2026-11-15 · Puente AA MAIN: carga temporal y baseline real

- Con autorización explícita se ensayó una variante sin escrituras. La primera carga falló por permisos: aapd es UID/GID 13006, no root. Se restauró el servicio original y se corrigieron la ubicación de la biblioteca, el guard de identidad y el directorio privado del socket, manteniendo el cliente root y sin cambiar la cuenta de BMW.
- Tras 217 comprobaciones y revisión independiente, la carga física reconoció factoría, callbacks y MAIN. Conectar el teléfono dejó la baseline pendiente; arrancar el vídeo MAIN produjo el registro seleccionado 1920×1080, insets 248/248/0/0, UiConfig 9. SET fue rechazado en la variante observe, sin estado sucio ni incertidumbre.
- El ensayo de vídeo cerró con 249 cuadros decodificados, sin pérdidas/incompletos/malformados declarados. Se retiró el override temporal y se verificó un proceso nuevo con el preload original y sin el puente. No se modificó IC ni se reinició toda la MGU. Ajustar el formato y comprobar su restauración siguen pendientes; no hay publicación nueva. Evidencia en ANDROID-AUTO-MGU21.md y registros privados fuera de Git.

## 2026-11-15 · Dos modos de mapa y ensayo AA de mayor resolución

- Petición: AA ocupa el panel izquierdo completo con energía debajo; BMW conserva iconos, búsquedas y ETA. Se retiraron los controles BMW y sus zonas táctiles del modo AA. Las opciones de fuente/foco, Datos, HV y salida se abren desde la barra sobre DriveHub. Capturas de ambos temas y alturas revisadas; 351/351 pruebas y sintaxis/carga Node 8.16.2 aprobadas. No está publicado ni validado instalado.
- El primer ACK táctil real a 840 ms explicaba el fallo con el timeout inicial de 700 ms. Se permite una espera inicial de 2000 ms sin entrada; tras ACK se mantiene 700 ms. La captura H.264 empieza en 120 KiB tras observar keyframes superiores a 60 KiB, manteniendo el límite máximo acotado.
- Ensayo alto: primer ACK 822 ms, 745 cuadros en la generación final, hueco máximo 235,9 ms y cero pérdidas/incompletos/malformados; sin recuperación de captura. Se restauró BMWLauncher y se retiraron sondas/auxiliares propios. El usuario no observó la comparación de nitidez; no se atribuye mejora visual confirmada.
- El anillo aumenta a 1536×448. La proporción ancha que entrega el teléfono todavía produce franjas; aumentar resolución no lo resuelve. Se investiga renegociación de márgenes MAIN en la instancia de aapd, con respuesta, restauración y aislamiento del cockpit. No se ha instalado ni ejecutado un puente para ello. Detalles y mediciones en ANDROID-AUTO-MGU21.md.
- Revisión de integración: se reprodujo una baja/alta de los cinco servicios OAP si el hide BMW llegaba antes del siguiente sondeo de la lease. El hide retira inmediatamente el registro HMI y comprueba la lease con una lectura nueva de hasta 50 ms antes de apagar datos/audio/mando. Error, respuesta antigua o plazo agotado cierran; no se renueva su edad de 700 ms. La combinación pasa 358/358 pruebas y Node 8.16.2. Captura del mando declara ahora 1.1.0 como dependencia para que Store no conserve el filtro antiguo; sigue pendiente cargarlo y validarlo en el coche.
- Repetición de 40 segundos con el panel izquierdo completo: el usuario confirmó imagen nítida, desaparición de la franja de AA por encima de nuestra capa y cockpit sin cambios. El contenido sigue pequeño y con franjas dentro del panel. Se registraron 18 gestos, 750 cuadros decodificados, máximo H.264 113.222 bytes, hueco máximo 520,4 ms y cero pérdidas/incompletos/malformados. La solicitud MAIN de Maps se completó: el retorno vacío es `retSchema: {}`, verificado en el SDK/catálogo, no un Struct vacío. No demuestra cambio de composición ni elimina franjas. Después: contexto BMWLauncher restaurado, cero sondas/auxiliares propios. No instalación ni reinicio.
- La primera sonda MAIN encontró `cfg=0`, `ui=0`, `mask=0` en la caché de VideoInterface. La revisión distinguió esa caché del registro seleccionado conservado por el adaptador VideoEndpoint. La segunda sonda (`0x132f48`) confirmó 1920×1080, márgenes H=0/V=496 y UiConfig inicial con máscara0x9, insets completos T/B=248,L/R=0. Un evento sin pérdidas en cada observación. Se descarta usar `GetMargins` de VI como baseline: debe conservarse el registro seleccionado y sus otros campos. No se aplicó SetMargins. La última imagen privada y la foto del usuario siguen mostrando Maps + Spotify; pedir MAPS no elimina Coolwalk. Se retiraron los observadores y se devolvió el contexto original.
- Se preparó geometría por generación para el futuro puente: resolución asíncrona acotada, crop/salida validados, mismos parámetros de imagen y toque, rechazo de respuestas tardías/cambios IPC y cancelación del gesto al sustituir frame. El servicio conserva el perfil actual; no activa los candidatos de encuadre. Suite combinada: 368/368, sintaxis/carga Node 8 y diff sin errores. UpdateUiConfig observado no se interpreta como ACK transaccional: la adaptación requerirá confirmar geometría dentro de la misma sesión. Contrato en tools/aa-runtime/GEOMETRY.md.

## 2026-11-15 · AA: entrada real en el panel y encuadre pendiente

- El usuario confirmó toque, arrastre y rueda dentro del lado izquierdo, con cockpit igual. Se usó el contexto MAIN original bajo una capa root temporal. Once gestos registrados; cierre por botón, vuelta a BMWLauncher y cero sondas/auxiliares restantes. No instalación ni reinicio.
- El usuario señaló mapa pequeño y franjas negras. El recorte panorámico se reduce a 960×280 y se encaja conservando proporción; aún no hay geometría adaptada al panel. Se investiga MAIN sin tocar el display IC. No se publica como trabajo terminado.
- Código local: capturador nativo con identidad/guardián, vídeo aislado MGVF, toque aislado con liberación de dedo, dueño del contexto, selector AA/BMW y foco AA/DriveHub, lease OAP y modo selectivo de FrontCCU. Falta cargar/probar el nuevo filtro y validar toda la integración.
- Se reprodujeron y corrigieron carreras de cancelación antes de aplicarse el cambio de contexto y de foco tras recuperarse la entrada. Se exige el filtro realmente cargado y un retorno fiable antes de abrir AA debajo de la capa.
- Referencia intermedia: 339 pruebas generales aprobadas antes de las últimas correcciones de ciclo de vida; el recuento no constituye validación final. Node 8 y pruebas específicas acompañan los cambios. [Evidencia y límites actuales](ANDROID-AUTO-MGU21.md).

## 2026-11-15 · AA visible a la izquierda, ensayo temporal

- Con ENET/SSH autorizados y coche parado se distinguió MAIN del AVB del segundo display. La lectura diferida de memoria perdía datos y BPF no está disponible. La captura síncrona acotada con uprobes/perf conservó SPS/PPS/IDR y permitió decodificar el vídeo central.
- Muestra de 342 unidades H.264 válida; ensayo final en la MGU con 421 unidades y 174 cuadros entregados al anillo. El usuario vio Google Maps a la izquierda y confirmó DriveHub/cockpit sin cambios. Se retiraron los recursos temporales y se devolvió el foco MAIN. No se ha instalado ni publicado una nueva versión.
- Fallo adicional: SIGSEGV del FFmpeg estático con pila musl predeterminada. Misma entrada/argumentos y único cambio GNU_STACK a 8 MiB en copia privada: salida correcta. Se deja el flag en `tools/tdt-runtime/build-ffmpeg.sh`, sin reemplazar aún el binario distribuido. Falta reconstruir y pasar regresión TDT antes de publicación.
- Nativo compilado con avisos como errores, ELF revisado, pruebas de ensamblaje/parser y muestra real decodificada. Una unidad superó 61.440 bytes y se descartó; hubo un DTS fuera de orden entre CPU. Coste total, sesiones largas, recorte adaptable, toque y mando siguen pendientes. Fuentes de diagnóstico, registros y muestras permanecen fuera de Git. [Evidencia y límites](ANDROID-AUTO-MGU21.md).
- Pasaron 272/272 pruebas generales, sintaxis del build y revisión del diff. Tras un reinicio realizado por el usuario, SSH volvió a responder y se verificaron cero auxiliares y ausencia de archivos, anillo y eventos temporales. No se ha cerrado SSH. Cambios locales en documentación/build; el binario publicado permanece intacto.

## 2026-11-15 · Foco del mando al pasar por Radio

- Al girar desde Trayecto, el segundo paso quedaba en Radio y enviaba una sintonización. Las regresiones reprodujeron ese giro y el que se recibía al cerrar un panel de navegación. El carrusel delegaba el giro a Radio aunque estuviese en el resumen de la emisora.
- El giro recorre el carrusel en el resumen y las filas cuando se abre Emisoras por OK o toque. OK o un toque en una fila sintonizan. Volver, inclinar a la izquierda con la lista abierta, cambiar de tarjeta u ocultar la app devuelven Radio al resumen. Se conserva el salto directo de los botones del volante y la prioridad de los paneles de navegación.
- Pasaron 272 pruebas del simulador, 24 de Radio en el perfil alto y la carga con Node 8.16.2. La herramienta de previsualización generó seis capturas de los estados de Radio. Queda comprobar el giro físico en el i4.

## 2026-11-15 · 0.2.20: rótulo, logos TDT y cockpit integrados

- Petición: esperar a terminar e integrar también los cambios del otro hilo. PR #7: rótulo completo con ocultación, recuperación por toque/OK y logos locales. PR #8: composición de cockpit ampliada, indicadores a la derecha a escala 1:1, transparencia y máscaras del arte. PR #9: iconos del mapa reducidos y ETA compacto de 334 × 150. Se conserva el foco de audio de la 0.2.19 y el resto de mejoras ya integradas.
- Los 2.068 archivos de logo originales se deduplican en 2.065 RGBA de 90 × 90. Verificados tamaño, descompresión y SHA del paquete; lectura asíncrona con un trabajo y caché acotada. El paquete y el índice se incluyen en el motor, con procedencia registrada. El límite por defecto de Store es 64 MiB para descarga y 200 MiB para construcción, superiores al tamaño de esta entrega.
- Validación conjunta: `node --test --test-concurrency=4 emulator/split/*.test.js`, 272/272 tras integrar también PR #9. Carga y sintaxis de siete módulos modificados con Node 8.16.2. Capturas propias de TDT 520/572, visible/oculto/sin guía, cockpit día/noche/sin datos y navegación en ambos perfiles. El cliente oficial de Cluster renderer 0.5.8 recibió 816.000 bytes iniciales y 243.200 al cambiar solo la potencia. Medición PC de esta composición: p50 10,10 ms y p95 15,73 ms, sin atribuirlos a la MGU ni afirmar una mejora de rendimiento.
- App y motor 0.2.20, filtro del mando 1.0.0. Empaquetado desde el commit limpio de `main`, revisión de dependencias y módulos, enlace OAP sintético y lector Store. Se verifican etiqueta, ZIP descargado y SHA antes de anunciar la publicación. Sin instalación, reinicio ni acceso SSH durante esta entrega.
- Pendiente físico: encuadre y recorte del cockpit, rótulo/logos durante una emisión real y audio prolongado al cambiar de canal. La cartografía BMW/AA y la muestra Cinemo no quedan resueltas por esta entrega. Reversión: reinstalar app y motor 0.2.19.

## 15-11-2026 · Iconos del mapa y ETA compacto

- Los seis símbolos de la columna del mapa pasan del 86 % al 70 % de su escala base. Conservan círculos separados y áreas táctiles de 50 × 50. El ETA pasa de 388 × 184 a 334 × 150, con texto principal de 31 px, secundario de hasta 24 y botones de 46 px de alto.
- Pasaron 272 pruebas y 24 de navegación y energía en el perfil alto. Se comprobaron los tres toques del ETA, el tamaño táctil de los círculos, Node 8.16.2 y las capturas de día y de noche en ambos perfiles.

## 15-11-2026 · Panel ETA de CarLauncher

- Con guiado activo, el panel 0.2.18 mostraba cinco iconos y el texto de llegada junto a la distancia. Se compararon las capturas Porcelain/Azure y `view_navigation_guidance_panel.xml` de CarLauncher Android (`427786f4`).
- El ETA reproduce la duración dominante, la distancia, la hora estimada y la batería de llegada BMW cuando está disponible. La fila usa las acciones finalizar, añadir parada y abrir detalles. Se retiran el engranaje y el encuadre del ETA. El panel queda a la derecha de la columna del mapa y el aviso de cartografía queda en el espacio libre. Añadir una parada desde el ETA lee el itinerario BMW activo para conservar el destino final y sus paradas manuales pendientes. El nuevo cálculo exige Iniciar para activar el guiado.
- La regresión comprueba los tres toques, el cambio de día en el reloj, batería del 0 % frente a sin dato y conservación del destino al añadir parada. Pasaron 262 pruebas con `node --test emulator/split/*.test.js` y 45 pruebas de navegación en el perfil alto. `node tools/Previsualizar-Navegacion.js` generó 26 capturas en cada perfil. Se revisaron los temas de día y noche y se comprobó la carga de los módulos con Node 8.16.2. Queda probar en el i4.

Registra aquí los cambios relevantes, las incidencias y las pruebas que ayuden a reproducirlas. La [arquitectura](ARQUITECTURA.md) describe las decisiones vigentes. Lee las entradas relacionadas antes de cambiar el mismo componente. Añade las entradas más recientes arriba y actualiza una incidencia abierta cuando se confirme su causa o se cierre.

## 2026-11-15 · 0.2.19: integración de audio y presentación

- Petición: publicar con todos los cambios terminados. Se parte de `main`, incorporando el foco TDT validado en el coche y las PR #4 (panel ETA y parada en itinerario activo) y #5 (barra de energía de 44 px). Se conservan destinos contextuales, mando, widget derecho, guardado atómico y todas las correcciones anteriores. El checkout antiguo sobre 0.2.11 conserva sus cambios locales; no se copia sobre la integración vigente.
- App y motor pasan a 0.2.19; Captura del mando conserva 1.0.0. Los tres módulos de foco se incluyen en el motor. Se empaqueta el commit limpio integrado en `main`, sin SDK, donantes sintéticos, firmware ni trazas privadas. La etiqueta, el contenido del ZIP, su suma y los tres componentes Store se contrastan antes de anunciar la actualización.
- Validación de la combinación: 270 pruebas completas con concurrencia cuatro, 50 pruebas de navegación en perfil alto y 52 capturas a 1960×520/572. Node 8 comprueba sintaxis y carga de los módulos afectados. Al incluir inicialmente `drivehub.test.js` en el perfil alto falló su aserción específica del área predeterminada de 520 px; esa prueba pasa en la suite normal y no se ha modificado para ocultarlo.
- El audio limpio se confirmó en ensayos temporales. Pendientes: integración instalada durante una sesión larga, cambios de canal, convivencia con otras fuentes y navegación física con los nuevos controles. La muestra finita Cinemo y la cartografía BMW/AA siguen sin resolver. Para volver atrás, reinstalar app y motor 0.2.18.

## 2026-11-15 · Audio TDT limpio con foco BMW y supervisor independiente

- **Síntoma y reproducción:** el reproductor de la muestra BMW no estaba disponible y TDT solo sonaba al volver a abrir el canal durante algunas pruebas. Con ENET/SSH autorizados y coche parado se compararon servicio, foco, recepción de la lista, apertura del archivo y errores reales del motor. No se instaló ni reinició desde las herramientas; el usuario reinició iDrive durante un ensayo.
- **Hallazgos:** MGU21 publica DynamicMediaPlayer, no MediaPlayer/OapGenericMedia. La lista sí llegaba al consumidor, pero el identificador ASCII de la sonda se convertía en una posición incorrecta. Corregido a ByteBuffer numérico 1, se observa pista 1/1 y apertura del archivo; Cinemo sigue rechazándolo con error 17 (recursos), también en MP3. No se atribuye ese fallo al formato ni a ALSA sin evidencia. [Contrastes y límites](TDT-AUDIO-MGU21.md).
- **Corrección del directo:** foco DynamicMediaPlayerMedia sin lista/PLAY junto al PCM de TDTWorld. El usuario confirmó sonido continuo y limpio en dos ensayos, el segundo con el nuevo código de foco. La apertura de ALSA espera a tener propietario y conexión válidos; el vídeo sigue independiente. Un supervisor separado devuelve el foco tras desaparición del cliente o del propietario, y la pérdida de foco no intenta apropiarse de otra fuente.
- **Caso de arranque:** después del reinicio manual, BMW conservaba CONNECTED/HAS_FOCUS con token, cliente y nombre vacíos y reproductor STOP. Se permite adquirir ese estado vacío/parado, conservando el rechazo de reproducción activa, propietario ajeno o datos incompletos.
- **Validación física:** cierre normal, SIGKILL del propietario y SIGKILL del cliente devuelven fuente libre/desconectada. Ensayos temporales sin alterar el cockpit ni instalar la app. La prueba programada para 90 s se interrumpió por el reinicio del usuario; no se presenta como una prueba completa de 90 s ni como medida de sincronía.
- **Validación local:** ocho regresiones de propiedad, respuestas tardías, arranque vacío, espera de foco, cancelación y pérdida de foco sin detener el productor PCM. Módulos cargados con Node 8.16.2. `node --test --test-concurrency=4 emulator/split/*.test.js`: **260/260**. Una ejecución previa con concurrencia predeterminada agotó la espera de preferencias de navegación, que pasó aislada. Sonda C++ compilada con avisos como errores; ELF y hash en el documento de audio. Los auxiliares nuevos están incluidos en el componente. Al terminar no quedan procesos ni archivos temporales del ensayo en la MGU; foco libre, conexión cerrada y SSH abierto.
- **Entrega y reversión:** cambios locales posteriores a 0.2.17, sin nueva etiqueta ni release todavía. La recuperación de la versión anterior consiste en volver al Motor gráfico anterior; no se cambia configuración BMW. Sigue pendiente instalar esta integración y validar una sesión prolongada/cambios de canal. El experimento de archivos por Cinemo sigue sin reproducir audio y no es el transporte usado para este arreglo.

## 2026-11-15 · 0.2.18: franja de energía, destinos, mando y cuadro

- La franja coloca en una línea los títulos de previsión y sus valores. El primer panel muestra únicamente batería y autonomía, incluido el porcentaje fraccionario completo. Los seis círculos del mapa pasan de 5 a 12 píxeles lógicos de separación visual, conservan una zona táctil de 50 × 50 y reducen un 14 % sus iconos.
- Buscar destino o lugar abre hasta tres sugerencias con el algoritmo de CarLauncher Android (`427786f4`). Los usos seleccionados y confirmados para guiado se guardan en local con la posición de salida cuando está disponible. Se conserva el NaviContainer para calcular tras elegir una sugerencia. La respuesta tardía tras cerrar la lista no abre la ruta. **Iniciar** sigue siendo explícito.
- En Radio, girar abría la lista y la inclinación podía llevar el foco a los filtros. El giro ahora sintoniza. Los filtros se pulsan y la inclinación vertical recorre las filas. TDT mueve su selección y sintoniza en el reproductor. DriveHub recibe el mando salvo con un panel de navegación abierto. Los flancos anterior/siguiente del volante tienen un mensaje separado comprobado contra el catálogo MGU21.
- Cuadro: se trasladaron tiempo, batería HV y potencia/consumo a los ejes derechos de la composición de CarLauncher, manteniendo el rectángulo ID8 del widget. La mitad izquierda se compone con alpha cero.
- Verificación local: 260 pruebas de `node --test emulator/split/*.test.js`, 60 del perfil alto, capturas de ambos perfiles y temas, captura del cuadro con y sin datos, sintaxis Node 8.16.2, permiso del volante contra el catálogo y empaquetado del motor con enlace OAP sintético. Queda contrastar el mando físico y la posición del widget en el i4.
- La app y el motor pasan a 0.2.18 y el filtro de FrontCCU conserva la 1.0.0. La distribución se prepara desde el commit integrado con la app OAP fuente y los dos componentes nativos. La reversión consiste en reinstalar la app y el motor de la 0.2.17.
- Antes de etiquetar se reprodujo en Windows que un lector con el archivo abierto puede bloquear `rename` con `EPERM`. El guardado reintenta el reemplazo atómico con un límite de cuatro reintentos. La regresión fuerza el primer fallo y comprueba que se conserva el cambio realizado mientras cargaban los ajustes.

## 2026-11-15 · Altura de la barra de batería y autonomía

- La franja inferior pasa de 70 a 44 píxeles lógicos y el mapa gana 26 en ambos perfiles. El texto de los valores y los iconos mantienen su tamaño y siguen centrados en el alto disponible.
- Pasaron 260 pruebas de la suite y 36 de navegación, energía y avisos en el perfil alto. Se comprobaron capturas antes y después a 520 y 572 píxeles, con los temas de día y de noche y una ruta con parada. DriveHub se mantuvo idéntico píxel a píxel. Los módulos cargaron en Node 8.16.2.

## 2026-11-15 · Integración de cambios entre worktrees

- El checkout principal tenía cambios locales sobre la 0.2.11. El segundo worktree terminó su publicación en 0.2.17 y quedó limpio. La comparación a tres bandas con `origin/main` confirmó que los cambios funcionales del primer checkout ya estaban integrados o tenían una revisión posterior. Se preservó la implementación publicada, incluidas la vista alta, la prueba BMW de audio, las previsiones BMW y la corrección TASU.
- Se incorporaron la documentación pendiente y las sondas manuales de mapa y audio, junto con sus regresiones. El mapa de ensayo mantiene la opacidad a cero en todos los modos. Las herramientas siguen siendo externas al paquete de Store. El flujo de trabajo en paralelo y publicación quedó en [AGENTS.md](AGENTS.md#trabajo-en-paralelo-y-publicación-desde-cualquier-hilo).
- Antes: 246 pruebas en la 0.2.17. Después: 252 con `node --test emulator/split/*.test.js`. Node 8.16.2 cargó los tres scripts manuales y pasaron los verificadores del catálogo MGU21 de navegación y telemetría. Las dos sondas compilaron con Clang 19.0.1 y avisos como errores. ELF64 x86-64, intérprete `/lib/ld-linux-x86-64.so.2`, dependencias vSomeIP, libstdc++, libgcc, libc y pthread, GLIBC 2.14 y GLIBCXX 3.4.22 máximas. El ELF de mapa conservó el hash `62ef402db58c5a68b41165c6a835f4e5e452c602e2ca836fb9c767e20e0c8437` y el de audio `bd8fd4d33b51407b9031f701572b114e7be66a13732b3677aa7fd4550fe820fb`. Compilación cruzada, sin ejecutar las sondas en el i4.

## 2026-11-15 · 0.2.17: previsión BMW, barra de energía y prueba nativa de audio

- **Petición:** probar la ruta MediaPlayer de RideTube y publicar; aumentar la franja de energía 30 px, subir toast 50 px, quitar el pie de indisponibilidad y compactar/ocultar paneles sin guiado/paradas. El usuario pidió usar la previsión energética BMW y habilitar la planificación eléctrica del coche.
- **Interfaz:** barra 70 px, letras/iconos mayores, paneles alineados a la izquierda según contexto. No aparece Sin previsión ni datos de demostración. Retirado el pie duplicado; el centro mantiene la indisponibilidad real de cartografía. Adaptada la posición de zoom al nuevo alto, detectada por regresiones de límites táctiles. Capturas 1960×520/572, día/noche, sin ruta/con destino/con recarga y toast.
- **Batería prevista:** nuevo observador Routing2 para CHARGING_INFO de todos los segmentos, enlazado a ruta/segmento, con caducidad, cancelación y validación. Se contrastaron porcentajes 0..100 en los getters de CNaviRouteInfo de Hmi8. Por SSH llegó una previsión real de 0 % al destino y NO_EROUTE; la petición antigua Routing no entregó evento y no se usa para esta integración. Guiones en kilómetros previstos, sin extrapolar SOC ni mínimos configurados. Ver NAVEGACION-MGU21.
- **Recargas originales:** con autorización explícita, único cambio eRoutesOn false→true por el setter normal. Se mantuvo tras releer y tras el recálculo manual del usuario; sin embargo, el trayecto siguió publicado sin planificación eléctrica. No se considera restaurado el servicio de recargas ni se modifica su licencia.
- **ENET:** los intentos automáticos fallaban; vincular a la IPv4 y al índice Ethernet permitió descubrimiento y SSH. No se modificaron rutas, adaptadores ni configuración global. Sigue abierto SSH según petición previa.
- **Audio:** muestra finita explícita, captura en auxiliar, WAV completo, reloj BMW y liberación de recursos propios. Bridge privado, heartbeat y límites; no iniciar automáticamente ni barrer conexiones de otros. El ensayo real completó la muestra; CommandControl aceptó conectar, pero MediaPlayer/OapGenericMedia siguió no disponible, también en lectura directa. Se retiró nuestra conexión y se comprobó la original. No hubo reproducción audible. No se instalaron paquetes ni se reinició la unidad.
- **Verificación:** 246 pruebas locales, permisos de navegación contra catálogo privado, verificación Node 8.16.2 y enlace/lector Store antes de publicar. Reproducción local del directo con fallo HTTP y bloqueo UI: 250 cuadros, cero vaciados/reconexiones, hueco máximo del presentador 58 ms. No se confunde con sonido del coche. Regresiones nuevas de fuente ocupada, WAV rechazado, servicio ausente, cancelación tardía, limpieza, reloj, escala, segmentos y caducidad.
- **Paquete verificado:** enlace OAP sintético de 20 módulos; lector Store con los tres componentes `ok:true` en Node 8.16.2. ZIP de 136 archivos, 10.538.081 bytes, SHA-256 `1439e1a7d2e7ad06b3988d2c93b613688fef6b40ba6642098be1efbf32b9b9b5`. SDK y donante sintético solo en artefactos locales ignorados; no se publican. Una respuesta parcial de energía no atribuye una recarga posterior a la siguiente parada aún desconocida.
- **Entrega:** app y motor 0.2.17; gate 1.0.0. Firmware, capturas y configuraciones privadas fuera del árbol. Publicación se confirma tras contrastar etiqueta y hash remoto. Reversión: reinstalar app/motor 0.2.16. Pendientes: previsión positiva y ruta con recarga reales, disponibilidad del reproductor nativo, audio continuo sincronizado y cartografía propia.

## 2026-11-15 · Entrega 0.2.16: activación de la vista alta

- **Petición:** publicar la corrección para aprovechar la franja superior de BMWLauncher. La investigación anterior detectó que 0.2.14/15 solo incluían el perfil de simulador, sin activarlo en la unidad.
- **Implementación:** unidad systemd pide el perfil alto. Hooks de mgu-deploy >=0.7.0 añaden/retiran un bloque propio de `touch_area=0,0,2880,840`; conservan `app_area` para las otras apps. Solo la capa de BMWLauncher usa el nuevo PLACE. No se activa overlay ni se alteran capas del cockpit.
- **Reinicio y reversión:** el hook marca reinicio pendiente en `/run` antes de escribir y no reinicia servicios. El proceso conserva 520 de alto hasta el arranque siguiente; después habilita 572 solo con configuración válida. Escrituras atómicas, idempotencia, retirada del bloque propio y rechazo de áreas personalizadas incompatibles. Reinstalar 0.2.15 mediante Store y reiniciar revierte el ajuste.
- **Verificación:** regresiones de instalación/retirada, configuración ausente/personalizada/modificada, dimensiones centrales, casita en la franja ganada, ocultación y recuperación. Capturas locales comparadas a 1960×520 y 1960×572. Node 8.16.2 carga los módulos y ejecuta el ciclo real de escritura/espera de reinicio/retirada sobre archivos temporales. Sin nuevos binarios nativos.
- **Resultado final local:** 232 pruebas correctas; lector Store empaqueta los tres componentes con `ok:true` en Node 8.16.2; enlace OAP sintético de 17 módulos. ZIP de 131 archivos, 10.525.756 bytes, SHA-256 `bcc35572fe256db53392fa6b3e2880b74da1c6b674a528def37374ab4dc0cea6`. Los auxiliares y hooks están incluidos; SDK y paquetes sintéticos quedan fuera de la publicación.
- **Entrega:** BMWLauncher y Motor gráfico 0.2.16; Captura del mando 1.0.0. Se conservan la investigación documental AA/RideTube y las correcciones de 0.2.15. Se verifican suite completa, lector de Store, enlace OAP sintético, ZIP y publicación remota antes de anunciarla.
- **Pendiente:** validar cobertura real de la barra, toque, casita y cámara en el i4. No se ha accedido por ENET/SSH ni instalado/reiniciado el coche. El sonido TDT y la imagen BMW/AA siguen pendientes; esta entrega no los presenta como resueltos.

## 2026-11-15 · Por qué la actualización conserva la barra superior BMW

- **Síntoma:** el usuario esperaba la vista alta acordada en el chat «Cambios esteticos sencillos», pero la versión instalada conservaba la barra superior.
- **Contraste:** leído ese chat y comparadas las etiquetas 0.2.13, 0.2.14 y 0.2.15. La 0.2.13 fija 520 de alto. Las dos siguientes contienen el selector `JAVI_DRIVEHUB_TALL=1` para 572; ninguna lo activa en la unidad systemd ni configura mgu-render. El chat original solo daba por lista la vista en el emulador y dejaba pendiente la activación física.
- **Causa demostrada en la entrega:** la actualización instala soporte optativo, pero conserva el perfil normal. mgu-render limita el toque normal de ID8 a `0,76,2880,764` y anuncia esa misma área; las capturas guardadas de la unidad corroboran y=76/alto=764. No basta con estirar el dibujo para cubrir y=0..76. Con perfil alto, el servicio exige `0,0,2880,840`.
- **Corrección documental:** recuperada en este README la sección de vista alta del otro chat y aclarado que no se activa al actualizar. No se han cambiado servicios ni configuración del coche. No hay un fallo nuevo de renderizado demostrado: faltó completar la activación para la instalación física.
- **Pendiente:** activar/validar dibujo y toque conjuntamente, comprobar casita/cámara/climatización y preservar cockpit. Los parámetros actuales son globales para otras apps del renderer; no introducir un cambio global silencioso en una actualización. No se publica una versión nueva por esta revisión.

## 2026-11-15 · Referencias Waze on cluster y RideTube

- **Estado:** 0.2.15 publicada en `main` y `v0.2.15`, commit `aa702b286f447607175794ce1323a00ff9e4fa34`. Release y SHA-256 remoto coinciden con el paquete final. La petición posterior de investigar Waze/YouTube se documenta en local, sin cambiar esa etiqueta.
- **Mapas:** revisado código y documentación de idrive-apps `1fc3812`: el receptor adicional AVB recibe el mapa secundario RTP/H.264, no la superficie central. Waze se documenta por CarPlay; AA, con Google Maps. Su parche rechaza una revisión ID8. No aplicar el parche del cuadro para conseguir el mapa izquierdo; primero validar un flujo independiente y pasivo. [Detalle y límites](ANDROID-AUTO-MGU21.md).
- **Audio:** revisado RideTube `6336494`: MediaPlayer/OapGenericMedia + CommandControl + playFile, con vídeo siguiendo el reloj BMW. El catálogo y la captura de fuentes de nuestro i4 confirman instancia 40, fuente 1046 OAPGenericMedia y salida 1024 MediaSink_Front. Diferente de DynamicTempMedia + PCM/ALSA de nuestros ensayos. Queda probar audio audible y soporte continuo; sus archivos M4A completos no prueban HLS en directo. [Contratos y prueba propuesta](TDT-AUDIO-MGU21.md).
- **Cambios y verificación:** documentación de fuentes primarias fijadas por revisión y contraste con catálogos/capturas locales, sin cambios de producción ni pruebas nuevas de altavoces. Sin acceso SSH, instalación, reinicio ni cambios del cockpit.

## 2026-11-15 · Entrega 0.2.15: correcciones offline de TDT y protecciones de mapas

- **Petición:** publicar los cambios locales de la entrada siguiente. App y Motor gráfico pasan a 0.2.15; Captura del mando permanece en 1.0.0, sin cambiar identificadores, UUID ni nativos.
- **Contenido:** contrapresión de la cola PCM, reintentos limitados ante excepción de arranque del auxiliar y contadores de pérdidas. El adaptador AA rechaza superficies del cockpit/Hmi8 y capas compartidas. El ensayo manual BMW mantiene la capa transparente hasta recibir cuadros propios; no se ejecuta automáticamente en la app.
- **Verificación:** suite final `node --test emulator/split/*.test.js`: 226 pruebas correctas. Se conservan los ensayos de reproducción documentados abajo: cero desbordamiento PCM y 250 cuadros en modo normal, salida bloqueada y Node 8.16.2. No se repiten ni se presentan como medidas del coche.
- **Distribución:** etiqueta `v0.2.15`, canal Tags de `javimagro/carlauncher`, ZIP `BMWLauncher-0.2.15-USB.zip` y `SHA256SUMS.txt`. Publicación solo confirmada tras verificar etiqueta y artefactos remotos. Los paquetes sintéticos de validación, SDK, firmware y trazas privadas quedan fuera de la entrega.
- **Paquete comprobado:** 129 archivos, 10.523.024 bytes; SHA-256 `3e12fdbff64ffabd7fb79cd266adcb6e6c93163dc98654f7699b59cc3211efe1`. Fuentes exportadas del índice Git y comparadas byte a byte con el ZIP. El lector de Store reconoce los tres componentes y empaqueta los tres con `ok:true`; enlace OAP sintético de 17 módulos en Node 8.16.2. La comprobación detectó que la lista inicial omitía la unidad systemd; se añadió antes de construir el ZIP final y repetir correctamente el lector Store.
- **Pendiente y reversión:** sonido limpio, continuidad y sincronía en altavoces del i4; imagen real BMW/AA a la izquierda. No hay conexión, instalación ni reinicio de la MGU. Para volver atrás, reinstalar BMWLauncher y Motor gráfico 0.2.14.

## 2026-11-14 · Continuación offline: cola PCM, aislamiento AA y ensayo de mapa transparente

- **Alcance:** sin ENET/SSH, sin instalación/publicación, conservando los cuatro documentos modificados de la sesión previa. Base 0.2.14.
- **Audio reproducido:** el benchmark local descartaba 169.088 bytes de PCM por adelanto del audio sobre el vídeo, invisible en las métricas anteriores. Se añade contrapresión conjunta de colas sin aumentar límites ni condicionar el drenaje al dispositivo ALSA. Después: cero desbordamiento, 250 cuadros, cero vaciados/reconexiones; también con receptor bloqueado y con Node 8.16.2. Se mantienen separados los descartes de arranque/bloqueo y los saltos de reloj. No demuestra corregida la distorsión física.
- **Otro fallo reproducido:** excepción síncrona de spawn intentaba abrir el auxiliar en cada bloque (40 intentos en regresión). Ahora respeta el máximo de dos en ese escenario y cancela reintentos al cerrar.
- **Diagnóstico:** `node tools/tdt-runtime/Analizar-Audio-TDT.js RUTA_TRAZA` entrega solo métricas permitidas. Trazas previas: 36.010 tramas/s junto a vídeo y 47.432 separadas. La causa de la diferencia en SmartX sigue pendiente.
- **AA:** Ghidra local/LLVM identifican campos de tipo de pantalla, registro del consumidor y espera de fotograma de sincronización, además de una función de dump aún sin contrato completo. No se activa ni se copia un flujo sin filtro central validado. El adaptador heredado rechaza Hmi8/100, cockpit y capas compartidas; corregidos encabezados IVI sin dos puntos. [Evidencia](ANDROID-AUTO-MGU21.md).
- **Mapa BMW:** el ensayo preparado arranca con capa transparente; la muestra solo tras incremento de cuadros propios y validación de tamaño/productor/pantalla. Corrige el riesgo de repetir el pantallazo negro de la capa vacía; no resuelve por sí solo los cero cuadros. [Prueba preparada](MAPA-ENSAYO-LOCAL.md).
- **Verificación:** `node --test emulator/split/*.test.js`: **226 pasan**. Módulos cambiados cargan en Node 8.16.2. Benchmark con FFmpeg 9.0.2: normal, salida bloqueada y Node 8; 13 cuadros progresan durante bloqueo UI en los tres. El FFmpeg antiguo de 2021 se rechazó por opciones incompatibles; no es evidencia de fallo MGU. No cambian nativos ni grafo de componentes. `git diff --check` sin errores. Medidas y límites en [audio](TDT-AUDIO-MGU21.md).
- **Pendiente:** repetir audio con una única salida/foco sostenido y obtener fotogramas de BMW/AA en el coche. Sigue publicada 0.2.14; estos cambios están solo en este worktree. Para descartarlos, revertir únicamente el diff de esta revisión, conservando los cambios anteriores; no usar reset/limpieza global.

## 2026-11-14 · Audio TDT con foco sostenido y ensayo de AA antes de desconectar ENET

- **Alcance y estado:** 0.2.14 instalada, coche parado, SSH autorizado. Pruebas temporales; sin instalar ni publicar otra versión. El usuario cambió la prioridad a probar AA antes de retirar ENET y pidió conservar BMW local y AA como dos opciones.
- **Audio:** foco DynamicTempMedia sostenido más una salida PCM nueva permiten sonido durante unos 47 s. La primera confirmación fue continuo; al repetir, el usuario precisó alguna distorsión y desfase con el vídeo. Con el reproductor conjunto y en la app instalada continúa la distorsión. Escrituras aceptadas de unas 36.000 muestras/s en ese escenario; el escritor descarta audio por contrapresión. Los ensayos de espera, tamaño de escritura, formato directo, arranque y reloj no lo resuelven. No integrar esas variantes como corrección. [Mediciones y diferencias de escenario](TDT-AUDIO-MGU21.md).
- **AA:** getter `isVideoStreaming` true en AA y false al abrir BMWLauncher. `wayland-0` no anuncia superficie separada; AA se compone en Hmi8/100. `wayland-1` no expone `ivi_controller`. `videoFocusNotification(PROJECTED, true)` del gestor **central** fue aceptado tras corregir la serialización del enum a UInt32 BE; seis getters durante 12 s devolvieron true. El usuario confirmó BMWLauncher y cockpit sin cambios. No se obtuvieron ni dibujaron fotogramas a la izquierda.
- **Restauración:** `NATIVE` aceptado; lectura posterior confirmó streaming false. Ninguna llamada al gestor IC. Sin tokens/marcadores propios ni procesos de prueba al terminar. Se retiraron los 24 archivos de la carpeta temporal; SSH quedó abierto. Se comunicó que ENET ya podía desconectarse.
- **Evidencia local:** componentes AA, catálogo y plugin SmartX descargados para continuar offline; fuera del repositorio. Los cuatro fd dma-buf de aapd no son archivos de imagen accesibles por `/proc` (`ENXIO`); todavía no están asociados a MAIN/KOMBI. [Contrato, hashes y pendientes](ANDROID-AUTO-MGU21.md).
- **Decisión:** mantener ambas vías de mapa con capacidades y órdenes separadas. Falta el transporte gráfico real en AA y la salida de MapViewer en BMW; el foco aceptado no habilita una falsa vista de mapa. Este cambio actualiza documentación; no modifica el código instalado ni acredita una corrección de audio.

## 2026-11-14 · 0.2.14: selección de fuente TDT, frontera VM de TASU e interfaz integrada

- **Reproducción física, sin instalar.** Usuario confirma app/motor 0.2.13 y La Sexta, coche parado y SSH autorizado para consultas. El anillo estable dio 600 imágenes distintas en 31 s, hueco máximo 79 ms. Tras retunar se observaron reinicios de FFmpeg y huecos de hasta 11,55 s. Otra captura identificó el recorrido `hlsts → hlslegacy → DASH local`; el último decodificador DASH permaneció durante los 95 s siguientes. Cada decodificador reiniciaba también los intentos de ALSA: esa coincidencia no demuestra que ALSA reiniciase el vídeo.
- **Selección TDT.** Atres entregaba HLS antiguas antes de DASH y duplicaba una fuente. El catálogo ahora prioriza sus fuentes DASH, con HLS como alternativas, elimina duplicados y obtiene credenciales nuevas al retunar. Mantiene el adaptador y el drenaje independiente de PCM. No cambia códec, búfer, foco ni dispositivo de audio.
- **Tensión, causa demostrada.** Una lectura UDS de solo consulta obtuvo respuesta SME válida. El `runner.js` instalado ejecuta la app mediante `runInNewContext`: el Buffer nativo de SOME/IP no cumple `instanceof Uint8Array` del contexto de la app. Nuestra validación descartaba el mensaje como no coincidente. La regresión en VM falla antes de añadir `Buffer.isBuffer` y pasa después. El cierre usa `shutdown()` del SDK instalado, con `dispose()` como alternativa; espera su finalización antes de sustituir el proxy.
- **Sonda física corregida.** El mismo módulo, en una VM sobre Node 8.16.2 de la MGU y en proceso de consulta separado, recibió tensión a 270 ms y corriente a 471 ms desde el inicio del ensayo. Calculó V/A/kW válidos. Esto demuestra recepción y conversión en la sonda, no todavía en la app instalada, ni contraste de signo con OBD2. No se cambia la sesión de diagnóstico, instala código, reinicia ni modifica cockpit. Los scripts se enviaron por stdin; sus trazas permanecen fuera del repositorio.
- **Interfaz del otro chat.** Integradas las listas TDT con EPG/progreso común, reproducción por toque/OK y ajustes simplificados; Noticias sin coche de relleno; Radio por suscripciones; teclado con búsqueda solo mediante Listo; guardado de preferencias; ajustes HUD; voz de maniobras; micrófono directo y estados del asistente; avisos centrados y errores de preacondicionamiento. Se preservan los seis indicadores de Trayecto y los cambios HV del cockpit. El perfil alto de 572 píxeles sigue siendo optativo y requiere configuración/ensayo del renderer: no se fuerza su área global.
- **Verificación.** 216 pruebas pasan; 30 módulos instalados pasan sintaxis Node 8.16.2 y 28 módulos sin arranque de proceso se cargan. Catálogos/permisos de telemetría y diez interfaces de navegación verificados. Capturas de navegación, asistente, precalentamiento y TDT revisadas. Prueba DASH offline con FFmpeg 9.0.2: 130 cuadros, cero vaciados/reconexiones. La Sexta real en Windows, 30 s, lista completa sin forzar `--dash`: adaptador activo, un intento, 577 cuadros, cero vaciados/reconexiones y máximo productor 62 ms. PCM al receptor de prueba; no altavoces. Corregida además la herramienta de prueba, que pasaba el plazo de descarga como función DNS y evitaba activar el adaptador.
- **Paquete.** App/motor 0.2.14 con IDs, gate y binarios conservados. Enlace OAP con donante sintético de 17 módulos; paquete de fuentes de 24 archivos y 100 archivos del motor comparados byte a byte. Lector USB de Store reconoce los tres componentes y sus dependencias. ZIP de 129 entradas, 10.776.078 bytes; SHA-256 `8427169adafc62cec57ccf6636d7d9c43a64e80741c0b58f9bfe59088d37c7cf`. Incluye corrección de la codificación del título «Motor gráfico». El ensayo con PCM bloqueado y fallo HTTP temporal entregó 250 cuadros sin reiniciar/vaciar vídeo; máximo productor 64 ms, no medida de altavoces.
- **Límites.** Pendientes: retunar en la versión instalada, tensión/corriente frente a OBD2, audio audible continuo y mapa BMW izquierdo. El vídeo estable tras agotar fuentes en 0.2.13 no certifica todos los canales. Reversión: app y motor 0.2.13; los datos privados quedan fuera del paquete. La validación de fuente y el cambio de VM no permiten anunciar sonido corregido.

## 2026-11-14 · 0.2.13: integración de tensión HV y consumo instantáneo con el vídeo de 0.2.12

- **Alcance.** Integra exclusivamente los cambios de telemetría del otro trabajo local sobre `v0.2.12`. Conserva el transporte DASH/HLS probado físicamente; no incorpora los cambios pendientes de interfaz, asistente o navegación de ese checkout.
- **Síntoma y causa reproducida.** «Tensión · sin respuesta» identifica la primera consulta SME, DID E54D; si falla, no se consulta E561. Una aceptación TASU retrasada 60 ms agotaba el plazo de respuesta de 30 ms antes de recibir el evento. No hay todavía una respuesta física identificada que demuestre que esta carrera sea la única causa en el i4.
- **Corrección.** Separa el plazo del método TASU (8 s) de la espera del SME (4 s desde la aceptación). Conserva respuestas tempranas y amplía una vez a 8 s ante UDS 0x78. Un método pendiente vence, cierra su proxy y suscripción antes de otro intento. Datos distingue silencio, evento no coincidente, pendiente sin cierre y rechazo TASU/UDS. La potencia sigue calculándose solo con tensión y corriente válidas del mismo ciclo.
- **Consumo instantáneo BMW.** Lee `ResetLogic3.bcDataAll`, selecciona la entrada con `resetOption == activeResetLogic` y convierte `(consumptionElectricCurrentDigit − 65535) / 10`. Conserva signo, unidad y caducidad; no sustituye datos ausentes por cero. La escala y selección se contrastaron en el otro trabajo con `DevJourneyData` de Hmi8 MGU21 (SHA-256 `7aa4f8d007ce505fada5572a9643f542e8f8056e7d0ac3d25acc524607d30e20`). Se muestra en una fila propia, separada de los kW de batería. Detalle en TELEMETRIA-MGU21.md.
- **Validación.** `node --test emulator/split/*.test.js`: 204 correctas, siete más que 0.2.12. Los cuatro módulos instalados modificados pasan sintaxis y carga con Node 8.16.2. `node tools/Verificar-Telemetria-MGU.js RUTA_SWFL_036_010_004` verifica campos, instancias, evento selectivo TASU y permisos. Dos capturas sintéticas revisadas con valores y con espera agotada. Enlace OAP de 17 módulos con donante sintético: correcto, sin SDK operativo. Fuente OAP: 24 archivos; motor: 100 archivos comparados byte a byte y por SHA-256. No cambia ningún binario nativo ni permiso de escritura.
- **Entrega y reversión.** Publicar app/motor 0.2.13 por Tags y ZIP USB; comprobar que el ZIP corresponde a los blobs de la etiqueta. Para volver atrás, instalar ambos componentes 0.2.12. No se instala ni reinicia la MGU en esta integración.
- **Pendiente en el i4.** Confirmar V/A/kW contra OBD2 y el consumo instantáneo contra BMW, incluida su cadencia y signo. Si TASU sigue fallando, recoger el nuevo mensaje. Audio TDT y mapa izquierdo siguen abiertos; la 0.2.13 no anuncia una corrección para ellos.

## 2026-11-14 · 0.2.12: continuidad de vídeo TDT comprobada en el i4

- **Reproducción del fallo:** la 0.2.11 instalada incluía el filtro DASH, pero seguía cortándose. Se observaron pausas de 6766 ms sin nueva secuencia y, en otro ensayo, 80 fotogramas idénticos. El seguimiento de paquetes encontró retrocesos de DTS de aproximadamente 3,96 s. Repetir el filtro temporal anterior no bastó de forma estable.
- **Corrección:** los DASH compatibles con SegmentTimeline se presentan a FFmpeg como listas HLS locales. Conservan los mismos segmentos AVC/AAC, tiempos, secuencias y duración de cada pista; no hay recodificación adicional ni cambio de proveedor. Los otros formatos conservan el transporte DASH anterior. Las conexiones HTTPS al CDN se reutilizan con límites y validación TLS; las respuestas HTTP locales cierran explícitamente su conexión. Se cancelan peticiones y conexiones al detener la reproducción.
- **Ensayo físico:** 90 s con el canal que fallaba, mismo FFmpeg 9.0.2 y Node 8.16.2 de la MGU: cero vaciados, cero reconexiones, 1751 imágenes observadas, máximo un fotograma repetido y hueco máximo observado de 71 ms. El usuario confirmó vídeo continuo. Ensayo temporal restaurado al terminar; no se instaló ni reinició la unidad.
- **Audio separado:** el receptor PCM de esa prueba no acredita altavoces. En un ensayo posterior con SmartX y foco temporal se oyó el canal durante unos 10–15 s con microcortes. Apareció contrapresión y descarte de PCM antes de liberar el foco; posteriormente ALSA dejó de avanzar y agotó los reintentos. No se publica una supuesta corrección de sonido ni se instala la sonda de foco.
- **Verificación local:** 197 pruebas pasan en la rama de publicación; los módulos modificados cargan en Node 8.16.2. Ensayo offline con FFmpeg Windows de 2021, retirando únicamente su opción CLI no disponible `reconnect_max_retries`: 130 cuadros y audio al receptor de prueba, cero vaciados/reconexiones. Se distingue de FFmpeg 9.0.2 probado físicamente en la MGU. Paquete nativo verificado byte a byte: 100 archivos. ZIP USB: 129 entradas, sin SDK/firmware/claves.
- **Mapa:** la sonda de contenido base devolvió ACK pero la captura de su superficie seguía completamente negra. La escena central quedó igual antes/después y el usuario confirmó cockpit intacto. Esta versión no cambia el mapa.
- **Publicación:** cambios limitados a TDT sobre la 0.2.11; los cambios de interfaz y asistente de otros trabajos se conservan aparte. Actualizar app y motor a 0.2.12 por Tags. Para volver atrás, instalar ambos componentes 0.2.11.

## 2026-11-14 · Publicación 0.2.11 solicitada tras la auditoría

- **Contenido.** Se reúnen los cambios locales acumulados desde 0.2.10 y la auditoría integral: navegación/POI y paneles, radio nativa y tiempo por GPS, botón HV, asistente, ajustes HUD/cuadro, transporte DASH y correcciones de ciclo de vida/rendimiento. Se conservan IDs, filtro 1.0.0 y dependencias del renderer. No se añaden SDK, firmware, adjuntos ni credenciales.
- **Verificación.** Las 192 pruebas y la compatibilidad Node 8 constan en la auditoría. El ZIP final contiene 128 archivos comparados byte a byte con las fuentes. El lector real de MGU Store bajo Node 8 descubre el USB sin omisiones y empaqueta app 0.2.11, motor 0.2.11 y filtro 1.0.0 con sus dependencias. Los binarios nativos no cambian.
- **Entrega.** Preparada etiqueta `v0.2.11` y release de prueba con `BMWLauncher-0.2.11-USB.zip` y `SHA256SUMS.txt`. SHA-256 del ZIP: `06a04680a5fb52a8b49a3b447346552dcefdbbaff7c980c14c2f2b7a65a6b2d1`. Fuente `javimagro/carlauncher`, canal Tags; actualizar app y motor conjuntamente. La publicación se confirma solo al verificar etiqueta y artefactos remotos.
- **Límites y reversión.** No se accede ni escribe en el coche durante la publicación. Audio real de TDT/voz, cartografía BMW, HUD físico, potencia HV y exclusividad de Hmi8 conservan sus verificaciones pendientes. Volver a app y motor 0.2.10 si es necesario; el almacén privado del asistente queda fuera de los paquetes.

## 2026-11-14 · Auditoría integral de las funciones nuevas · local 0.2.11

- **Alcance.** Revisión independiente de corrección/mantenibilidad y revisión de integración, rendimiento y vistas. Se conserva el árbol previo sin publicar sobre `22eae2a`. No se conectó al coche ni se modificaron dependencias, nativos o IDs.
- **Causas corregidas.** CCU aceptado detrás de otra capa; fotos de Noticias vigentes tras ocultar; catálogo TDT no cargado al pedir canales al asistente; borrador destruido antes del guardado; escucha bloqueada al morir el auxiliar; PCM de micrófono demasiado grande para IPC; aviso del mapa desbordado en panel ancho. Eliminados restos sin consumidores comprobados.
- **Rendimiento.** Firma de encuadre sin serializar toda la geometría e índices/caché de radio con invalidación. Node 8 en PC, 300 muestras: p50 actualización de 12.000 puntos 7,1103 → 0,0039 ms; favoritos entre 1.500 emisoras 17,6279 → 0,0004 ms. No se deduce una mejora de arranque de MGU.
- **Verificación.** 175 → **192 pruebas correctas**; diez de las primeras doce regresiones fallan en la copia anterior. Sintaxis de 69 módulos propios/OAP, carga de 11 bibliotecas modificadas en Node 8, 153 dependencias relativas verificadas. Capturas de navegación/asistente/radio/tiempo/HV generadas; revisados paneles anchos y error de guardado sin clave visible. HLS local: 250 cuadros, PCM en receptor simulado y progreso durante bloqueo UI.
- **Paquetes.** `dist/local-0.2.11/audit`, 24 archivos fuente y 99 del motor comparados; enlace sintético de 17 módulos. No actualiza Store ni ZIP USB. [Hallazgos, pruebas, hashes, límites y reversión](AUDITORIA-INTEGRAL.md).
- **Pendiente.** Sonido real de TDT/voz, cartografía original, lectura de fuentes aún sin validar, HUD físico y exclusividad de Hmi8 requieren ensayos específicos en el i4. La auditoría local no acredita esas capacidades.

## 2026-11-14 · Guiado nativo en HUD y cuadro · revisión local 0.2.11

- **Petición.** Mantener próxima maniobra, mapas de cruce, animación de carril y carteles como en la navegación original. No había una captura que demostrase un fallo de estas vistas al usar BMWLauncher; se investigó la ruta de datos antes de alterar escenas.
- **Evidencia.** Catálogo MGU21 y componentes privados distinguen `GuidanceRenderedContent` por destino HUD/IC, contenido/secuencia y vista preliminar; `KombiIF.statusHUDSelection` separa disponibilidad/modo/mapa. Hay perfiles originales High Guiding/Ego Map HUD/IC y reglas de fase/zoom/carriles. REA abrió NavController pero no pudo decompilar (`provider_unavailable`); se usaron símbolos y Capstone. No está `nav_didui` en las extracciones examinadas. [Contratos, hashes y límites](HUD-NAVEGACION-MGU21.md).
- **Decisión.** Conservar `Guidance.startGuidance` y el dibujo BMW. No reclamar destinos HUD/guide/map ni suponer que nuestro widget oculte toda la navegación. El ajuste de carteles no demuestra que se representen en HUD; BMW elige el destino. No se ha reproducido con dibujo propio la animación de carril ni el mapa de cruce.
- **Implementación.** Observador `navegacion-pantallas.js`: getters/eventos, correlación de secuencias, dos lecturas simultáneas, dieciséis vistas, caducidad y descarte de respuestas antiguas/retiradas. El canal añade `presentation` sin datos crudos ni IDs de escena. Ajustes → HUD y cuadro comparte diseño y mando, muestra datos disponibles y permite cambiar cinco preferencias originales individualmente mediante `guidance-setting`. Escritura solo tras el gesto, con lista permitida, sin reintentos, sin iniciar/detener ruta y con confirmación por getter.
- **Regresiones.** Un getter posterior a una notificación aún podía devolver una configuración anterior: se mantiene la notificación vigente hasta recibir nueva evidencia o caducar. Una respuesta del ajuste ya no cierra el panel por reutilizar el estado idle/guiding de navegación. Se prueban también cierre durante conexión, órdenes duplicadas, claves de ajuste no permitidas, configuración incoherente y vista retirada/recreada con el mismo ID.
- **Verificación.** **175 pruebas correctas**, diez nuevas. Catálogo: diez interfaces y contratos de ruta, permisos, HUD/IC, tipos y secuencias verificados. Ocho módulos pasan sintaxis y carga en Node 8.16.2. Veintidós capturas sintéticas, cuatro del nuevo panel, con DriveHub/barra inferior idénticos píxel a píxel; revisados día, noche, falta de dato y rechazo. Enlace con donante sintético de diecisiete módulos correcto; no es un SDK operativo ni un paquete instalable.
- **Artefactos locales.** `dist/local-0.2.11/hud`: fuente OAP SHA-256 `06b61a62fa94363a540e69c98a4a5be279339450ab7a11006758307515c2ae2a`; motor `d95ec269942f4aac09a65a5e0b38824db8d35c6c3333b90538d24d5c222ba625`. Comparados 24 archivos de fuente y 99 del motor byte a byte. Sin firmware ni almacén privado. No publicado, no instalado y sin ENET/SSH.
- **Pendiente y reversión.** Comparar una ruta desde BMW Maps y BMWLauncher en el i4, observando tanto anuncios como píxeles de HUD/cuadro, coexistencia del widget y animación real de carril. No se declara equivalencia completa con el original. Mantener la versión instalada evita aplicar la revisión; las futuras preferencias que el usuario cambie se revierten individualmente desde este panel o BMW, no al ocultar la app.

## 2026-11-14 · Asistente OpenAI/Gemini y control de DriveHub · revisión local 0.2.11

- **Petición y referencia.** Adaptar el asistente de Carlinkit, sus voces, claves y control de DriveHub. Se leyeron `AssistantPreferences`, `AssistantVoice`, las sesiones Realtime/Live y `DriveHubAssistantBridge` del proyecto Android, conservado sin cambios. Contratos contrastados con documentación oficial. [Arquitectura, manejo y límites](ASISTENTE-MGU21.md).
- **Implementación.** Engranaje → Ajustes → Asistente, proveedores OpenAI/Gemini, lista de voces, respuesta hablada, editor de clave enmascarado y conversación escrita. Dieciséis herramientas restringidas conectadas a controladores existentes: emisoras FM/DAB y favoritos locales, tarjetas, TDT, lecturas, ubicación, búsqueda de destinos/POI, noticias y tiempo. La petición de navegación abre resultados; no anuncia guiado iniciado. No se exponen herramientas de la referencia sin proveedor equivalente.
- **Confirmación de radio.** La respuesta positiva del método BMW solo acepta la orden. El asistente espera además el anuncio de emisora activa antes de confirmar la sintonización. Conserva la tarjeta visible, desambigua nombres y utiliza la identidad real del sintonizador. Aceptación, confirmación de emisora y sonido oído siguen siendo hechos distintos.
- **Procesos y correcciones.** WebSocket y audio fuera del dibujo, colas acotadas, cancelación por generación, IDs deduplicados y sin repetición automática de acciones. OpenAI espera el fin de respuesta antes de continuar tras herramientas. Se corrigió el cierre prematuro del auxiliar de audio: ahora espera la terminación acotada de FFmpeg/captura/ALSA, también si ignoran SIGTERM. Fallar la salida mantiene la respuesta escrita.
- **Credenciales.** Almacén AES-GCM privado, escrituras serializadas/atómicas y sin claves en snapshots, logs o paquete. La referencia guarda claves cifradas con Android Keystore; no había dispositivos ADB conectados ni claves en las configuraciones locales examinadas. **No se copiaron claves reales.** Se preparó un importador para una exportación autorizada ya descifrada, siempre fuera del repositorio. No sustituye el acceso al Keystore ni extrae secretos por sí mismo.
- **Verificación.** `node --test emulator/split/*.test.js`: **165 correctas**, quince del asistente. Incluyen servidores WebSocket locales OpenAI/Gemini, cancelación/respuestas tardías, órdenes duplicadas, radio pendiente de confirmación, claves persistidas/corruptas, importación privada, toque/rueda y cierre de procesos. Sintaxis de **77 módulos instalados** y carga de los nueve módulos del asistente con Node 8.16.2. `Previsualizar-Asistente.js`: diez capturas día/noche, DriveHub y barra inferior idénticos píxel a píxel; revisados ajustes, clave y selector de voz. `Probar-AudioAsistente.js`: 96000 bytes PCM mono 24 kHz convertidos en 384000 bytes estéreo 48 kHz recibidos por un proceso de prueba; no altavoces.
- **Paquete local.** `dist/local-0.2.11/assistant/javi-carlab@0.2.11.tgz`, SHA-256 `76f8a27cbacac1c86bae859139dede5caf6dd2ffab5cccca6c5c35018a40b92d`. Los 98 archivos declarados coinciden byte a byte; no contiene almacén privado. Sin publicación, instalación, cambios de ID ni acceso al coche. Se conserva el trabajo previo de navegación, radio, tiempo, vídeo y HV.
- **Pendiente real y reversión.** Recuperar o introducir claves, probar cuentas auténticas y validar micrófono, ruta audible y foco con Radio/TDT en el i4. La entrada del micrófono no se adivina; sin dispositivo validado Hablar informa y no conecta al proveedor. La prueba local no certifica conversación por voz en la MGU. Para no aplicar la revisión basta mantener el motor instalado; el almacén privado queda separado del componente y de cualquier publicación.

## 2026-11-14 · Traffic Camera Information y tráfico · investigación y prueba de conexión

- **Petición.** Priorizar los datos de TCI sobre la base local Carlinkit e investigar RTTI y otros servicios online. El usuario confirma TCI activo con avisos visibles en el cuadro/HUD y autoriza intentar una petición de datos.
- **Hallazgo local.** Catálogo MGU21: `GuidanceEventList.queryContent` admite filtros de radares, incidencias y flujo; `TrafficInformation2` expone estado y mensajes. Se han identificado también funciones online y privacidad. No está demostrado que los eventos de radares del navegador sean los de TCI. Todavía falta localizar su paquete instalado.
- **Prueba real.** Intento TCP de SSH vinculado a Ethernet: `WinError 10065`. Windows muestra Ethernet desconectado y 0 bps; el usuario confirma que ENET no está conectado. No se abrió SSH ni se enviaron consultas SOME/IP o al backend. No hay respuesta que permita concluir acceso, lista vacía o rechazo por licencia.
- **Evidencia y siguiente paso.** [Radares y servicios BMW](RADARES-SERVICIOS-BMW.md) recoge contratos, fuentes primarias, límites y consultas de lectura previstas. El caso sin suscripción no está probado; una respuesta con el servicio activo tampoco lo demostraría. Sin cambios de aplicación, instalación o publicación en esta comprobación.

## 2026-11-14 · Botón de preacondicionamiento HV · revisión local 0.2.11

- **Petición.** Añadir a la izquierda de Datos un botón que active al pulsar y desactive con la siguiente pulsación. Se conserva el resto del trabajo local. Sin ENET/SSH, instalación, órdenes reales al coche ni publicación.
- **Contrato BMW.** Catálogo y desensamblado local de `CDevCarBattery`: comando manual 2, automático 1, ambos 3, desactivado 0; feedback manual 1 y automático 2, al revés de los comandos. Direcciones y hash en [Telemetría](TELEMETRIA-MGU21.md#botón-de-preacondicionamiento-hv). No se deduce el funcionamiento del calentador a partir del icono.
- **Implementación.** Adaptador OAP `preconditioning-bmw.js`, permiso `operationMode:w`, consulta/suscripción, orden explícita por el socket de telemetría existente y feedback separado. ON conserva automático si ya estaba habilitado; OFF pide desactivar toda la preparación. No hay reintento de escritura ni apagado al ocultar. Se protegen caducidad, restricciones, notificaciones frente a getters antiguos, duplicados, setter detenido y cierre durante conexión.
- **Interfaz.** Batería con ventilador compartida con cockpit, etiqueta HV, color seleccionado solo con estado confirmado y espera/rechazo visibles. Gestos completos, sin activación por arrastre, cancelación o pantalla oculta. Los cierres de los paneles anchos se desplazan lo necesario para no solaparse; no se altera el teclado ni el centrado del testigo del cockpit.
- **Verificación.** `node --test emulator/split/*.test.js`: 150 pruebas correctas, once regresiones específicas, incluido el canal bidireccional OAP/renderer mediante un socket local. Catálogo comprobado con `Verificar-Preacondicionamiento-MGU.js`. Sintaxis de once módulos y carga de diez con Node 8.16.2 (el servicio completo necesita MGU). Doce capturas de estados HV y dieciocho de navegación; en estas últimas DriveHub y barra inferior permanecen idénticos píxel a píxel. Revisadas visualmente teclado, activado de día, espera de noche y diagnóstico.
- **Paquetes locales.** `dist/local-0.2.11/preconditioning`: fuente OAP SHA-256 `927dc5e8deb0858f220c40e4469e9a09883c9d1631affec5fb54197d5d6bbd2e`; motor `befcb9c82cbf80fc53633e62c2768b4ecb4036d48cc2ef70135bef3d66562a54`. Comparados 23 archivos de fuente y 73 del motor byte a byte. Enlace sintético de 16 módulos en carpeta temporal, solo para validar el paquete; no contiene un SDK BMW operativo ni es instalable. Sin actualización del ZIP USB ni publicación.
- **Pendiente en el i4.** Comprobar el setter del SDK instalado, aceptación/rechazo y feedback efectivo al activar/desactivar, también con preparación desde una ruta. Las pruebas simuladas no prueban ese funcionamiento. Preparación local; no se anuncia actualización Store.

## 2026-11-13 · Radio sin emisoras y tiempo siguiendo al coche · revisión local 0.2.11

- **Síntoma.** El usuario no ve emisoras y pide la lista, logos, categorías y favoritos de BMW, además de actualizar el tiempo según su ubicación. No se accedió por ENET/SSH ni se ejecutaron órdenes en el coche.
- **Causas demostradas en local.** `dataStationList` contiene filas, pero se ignoraban y solo invalidaba un contador global. Una notificación durante la paginación descartaba la consulta; faltaba solicitar la difusión después de suscribirse. `ByteBufferData` es `{format,data}` y el lector de logos esperaba directamente bytes. La tarjeta Tiempo consultaba Madrid/configuración fija cada treinta minutos sin consumir GPS, mientras el cockpit tenía otro proveedor.
- **Evidencia BMW.** Catálogo privado 036.010.004: broadcast completo/incremental, `triggerStationListBroadcast`, imágenes estructuradas y servicio opcional `TunerFmAmDabMetadata` 45118/2/1. Desensamblado local de Hmi8 en `0x67aff00` confirma reemplazo frente a actualización incremental; `0x67af3f0` actualiza entradas existentes y añade nuevas. Mismo hash indicado en RADIO-MGU21. REA abrió el ELF pero no tiene proveedor de pseudocódigo compatible (`provider_unavailable`); se usaron símbolos y Capstone, no una decompilación completa.
- **Corrección de Radio.** `radio-listas.js` procesa broadcasts y controla revisiones por lista. Las respuestas antiguas y los metadatos vacíos no borran una difusión vigente; un fallo de presintonías no impide leer destacadas. Se conservan identificador/posición BMW al sintonizar. Logos PNG/JPEG desde `data`, con consulta acotada de la caché BMW y retorno al sintonizador. Favoritos/populares reconocen la identidad de la emisora entre listas; los favoritos propios siguen siendo locales, sin escribir presintonías BMW. Se liberan imágenes al sustituirlas, descartarlas o cerrar.
- **Corrección del tiempo.** `weather-location.js` comparte el pronóstico entre tarjeta y cockpit. Sigue la política de los fuentes de DriveHub Android: diez minutos o un kilómetro, comprobación como máximo una vez por minuto. Coordenadas a tres decimales; una petición activa, reintento al minuto, descarte de respuestas tardías y suspensión al ocultar. Sin GPS no se muestra Madrid por defecto. La caché exige ubicación y fecha; un fallo de red conserva solo datos cercanos con menos de veinte minutos. El título es «Ubicación actual», sin inventar el nombre de una ciudad. Se conserva el diseño y los paneles de lluvia.
- **Pruebas.** Referencia inicial: 31 pruebas de Radio/DriveHub/cockpit correctas; las nuevas regresiones de broadcasts y carreras fallaron antes de corregirlas. Resultado final: `node --test emulator/split/*.test.js`, **139 correctas**. `node tools/Verificar-Radio-MGU.js "$env:TEMP/bmw-mgu21-knob/someip-interfaces.json"` valida tres interfaces, entradas/salidas, listas, estructura de imagen y permisos. Sintaxis y carga con Node 8.16.2 de nueve módulos instalados. Capturas sintéticas: `node tools/Previsualizar-Radio.js` y `node tools/Previsualizar-Tiempo.js`, doce estados; revisadas lista, tiempo actual, espera GPS y actualización. El panel izquierdo y la barra permanecen idénticos píxel a píxel. Estas pruebas no certifican recepción FM/DAB, logos disponibles ni altavoces reales.
- **Entrega local.** `dist/local-0.2.11/radio-weather`: fuente OAP `b4ac5b73a81781d805bf134e6f87b58d3cc36f92b6fb78532e75381399815847`; motor `ccb6e4b69a76faf79009fe7d6b5482c8df257906fbaecbccd6410be1813b9976`. Fuente con 22 archivos, motor con 71; enlace sintético correcto de 15 módulos, solo para comprobar el paquete, no instalable. Nada publicado en GitHub/Store ni instalado en la MGU; el ZIP USB anterior no contiene estas correcciones.
- **Pendiente y reversión.** En el i4 hay que comparar lista/orden, logos realmente publicados, filtros, favoritos, selección y sonido con la radio original, y comprobar GPS/cambio de posición con red disponible. Sin esa comprobación no se asegura que sean las únicas causas del síntoma. La revisión sigue local: basta mantener la versión instalada para no aplicarla; no se ha modificado la configuración ni las presintonías del coche.

## Formato de una entrada

- **Fecha, versión y área.** Añade el commit o la etiqueta cuando esté disponible.
- **Qué se hizo y por qué.** Describe el cambio y dónde se aplica.
- **Síntoma, reproducción y causa.** Para fallos, registra los pasos, lo que se observó y si la causa está confirmada.
- **Corrección y verificación.** Anota el cambio, el comando o prueba, el entorno y el resultado.
- **Pendiente.** Indica la comprobación que falta y enlaza evidencia sin datos privados.

## 2026-11-13 · Navegación: paneles Carlinkit, marcadores y encuadre compartido

- **Petición y referencia.** Replicar menús, lista y fichas de cargadores, vista completa de ruta y manejo de Carlinkit. Revisados XML, controladores y `GoogleNavigationEngine` del proyecto Android de solo lectura, base `427786f4bdb1216a0d2e4c7721318320980c747a`. Inventario, adaptación y diferencias en [NAVEGACION-INTERFAZ.md](NAVEGACION-INTERFAZ.md). No se utiliza Google SDK ni cartografía externa.
- **Interfaz.** Controles circulares en orden original, panel lateral de resultados numerados, fichas, teclado con cursor/vaciado, guardados y resumen de ruta con páginas de batería/paradas. Quince vectores de Carlinkit convertidos en PC a un atlas RGBA de 89.880 bytes comprimidos, con hashes/procedencia y carga asíncrona. Se mantienen energía, DriveHub y casita. Las funciones de voz/asistente sin proveedor BMW validado están deshabilitadas; no se muestran precios, potencia ni disponibilidad inventados.
- **Encuadre.** `navigation-layout.js` comparte áreas entre vista, toque y cámara; `navigation-scene.js` encuadra solo resultados visibles o el trazado completo con origen/paradas/destino. La misma identidad une fila y marcador. El mando alcanza filas fuera de página, el arrastre no pulsa la fila y Atrás conserva scroll/foco. Un detalle tardío no reabre un panel cerrado. La geometría de una ruta activa distinta no se presenta como previsualización; cerrar devuelve la ruta activa.
- **Datos BMW.** Se completa la posición de los resultados mediante el detalle/ubicación validada, una consulta de fondo simultánea, máximo 32 filas y 64 intentos por sesión. La selección comparte la consulta pendiente; las filas no contienen NaviContainer. Respuestas de sesiones reemplazadas/cerradas se descartan. Una ubicación ausente sigue sin marcador y no usa el GPS del coche como sustituto.
- **Fallo corregido al revisar itinerario.** Reabrir la ruta reconstruía las paradas desde la lista manual y marcaba todas como no cargador. Se conserva la definición calculada por BMW, incluidas sus recargas automáticas y coordenadas. Regresión añadida. La edición de reserva solicita recálculo, sin iniciar guiado.
- **Verificación.** `node --test emulator/split/*.test.js`: **124 pasan**. Nueve módulos instalados comprobados en sintaxis/carga con Node 8.16.2. Catálogo privado: ocho interfaces y permisos verificados. `node tools/Previsualizar-Navegacion.js`: 18 capturas; DriveHub y barra inferior idénticos píxel a píxel. Revisados cargadores día/noche, ficha, ruta/paradas/batería, ajustes, teclado y ensayos geométricos. Referencia anterior en `dist/navigation-before-carlinkit`. No se declara una mejora de velocidad: esta revisión no mide rendimiento MGU.
- **Paquetes locales.** `dist/local-0.2.11/navigation-carlinkit`: fuente OAP SHA-256 `d1ff8f24297fdac48ac627f0176625b3b9068bac6d8a11b6709f237e7532b146`; motor `5651f04d4e948f817d33095c393138e4afb0aa3074a7fd8d297d36f0f6849d4f`. Comparados 21 archivos de fuente y 70 del motor byte a byte. Enlace con donante sintético: 14 módulos; solo prueba temporal, no instalable. El ZIP USB previo sigue sin actualizar. Nada publicado ni instalado en el coche.
- **Pendiente real.** La cartografía BMW sigue indisponible y no se activa una capacidad por haber pasado el simulador. Dos capturas, rotuladas «ENSAYO GEOMÉTRICO · SIN CARTOGRAFÍA», permiten revisar marcadores/ruta sintéticos; no son una captura de BMW Maps. Faltan salida nativa, trazado previo al guiado, metadatos completos del cargador y validación en el i4. Sin SSH, cambios de unidad ni efectos en el cockpit durante este trabajo. Para volver atrás, conservar la versión instalada o restaurar selectivamente estos módulos/recursos de navegación, sin limpiar el resto de cambios locales.

## 2026-11-13 · Navegación: búsqueda contrastada con Hmi8 y correcciones locales

- **Síntoma.** El usuario confirma que «Cargadores» abre el panel y no presenta resultados. Se trabaja sin ENET; TDT y la aceleración por hardware quedan fuera de esta revisión por su indicación.
- **Contraste BMW.** Hmi8 confirma categorías CHARGING_STATION, espera de setCategories, inicio antes de enlazar vista, suscripción selectiva previa y reemplazo completo de filas filtrado por nombre/ID. Catálogo y detalle de símbolos/direcciones en [NAVEGACION-MGU21.md](NAVEGACION-MGU21.md#contraste-de-búsqueda-con-la-aplicación-bmw--13-11-2026). No se cambia ese orden a ciegas ni se atribuye toda la incidencia a una hipótesis.
- **Causas reproducidas.** POI publica `searchState.searchStatus`, mientras FTS publica el enum directamente. El código comparaba ambos como enum y no reconocía FINISHED de POI. Además, notificaciones tardías podían sustituir la pantalla de destino/ruta y un recálculo fallido retenía el plan de una sesión eliminada. Tres regresiones fallaron antes de corregirlo y pasaron después.
- **Corrección.** Interpretación diferenciada; fase y propiedad de la búsqueda; separación de lista inicialmente vacía y final vacío. Añadida la suscripción heredada `changedViewInfo`, con permisos concretos, para detectar vista destruida y lista con tamaño positivo sin filas recibidas. En ese caso se informa `BMW_LIST_NOT_RECEIVED`, sin afirmar que no hay cargadores. Reintento visible conserva la búsqueda por categoría. Se ignoran estados UI anteriores a la petición pendiente y se reintenta cada cinco segundos la conexión inicial a servicios de observación no disponibles, cancelando al cerrar.
- **Ensayo de mapa propio.** El análisis confirmó capa IVI igual a superficie en NavigationBasic y el enum VISIBLE=67. Preparados sonda nativa, ejecutor manual, propiedad de IDs, límite de duración y limpieza. Compilados sin ENET; siete pruebas del plan/ejecutor. No se incluyen en la app ni se ejecutan automáticamente. [Ensayo y riesgos pendientes](MAPA-ENSAYO-LOCAL.md).
- **Verificación.** `node --test emulator/split/*.test.js`: **108 pasan**. Sintaxis/carga de cinco módulos instalados con Node 8.16.2. `node tools/Verificar-Navegacion-MGU.js RUTA_CATALOGO_PRIVADO`: ocho interfaces, herencia, estados, categorías y permisos. `node tools/Previsualizar-Navegacion.js`: doce capturas sintéticas; DriveHub y barra inferior idénticos píxel a píxel. Revisadas visualmente espera/error y conservación del diseño. `git diff --check` sin errores de espacios.
- **Paquetes locales.** `dist/local-0.2.11/navigation-reviewed`: fuente OAP, SHA-256 `9add54b7d9763c7dfda7deab2e48fcb51ff3660fa0d05fcec8408f2cfdd78548`; motor `270377d6476c80e8acd6fa6aaeea0f781b698a263ab53ed9f83475b25f4fa50d`. Comparados 21 archivos de app y 65 del motor byte a byte contra fuentes. Enlace con donante sintético: 14 módulos, solo prueba en carpeta temporal, no paquete instalable ni SDK de BMW. No se ha actualizado el ZIP USB ni publicado GitHub/Store.
- **Pendiente.** Captura en la MGU de búsqueda BMWLauncher/BMW, elección de destino, cálculo/recargas e inicio explícito del guiado. Unidad efectiva del radio de búsqueda aún no acreditada; no se anuncia en km. El mapa propio aún no produce imagen validada. No se considera navegación 100% funcional. Reversión: conservar los paquetes instalados y aplicar/revertir solo los cambios de navegación de esta entrada, sin limpiar el resto del trabajo local.

## 2026-11-13 · TDT continuo en ensayo MGU, corrección local y avance de audio/mapas

- **Síntoma y aislamiento.** El canal congelaba imágenes mientras una marca de diagnóstico seguía moviéndose. Hasta 320 cuadros repetidos; el compositor seguía activo. DASH anunciaba varias calidades y audios, y se observaron saltos de DTS. Filtrando a un AVC 640×360 y audio español, sin cambiar tiempos, el usuario confirmó vídeo continuo durante el ensayo temporal. Máximo un cuadro repetido, cero vaciados/reconexiones y hueco productor 76 ms. El PCM se drenó a un receptor de prueba: no hubo sonido confirmado.
- **Código local.** Cola con contrapresión en stdout en lugar de borrar cuadros futuros; entrada MGU sin `-re`, previsualización acompasada. `tdt-dash.js` selecciona el perfil y `tdt-dash-relay.js` refresca manifiesto/segmentos dentro del proceso OAP, con HTTPS verificado, capacidad local por reproducción, límites y cancelación. Añadidos al manifiesto/IPC. La prueba FFmpeg real detectó y corrigió la necesidad de Content-Length en el MPD. Otros perfiles mantienen la ruta original. [Detalle y cifras](TDT-VALIDACION-MGU21.md).
- **Hardware.** `probe-msdk.c` decodificó 100/100 cuadros AVC en la MGU con Media SDK/VA-API: primero 26,1 ms, total 752,9 ms. GID video solo en el proceso de ensayo; el UID/GID de producción no abre renderD128. No se activa aún hardware en la app: faltan integración de presentación/escalado y comparación completa.
- **Audio.** SmartX abrió en RUNNING pero quedó en EAGAIN incluso con foco nativo. DynamicTempMedia aceptaba la lista y seguía detenido; el usuario no oyó tonos. El desensamblado demostró que la sonda seleccionaba 0 («ninguna pista») y debe seleccionar 1. Sonda corregida y compilada con `-Wall -Wextra -Werror`, con posición/tiempo/error, restauración de autoplay y vigilante de liberación. No ejecutada tras corregirla. [Evidencia y compilación](TDT-AUDIO-MGU21.md).
- **Mapas sin ENET.** Confirmado VISIBLE=67 en el receptor. NavigationBasic usa una capa propia con el mismo ID de la superficie; estaba oculta y a 0×0 en la captura del ensayo. Herramienta local de diagnóstico/plan y cuatro regresiones. La relación con cero cuadros sigue como hipótesis, no mapa funcionando. [Análisis](MAPA-ENSAYO-LOCAL.md).
- **Verificación local.** `node --test emulator/split/*.test.js`: **98 pruebas pasan**. Node 8.16.2: sintaxis de ocho módulos instalados y carga de seis. DASH sintético con FFmpeg real: 130 cuadros, selección adaptada activa, primer cuadro 363 ms, máximo 66 ms, cero vaciados/reconexiones. HLS con 503/retrasos/PCM bloqueado/UI bloqueada: 250 cuadros, máximo productor 67 ms y cero vaciados/reconexiones. La 2 pública HLS en PC: 546 cuadros y 5.164.800 bytes al receptor PCM, sin imágenes repetidas en las muestras. Revisión adicional corrigió selección de dimensiones negativas y rechazo de formatos mixtos del mismo contador. Estas cifras no son altavoces ni validación del transporte final en MGU.
- **Artefacto local.** Motor regenerado mediante `deploy/hu artifact`, sin SSH: `dist/local-0.2.11/tdt-integrated/javi-carlab@0.2.11.tgz`, SHA-256 `3b4e31f0611de1786ce2939c0801889e58fa24182f0c05b0cd3251d27eda2f69`. Incluye los dos módulos DASH y conserva los binarios/manifiesto. No es un nuevo ZIP USB ni una publicación.
- **Cierre y límites.** Antes de retirar ENET se confirmó worker original ejecutándose, ninguna sonda activa, token propio liberado y TempMedia desconectado. SSH permanece habilitado por petición del usuario. La desconexión ocurrió antes de borrar `/tmp/bmwlauncher-tdt-probe-20261113-01`: retirar solo esa carpeta en la siguiente conexión tras comprobar que no hay procesos que la usen. No se instaló ni publicó una versión; el ZIP 0.2.11 anterior queda desactualizado. Pendientes: prueba audible corregida, transporte DASH final en MGU, sincronía A/V, ensayo prolongado y primera imagen del mapa propio.

## 2026-11-13 · Prueba temporal de vista BMW independiente

- **Alcance.** Usuario autorizó probar un mapa propio a la izquierda, con BMWLauncher y cockpit visibles; confirmó coche parado y posteriormente que el cockpit siguió igual. SSH debe permanecer habilitado hasta nuevo aviso.
- **Resultado.** Sonda C++14 compilada con avisos como errores y ejecutada en la MGU. Consultó 43 temas y obtuvo siete handles nuevos. El destino RAMSES→IVI registró superficies de NavigationBasic de 1038 × 468; se compusieron temporalmente en el panel izquierdo. Cero fotogramas: no se ha conseguido imagen BMW. Las capturas contienen todavía el OSM de la 0.2.10 instalada.
- **Diagnóstico.** Una respuesta SOME/IP vacía no demuestra efecto. Los getters de visibilidad no respondieron. Los nombres internos identifican VISIBLE=67, pero enviarlo por el transporte tampoco activó la salida; falta verificar conversión/validación del enum. No seguir adivinando valores. La ruta IVI sencilla apunta a wayland-1; BMWLauncher usa wayland-0.
- **Cierre verificado.** Respuestas a liberar cada handle; persistieron objetos gráficos y se retiraron exclusivamente los IDs propios de la sonda. Escena final igual a la inicial: 40 objetos y propiedades, excluyendo contadores. Procesos originales sin reinicio, temporales borrados, SSH abierto. Ningún cambio instalado ni publicado; fuentes/logs/capturas privados fuera de Git.
- **Pendiente.** Activación y fotogramas, ciclo de vida real, entrada y adaptación del perfil. [Contratos, direcciones y evidencia](NAVEGACION-MGU21.md#ensayo-temporal-con-bmwlauncher-y-cockpit-visibles). La prioridad posterior del usuario pasa a los parones/audio de TDT y la decodificación nativa.

## 2026-11-13 · ENET conectado · Captura de navegación y estilos originales

- **Acceso y causa.** El tráfico no enlazado a una interfaz salía por Npcap. El gateway respondió al vincular el socket a Ethernet; no se cambiaron rutas ni adaptadores. SSH estaba cerrado. Con autorización se habilitó solo el acceso, evitando la secuencia de la herramienta que podría reiniciar. Se reconfirmaron firmware 036.010.004, Node 8.16.2 y x86-64. Después el usuario ordenó mantener SSH abierto hasta que avise; esa es la instrucción vigente.
- **Recuperación.** Se copiaron a la carpeta privada fuera de Git GENIVI proxy/stub/common/core 21.47, GeniviAdapter, NavigationBasic/Fully, RAMSES 19/27, ramsesservice 42.2.3, unidades/configuración, recursos de estilo y ROOT.NDS de 64 KiB para metadatos. No se copiaron los datos geográficos completos ni destinos. Se transmitió tar por stdout SSH sin temporales en la MGU. Inventario: 259 ficheros, 158.354.603 bytes; manifiesto SHA-256 privado. Cinco archivos principales coinciden con hashes calculados en el coche. Un primer tar incluyó un nombre RAMSES inexistente; se verificaron sus miembros y se recuperaron las bibliotecas correctas aparte.
- **Hallazgos.** GeniviAdapter vivo carga GENIVI 21.47 y contiene el servidor MapViewerControlExt v30_11. NavigationBasic contiene MapViewer y RAMSES; NavigationBasic/Fully y Hmi8 usan RAMSES 27.0. El mapeo de temas distingue central/IC/HUD y Full/Default/Dynamic/Reduced. Alternative día/noche comparte perfiles con Classic: no demuestra una paleta nueva. DynamicStyleDB tiene esquema de líneas/polígonos, pero esas tablas están vacías; falta demostrar recoloreado de cartografía base por instancia. [Evidencia y hashes](NAVEGACION-MGU21.md).
- **Multimedia.** Lectura directa de renderD128 0660 root:video, libva 1, iHD y MSDK 1.24. No se ejecutó la sonda ni se probó hardware, SmartX o sonido. Ser root en el servicio de UI no valida los permisos del proceso FFmpeg con UID OAP. [Estado de TDT](TDT-VALIDACION-MGU21.md).
- **Límites y siguiente paso.** La copia elimina la falta de proxy/stub de la revisión correcta; falta reconstruir el contrato y preparar una prueba acotada de creación/liberación y composición propias. No se creó ninguna instancia, no se instalaron archivos y no se reinició la unidad. No hay nueva publicación. El ZIP local 0.2.11 anterior no incorpora esta actualización documental ni acredita un mapa funcionando.

## 2026-11-13 · 0.2.11 local · BMW local exclusivo y diagnóstico TDT

- **Encargo.** Dos solicitudes consecutivas: cartografía exclusivamente local BMW y prioridad a decodificación hardware de serie para TDT. Autorización de acceso ya configurado en solo lectura; instalación, ejecución de nuevas sondas, reinicio y publicación pendientes. La MGU no respondió al puerto SSH en su última dirección ENET; no se habilitó ni se modificó la unidad.
- **Mapa.** Retirado el proveedor OSM, su acceso a caché y BMWLAUNCHER_MAP_TILES. El panel indica indisponibilidad del mapa original, sin dibujar una polilínea como si fuese cartografía. Conservados buscador, destinos/NaviContainer, preferencias por ruta, cálculo e inicio explícito; ocultar no para el guiado. Zoom/centrado deshabilitados sin salida gráfica. La regresión usa caché ajena y función de descarga centinela: ninguna se utiliza.
- **Evidencia cartográfica.** NavController contiene creación/liberación de MapViewer por instancia, temas y variantes de estilo, y destinos IVI/RAMSES/Stream. MapAppearance OAP son interruptores, no paleta RGB. Se identificó por separado la ruta de contenido de guiado del cuadro; no se ha seguido su mapa completo hasta el renderer. Faltan proxy/stub GENIVI 21.47, MapViewer y configuración/recursos de las dos salidas. [Evidencia y límites](NAVEGACION-MGU21.md). No se usa 19.48 como si fuese compatible.
- **TDT, causas reproducidas.** El proxy usaba writeHead(...).end(), incompatible con Node 8 cuando responde 407/403/502; corregido y verificado que sigue atendiendo tras fallo de DNS. El reproductor retiraba audio tras un error inicial cualquiera: ahora solo tras pista confirmada ausente, manteniéndolo en el reintento de red. Añadidos contadores de intentos, huecos de decodificación/publicación y PCM recibido/enviado/descartado. Ningún contador equivale a altavoces.
- **Hardware primero.** Confirmadas las dependencias de libNmeVideoMSDK, exportaciones de MFX 1.24 y ausencia de aceleración en nuestro FFmpeg. No se pudo ejecutar una decodificación en MGU por falta de acceso. Se compiló una sonda VA-API 1 con perfil/VLD/YUV420, UID y carga de MFX; no decodifica y no se instala automáticamente. ABI/ELF inspeccionados; hardware, NV12→I420 y comparación hasta pantalla pendientes. [Sonda, mediciones y aceptación](TDT-VALIDACION-MGU21.md).
- **Pruebas.** 87 pruebas pasan; 48 JS instalados comprobados sintácticamente con Node 8.16.2 y ocho módulos afectados cargados. Contratos de ocho interfaces de navegación y dos de radio verificados contra el catálogo privado. Nueve capturas de UI sin red y comparación de DriveHub/barra por píxeles; revisión diurna/nocturna. Ensayo HLS con 503 y segmentos tardíos: 250 cuadros con audio normal, desactivado y bloqueado, sin reiniciar vídeo. La 1 y La 2 en PC aún muestran vaciados/paradas: no se da por resuelta la fluidez. Sin -re también hay pausas; se conserva la política anterior en la app.
- **Empaquetado.** Se preparó `dist/local-0.2.11/BMWLauncher-0.2.11-PRUEBA-LOCAL-USB.zip` (10.851.142 bytes, SHA-256 `af4d99d033488a38cc36c51b85615ed18b30935029dc5a41b692305eca490871`) con IDs intactos y gate 1.0.0, sin publicar ni instalar. OAP enlazado con donante sintético solo local; el ZIP contiene fuentes, no SDK. El lector USB reconoce los tres componentes con `ok:true` y se compararon sus ficheros contra las fuentes finales. La sonda queda en una carpeta manual fuera del catálogo instalable. Se sincronizan las versiones del manifiesto, package, shrinkwrap y RHMI (el primer enlace detectó la discordancia). Se corrige el título del componente «Motor gráfico», que estaba codificado como mojibake.
- **Reversión y pendientes.** Volver a fuentes/paquetes 0.2.10 conservando datos privados; si instalado, usar versión superior para el mecanismo Store. Eso reintroduciría OSM y no cumple el nuevo modo local. Pendientes: salida original de mapa, pruebas offline de navegación, decodificación real hardware/software, 30 minutos parado, sincronía y audio oído en i4. Los nuevos cambios quedan locales.

## 2026-11-13 · Distribución de prueba 0.2.10

- **Alcance autorizado.** Publicación solicitada por el usuario después de preparar Radio. Se reúnen navegación, radio FM/DAB, cambios previos del cockpit y la auditoría de multimedia/captura. Se mantienen identificadores y compatibilidad Node 8.16.2.
- **Entrega.** Etiqueta `v0.2.10`, app y Motor gráfico 0.2.10, Captura del mando 1.0.0; ZIP `BMWLauncher-0.2.10-USB.zip` sin SDK, donante sintético, firmware ni adjuntos privados. Canal Store: Tags de `javimagro/carlauncher`. Las entradas anteriores describen el estado local previo a esta distribución.
- **Validación preparada.** 84 pruebas locales pasaron, 15 específicas de Radio. Se verificaron contratos/permisos de navegación y radio, Node 8, enlace OAP y paquete del motor. La publicación compara los archivos finales y la huella del ZIP con el artefacto remoto antes de anunciarlo.
- **Límites.** La publicación permite instalar la prueba; no certifica aceptación SOME/IP, recepción/sonido de Radio, guiado real, audio TDT o captura física del mando. No se conectó ni modificó el coche. Para volver atrás: instalar app y Motor gráfico de 0.2.9.

## 2026-11-13 · 0.2.10 local · Radio FM/DAB original en DriveHub

- **Qué cambió.** La tarjeta de radio de demostración pasa a leer y controlar el sintonizador del coche. Mantiene las diagonales, lista/foco, cuatro filtros, favoritos, logo, programa y animación del DriveHub Android de referencia. El audio pertenece a BMW, sin radio IP ni PCM propio. Los favoritos originales se consultan; los cambios se guardan en BMWLauncher.
- **Investigación.** Catálogo MGU21 y símbolos/desensamblado de Hmi8 confirmaron TunerFmAmDab v2, herencia de TunerGeneric, listas y selección por identificador/posición, y MediaSource para activar una fuente anunciada. REA no tiene proveedor de pseudocódigo compatible configurado para ese ELF: se usaron LLVM y Capstone, sin copiar firmware al proyecto. RadioSpectrumView de DriveHub es una animación pseudoaleatoria: se conserva ese comportamiento sin presentarlo como una medida de audio. [Evidencia y operación](RADIO-MGU21.md).
- **Robustez.** Lecturas/suscripciones con caducidad, paginación y revisión de listas, una selección en curso, cancelación de continuación al ocultar, socket privado y mensajes acotados. Logos solo de BMW, límites de tamaño/caché, decodificación aislada y descarte tardío. Guardado atómico de favoritos; no se sobrescribe el archivo antes de terminar su lectura inicial. Abrir/cerrar la app no cambia la fuente ni para el sintonizador.
- **Verificación local.** 84 pruebas totales, incluidas 15 regresiones de Radio: fuente antes de sintonía, errores, concurrencia, cierre, suscripción frente a getter tardío, paginación, caducidad, imágenes, UTF-8, favoritos, filtros, toque/rueda, EPG y animación. Módulos cargados con Node 8.16.2; dos interfaces, instancia, herencia, argumentos y permisos contrastados con catálogo privado. Seis capturas del renderer propio, con conservación píxel a píxel del área izquierda y barra inferior. Enlace OAP comprobado con donante sintético.
- **Pendiente.** Probar en la MGU recepción/listas, aceptación de órdenes, sonido por altavoces, logos y EPG; ninguna prueba local demuestra esas partes. No se ha abierto SSH ni instalado/reiniciado el coche. La 0.2.10 continúa en local; no se anuncia una publicación nueva en Store.

## 2026-11-13 · 0.2.10 local · Navegación, destinos y cartografía alternativa

- **Implementación.** Mapa interactivo a la izquierda, tema día/noche, buscador/teclado español, resultados, ficha, favoritos privados, cargadores, rutas con paradas y preferencias de recarga, guiado y finalización explícita. Distribución y colores de los paneles tomados de las referencias Carlinkit de solo lectura. El mapa alternativo está identificado como OSM; las búsquedas y rutas llaman a BMW. Se conserva DriveHub y no se mezclan previsiones ficticias de batería con navegación real.
- **Investigación.** Se verificó en NavController el codificador E5. Se localizó en Hmi8 el nombre decimal de las listas de sesión y la herencia de ListViewBase. Se contrastaron contratos de ocho interfaces con el catálogo de la MGU. El motor de mapa original depende de un proxy 21.47 que no está en la copia local; el 19.48 hallado no tiene la misma versión del protocolo. No se ha conectado al coche. [Evidencia y límites](NAVEGACION-MGU21.md).
- **Fallos encontrados durante la implementación.** La conversión inversa Mercator introducía 180° de longitud; se corrigió y se añadió ida/vuelta y antimeridiano. El nuevo consumidor GPS recibía un array donde el normalizador requiere Map; se corrigió con prueba de sesión y telemetría. Los bytes de NaviContainer no pueden convertirse en un objeto JSON plano al recuperar favoritos. Las distancias/duraciones BMW son estructuras con unidades, no escalares. El enlazador OAP exige `.js` en imports propios y declarar los módulos en `mgu-app.json`; el primer enlace lo detectó y la regresión comprueba los nombres exactos.
- **Ciclo de vida y carga.** Se descartan resultados ajenos/tardíos; las sesiones creadas que llegan después del cierre se eliminan antes de disponer del proxy. Las búsquedas caducan, el cálculo no inicia guiado automáticamente y ocultar no detiene una ruta iniciada. Se mantienen todos los puntos de la ruta y se recortan segmentos al viewport. Descargas/PNG fuera del hilo de dibujo, caché de visitas, ninguna precarga de áreas.
- **Verificación local.** Han pasado **69 pruebas**, sintaxis de los JS instalados y carga de los módulos con Node 8.16.2. El verificador de catálogo confirma ocho interfaces y sus permisos. Se generaron/revisaron nueve vistas con `node tools/Previsualizar-Navegacion.js --online`; DriveHub y franja inferior son idénticos píxel a píxel entre paneles. Se enlazó el OAP con donante sintético y se preparó el paquete nativo; el lector de USB de la Store reconoce app/motor 0.2.10 y gate 1.0.0, todos con `ok:true`.
- **Entrega y pendientes.** Código y ZIP de prueba locales, sin etiqueta/publicación nueva en GitHub. Las capturas usan datos de ensayo y no prueban que el i4 conceda los métodos SOME/IP. Falta contrastar búsqueda, rutas con recarga, continuidad del guiado/voz y mando en la MGU. La cartografía BMW, el estilo vectorial propio y las previsiones de energía conservan límites documentados; no se declara la navegación completa validada en coche. La auditoría multimedia/mando previa queda incluida en el árbol local, sin dar por corregidos los altavoces por estas pruebas de navegación.

## 2026-11-13 · Auditoría de rendimiento, multimedia y captura

- **Alcance.** Revisión completa del runtime sobre `7c5b544` (0.2.9), con dos pases independientes de corrección y estructura. Se conservaron los cambios locales previos del cockpit. Se reescribió AGENTS con límites por lenguaje, procesos, compatibilidad, medición y validación. Informe y fuentes en [AUDITORIA-RUNTIME.md](AUDITORIA-RUNTIME.md).
- **Causas reproducidas.** La app no requería instalar el filtro del mando; su lease se renovaba tras una consulta lenta con solo unos 300 ms de margen. JPEG bloqueaba ese mismo hilo unos 320 ms. Un fallo del auxiliar PCM lo dejaba cerrado hasta retunar. Son fallos demostrados localmente; no se ha afirmado que sean todas las causas de los síntomas físicos.
- **Corrección.** Dependencia explícita del gate, descubrimiento asíncrono y renovación ligera con contexto reciente. Cola de fotos y decodificación aisladas. Proceso multimedia propio, reloj monotónico y secuencia MGVF publicada después de la ranura. Audio con reintentos independientes limitados. TDT difiere el catálogo y evita fanart durante reproducción. Diagnóstico de captura y contadores de vídeo.
- **Comparación.** Node 8.16.2/Windows: la foto pasó de 319,8 a 44,3 ms de hueco máximo del hilo; tiempo total de foto de 319,5 a 613,1 ms. En HLS+PCM sintéticos, dos segmentos retrasados 1.400 ms y bloqueo UI de 650 ms, el hueco del productor pasó de 666 a 65 ms. El auxiliar avanzó 13 fotogramas durante el bloqueo. No es una medida de la MGU ni prueba de altavoces.
- **Regresiones de revisión.** Se corrigieron logos que cacheaban una cancelación como fallo, cierre de proxy/worker tras error terminal y limpieza de anillo tras caída abrupta. Se verificó el texto UTF-8 del manifiesto. Las dos filas de diagnóstico se revisaron en una captura del Canvas compartido, conservando Trayecto.
- **Verificación.** Pasaron 45 pruebas locales, sintaxis de 35 archivos con Node 8.16.2 y catálogo/permisos de telemetría. El OAP enlazó con donante sintético y se generó el artefacto del renderer. El lector USB de la Store reconoció los tres componentes y verificó su empaquetado. El auxiliar C compiló con avisos como errores y se inspeccionó su ELF/ABI; no se ejecutó el ELF nuevo por falta de entorno Linux local.
- **Ingeniería inversa.** LLVM verificó espera de escritura, estado de flujo y rechazo de arranque en el plugin SmartX descargado. El código público Intel describe su IPC. REA pudo identificar el ELF, pero no decompilarlo con los proveedores disponibles. No se conectó al coche.
- **Pendiente y distribución.** Cambios locales, todavía sin versión nueva publicada. Quedan exclusividad real del mando, foco/ruta/sonido SmartX, sincronía A/V y tiempos de arranque en el i4. La investigación encontró las API de foco en el catálogo, pero no prueba que conecten nuestro PCM; no se han añadido órdenes a ciegas.

## 2026-11-12 · Iconos de batería HV en el cuadro

- **Vista.** El icono de temperatura HV pasa a la izquierda del valor, como en Carlinkit. Más a la izquierda aparece una batería con ventilador azul cuando el coche indica precalentamiento activo. El diseño usa el testigo observado en el i4 como referencia. [Referencia visual del i4](https://www.i4forum.de/forum/thread/843-was-bedeutet-dieses-symbol-batterie-mit-propeller/)
- **Centrado.** La primera versión centraba solo el texto y la fila quedaba desplazada al encenderse el testigo. El dibujo centra ahora el ancho de todos los elementos visibles. En las dos capturas de 480 px, la fila quedó a un píxel del centro.
- **Verificación.** Pasaron 37 pruebas locales. La prueba comprueba que la activación y la caducidad de la muestra actualizan la banda de batería sin cambiar la temperatura. Se revisaron las capturas de ambos estados con Node.js 8.16.2. Queda validarlo en el cuadro del i4.

## 2026-11-12 · 0.2.9 · Réplica de Trayecto y diagnóstico del cuadro

- **Trayecto.** Tras probar la 0.2.8, el usuario indicó que sobraban lecturas en la tarjeta. Se recuperaron los seis indicadores, la gráfica de altura y las dos temperaturas del diseño Carlinkit con las lecturas del coche. La energía se etiqueta como aproximada y la gráfica se dibuja con muestras GPS válidas. Los campos adicionales siguen en Lecturas del coche.
- **Cockpit.** Con BMWLauncher abierto, el usuario no encontró «Cluster renderer» en Contenido del cuadro. El motivo concreto sigue pendiente. Se añadió una fila de diagnóstico para distinguir una herramienta ausente, falta de respuesta, destino incompatible, capa rechazada o widget visible. Se documentó la selección desde el mando del volante.
- **Verificación.** Pasaron 37 pruebas locales. Se revisó la captura de Trayecto, se comprobaron los mensajes de selección y visibilidad y se volvió a probar el protocolo con el cliente 0.5.8. Falta verificar el widget en el cuadro del i4. [BMWLauncher 0.2.9](https://github.com/javimagro/carlauncher/releases/tag/v0.2.9)

## 2026-11-15 · Escala y posición del cockpit

- En el i4 el usuario veía indicadores pequeños y centrados. Se reprodujo el encuadre anterior en el cliente simulado: los ejes de Carlinkit se calculaban sobre un rectángulo centrado de 600 × 500 en un destino 2240 × 896. Además, la capa pintaba un fondo rectangular propio y el arte del sol y la tormenta conservaba parte del recorte opaco.
- Comparadas las capturas de Carlinkit y las proporciones de `view_cockpit_composition.xml`, `fractions_cockpit.xml` y `fractions_cockpit_battery.xml` de BMWLauncher Android (`427786f4`). Su transporte CarPlay usa otro lienzo y calibración. El encuadre ID8 ahora mide 1120 × 620 y envía en 1:1 únicamente la columna derecha transparente de 400 × 510. Se reproporcionaron texto, arte, curva HV y regla de consumo. Se portó la máscara de integración para el sol y la tormenta. El área izquierda está definida para una futura capa de mapa dentro del mismo widget.
- Pasaron 272 pruebas sobre el `main` que ya incluye el aviso de TDTWorld. Con el cliente oficial de Cluster renderer 0.5.8 y Node 8.16.2, el receptor local recibió 816.000 bytes de imagen inicial y 243.200 bytes al cambiar solo la potencia, frente a 768.000 y 234.240 bytes antes. Se revisaron capturas con el recorte documentado normal y M, incluidas lluvia máxima, potencia negativa y ausencia de datos. Pendiente comprobar el encuadre físico y las máscaras del i4.

## 2026-11-12 · 0.2.8 · Trayecto en directo y widget del cuadro

- **Estado térmico.** El usuario observó 33 °C junto a «Limitación por frío». En 0.2.7 ese texto correspondía al estado condicional del catálogo MGU21. Se corrigieron las etiquetas, se añadió la suscripción y se acortó la caducidad. La prueba presenta 33 °C a la vez que el estado 2 y retira la etiqueta cuando la muestra caduca.
- **Trayecto.** Se sustituyeron los datos de ejemplo por lecturas del coche. El modelo compartido mantiene las unidades, los periodos y la validez de cada muestra. La vista comprobada incluye velocidad, batería, autonomía, distancia y media de los cuatro periodos, duración, altitud GPS, temperaturas y precalentamiento.
- **Cuadro.** Se reprodujeron el tiempo, la batería y el consumo de Carlinkit en un widget seleccionable de iDrive 8. En Node.js 8.16.2, el cliente publicado de Cluster renderer 0.5.8 envió al servidor local simulado un fotograma RGBA inicial, la banda actualizada al cambiar la potencia y cerró el socket al ocultarse. Se revisaron las imágenes del widget y de Trayecto con datos simulados.
- **Verificación.** Pasaron 37 pruebas locales, la validación del manifiesto con el catálogo MGU21 y el empaquetado de MGU Store. Queda comprobar el widget en el cuadro del i4, la lectura de potencia HV y los altavoces con la prueba de TDTWorld. [BMWLauncher 0.2.8](https://github.com/javimagro/carlauncher/releases/tag/v0.2.8)

## 2026-11-12 · Prueba de la 0.2.7 en el i4

- **TDTWorld.** El usuario sigue viendo pausas y reconexiones. Después aparece «Audio · salida bloqueada» y la imagen sigue parándose a intervalos. Ese aviso de la 0.2.7 podía indicar tanto que el PCM no avanzaba como que el auxiliar había dejado de responder. Se separaron ambas situaciones, se habilitó escritura no bloqueante tras configurar ALSA y se añadió la causa de reconexión cuando FFmpeg la proporciona.
- **Emisión real.** Se comprobó con FFmpeg 9.0.2 que la selección anterior tomaba 1280 × 720 en La 2. El código de prueba lee la lista HLS y selecciona el programa de 640 × 360 con su pista de audio. La lista de RTVE declara aproximadamente 3,0 Mb/s y 1,16 Mb/s, respectivamente. En Windows, el reproductor con el proxy local entregó 400 fotogramas con un hueco máximo medido de 91 ms y 3.840.000 bytes PCM a un receptor de prueba. Queda medir fluidez y audio en la MGU. [Selección de programas de FFmpeg](https://raw.githubusercontent.com/FFmpeg/FFmpeg/n9.0.2/libavformat/hls.c)
- **Potencia HV.** La 0.2.7 muestra «Error de lectura» si falta cualquiera de las dos respuestas. La sonda distingue tensión y corriente, ausencia de respuesta, fallo del método y rechazo TASU o UDS. Da más tiempo a una respuesta pendiente y admite una respuesta válida cuando el SDK no devuelve confirmación del método. Se verificó en pruebas la recepción sin confirmación y el diagnóstico de una negativa UDS de corriente. Falta identificar el motivo real de la lectura fallida en el i4.
- **Verificación local.** Pasaron 35 pruebas. Se verificaron Node.js 8.16.2, el manifiesto contra el catálogo de la MGU y los paquetes OAP y de herramienta. Los cambios se incorporaron a la 0.2.8.

## 2026-11-12 · 0.2.7 · Potencia de batería HV

- **Lectura.** Se reprodujo en el OAP el cálculo del perfil OBD de CarLauncher Android. El proxy TASU de la MGU lee al SME con `22 E5 4D` para tensión y `22 E5 61` para corriente. El manifiesto concede acceso al método de envío y al evento selectivo de respuesta. La aplicación solo emite esas dos peticiones de lectura.
- **Presentación.** En Lecturas del coche, la fila de batería HV muestra la potencia firmada en kW junto a tensión y corriente. Se requiere un par válido del mismo ciclo y se cancela el muestreo al salir de la vista.
- **Verificación.** Pasaron 34 pruebas locales. Con 400 V y corriente de ±50 A, la sonda produce ±20 kW. Se comprobó el filtrado de respuestas ajenas, la liberación del proxy, la compatibilidad con Node 8.16.2, el catálogo MGU21 y el enlace OAP con donante sintético. Falta confirmar que la MGU del i4 autoriza ambas consultas y devuelve muestras en directo. [Escalas y prueba en el coche](TELEMETRIA-MGU21.md#potencia-de-la-batería-hv)

## 2026-11-12 · 0.2.7 · Pausas de TDTWorld y periodos de viaje

- **Síntoma.** La 0.2.6 conserva el último fotograma en el i4, pero la imagen se congela a intervalos y el audio muestra error de reproducción. En Windows, con FFmpeg 9.0.2, se sirvió por HTTP una muestra HLS de un segundo por segmento y se retrasaron dos segmentos 1.400 ms. Con el audio desactivado, la 0.2.6 presentó dos pausas de 1.417 y 1.416 ms.
- **Vídeo.** El reproductor acumula 40 fotogramas I420 antes de mostrar el primero y reutiliza los búferes, con un límite de 80. Con la misma muestra, el mayor hueco observado fue de 70 ms en 240 fotogramas, tanto con el audio desactivado como con un receptor PCM de prueba. Este último recibió 2.294.400 bytes. Si se vacía el búfer, muestra «Cargando vídeo» sobre el último fotograma hasta que puede continuar. [Ritmo de lectura de FFmpeg](https://ffmpeg.org/ffmpeg.html)
- **Audio.** El código anterior compartía un aviso para un bloqueo de escritura y un error de ALSA. El auxiliar reintenta una escritura que devuelve cero o `EAGAIN` y registra códigos negativos de apertura, formato y escritura. Node sigue drenando el audio cuando el destino falla y muestra el código cuando se puede recuperar. Se comprobó el formato ELF x86-64, el intérprete `/lib/ld-linux-x86-64.so.2` y las dependencias de glibc. Falta ejecutar el auxiliar con SmartX y comprobar el audio por los altavoces del i4. [Errores de PCM en ALSA](https://www.alsa-project.org/alsa-doc/alsa-lib/group___p_c_m.html)
- **Trayecto.** `ResetLogic3.bcDataAll` alimenta Datos de viaje en el HMI original. Se añadieron cuatro periodos de lectura en el diagnóstico. Se comprobó el manifiesto contra el catálogo y el formato con muestras simuladas. Queda contrastar los cuatro periodos simultáneamente con el cuadro del i4 y validar una señal de potencia instantánea en kW. [Escalas y señales](TELEMETRIA-MGU21.md)
- **Android Auto.** En la 0.2.6, el usuario abrió la proyección de serie y después BMWLauncher. El diagnóstico mostraba «No» en `Android Auto · vídeo`. La comprobación de la salida de vídeo queda aplazada hasta disponer de ENET. [Vídeo de Android Auto](ANDROID-AUTO-MGU21.md)
- **Verificación local.** Se contrastó el manifiesto con el catálogo, se cargaron los módulos en Node 8.16.2 y se empaquetaron el OAP y la herramienta con MGU Store. La revisión de la vista se hizo con las órdenes de dibujo del simulador.
- **Distribución de prueba.** La etiqueta `v0.2.7` se distribuye por el canal Tags. La publicación incluye el ZIP para USB. [BMWLauncher 0.2.7](https://github.com/javimagro/carlauncher/releases/tag/v0.2.7)

## 2026-11-12 · 0.2.6 · Reproducción de TDTWorld y unidades de telemetría

- **TDTWorld.** En el i4 se veían cortes de imagen y no sonaba el audio. Se reprodujo en Windows la presión de una salida PCM que no leía. La versión anterior pausaba el PCM del mismo FFmpeg que suministraba el vídeo. Ahora se drena el PCM independientemente de la salida y se conserva el último fotograma durante el reintento. Se usa `plug:smartx` con la ruta frontal de medios. El aviso distingue fallos de apertura, formato y escritura.
- **Prueba de reproducción.** Con FFmpeg 9.0.2, HLS local y el receptor PCM bloqueado, el mayor hueco entre fotogramas de la muestra pasó de 1.300 a 331 ms. Con la salida PCM operativa y un HTTP 503 temporal en un segmento, la prueba produjo 50 fotogramas y 1.232.896 bytes de PCM. Pasaron las 30 pruebas locales. Falta comprobar imagen y sonido en el i4 y si la ruta de medios necesita que iDrive le conceda el foco. [Reintentos HTTP de FFmpeg](https://ffmpeg.org/ffmpeg-protocols.html#http)
- **Telemetría.** El usuario contrastó `182` con 91 %, `431` con 431 km, `112` con 16 °C y `170` con 17,0 kWh/100 km desde fábrica. Se comprobó que el HMI resta 50 al valor bruto de temperatura HV, por lo que `69` representa 19 °C. Se muestran las conversiones, batería y autonomía en **Ahora** y las temperaturas en Trayecto. El consumo del trayecto en curso y la potencia en kW siguen en investigación. [Telemetría MGU21](TELEMETRIA-MGU21.md)
- **Distribución.** Se comprobó la vista en Chrome, la carga con Node 8.16.2, el empaquetado con MGU Store y el enlace OAP con donante sintético. La etiqueta `v0.2.6` se distribuye por el canal Tags y la publicación incluye el ZIP para USB. [Publicación](https://github.com/javimagro/carlauncher/releases/tag/v0.2.6)

## 2026-11-12 · 0.2.5 · Lecturas del coche fijas

- **Síntoma y causa.** En el i4, el valor de velocidad seguía en 0 al moverse. Se reprodujo con el código de 0.2.4 y un proveedor simulado. El OAP consultaba velocidad, trayecto, altura y otros campos con getter solo al abrir la app.
- **Corrección.** Se añadió la suscripción de velocidad y su lectura cada dos segundos. Los demás getters se repiten cada diez segundos. Una respuesta tardía de un getter cede a una notificación recibida durante esa consulta. El panel muestra la edad de las muestras y marca las lecturas caducadas. La velocidad muestra km/h y distingue cero de señal inválida.
- **Verificación.** Pasaron 28 pruebas locales, incluidas la transición desde 0, la vuelta a 0, el reintento tras error y la caducidad. Se comprobó el manifiesto contra el catálogo de la MGU, la carga con Node 8.16.2, la vista en Chrome, el enlace OAP con donante sintético y la lectura del ZIP con el empaquetador de MGU Store.
- **Prueba en el i4.** El usuario confirmó que la velocidad cambia al moverse. La autonomía de la app y la del cuadro mostraron 431 km. El consumo medio bruto 170 coincidió con 17,0 kWh/100 km. Queda por comprobar la precisión de la velocidad, a qué periodo corresponde cada media BC y qué campos del segmento de viaje cambian durante la marcha. [Lecturas del coche](TELEMETRIA-MGU21.md)
- **Distribución.** La etiqueta `v0.2.5` está destinada al canal Tags de MGU Store y la publicación incluye el ZIP para USB. [Publicación](https://github.com/javimagro/carlauncher/releases/tag/v0.2.5)

## 2026-11-12 · 0.2.4 · Captura del mando en MGU21

- **Síntoma en el i4.** Inclinar el mando a la izquierda saca de BMWLauncher e inclinarlo arriba abre los accesos rápidos.
- **Causa.** El OAP observa la notificación de FrontCCU y la entrega a BMWLauncher. `Hmi8` también recibe ese evento. El desensamblado confirma que procesa la inclinación y que su operación de desplazamiento izquierdo puede entrar en la ruta de Atrás.
- **Corrección.** La herramienta opcional `javi-ccu-gate` usa el punto de interposición comprobado en CommonAPI-SomeIP. El servicio renueva el permiso solo con la capa confirmada, el mando conectado al OAP y un destino de retorno válido. La casita solicita ese destino a `hmictl` y espera la transición. [Análisis del mando](MANDO-MGU21.md)
- **Verificación.** Pasaron 25 pruebas JavaScript y la prueba C++ de los dos tipos de eventos y la caducidad. Chrome confirmó que tocar el mapa conserva la app, que la inclinación lateral cambia el foco y que la casita cierra la vista. Se comprobó la carga con Node.js 8.16.2, el enlace OAP con donante sintético y la lectura de los tres componentes con el empaquetador de MGU Store. El ELF es x86-64 y su símbolo de glibc más reciente es `GLIBC_2.17`.
- **Distribución.** La etiqueta `v0.2.4` incluye la app, el motor gráfico y la herramienta opcional de captura. La publicación de GitHub incluye el ZIP para instalar por USB. [Publicación](https://github.com/javimagro/carlauncher/releases/tag/v0.2.4)
- **Pendiente en el i4.** Verificar que `Hmi8` carga el filtro, que la rueda y los botones solo llegan al destino previsto, que la casita vuelve al contexto anterior y que la cámara o un aviso liberan el mando. Para revertir, desinstalar la herramienta y reiniciar iDrive. [Prueba desde USB](README.md#probar-el-mando-con-024-desde-usb)

## 2026-11-11 · 0.2.3 · Prueba de TDTWorld en el i4

- **Paquete.** La actualización incluye FFmpeg 9.0.2 estático para Linux x86-64, certificados CA y el auxiliar PCM para glibc 2.27. El motor abre el ejecutable incluido y compone el vídeo por software dentro de DriveHub. El auxiliar intenta abrir la salida SmartX frontal de la MGU y se detiene al cerrar la emisión. Si no abre la salida o se atasca, la reproducción recupera el vídeo y muestra el estado del audio.
- **Comprobación.** La primera prueba con La 2 llegó a una pista WebVTT que el binario reducido no reconocía. Se añadió WebVTT y el binario final produjo vídeo I420 y audio PCM con HLS con subtítulos y DASH, ambos servidos por HTTPS en Linux. Las emisiones reales de La 2 y 24h produjeron fotogramas I420 a través del proxy y el búfer de BMWLauncher. Las fuentes concretas probadas de TV3 y Teledeporte fallaron desde el mismo servidor. El auxiliar PCM pasó la prueba con el destino ALSA `null`. El empaquetador conservó los permisos de ejecución y el OAP 0.2.3 se enlazó con donante sintético. [Compilación y pruebas del binario](https://github.com/javimagro/carlauncher/actions/runs/43108768025) · [Prueba de emisiones](https://github.com/javimagro/carlauncher/actions/runs/43109032578)
- **Prueba en la unidad.** Desde la fuente `javimagro/carlauncher` en el canal Tags, actualiza a 0.2.3, reinicia iDrive y abre TDTWorld con `mgu-uplink` conectado. Comprueba vídeo, sonido y cambio de canal con el mando mientras el coche está parado. Si hace falta revertir, la Store puede instalar el código anterior empaquetado con una versión superior en ambos componentes. [Pasos de actualización](README.md#actualizar-desde-mgu-store)

## 2026-11-11 · Decodificación de vídeo en MGU21

- **Decodificador de serie.** Los ELF de `proyeccion-y-definiciones.tar` se leyeron de la MGU del i4. En `libNmeVideoMSDK.so`, el desensamblado confirma llamadas a `disp_MFXVideoDECODE_DecodeHeader` en `0x21185`, `DecodeFrameAsync` en `0x22ad7` y `SyncOperation` en `0x22bbb`. El código selecciona los identificadores AVC/H.264, MPEG-2 y HEVC, y abre `/dev/dri/renderD128` mediante VA-API. La ruta de hardware utiliza NV12. `libNmeVideoSW.so` exporta la fábrica de decodificación de Cinemo por software. [Intel Media SDK](https://github.com/Intel-Media-SDK/MediaSDK)
- **Firmware.** De los SWFL `00005685` y `000056E5` de la revisión `036_010_004` se extrajeron y comprobaron `libva.so.1`, `libva-drm.so.1`, `iHD_drv_video.so` y el runtime Intel Media SDK 1.24 en Linux x86-64. El `libavcodec.so.57.107.100` del firmware declara en sus opciones de compilación cuatro variantes de AAC, acceso a archivos y VA-API desactivado. La inspección de los SWFL disponibles no localizó un ejecutable `ffmpeg` de serie ni un demultiplexor HLS o DASH habilitado en esas bibliotecas. [Versiones de FFmpeg](https://ffmpeg.org/olddownload.html)
- **Acceso y composición.** La regla `20-dri-permissions.rules` configura `renderD128` con grupo `video` y modo `0660`. La ruta gráfica de Cinemo configurada para el reproductor de serie apunta a `wayland-1` con su ID IVI. El método SOME/IP `MediaPlayer.playFile` acepta una ruta y un idioma y devuelve un estado, sin fotogramas. BMWLauncher requiere fotogramas I420 para componer en su tarjeta. Con VA-API habría que transferir el NV12 desde el dispositivo y convertirlo a I420 antes de enviarlo. La 1, La 2 y Antena 3 dieron H.264 y AAC en la consulta local. Queda por verificar el acceso efectivo del proceso y la decodificación de una de esas muestras en el i4. [API de imágenes de libva](https://github.com/intel/libva/blob/1.8.3/va/va.h) · [Protocolo de vídeo de mgu-render](https://github.com/robertnisipeanu/mgu-store/blob/main/native/mgu-render/PROTOCOL.md#video)
- **Audio.** La configuración de serie identifica un destino PCM frontal estéreo a 48 kHz de SmartX y el firmware contiene su complemento ALSA. Queda por comprobar si admite un flujo auxiliar y cómo se arbitra el audio con la fuente activa de iDrive.

## 2026-11-15 · TDTWorld: aviso de sintonización y logos locales

- En reproducción, el aviso inferior solo mostraba canal y título. Se trasladaron las dimensiones, la paleta y la estructura de `activity_player.xml` de TDTWorld para Carlinkit (`456bb5d`). Incluye logo, reloj, progreso del programa actual, horario, minutos emitidos, descripción y carátula. El plazo se cuenta desde que arranca el canal. La recuperación de la misma emisión no vuelve a abrir un aviso oculto.
- Se importaron los 2.068 archivos de logos del proyecto Android, incluidos dos SVG rasterizados en PC. La correspondencia usa los catálogos de sus seis países, sus alias y las huellas de las URL. El paquete tiene 2.065 imágenes distintas y 12.905.818 bytes. En la MGU se lee cada imagen local bajo demanda y se retienen hasta 24. Para canales sin marca en la referencia se usa su icono genérico o las iniciales. La carátula sigue procediendo de la programación cuando está disponible.
- Pasaron 262 pruebas, se verificaron las 2.065 imágenes del paquete, la lectura con Node 8.16.2 y las capturas visible, oculta y sin guía en el simulador. Queda comprobarlo instalado en el i4.

## 2026-11-11 · TDTWorld con programación y emisiones

- **Datos.** TDTWorld integra el catálogo oficial de TDTChannels con el respaldo de su listado de GitHub, y consulta la guía compacta y el fanart de TDTWorld por país. En la consulta española se obtuvieron 762 canales, con guía para 15 y 668 entradas de fanart. La disponibilidad depende de cada publicación. Se conserva una copia de catálogo, guía y fanart para reconexiones.
- **Interacción.** El giro selecciona el canal, arriba y abajo cambian el programa y el toque o la pulsación abren la emisión. Se añadieron guía, favoritos, categorías combinables, orden personalizable y reanudación del último canal visto.
- **Reproducción.** El decodificador abre las fuentes directas y resuelve las emisiones públicas de Atresplayer. Se comprobaron fotogramas de La 1, La 2, Teledeporte y Antena 3 en la estructura de memoria compartida de `mgu-render`. La prueba con audio de La 1 recibió PCM estéreo de 48 kHz de la misma sesión y liberó la memoria al salir. Se probó un manifiesto DASH local y el salto a una fuente alternativa tras un HTTP 404. El ejecutable de la unidad, su salida de audio, el mando físico y los canales con reproductor propio siguen pendientes.
- **Regresión.** La prueba `node --test emulator/split/tdtworld.test.js` cubre alias de programación, fanart atrasado, ajustes persistentes, cambio de canal, cierre de la emisión y formato I420. Se corrigió el orden del catálogo en Node 8 evitando depender de la estabilidad de `Array.sort`.

## 2026-11-11 · Distribución de DriveHub y tarjeta TDTWorld

- **Distribución.** La antigua barra vertical de accesos de iDrive medía 84 píxeles en el lienzo lógico. Ese ancho pasa al panel izquierdo, que reserva 1038 × 468 para Android Auto, el mapa o el diagnóstico. La franja de energía queda debajo y DriveHub gana 44 píxeles lógicos de altura.
- **TDTWorld.** Se tomó como referencia la vista de canales de TDTWorld sin menú superior. La nueva página ocupa todo el ancho de DriveHub y muestra canales, progreso, horario y ficha del programa de ejemplo. Al tener el foco, el giro mueve la selección y el deslizamiento horizontal vuelve al carrusel.
- **Verificación.** Se comprobaron en Chrome el cambio de canal en ambos sentidos, el desplazamiento al último canal y el gesto de vuelta a Noticias. Los píxeles del lado izquierdo se mantienen al cambiar de tarjeta. Pasaron 18 pruebas locales y la vista carga con Node.js 8.16.2.

## 2026-11-11 · 0.2.2 · Prueba de telemetría desde MGU Store

- **Pantalla de prueba.** El panel izquierdo muestra lecturas brutas de batería, autonomía, Trayecto, temperaturas, altura y estado de vídeo de Android Auto. Distingue espera, falta de muestra y error. La tarjeta Trayecto indica el estado de precalentamiento cuando llega una lectura válida. La franja de energía conserva los números de demostración para la comparación.
- **Integración.** El OAP usa permisos por campo de solo lectura y suscripción. Envía muestras a un socket Unix del renderizador restringido al UID de BMWLauncher. Al salir se desconecta y libera las suscripciones. Se conserva el ID de app y el acceso de iDrive.
- **Verificación.** Pasaron 17 pruebas locales, se revisó la pantalla con datos simulados en Chrome y se validaron los campos contra el catálogo del i4. Se empaquetaron las fuentes y el motor gráfico, se enlazó el OAP con donante sintético y se comprobó la compatibilidad con Node.js 8.16.2.
- **Prueba en la unidad.** Se distribuye con la etiqueta `v0.2.2` del canal **Tags**. La foto de **Lecturas del coche** y los valores del cuadro permiten comprobar las escalas sin ENET. El estado de vídeo indica qué comunica iDrive. La captura del flujo de Android Auto queda pendiente. [Actualizar y probar](README.md#actualizar-desde-mgu-store)
- **Reversión.** Si hace falta restaurar el comportamiento de 0.2.1 desde el canal Tags, empaquetar ese código con un número de versión superior en ambos componentes para que la Store lo ofrezca como actualización.

## 2026-11-11 · Android Auto y precalentamiento HV · Análisis local

- **Android Auto.** Se localizó `NmeAndroidAutoDisplay::OnVideoFrame` antes de componer el HMI. El firmware también documenta una ruta de vídeo Cinemo hacia `wayland-1` y un puente H.264 asociado a pantallas alternativas. Queda por identificar el objeto y la superficie que usan la proyección central en directo. [Evidencia y siguiente comprobación](ANDROID-AUTO-MGU21.md)
- **Encuadre.** La prueba en el simulador colocó una captura de Android Auto solo a la izquierda. La comparación de píxeles confirmó que las tarjetas y la franja de energía eran idénticas. La vista local deja espacio arriba y abajo al mantener el aspecto panorámico de la captura.
- **Precalentamiento.** La MGU aceptó activar la depuración, pero SSH cortó antes de autenticar. Se cerró la depuración y se comprobó el cierre del puerto. El usuario inició el precalentamiento desde el menú original de BMW y confirmó que apareció una batería pequeña en el cuadro. Queda pendiente correlacionar ese cambio con `statusVWM` en directo.

## 2026-11-11 · Telemetría y Android Auto · Capturas del i4

- **Sesión.** Se habilitó SSH temporalmente con autorización. El catálogo leído en la unidad coincide por SHA-256 con el extraído del SWFL. Al terminar, la MGU confirmó el cierre, el indicador de depuración quedó inactivo y el puerto dejó de responder.
- **Trayecto.** `BcPersonal.driveSegment` respondió con una estructura de 107 bytes y valores en los campos de distancia, duración, consumo, velocidad media y carga al inicio y al final. Se vieron ofertas de `KombiIF`, `LSCDataSink` y `PredictiveThermalManagement`. Los getters UDP directos recibieron `EPERM`. Queda pendiente comprobar sus valores a través de un OAP autorizado y validar las escalas de Trayecto.
- **Precalentamiento.** El binario original `Hmi8` usa el bit 0 de `statusVWM` para el icono de actividad y trata 61–63 como valores sin indicador válido. La sonda añade lectura y suscripción de estado térmico. La orden de control `operationMode` queda fuera de la sonda. [Detalle de telemetría](TELEMETRIA-MGU21.md#precalentamiento-hv)
- **Android Auto.** Con el applet `0x32` en primer plano se capturaron la pantalla central y la superficie `100` de `Hmi8`, ambas a 2880 × 960. Android Auto y las barras de iDrive ya están dibujados en la superficie de `Hmi8`. Winston no mostró una superficie de proyección separada en esta escena. Se borró el archivo temporal de captura de la MGU. El vídeo de proyección y el envío de entrada siguen siendo puntos de integración pendientes.
- **Copia local.** Se verificaron dos archivos tar con 149 componentes en total y dos PNG en la carpeta privada `MGU21-036.010.004-analisis`, fuera del repositorio. Incluyen el HMI, Winston, el catálogo, las bibliotecas de vehículo y los componentes de vídeo de proyección.

## 2026-11-11 · Telemetría · Primera comprobación ENET en el i4

- **Comprobación.** Con el coche parado, el gateway y la MGU respondieron a consultas de identificación de solo lectura por ENET. La unidad lleva `SWFL 000056EE 036_010_004`, la misma revisión del catálogo analizado en local.
- **Acceso.** El puerto SSH no respondió en los intentos dirigidos a la dirección que devolvió la MGU. El DTC de depuración activa `B7F8E5` estaba ausente. La sesión se realizó después de recibir autorización para habilitar el acceso temporal.

## 2026-11-11 · Telemetría · Inspección local MGU21

- **Hallazgo.** El catálogo del SWFL `000056EE 036_010_004` expone dos candidatos de carga HV visible, autonomía eléctrica con unidad y validez, consumos medios, un segmento de viaje, altura GNSS y temperaturas. Las bibliotecas proxy ELF del SWFL `000056E7` son x86-64. La disponibilidad real y varias escalas siguen pendientes. Se conservan las referencias y el procedimiento en [Telemetría del i4](TELEMETRIA-MGU21.md).
- **Diferencia con eDrive.** IterioDev eDrive 1.1.0 usa `DDBC` y una estimación de autonomía. El perfil Gen5/i4 del BMWLauncher Android usa `E5CE` para carga del pack. Esta diferencia da una hipótesis para el dato ausente. La respuesta del i4 se verificará con ENET.
- **Preparación y pruebas.** La sonda OAP se prepara en una carpeta temporal a partir del SWFL o del catálogo extraído. Pasaron trece pruebas locales, con casos de cierre de suscripciones y exclusión de coordenadas. Se enlazó la variante con un donante sintético y se ejecutó el módulo de captura con Node.js 8.16.2. La captura en la MGU y la conexión a las tarjetas quedan pendientes.

## 2026-11-11 · 0.2.1 · Mando, red y nombre de la herramienta

- **Mando.** En el i4, desplazar el mando a la izquierda salía de la app y girarlo no recorría las tarjetas. La 0.2.0 solo recibía muestras cuando el renderizador anunciaba captura. El componente comunitario `mgu-inputgate` publicado declara ID7. Se añadió la lectura OAP de FrontCCU para la rotación cuando el renderizador no captura y se desactivó la inclinación lateral en BMWLauncher. Las pruebas locales cubren ambas entradas. Queda por confirmar la recepción en el i4 y cómo mantener la página si el HMI procesa la inclinación por su cuenta.
- **Red.** Tiempo y Noticias fallaban mientras la Store indicaba conexión. Revisando el instalador se reprodujo el caso de una app cuyo permiso de red se declara en una actualización aplicada al reinicio. La sincronización del permiso puede ocurrir antes de que se aplique la cola ID8. El servicio comprueba el paquete instalado, repone su entrada individual de `mgu-uplink` y espera a que la app reciba su conexión. Tiempo y Noticias muestran el motivo si la descarga falla. Se verificó en una instalación simulada. Falta confirmar la causa concreta y la descarga en la unidad.
- **Iconos.** El usuario recordó dos nombres distintos. El paquete conserva un solo acceso OAP, **BMWLauncher**. La herramienta figuraba como **BMWLauncher · interfaz iDrive** y ahora se llama **Motor gráfico de BMWLauncher**. Si ambos accesos aparecen en el menú nativo de iDrive, queda pendiente identificar el segundo en el registro instalado.
- **Verificación de 0.2.1.** Pasaron once pruebas locales. Node.js 8.16.2 cargó los módulos y consultó Open-Meteo y los RSS. El OAP se enlazó con donante sintético y se generó el artefacto de la herramienta. Se comprobó que el paquete mantiene un único acceso y el permiso de internet.
- **Distribución.** La etiqueta `v0.2.1` contiene la app y el motor gráfico para el canal **Tags** de MGU Store. [Pasos de actualización y prueba](README.md#actualizar-desde-mgu-store)

## 2026-11-11 · 0.2.0 · BMWLauncher y tarjetas de DriveHub

### Documentación del proyecto

- **Cambio.** Se fijó en `ARQUITECTURA.md` la responsabilidad de cada lenguaje y componente, con referencias comunitarias y documentación de las bibliotecas. `AGENTS.md` indica qué leer antes de tocar el código y cuándo actualizar la bitácora.
- **Verificación.** Se comprobaron los enlaces locales entre ambos documentos y el README. Las decisiones de mapa y reproducción se registraron como candidatas pendientes de validación en ID8.

### Interfaz y navegación

- **Cambio.** Se retiró la barra izquierda de accesos y se reservó el mapa. La derecha dibuja las tarjetas integradas y una barra fija de energía. Trayecto y Radio son demostraciones. El ID OAP y los UUID se conservaron para actualizar sobre CarLauncher.
- **Cómo.** El estado de foco y los gestos viven en `drivehub-state.js`, el dibujo en `drivehub-view.js` y la conexión al renderizador en `drivehub-session.js`. El simulador utiliza los mismos módulos.
- **Verificación.** En Chrome, con datos de prueba y reales, se comprobó el deslizamiento, el foco, el selector de día de lluvia y el cambio de noticias. La comparación de capturas de 1960 × 520 confirmó que el área del mapa y la barra de energía conservaban sus píxeles al cambiar de tarjeta. La prueba de geometría confirma que ese lienzo ocupa 2880 × 764 en el área ID8 documentada.
- **Pendiente.** Verificar Winston y el mando físico en el i4. Si el toque funciona y la rueda no cambia el foco, comprobar primero si el renderizador anuncia y entrega FrontCCU antes de modificar el estado del carrusel.

### Acentos en la interfaz

- **Síntoma y causa.** En las primeras capturas aparecía `?` en palabras como «precipitación». El atlas base carecía de parte del juego de caracteres español y no se cargaba el atlas latino.
- **Corrección.** Se incluyó el atlas latino de Inter y se seleccionó desde `vendor/i18n.js`.
- **Verificación.** `node --test emulator/split/drivehub.test.js` comprueba la presencia de glifos españoles. Las capturas de Tiempo y Noticias confirmaron su representación.

### Fotos de EL PAÍS

- **Síntoma y causa.** Algunas noticias mantenían la imagen de reserva. Las fotos originales de EL PAÍS superaban el límite de resolución o memoria del decodificador JPEG.
- **Corrección.** Se solicita el ancho de 640 px al servicio de imágenes de EL PAÍS y se recorta al encuadre de la tarjeta. Se mantienen los límites del decodificador y la imagen de reserva ante fallo.
- **Verificación.** Se midieron las respuestas antes y después y se comprobó en Chrome que aparecían fotos reales de EL PAÍS y Xataka. Repetir el mismo cambio de noticia si falla una imagen tras tocar el proveedor o el decodificador.

### Red, caducidad y publicación

- **Qué se hizo.** Open-Meteo actualiza cada 30 minutos y los RSS de EL PAÍS, Xataka y Motorpasión cada 15 minutos mientras la app está abierta. Se conserva la última respuesta válida y se reintenta pasados dos minutos ante error. Tiempo usa Madrid hasta disponer de una fuente de ubicación validada.
- **Cómo.** Se separaron las descargas en un proceso con el UID OAP y DNS de `mgu-uplink` para usar la vía de red de la Store.
- **Verificación.** Se probaron consultas reales y la lectura de RSS en Node.js 8.16.2. Pasaron las siete pruebas de `node --test emulator/split/drivehub.test.js`. Se empaquetaron las fuentes, se enlazó el OAP con un donante simulado y se construyó el artefacto de la herramienta. La inspección de manifiestos confirmó el mismo identificador y UUID de la instalación anterior.
- **Pendiente.** Comprobar descarga y actualización desde la MGU con `mgu-uplink`, además del ciclo de instalación en iDrive 8.

## 0.1.x · Pruebas de composición

- **0.1.0.** CarLauncher y una radio de prueba separada compartían pantalla mediante dos superficies. El simulador confirmó el reparto de entrada. El usuario confirmó que el panel virtual abría en su coche. La integración posterior sustituyó ese diseño para las tarjetas nuevas.
- **0.1.1.** Se publicó un experimento optativo para colocar Android Auto a la izquierda. El simulador permitió probar el cambio de geometría y su restauración. En la MGU queda por identificar la superficie y verificar el toque. [Detalles de la prueba](README.md#experimento-con-android-auto-a-la-izquierda)
