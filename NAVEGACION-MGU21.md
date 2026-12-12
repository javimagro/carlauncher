# Navegación de BMWLauncher · MGU21

## Capas locales del mapa principal · 0.2.82

El lector de teselas mantiene separadas la geometría, los nombres y los puntos de interés. La lectura de nombres y fichas usa la misma revisión de cartografía que el dibujo y se descarta al cambiar de ventana. Cuando Routing2 entrega tráfico para el tramo activo, se muestra en la tarjeta de llegada. Las pruebas, el formato y los límites están en el [seguimiento del mapa](MAP_RENDERING_QUALITY_TRACKER.md).

El observador del mapa central escucha `Guidance.activeRouteChanged`
para renovar el trazado aunque siga vigente el mismo identificador
de ruta. El observador retira el trazado y la incidencia anterior,
conserva los datos de llegada y usa `exportActiveRoute` para obtener
la geometría nueva. Si una exportación anterior sigue en curso,
espera su resultado o su vencimiento antes de pedir otra para esa
misma ruta. [Contrato y reproducción](MAP_RENDERING_QUALITY_TRACKER.md#recálculo-con-el-mismo-identificador-de-ruta).

El resumen `TRAFFIC_STATUS` admite los cinco grados detallados del tramo
activado, y la tarjeta muestra «Tráfico fluido» si BMW lo comunica de
forma explícita. Al recalcular con el mismo identificador se espera un
aviso posterior a la nueva exportación. Para dibujar los extremos de una
incidencia queda por cotejar el trazado con un intervalo real de BMW.
[Contratos y comprobaciones pendientes](MAP_RENDERING_QUALITY_TRACKER.md#estado-del-tramo-activo-y-candidatos-para-anclar-el-tráfico).

La geometría próxima del navegador principal incluye huellas de edificios de la clase 0x01 de BMD nivel 15. Se conservan las mallas con altura cuando las entrega BMW. El lector reserva primero el espacio de transferencia para el resto del terreno. [Cotejo en València](MAP_RENDERING_QUALITY_TRACKER.md#huellas-de-edificios-bmd-en-el-centro-de-valència).

## 0.2.77 · Contratos y cámara

La revisión contrasta directamente el consumidor de `map-speed-autozoom-mode` en el ELF de NavigationBasic y la firma de `getWgsPositionsOnRoute` en GeniviAdapter. El catálogo del SDK no expone RoutingExt y la correspondencia OAP/handle interno sigue sin acreditar. La app muestra cuándo BMW no ha proporcionado el trazado; los marcadores se mantienen con sus datos auténticos. Los ajustes del mapa central conservan la paleta. En el cuadro los objetivos de velocidad son los de Carlinkit, documentados [junto a la evidencia de firmware y medición local](ESTABILIDAD-MGU21.md).

## Trazado antes de iniciar el guiado · 0.2.73

- En la revisión local de NavController y GeniviAdapter, el exportador OAP `exportActiveRoute` sigue exigiendo guiado. El método interno `getWgsPositionsOnRoute` de `org.genivi.navigation.routingext.RoutingExt:v12_2` (servicio `0xfa8b`, instancia `1`, método `0x0013` en el proxy local) recibe un identificador de ruta interno y distancias hasta el destino. `GeniviAdapter::executeGetWgsPositionsOnRoute` comprueba que la ruta exista y esté calculada. La API nativa es candidata para obtener la geometría antes de iniciar el guiado.
- El catálogo OAP disponible no anuncia ese servicio. Queda por validar en el i4 el acceso del cliente con los permisos de fábrica y la correspondencia entre el identificador de la sesión OAP propia y el handle de RoutingExt. La versión instalada no hace esa consulta. En la MGU el itinerario sigue mostrando las paradas y el trazado llega al iniciar el guiado si lo entrega el exportador.
- Se ha probado en el simulador una entrada acotada de hasta 960 posiciones. Comprueba identidad, proximidad al origen y al destino, pasos por las paradas y cobertura. Una respuesta tardía de una sesión cerrada se descarta. El mapa encuadra el trazado completo antes de pulsar Iniciar y al seleccionar una parada amplía su posición y muestra su información. La captura usa coordenadas de prueba y no contiene cartografía.

## Jerarquía de vías BMD

El lector de `libnav_ndslib.so` en `0x24ff70` carga una tabla de palabras de 17 bits. Para las líneas de tipo 1, la rama de `0x24fd1c` y `0x241360` lee un índice de esa tabla o la palabra de 17 bits directamente. En la muestra completa `NHE19EI9` de Europe JOY 2026-4, el valor desplazado 13 bits distingue la red principal de las vías de detalle. En ventanas de Lorca y Cartagena, el valor 0 recorre los ejes de autopista, los valores 2 y 3 aparecen en la red principal, el 4 en colectoras y el 5 domina en el callejero de nivel 11. El 6 aparece en vías menores. El nivel 5 de la misma región conserva los valores 0, 2 y 3.

Ambas vistas usan esta jerarquía para elegir el grosor de trazo. La pantalla central modula cada ancho por la perspectiva; el cuadro mantiene una proyección plana. Los grosores son de estilo y no representan metros de calzada ni número de carriles. El auxiliar mantiene el mismo formato de mensajes y carga las mismas teselas. No se incluyen los datos originales de BMW en el paquete.

En el mapa principal la clase 7 se dibuja aparte, con menor grosor y
una aparición progresiva al acercar. El cotejo con las capas de caminos y
vías urbanas del BTN encontró caminos, tramos peatonales y accesos para
vehículos en esa clase. Es una distinción de jerarquía. El pavimento y
los carriles bici requieren atributos propios.
[Muestra y comparación](MAP_RENDERING_QUALITY_TRACKER.md#accesos-de-menor-jerarquía).

Los bits 7 y 8 del atributo de vía de BMD y Routing permiten identificar
el sentido único respecto al orden de sus vértices. El navegador principal
dibuja el sentido sobre la calle a escala próxima. El atributo del enlace
describe el producto cartográfico almacenado. [Cotejo y dibujo](MAP_RENDERING_QUALITY_TRACKER.md#sentidos-únicos).

## Ensayo local de mallas 3D

Las bases `LME19EI9`, `LME93EI9` y `MCE81EI9` de Europe JOY 2026-4 pasaron CRC del ZIP y `PRAGMA quick_check` tras recuperar las páginas ZV-zstd. Las tres contienen árboles espaciales y 24 registros de geometría en total, uno sin malla. La cartografía y los binarios originales se conservan fuera del repositorio.

El lector de `bodyGeometryBlobTable` de `libnav_ndslib.so` del i4 (`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`) se contrastó en Ghidra desde `0x260d50`. El flujo está empaquetado del bit más significativo al menos significativo. La cabecera indica dos anchos de 5 bits, dos bytes de modo, el origen XYZ con signo en campos de 32 bits y el número de grupos. En la variante de triángulos de tipo 1, se observaron vértices XYZ, atributos por vértice y grupos de índices. Cada cara usa tres índices cuyo ancho depende del número de vértices. Quedan variantes con atributos de textura explícitos sin decoder comprobado.

El cuerpo 4099 de `LME19EI9` llegó hasta los dos bits finales de relleno con 3.909 caras e índices dentro de rango. La vista de laboratorio aplica iluminación y sombra propias a uno de sus grupos. Algunos orígenes más desplazamientos XY apuntan a poblaciones coherentes al convertirlos a coordenadas NDS. La altura absoluta, la asociación de cada cuerpo con su posición y la cobertura de edificios urbanos requieren todavía contraste contra el árbol espacial y teselas de la misma zona. El mapa de la aplicación sigue cargando solo superficies y vías BMD. [Capas de visualización NDS](https://nds-association.org/nds-international-navigation-challenges-1/).

### Integración de los objetos en 0.2.68

Se siguió el lector del árbol espacial desde `0x261696`. Una hoja de detalle define un rectángulo orientado en torno a un centro, un intervalo de alturas y referencias a grupos dentro de cuerpos. Se compararon 183 grupos con el rectángulo horizontal de sus hojas en seis miembros completos y los 183 coinciden. El lector entiende los atributos observados 243, 248 y 249. Comprobó los índices de 121.764 caras en 34 cuerpos. El mapa carga solo los miembros LME y MCE de las regiones visibles y verifica también los límites verticales antes de dibujar cada grupo.

El panel central solicita primero el mapa BMD. En perspectiva, a partir de zoom 16,25, solicita los modelos locales en el auxiliar NDS. El sombreado usa las normales de las caras calculadas con los vértices. La altura de cada modelo parte del límite inferior de su hoja y el suelo de BMD se mantiene plano. La disponibilidad depende de los modelos que incluya cada región. Se dibujaron mallas reales en Lorca y Praga sobre una base de calles sintética en el emulador.

### Relieve de Europe JOY en 0.2.68

`ROOT.NDS` declara el producto europeo DTM en `TE__/0TE__EI9.NDS`. Se descargaron las 50 piezas de Europe JOY 2026-4 necesarias para extraer el catálogo y `TE__/NDE__BC4.NDS`. Ambos pasaron el CRC del ZIP. El miembro de 404.160.512 bytes tiene SHA-256 `0c73c4ee1f1cc373f0b600e270d97982f8309ce34315b1d9c32ea78d4a6d7a9a`. Se conserva fuera del repositorio. [Documentación de la descarga BMW](https://bmw-digital.my.site.com/bmwspain/s/article/Gu%C3%ADa-BMW-How-To-Actualizaci%C3%B3n-de-mapas-Actualizaci%C3%B3n-manual-de-mapas-Download-Manager-DLM20-Guardar-mapa-en-memoria-USB-PvKNz).

La biblioteca nativa consulta `dtmBdamTileTable` con sus patrones de tesela. En el producto comprobado, cada vértice utiliza coordenadas NDS respecto al centro de la tesela y altura en metros respecto a `tileAltitude`. Dos particiones triangulares ocupan toda la tesela. Las otras cuatro repiten la superficie con recortes para transiciones de nivel. BMWLauncher valida la cobertura de las dos primeras y utiliza sus pendientes para sombrear la base, con iluminación interpolada entre vértices. Los edificios tienen volumen. El sombreado del terreno conserva la posición de las calles, del vehículo y de la ruta.

Se leyeron 525 teselas de niveles 9, 10 y 11 de siete zonas, con 84.913 caras. Los ejemplos de validación incluyen el Teide, Guadarrama y el Mediterráneo. El lector de producción se limita a este formato validado de teselas completas sin patrón separado. Un miembro ausente o incompatible conserva el dibujo BMD. La cobertura y la fluidez en el i4 quedan pendientes.

## Búsqueda y detalle de los cargadores

BMWLauncher obtiene la categoría de recarga de `POICategoryTree` en la MGU y solicita a `POISearch` resultados con su posición. La misma consulta `getPOIDetail` que resuelve las coordenadas alimenta las dos líneas de la lista. La ficha seleccionada admite hasta doce atributos que BMW marca como visibles. Conserva las etiquetas, unidades explícitas y opciones recibidas. Los POI sin información adicional lo indican. El catálogo del firmware identifica el servicio `navigation.charging.Charging` como gestor de reservas y contratos.

Para la ficha abierta se usan `createPOIDetailSession`, `registerPoiDetail` y el evento `poiDetailUpdated`. Se filtra por sesión, identificador y origen del POI. Al cerrar o sustituir la ficha, desconectar la sesión o vencer el plazo de 60 s se desregistra el POI y se libera el identificador. La ruta y el guiado siguen a cargo de Routing, Routing2 y Guidance.

Desde la 0.2.74, tocar una fila del itinerario centra y amplía el punto. Desde la 0.2.75, tocar el marcador sustituye el itinerario de la izquierda por la ficha y conserva el mapa visible a su lado. La flecha Atrás recupera el itinerario y el encuadre anterior. La ficha consulta POISearch si BMW proporcionó un identificador de POI. La consulta tiene un contador propio, conserva la previsualización y descarta las respuestas tras cerrar o cambiar de punto. Las fotos son las URLs HTTPS marcadas como visibles por BMW. Se recupera una imagen por vez con el cargador compartido y se cancela al ocultar la ficha. Cuando el punto es una dirección o el origen sin POI se muestran las coordenadas. Los datos efectivos de disponibilidad, precio y fotos dependen del servicio BMW y de la estación.

Si la maniobra de llegada contiene `chargingInfo`, el panel muestra los tipos de conector y la disponibilidad indicados por BMW.

En el panel central se dibuja la cartografía NDS local y una flecha con volumen. A escalas sin geometría cartográfica, la vista general puede enseñar el trazado BMW validado e indicar que hay que acercar el mapa para ver las calles. La última captura de la superficie de fábrica contenía 485.784 píxeles negros. Sigue pendiente obtener un fotograma con cartografía identificable de NavigationBasic. [Evidencia de la superficie original](MAPA-ENSAYO-LOCAL.md)

## Itinerario y propuestas de carga locales · 0.2.72

- La vista de ruta muestra el itinerario a la izquierda y encuadra origen, paradas y destino a la derecha. Seleccionar una fila o un marcador centra el mapa en su posición y muestra la ficha. «Ver ruta» recupera el encuadre. «Seguir guiado» vuelve a la vista de conducción.
- La búsqueda usa una sesión POI propia vinculada por POISearch.setRoute al itinerario calculado. El planificador conserva las paradas manuales, exige CCS2 y la potencia configurada, permite filtrar operador y compara las rutas nativas por minutos de marcha más carga. Usa el lado del recorrido como preferencia y la distancia por carretera para comprobar alcance. Evalúa hasta cinco estaciones y tres pares cuando no encuentra una solución con una sola parada. La curva de carga es una estimación con temperatura de batería, energía utilizable y consumo medido. Para las rutas previas queda por validar una fuente de pendiente y una curva calibrada por variante del i4.
- Con guiado activo, una caída sostenida por debajo de reserva o una mejora con margen puede abrir una propuesta alternativa. Se evalúa en otra sesión y se verifica la identidad de la ruta activa antes de sustituirla al confirmar. Para la sustitución se usa startGuidance2 con motivo TRIP_MODIFICATION. Una propuesta fallida deja el guiado activo.
- NavController de la MGU21 rechaza exportar la geometría cuando no existe ruta guiada. La vista previa muestra los puntos validados sin inferir carreteras. Tras iniciar se conserva la vista dividida y se usa la polilínea del guiado confirmado. Queda por comprobar en la unidad que setRoute y la información por tramos funcionan en una sesión privada todavía sin guiar y que se mantiene la continuidad al aceptar un cambio.

## Continuidad de la ruta en segundo plano

Carlinkit separa la navegación restante de `TrayectoCompleto`, que conserva el origen, los tramos y las paradas ya completadas en `NavigationJourneyContext` y `SensorApiJourneyMapper` (`427786f4`). En MGU21 el guiado BMW conserva la autoridad. El observador de BMWLauncher sigue recibiendo destino, tiempo y distancia restantes, maniobras y previsión de batería tras cerrar la pantalla central. El detalle de la ruta usa esos datos y conserva las paradas que BMW identifica como `PASSED` dentro de la misma ruta. Si cambia la identidad de ruta, se usa su nuevo itinerario. Falta una fuente BMW validada para reconstruir el origen anterior, las fracciones de parada y el porcentaje total que publica Carlinkit. La continuidad real y los estados de parada se comprobarán en el i4.

## Previsión de batería BMW · 15-11-2026

La 0.2.17 incorpora la lectura del cálculo BMW. `Routing2.requestRouteInfoUpdate` solicita `ALL_SEGMENTS`, `CHARGING_INFO`, sin puntos de interpolación. El evento selectivo `routeInfoUpdate` identifica ruta y segmentos. `ChargeStatus.estimatedStateOfEnergy` da la llegada al destino ordinario; `ChargingStationInfo.arrivalStateOfEnergy` y `targetStateOfEnergy`, llegada/salida de carga. Se asocian por `tripSegmentID` a `currentTrips`, descartando segmentos pasados/desactivados, rutas ajenas y datos vencidos. No se modifica el guiado ni se recalcula al observar.

**Escala comprobada:** desensamblado LLVM de Hmi8 SHA-256 `7aa4f8d007ce505fada5572a9643f542e8f8056e7d0ac3d25acc524607d30e20`: `CNaviRouteInfo::getStateOfCharge` 0x9fb8160 lee UInt16 y acepta <=100 en 0x9fb8223; `getTargetStateOfEnergy` 0x9fb8330 y `getArrivalStateOfEnergy` 0x9fb8500 validan igual, sin dividir ni aplicar offset. REA abrió NavController, pero su proveedor Windows no admite este ELF; no se atribuye pseudocódigo a REA. Firmware/catálogos/trazas permanecen fuera de Git.

**Prueba real:** la consulta Routing2 devolvió `NO_ERROR` y un evento de la ruta activa con `CHARGING_INFO.chargeStatus.estimatedStateOfEnergy = 0`, `EROUTE_STATUS = NO_EROUTE`. Se retiró únicamente nuestra consulta. La versión antigua Routing aceptaba la solicitud pero no entregó evento durante el ensayo; la integración usa Routing2.

**Planificación sin paradas:** inicialmente `eRoutesOn=false`, aunque `userCommonOptions` guardaba eRoutesOn=true y mínimos 10/10. Por petición explícita del usuario se hizo una única escritura del ajuste Routing2 a true. BMW respondió true y mantuvo el ajuste después; tras recalcular manualmente, la ruta seguía teniendo eRoutesOn=false y mínimos 0/0 propios de ese cálculo. No se ha demostrado que la caducidad del contrato sea la causa ni restaurado el cálculo de paradas. No se alteraron licencias ni servicios contratados.

BMW documenta relieve, tráfico y estilo de conducción en su [guía de autonomía](https://www.bmw.com/content/dam/bmw/common/topics/offers-and-services/bmw-connecteddrive-forusers/user-instructions/BMW_ConDrive_HowTo_Guide_iCDNavigation_EN.pdf.asset.1431512883928.pdf); no publica la fórmula exacta de este firmware. Usamos su previsión antes que consumo medio × distancia. No presentamos esa multiplicación como equivalente al cálculo por tramos. Falta contrastar una llegada positiva y una ruta con carga para comprobar el porcentaje final tras la recarga. La lectura admite ambos; no afirma que el backend los entregue siempre.

La previsión se consulta por identificador de ruta calculada, no por el identificador de un destino del historial. La sesión privada que calculó una ruta normal durante el diagnóstico de eRoute no devolvió un porcentaje válido de llegada. Para añadirlo a las sugerencias hace falta validar esa respuesta antes de iniciar el guiado y asociarla al destino, posición de salida y carga actuales.

## Estado de la implementación

La **0.2.58** añade cartografía BMW en el panel izquierdo a la navegación y previsión energética de la 0.2.17. El lector abre en solo lectura el producto NDS activo de la MGU. La ventana se obtiene de las esquinas de la vista, proyectadas sobre el suelo. Incluye margen para desplazamientos y prioriza cobertura visible dentro del límite de 64 claves. Los comandos de fondo se regeneran al cambiar cámara, tema o geometría.

La cámara sigue la posición GPS y permite rumbo 3D, rumbo 2D y norte arriba. Se interpolan el rumbo por el arco más corto, la inclinación y el zoom por velocidad. Rumbo 3D usa hasta 66° y parte de zoom 16,4. Los cambios manuales de zoom duran 440 ms y mantienen la cobertura del encuadre más amplio. Pulsar Centrar recupera el zoom automático. Las listas, fichas y la vista general de ruta se encuadran en planta.

El mapa principal prioriza el rumbo de `Positioning.currentLocation` incluso en parado. El catálogo MGU21 distingue este `DirectionAbsolute` de la posición GNSS bruta. Se lee en `Main_Instance` (0x80) por getter 0x0001 y notificación 0x8001. Se usa `Vehicle2.statusCarSpeed2` para avanzar y `SpeedAcceleration.drivingDirection` para respetar marcha atrás y parada cuando el sentido está confirmado. Cuando falta GNSS, la flecha gris y la cámara siguen una estimación desde la última posición confirmada. La posición estimada queda circunscrita al dibujo del mapa. La proyección termina con señal de movimiento caducada (6 s), un hueco de actualización superior a 3 s, 90 s sin posición confirmada o 2,5 km recorridos. Al volver el GPS se suavizan las correcciones de hasta 200 m. Pendiente cotejar el rumbo leído con el original en el i4 y comprobar la disponibilidad de los campos a lo largo de un túnel.

La base dibuja vías, agua y suelo urbano o natural según la información decodificada. La búsqueda de aparcamientos lee `PARKING_ASSISTANT` (1) de `specialCategoryList` y solicita resultados a `POISearch` en la sesión propia, en un radio de 6 km. El mapa dibuja marcadores elevados para aparcamientos y cargadores con coordenadas resueltas. Con guiado activo, la etiqueta de calle usa `Guidance.currentRoad`. Las maniobras conservan la calle del giro que BMW comunica en su instrucción.

### Parques y jardines desde 0.2.81

En `NHE19EI9` de Europe JOY 2026-4, SHA-256 `56191f2df96da00858244179d1379048d9fff95df60db1b5e26f9522d1a8e71d`, la clase `0x51` del grupo de superficies `0x40` se distingue de `0x34` (suelo urbano) y `0x82` (cobertura arbolada). La superposición de teselas de nivel 13 con los polígonos municipales de València cubrió 89 % del Turia, 95 % de Cabecera y prácticamente todo Marxalenes, Benicalap y la Rambleta. El Botànic y el Parc Central no se asociaron a esa clase en la muestra. Los límites de la referencia no se incorporan al paquete. [Inventario municipal de espacios verdes](https://opendata.vlci.valencia.es/es/dataset/espais-verds-espacios-verdes)

También se cotejó la capa municipal de zonas ajardinadas de Cartagena. En la ventana examinada, las parcelas quedan mayoritariamente dentro de la superficie urbana y no se identificó un contorno BMW de parque. Se pinta verde donde la base BMW entrega la clase `0x51`. [Visor de Parques y Jardines de Cartagena](https://geoportal.cartagena.es/gvsigonline/core/load_public_project/parquesyjardines/)

### Vegetación y POI visibles desde 0.2.80

Las superficies BMD leídas por el mapa principal incluyen `0x82` además de tierra, urbanización y agua. En el oeste de Lorca sus mallas coinciden con la mayor parte del área clasificada como bosque por [OpenStreetMap](https://www.openstreetmap.org/copyright) y quedan fuera de las parcelas industriales cotejadas. Es una identificación visual de cobertura arbolada. Los parques o jardines urbanos sin superficie identificada conservan su categoría base. La cartografía en ejecución sigue siendo local BMW.

En el navegador principal, las superficies `0x38` y `0x06` identifican zonas de actividad y recintos comerciales a partir de sus propias mallas BMW. El cotejo con CORINE y SIOSE apoya esta clasificación a escala de recinto. Los viales y parcelas de otros usos que caen dentro de esas mallas conservan el fondo del recinto. El resto del tejido urbano conserva su color general. [Cotejo por zona](MAP_RENDERING_QUALITY_TRACKER.md#zonas-de-actividad-y-recintos-comerciales).

Los hospitales, campus universitarios, cementerios, recintos deportivos y parques de fauna tienen rellenos de día y noche en la misma vista. Se dibujan las mallas del grupo BMD `0x40` bajo la red viaria. Los POI conservan su propio proceso de lectura y zoom. [Asociaciones contrastadas](MAP_RENDERING_QUALITY_TRACKER.md#equipamientos-urbanos).

El mapa principal recupera también los recintos de atracciones y parques
acuáticos `0x56` y las plantas hospitalarias `0xb2` en teselas de nivel 15.
Las plantas hospitalarias se distinguen del suelo sanitario `0xb3` y no
reciben altura. La selección usa el presupuesto existente de superficies
opcionales y huellas. [Cotejo regional y capturas](MAP_RENDERING_QUALITY_TRACKER.md#parques-de-ocio-y-huellas-hospitalarias).

El tipo BMD `0x40` del grupo de superficies aporta recintos de
aparcamiento en los niveles 11 y 13 de la muestra de Palma.
El navegador principal usa esas mallas bajo las vías. Los iconos
de aparcamiento siguen siendo puntos del catálogo BMW, incluidos los
lugares sin superficie conocida. [Cotejo](MAP_RENDERING_QUALITY_TRACKER.md#superficies-de-aparcamiento).

Las teselas de nivel 15 aportan también plantas `0x03`, `0x11`, `0x1a` y
`0xb6`, cotejadas con hoteles, la terminal de Castellón y edificios singulares.
El navegador principal las agrupa por aspecto y las dibuja bajo las vías
sin asignar alturas a las plantas. [Cotejo y medición](MAP_RENDERING_QUALITY_TRACKER.md#plantas-de-edificios-singulares).

El mapa inicia una consulta de POI tras dibujar la cartografía a partir de zoom 15,5. Usa `POISearch.setCCPLocation` y las categorías de recarga, aparcamiento y combustible de `POICategoryTree.specialCategoryList`, más otras que devuelva su atributo de solo lectura `visibleCategories`. Resuelve la posición con `getPOIDetail`, limpia listas y sesiones y cancela la publicación cuando se oculta el mapa o una orden explícita adquiere prioridad. Descarta los resultados de más de cuatro minutos y limita la densidad a doce marcadores visibles. No cambia la configuración de categorías de BMW ni inicia guiado. La prueba local usó catálogos y eventos simulados. Falta comprobar qué categorías devuelve el i4 con sus preferencias actuales.

Los filtros de Ajustes se aplican sobre las categorías que el mapa sabe identificar. Incluyen recarga, aparcamientos abiertos y cubiertos, combustible, salidas, áreas de descanso, transporte, centros sanitarios, universidades, comercios, deportes, ocio, lugares de interés y puntos del litoral. «Otros puntos de BMW» controla las respuestas sin categoría específica. Los ajustes se conservan al reiniciar.

Las salidas de autovía del mapa principal proceden de `poiTable.catId=219`
en el lector local. La ficha muestra el número y la vía del nombre principal
BMW y conserva la posición del punto. [Muestras y comprobación del lector](MAP_RENDERING_QUALITY_TRACKER.md#salidas-de-autovía-y-autopista).

Durante el guiado, las variantes `HIGHWAY_OUT` de `Guidance.conclusiveDart`
dan un rótulo de salida específico. Si BMW entrega los enlaces o el nudo
de la bifurcación, el mapa principal puede relacionar la maniobra con un
único POI y destacar su placa. [Identidad de los enlaces y prueba pendiente](MAP_RENDERING_QUALITY_TRACKER.md#prioridad-de-la-próxima-salida).

### Calibración del mapa central 0.2.78

Se rectificó la perspectiva de dos fotografías de la tarjeta y una del navegador ampliado usando los cuatro bordes visibles. En la ampliada se ajustó una cámara sobre 18 puntos de ejes viales reconocibles usando [cartografía pública de OpenStreetMap](https://www.openstreetmap.org/copyright) como regla de medida. La mediana del error respecto a los ejes es de unos 3,6 píxeles en una imagen normalizada a 512 píxeles de alto. Al omitir las vías con mayor influencia se obtienen 1,21–1,36 px/m al nivel del vehículo. La inclinación de 71° es un ajuste fotográfico, no un valor leído del firmware.

La variante de calle de nuestra cámara 3D usa zoom Mercator 17,2, centra la flecha horizontalmente y la sitúa al 76,5 % de la altura de su panel. Ajusta la perspectiva y utiliza una flecha propia de aproximadamente 34 × 18 píxeles lógicos sin aro. Los cambios de orientación siguen interpolados. Los encuadres de resultados, fichas e itinerario mantienen su ajuste independiente en planta. La medición cubre el mapa central en parado. Se conserva la curva de velocidad del cuadro y queda pendiente su comparación de escala en el coche.

La comparación de escala se apoya en una sola ubicación. La muestra NDS disponible para dibujar en PC tiene cobertura en otra zona, donde se ha comprobado el resultado en el renderer de pruebas. El puente de producción sigue leyendo exclusivamente BMW/NDS.

### Capas y cámara observadas en BMW Maps

- La biblioteca NDS separa `bmdTileTable` de `bodyGeometryBlobTable`, `landmarkSpatialSubTreeTable` y las geometrías de plantilla. El binario x86-64 `libnav_ndslib.so` de la MGU21 registra `C3DObjects` y `CBodyGeometryIndexed`. NavigationBasic contiene proveedores de huellas, modelos urbanos, paredes, bordes y modelos con monumentos. La muestra regional `LME19EI9.NDS` pasó el CRC del ZIP y `quick_check`. Contiene 21 registros de geometría, tres subárboles espaciales y 113 registros de texturas. Aún no se ha contrastado la decodificación de una malla con sus coordenadas y altura. La versión distribuida se limita a geometría cartográfica validada. [Capas del estándar NDS](https://nds-association.org/nds-international-navigation-challenges-1/)
- El catálogo MGU21 declara `NORTH_UP`, `HEADING_UP_BIRDSEYE` y `HEADING_UP_PERSPECTIVE`. Distingue `MANUAL`, `AUTOSCALE` y `AUTOZOOM`. `MapSettings.routeFocusOn` y los símbolos del motor apuntan a un enfoque de ruta independiente. La opción `map-speed-autozoom-mode` se identifica en NavigationBasic. Faltan la curva efectiva, los tiempos y la prueba en marcha del i4. BMWLauncher aplica su propia curva y gira según el rumbo GPS. [Arquitectura de navegación COVESA](https://wiki.covesa.global/download/attachments/364322/GENIVI_AMM_SANFRANCISCO_LBS_API_MIGRATION.pdf?api=v2#page=6)

| Función | Implementación | Verificación pendiente |
| --- | --- | --- |
| Cartografía local BMW | NDS BMD, render de geometría con mgu-render | Cobertura y rendimiento durante un recorrido en el i4 |
| Dirección, POI y cargadores | Adaptadores FreeTextSearch / POISearch / POICategoryTree existentes | Respuesta y cobertura offline de la unidad |
| Destinos/favoritos | NaviContainer íntegro y almacenamiento privado | Restauración real BMW |
| Rutas y recargas | Routing / Routing2, preferencias por ruta | Cálculo local y disponibilidad de recarga sin ConnectedDrive |
| Guiado | Inicio explícito, maniobras BMW y geometría activa | Voz, recálculo y continuidad real al ocultar |
| HUD y cuadro | Observación de vistas originales y cinco ajustes BMW con confirmación de lectura | Maniobras, cruces, carriles y destino real de carteles en el i4; [detalle](HUD-NAVEGACION-MGU21.md) |
| Día/noche | Paletas de mapa y controles, con modo automático | Cambio de tema automático en el i4 |
| Toque/mando | Paneles existentes; no modifica mapas originales | Convivencia de ambas pantallas y exclusividad física del mando |

Si el lector no obtiene geometría para la región, el panel muestra la indisponibilidad y mantiene los controles de búsqueda y destinos. Los mapas externos y las cachés antiguas quedan fuera del flujo BMW.

## Referencia visual y manejo

Referencia de solo lectura: BMWLauncher Android de Carlinkit, `view_navigation_search_panel.xml`, `view_navigation_poi_results_panel.xml`, `view_navigation_poi_details.xml`, `view_navigation_route_panel.xml`, `view_navigation_settings_panel.xml`, `dimens_navigation.xml`, `colors_navigation_design.xml` y `navigation-with-stop-redesign.png`.

Se conserva el reparto del proyecto: izquierda de 1038 × 468 píxeles lógicos, energía debajo y DriveHub a la derecha. Los controles del mapa son círculos separados en el orden de Carlinkit; no son la antigua barra para lanzar aplicaciones. El buscador abre teclado/resultados. La lista estrecha, ficha amplia y resumen de ruta con subpáginas tienen geometrías propias; el encuadre usa la parte libre. El guiado usa cabecera turquesa y progreso inferior. Se conserva la casita y el acceso Datos/Mapa. Los controles de voz/asistente permanecen deshabilitados hasta validar su proveedor. [Referencia exacta, adaptación y limitaciones](NAVEGACION-INTERFAZ.md).

- Tocar el panel da el foco a navegación. Se puede explorar con el arrastre y el zoom y regresar a la posición del coche con el botón de centrado.
- DriveHub recibe el mando mientras el mapa no tiene un panel abierto. Al abrir un panel de navegación, giro e inclinación arriba/abajo recorren sus elementos y el botón central confirma. Al cerrarlo, el foco vuelve a DriveHub. La inclinación a la izquierda retrocede en el panel.
- Bajo **Buscar destino o lugar** aparecen hasta tres destinos del historial y favoritos, con la distancia en línea recta cuando hay posición válida. Al seleccionar uno se calcula su ruta. **Iniciar** solicita el guiado. El campo abre el teclado y su micrófono abre el asistente configurado.
- El historial local registra destinos con coordenadas y NaviContainer, con el origen de una selección o inicio de ruta cuando hay posición válida. La clasificación usa los pesos de `DestinationSuggestionEngine` de CarLauncher Android, incluidas cercanía, frecuencia, antigüedad, hora/día y coincidencia de origen. La lista en el mapa se actualiza al cambiar el historial, los favoritos o la disponibilidad de GPS. Con datos estables se recalcula cada cinco minutos o cuando el coche se ha movido 250 m y han pasado al menos 30 s. Las búsquedas antiguas de texto siguen en Recientes y carecen de coordenadas para clasificarlas como destinos.
- El botón de cámara de la barra lateral sigue el ciclo de `NavigationCameraMode` en CarLauncher Android (`788be1ca`), con coche, flecha y brújula. En BMWLauncher las vistas son rumbo 3D, rumbo 2D y norte arriba 3D. Hasta que aparece el mapa se muestra un círculo giratorio con estela.
- Las inclinaciones verticales cambian la página de resultados. No se ejecuta una pulsación que empezó antes de que otra capa cubriera la app.
- **Calcular ruta** no inicia el guiado. **Iniciar** lo solicita explícitamente. **Finalizar** pide confirmación en la propia interfaz porque detiene el guiado BMW vigente.
- El altavoz alterna `Guidance.voiceGuidanceEnabled` para las maniobras habladas de BMW. El icono y el toast se actualizan con la lectura confirmada. Está inactivo mientras falta una lectura vigente o hay una orden pendiente. El catálogo de la MGU declara un booleano con getter 18, setter 19 y notificador `0x8010`, grupo 16, en `Main_Instance`. El emulador simula este ajuste. Queda confirmar el efecto audible con una ruta en el i4.
- Las previsiones de batería de parada y destino muestran el porcentaje comunicado por BMW cuando está disponible y un guion en su ausencia. El mínimo de llegada es un objetivo de la ruta.

## Fronteras de implementación

| Módulo | Responsabilidad |
| --- | --- |
| `apps/javi_carlauncher/navegacion-bmw.js` | Observador de ruta/tema, exportación de geometría y transporte visible OAP |
| `navegacion-acciones.js` | Búsquedas propias, detalle, favoritos restaurados, sesiones de cálculo y órdenes explícitas de guiado |
| `navegacion-indicaciones.js` | Normalización de maniobras BMW, sin inferir giros a partir de la polilínea |
| `navegacion-pantallas.js` | Observación de contenido nativo HUD/IC, preferencias originales y estado del HUD |
| `native/javi-carlab/navigation-model.js` | Validación del canal, caducidad, decodificación E5 y comprobación del destino |
| `navigation-ui.js` | Estado de paneles, teclado, foco, gestos y persistencia de destinos |
| `navigation-panels.js`, `navigation-view.js` | Dibujo y áreas de interacción |
| `navigation-map.js` | Estado de capacidad local BMW; utilidades de proyección sin proveedor de teselas |

No se añade un motor web, runtime, biblioteca nativa ni ABI supuesta. Node 8 coordina las API y controles; C/EGL/GLES compone la interfaz. Las utilidades de geometría BMW se conservan, sin confundirse con una base cartográfica.

El socket `/run/javi-carlab/navigation.sock` es bidireccional, privado del UID OAP y con un único cliente. Tiene JSON UTF-8 delimitado por línea: 128 KiB para muestras, 64 KiB para órdenes y contrapresión de escritura. Las órdenes usan identificador monotónico y solo una operación está en curso. Los resultados de otras sesiones se descartan. Los campos ajenos no habilitan métodos arbitrarios.

El cierre elimina vistas y sesiones de búsqueda. El cálculo caduca y se elimina si no se inició. **No se elimina una sesión cuyo guiado se inició ni se llama a stopGuidance por ocultar BMWLauncher.** El destino conserva el `NaviContainer` devuelto por BMW, incluidos sus bytes; no se reconstruye un destino únicamente con latitud/longitud. Los favoritos preservan esos bytes al cruzar JSON.

`/var/opt/javi-carlab/navigation.json` conserva búsquedas, favoritos y tema, con permiso 0600, escritura temporal y renombrado. No se añaden ubicaciones personales a Git ni a registros. Los favoritos de más de 24 KiB se rechazan; el archivo leído está limitado a 512 KiB.

## Evidencia del firmware y contratos

Se han utilizado los binarios obtenidos previamente del i4 y el catálogo local coincidente con el firmware. Permanecen fuera del repositorio. REA abrió NavController; al no haber un proveedor de pseudocódigo compatible, se usaron símbolos LLVM y desensamblado Capstone. No se presenta ese trabajo como una decompilación completa.

- `NavController`: SHA-256 `f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`.
- El camino de exportación llama al codificador de polilínea en `0xbb3c40`; `0xbb3a40` multiplica por 100 000, codifica deltas con signo y grupos de cinco bits más 63. Coincide con [Encoded Polyline](https://developers.google.com/maps/documentation/utilities/polylinealgorithm). Se verifica el extremo con el destino independiente de BMW, incluyendo el orden de ejes.
- En Hmi8, el getter de nombre de lista de `CNaviSearchSession` en `0x5bbea80` usa `%u` y el campo de sesión; el constructor `0x5bd5b40` escribe ese identificador. La factoría de lista FTS utiliza ese getter. La lista es la sesión decimal, sin prefijos supuestos.
- `createViewByIndex` y `destroyView` son métodos heredados de `ListViewBase` dentro del proxy de búsqueda; no hay que crear una instancia independiente del interfaz base.
- `currentTrips` usa el campo real **`routeIdentifer`**, con esa errata. Se compara con la ruta activa antes de usar sus segmentos.
- `NaviCommonTypes.Distance` es `{unit, displayLength, rawLengthMeter}`. `NavigationDataTypes.Duration` es `{timebase, duration}`, con milisegundos/segundos/minutos/horas. No se tratan como números sin unidad.
- El mínimo de llegada de `ERoutePreference` es una preferencia UInt8. Los campos `arrivalStateOfEnergy`/`targetStateOfEnergy` son UInt16; la revisión del 15-11 confirma su escala 0..100, descrita arriba.
- El tema automático observa `Vehicle.statusDayNightChangeOver`: TAG=1, NACHT=2, KEINE_AENDERUNG=0; un valor inválido elimina la suposición anterior. La elección explícita de MapSettings tiene prioridad.

`tools/Verificar-Navegacion-MGU.js` valida interfaces, instancias, métodos heredados, campos y permisos contra el catálogo privado. El manifiesto concede operaciones concretas; no se permite un proxy genérico de escritura para todo el navegador.

## Contraste de búsqueda con la aplicación BMW · 13-11-2026

El usuario confirmó que «Cargadores» abre el panel sin resultados. Se contrastó el flujo con el catálogo de su MGU y con **Hmi8 original**, SHA-256 `7aa4f8d007ce505fada5572a9643f542e8f8056e7d0ac3d25acc524607d30e20`. Son observaciones de símbolos y desensamblado del binario local; no una captura de la búsqueda fallida ni una decompilación completa.

| Paso | Evidencia de BMW | Aplicación en BMWLauncher |
| --- | --- | --- |
| Categorías de cargadores | `CDevNaviPoiCategoryBase::onSpecialCategoriesChanged` `0x5c943f0`, comparación de tipo 3 en `0x5c946a3`; getter `0x5c8c640` | Usar los IDs anunciados en CHARGING_STATION, sin sustituir por palabras ni servicios externos |
| Preparación e inicio | `CNaviPOISearchSession::performSearchInternal` `0x5be7b60` espera las respuestas de `setCategories` | Mantener la espera de categorías antes de iniciar |
| Enlace de vista | `CNaviPOIResultActivity::onStart` `0x5ccf630`: inicia en `0x5ccf8a9` y enlaza la lista en `0x5ccf8ba` | Mantener creación de vista tras inicio; no es una causa demostrada del vacío |
| Suscripciones y resultados | `CDevCAListHelper<POISearchProxy>::createListView` `0x5d7e550` suscribe `changedViewInfo` y `resultList`; `onResultListStatus` `0x5d793d0` filtra nombre/ID y llama `fillResultList` `0x5d70210` | Suscribirse antes de crear la vista; conservar reemplazo completo y filtro por sesión/vista. Añadido tamaño/destrucción de lista |
| Finalización | El catálogo declara POI `SearchState.searchStatus`, frente al enum directo de FTS | **Corregido:** ya no se compara una estructura con FINISHED. Prueba de regresión falló antes y pasa después |
| Validación de destino | Hmi8 `CNaviFTSBaseSearchSession::requestValidatedLocation` `0x5bc3b40` pasa sesión/clave a su backend `0x5b90ce0`; catálogo `getValidatedLocation` | Conservar el destino validado con su NaviContainer para cálculo/favoritos; no reconstruirlo solo con coordenadas |

Hmi8 `setSearchConfiguration` `0x5baf3d0` y NavController `PoiSearchHMIAdapter` `0x16b4690` transmiten radio y máximo como Int32 sin conversión visible. No se cambian los valores existentes (50000/32) ni se anuncia «50 km» como dato validado: la unidad efectiva/rango del motor sigue pendiente.

La lista distingue búsqueda inicial vacía, final sin coincidencias, error, vista destruida y tamaño positivo sin entrega de filas. Este último caso muestra `BMW_LIST_NOT_RECEIVED` tras cinco segundos desde FINISHED, en vez de afirmar que no hay cargadores. `changedViewInfo` aporta diagnóstico; su ausencia anterior **no está demostrada** como causa de pérdida de resultados. Los mensajes tardíos ya no sustituyen destino/previsualización y un recálculo fallido borra el plan eliminado. Los servicios de observación que no están disponibles al abrir se reintentan cada cinco segundos mientras la app está visible.

**Pendiente para cerrar el fallo real:** capturar la misma búsqueda en BMWLauncher y BMW con ENET, observar categorías, aceptación de órdenes, nombre/ID/tamaño de vista, estados y entrega de filas; elegir un resultado, calcular y comprobar el guiado solo tras pulsar Iniciar. Las pruebas locales y el contraste estático no acreditan todavía búsqueda/ruta real ni imagen de mapa propia.

## Búsquedas que nunca arrancaban · 15-11-2026

El nuevo informe del usuario afecta a cargadores y direcciones. Se ha encontrado un fallo común **anterior a la consulta BMW**: `navegacion-acciones.call` enviaba `args || {}` incluso a métodos que no tienen entradas. En el SDK real esos métodos tienen firma `method(timeoutMs)`, por lo que el objeto vacío era un tiempo límite inválido.

Evidencia local, sin SSH ni ejecución del binding de la MGU:

- SDK `someipBuilders`, SHA-256 **`6a6c30718da0a1b4423db22d1860ebcd986e830dca9852c5d86f815e1bfe8340`**: wrapper sin entradas en byte 9702. Una ejecución aislada del cuerpo real, con transporte simulado y `require` restringido, confirmó `createSession({}) → timeoutMs={}` frente a `createSession() → timeoutMs=undefined`.
- `someip.node`, SHA-256 **`3212657087899e6b7f4fcd23e21f61d1a3ed4801f656bbb1c17ba7e96e26d03b`**: `Proxy::getTimeout` (`0x3f660`) exige `v8::Value::IsUint32` en `0x3f6b3` cuando recibe un valor. En `Proxy::callMethod`, la rama inválida construye **`Invalid timeout`** y rechaza en `0x42835`, antes de `methodInvocation` (`0x427ed`). `undefined` selecciona el límite predeterminado de 10.000 ms. Contraste con símbolos y desensamblado local; no pseudocódigo ni prueba del proceso en el coche.
- Afectaba a `createSession`, `createPOISearchSession` y también a la orden explícita `stopGuidance`. Los métodos con parámetros conservan su objeto de entrada.
- El SDK ofrece **`shutdown()`**, no `dispose()`. La retirada ahora espera las desuscripciones, elimina primero las vistas/sesiones propias y cierra cada proxy una vez, incluso si terminó de crearse después de cerrar la app. Se mantiene `dispose` como compatibilidad con los dobles de prueba.
- `subscribe(callback)`, `unsubscribe(id)` y la forma de `ViewId` sí coinciden con el SDK. No se altera la suscripción selectiva, el nombre decimal de la lista ni el orden inicio→vista por conjeturas. El catálogo generado debe aplanar los miembros heredados.

Las regresiones de firma, cierre y desuscripción pendiente fallaron antes de corregirlas. La comprobación con transporte simulado no demuestra cobertura de direcciones/POI ni resultados en la MGU. Una vez instalada la corrección, falta repetir una dirección conocida y cargadores, observar aceptación/resultados y seleccionar un destino. Buscar o seleccionar no autoriza iniciar guiado automáticamente. El dibujo del mapa BMW tiene una investigación independiente.

Se corrigió además la configuración que faltaba en las búsquedas escritas. Hmi8 `spellerOkPressed` (`0x5c19810`) pasa a `openFullResultListAndSaveInHistory` (`0x5c18910`) y a `openFTSFullResult` (`0x5973900`); las constantes 1/4 de `0x5974013/0x597401f` seleccionan **HAPTIC/FTS**. Los mapas de cadenas se inicializan en `0x3e5e250`. El `performSearchInternal` de resultados completos (`0x5bf0c60`) configura antes de iniciar. No confundirlo con el autocompletado del teclado, que usa `SUGGESTIONS`.

`CDevNaviFTSBackend::setConfiguration` (`0x5b981f0`) crea `INPUTMETHOD` y `FEATURE`; `sendConfiguration` (`0x5b97c40`) añade **`USECASE="HMI-FTS"`** antes de llamar al proxy. Los tres valores son la opción `stringParam` del union `SearchParameter`. Se contrastó el tag string en `0x5b97d0a` con el setter tipado `0x5ba3558`. Misma copia de Hmi8, hash `7aa4f8d007ce505fada5572a9643f542e8f8056e7d0ac3d25acc524607d30e20`.

La app envía estas tres entradas a **su sesión nueva** mediante `FreeTextSearch.setConfiguration` (método 56), espera la respuesta y solo entonces ejecuta `startSearch`. El manifiesto concede ese método concreto y el verificador contrasta sus campos con el catálogo. Se mantienen `setCCPLocation`, filtros de tipo y recepción de listas; no se cambian preferencias globales ni se usan proveedores externos. Las pruebas de configuración pendiente/rechazada también fallaron antes del cambio. La falta de configuración era una omisión respecto al flujo original; todavía no se ha observado su error específico en la MGU, porque el argumento de tiempo ya impedía crear la sesión.

## Cartografía BMW directa para el cuadro · 30-11-2026

### Qué se ha podido leer

El `ROOT.NDS` extraído de la MGU21 `036.010.004` y la copia del catálogo de Europe JOY 2026-4 usan `ZV-zstd`. El índice observado apunta a bloques zstd que reconstruyen páginas SQLite de 65.536 bytes. Se reprodujo el orden usando el índice y se validaron las seis páginas de cada catálogo con `PRAGMA quick_check`. Cada catálogo tiene cuatro entradas en `productDbTable`; son referencias a productos, no teselas. El formato general concuerda con la documentación de NDS.Classic sobre capas en SQLite. [NDS Association](https://nds-association.org/nds-classic-databaseinspector/)

Del ZIP parcial local se verificó el CRC de diez miembros regionales de hasta 96 MiB. Se reconstruyeron sus SQLite y los diez pasaron `quick_check`. Los miembros verificados contienen índices auxiliares, zonas de tráfico, elementos 3D o vistas de cruces. Por ejemplo, `LME19EI9.NDS` tiene 145 páginas lógicas y 21 filas en `bodyGeometryBlobTable`. Ninguno de los diez miembros verificados contiene `bmdTileTable`. Varios miembros de navegación mayores tienen cabeceras reconocibles pero la copia parcial carece de bloques o falla el CRC. El ensayo no ha validado una tesela de calles, agua o terreno.

### Qué consulta el motor original

REA identificó `libnav_ndslib.so` x86-64, SHA-256 `37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`. El proveedor profundo no estaba configurado en la sesión de REA. El desensamblado local con Capstone comprobó que las referencias en `0x28f512`, `0x28f528` y `0x28f554` cargan, respectivamente, consultas SQL sobre `bmdTileTable`, `bmdTilePatternTable` y `routingTileTable`, y llaman al mismo preparador en `0x167776`. El dibujo recupera el BLOB `ndsData`, la versión y un identificador de patrón por tesela. El enrutamiento recupera su BLOB en otra tabla. Esto demuestra la existencia de las consultas en esta biblioteca, sin demostrar la decodificación de su geometría ni la igualdad de esquemas entre regiones o versiones.

### Red de guiado BMW y calles ausentes en el dibujo

El pseudocódigo local de Ghidra para ese mismo ELF permite seguir la topología
desde `0x2f70ce` hasta el lector `0x25e63e`. La cabecera distingue grupos mediante
diez bits. Cada grupo presente tiene un desplazamiento de 32 bits alineado al byte.
Se cotejaron los lectores `0x248d84` para la paleta de atributos, `0x251ae2` para
intersecciones y `0x248ca8` para enlaces base. El grupo de intersecciones usa
coordenadas con signo de 13 bits en la muestra de nivel 13. La tabla regional
`levelMetadataTable` declara el desplazamiento de coordenadas 6, coherente con la
conversión aplicada por `0x31f268`. El origen del centro de la tesela sigue
`0x273cd9`. El cotejo con las coordenadas Morton de `crossroadFtsTable` da 108
coincidencias exactas de 108 en la ventana examinada.

El desensamblado de `0x136a48` distingue la variante de enlace con puntos de forma
de la variante que solo requiere extremos. La variante con puntos pasa por
`0x135b94` y solicita `CRoutingGeoTile` mediante `0x149aba`. El lector
`0x2504b0` recibe un bloque de geometría con su propia cabecera. La rama de
consulta 25 de la tabla de saltos de `0x28eb4f` carga `ndsData, versionId`
de `routingAuxTileTable` en `0x28f5d8`. En el miembro E19 las dos revisiones de
cada tesela coinciden. El grupo auxiliar leído por `0x2503ca` contiene una
entrada por enlace base. El lector `0x25010a` acumula los deltas con signo de
cada punto. `0x13756c` añade el extremo inicial y `0x138626` aplica el
desplazamiento de coordenadas y el origen de la tesela. NDS.Classic documenta
que el trazado se construye incorporando los extremos procedentes de las
intersecciones a los puntos de forma. [Descripción de NDS.Classic](https://nds-association.org/nds-live-nds-classic-conceptual-differences/).

El identificador de 15 bits que se lee en cada cruce puede tener huecos. El
grupo principal `0x008` contiene rangos inclusivos que `0x31f432` convierte a
ordinales. En 629101684, 145 rangos describen 4.032 enlaces. La dirección del
extremo se obtiene del bit alto y se invierte al llenar la tabla nativa de
extremos en `0x31cda0`. La prueba gráfica une el punto inicial desde ese
extremo, añade los puntos de forma en orden y termina en el otro extremo.
El grupo de geometría extendida resuelve los tramos con extremos en teselas
vecinas como fragmentos locales, descritos más abajo.

La función `0x18f612` solicita los atributos fijos del enlace y extrae
`(atributo >>> 13) & 0x0f`. En el cotejo de las trazas de València, los
valores 2 y 3 coinciden con arterias BMD, el 4 con colectoras salvo un tramo,
el 5 con calles locales y el 6 con vías de servicio. Los bits `0x10` y
`0x20` coinciden con las marcas de puente y túnel de BMD en 73 casos de 74.
Este resultado permite contrastar la jerarquía y las estructuras al trasladar
la geometría a la pantalla principal. Queda pendiente el cotejo de autovías
y carreteras fuera de esa ventana.

La sonda de PC requiere Python 3.10+ y abre el SQLite reconstruido en modo
de solo lectura. Devuelve tamaños y recuentos. El rectángulo del ejemplo
corresponde a una zona pública de València.

```powershell
python tools/map-runtime/Inspect-NdsRouting.py RUTA_NHE19_SQLITE 629101684 629101685 --geometry --bounds -0.379 39.4745 -0.3755 39.478
```

La salida esperada contiene 2.870 y 3.019 intersecciones por tesela, 4.032
y 4.336 enlaces base, 2.955 y 2.557 puntos de forma, y `exact_matches: 108`.
El análisis pertenece al navegador
principal y la sonda queda fuera del paquete MGU. [Validación y alcance](MAP_RENDERING_QUALITY_TRACKER.md#calles-ausentes-de-la-capa-de-dibujo-en-ciutat-vella).

#### Nivel de un enlace en los cruces

En `libnav_ndslib.so` x86-64 de la MGU21, SHA-256
`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`,
la tabla virtual `0x9d3b48` identifica por RTTI a
`CRoadZLevelHandler`. Su constructor `0x194464` almacena el tipo de la
interfaz `0x51`. Los accesores `0x22c5c1` y `0x2384f7` comprueban
`eROAD_Z_LEVEL` con valor binario `0x85`. Para la codificación de
disco, el selector `0x25a342` lee ocho bits en `0x85`. La entrada
`0x0` llama al lector `0x240b46` para dos descriptores de posición.
Cada descriptor empieza con cuatro bits y el valor 15 da paso a
la forma extendida de ocho bits, con otros 16 si aparece 255.

El directorio de `guidanceAttributeLayer` presenta ese par de tipos
en bloques de entidad 2, que corresponde al enlace base. El grupo
disperso de modo 2 de `0x25db26` recorre los IDs hasta el último,
incluidos los huecos. Un registro activo empieza por `10` si hay un
valor y por `11` si sigue un contador de ocho bits. La alineación y
la lectura de la lista siguen `0x25d9fa` y `0x25d94e`. Se han
contrastado el pseudocódigo de Ghidra 12.1.4 y las instrucciones x86-64.

El miembro regional E19 contiene 9.484 capas de guiado de nivel 13. En
2.267 bloques de nivel se decodificaron 15.480 valores y todos enlazan
con un ID original de la propia tesela. Se obtuvieron 9.168 valores
`+8`, 5.077 valores `0` y 1.235 valores `−8` al leer el byte con signo.
Los cruces exactos confirmaron 224 pares de enlaces con dos niveles
distintos en un vértice interior, 192 de ellos sin marca de puente ni
túnel en ninguna de las dos vías. Se exigió que la intersección de las
polilíneas fuese un punto. Los valores ordenan los pasos en estas
muestras. Falta acreditar una unidad física para los valores.

```powershell
python tools/map-runtime/Inspect-NdsRouting.py RUTA_NHE19_SQLITE 629101684 629101683 629013572 --road-levels
```

La sonda abre la base en solo lectura. Comprueba ID, tamaño, posición
dentro de los vértices y niveles distintos en un vértice compartido.
Ese último contador incluye candidatos geométricos y requiere el
cotejo de intersección puntual para confirmar los pares. En estas
tres teselas devuelve 1, 2 y 2 vértices comunes con niveles distintos.
La salida contiene recuentos, sin coordenadas ni geometría. Se
compararon ocho cruces puntuales de Eivissa, la A-7 y València
con BMD. Para cada enlace se midió la separación máxima de la línea
BMD de la misma clase en cinco puntos entre 4 m antes y 4 m después
del cruce. En tres se encontraron ambas líneas con separaciones
máximas entre 0,25 y 2,25 m. En otros cuatro apareció solo una línea
dentro del margen de 5 m y en el último no apareció ninguna. El
ensayo compara con una sola línea BMD por enlace.

El lector de producción añade `routing-with-levels` con topología,
geometría, nombres y capa de guiado en la misma respuesta. En una
base sin la columna opcional devuelve igualmente las vías y los
nombres. El auxiliar solo propone cruces con dos enlaces de nivel
distinto, el mismo vértice interior y cuatro brazos que se alternan.
La visualización coteja ambos enlaces con las líneas visibles,
incluidas las partidas y el callejero adicional. Se contrasta la
clase, la proximidad de ambos brazos y el cruce geométrico de las
dos líneas que se van a dibujar. Coincidencias ambiguas o ausentes
conservan el trazado base. [Resultados visuales](MAP_RENDERING_QUALITY_TRACKER.md#orden-entre-vías-según-el-nivel-bmw).

#### Condiciones de vehículo en el índice local

El inspector puede contar los valores de la condición BMW de vehículo
y comprobar los enlaces locales a los que pertenecen. Se usa solo con
la copia SQLite del PC. Devuelve identificadores de tesela y recuentos,
sin publicar coordenadas de los enlaces.

```powershell
python tools/map-runtime/Inspect-NdsRouting.py RUTA_NHE19_SQLITE 539533992 539535388 539644451 --vehicle-conditions
```

[Cotejo de condiciones y clases de vía](MAP_RENDERING_QUALITY_TRACKER.md#condiciones-de-vehículos-y-clasificación-de-caminos).

#### Cruces con un nivel indicado por intervalo

Se cotejaron 1.696 registros con posiciones inicial y final
distintas en enlaces con los dos extremos locales y geometría
completa. En 1.680 registros los dos índices pertenecen a los
vértices reconstruidos. Dieciséis quedan fuera. El lector conserva
los intervalos con inicio y fin dentro del enlace y descarta las
posiciones restantes sin ajustarlas al extremo más cercano.

El cotejo independiente de las polilíneas obtuvo 279 cruces con
niveles distintos y al menos un intervalo. En 211 los dos enlaces
figuran como superficie. El auxiliar ordena los segmentos candidatos
por la longitud geográfica de su extremo occidental y exige un nivel
conocido para cada vía en el punto de cruce. Ese nivel puede proceder
de un intervalo o de un vértice. Se descartan los extremos de enlace,
los valores que se contradicen y los contactos sin cuatro brazos
alternados. La superposición con las líneas visibles sigue
validándose antes de dibujar.

Los intervalos dan orden relativo en el cruce. Las entradas y
salidas se colocan en la unión de las líneas BMW con marca de
túnel y sus continuaciones de superficie verificadas. Esa posición
corresponde a la transición del mapa. La posición física de la
obra requiere otra comprobación.
[Escenas y coste local](MAP_RENDERING_QUALITY_TRACKER.md#niveles-bmw-por-intervalo).

#### Nombres y escudos de los enlaces base

En el mismo `libnav_ndslib.so`, la entrada 27 de la tabla de saltos de
`0x28eb4f` llega a `0x28f604` y consulta `nameAttributeLayer` de
`routingAuxTileTable`. El pseudocódigo de Ghidra en `0x25e1bc` y `0x25df8c`
muestra la lista opcional de teselas vecinas y el directorio de bloques
con desplazamientos absolutos en bytes. El selector `0x241814` lee 15 bits
para la entidad enlace base (`target = 2`, caso `0x241879`). `0x25d750` y
`0x25d802` distinguen las entradas directas de las listas compactas; los
identificadores de una lista se leen sin relleno entre ellos.

En Europe JOY E19, `0x96` refiere a nombres y `0x90` a escudos. En las formas
verificadas pueden compartir bloque con `0x99` sin campos adicionales.
Las referencias de enlace se resuelven por su identificador de 15 bits antes
de seleccionar el ordinal de geometría. El índice `crossroadFtsTable`
confirma 6.959 de 6.965 comprobaciones nominales en cruces de las dos teselas
de València. En la tesela este, los diez cruces que publican el escudo de la
muestra coinciden con la referencia leída. Una tercera tesela de E19 conserva
las mismas formas de bloque. La aplicación ignora entidades y atributos
que estas comprobaciones todavía no cubren. Las referencias con valores
incompatibles se quedan sin rótulo y un bloque opcional truncado conserva
la geometría.

#### Fragmentos que atraviesan teselas

El pseudocódigo de `0x2504b0` llega a `0x24fbee` tras leer la geometría
ordinaria. `0x24faac` lee la geometría dividida. `0x248b32` elige entre un
índice de paleta y atributos de 24 bits en línea. `0x240a46`, `0x2640aa` y
`0x24f338` leen el número de puntos, las coordenadas iniciales con signo y
los deltas. `0x2489b6` y `0x248940` leen el identificador de 15 bits en la
tesela propietaria, con índice de vecina opcional. Se comprobó la anchura
de 13 bits para el primer vértice contra tres teselas reales. Las demás
anchuras ensayadas no recorren los registros completos.

Cada fragmento conserva la polilínea hasta el límite de su propia tesela.
Los 380 y 448 vértices leídos en València quedan dentro de ±2.048 unidades
respecto del origen. En la frontera común hay 49 coordenadas distintas y
coinciden exactamente a ambos lados. En 185 fragmentos con enlace en la
propia tesela, de tres muestras, coinciden todos los atributos contrastados
con el enlace del que proceden. El navegador pinta cada fragmento en la
tesela que lo contiene. Los 219 fragmentos externos de esas tres muestras
identifican su tesela propietaria con un índice desde cero en el grupo
`0x001` de la topología. El grupo comienza por el número de entradas
`var15`, seguido por los identificadores de tesela de 32 bits. Se verificó
el atributo completo de 24 bits de cada referencia contra el enlace
de la tesela propietaria. El índice iniciado en uno dio solo 12 coincidencias.

El trabajador resuelve las referencias en `nameAttributeLayer` de la
tesela propietaria y lee los textos desde `namedObjectTable` del mismo
miembro. La consulta opcional acotada se emite después de la geometría.
El nombre y escudo conservan su identificador incluso si pasan de un
fragmento al siguiente. Si la tesela propietaria no existe en ese miembro,
queda el dibujo disponible y el nombre pendiente. Falta validar la
resolución entre miembros cartográficos distintos.

### Aplicación al cuadro

- **Marcha libre.** Con una muestra completa de Basic Map Display, aislar una tesela de nivel de zoom bajo, validar su geometría y comparar sus carreteras y superficies con el mapa original de esa zona. Solo con esa prueba tiene sentido un lector por ventana y nivel, con E/S en un auxiliar, caché acotada y una paleta propia. La posición GPS normalizada ya llega al cuadro.
- **Guiado BMW.** La cartografía local puede ser el fondo de la geometría que publica el servicio de guiado BMW. Hay que validar el origen y conservar las paradas y el tramo recorrido de la misma sesión antes de presentar la vista completa.
- **Guiado Android Auto.** Usar la cartografía BMW como fondo no proporciona el itinerario elegido en el teléfono. Para superponer esa misma ruta hace falta una fuente validada de AA con geometría y paradas. Si solo existe un vídeo secundario, sus píxeles siguen siendo un mapa distinto y su encuadre lo decide la app del teléfono.

El [inspector de páginas NDS](tools/map-runtime/Inspect-Nds.py) usa Python 3.14, abre una copia local en solo lectura y valida en memoria hasta 512 páginas. Imprime nombres y recuentos de tablas, sin exportar teselas ni copiar mapas. Comprobados dos catálogos, diez miembros regionales con CRC válido y el rechazo de un catálogo truncado. Para el siguiente ensayo hace falta una copia íntegra de un miembro que contenga `bmdTileTable` y su patrón asociado. Esta investigación solo utilizó archivos ya guardados en el PC.

### Continuación · marcha libre y zoom por velocidad

El perfil del cuadro original es `1200 / THEME_EGO_MAP_IC_EXT`, con archivos distintos `Bmd3_Guid_EGO_Map_IC_2D.xar` y `Bmd3_Guid_EGO_Map_IC_3D.xar`. En el `NavigationBasic` extraído de esta unidad (SHA-256 `6c58158c13a7d6fe641319a46550b29553209c03572b7c45a52c1be12c8490f5`), la referencia `0x180e03c` carga `map-speed-autozoom-mode` y llama al lector `0x180df88`. Esto identifica una opción de autozoom en el motor original. El perfil efectivo, la curva de velocidad y sus unidades siguen sin observarse en vivo. En el ensayo anterior se verificó que el binario que incluye el objeto 15 sí recibió `SHOW`. La captura de su superficie fue negra en los 485.784 píxeles. La variante posterior con INITIALIZATION y su confirmación por evento está pendiente de probar con imagen.

El mapa de prueba del cuadro reproduce `CockpitFreeMapZoom` de CarLauncher `788be1ca`. Interpola entre 10, 35, 70, 100 y 130 km/h con zoom 16,5, 13,5, 12,6, 11,9 y 11,1. Limita la variación a 0,3 niveles/s, ignora cambios inferiores a 0,08 y exige cuatro segundos para acercarse. Una lectura de velocidad ausente conserva el zoom y cancela la espera de acercamiento. Desde 0.2.42 se dibuja el valor fraccionario de la cámara, sin redondearlo a décimas. El marcador reproduce los cuatro vértices, el tamaño y los colores de `ic_cockpit_vehicle.xml` y sus recursos. La cartografía que acompaña al marcador en el paquete sigue siendo sintética.

La copia parcial del ZIP de JOY conserva páginas completas de siete miembros NHE mayores que no pasaron el control integral. En el prefijo de `NHE86EI9.NDS`, con 3.766 páginas declaradas, se validó la página lógica 120 contra el índice. Contiene las referencias de estadísticas a `bmdTileTable`, `bmdTilePatternTable` y `routingTileTable`. Su SHA-256 descodificado es `4468494af3c886f79da235c79979fae18dec2dfa257ce8886d7adda1d01d2979`. La página 1, que contiene o enlaza el catálogo SQLite, está fuera del fragmento. Los otros seis prefijos con estas referencias también carecen de su página 1. Los nombres de las tablas permiten localizar el miembro adecuado. Sus recuentos no sustituyen una tesela con geometría verificable.

```powershell
python tools/map-runtime/Inspect-Nds.py RUTA_NHE_LOCAL --page 120
node --test emulator/split/cockpit-free-map.test.js
```

La siguiente prueba requiere una copia NHE íntegra del i4 o de una actualización BMW compatible. Con ella se comparará una ventana a poco zoom con el mapa original de la misma zona. Si se ensaya el renderizador original, primero hace falta un control positivo de la captura de una superficie BMW conocida con el mismo método. No se conectó el i4 en esta fase. [Cabecera y tabla de esquema de SQLite](https://www.sqlite.org/fileformat2.html) · [Actualización manual desde BMW](https://bmw-digital.my.site.com/bmwspain/s/article/Gu%C3%ADa-BMW-How-To-Actualizaci%C3%B3n-de-mapas-Actualizaci%C3%B3n-manual-de-mapas-Download-Manager-DLM20-Guardar-mapa-en-memoria-USB-PvKNz)

### Teselas consultadas para el candidato de 0.2.28

La página raíz 37 del fragmento `NHEA2EI9.NDS` llevó a 199 páginas hoja completas. Contienen 3.776 registros SQLite de siete campos con cuerpo BMD y claves de tesela coherentes. Entre ellos hay 662 teselas de nivel 11 y 3.009 de nivel 15. El identificador de nivel 15 `2208552272` da una esquina suroeste WGS84 de 25,29052734° E y 41,484375° N, con lado de 0,00549316°. La muestra cubre Bulgaria. Se contrastaron además las filas de patrones de la página 41 con los recuentos de estadísticas del índice en los siete miembros parciales.

El análisis de la biblioteca original sigue la lectura de la tesela hasta el despachador BMD en `0x2e314c` y `0x25e36c`. También identifica conversiones de coordenadas de la salida de línea. La relación entre los campos binarios de la tesela, las clases de vía y sus polilíneas sigue pendiente de validar. La versión de prueba separa esta evidencia de la geometría sintética que usa para verificar solo la presentación en la unidad. [Empaquetado de identificadores NDS](https://nds.live/specs/tiling-and-coordinates)

### Ferris de la cartografía local

En `bmdTileTable` del miembro `NHE19EI9.NDS` de Europe JOY 2026-4, las
líneas del grupo BMD `0x20`, tipo `1`, llevan el atributo de 17 bits
tanto en línea como en paleta. Cuando `atributo & 0x1fff` vale `0x01c0`
se ha comprobado que esas líneas corresponden a travesías. Las fichas de
`routingTileTable` de Dénia mantienen ese valor aunque subdividan la
misma geometría en más enlaces. El navegador principal dibuja la fuente
BMD y excluye esos enlaces del suplemento de carreteras y cruces.

Las teselas existentes de niveles 9 y 11 con cabecera `0x4a` y solo
travesías se reconocen como agua abierta. La tesela de nivel 9 aporta
superficie y las líneas se seleccionan desde el nivel 11. Las costas
mixtas siguen delimitadas por las máscaras BMD `0x9f`. Se mantiene el
tratamiento de las teselas ausentes. [Muestras y contraste geográfico](MAP_RENDERING_QUALITY_TRACKER.md#travesías-de-ferri-y-mar-abierto).

### Cartografía de fondo de un itinerario largo

El mapa principal acepta encuadres de itinerario desde zoom 7. En
escalas inferiores a 10 lee BMD de nivel 7 y cubre los huecos con
nivel 9 donde exista. Dibuja las superficies BMW verificadas sobre
fondo neutro en zonas de cobertura incompleta. Esta selección usa el
lector del mapa base y es independiente de la obtención de la
geometría de itinerario. [Ensayo de la vista regional](MAP_RENDERING_QUALITY_TRACKER.md#cartografía-regional-en-itinerarios-largos).

## Qué falta para usar el mapa original

### Cotejo local de tráfico con la ruta

`node tools/Verificar-TraficoRuta.js RUTA_CAPTURA_JSON` compara una toma
privada del guiado con la geometría que utiliza el mapa principal. El JSON
contiene `before` y `after` con `routeIdentifier`, `generation`,
`encodedRoute`, `finalDestination` y la respuesta `query` de
`GuidanceEventList.queryContent`. `generation` es un contador del registro
de la toma que cambia al recibir `activeRouteChanged`, aunque BMW conserve
el mismo identificador. Se conservan ambas exportaciones y consultas. Cada
entrada de `anchors` aporta el `uid` del intervalo y los objetos
`MapElementActiveRoute` de sus extremos visuales `start` y `end`, recogidos
en orden de circulación en el mapa original. Los `uid` de 64 bits se
guardan como texto decimal si exceden el entero seguro de JavaScript.

La respuesta contiene diferencias en metros y las interpretaciones
compatibles con todos los intervalos de la toma. El umbral inicial de
12 m es de la comprobación, no una unidad o tolerancia del protocolo
BMW. Se puede pasar otro valor como segundo argumento. Si coinciden
distancia a la siguiente parada y distancia al destino final, la salida
conserva ambas hipótesis y el comando devuelve código 1. Para distinguirlas
hace falta un flujo con una parada intermedia por delante. El contraste
se repite tras recalcular y con una incidencia BMW visible. La toma se
guarda fuera del repositorio. Falta realizarla en el i4 antes de conectar
una capa de tráfico al dibujante.

#### Capturas del visualizador de tráfico

El mismo verificador admite el objeto `TrafficWidget` si la captura
declara `source` con ese valor. En `before` y `after`, sustituir `query`
por la respuesta completa `trafficLineForActiveGuidedRoute`. Usar
`itemIndex` en vez de `uid` para seleccionar el flujo dentro de `items`
en ambas lecturas. El rango debe mantener sus valores en ambas tomas.
El coche debe estar parado. Los dos objetos `MapElementActiveRoute`
de los extremos deben aportar `distanceCCPToFinalDestination` además
de su distancia al destino. Conservar la identidad y generación de
la ruta antes y después.

Se comparan las diferencias de ambos extremos con respecto al coche
en cada sistema de referencia. El verificador devuelve los errores
de las dos orientaciones posibles y rechaza los intervalos si la
posición o el horizonte varían más que la tolerancia. La longitud y
la distancia restante se comprueban también contra la polilínea.
Las hipótesis conservan su independencia de `GuidanceEventList`.
La captura de ensayo usa geometría BMW y valores de flujo
construidos. Queda contrastar una incidencia visible del mismo
guiado con ambos extremos y repetir con parada y tras recalcular.
El resultado se guarda en el PC sin publicar la captura.

### Muestras íntegras del i4 · 03-12-2026

Por ENET y SSH de solo lectura se identificó la base activa `AMD_ECE_101072139_3_00`. Se copiaron localmente los dos miembros NHE más pequeños. Su SHA-256 coincide con el calculado en el i4. Las copias y el pseudocódigo de análisis se conservan fuera del repositorio.

| Miembro | Tamaño | Páginas SQLite | Filas BMD | Filas de enrutamiento |
| --- | ---: | ---: | ---: | ---: |
| `NHE35BC5.NDS` | 1.966.080 bytes | 190 | 167 | 369 |
| `NHEAABC5.NDS` | 3.932.160 bytes | 248 | 130 | 114 |

El inspector `python tools/map-runtime/Inspect-Nds.py <muestra>` reconstruye ambas bases y devuelve `quick_check=ok`. Los 297 BLOB de `bmdTileTable.ndsData` tienen el índice esperado, con 294 entradas con contenido y tres vacías. La rutina `0x247ac0` de la biblioteca original lee siete bits de presencia y los desplazamientos de 32 bits de cada grupo en el orden `40, 08, 20, 04, 10, 02, 01` hexadecimal. Se contrastó con Ghidra 12.1.4, las instrucciones del ELF y la longitud de cada BLOB. La ruta `0x24ff70` del grupo `20` lee un vector de referencias de 17 bits antes de las colecciones de dibujo. Falta resolver esas referencias y validar un tramo completo contra el mapa original antes de conectarlo al cuadro.

En la prueba local, el decodificador de líneas consumió los 77 grupos `20` completos con su relleno. Recuperó 7.221 polilíneas (26.150 vértices) de la primera muestra y 16.557 (59.671 vértices) de la segunda. Las coordenadas iniciales usan 13 bits con signo y los desplazamientos encadenados tienen ancho variable. Todas las coordenadas resultantes quedaron en el intervalo local de −2.048 a 2.048. Al desintercalar los identificadores NDS y aplicar la escala de tesela se pudo dibujar la muestra de Malta en el compositor del cuadro en el PC. [Identificadores y coordenadas NDS](https://nds.live/specs/tiling-and-coordinates)

La prueba acredita la geometría de líneas de esas dos muestras. Sigue pendiente leer y seleccionar con un coste acotado las teselas de la zona real del coche, clasificar las líneas y comprobar el dibujo con el navegador original en el i4. Las bases cartográficas, el prototipo privado y su salida no forman parte del ZIP.

### Mapa de marcha libre por GPS en 0.2.44

Se localizaron en `libnav_ndslib.so` las consultas de BMW a `tileContentIndexTable`, `urBuildingBlockVersionTable`, `bBlockCompVersionTable` y `bmdTileTable`. El lector de BMW primero encuentra las regiones que pueden cubrir la tesela y después consulta su BMD. `NavigationBasic` también contiene `CPrefetchAreaJob` y parámetros de distancia y radio para datos de **routing**. Esos parámetros no acreditan el margen exacto de precarga de la vista original.

BMWLauncher aplica esos índices a la ventana de marcha libre. Acota el margen y el desplazamiento adelantado por el movimiento, da prioridad a las teselas visibles y conserva el solape mientras llega la cobertura nueva. Puede pedir niveles NDS 11, 13 o 15 y probar un nivel inferior si una tesela no contiene líneas útiles. Solo lee archivos regionales de la base BMW activa. La caché es volátil y el proceso se cancela al aparcar el widget. Si no hay cartografía, el diagnóstico indica indisponibilidad y el cuadro conserva las lecturas. Una pérdida breve de GPS conserva la última posición durante 12 segundos como máximo.

El auxiliar consulta SQLite por páginas ZV-zstd. Pasó en Windows la comparación byte a byte de los 294 BLOB originales. El ejecutable Linux, con GLIBC hasta 2.14, leyó el índice de ensayo y una tesela genuina en QEMU. En Node 8.16.2 se compuso la imagen con ambas regiones y se simuló movimiento y cruce de límite de tesela. El índice de ensayo se creó a partir de las coordenadas de las muestras y el esquema obtenido del binario. Falta validar en la unidad el índice activo, sus rutas y las variantes de datos de cada región. La primera versión dibuja geometría de líneas con una paleta neutra. [Formato de IDs NDS](https://nds.live/specs/tiling-and-coordinates) · [SQLite VFS](https://www.sqlite.org/c3ref/io_methods.html)

BMW publica su cartografía mediante escenas RAMSES. `MapCoreContent` expone contenidos especializados, no un servidor general de teselas; `MapApiLinksSD` expone topología, no el mapa completo con geometría y etiquetas. Una escena RAMSES tampoco equivale a teselas que podamos recolorear: el cliente propietario construye la escena. [Modelo de RAMSES](https://ramses-sdk.readthedocs.io/en/latest/core.html).

Por debajo se ha localizado `org.genivi.navigation.mapviewercontrolext.MapViewerControlExt:v30_11`, con creación de instancias y salidas IVI/RAMSES. El NavController del i4 depende de `liborg.genivi.navigation.proxy.someip.so.3.1.12-21.47`. **Proxy y stub 21.47 se recuperaron de la unidad el 13-11-2026**, junto con GeniviAdapter, motores y estilos. La copia `19.48` del PSdZData, con `MapViewerControlExt:v26_1`, no se utiliza como sustituta de la revisión actual.

La falta de binarios ya no bloquea el análisis. La prueba temporal autorizada del 13-11-2026 consiguió crear vistas y registrar superficies propias de NavigationBasic, pero no obtener fotogramas. Quedan por verificar activación del renderizado, ciclo de vida completo, entrada y composición con imagen. No se promete mapa BMW integrado, colores propios para sus calles ni funcionamiento offline con sus datos.

## Investigación de las dos pantallas · 13-11-2026

La primera fase usó únicamente extracciones previas porque ENET no respondía. En la sesión posterior se comprobó que la ruta automática del PC elegía Npcap; vinculando los sockets a Ethernet respondió el gateway, sin alterar rutas ni adaptadores globales. Se habilitó SSH con autorización explícita y sin ejecutar la rama de reinicio de la herramienta. Se reconfirmaron SWFL `036.010.004`, Node `8.16.2` y x86-64. El usuario pidió después mantener SSH habilitado hasta que avise; no cerrar automáticamente al terminar una descarga. Las operaciones de investigación siguen siendo de lectura, sin instalar ni reiniciar.

- **Central:** Hmi8 contiene `CDevNaviMap::allocateMap` (0x54dad30), accesos MAIN/SPLIT/PREVIEW/PAD y `CDevNaviMapBase::setInstance` (0x5756de0). `CNaviMapSizeHelper::setTextureRectangle` (0x572b680) calcula relaciones X/Y y configura el modelo gráfico. El catálogo MapControl ofrece viewport, escala, posición, tipo, habilitación y gestos. Es control de instancias BMW existentes, no una factoría privada OAP; no se reutiliza MAIN para ocuparlo.
- **Motor:** NavController contiene `MapInstance`, `MapStyles`, `MapGeniviAdapter::createMapViewInstance(size, renderSink, dpi, callback)`, `releaseMapViewInstance`, `setMapViewTheme(instance, style)` y `setStyleVariant(instance, drawingElements, properties)`. Los destinos internos incluyen IVI, RAMSES y Stream. Las firmas RTTI/cadenas prueban la existencia de esas rutas, no sus IDs SOME/IP, permisos ni valores admitidos.
- **Estilo:** aparecen `generalStyleVariants`, `annotationStyleVariants`, `annotationStyleProperties`, modo día/noche, foco, HAD e indoor. En la interfaz OAP, MapAppearance contiene interruptores (POI, landmarks, tráfico, satélite…), no colores RGB. `standardColorSetOn` es global; no se escribe para intentar recolorear una vista propia. La existencia de `StyleProperty` no prueba que acepte una paleta arbitraria para agua, vías y vegetación.
- **Cuadro:** hay `GuidingDispatcher::createInstance(GuidingInstance, Ramses/Stream, size, callback)`, `createGuidanceViewInstanceAsync` y opciones de cruces/visualización en Kombi. Esto permite distinguir contenido de guiado del mapa MAIN. **No se ha trazado el mapa completo del cuadro hasta su proceso/escena final**: no demuestra que comparta MapViewer ni que use otro renderer. La diferencia visual observada por el usuario sigue siendo evidencia del coche, no un perfil identificado por esta investigación.
- **Geometría alternativa local:** MapCoreContent crea gráficos especializados (CTT, POI de tenant, city/highway, SAPA, país); sus render sinks RAMSES llevan applicationId/sceneId UInt64. MapApiLinksSD solo anuncia eventos de enlaces/nodos/regiones, proyección, atributos y posición MPP; no ofrece consulta de un viewport arbitrario con polígonos de suelo/agua, etiquetas y POI completos. No basta para afirmar que podemos reconstruir toda la cartografía.

Por tanto, la prioridad sigue siendo una **instancia propia de MapViewer**, con perfil/paleta comprobados y composición independiente. No se ha seleccionado la vía 2 ni se ha declarado integrada la vía 3. [RAMSES: escenas, displays y buffers offscreen](https://ramses-sdk.readthedocs.io/en/latest/core.html), [referencias entre escenas](https://bmwcarit.github.io/ramses/SceneReferencing.html). Estas API generales no acreditan la revisión ni el renderer instalado de BMW.

### Componentes recuperados y contratos pendientes

Copia privada fuera del repositorio: `D:/Usuarios/javie/BMW/MGU21-20261113-mapas-video`. Contiene 259 ficheros (158.354.603 bytes), inventariados en `files-sha256.json`. Se transmitieron con tar por stdout de SSH, sin temporales remotos. Se comprobaron contra hashes calculados en la MGU los dos binarios GENIVI principales, GeniviAdapter, NavigationBasic y el mapeo de estilos. Un primer tar de estilos señaló una biblioteca RAMSES cuyo nombre no existía; los miembros presentes se verificaron y las bibliotecas reales se recuperaron en un tar posterior. No se presenta ese primer comando como una copia completa sin errores.

| Componente | Evidencia |
| --- | --- |
| Proxy GENIVI 21.47 | SHA-256 `e6d41bd2a16bc7b24328c80a081ca69c67bc34146d3febeb6937d5037d5ae943`; RTTI/cadenas confirman MapViewerControlExt v30_11, Dimension v9 y DisplayDPI/RenderSink v28 |
| Stub GENIVI 21.47 | SHA-256 `680fcc7c6502111e52adec1dba9fb549c3a58ff9e68e9c648eafe5506830fc90` |
| GeniviAdapter | SHA-256 `ab56e8f82711586aee837ad044413965debc212143d34ff1944db8042ac6e3a9`; proceso vivo con UID 6055, carga proxy/stub 21.47; contiene el servidor MapViewerControlExt y sus respuestas de creación/estilo |
| NavigationBasic / NavigationFully | Ambos procesos vivos, UID 6058, RAMSES 27.0; NavigationBasic contiene mensajes internos MapViewer y construcción de cliente/renderer RAMSES. Aún falta trazar una instancia concreta hasta la pantalla |
| RAMSES | Bibliotecas 19.0 y 27.0 copiadas; procesos de navegación y Hmi8 observados con 27.0. Copiados proxy/stub ramsesservice 42.2.3 |
| Configuración | HBGeniviAdapter/NVNavigation/navcontroller, navcore, coding efectivo, commonapi y vsomeip; solo lectura, sin arrancar servicios |
| Cartografía | `nav_db.ini` apunta al conjunto local `AMD_ECE_101072139_3_00`. Solo se copió ROOT.NDS (65.536 bytes), con cabecera ZV-zstd, para estudiar metadatos; no la base geográfica completa. El nombre comercial/año de mapa sigue sin verificarse |

Los recursos `mapStyleDB_ID8_BMW_ECE_204dpi` y `guidStyleDB_ID8_BMW_BMW-M_ECE_204dpi` confirman perfiles propios de central, cuadro y HUD. `style_uri_mapping.cfg` (SHA-256 `8f8061be03e2001099afa7260b2f5bf6f85c2d6369d5beddc418a8230c47293c`) mapea 1000/1010 a Full día/noche; 1180 a High Guiding IC y 1200 a EGO Map IC. Los temas Alternative 1040/1050 apuntan al mismo Full día/noche, por lo que no prueban una paleta distinta. Los perfiles Focus permiten Full/Default/Dynamic/Reduced. Esto acredita recursos disponibles, no cuál está seleccionado en ese instante en el cuadro.

DynamicStyleDB.sqlite contiene esquema 6.0, clientes GeniviAdapterStyleImport y GeniviParkingSpotsClient y tablas de colores/anchos de líneas y polígonos. Ambas tablas están vacías en la copia. La interfaz StyleImportControlExt existe, pero todavía no se ha demostrado que pueda cambiar los colores de la cartografía base por instancia; no se escribe la base ni se cambia el estilo global. El ejecutable cluster-controller no contiene las referencias MapViewer/RAMSES buscadas: su nombre por sí solo no acredita que dibuje el mapa del cuadro.

Con esa evidencia hay que validar acceso a imagen/textura, formatos, eventos de entrada y ciclo de vida completo. Crear instancias es una operación activa: el usuario autorizó expresamente el ensayo temporal descrito debajo, sin instalar una versión ni reiniciar. No se usa la biblioteca 19.48 de PSdZData como sustituta del protocolo 30.11 actual.

### Ensayo temporal con BMWLauncher y cockpit visibles

El usuario confirmó ambas vistas y coche parado. Se compiló una sonda C++14 aislada, x86-64 Linux, con avisos como errores, intérprete `/lib/ld-linux-x86-64.so.2`, dependencias y versiones de símbolos comprobadas. Fuente, ejecutable, scripts y capturas quedan en la carpeta privada, fuera del paquete. La configuración vSomeIP fue una copia temporal aplicada solo a ese proceso; no se alteró la configuración global.

- **Contratos observados:** MapViewerControlExt `FA94/1`, versión `30.11`; MapViewerControl `FA95/1`, versión `5.2`. `getSupportedMapViewThemes` (`FA95:40`) respondió con 43 temas. `getVersion` y getters de visibilidad agotaron el plazo: eso no demuestra falta de conectividad.
- **Creación:** `FA94:02` devolvió handles propios 53–59 para 1038 × 468 y 204 dpi. El cuerpo contiene propietario UInt32, dimensiones/dpi UInt16 y variante con longitud/tipo UInt32. Con la variante de 28 bytes del ensayo RAMSES→IVI se observaron superficies nuevas `1296125953`–`1296125955`, propiedad de NavigationBasic. Los IDs no estaban en la escena inicial. La salida IVI sencilla no apareció en `wayland-0`; el formateador de CMapCanvasSession en `0x818e02` fuerza los valores 0/1 a `wayland-1` en esa rama.
- **Composición:** una capa temporal propia se añadió a screen 4 y se limitó a la izquierda, dejando casita, DriveHub y energía accesibles. Las superficies anunciaron 1038 × 468, pero cero cuadros y formato predeterminado R_8. Las capturas siguen mostrando el OSM de la versión 0.2.10 instalada: **no son evidencia de mapa BMW**.
- **Visibilidad:** las funciones de nombres internos `0x109f4c0` y `0x10de6da` asocian VISIBLE a `0x43`, INVISIBLE a `0x44` y FROZEN a `0x45`. Enviar 67 por SOME/IP no produjo respuesta ni fotogramas. El valor 1 había recibido respuesta vacía. El análisis posterior confirmó que el puente CommonAPI entrega el enum sin remapeo y que el receptor solo acepta 67/68/69: el valor 1 era inválido. Una respuesta vacía no confirmaba un efecto gráfico.
- **Cierre:** se recibió respuesta de `FA95:03` al solicitar liberar cada handle. Algunas superficies persistieron, por lo que la respuesta no acredita por sí sola la destrucción inmediata del renderer. Se retiraron explícitamente solo las capas/superficies reservadas para la sonda. Comparación final: los mismos 40 objetos y las mismas propiedades de escena que antes, excluyendo contadores de fotogramas. Se borró el directorio temporal de la sonda. NavigationBasic y GeniviAdapter conservaron sus PID; no se reinició nada.
- **Cockpit:** el usuario confirmó que su mapa siguió igual durante el ensayo. No se enviaron setters a MAIN, a escenas existentes ni a mapas del cuadro. SSH se mantiene habilitado por su instrucción; ENET ya no se necesitaba para esta prueba de mapa al terminar.

Reproducción privada: `build-map-probe.ps1`, `read_mgu.py`, `map-probe-visible67.txt`, `trial-map58-late.txt`, `scene-comparison.json` y `trial-cleanup-final.txt`. No volver a ejecutar sin reservar IDs nuevos, verificar la escena y acotar cierre/tiempo. Antes de integrar un puente hay que conseguir fotogramas; no parchear el motor ni reutilizar una escena del cockpit.

### Continuación local tras desconectar ENET

NavigationBasic configura su renderer con una capa IVI cuyo ID coincide con el de la superficie. La captura del ensayo muestra esa capa nativa oculta, a 0×0, mientras la superficie estaba en otra capa añadida por la sonda. Es una hipótesis concreta para la siguiente prueba, todavía no la causa demostrada de cero fotogramas. También se confirmó que la conexión RAMSES se comparte y que el parser limita su identificador: no reiniciarla ni tratar un UInt64 arbitrario como conexión propia. [Direcciones, contraste con escena real y prueba preparada](MAPA-ENSAYO-LOCAL.md).

`tools/map-runtime/Diagnosticar-Escena-Mapa.js` analiza las capturas y genera un plan de IDs/visibilidad/cierre; no conecta al coche ni ejecuta órdenes. Se mantiene el estado de mapa no disponible hasta observar imagen y liberación propias, preservando el cockpit.

## Comprobación reproducible

Desde PowerShell en la raíz:

```powershell
node --test emulator/split/*.test.js
node tools/Verificar-Navegacion-MGU.js "$env:TEMP/bmw-mgu21-knob/someip-interfaces.json"
node tools/Previsualizar-Navegacion.js
```

La última orden no accede a red ni cachés externas. Genera nueve PNG de UI con datos simulados, incluidos estados de mapa no disponible diurno/nocturno. DriveHub y franja inferior se comparan por píxeles. No son capturas de cartografía BMW.

Faltan las pruebas offline solicitadas: zona nueva cubierta, versión/procedencia del mapa, búsqueda de dirección/POI/cargador, ruta/recálculo y ambas pantallas coexistentes. No se pueden ejecutar sin acceso y sin integrar la salida del motor. La aprobación de lectura no autoriza instalación, reinicio ni publicación.

La instalación de prueba debe comprobar: búsqueda con tildes, cero resultados, cargadores, detalle, guardar/reabrir favorito, calcular sin iniciar, recargas de una ruta larga, Iniciar, maniobras, vuelta a BMW Maps, ocultación de BMWLauncher y Finalizar. Repetir toque y mando con la captura de Hmi8 activa. Comprobar aparte conectividad online BMW y Uplink: que la Store tenga internet no garantiza ConnectedDrive.

## Estado del ensayo de cartografía local

Investigación local del 15-11-2026: el arranque original pasa por `INITIALIZATION` y espera el modo confirmado de su propia vista, además del ACK. Se ha preparado un ensayo aislado con lectura del evento, conservando opacidad cero y sin encadenar VISIBLE automáticamente. La cartografía aún no está validada: ni un ACK, ni el evento de modo, ni el contador IVI acreditan imagen. Contrato, hashes, pruebas y siguiente ensayo en [MAPA-ENSAYO-LOCAL.md](MAPA-ENSAYO-LOCAL.md#15-11-2026--fase-initialization-y-confirmación-de-modo-por-instancia).

## Reversión

Los cambios no parchean NavController ni el motor de mapa. Para volver, restaurar la app y el motor gráfico publicados anteriormente mediante una versión de paquete superior; conservar sus IDs y UUID. La función no modifica las preferencias globales de rutas y no se debe borrar una ruta activa como parte de la reversión. Los favoritos propios pueden conservarse. La prueba de esta versión no autoriza una conexión SSH o instalación automática.

## Envío desde My BMW y recálculo de paradas · 15-11-2026

- **Ruta observada.** Después del envío desde el móvil, `Guidance.allDestinationsInfo` mostraba un solo destino final, sin cargador. `Routing2.currentTrips` confirmó un único segmento `DESTINATION` en la ruta activa, asociada por sesión y handle. `Routing.routeSummary` la clasificó como `NORMAL`, con `eRoute=false`, `onlineRoute=false` e `importedRoute=false`. Esto describe la ruta que está guiando el i4. No se ha capturado el mensaje original procedente de My BMW. [Transferencia de eRoute en iDrive 8](https://faq.bmwusa.com/s/article/BMW-eDrive-Services-eRoute-Takeover-of-a-route-optimized-for-charging-from-the-My-BMW-App-OS-8-or-newer-O44CZ?language=en_US)
- **Activación autorizada.** `Routing2.eRoutesOn` estaba en `false`. Se escribió `true` una sola vez y el getter lo confirmó al instante, a los dos segundos y a los ocho segundos. Se conservó el guiado original, la identidad de ruta y su único destino. La preferencia del tramo ya era `eRoutesOn=true` con mínimos de carga y destino de 10 %. `Routing2.routeInfoUpdate` confirmó `EROUTE_STATUS=NO_EROUTE` y `CHARGING_INFO.chargeStatus.estimatedStateOfEnergy=0`. La consulta se retiró con `NO_ERROR`. Se dejó el ajuste general activado.
- **Disponibilidad de servicios.** `Configuration.features` devolvió `NOT_AVAILABLE` para `ONLINE_ROUTES`, `EROUTE_CSP` y `EROUTE_LBS`. `PrivacySettings.onlineRoutes` y `onlineNavigation` figuraban no disponibles. Estos estados no permiten atribuir por sí solos el resultado a RTTI ni confirman que se deba a una suscripción concreta.
- **Integración y aceptación.** BMW Maps conserva el cálculo y el guiado. En el código integrado, la previsión y las paradas se observan mediante `currentTrips` y `Routing2.routeInfoUpdate`, asociadas al itinerario vigente. Antes de dar por resuelto el requisito, calcular desde BMW Maps una ruta nueva fuera de autonomía, comprobar que el coche declara `EROUTE` e incluye una parada, y observar durante el guiado que actualiza el itinerario cuando cambia la previsión. Verificar por separado que puede adelantar o añadir una parada si falta energía y que puede posponerla o quitarla si aumenta el margen. Comparar las paradas de BMW Maps y BMWLauncher, conservando destinos manuales y la ruta activa al alternar vistas. No se conoce el umbral de BMW para esos cambios. También queda pendiente obtener imagen del mapa original en el panel izquierdo. [Planificación de carga en iDrive 8](https://faq.bmwusa.com/s/article/BMW-eDrive-Services-eRoute-OS8-Planning-criteria-k8GwW?language=en_US) · [Actualización de paradas durante el viaje](https://faq.bmwusa.com/s/article/BMW-eDrive-Services-eRoute-OS8-Consideration-of-available-charging-stations-SuSM9?language=en_US)

### Cálculo nativo en una sesión nueva · 15-11-2026

- **Ensayo ENET autorizado.** Se reutilizó solo el destino validado del guiado cuya previsión previa era 0 % y se creó una sesión propia de `Routing` para calcular desde la posición que conoce BMW. `Routing2.eRoutesOn` y las opciones de vehículo e itinerario estaban en `true`, con mínimos de 10 % en cargador y destino y sin preferencia exclusiva por BMW Charging. `createRoutingSession` y `calculateRoute` devolvieron `NO_ERROR`; el resultado fue `NORMAL`, `onlineRoute=false`, `eRoute=false` y `ROUTE_FULLY_AVAILABLE`. El itinerario calculado solo contenía el destino final. `Routing2.routeInfoUpdate` reportó `NO_EROUTE` y cero estaciones; la muestra de llegada del cálculo nuevo no contenía un porcentaje válido. Se retiraron la suscripción y la sesión propias con `NO_ERROR`. Se verificó la misma ruta guiada antes y después. Sin iniciar otro guiado, reiniciar ni modificar ajustes.
- **Disponibilidad en ejecución.** `Configuration.features` volvió a devolver `NOT_AVAILABLE` para `EROUTE_CSP`, `EROUTE_LBS` y `ONLINE_ROUTES`; la clave `E_ROUTE` no estaba en el mapa. `PrivacySettings.onlineRoutes` devolvió `available=false`, `enabled=true`, `confirmed=false`; `onlineNavigation` devolvió los tres valores en `false`. `navcontroller.service` y `telematics-platform.service` estaban en ejecución. Esto acota el bloqueo a la disponibilidad del cálculo optimizado aunque el ajuste y las preferencias de la ruta estén activos. El éxito de la ruta normal indica que el cálculo local del itinerario final funciona.
- **Contraste del firmware.** El pseudocódigo focalizado con Ghidra 12.1.4 y los xrefs ELF de NavController (`f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`) muestran que `ERoutingProvisioningTypes::parseProvisioning` (`0x261ef80`) exige `e_route_ms.enabled` y `e_route_ms.allowed` para habilitar su configuración de servicio. `OnlineRoutingProvisioningObserver` (`0x1b02970`) combina por separado `routing_online.enabled` y `routing_online.allowed`. La rama `0x1960a60` de `StopProposalERouteLogic.cpp` registra una advertencia de autonomía cuando eRoute está deshabilitado. Estas son rutas estáticas. La lectura directa de los indicadores individuales con el getter de provisión respondió `INVALID_EXPRESSION`; el diario no mostró el motivo de un rechazo del backend. La causa de la indisponibilidad aún no distingue provisión, contrato y conectividad del servicio. [Condiciones de planificación de BMW España](https://www.bmw.es/es/electric-cars/public-charging.html)

### Provisión eRoute y enlace de datos · 15-11-2026

- **Bloqueo confirmado.** La lectura ENET de `Provisioning.getValue` (servicio 45152, instancia 1, método 7) devolvió `NO_ERROR` para las secciones `e_route_ms`, `routing_online` y `ev_settings`. Sus elementos `e_route_ms`, `routing_online`, `e_route` y `smart_charge_planner` tenían `enabled=false` y `allowed=false`. Se examinaron en la propia MGU y solo se extrajeron esos valores. El ejecutable `/usr/bin/Telematics` (`d6eac490811e1179a024f7d4a4ccbeccf537b350cf47a7183b5f197bc4d3964f`) incluye consultas de sección bajo `/data/`, lo que permitió corregir el sondeo anterior. REA identificó el ELF y la gramática se contrastó en sus cadenas estáticas.
- **Origen y respaldo.** El proveedor declara origen `OTA`. `ProvSigned.xml` y `ProvBackUp.xml` contienen elementos de firma XML y los mismos cuatro pares de indicadores desactivados, con mtime 15-11-2026 10:13 UTC, coherente con `lastTimestamp=11:13` en el i4. No se exportaron los XML completos ni se verificó criptográficamente la firma. Restaurar el respaldo observado mantendría bloqueada la función.
- **Conexión.** `ACM.dataConnectionStatus` devolvió `BMW`, `CONNECTED`, `LTE`; `ConnTeleSync.registerState` devolvió `ROAMING`. Esto acredita enlace de datos celular durante la prueba. Los diarios consultados no aportaron respuesta del endpoint eRoute para comprobar una sesión específica. El ajuste de iDrive ya estaba activado y el motor recibe una provisión con el servicio deshabilitado, suficiente para explicar este `NO_EROUTE`. El motivo por el que BMW suministró esos indicadores queda pendiente.
- **Recuperación sin compra.** No se encontró una vía local verificada para restablecer la función con las copias observadas. El refresco probado anteriormente dejó cargado este estado OTA. Si BMW confirma que eRoute corresponde al vehículo por equipamiento o a un servicio ya vigente, hace falta que revise y, si procede, corrija su provisión. Sin compras, cambios de ajustes, reinicios ni modificaciones de los XML en este diagnóstico. [Soporte BMW ConnectedDrive](https://www.bmw.es/es/more-bmw/atencion-al-cliente.html)

### Simulación de una activación OTA aceptada

Se ejecutaron en Unicorn 2.1.4 las rutinas x86-64 originales `ERoutingProvisioningTypes::parseProvisioning` (`0x261ef80`) y `OnlineRoutingProvisioningObserver` (`0x1b02970`) del NavController del i4, con el SHA-256 indicado arriba. Se suministraron secciones XML sintéticas mediante adaptadores para las dependencias del parser, asignación de cadenas, curvas de carga y registro. La entrada emula una sección entregada a NavController tras el procesamiento OTA. No se ejecutaron el transporte OTA, el validador de firma ni las peticiones al backend. Sin conexión al i4 ni uso de datos reales de proveedor.

- **15 casos ejecutados con aserciones correctas.** El estado de partida, cada indicador activado por separado, el indicador `allowed` ausente, la entrega marcada inválida y la sección incorrecta dejaron la función desactivada. Con sección válida y ambos indicadores en `true`, las dos rutinas registraron su configuración como habilitada. La de eRoute leyó la dirección del servicio, parámetros de carga y tiempos de respuesta.
- **Límite de la activación.** Con ambos indicadores en `true` y sin dirección de servicio, el parser de eRoute también marcó la configuración como habilitada y conservó la dirección vacía. El análisis independiente con Ghidra y xrefs ELF localizó `fromOnlineBeERoute` (`0xa91050`), que trata el error de respuesta del backend, y el manejo de rutas sin estaciones en `ERouteCSHandler` (`0xac2f70`). La simulación demuestra que la provisión adecuada quita el bloqueo observado en el i4. La prueba real pendiente es recibir una provisión válida de BMW y obtener una ruta con parada para un destino fuera de autonomía.

### Firma OTA y alcance de ISTA

- **Provisión OTA.** En el ELF `Telematics` citado arriba, el manejador del archivo temporal OTA (`0x330540`) llama a `setProvisioning` (`0x328fc0`) con origen OTA. Esa rama llega a `validateProvSignature` (`0x31fed0`) y al verificador de XML firmado. El firmware comprueba la firma, el certificado y la fecha de firma. Cambiar los indicadores o introducir una caducidad en el XML produciría datos distintos de los que cubre la firma. Las comprobaciones de fecha del verificador corresponden a la firma y al certificado. BMW Ibérica documenta el envío del archivo de habilitación al vehículo mediante la conexión de datos. [Condiciones ConnectedDrive, §5.4](https://www.bmw.es/content/dam/bmw/marketES/bmw_es/footer/Terminos-y-condiciones-BMW-ConnectedDrive_2023.07_Final.pdf#page=5)
- **Diagnóstico local.** NavController tiene una entrada de depuración DLT para eRoute (`0xa69150`) que recibe un booleano. Esa entrada carece de parámetros de firma y vigencia. El proveedor también distingue la entrada de diagnóstico de la ruta OTA. En el análisis estático se observa una rama que ignora una solicitud DIAG en una combinación concreta de estado y enlace conectado. Estas interfaces no acreditan que se pueda obtener una provisión temporal ni que el backend acepte el servicio tras un cambio local. No se ejecutaron en el i4.
- **ISTA y Dealer Cockpit.** El procedimiento de BMW para RTTI pide comprobar el ajuste de tráfico y una suscripción válida en ConnectedDrive Dealer Cockpit, actualizar los servicios en iDrive y repetir la prueba. ISTA interviene en diagnóstico y reparación. BMW también documentó una campaña donde ISTA corregía un fallo de instalación de mapas OTA en determinados i4 G26. La instalación de mapas por USB tiene su propia habilitación y código válido. La documentación consultada no muestra una función de ISTA para dar de alta durante 24 horas eRoute, RTTI, TCI o las actualizaciones OTA de mapas. Los requisitos de BMW para el guiado conectado incluyen RTTI activo en determinadas configuraciones. Falta verificar con BMW si ese derecho habilita eRoute en este bastidor. [Boletín BMW sobre RTTI](https://static.nhtsa.gov/odi/tsbs/2019/MC-10161578-9999.pdf#page=3) · [Campaña de mapas G26](https://static.nhtsa.gov/odi/tsbs/2023/MC-10247570-0001.pdf) · [Condiciones de BMW Maps](https://www.bmw.es/content/dam/bmw/marketES/bmw_es/footer/Terminos-y-condiciones-BMW-ConnectedDrive_2023.07_Final.pdf#page=45)
- **ISTA instalado.** En la base de datos en inglés de ISTA 4.57.30, consultada en modo inmutable, `Online service update` (`2000091600345204`) solicita a las unidades telemática y principal actualizar los servicios por red móvil. El plan también describe una rama de descarga desde el servidor ConnectedDrive mediante el equipo de diagnosis. `Online service check` (`2000091760972104`) exige un contrato válido, deriva la consulta por bastidor a Dealer Cockpit y contrasta la SIM con el backend. El refresco que ya se hizo por ENET solicitó una actualización al proveedor y terminó en `SUCCESS`. Los planes de ISTA se revisaron fuera del coche y queda pendiente su disponibilidad concreta para este bastidor.
- **Certificado del firmante.** El análisis estático de `Telematics` en SWFL `036.010.004` sigue `SignerCertificate` desde el parser (`0x46f5b0`) a `CryptoUtils::checkCertificateChain` (`0x4e0440`). Esta función carga una CA raíz del vehículo en un almacén X.509 (`0x4df660`), carga certificados intermedios (`0x4debb0`) y llama a `X509_verify_cert`. La firma del contenido se comprueba después. Un certificado autofirmado ajeno a esa cadena no pasa por el mero hecho de incluirlo en el XML. `SignatureDate` se coteja con el intervalo del certificado y el `timestamp` de la provisión. No se ha identificado ahí un campo de vencimiento de la suscripción. Los proyectos públicos de MGU documentan certificados para el acceso de depuración SSH y una adaptación local para que MainApp-21 muestre apps propias. No aportan una firma de provisión ConnectedDrive aceptada en esta revisión. El fallo descrito por Keen Lab corresponde a la TCB de otra generación. [Acceso de depuración en MGU](https://github.com/cauliflowermossgrape/idrive7-8-ssh-root) · [Apps en iDrive 8](https://github.com/robertnisipeanu/mgu-store/tree/main/deploy#idrive-8-apps) · [Keen Lab, §4.2](https://i.blackhat.com/USA-19/Thursday/us-19-Cai-0-Days-And-Mitigations-Roadways-To-Exploit-And-Secure-Connected-BMW-Cars-wp.pdf)
- **Prueba de cadena PMO en el PC.** Se extrajeron solo certificados públicos y binarios para análisis desde PSdZData `036.010.004`. El `Telematics` de `000056ee` coincide byte a byte por SHA-256 con el extraído del i4. La llamada `getVehicleRootCaCertPath` (`0x4e2308`) y la biblioteca `libnecemapaths` de `000056e5` apuntan a `Vehicle-RootCA1.pem`, presente en `000056ec`. Se contrastó el certificado público PMO del kit SSH (`03_CERTIFICATE.pem`) con `openssl verify -attime` fijado al 16-11-2026 a las 12:00 CET y sin almacenes de confianza del PC. PMO validó con la `BMW Supplier Debug-Token CA` recuperada de los tres paquetes SSH, idéntica entre sí. Con `Vehicle-RootCA1` como ancla, PMO falló con error 19 al aportar la cadena de depuración completa como no confiable. Con la raíz ECC del mismo firmware el resultado fue el mismo. El control `Signing-CA1` sí validó con `Vehicle-RootCA1`. El PMO declara `Certificate Sign` como uso crítico y pertenece a otra cadena. Estos resultados descartan ese certificado para firmar la provisión OTA con el almacén de producción analizado, con independencia de la fecha de vigencia que se quiera poner al servicio. No se usaron claves privadas, no se generó un XML y no se conectó al i4.
- **Búsqueda de un firmante de pruebas.** Se inventariaron por emisor 37 certificados públicos distintos de los paquetes de firmware `036.010.004`, `sec_certificates.pem`, SWT, ISTA Ediabas y la prueba de depuración. Se consultaron además las seis entradas públicas del truststore E-Sys y los almacenes personales de Windows. Ninguno figura como emitido por `Signing-CA1`. `Signing-CA1.pem` es el certificado público de la CA intermedia de producción. El certificado SWT/FSC de prueba de 2048 bits lo emite `fzg-root-ca`. `openssl verify` con fecha fijada al 16-11-2026, raíz `Vehicle-RootCA1` e intermedia `Signing-CA1` devuelve error 20 para ese certificado y éxito para el control de la CA intermedia. No se localizó un firmante de pruebas utilizable. Sin claves privadas ni conexión al coche.
- **Contenedor protegido de ISTA.** Se abrió el `keyContainer.pfx` instalado con OpenSSL en modo compatible con el cifrado antiguo de PKCS#12 y se leyó únicamente el certificado público (`-nokeys`). El inventario mostró una bolsa de clave cifrada y un único certificado, con sujeto y emisor `CN=ISTA-Patcher`. Su autofirma validó con `-check_ss_sig`. OpenSSL rechazó el certificado con error 18 bajo `Vehicle-RootCA1` e intermedia `Signing-CA1`. [Documentación del formato de ISTA y DoIP](https://uholeschak.github.io/ediabaslib/docs/Deep_OBD_for_BMW_and_VAG.html#doip-certificate)
- **Alcance de modificar el validador.** La aceptación depende de la cadena X.509, la fecha y la firma del contenido, con ramas separadas en `Telematics`. Alterar la última comprobación por sí sola dejaría activo el rechazo anterior de un certificado autofirmado. Alterar el resultado final podría simular aceptación local para investigar el consumo del XML. La prueba solo acreditaría el comportamiento del proveedor y de sus consumidores locales. La disponibilidad de los servicios remotos y el vencimiento de la suscripción seguirían pendientes. El binario original está disponible y se ha contrastado por SHA-256. El binario también contiene una rutina que copia `ProvSigned.xml` a `ProvBackUp.xml`, de modo que la copia interna puede cambiar. Para plantear una reversión real haría falta una captura independiente del estado persistente de provisión, además del binario, y comprobar una vía de recuperación que funcione aunque `Telematics` falle. No se ha validado esa restauración ni se ha modificado ningún binario o XML en el i4.

### Ensayo de eRoute y RTTI con la copia de Telematics

- **Validación y reversión en Windows.** En una copia privada de `Telematics` (`036.010.004`) se alteró la comprobación final de la firma. Se ejecutó en Unicorn 2.1.4 la rama x86-64 original que informa aceptación o rechazo, con adaptadores para el registro y el callback. El control toma de OpenSSL el veredicto de la firma RSA de laboratorio. El original admitió el control válido y rechazó el XML editado. La copia modificada admitió el XML editado en esa etapa. Se restauró el original sobre una copia desechable, se verificó el SHA-256 y se reprodujo el rechazo. La prueba empieza después de los controles de certificado, estructura y fecha del proveedor. No se ejecutó el proceso completo de `Telematics` ni se presentó una OTA genuina.
- **Estado en NavController.** Las secciones del XML se entregaron mediante adaptadores al código x86-64 original. Con entrega rechazada se obtuvo eRoute y rutas online deshabilitadas, y TPEG sin configurar. Con entrega aceptada y `enabled=true`, `allowed=true`, eRoute y rutas online quedaron habilitadas. `TrafficProvisioning::onProvisioningChanged` (`0x1be3920`) publicó TPEG configurado con `interval=5`, `countries=ES` y una dirección `.invalid`. Se verificaron 300 s de intervalo. Retirar por separado la URL, el intervalo, los países o cualquiera de los dos permisos dejó TPEG sin configurar. La notificación mide la configuración local de tráfico. Los estados publicados por el receptor de RTTI, las incidencias y el cálculo online de paradas siguen sin comprobarse.
- **Vigencia y reproducción.** La ventana sintética se fijó del 15-11-2026 12:00 al 16-11-2026 12:00 CET. El arnés entregó una revocación al alcanzar el límite y comprobó la desactivación de ambos consumidores. El reloj y la caducidad pertenecen al arnés. `python exercise.py` conserva el binario original y genera el XML, la copia modificada y `results.json` en el directorio privado de pruebas fuera del repositorio. La prueba se hizo sin conexión al i4 ni al backend.

### Respuestas de provisión, ruta y tráfico simuladas en el PC

- **Entrada OTA.** Un servidor HTTP enlazado a `127.0.0.1` sirvió el XML sintético. Se ejecutó el manejador nativo de descarga (`Telematics`, `0x330540`), que entregó los mismos 1.085 bytes al adaptador de `setProvisioning` con origen `3` (OTA). La rama final de firma rechazó el XML con el original y lo aceptó con la copia modificada. `NavController` recibió ambas configuraciones habilitadas en el ensayo. Los adaptadores sustituyen el transporte de BMW, la E/S Qt, la aplicación persistente de la provisión y la entrega SOME/IP. No se ejecutó la cadena real de certificados.
- **Paradas de carga.** Se recuperaron del ELF los descriptores `routing_service.proto` y `evr_service.proto` para compilar tres respuestas sintéticas Harman. Con un adaptador de libprotobuf, el manejador original (`0xc11ad0`) y el iterador de tramos (`0xc10c60`) admitieron dos tramos y una parada en las tres respuestas. El conversor nativo (`0xc0c900`) entregó al constructor de la parada 1.200, 1.560 y 900 s respectivamente. Las tres respuestas representan un plan inicial, un cargador anterior y uno posterior, seleccionados por el servidor simulado. Se rechazaron una respuesta vacía y un protobuf malformado. No se ejecutaron la decisión de recalcular por cambio de autonomía, la asociación con el mapa ni la aplicación de las paradas a la ruta de guiado.
- **Incidencia de tráfico.** La envoltura sintética `TPFramePDU` contenía un mensaje de ensayo con ID 715. El despachador de tráfico original (`0x1cb81f0`) entregó 402 bytes intactos a la entrada simulada del decodificador cuando el adaptador de privacidad devolvió permiso, y bloqueó la entrega en el control negativo. El contenido de ensayo era XML sintético, no una trama binaria TPEG válida. No se ejecutó la decodificación de la incidencia, la localización en el mapa ni su visualización. [Anexo de prueba TPEG-TEC de INFRAMIX](https://www.inframix.eu/wp-content/uploads/D4.1_INFRAMIX-plan-for-systems-interaction-integration-and-testing.pdf#page=65)
- **Cobertura y reproducción.** `python replay.py` genera `replay-results.json` en el directorio privado de pruebas. El PC tiene copias parciales de los ELF y, para la cartografía local, solo `ROOT.NDS` (65.536 bytes). No se dispone de una sesión funcional de BMW Maps con su base geográfica y el decodificador completo. El ensayo verifica las rutas de código aisladas indicadas arriba. No hubo tráfico fuera de loopback, conexión al i4 ni cambios en el original.
- **Inventario local de cartografía y tráfico.** Se localizaron cuatro archivos NDS en los volúmenes `C:` y `D:`. El de MGU21 (`ROOT.NDS`, 65.536 bytes con cabecera `ZV-zstd`) está solo en el directorio de la base activa. El ejemplar de `navigation-config.tar` coincide por SHA-256. Los otros tres son copias idénticas del recurso Android `root-nds-stub`, de 20.480 bytes y con `productDbTable` vacía. Se listaron 203 archivos TAR, TGZ o ZIP del entorno BMW y las descargas, más los paquetes completos de PSdZData e ISTA. Dos ZIP truncados solo permitieron examinar parte del índice. En seis PCAP relacionados con mapas, cockpit y CarPlay no apareció un `TPFramePDU` ni una cabecera de transporte TPEG que pasara el filtro de sincronismo, longitud y tipo en los datos visibles. La comprobación no cubre cargas TLS cifradas. Sigue faltando una base NDS compatible completa y una trama TPEG-TEC reproducible. La prueba de guiado y visualización no se inició. Sin conexión al i4. [Formato de transporte TPEG2, ISO 21219-5](https://www.iso.org/standard/76728.html)

### Cartografía y tramas TPEG-TEC publicadas

- **Mapa para MGU21.** La familia europea de esta generación es Road Map Europe JOY. Los metadatos del torrent de `2026-4` anuncian un ZIP de 36.709.502.505 bytes. El enlace Gofile indicaba que el contenido ya no existía y el adjunto de `2026-1` devolvió HTTP 403. Los metadatos del torrent no permiten comprobar el contenido NDS ni la carga contra `036.010.004`. BMW ofrece la descarga de actualización USB en ConnectedDrive Store. [Boletín BMW SIB 65 13 12, anexo 5](https://bmwtechinfo.bmwgroup.com/sib_attachments/B65%2013%2012%20Attachment%205.pdf) · [Publicación de Europe JOY 2026-4](https://www.bmwklubpolska.pl/forum/profile/65369-jack79/content/?type=forums_topic_post) · [Actualización de mapas BMW España](https://www.bmw.es/es/shop/ls/dp/Base_MapUpdate_es)
- **Tramas TPEG-TEC verificadas.** El analizador de TISA (`3a11a3eb66c8a0dcebcd5d65c55e77a2822d767e`) leyó una incidencia de obras y estrechamiento, ID `780359506`, dentro de la muestra binaria de INRIX de 1.287 bytes descomprimidos. También leyó 39 mensajes TEC de la muestra pública de TISA de 3.528 bytes. Se validaron las tres cabeceras de transporte y se rechazó una cabecera con CRC alterado en el control de referencia. Las muestras son históricas. [Datos y formato INRIX](https://docs.inrix.com/traffic/tpegformat/) · [TISA Evaluation Kit](https://gitlab.tisa.org/published/evaluation-kit/)
- **Ensayo en Windows.** `python replay_tpeg_publico.py` sirve ambos binarios por loopback con la envoltura de ensayo. El despachador original (`0x1cb81f0`) entregó todos los bytes al adaptador de entrada del decodificador con privacidad permitida y bloqueó ambos casos en el control negativo. Los SHA-256 y el resultado están en `replay-tpeg-publico-results.json`, en el laboratorio privado. Quedan pendientes el decodificador original, la asociación al mapa y la visualización del incidente, además del cálculo y recálculo de la parada de carga. La extracción de `NavigationBasic` y `NavigationFully` carece de dependencias directas de la MGU como `libsys_qnxcomm.so` y `libmulticoreAPI.so`. El emulador público IDEmu documenta que en iDrive 8 usa MGU22 ARM64 y que su motor de navegación no funciona. Sin conexión al i4. [Estado de IDEmu](https://github.com/herrbimmer/IDEmu)

### Descarga de Europe JOY y arranque de la MGU21 en QEMU

- **Cartografía.** aria2 recibió las primeras y últimas piezas del torrent de Europe JOY 2026-4. El índice del ZIP registró 2.245 entradas, de las cuales 844 son `.NDS`. Se extrajeron cinco miembros con el CRC correcto, entre ellos `AMD_ECE_101072626_3_00/ROOT.NDS` (65.536 bytes, `ZV-zstd`) y el manifiesto SQLite `101072626.3.00.pkg`, que pasó `PRAGMA quick_check`. El manifiesto identifica `Road Map EUROPE Joy 2026-4`, `FullUpdate`, proyecto `MGU2`, mercado `ECE`. El ZIP seguía descargándose y queda pendiente su validación completa. [Publicación del torrent](https://www.bmwklubpolska.pl/forum/profile/65369-jack79/content/?type=forums_topic_post)
- **Arranque de prueba.** QEMU 11.1.3 arrancó el kernel original `4.14.300-apl` de `SWFL_00005686_036_010_004` hasta una consola mediante una imagen SD de los paquetes HAR y las extracciones. Se corrigió en memoria la calibración TSC del invitado antes de `timekeeping_init` con `tscfix.py` de IDEmu. La VM carecía de interfaz de red. El enlazador original rechazó tanto `NavigationBasic` como `NavigationFully` con `libsys_colibry_net.so.10` ausente. El SWFL Harman `00005678_030_016_002` aporta `.so.8` y otras dependencias de una ABI anterior. Al incorporar las bibliotecas de la extracción `componentes-lectura.tar` se resolvió el primer error de `NavController`, que pasó a fallar en `libdatabasepackage-5.so.5`. Los tres procesos devolvieron 127 en ejecución directa. La reproducción (`boot_mgu_sd.py`) y la consola (`boot-mgu-sd.txt`) están en el laboratorio privado. BMW Maps completo sigue sin arrancar. [Corrección TSC de IDEmu](https://github.com/herrbimmer/IDEmu/blob/753faebe17c739d6804e680b8affe653373b24e3/tools/mgu/tscfix.py)
- **Incidencia vigente.** `python replay_tpeg_vigente.py` conserva la muestra original de INRIX y crea una copia con caducidad a 24 horas. Recalcula los CRC correspondientes. El analizador de TISA releyó la incidencia `780359506` de obras y estrechamiento con la nueva fecha. NavController entregó 1.287 bytes intactos al adaptador en Unicorn con permiso de privacidad. El control con privacidad desactivada bloqueó la entrega. El resultado está en `tpeg-vigente-results.json`. Quedan por verificar la visualización en BMW Maps y el recálculo de la parada de carga. Sin conexión al i4. [Muestra INRIX](https://docs.inrix.com/traffic/tpegformat/) · [Decodificador TISA](https://gitlab.tisa.org/published/evaluation-kit/)

### Bibliotecas originales y arranque de los servicios de navegación

- **Procedencia.** Se revisaron las cabeceras de 31.107 candidatos SWFL, SWFK, BTLD y FLSL del PSdZData. Entre los 601 contenedores HAR reconocidos, `SWFK_00005A92_036_010_004` contiene Colibry `.so.10`, MoCCA `.so.14` y `libdatabasepackage-5.so.5.2.1` con su enlace `.so.5`. El XML lo identifica como «Application Navigation Navis», aunque también incluye los ejecutables europeos de Harman. Los SHA-256 de `NavigationBasic`, `NavigationFully` y `NavController` coinciden con las extracciones del i4. Los paquetes `SWFK_00007CFA` y `SWFK_000083BC` de la misma revisión aportan los siete binarios SOME/IP restantes. Se reconstruyeron en la VM los enlaces de biblioteca cotejando arquitectura y `DT_SONAME`.
- **Reproducción.** En la VM sin interfaz de red, el cargador original resolvió las dependencias de los tres ejecutables. Los tres se mantuvieron vivos en ensayos directos de cuatro segundos. En el segundo arranque se ejecutó la secuencia europea con `vsomeipd`, `servicebroker`, `GeniviAdapter` y los procesos Harman. `NavigationOnOff` publicó `NavigationEarlyOperable` y `NavigationPositioning` publicó `NavigationPositioningAvailable`. La base NDS sigue incompleta. Este arranque verifica los procesos y la fase temprana del navegador. Quedan por demostrar la disponibilidad para guiado, el recálculo de la parada y la incidencia TPEG sobre el mapa.
- **Comprobación conjunta.** Se verificó desde el invitado el acceso a `ROOT.NDS` de Europe JOY 2026-4 a través del enlace original `/mnt/data`. Las consultas locales de estado con `someip.node` agotaron el plazo para `Guidance` y `Routing2`, sin confirmar su disponibilidad. El registro `boot-mgu-storage.txt` del laboratorio privado conserva los marcadores de arranque, la comprobación del almacenamiento y ambos tiempos de espera. El torrent siguió transfiriendo durante el ensayo. Sin conexión al i4.

### Diagnóstico de `Guidance` y `Routing2` en la VM

- **Causa reproducida.** Con la configuración BMW y trazas en consola, `someip.node` completó `buildProxy` e `init` antes de agotar el plazo de disponibilidad. La política exige UID/GID `10017/902` para `vsomeipd` (`0x6310`). Los clientes rechazaron al router lanzado como `0/0`. El defecto del arnés precede al acceso NDS. [Configuración de credenciales de vSomeIP](https://github.com/COVESA/vsomeip/blob/master/documentation/vsomeipConfiguration.md)
- **Perfil local.** En una copia privada de la VM aislada se usó un perfil vSomeIP de loopback, con los IDs de aplicación, sin descubrimiento de red ni política del vehículo. En el ensayo del router y NavController, ambos servicios se anunciaron. `Guidance.guidanceState` devolvió `INACTIVE` y `currentTrafficSituation` devolvió su estructura. La primera lectura de `Routing2.eRoutesOn` agotó su plazo de tres segundos tras el anuncio. El control con la configuración de producción y el ensayo local están en `boot-mgu-ipc.txt`.
- **Orden de arranque.** Con los procesos europeos lanzados a la vez, el cliente se registró en el router y agotó su plazo mientras esperaba los anuncios de NavController. En otra ejecución, el arnés lanzó primero el router y NavController y esperó los anuncios de `Guidance` y `Routing2`. Llegaron a los 81 s de espera en la VM. `Guidance` devolvió `INACTIVE`, `Routing2.eRoutesOn` se leyó como `false` y la escritura local de `true` se confirmó con una segunda lectura. El registro es `boot-mgu-service-ordered.txt`. El valor del interruptor acredita el estado del ajuste en la VM.
- **Petición de ruta.** `Routing` devolvió `userCommonOptions`. El ensayo Madrid–Sevilla usó coordenadas sintéticas y un `NaviContainer` vacío. `createRoutingSession` devolvió `0x09` (`E_MALFORMED_MESSAGE`). Con la misma cabecera y la lista de tramos vacía, devolvió `INVALID_TRIP_DEFINITION`, una respuesta de la aplicación. Quedó aislado el fallo de deserialización en la petición con tramo. El cálculo y el recálculo siguen pendientes. Registros `boot-mgu-route-tpeg.txt` y `boot-mgu-route-tuner.txt`. [Especificación de SOME/IP, §4.2.6.1](https://www.autosar.org/fileadmin/standards/R24-11/FO/AUTOSAR_FO_PRS_SOMEIPProtocol.pdf)
- **Reproducción de tráfico.** En `boot-mgu-route-tuner.txt`, el sintonizador de ensayo se registró por SOME/IP (`0xb032`, instancia `1`) y emitió tres veces la trama `DF_RAW` de 1.287 bytes con la incidencia `780359506`, vigente hasta el 16-11-2026 a las 12:48:50 UTC. El sintonizador recibió cero solicitudes de datos y `Guidance.currentTrafficSituation.numberOfTrafficMessages` se mantuvo en `0`. `TrafficInformation2` agotó el plazo de disponibilidad de 22 s. Quedan pendientes la recepción por el navegador, la asociación con la cartografía y la visualización.

### Destino validado y publicación de `TrafficInformation2` en la VM

- **Destino original.** Se reutilizó un destino de `Routing2.currentTrips` de una captura anterior, con `coordinatesValid=true` y los 74 bytes del `NaviContainer` intactos. Para `createRoutingSession` se usó el esquema del `TripDefinition` de esa misma interfaz BMW. Frente al descriptor generado, la diferencia era `w:1` en el enum `languageID` de las descripciones. Con este destino y esquema, `createRoutingSession` agotó 18 s esperando respuesta, tras responder el getter de opciones. El registro `boot-mgu-validated-check.txt` conserva los códigos sin registrar la dirección ni las coordenadas.
- **Publicación de tráfico.** En ese arranque, el router recibió la solicitud para `TrafficInformation2` (`0xfb39`, instancia `0x0080`, v4.0) y no registró ningún anuncio para ella. El firmware `036.010.004` implementa el servicio dentro de `NavController`. `TrafficManager::registerServices` (`0x6bcbd0`) omite el registro cuando el predicado de codificación (`0x6b8a20`) devuelve falso. El registro del adaptador HMI usa `TrafficInformation2:v4_0` (`0x1a61e40`). Los volcados de Ghidra y la consola de QEMU se guardaron en el laboratorio privado.
- **Control en una copia de la VM.** Se forzó el retorno del predicado de codificación únicamente en una copia de `NavController`. Se conservó y cotejó por SHA-256 el original. En `boot-mgu-traffic-gate.txt`, `TrafficInformation2` respondió `tiSwitch=false`, `currentServiceStatus=OFF` y `receptionStatus=SWITCHED_OFF`. Tras emitir las tres tramas en ese estado, el sintonizador recibió cero peticiones y el estado siguió apagado. Con el destino validado, `createRoutingSession` volvió a agotar el plazo, esta vez a los 55 s.
- **Tráfico encendido en la VM.** En `boot-mgu-traffic-switch.txt`, `tiSwitch=true` quedó confirmado por lectura. El servicio pasó a `ON_GENERIC` y la recepción a `MESSAGES_REQUESTED`. El sintonizador emitió seis veces la trama vigente. Recibió cero solicitudes, y tras la espera `Guidance` siguió informando cero incidencias. Los estados de tráfico siguieron en `ON_GENERIC` y `MESSAGES_REQUESTED`. El ensayo verificó el anuncio del servicio y su interruptor. La recepción TPEG y la visualización quedaron pendientes. El torrent siguió abierto y ninguna prueba usó el i4.
