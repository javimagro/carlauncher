# Auditoría integral de BMWLauncher para MGU21 · diciembre de 2026

**Versión 0.2.64 para BMW i4 con iDrive 8.** El lote corrige la captura del mando sin permiso efectivo, la retención de memoria entre sesiones, el bloqueo por operaciones opcionales de navegación y el trabajo que seguía ejecutándose con una tarjeta oculta. Incluye tres indicadores de posición compartidos, avisos de radar adaptativos y búsqueda de cargadores por las interfaces originales de BMW.

## Referencia y alcance

| Referencia | Revisión y uso |
| --- | --- |
| Auditoría anterior | `96d2422`, versión 0.2.11 de noviembre. Hasta la referencia inicial de diciembre cambiaron 324 archivos en 261 commits. |
| Última distribución anterior | `v0.2.63`, `80524874c10b1d0058a4a88a3f0c9857c136e9ce`. Incluía la franja inferior de climatización y la conservación del último fotograma. |
| Referencia medida antes de integrar | `baa5011605f597e30f71f4a81d671c4328e4edd4`, main remoto, 643 pruebas aprobadas. Se usó un checkout independiente en el mismo PC. |
| Integración previa a las correcciones | `a68b2b4881b6fe30bc04440026330a10089029e0`. La PR 85 añadió radar, detalle POI y caché de dibujo. La revisión posterior reprodujo fallos en el rearme y el cierre de esa ficha. |
| Código ensayado de 0.2.64 | `8d7da2ca6cec185021b831a10afcb015c44e6164`. El commit de integración de la distribución se identifica por la etiqueta y por el comentario Git del ZIP. [PR 86](https://github.com/javimagro/carlauncher/pull/86) · [Distribución](https://github.com/javimagro/carlauncher/releases/tag/v0.2.64) |

Se revisaron el árbol integrado, los manifiestos, los worktrees y las PR abiertas. La PR 83 seguía en borrador en `61eb5a9`. Su sonda del sensor 23 requería una respuesta física del receptor. Los trabajos de TDT sobre MSDK/NV12 y vídeo ya estaban en la historia de main. Las referencias Android y DriveHub se consultaron en lectura.

Se contrastaron la arquitectura, el estado y la bitácora con las dos auditorías anteriores, las especificaciones internas de navegación, HUD, entrada, radio, telemetría, asistente, TDT y ensayos de mapa. El banco usó Windows 11 x64, Node 24.12.0 para pruebas y Node 8.16.2 para el runtime instalado. La verificación de la edición no incluyó conexión ni instalación en la MGU.

## Inventario y valoración

Las notas expresan la confianza en el comportamiento dentro del alcance comprobado. Un punto pendiente de verificación física conserva su límite aun cuando pase la batería local. **Estático** corresponde a código, contratos, licencias o metadatos. **Automático** corresponde a pruebas repetibles. **Emulador** designa sesiones con interfaces simuladas y el código de producción. **Visual** identifica imágenes renderizadas e inspeccionadas. Los antecedentes del vehículo están fechados en la documentación de cada subsistema.

| Área e inventario | Antes → después | Evidencia y límite |
| --- | --- | --- |
| OAP/RHMI, servicio, sockets, ciclo de vida | 7 → 8,5 | Estático y automático. Cierre acotado de consultas, espera de preferencias y cachés. Los comandos de iDrive conservan su propietario. |
| Arranque, CPU y memoria | 6 → 8 | Medición Windows. Cinco cierres con imagen solicitada liberan 39.523.225 bytes antes retenidos. Faltan CPU, GPU y RSS de la MGU durante un trayecto. |
| Mapa, cámara y vehículo | 6,5 → 8 | Emulador y visual con NDS reales. Menor trabajo de proyección y tres indicadores. Se siguen utilizando dos clases de línea y tres de terreno. |
| Cockpit | 7 → 8 | Visual y emulador. Posición, temperatura exterior, batería HV, precipitación, potencia y consumo dentro de la composición. La superposición física con testigos requiere el cuadro. |
| Navegación, recarga y HUD | 6,5 → 8 | Catálogo y emulador. Búsqueda, ficha, favoritos, recientes, cálculo, inicio/cancelación explícitos, guiado y estimaciones BMW. La respuesta por región y el contenido emitido a cada pantalla siguen pendientes en el i4. |
| Radares y avisos | 3 → 8 | Catálogo empaquetado, dos WAV, GPS/rumbo/ruta, presentación en BMW y AA. Pruebas de aproximación, ambigüedad y repetición. La audibilidad requiere el vehículo. |
| Android Auto | 7 → 8 | Vídeo del receptor original, formato, toque, listas, mando, reconexión y espera diferenciada. Visual en 520/572. La posición de la barra depende también del teléfono. |
| Control físico y convivencia | 6 → 8 | Regresiones de captura sin foco, casita y cobertura. Franja de climatización y retorno simulados. Exclusividad real de Hmi8 y prioridad de cámaras pendientes. |
| Telemetría, trayecto y energía | 7 → 8 | Catálogo, unidades, caducidad y rechazo de muestras futuras. Señales físicas y tasas efectivas dependen de la unidad. |
| DriveHub, tiempo, noticias, datos y configuración | 6 → 8 | Carga por visibilidad, estado anterior identificado y preferencias persistentes. Se verificaron GPS perdido, disco corrupto, caída de red y respuesta tardía. |
| Radio FM/DAB | 7 → 7,5 | Catálogo y emulador. Fuente nativa, favoritos, filtros, lista, imágenes y foco al salir de TDT. Recepción RF y escucha pendientes. |
| TDT y multimedia | 6,5 → 8 | HLS/DASH en PC, PCM continuo en receptor local y proyección AA activa durante la apertura de catálogo. A/V físico, SmartX y aceleración dependen del hardware. |
| Asistente | 7 → 7,5 | Proveedores simulados, cancelación, foco y permisos, conversación, emisoras y canales. Micrófono y altavoces físicos pendientes. |
| Empaquetado, compatibilidad y reversión | 7 → 8,5 | Catálogo oficial, SHA de archivos, nueve ELF y carga de los 149 módulos bajo Node 8. La instalación y reversión reales requieren autorización. |

## Arquitectura y hallazgos

El OAP conserva RHMI, eventos FrontCCU y los proxies BMW. Los sockets locales enlazan el OAP con `service.js`. La sesión DriveHub coordina el estado de interacción, las vistas, el cockpit y los propietarios de recursos. JavaScript genera comandos de dibujo y el compositor nativo ejecuta la composición. El vídeo pasa por auxiliares y anillos de memoria compartida. Las fotografías se procesan fuera del bucle de entrada. La prueba `apps/javi_panel_radio` pertenece a la 0.1.x y sigue apuntando a su antiguo motor `radio.js`. El catálogo actual publica la radio FM/DAB integrada en BMWLauncher.

| Prioridad | Causa comprobada | Cambio y comprobación |
| --- | --- | --- |
| Importante | El OAP notificaba un giro con capa sin confirmar y la sesión cambiaba de tarjeta. Una pulsación iniciada antes de perder la captura también podía seleccionar una opción al recuperarla. | La entrada exige contexto vigente, toque visible y permiso escrito con éxito dentro de los 700 ms. Las muestras pasivas sincronizan la rueda en los tres consumidores. Casita retira el permiso inmediatamente y suspende las renovaciones durante el retorno. Probados cobertura, fallo al salir y reconexión del OAP. |
| Importante | Un proveedor opcional de detalle POI podía dejar bloqueado el arranque o cierre de navegación. Un cambio de audio de guiado avanzaba el contador de órdenes y la salida perdía la propiedad de la ficha. | Plazos de 3 s para operaciones de detalle, vigencia de la ficha de 60 s y liberación ligada a la selección y al proxy original. Crear, suscribir, desregistrar y recibir tarde cuentan con regresiones que comprueban también la continuidad del guiado. |
| Importante | El registro de imágenes conservaba el búfer completo del atlas tras cerrar la sesión. El arranque leía y descomprimía el arte en el hilo de interacción. | Liberación explícita. Lectura e inflado asíncronos al pedir el primer icono, con límites, validación del índice y cancelación. Un cuadro aparcado difiere la actualización de la banda meteorológica. |
| Importante | El pronóstico y los titulares procedentes de un JSON dañado podían llegar a un consumidor que esperaba arrays. Entrar en TDT podía bloquear la interfaz durante la lectura de disco. | Caché de DriveHub acotada a 256 KiB y catálogo TDT a 4 MiB, leídos asíncronamente. Validación de forma y vigencia antes de interpretar, publicar o iniciar un fallback. Escrituras de la caché DriveHub agrupadas y sustitución mediante renombrado. |
| Importante | Se descargaban hasta tres fuentes RSS fuera de Noticias y se procesaban respuestas después de ocultar. TDT podía aceptar un catálogo al perder su último consumidor. | Cancelación de petición, proceso o redirección, según el transporte. La espera activa del asistente conserva el catálogo que necesita. El cierre y el cambio de país invalidan las respuestas y los recursos obsoletos. |
| Moderada | Se proyectaban hasta 40.000 vértices de una respuesta anterior a la ventana actual. El rumbo podía heredarse tras un largo intervalo sin GPS. | Descarte antes de leer las coordenadas, conservación de padres útiles y renovación de ventana. El rumbo se reinicia tras más de 12 s y las muestras desordenadas se descartan. |
| Moderada | El mismo radar quedaba silenciado para una aproximación nueva. Las marcas de tiempo futuras podían validar posición, velocidad o SOC. | Rearme tras 15 s desde la última detección del mismo aviso. Las pérdidas breves mantienen la protección frente al gong duplicado. Se rechazan las muestras futuras y los valores de potencia no finitos. |
| Moderada | El pronóstico anterior y la provincia de una frontera municipal podían aparecer como ubicación actual. | El título identifica «Anterior» o «Prov. de». Se reclasifican nombres antiguos mediante IGN conservando la previsión válida. Se mantiene la cadencia de un minuto, refresco a diez minutos y desplazamiento de un kilómetro. |
| Moderada | Cambiar el indicador y cerrar durante la lectura inicial de preferencias podía perder la selección. | Guardado serializado, cierre idempotente y prueba con fallo de escritura. |
| Menor | La previa de Tiempo fijaba la altura en 520 y usaba una posición de desplazamiento distinta de la real. Dos hashes históricos de `nds-read` habían quedado desactualizados. | Previa a la altura y al desplazamiento de producción. Procedencia del lector contrastada con el ELF y el fuente. |

## Mapa local, posición y cockpit

La aplicación abre el producto NDS activo, localiza las regiones en el índice y usa el lector del motor en un auxiliar. El lector admite niveles 9, 11, 13 y 15, con 72 teselas por lectura, 8 MiB de salida y un límite de 112 entradas o 95.000 vértices en la caché de fuente. La selección de ventana, las teselas padre, el recorte y la caché de comandos evitan rehacer la vista entera al desplazarse. La perspectiva del panel central utiliza proyección, contornos y atenuación al horizonte. La banda muerta de velocidad sigue en 3 km/h y la transición de zoom dura 450 ms. Se conserva el encuadre manual y se ensayan parada, túnel simulado, cruce y recuperación de posición.

Dos regiones locales y una posición virtual sobre la misma vía permitieron comparar cuatro imágenes iniciales y doce finales, en cockpit y central, de día y de noche. En cuatro respuestas se contaron 24.532 polilíneas y 1.694 mallas, con repeticiones. La vista elegida utilizó geometría del padre de nivel 11. El lector identifica líneas `road` y `linked` y mallas de tierra, urbano y agua. La prueba confirma costa y superficies donde aparecen las mallas correspondientes. El vínculo topológico por sí solo no acredita una autovía, una calle o un límite de velocidad. Nombres de vía y población, clases funcionales adicionales, edificios y POI de dibujo quedan pendientes de un lector validado. El panel indica indisponibilidad si falta cartografía utilizable. Las dos bases y las imágenes derivadas permanecen en el banco privado. [Ensayos del proveedor original](MAPA-ENSAYO-LOCAL.md)

La **flecha 3D** queda como opción inicial por su punta inequívoca, su silueta sobre cruces y su continuidad con la preferencia anterior. El **i4 en perspectiva** añade flancos, cubierta y luces para distinguir la orientación. El **coche cenital** ofrece un contorno de alto contraste en calles estrechas. Las tres opciones utilizan la misma posición y están en **Ajustes → Navegación → Vehículo en el mapa**. Se reutiliza una capa por estilo y tema en el rumbo habitual. Al explorar el mapa se respeta el ángulo de la cámara. El coste del mapa central estable bajó de 119.760 a 118.948 bytes de comandos, con las tres propuestas. [Comparativa de los indicadores renderizados](evidencias/auditoria-2026-12/marcadores-dia-noche.png)

El widget de 2240 × 896 reserva a BMWLauncher una composición de 1320 × 672 desde (400,143). Las ocho composiciones completas sobre fondo neutro se comprobaron por píxeles. El cockpit conserva el centrado HV de 41 px, la fuente condensada, el solape de 26 px con el tiempo y las bandas de actualización parcial. A falta de posición se distingue el pronóstico anterior. La verificación local cubre el widget aparcado, el retorno y el cuadro activo con central oculta. La oclusión y el contraste junto a velocidad, ADAS, testigos y HUD originales requieren el cuadro físico.

## Navegación, cargadores y alerta de radar

La ruta, el cálculo, las alternativas cuando BMW las ofrece, los recientes y las maniobras se resuelven mediante el OAP y los servicios originales. Se conserva el contenedor de destino. Buscar, seleccionar, calcular e iniciar guiado son acciones distintas. Cerrar el panel retira sus observadores opcionales y respeta una ruta original activa. El cargador se busca por la categoría anunciada por `POICategoryTree`. `POISearch` y `getPOIDetail` resuelven la posición y los atributos. La ficha abierta recibe cambios de `poiDetailUpdated` y muestra hasta doce atributos que BMW marque para visualización, con sus unidades y opciones. ETA, paradas y estado de energía dependen de `Routing`, `Routing2` y `Guidance`. Un valor sin fuente o caducado aparece como desconocido. [Navegación y servicios](NAVEGACION-MGU21.md) · [Paneles de navegación, HUD y asistente](evidencias/auditoria-2026-12/navegacion.jpg)

**El radar se pinta en el panel izquierdo del mapa.** `drivehub-view.js` dibuja la navegación y superpone el cartel en la posición resuelta por `road-alert-view.js`. En BMW se prueban los huecos de los bordes reales de maniobra, búsqueda, botones y panel. Se utiliza un formato compacto cuando hace falta. Un modal o la falta de espacio impiden el solapamiento. En AA se aprovecha un margen existente o se reserva una franja dentro del panel. La imagen y la transformación táctil cambian juntas al quedar menos área libre. La procedencia del catálogo acompaña al archivo distribuido. El mapa BMW sigue utilizando únicamente NDS local. [Seis casos de colocación del radar](evidencias/auditoria-2026-12/radar.jpg)

El catálogo de CarLauncher v4 cubre España y Canarias con 2.721 registros y 152.970 tramos. Se distingue cámara fija, semáforo y tramo, y se comprueba el sentido y el ramal cuando se dispone de ruta BMW. En AA se usa el tramo por el que se circula. Un límite sin confirmar deja desactivado el aviso de exceso. Se incluyen el gong y el sonido de exceso con foco multimedia ordinario. El banco ha verificado generación y recepción de PCM. La cobertura real y la audición en marcha quedan pendientes. [Datos y procedencia](RADARES-SERVICIOS-BMW.md)

## AA, vehículo y multimedia

- **Android Auto.** Se mantiene el receptor BMW, el perfil 1.0.7 y los recortes negociados para panel de 520/572. El toque se refiere al contenido real. La espera inicial presenta el emblema y «Esperando conexión con el teléfono». Con un fotograma válido se conserva la imagen y se presenta un indicador de recuperación. Aparcar la capa detiene el reloj de la animación. En el fotograma de 1050 ms se pasa de 621 a 417 palabras del Recorder. La geometría de la barra y las listas de Maps en distintas versiones de teléfono necesitan confirmación. [Antes y después en los dos perfiles](evidencias/auditoria-2026-12/espera-aa.jpg)
- **Energía y HUD.** El sensor 6 transmite SOC y autonomía vigentes al receptor. Sigue pendiente que el teléfono use esa información para planificar paradas. La sonda del sensor 23 continúa en borrador. Una parada puede formar parte del plan energético de BMW. La relación causal con el preacondicionamiento automático requiere observación del vehículo. El ensayo usa confirmaciones sintéticas y conserva la acción explícita del usuario.
- **Telemetría.** SOC mostrado en pasos de 0,5 %, velocidad en pasos de 1/64 km/h, exterior en pasos de 0,5 °C con desplazamiento de −40 y temperatura HV con desplazamiento de −50. El DID E5C7 entrega energía disponible y capacidad útil mediante dos enteros big-endian con conversión ×10 − 50.000 Wh. E54D y E561 se correlacionan en el mismo ciclo para obtener V × A / 1000 en kW. El trayecto respeta unidades originales y conserva la última lectura identificada. Se mantienen la cadencia y los límites del sondeo. Queda contrastar valores y signo en tracción y regeneración en el i4. [Señales y límites](TELEMETRIA-MGU21.md)
- **TDT.** HTTP/HLS/DASH se probaron en PC con servidor y medios locales, pérdida de segmento y receptor de audio controlado. El ensayo HLS observó 250 avances de anillo, primer cuadro a 969 ms, 2.342.988 bytes de PCM y continuidad tras la apertura. Hubo pérdida inicial de 71.164 bytes. Otra ejecución DASH mostró 130 cuadros y primer cuadro a 903 ms. Con PCM lento, 520 avances y 4.935.312 bytes continuos. La escritura MGVF mantiene el orden píxeles, ranura, secuencia. Decodificación FFmpeg, entrega a PCM, apertura de ALSA y audición física son etapas diferenciadas. La sincronía final y el backend VA-API/Media SDK en esta unidad siguen abiertos. [Prueba Linux del auxiliar PCM empaquetado](https://github.com/javimagro/carlauncher/actions/runs/47581914149)
- **Radio y asistente.** FM/DAB usan los IDs y los servicios del sintonizador. El cambio de tarjeta libera trabajo gráfico y conserva la fuente original. El asistente prueba conversación, petición lenta, cancelación, salida de audio, emisoras, canales y comandos permitidos con proveedores simulados. Las claves locales se guardan con AES-256-GCM y ficheros 0600. Las pruebas automáticas usaron dobles y recursos locales. [Tarjetas y estados de recuperación](evidencias/auditoria-2026-12/drivehub.jpg)

## Rendimiento medido

Windows x64, Node 8.16.2 y el mismo guion para cada comparación. El tiempo de dibujo mide la preparación de órdenes. El tiempo de entrada termina en la entrega al Recorder. El compositor real, el barrido del display, GPU y red del i4 quedan fuera del instrumento. La carga concurrente del PC y el planificador de Windows introducen variación, especialmente en máximos.

| Escenario | Antes | Después |
| --- | ---: | ---: |
| Ruta de 12.000 puntos, p50 / p95 / máximo (ms), 200 cuadros calientes | 10,738 / 33,898 / 63,835 | 0,473 / 1,788 / 26,578 |
| Respuesta obsoleta de 40.000 vértices, p50 / p95 (ms), 30 iteraciones | 9,32 / 18,46 | 0,016 / 0,027 |
| Fotograma de mapa real estable, p95 día / noche (ms), flecha | 0,428 / 0,257 | 0,262 / 0,171 |
| Primer cuadro de sesión vacía en frío (ms), atlas de central y cockpit | 215,45 | 137,01 |
| Primer cuadro en caliente, mediana de seis aperturas (ms) | 117,29 | 3,13 |
| Incremento mediano de RSS en caliente a 320 ms (MiB) | 9,67 | 2,70 |
| CPU por ciclo de apertura en vacío, mediana (ms) | 242 | 85,5 |
| Registro de atlas tras cinco cierres con recurso solicitado (bytes retenidos) | 39.523.225 | 0 |
| Estados de navegación, p50 / p95 / máximo (ms) | 0,020 / 0,039 / 0,413 | 0,007 / 0,025 / 0,099 |
| Favoritos FM/DAB ya calculados, p50 / p95 / máximo (ms) | 0,003 / 0,004 / 0,011 | 0,001 / 0,004 / 0,007 |
| Dibujo de Trayecto, p50 / p95 / máximo (ms) | 1,999 / 10,738 / 33,886 | 1,254 / 4,347 / 18,481 |

En el ensayo JPEG de 23.428 bytes, la terminación en hilo principal / auxiliar fue 733 / 1.887 ms en la referencia y 306 / 635 ms en la segunda ejecución. El intervalo máximo del temporizador fue 733 / 99 ms y 321 / 46 ms, respectivamente. La comparación entre modos muestra el coste de aislar la fotografía y el beneficio para la interacción. El decodificador JPEG es el mismo en estas revisiones.

**Sesión combinada con SOC, autonomía, movimiento, pérdidas de GPS, mando y cobertura.** Cuatro aperturas de 240 pasos en cada revisión. La referencia tardó 46,55 s y el candidato 46,07 s. Se entregaron 820 cuadros en ambos y cero mientras la pantalla estaba oculta. No hubo solicitudes de red. El p50 / p95 / máximo desde entrada hasta Recorder pasó de 47,09 / 49,69 / 76,69 a 46,68 / 50,55 / 58,33 ms. El retraso del temporizador de 10 ms fue 5,84 / 11,40 / 137,47 y 5,88 / 13,44 / 88,62 ms. El pico de RSS pasó de 79,28 a 65,08 MiB. La memoria externa tras cierres sucesivos pasó de 11,79 → 34,41 MiB a 11,85 → 11,98 MiB. El heap final fue 8,42 y 8,60 MiB. La CPU de proceso del escenario combinado subió de 3,25 a 3,70 s. Se registra el ligero empeoramiento del p95 y el coste de CPU además de la reducción de los máximos.

**Ensayo prolongado durante la auditoría.** Dos sesiones consecutivas de 4.200 pasos duraron 433,62 s en total. Se entregaron 7.142 cuadros, cero con el panel oculto y cero consultas de red. El p95 de las 2.380 interacciones fue 76,94 ms y el máximo 375,05 ms mientras el PC ejecutaba otras verificaciones. El proceso acumuló 13,75 s de CPU, con pico de RSS de 58,84 MiB. Tras cerrar y forzar GC, la memoria externa fue idéntica en los dos cierres (12.430.033 bytes) y el heap pasó de 9,02 a 9,50 MiB. Desde el segundo 30 los muestreos observaron cuatro handles activos. Windows observó hasta dos procesos hijo en las muestras periódicas; en el último muestreo el proceso principal acumulaba 6.569.228 bytes de lectura y 2.841 de escritura. Los contadores de Windows incluyen E/S de proceso y omiten las operaciones posteriores al último muestreo. Esta prueba de siete minutos se realizó con el candidato en desarrollo y GPS simulado; la comparación de cuatro aperturas se repitió con la lectura de SOC y el atlas a demanda. No se dispone de una medición directa de disco, memoria compartida o pérdidas de refresco del compositor de la MGU.

## Pruebas, distribución y reversión

- La suite completa pasó **683 de 683** en el commit de código. Se probaron perfiles normal y alto, arranque, pérdida de red y GPS, espera del teléfono, reconexión, datos corruptos, respuestas tardías, cambio rápido de foco y de país, cierre y colas de audio. Se mantuvo la prueba que bloquea deliberadamente JS para verificar que el permiso caduca. Una ejecución aislada bajo carga agotó la espera de restauración de caché TDT. Al repetir esa prueba sola, luego en serie con 60 de 60 y después en la suite completa, pasó. La causa de aquella intermitencia permanece abierta.
- Se generaron **162 capturas** de las vistas de producción en 12 series de ambos perfiles, además de las comparativas AA y NDS. El renderer de software del emulador aplica el recorte de la vista. Los ajustes se inspeccionaron por tamaño, alineación, legibilidad, estado vacío y convivencia en el panel. Se conservaron el centrado HV, los márgenes de la barra y la tipografía del cockpit.
- Los verificadores de navegación, telemetría, precalentamiento y radio se ejecutaron contra el catálogo local de MGU21. Se comprobaron diez interfaces de navegación y tres interfaces de radio, con permisos, estructuras y unidades. Los 18 JS OAP y 131 JS del motor se comprobaron sintácticamente y se cargaron **desde una copia construida por manifiesto** bajo Node 8.16.2. El SDK, HMI, renderer, temporizadores y sockets usaron dobles en las entradas con efectos secundarios.
- Se validaron JSON, XML, YAML, herramientas Python, JavaScript del PC y nueve scripts PowerShell. Los tres workflows mantienen sus ámbitos y permisos. El kit oficial de Store en `54c656a79f08db3385393417a93b5608778fa571` leyó el repositorio, construyó los cinco componentes y enlazó el OAP con 22 módulos mediante donante sintético. [Protocolo del renderer](https://github.com/robertnisipeanu/mgu-store/blob/54c656a79f08db3385393417a93b5608778fa571/native/mgu-render/PROTOCOL.md) · [Formato de publicación](https://github.com/robertnisipeanu/mgu-store/blob/54c656a79f08db3385393417a93b5608778fa571/docs/PUBLISHING.md)
- La app y el motor son 0.2.64, la captura del mando 1.1.0, el formato AA 1.0.7 y el complemento climático 1.0.1. El grafo incluye Renderer 0.6.32 por el complemento, Overlays 0.4.0 y Deploy 0.7.0. El selector del complemento comprueba el hash del renderer oficial; otra revisión sigue la ruta original. Los UUID y los identificadores se conservaron. Las protecciones de arranque de los preloads siguen en el kit oficial.
- Los nueve ELF son x86-64. FFmpeg y `tdt-demux` son estáticos. `nds-read` requiere hasta GLIBC 2.14. `aa-capture`, `tdt-pcm`, el renderer y los dos preloads requieren hasta 2.17. `tdt-vaapi` requiere 2.27, `libva.so.1` y `libva-drm.so.1`. Cinco ejecutables dinámicos usan `/lib/ld-linux-x86-64.so.2`. Las dos bibliotecas compartidas carecen de intérprete y ninguno de los nueve ELF declara GLIBCXX. Los binarios son los distribuidos antes de esta revisión. Se verificaron hashes, permisos del payload y licencias. El ensayo Linux ejecutó el PCM en un receptor de prueba.

### Reproducir en el banco

Desde el checkout de la etiqueta, en PowerShell, con Node moderno por defecto y una copia local de Node 8.16.2:

```powershell
node --test emulator/split/*.test.js
$node8 = "$env:TEMP/bmwlauncher-node-v8.16.2/node.exe"
& $node8 tools/Medir-DibujoNavegacion.js .
& $node8 tools/Medir-Interaccion.js
& $node8 --expose-gc tools/Medir-Sesion.js . 4 240
foreach ($perfil in '0','1') {
    $env:JAVI_DRIVEHUB_TALL = $perfil
    foreach ($vista in 'DriveHub','Navegacion','Radio','Tiempo','Asistente','Preacondicionamiento') {
        node "tools/Previsualizar-$vista.js"
    }
}
```

Para las comparativas NDS, `node tools/map-runtime/Comparar-Marcadores.js BASE_NDS LECTOR POSICION_JSON SALIDA` usa la base privada y el ejecutable de ensayo del PC. `--lamina SALIDA.png` genera la lámina distribuible usando únicamente las primitivas propias. Los resultados numéricos del banco se conservan junto al informe. [Mediciones en Windows](evidencias/auditoria-2026-12/mediciones-windows.json)

### Validación física y vuelta atrás

Durante una sesión autorizada en el i4, comprobar primero que cámara, avisos, bordes de climatización, casita y mando recuperan inmediatamente el control. Después contrastar una búsqueda y una ficha de cargador, conservación de guiado al ocultar, rumbo y parada en ciudad, túnel, enlace y autovía, cuatro esquinas táctiles de AA, pérdida y retorno del teléfono, sensor 6, HUD y coexistencia visual con el cuadro. La radio, TDT y asistente requieren observación del foco, escucha y micrófono físicos. Una sesión prolongada de MGU debe registrar CPU, RSS, EGL/GPU, anillos compartidos, pérdidas de cuadros, E/S y latencia de interacción bajo carga real.

Para volver a la distribución anterior, seleccionar en Store la app y el motor 0.2.63 junto con sus dependencias o usar su ZIP USB verificado. Los archivos de preferencias y favoritos permanecen en el directorio de datos, fuera del árbol versionado. El indicador es una preferencia adicional. La reversión y la desinstalación con el gestor se comprobaron por estructura y scripts. La ejecución en hardware quedó pendiente. [Versión anterior y suma](https://github.com/javimagro/carlauncher/releases/tag/v0.2.63)
