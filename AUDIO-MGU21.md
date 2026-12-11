# Coordinación de audio de BMWLauncher

Radio IP, TDT en directo, voz del asistente y avisos de radar comparten una salida multimedia. El motor decide las prioridades y un auxiliar mezcla PCM estéreo de 48 kHz en bloques de 20 ms. Los decodificadores y el asistente envían PCM por un socket Unix privado del servicio. El auxiliar posee la salida ALSA y el foco temporal de medios. Los canales de llamada, navegación y alertas originales pertenecen a iDrive.

La salida mezclada gana por defecto un 30 % de amplitud, unos 2,3 dB en niveles normales. La zona alta se comprime para conservar margen PCM. Se mantiene la proporción entre las fuentes durante la atenuación; el volumen de la locución nativa depende del ajuste propio de iDrive.

## Prioridades

| Situación | Radio y TDT | Voz del asistente | Radar |
| --- | --- | --- | --- |
| Llamada entrante, activa, en espera o superposición del teléfono | Silencio. Descarta el PCM pendiente y libera la salida | Cancela el turno de voz y cierra el micrófono | Espera mientras el radar siga vigente |
| Locución de navegación detectada | 25 % de amplitud, unos −12 dB | Cede el micrófono. La respuesta escrita sigue disponible | Espera al cierre de la ruta de locución |
| Conversación del asistente activa | Silencio hasta cerrar la sesión | Escucha también durante la respuesta. Cierra la sesión tras diez segundos de silencio en escucha | Espera mientras el radar siga vigente |
| Aviso de radar en su ventana | 25 % de amplitud durante el aviso | Tiene prioridad si empieza un turno | Se mezcla en la misma salida con margen para evitar saturación |
| Fin de una interrupción | Recuperación progresiva del nivel con los datos actuales | Disponible para el siguiente turno | Un aviso diferido caduca tras 12 s o al perder relevancia |

Al seleccionar la tarjeta de TDT, el mezclador admite su audio y descarta las muestras de radio que siguen llegando del decodificador saliente. Al salir de la tarjeta se aplica el mismo criterio a la TDT, incluso si la radio todavía está cargando. El cambio conserva el foco del dispositivo y permite terminar un aviso que ya se está reproduciendo.

La TV conserva el vídeo mientras el mezclador descarta su PCM durante el silencio. Radio conserva el directo durante silencios con la capa visible. Si la llamada o iDrive retiran la capa central, el ciclo de visibilidad de cada tarjeta libera decodificadores y suscripciones. Al perder la confirmación de la capa se silencia el mezclador, se cierra el micrófono y se cancela la prueba nativa de TDT. Tras recuperarla, los medios pueden volver a sonar y el micrófono requiere otra pulsación. El diagnóstico TDT «Prueba BMW · 30 s» conserva su salida nativa exclusiva y se cierra ante una llamada, una locución observada o el asistente. Al salir de la prueba, la exclusividad termina cuando el OAP acredita la retirada de su conexión. Si el enlace se pierde o no confirma la retirada, una lectura posterior que acredite que la ruta `OAPGenericMedia` está ausente permite reanudar la salida. El asistente espera esa confirmación antes de usar el micrófono o cursar una petición escrita.

## Señales y transporte

- `ConnectivityAggregator.aggregatedCallState` (45131 v1, instancia 1) aporta el estado agregado del teléfono. La superposición de llamada ya identificada por el motor sirve como señal adicional. Tras confirmar una llamada, el motor mantiene el silencio de las fuentes y el micrófono cerrado durante un fallo de lectura o una desconexión del OAP. Restablece el audio cuando BMW confirma que la llamada ha terminado. Si un ciclo de lectura supera los tres segundos, se cierra el proxy y se reintenta dos segundos después del cierre. Se mantiene un ciclo de lectura pendiente por proxy y se descartan sus mensajes al retirarlo.
- `CommandControl.getListMainSources` permite resolver los IDs de las fuentes de locución. El observador admite `SpeechNavigationTTSSource`, `Navigation`, `ITS_Navi_General`, `ITS_Navi_Prioritized` y `CarplayNavigation`. Se cotejaron con el catálogo SOME/IP de 036.010.004 y la configuración SmartX disponible de esa unidad. `listOfMainConnections` y `getListMainConnections` aportan la apertura y el cierre de las rutas. La asociación con el comienzo y fin audible requiere prueba en el i4. Si se pierde una lectura mientras una ruta de voz está activa, el motor conserva la atenuación y mantiene cerrado el micrófono hasta que se confirme el cierre. BMW y Android Auto confirman el cierre de sus rutas de voz por separado. Cuando hay guiado y la señal de voz falta o ha caducado, el radar conserva el aviso visual y espera una ventana confirmada.
- La misma lectura distingue `AndroidAutoGuidance` y `AndroidAutoVoice` de `AndroidAutoMedia`. Durante la proyección, el radar puede sonar si la voz está confirmada como inactiva. Si está activa o su estado se desconoce, el aviso sigue visible y espera mientras el radar sea relevante. El audio proyectado sigue por la salida original de iDrive.
- El OAP solo comunica estados agregados por su canal existente. Las confirmaciones de inactividad de voz caducan al perder el socket o al dejar de llegar informes. El motor puede reducir la ganancia de su PCM y liberar su foco. La regulación del volumen de iDrive sigue en el vehículo.
- Cada productor dispone de una cola acotada. Los medios descartan las muestras antiguas durante retomas o silencio. El reloj de TDT usa los informes del auxiliar ALSA cuando las muestras reproducidas se pueden asociar a su salida, y conserva su reloj de presentación en los intervalos sin informe válido. Al interrumpir una respuesta de OpenAI, el asistente trunca su historial en el último avance confirmado por ALSA. El cálculo resta las muestras que siguen en el búfer del dispositivo. El reconocimiento de la conexión del socket acredita recepción en el mezclador. Los informes ALSA describen la entrega y el avance del dispositivo.
- Si iDrive retira el foco de forma recuperable o falla la entrega PCM, Radio y TDT conservan sus decodificadores. El mezclador retira la salida y reintenta hasta tres veces con pausas crecientes, descartando el PCM recibido durante la espera. La adquisición comprueba que la fuente esté libre. Un error de formato o una ausencia de ALSA se comunica directamente. Al agotarse los intentos, se comunica la interrupción. Los avisos y la voz del asistente que quedaron interrumpidos se descartan.
- Si termina el proceso mezclador, el servicio retira su socket y puede arrancar hasta tres sustitutos. Cada uno comienza en silencio y recibe la política vigente antes de reproducir. Radio y TDT vuelven a conectar el transporte sin repetir muestras viejas. Las respuestas de voz y los avisos conservan su propio control de cancelación.
- El servicio mantiene un solo envío de política en curso hacia el mezclador. Si llega una interrupción mientras está ocupado, conserva la restricción junto al último estado. El mezclador aplica primero el corte o la atenuación, descarta los avisos y respuestas afectados y después aplica el estado vigente.
- Al empezar una locución con audio en curso o al cancelar un aviso o una respuesta ya enviada al dispositivo, se vacía también el búfer PCM del auxiliar ALSA. El mezclador espera su cierre y conserva la concesión de medios para reanudar con las prioridades vigentes. Antes de que exista una salida activa, se espera al final de la locución para pedir foco.
- Al recibir una llamada, una locución u otra señal con prioridad sobre el radar, el motor corta el gong en curso en el propio cambio de política. El aviso conserva su plazo si el radar sigue delante. El detector cuenta el gong cuando termina de vaciarse en el mezclador. Si la salida falla, puede intentarlo una vez más mientras el radar sigue delante. El registro del servicio distingue un aviso sin salida de un fallo de foco o ALSA y limita esos mensajes. El registro de entrega describe el recorrido PCM.

## Comprobar y revertir

Instala la app BMWLauncher y su Motor de la misma revisión para disponer de la confirmación de retirada de la prueba nativa.

```powershell
node --test --test-concurrency=1 emulator/split/audio-orchestration.test.js emulator/split/road-alerts.test.js emulator/split/assistant.test.js emulator/split/radio.test.js emulator/split/tdtworld.test.js emulator/split/aa-oap-visibility.test.js
```

| Situación | Verificación local | Comprobación pendiente en el i4 |
| --- | --- | --- |
| Llamada con Radio o TDT en directo | El estado de llamada cierra el micrófono y corta la entrega PCM. El mezclador que se reinicia durante la llamada mantiene el silencio. | Confirmar que se aplica también con la pantalla del teléfono cerrada y que los medios recuperan su volumen al colgar. |
| Instrucción BMW o Android Auto | La salida ALSA de prueba recibe la TDT al 25 % de amplitud con locución simulada. La política distingue la voz de Android Auto de su música. | Comprobar que la atenuación empieza y termina con la voz audible y que la TDT conserva la sincronía al recuperar el nivel. |
| Radar durante una instrucción | Un tramo sintético confirma el aviso visual, retiene el WAV y lo entrega a ALSA cuando acaba la locución y el radar sigue delante. El aviso caduca al pasar el radar antes de que termine la instrucción. | Confirmar que el gong llega a los altavoces por SmartX y queda separado de la locución. |
| Asistente con Radio o TDT | Se comprueba el silencio de los medios, la captura mientras responde, la interrupción de voz y el cierre por diez segundos de silencio con WebSockets y micrófono simulados. | Validar la entrada PCM configurada, el eco del habitáculo y el corte audible al empezar a hablar. |
| Recuperación y pérdida de capa | Las pruebas cierran la salida ALSA y el proceso mezclador, verifican la vuelta con PCM nuevo y confirman que el renderer cancela la captura al perder la capa. | Comprobar que el audio retorna con su nivel y fuente correctos y que el micrófono espera otra pulsación. |

Para revertir, reinstala BMWLauncher y su Motor gráfico de la versión anterior como pareja.

En la revisión `5a2e31e` pasaron las 20 pruebas del modo PCM de GitHub Actions «Build TDT runtime». Este modo verifica el socket Unix, el mezclador, el auxiliar empaquetado y la escritura de muestras en ALSA con un dispositivo de prueba. [Ejecución de Linux](https://github.com/javimagro/carlauncher/actions/runs/48817668169)

El ensayo del radar reproduce el WAV empaquetado tras un rechazo simulado del foco y verifica el aplazamiento desde la señal de voz hasta la salida ALSA. El observador recibe conexiones BMW y Android Auto simuladas y el detector usa un tramo y un radar sintéticos.
