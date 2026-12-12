# Arquitectura de BMWLauncher para iDrive 8

## Superficies del mapa principal

El trabajador del mapa principal usa `nds-read map-tiles`. Si la fila
BMD carece de datos directos, el lector resuelve su referencia a
`bmdTilePatternTable` en la misma base regional. El bloque se sitúa con
el identificador de la tesela que lo solicitó, incluso cuando varias
teselas comparten un patrón. El cuadro utiliza su orden habitual
`nds-read tiles` y conserva su caché separada por modo de lectura.

El mapa principal dibuja los tipos de línea BMD identificados en el
catálogo. El lector salta la geometría de los demás tipos dentro de
los límites del bloque y cuenta su presencia para resolver los IDs y
los nombres de las líneas siguientes.
[Cotejo de tipos](MAP_RENDERING_QUALITY_TRACKER.md#fronteras-y-tipos-lineales-sin-clasificar).

Si hay edificios con volumen visibles, el mapa principal compone el
terreno, las vías subterráneas, los edificios, el ferrocarril y la red
de superficie en ese orden. Los cruces y pasos elevados conservan su
orden topológico dentro del dibujo de carreteras. Una actualización de
Routing vuelve a componer los trazos viales con la grabación de los
edificios ya disponible. [Orden y verificación](MAP_RENDERING_QUALITY_TRACKER.md#carreteras-visibles-junto-a-edificios-con-volumen).

El mapa sin panel abierto extiende el recorte de los rótulos hasta su
borde inferior. La colocación sigue evitando la tarjeta de llegada, el
radar y los demás obstáculos. El recorte de cámara, ruta y marcadores
se calcula por separado. [Cotejo en Orriols](MAP_RENDERING_QUALITY_TRACKER.md#rótulos-en-el-borde-inferior-del-mapa-principal).

## Nombres de barrios del mapa principal

El trabajador lee los objetos de nombres `0x0015` del catálogo BMW. Al
decodificar las teselas de nivel 11 y 13 ya solicitadas para el mapa,
conserva el menor nivel con referencia a cada nombre del mismo miembro.
El mapa usa ese nivel y sus colisiones para colocar los rótulos de
barrio. `map-names` conserva su protocolo anterior y el trabajador lo
admite con lectores que aún carezcan del comando ampliado. [Cotejo y escala](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-barrios-y-zonas-locales).

El mapa principal analiza el índice agrupado `map-index` en el auxiliar.
Resuelve el archivo regional al encontrar su cabecera y añade los
rectángulos por nivel. Registra el nombre del archivo al cambiar de
miembro. La selección de teselas utiliza los rectángulos del catálogo
BMW y admite los solapes entre miembros. El formato de filas con URI
se lee mediante el adaptador anterior. [Cobertura y medidas](MAP_RENDERING_QUALITY_TRACKER.md#carga-javascript-del-índice-europeo).

En un arranque visible con la caché vacía, el mapa principal puede
pintar una primera entrega de geometría BMW mientras queda pendiente
una lectura regional. El auxiliar exige terreno o calles en la tesela
central o uno de sus niveles padre y puede añadir calles de Routing
del miembro disponible. La espera se retira cuando el mapa ya puede
pintar alguna vía dentro de la pantalla. La entrega lleva la secuencia
de la solicitud que sigue en curso. El último paquete integra las demás
teselas y confirma la cobertura y las lecturas opcionales del encuadre.
[Prueba con un miembro pendiente](MAP_RENDERING_QUALITY_TRACKER.md#primer-mapa-con-un-miembro-regional-pendiente).

La primera lectura detallada del mapa principal entrega las vías y el
terreno sin esperar a la selección inicial de edificios. Los edificios
se solicitan por el canal de actualización de modelos de la ventana
vigente y conservan el fundido. Un fallo de esos datos solo reintenta
los modelos. Las respuestas obsoletas de la lectura de edificios se
descartan antes de decodificar. [Prueba del detalle y edificios](MAP_RENDERING_QUALITY_TRACKER.md#primera-entrega-de-calles-y-edificios).

## POI del mapa principal

La vista conserva las zonas táctiles de los pines del último cuadro
compuesto. La selección usa esas zonas y vuelve a comprobar la identidad
y la posición BMW del punto antes de solicitar su ficha. Los datos que
llegan entre cuadros se pueden seleccionar después de dibujarlos.
[Prueba de selección](MAP_RENDERING_QUALITY_TRACKER.md#selección-del-punto-dibujado-en-el-mapa-principal).

Los pines que admiten un desplazamiento lateral conservan su última
posición válida respecto al anclaje BMW. Vuelven a ese anclaje con el
reloj de dibujo cuando el recorrido queda libre. La colocación sigue
respetando los controles, el vehículo y la prioridad de los otros
pines. El estado se libera al ocultar el mapa o cambiar de panel.
[Comparación de recorridos](MAP_RENDERING_QUALITY_TRACKER.md#desplazamiento-lateral-de-los-pines-al-mover-el-mapa).

El mapa trata el punto de una ficha local como selección explícita.
Conserva el pin y el rótulo a opacidad de reposo completa con la
prioridad de selección. La escala de los POI ambientales no condiciona
su rótulo. El nombre puede quedar a un lado del pin según las
colisiones, y el fundido de entrada sigue activo.
[Comprobación de contraste](MAP_RENDERING_QUALITY_TRACKER.md#contraste-del-punto-seleccionado-en-su-ficha).

La colocación comprueba la altura del pin plano, elevado o de
salida de autovía contra los límites del mapa. En la vista cercana, un
monumento adicional puede aprovechar un hueco después de colocar los
pines de otras categorías. Los doce huecos de los pines ambientales siguen siendo
compartidos. [Cotejo de altura y densidad](MAP_RENDERING_QUALITY_TRACKER.md#pines-junto-al-borde-superior-y-densidad-de-monumentos).

El lector dedica doce registros por tesela a la categoría BMW 21010 de
museos y salas de exposiciones. Presenta esa categoría en el filtro
de museos. Antes de ordenar por distancia, el trabajador reúne las
referencias de catálogo con el mismo título cuando hay un único
recinto de exposición de ese nombre a 70 metros o menos.

El comando de POI del mapa principal añade hasta 128 fichas 21060 y
21090 por tesela, distribuidas por categoría y subcelda espacial. Excluye
los registros ya incluidos en la consulta general. Al ordenar por
distancia, el trabajador reúne la ficha 21090 con la del monumento
cuando el título normalizado y la proximidad identifican un único par.
[Lectura y deduplicación de monumentos](MAP_RENDERING_QUALITY_TRACKER.md#fichas-turísticas-duplicadas-del-mapa-principal).

La geometría base se entrega primero. Para una ventana del mapa
principal con POI, nombres y pines se leen y publican de forma
independiente. Cada grupo conserva la secuencia y el producto BMW de
la geometría que lo solicitó. El auxiliar mantiene una lectura activa
de POI y solo conserva la siguiente ventana solicitada. Una respuesta
obsoleta se descarta antes de decodificarla o solicitar sus relaciones.
Los clientes anteriores pueden seguir recibiendo el mensaje combinado.
[Comprobación de las dos entregas](MAP_RENDERING_QUALITY_TRACKER.md#entrega-independiente-de-nombres-y-puntos).

La selección de POI se centra en el suelo visible bajo el centro del
panel. El trabajador guarda los candidatos validados de la ventana
actual. Si el encuadre se desplaza dentro de ella, devuelve un nuevo
orden sin volver a leer el catálogo, las calles o el terreno. La
selección usa la misma generación y versión de cartografía que la
ventana. El centro de búsqueda de nombres de calles conserva su
propia resolución. [Reproducción y medidas](MAP_RENDERING_QUALITY_TRACKER.md#candidatos-de-poi-al-desplazar-el-mapa-principal).

El mapa principal puede solicitar monumentos del mismo enlace
BMW que una ficha cultural con título de edificio. Solo el
emparejamiento bilingüe, próximo y único en ambos sentidos sustituye
la ficha con categoría de biblioteca por la de monumento. La
consulta es acotada y reutiliza su caché por versión de cartografía.
[Datos y controles](MAP_RENDERING_QUALITY_TRACKER.md#fichas-culturales-bilingües-en-un-mismo-acceso-bmw).

Para recintos comerciales, el lector NDS toma registros principales de la categoría 17020 con relaciones de tipo 0. Se aplica un límite independiente por tesela y se conserva la consulta habitual en miembros sin esa tabla. El mapa principal agrupa alias próximos y resuelve las colisiones del icono y el nombre conservando el anclaje BMW. [Evidencia de datos y dibujo](MAP_RENDERING_QUALITY_TRACKER.md#puntos-de-interés-de-recintos-comerciales).

El mapa principal solicita `nds-read map-pois-with-sports-sites`.
La consulta suplementaria añade hasta 32 POI `20040` y `20050` por
tesela, distribuidos por categoría y subcelda. Excluye los IDs de la
consulta general. Una relación BMW de tipo 0 con un titular `20050` y
el mismo nombre principal identifica una ficha alternativa `20040`.
Se dibuja el titular o, si no cabe, una alternativa visible. El nombre
de un pin comparte el hueco del rótulo cartográfico cuando coinciden
el título, la malla recreativa conectada y la proximidad de los dos
anclajes. [Cotejo de instalaciones deportivas](MAP_RENDERING_QUALITY_TRACKER.md#puntos-de-instalaciones-deportivas-en-teselas-densas).

El trabajador conserva el acceso a las versiones anteriores del lector.
Para aeropuertos y centros sanitarios, el lector incorpora los vínculos
de tipo 0 con un titular único de la misma categoría y del mismo miembro.
La vista presenta el titular o, si no cabe en pantalla, el primer acceso
visible. Los demás accesos vuelven al acercar el mapa y conservan su ficha
BMW. `map-pois` mantiene su formato anterior para los procesos que todavía
lo usan. El trabajador admite lectores instalados que solo tengan ese
comando. [Comprobación de recintos y accesos](MAP_RENDERING_QUALITY_TRACKER.md#aeropuertos-y-centros-sanitarios).

Los parques y jardines `20030` conservan la relación BMW cuando el
titular es único, tiene la misma categoría y comparte el nombre principal
exacto. Se presenta un solo pin por vínculo confirmado, con un punto
alternativo cuando el titular queda fuera o cubierto. El rótulo comparte
identidad entre anclajes y el toque identifica el punto visible.
[Cotejo de parques](MAP_RENDERING_QUALITY_TRACKER.md#agrupación-de-puntos-del-mismo-parque).
Si queda por leer un miembro de terreno del nivel que debe decidir, el
auxiliar aplaza la clasificación de ese punto. El mapa principal
mantiene únicamente un pin de espacio protegido ya confirmado con el
mismo ID y aún en la ventana del producto BMW. La siguiente lectura
completa confirma o retira ese pin.

Para un lugar `20030` con nombre ambiguo y vínculo BMW confirmado, el
auxiliar comprueba que su anclaje cae dentro de una malla protegida
`0x52`. Usa las teselas ya leídas. La cobertura de nivel 13 tiene
prioridad sobre la de nivel 11. El resultado pasa al mapa como
espacio natural protegido con el nombre y el anclaje del catálogo.
[Cotejo de áreas protegidas](MAP_RENDERING_QUALITY_TRACKER.md#espacios-protegidos-identificados-por-su-malla-bmw).

Para parques de ocio, la categoría de POI 20060 se lee con un cupo propio.
El trabajador solo envía al mapa los puntos que caen dentro de una malla
BMW 0x56 de la misma tesela de nivel 13. El mapa comparte el nombre con
las referencias cercanas al mismo lugar y conserva la selección individual
de parque y aparcamiento. [Cotejo local](MAP_RENDERING_QUALITY_TRACKER.md#nombres-y-fichas-de-parques-de-ocio).

El motor solicita puntos de interés por el puente local solo cuando el mapa de calle está visible y preparado. El puente usa sesiones propias de búsqueda, reutiliza la lectura de categorías y cancela la consulta al cerrar el mapa o comenzar una orden explícita. Los marcadores y sus áreas táctiles comparten la misma proyección. Tocar un punto pide su ficha BMW y conserva sus datos de navegación.

En el mapa principal, una coincidencia única entre un punto NDS y un resultado
de proximidad BMW conserva el identificador de dibujo y de toque del punto NDS.
El identificador OAP se utiliza al abrir la ficha. La selección directa de
un resultado de búsqueda mantiene su prioridad.

En Ajustes, la sección Puntos de interés reúne las categorías del mapa BMW en ocho grupos. Un cambio de grupo guarda todas sus categorías en una sola operación. Si los ajustes restaurados combinan categorías visibles y ocultas dentro de un grupo, su interruptor muestra un estado parcial hasta que se pulse o deslice. Cada categoría conserva su icono, etiqueta, área táctil y reglas de escala en el mapa principal. Las respuestas de la MGU sin categoría específica quedan bajo «Otros puntos de BMW». Si se identifica una coincidencia única con un POI local desactivado, tampoco se dibuja el duplicado.

## Capa del cuadro y órdenes de navegación desde 0.2.77

Una capa del cuadro envía la imagen completa al inicializarse y en cada reconexión, antes de usar sus rectángulos incrementales. El permiso de foco temporal mantiene su cadencia independiente. Las dos cámaras reciben posiciones con su fecha de origen y avanzan desde el último estado dibujado. La cámara de una vista explorada manualmente no se reajusta al recibir otra actualización del itinerario.

El puente local de navegación confirma recepción por identificador mediante `receipt`, separado de los estados que publica BMW. Un socket perdido, un propietario cerrado y un servicio ocupado tienen resultados distintos. Al obtener el resultado calculado, el detalle de distancia y duración tiene un presupuesto propio. [Evidencia, límites y verificación](ESTABILIDAD-MGU21.md).

## Transiciones de navegación y avisos

El ciclo de dibujo de la sesión anima las dos vistas del panel durante un máximo de 280 ms. Ajustes, Cargadores y la ficha se deslizan horizontalmente. La navegación usa fundido. La ficha conserva el estado de cámara e itinerario al entrar. La vista saliente cede la entrada mientras se compone su último estado visible. Los avisos de radar usan una revelación vertical de 230 ms en su espacio calculado y el recorte de AA mantiene coherentes el vídeo y el toque. Al ocultar la app se liberan las transiciones y sus recursos.

## Límites del asistente y de las imágenes

El trabajador de conversación distingue reposo, captura y respuesta. Un turno termina cuando finaliza el proveedor y se han resuelto sus acciones. La sesión aplica la espera de cuota por proveedor. La cola IPC hacia el trabajador está limitada a 24 envíos en vuelo.

La sesión visual invalida las imágenes obsoletas al perder su consumidor. El cargador compartido aborta descarga o decodificador y espera el cierre del hijo antes de ceder la plaza. El cuadro consulta el tema BMW vigente directamente en el modelo de navegación. El auxiliar del radar conserva hasta dos regiones indexadas. [Auditoría y regresiones](AUDITORIA-PROFUNDA-MGU21-2026-12.md)

## Recursos, foco y datos de mapa desde 0.2.64

La entrada OAP solo ejecuta acciones con permiso escrito, contexto reciente y toque confirmado. En espera, las muestras sincronizan los contadores de las vistas. El retorno mediante la casita retira la captura antes de solicitar el cambio al HMI. Se conserva el vencimiento nativo de 700 ms.

La brújula de la central usa la orientación de la cámara del mapa, incluida la transición entre los modos. La central y el cockpit comparten el modelo de marcador y usan la flecha naranja como estilo predeterminado. Ambos respetan una selección guardada. Cada estilo tiene una capa reutilizable por iluminación en orientación frontal. El cargador NDS descarta ventanas obsoletas antes de proyectarlas y conserva padres que cubren la nueva vista. Las sesiones de detalle de POI tienen propietario y plazo propios. El guiado original tiene un ciclo de vida independiente.

Un contexto de iDrive incompleto o transitorio de Android Auto congela la entrada sin desmontar el vídeo durante 650 ms. Una cobertura de cámara o una página nativa identificada desde la franja de climatización conserva la proyección hasta ocho segundos, con el control cedido a iDrive. En el retorno se comprueban tanto contexto como capa. El cuadro puede seguir renovando su foco durante la cobertura. Nunca se reabre MAIN por la simple aparición de un menú distinto.

La carga de atlas se inicia al primer uso y valida su índice antes de publicar imágenes. La caché DriveHub se lee con límite y se escribe mediante sustitución atómica. Noticias cancela los tres transportes al salir de la tarjeta. El catálogo TDT puede seguir activo si el asistente mantiene una solicitud vigente. [Ensayos y mediciones](AUDITORIA-INTEGRAL-MGU21-2026-12.md)

Lee este documento antes de modificar BMWLauncher. Las decisiones vigentes se mantienen aquí. La evolución, las incidencias y su verificación se registran en la [bitácora técnica](BITACORA.md).

## Producto y plataforma

BMWLauncher es una sola app OAP de iDrive 8. La izquierda aloja el mapa, la proyección o los datos del coche, con la franja de energía y controles debajo. Las tarjetas de DriveHub ocupan la altura disponible en la derecha. `drivehub-state.js` comparte las áreas de dibujo e interacción. Las vistas comparten foco y estado de navegación. Los proyectos Android de Carlinkit y DriveHub sirven como referencia de comportamiento, diseño y modelos de datos.

La versión 0.2.0 usa Node.js 8 para el código que se ejecuta en la MGU, un acceso OAP con RHMI y un servicio de interfaz que manda órdenes de dibujo a `mgu-render`. El renderizador ejecuta esas órdenes con EGL y OpenGL ES y coloca la capa en Winston. El modo `layer` es el punto de partida de ID8. La documentación de `embed` describe el entorno de HmiMain3D y su disponibilidad no está establecida para nuestra ID8. La pantalla virtual de Android es una API de Android. [Empaquetado OAP](https://github.com/cauliflowermossgrape/idrive7-apps) · [Renderizador y compatibilidad ID8](https://github.com/robertnisipeanu/mgu-store/tree/main/native/mgu-render) · [VirtualDisplay de Android](https://developer.android.com/reference/android/hardware/display/VirtualDisplay)

## Android Auto central: integración local y verificación pendiente

BMWLauncher consume vídeo y entradas de la sesión BMW de Android Auto. El modelo compartido de telemetría prepara energía disponible y capacidad útil por `E5C7` en Wh. Su envío a Maps requiere un receptor que admita anunciar y publicar el perfil eléctrico. El firmware analizado valida un conjunto de sensores anterior al modelo energético que usa Carlinkit. Durante la proyección activa, el trabajador comparte porcentaje de batería y autonomía vigentes mediante el sensor 6 del receptor BMW. El puente usa la misma conexión local y comprueba la propiedad del formato, la sesión nativa y su generación antes de publicar. Un rechazo del informe de batería conserva la sesión de vídeo. [Comparación de planificadores](NAVEGACION-INTERFAZ.md#planificación-eléctrica-de-carlinkit-y-adaptación-al-i4--19-11-2026).

La integración local separa captura MAIN (`aa-capture` C con perfil/hash, lease y guardián), vídeo (`aa-worker`/FFmpeg/MGVF), contexto (`aa-underlay`), entrada (`aa-input-process` y auxiliar) e interfaz (`aa-ui`/`aa-view`). El contexto original AA queda debajo de nuestra capa root y Hmi8 conserva la entrega nativa del mando. El filtro permite solo giro/pulsación cuando AA tiene foco; DriveHub mantiene captura completa. No se mueve la superficie de Hmi8 ni se usa IC. El OAP conserva su actividad mediante lease root, distinguiéndola de visibilidad RHMI real.

El icono de BMWLauncher usa esa visibilidad efectiva. Si la página RHMI o su capa de proyección ya están visibles, conserva el contexto. Una apertura desde fuera verifica la lease antes de ejecutar la orden RHMI y agrupa las pulsaciones mientras la orden anterior esté pendiente.

La zona táctil central termina antes de la franja nativa inferior. [Protección de la barra inferior](tools/mgu-render/README.md) evita el cierre de la capa de BMWLauncher en todo el ancho de esa franja, incluidos sus extremos y el borde ya asignado a iDrive. El gesto completo llega al HMI. MGU Store instala un drop-in reversible de systemd y conserva la configuración del Renderer oficial. Si el binario oficial no coincide con la versión validada, se usa ese binario. Si este cierra la capa al tocar fuera, la sesión retira la entrada, comprueba el contexto y conserva la captura durante un máximo de 850 ms.

El renderer protegido informa cuando una superficie nativa prioritaria cubre la capa y cuando empieza un gesto de climatización. Durante una cobertura se retira la entrada y se conserva la imagen de AA hasta ocho segundos. La sesión confirma el contexto de Hmi8 antes de volver a aceptar entrada. Una página de climatización abierta desde la barra puede tomar el foco y dejar el contexto de origen pendiente. Si iDrive vuelve al MAIN que abrió BMWLauncher, la sesión recupera su vista. Un cambio a otra página cancela el retorno.

Android Auto comprueba el contexto reciente, un destino de retorno válido, el filtro cargado y la capa visible con toque antes de armar vídeo y antes de adquirir MAIN. La primera muestra de la rueda habilita la captura exclusiva de FrontCCU por separado. El OAP vuelve a consultar la rueda mientras la app está visible hasta recibir una muestra válida y recupera el proxy si esa consulta se atasca. Si el mando se desconecta, se retira la captura exclusiva y se conserva la visibilidad OAP necesaria para la proyección. Si un requisito de apertura desaparece durante el intento, AA espera su recuperación con un plazo acotado y cancela al ocultar la vista. El panel indica el requisito pendiente y conserva el primer fallo aunque la retirada posterior también falle. Una retirada incierta bloquea la siguiente adquisición.

El panel izquierdo permite elegir Android Auto, BMW o Datos del coche. El engranaje de la barra inferior abre el selector negro sobre el mapa. La salida a iDrive y el preacondicionamiento quedan a la izquierda del engranaje. El motor guarda la última vista de forma atómica y la lee antes de activar Android Auto. La carga de AA muestra la fase en texto y una barra indeterminada sobre negro. La animación usa el ciclo de dibujo existente y termina al entrar el vídeo, mostrar un error u ocultar la vista. El modo BMW conserva búsqueda, iconos, ETA y sus paneles.

El formato adaptado y la rueda se comprobaron conjuntamente en el i4. El toque usa el mismo encuadre que la imagen. X parte del contenido visible y Y conserva la calibración vertical del plano nativo de Hmi8. El usuario confirmó ambos extremos del teclado en el perfil 1168 × 580. Las regresiones locales cubren los dos perfiles MAIN y el formato panorámico original. [Estado vigente](ANDROID-AUTO-MGU21.md).

Una vez preparada la captura y confirmado el foco, el servicio pide el formato al proceso de vídeo de esa sesión. `aa-worker.js` mantiene el cliente `aa-format.js` y renueva por su socket cada 250 ms. La interfaz recibe la geometría y el instante de aplicación del formato. Al ocultar el panel, el auxiliar inicia la restauración y el cierre de captura en paralelo. Su vigilancia de 1,5 s también ordena el cierre si el servicio deja de responder. Después de recibir un perfil activo, la interfaz exige que el auxiliar observe la restauración o que el puente confirmado anuncie un epoch posterior en `off` limpio. El cierre nativo de MAIN se comunica como `session-ended`. Una nueva sesión activa o un estado incierto no confirma el cierre.

El ajuste de formato reside en `javi-aa-format`, un preload C de la fábrica Cinemo con perfil ABI y hashes fijados. Store lo prepara para el siguiente arranque completo conservando el preload de BMW; no se reinicia `aapd` durante la instalación ni para reabrir el panel. El servidor, bajo UID/GID 13006, crea un socket privado por PID/starttime en `/tmp`; el cliente `aa-format.js` valida identidad, propietario, permisos y versión del protocolo. Solo admite los dos perfiles MAIN definidos para las alturas 520 y 572 y la restauración de los márgenes originales observados. No controla IC ni los relays de entrada.

La adquisición se divide en captura preparada, contexto MAIN disponible, ajuste de formato y decodificación con la geometría confirmada. Se retiene un GOP acotado de esa sesión. La entrada se habilita después del primer cuadro publicado y de la disponibilidad del canal táctil. Al ocultar o cerrar se cancela la adquisición y se retira la entrada. El supervisor espera la retirada de los auxiliares y la liberación del formato antes de devolver MAIN. Si el trabajador sale de forma cooperativa, confirma la liberación del formato y comunica solo un fallo de limpieza de captura recuperable, se permite otro intento tras retirar el contexto. El capturador sigue exigiendo su bloqueo exclusivo y la retirada del grupo anterior para armar. Una retirada de formato, entrada o contexto incierta se propaga al servicio e impide otra adquisición.

Mientras esté visible el panel de AA y se reintente la conexión, se conserva un solo anillo del último mapa en memoria compartida y se indica la espera con un círculo animado. El receptor puede reiniciarse durante ese periodo. El primer fotograma válido sustituye el anillo anterior y los controles se reanudan después de validar la entrada. Al ir a otro menú se conserva como máximo un minuto oculto y ocho segundos al volver, con un máximo total de un minuto. El anillo se libera al cambiar de vista, vencer el plazo de reapertura, quedar bloqueada la recuperación o cerrar el servicio. La conexión del teléfono la sigue gestionando iDrive.

El protocolo 3 permite reabrir dentro de la misma sesión nativa con conexión nueva, restauración limpia y REARM con epoch, generación y secuencia exactos. `setStartedNs` conserva como texto el tiempo CLOCK_MONOTONIC de inicio del setter. El productor lo compara exactamente con AAF1. Un GOP que comienza antes de SET alimenta a FFmpeg para reconstruir referencias. Con `-copyts` y `trim`, solo las imágenes con PTS posterior al inicio de SET llegan a la conversión de frecuencia y al recorte. Al faltar la frontera acreditada se requiere un IDR nuevo tras configurar. El tiempo de captura establece el orden de llegada y la recomposición de los márgenes se comprueba en pantalla. El padre vigila el worker independientemente de su propio bucle, con 10 s iniciales y 2,5 s sin actividad posterior. [Filtro trim de FFmpeg 9.0.2](https://github.com/FFmpeg/FFmpeg/blob/n9.0.2/libavfilter/trim.c).

El ensayo del 15-11-2026 mostró el mapa de MAIN en una capa propia del panel izquierdo, manteniendo DriveHub y cockpit. MAIN es `GetDisplay(0)`; el puente AVB del segundo display no sustituye esa fuente. El capturador de la integración deriva de la sonda uprobes/perf, con comprobación de identidad, lease, guardián y límites de memoria. Sus pruebas temporales no acreditan por sí solas la instalación de toda la integración. [Evidencia y pendientes](ANDROID-AUTO-MGU21.md).

Tras publicar la primera imagen, el vídeo con formato acreditado puede quedar quieto mientras el puente mantenga la sesión y el capturador nativo envíe sus informes periódicos. El trabajador distingue una pausa de una interrupción de la captura o de un decodificador que deja de producir imágenes mientras sigue entrando vídeo.

Para FFmpeg enlazado estáticamente con musl, el build declara `-Wl,-z,stack-size=8388608`: la prueba A/B en MGU resolvió un SIGSEGV de decodificación AA al ampliar la pila de hilos. Se mantiene pila RW, no ejecutable. El cambio en el script no sustituye el ELF: antes de publicar hay que reconstruir, comprobar GNU_STACK/dependencias y repetir AA/TDT. No trasladar la capacidad de 8 MiB por hilo a una afirmación de memoria física consumida.

## Qué se programa en cada lenguaje

| Función | Lenguaje y ubicación | Responsabilidad |
| --- | --- | --- |
| Entrada al menú y ciclo de vida OAP | JavaScript compatible con Node.js 8 y XML/JSON RHMI en `apps/javi_carlauncher/` | Registrar el acceso, abrir la página y participar en el ciclo de vida de iDrive. Conservar el ID y los UUID para actualizar instalaciones existentes. |
| Pantalla, foco y gestos | JavaScript compatible con Node.js 8 en `native/javi-carlab/` | Estado de las tarjetas, geometría, animación, dibujo y traducción de toque y FrontCCU a acciones de la app. |
| Captura del mando en iDrive 8 | C++ en `native/javi-ccu-gate/` | Interponer la entrada FrontCCU de `Hmi8` con la ABI de CommonAPI y vSomeIP. El servicio JavaScript controla cuándo se aplica. |
| Tiempo, Noticias, catálogos de Radio y TDT | JavaScript compatible con Node.js 8 | Proveedores, peticiones asíncronas, normalización, selección, caducidad y caché. Mantener descargas y trabajo costoso fuera del camino del toque y del dibujo. |
| Composición gráfica | C en el componente comunitario `mgu-render` | Reutilizar su compositor y el protocolo existente para dibujo, imágenes y vídeo. La lógica visual de BMWLauncher emite órdenes desde JavaScript. |
| Reproducción y procesamiento intensivo | C++ para componentes propios. C para bibliotecas existentes como FFmpeg y sus API | Decodificación continua de audio o vídeo, entrega de fotogramas y procesamiento intensivo que la medición justifique. Ejecutar como proceso auxiliar con ciclo de vida y errores controlados desde JavaScript. |
| Mapa y navegación | JavaScript Node 8 para controles y contratos SOME/IP; compositor C/EGL/GLES existente; puente nativo aislado solo tras validar el motor | BMW calcula rutas, recargas y maniobras. El modo local 0.2.11 exige cartografía BMW y muestra indisponibilidad mientras no haya salida original validada. |
| Telemetría y previsión de energía | JavaScript para estado, unidades, presentación y cálculo a la cadencia del vehículo | Adaptador de lectura por fuente verificada. Un proceso C o C++ puede recoger señales o ejecutar un cálculo intensivo si su interfaz o las mediciones lo requieren. |
| Simulador, pruebas y compilación | JavaScript en Windows, Python para preparar recursos y CMake cuando exista un componente C++ propio | Ejecutar la misma vista y el mismo estado en simulación. Compilar nativos fuera de la MGU y comprobar su compatibilidad con la unidad. |

JavaScript es la opción para lógica de producto, eventos y E/S. C y C++ se reservan para bibliotecas existentes y rutas de CPU o GPU que los necesiten. Para introducir un proceso nativo, documenta el requisito y mide la implementación de referencia. En vídeo mide el ritmo y las pérdidas de fotogramas, en interacción la latencia hasta el primer fotograma, y en ambos CPU y memoria. Repite la misma carga tras el cambio. Reutiliza un componente comunitario si ofrece la interfaz y el comportamiento necesarios. [Bucle de eventos de Node.js](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop) · [Documentación de FFmpeg](https://ffmpeg.org/doxygen/trunk/md_README.html)

## Contratos de integración comprobados en 0.2.14

- El runner OAP ejecuta el bundle en otra VM. En respuestas binarias SOME/IP, validar Buffer con `Buffer.isBuffer` antes de usar `instanceof` de constructores del contexto. El cierre del SDK instalado es `shutdown()`; esperar su finalización antes de crear un cliente sustituto.
- La selección de fuentes por proveedor pertenece al catálogo. Atres prioriza DASH para usar el adaptador MGU validado; mantiene HLS como alternativa y resuelve sus URL temporales de nuevo al cambiar de canal. La vista no decide transportes ni guarda sus credenciales.
- TDT reproduce por toque/OK y conserva navegación del foco con la rueda; sus listas comparten EPG/progreso. Configuración contiene país, duración de información y último canal. Los avisos de navegación/asistente/preacondicionamiento comparten el toast del panel izquierdo. Desde 0.2.16 el servicio pide el perfil alto, condicionado a la instalación y reinicio descritos a continuación.

### Vista alta y límite táctil desde 0.2.16

`display-profile.js` decide el perfil antes de cargar el estado/interfaz. `display-profile-install.js` añade y retira un bloque propio en la configuración local de mgu-render mediante hooks de mgu-deploy >=0.7.0, sin reiniciar servicios. Amplía únicamente `touch_area` a 0,0,2880,840; no modifica `app_area` ni el modo de overlay. Así las demás apps siguen recibiendo el encuadre habitual y BMWLauncher usa PLACE en su propia capa para el lienzo de 1960×572. Las reclamaciones táctiles siguen dependiendo de visibilidad y cesión a la cámara del renderer existente.

El hook crea primero un marcador en `/run`, escribe atómicamente el bloque y comunica reinicio pendiente. Hasta el siguiente arranque el servicio usa 1960×520. Después exige el bloque sin anulaciones para habilitar la vista alta; no infiere que cambiar un archivo haya reconfigurado el renderer activo. Áreas personalizadas incompatibles detienen la activación sin sobrescribirlas. La retirada conserva las demás opciones y restaura el límite previo tras reiniciar. La configuración se consulta una vez al iniciar el servicio, nunca por fotograma. No modifica capas del cockpit. La verificación física de cobertura/toque sigue pendiente.

## Previsión de energía y ensayo de audio desde 0.2.17

### Foco del directo TDT en MGU21

La corrección posterior a 0.2.17 mantiene FFmpeg/PCM/SmartX y adquiere `DynamicMediaPlayerMedia` (servicio `0xb0c0` v1, instancia 1) antes de abrir ALSA. `tdt-focus-session.js` contiene únicamente el contrato observado de adquisición/liberación y lecturas de propietario/conexión/estado. `tdt-focus-process.js` separa propietario y supervisor, ambos Node 8 con el módulo SOME/IP nativo existente; no introduce un addon. `tdt-audio-focus.js` mantiene el permiso desde el proceso de reproducción. El supervisor se conecta antes de adquirir, caduca a los 3,5 s sin renovación y libera únicamente el cliente aleatorio de esa sesión, incluso tras morir el propietario. Ocultar/cerrar, perder foco o agotar reintentos de ALSA devuelve la fuente. No se modifican autoplay, volumen, playlist ni rutas globales. Un estado sin propietario restaurado al arrancar solo se considera libre si está desconectado o conectado con el reproductor parado.

El vídeo y el drenaje PCM no esperan al foco; solo espera la apertura del dispositivo. Los errores nuevos distinguen espera, pérdida y fallo de foco. El usuario confirmó sonido continuo y limpio en ensayos temporales; quedan instalación y ensayo prolongado de la integración. La prueba de archivo descrita debajo sigue sin resolver: MGU21 no anuncia MediaPlayer/OapGenericMedia y Cinemo rechaza la pista del servicio dinámico con un error de recursos. No activar fuentes de avisos ni modificar el firmware como alternativa. [Evidencia de audio](TDT-AUDIO-MGU21.md).

`navegacion-energia.js` comparte el proxy Routing2 del observador y pide `CHARGING_INFO` para todos los segmentos de la ruta activa. Suscripción previa, un único propietario, liberación de la consulta al cambiar ruta/ocultar, respuestas filtradas por ruta y segmento, y caducidad de 30 segundos. Usa porcentajes BMW 0..100, descarta sentinelas y nunca confunde mínimos configurados con previsión. La barra y el resumen de guiado consumen el mismo valor. No extrapola autonomía a partir de SOC; los kilómetros previstos permanecen sin dato. Los paneles se compactan a la izquierda según ruta y paradas vigentes.

La prueba TDT `bmw-sample` captura como máximo 30 segundos, I420 320×180/20 fps y PCM16 estéreo 48 kHz, en el auxiliar. Completa el WAV antes de pedir `playFile`; ~58 MB acotados en `/dev/shm`, directorio propio y limpieza al terminar/cancelar. `tdt-bmw-bridge` conecta con `audio-bmw` OAP por un socket privado: control/reloj sin transportar píxeles ni PCM en JSON. El vídeo sigue tiempo BMW; el modo directo conserva su implementación. No se inicia automáticamente ni al instalar ni al recuperar el último canal. Un modo de prueba no convierte un archivo finito en directo continuo.

El propietario comprueba fuente 1046/salida 1024 por nombre, rechaza una fuente ocupada y `E_ALREADY_EXISTS`, y solo libera el ID conectado por él. STOP requiere la ruta exacta del archivo propio. Keepalive, límite de sesión, desconexión y ocultación terminan la prueba; shutdown del SDK es preferido a dispose. No cambia volumen ni usa canales de avisos. La unidad probada no anuncia `OapGenericMedia` incluso después de conectar; ese límite se muestra como servicio no disponible.

## Límites entre componentes

- **Entrada y vista.** `drivehub-state.js` recibe gestos y eventos del mando. `drivehub-view.js` dibuja la pantalla y `drivehub-session.js` los conecta al renderizador. En ID8 el OAP observa FrontCCU y envía la entrada a la sesión por un socket local accesible por su UID. El giro cambia de tarjeta mientras Radio muestra la emisora actual. Con la lista abierta por OK o toque, el giro recorre las filas y se devuelve al carrusel al cerrar la lista. En TDTWorld el giro cambia el canal y las inclinaciones verticales recorren la programación. Las inclinaciones verticales también actúan en Tiempo y Noticias. La sesión reclama el área de contenido para gestionar los toques y ofrece una casita para volver al contexto anterior de iDrive. [Protocolo de dibujo, toque y mando](https://github.com/robertnisipeanu/mgu-store/blob/main/native/mgu-render/PROTOCOL.md)
- **Datos y red.** `drivehub-data.js` adapta Open-Meteo y los RSS, mantiene la caché y proporciona datos a la sesión. `drivehub-network.js` ejecuta las descargas en un proceso con el UID OAP y usa la conexión de `mgu-uplink`. El servicio comprueba el permiso de la app instalada y repone su entrada individual de red si el instalador difiere el alta al siguiente arranque. La vista distingue carga, dato disponible y último dato disponible sin conexión. Las fuentes futuras deben indicar origen, hora, unidades y validez cuando esos campos afecten a lo que se muestra. Las peticiones tienen límites de tamaño, duración y concurrencia. [Open-Meteo](https://open-meteo.com/en/docs) · [mgu-uplink](https://github.com/robertnisipeanu/mgu-store/tree/main/native/mgu-uplink)
- **Telemetría.** Verificar los campos del catálogo MGU21 en el i4 y compararlos con el cuadro antes de incorporarlos a DriveHub. El OAP usa getters y suscripciones SOME/IP con permisos por campo. Repite los getters sin solapar peticiones al mismo campo y entrega las muestras al renderizador por un socket Unix accesible por el UID de la app. Durante el proceso del motor, el cuadro, Trayecto y la franja **Ahora** conservan los valores numéricos validados hasta recibir otros válidos. Trayecto indica «Última lectura» cuando reutiliza métricas y descarta los datos del viaje anterior al detectar un reinicio de sus contadores. Los diagnósticos indican edad, caducidad o error de la muestra original. El GPS, las previsiones, el precalentamiento, el historial y los cálculos siguen consultando sus fuentes vigentes. [Lecturas candidatas y prueba en el i4](TELEMETRIA-MGU21.md)
- **Potencia HV.** La sonda de diagnóstico usa la pasarela TASU de la MGU para leer los dos identificadores de tensión y corriente del SME. El adaptador fija los identificadores, el destino y el servicio UDS de lectura. Consulta un par por ciclo con BMWLauncher visible y entrega potencia, tensión y corriente por el canal de telemetría existente. [Lectura y prueba de potencia](TELEMETRIA-MGU21.md#potencia-de-la-batería-hv)
- **Procesos auxiliares.** Para un nuevo motor residente, usar un socket Unix local con mensajes de control pequeños y versionados. Para una tarea puntual vale un proceso con entrada y salida acotadas. El cliente maneja inicio, estado, errores, cancelación y cierre. Los fotogramas siguen el transporte de imágenes, pixmaps o vídeo soportado por `mgu-render`, según el caso. Mantener cada proceso con los permisos de su tarea y evitar añadir módulos nativos ligados al ABI de Node.js 8 cuando basta un proceso separado. [Protocolo del renderizador](https://github.com/robertnisipeanu/mgu-store/blob/main/native/mgu-render/PROTOCOL.md)
- **Compatibilidad.** Los módulos que van a la MGU deben cargar en Node.js 8.16.2 como referencia local y deben comprobarse con la versión efectiva de la unidad cuando esté disponible. Node 8 está fuera de mantenimiento. Aislar entradas externas y verificar la sintaxis y las API de cada dependencia. Para binarios, validar CPU, cargador, glibc, libstdc++, EGL/GLES y dependencias en el entorno objetivo. El build publicado de `mgu-render` usa Linux x86-64 y una base Ubuntu 18.04 con glibc 2.27. Es una referencia de compatibilidad, que se debe comprobar para cada binario nuevo. [Historial de Node.js](https://nodejs.org/en/about/eol) · [Build de mgu-render](https://github.com/robertnisipeanu/mgu-store/tree/main/native/mgu-render#build-and-test) · [Toolchains de CMake](https://cmake.org/cmake/help/book/mastering-cmake/chapter/Cross%20Compiling%20With%20CMake.html)

La captura exclusiva usa `javi-ccu-gate`, declarada como dependencia de la app y protegida por el mecanismo de arranque de MGU Store. El servicio renueva el permiso cada 200 ms mientras confirma el contexto de BMWLauncher (máximo 800 ms desde su observación), su capa visible con toque, un destino de retorno y una suscripción activa del OAP al mando. El OAP anuncia esa suscripción antes del primer giro. Si falla el proxy, cierra el socket y retira el permiso. El filtro modifica la copia de FrontCCU que recibe `Hmi8`. La pérdida de cualquiera de esas condiciones devuelve la entrada a iDrive. Si el servicio queda bloqueado, el permiso caduca en 700 ms. La identidad OAP se descubre asíncronamente y se cachea cinco segundos; el mapa del proceso Hmi8 se comprueba cada dos segundos sin bloquear el bucle. El diagnóstico distingue captura activa y requisito ausente. [Mando de iDrive 8 en MGU21](MANDO-MGU21.md)

RSS se normaliza en JavaScript con respuestas limitadas. La sesión comparte una cola de fotografías con una descarga/decodificación activa y hasta ocho pendientes. La decodificación JPEG/PNG y el reescalado viven en un auxiliar separado; comprueba vigencia antes de descargar y antes de decodificar. El resultado RGBA tiene dimensiones conocidas. Las cancelaciones no se cachean como fallos permanentes. El redibujado usa imágenes ya listas. [Mediciones y auditoría del runtime](AUDITORIA-RUNTIME.md)

## Decisiones por funcionalidad

### Reloj y entrega de audio en la TDT en directo

El worker arranca el audio con la primera precarga de imagen. Un temporizador independiente repone el PCM cada 50 ms, por orden y con un adelanto máximo de 100 ms sobre el reloj de presentación. El auxiliar intenta una escritura parcial cuando ALSA devuelve `EAGAIN` y anuncia hueco. Si el cliente solicita el reloj y ALSA comunica un retardo válido, el auxiliar emite las tramas aceptadas y pendientes una vez por cada 2.400 tramas como máximo. El vídeo sigue esa posición. Al faltar informes durante 250 ms el reloj monotónico permite continuar. La voz y los auxiliares sin reloj conservan su protocolo.

El retraso al pintar puede descartar imágenes. Las muestras de sonido conservan su orden. Una espera breve de la tubería retiene el audio en la cola de decodificación. Si la cola alcanza su nivel alto y hay más de medio segundo ya vencido, se retira ese auxiliar antes de agotar el margen de un segundo reservado para FFmpeg. Si la cola tiene espacio se mantiene el plazo de 2,5 s sin drenaje. Los últimos contadores válidos de ALSA y las retiradas por presión siguen disponibles después del cierre del auxiliar.

### Recuperación de conexiones y entrega PCM · 0.2.22

Telemetría posee una generación por servicio: construcción, inicialización, disponibilidad, getter y suscripción tienen un plazo de ocho segundos. Un fallo inicial vuelve a intentar la conexión a los dos segundos; una suscripción rechazada se reintenta sin duplicar las aceptadas. El cierre cancela temporizadores y respuestas pendientes, libera suscripciones y usa `shutdown()` del SDK (o `dispose()` en adaptadores). No se reemplaza un proxy mientras su cierre esté pendiente o haya fallado. Las muestras anteriores conservan su edad; no se convierten en datos recientes al reconectar. El socket de informe se retira tras cinco segundos sin progreso.

AA espera contexto HMI reciente antes de capturar y hasta cuatro segundos si caduca durante identidad/armado. Ocultar cancela la espera y una respuesta tardía no adquiere foco. Las retiradas inciertas de captura/formato/foco siguen bloqueando la adquisición. No se reintenta automáticamente sobre otra fuente.

La vista de espera de AA reutiliza `mgu-render` y los estados de la integración. Usa el reloj de dibujo de la sesión durante la espera visible, con un ciclo de cuatro segundos y pausa de repintado rápido entre secuencias. Cambiar de panel, abrir Ajustes, iniciar la proyección u ocultar el launcher desactiva la animación. Una reapertura breve o un fallo de vídeo con la sesión visible puede conservar el último fotograma hasta ocho segundos con el aviso de reconexión. La integración retira la entrada y decide cuándo liberar el anillo. Si MAIN deja de estar disponible, vuelve la espera.

PCM conserva como máximo 19.200 bytes (100 ms de estéreo S16LE a 48 kHz) mientras espera `drain`. Se entregan por orden sin empalmar un hueco con audio posterior. Desbordamiento o error retiran únicamente el auxiliar de audio y aplican el presupuesto de reintentos existente. `pendingBytes` distingue espera de descarte; contadores y entrega a tubería no acreditan altavoces. No cambian el compositor, FFmpeg, ALSA ni el arbitraje BMW.



### Invalidación y recuperación de la revisión 0.2.11

La geometría de `navigation-model` se trata como inmutable: reemplaza el array cuando cambia la ruta. La UI compara esa identidad y una firma pequeña de coordenadas de resultados/paradas/posición, sin serializar la ruta completa por fotograma. El trazado y los rótulos del guiado comparten las coordenadas Mercator por identidad del array. Radio indexa la lista recibida y cachea filas por identidad de lista, filtros y revisión de favoritos locales; las publicaciones sustituyen arrays, no los mutan. Mantener las invalidaciones al cambiar filtros desde el asistente y al caducar la fuente.

La sesión comprueba visibilidad tanto para CCU del renderer como para OAP. Suspender invalida fotos pendientes; una respuesta antigua no debe consumir CPU ni volver a publicarse. El asistente pide el catálogo mediante `prepareChannels`, con espera cancelable de hasta 12 segundos; una consulta no carga EPG ni declara inexistente un canal mientras espera red. El editor conserva borrador enmascarado hasta confirmación de guardado. El propietario impone un plazo de escucha de 35 segundos independiente del auxiliar; PCM16 viaja en bloques de hasta 48.000 bytes y un fallo de salida no cancela el texto ni provoca un nuevo auxiliar por cada fragmento; se reintenta tras una nueva petición explícita. [Evidencia, medidas y regresiones](AUDITORIA-INTEGRAL.md).

### Trayecto y cuadro de instrumentos

El cuadro carga la cartografía BMW de marcha libre por ventana y nivel. El lector NDS accede a páginas SQLite comprimidas y archivos de la base activa en solo lectura. El trabajador separa esa E/S y el decodificado del bucle de interfaz. Las teselas compartidas se conservan en caché, con prioridad para la zona visible tras girar la cámara y un margen adelantado al movimiento. El coche usa su GPS normalizado para posición y rumbo. La curva conserva el zoom en parado y los tiempos de transición de CarLauncher. BMWLauncher limita cuánto se aleja la cámara en marcha y filtra variaciones de hasta 3 km/h. El cuadro interpola el cambio durante 450 ms con la misma selección de teselas y detiene la animación al ocultarse. La paleta base del mapa se extiende bajo las lecturas y el fondo de potencia se compone al 70 %. [Origen y validación](NAVEGACION-MGU21.md#mapa-de-marcha-libre-por-gps-en-0244).

La superficie del mapa usa las mallas BMD de suelo, tejido urbano y agua interior. Sobre las teselas con malla de tierra se compone primero el fondo de mar. El nivel 9 aporta una base más amplia a la costa, con las teselas de mayor nivel por encima. Las vías conservan su propio nivel de respaldo, aunque aparezcan superficies más detalladas. El trabajador aplica presupuestos independientes a vías y superficies y envía la geometría completa de cada grupo seleccionado. La caché conserva ambos grupos al recibir una respuesta incompleta del mismo producto y descarta primero la geometría alejada. El cuadro pinta la superficie antes de vías, coche y lecturas.

El botón HV situado a la izquierda de Datos usa `preconditioning-ui.js` para estado/entrada y las aspas que comparte con el testigo del cockpit. `preconditioning-model.js` valida el estado que llega por `telemetry.sock`; el canal admite en sentido inverso únicamente una orden explícita `precondition`, con identificador y booleano. `preconditioning-bmw.js` posee el proxy de `PredictiveThermalManagement`, su consulta cada dos segundos, suscripción, deduplicación y confirmación. El permiso de escritura se limita a `operationMode`. ON pide manual (o manual+automático si ya había automático); OFF pide desactivado, también para una preparación automática. No se acciona directamente ningún calentador ni refrigerador. El botón solo cambia de selección tras recibir feedback válido; muestra espera, rechazo o falta de estado. No se reenvían órdenes al reconectar ni se apaga al cerrar la app. Véase [contrato y límites](TELEMETRIA-MGU21.md#botón-de-preacondicionamiento-hv).

`vehicle-readings.js` convierte las señales con sus unidades y aplica su caducidad en un solo sitio. El consumo instantáneo se obtiene de la entrada activa de `ResetLogic3.bcDataAll`, con su unidad BMW y signo; no se convierte en potencia de batería. `potencia-hv.js` mantiene separada la consulta de tensión/corriente: plazo acotado del método TASU y plazo de respuesta SME desde su aceptación, con cierre del proxy antes de reintentar un método bloqueado. Trayecto y el cuadro consumen el mismo modelo. `ResetLogic3.bcDataAll` identifica Inicio de viaje, Última carga, Individual y Desde fábrica. La temperatura HV, el precalentamiento y el estado para carga rápida tienen señales independientes. Los avisos térmicos reproducen el estado comunicado por el coche, incluido el carácter condicional. La franja de ruta usa las previsiones BMW de la ruta activa cuando están disponibles; fuera de ella oculta sus paneles. [Escalas y señales](TELEMETRIA-MGU21.md)

Trayecto sigue el modelo de sesión y lectura conjunta de `VehicleTripSessionRepository` de BMWLauncher Carlinkit (`427786f4`) y `TripSnapshot` de DriveHub (`2a7755a`). La sesión del motor recibe y conserva las seis métricas aunque la vista central esté cerrada. Los contadores proceden de Inicio de viaje y la media histórica de Desde fábrica. La energía se estima a partir de la media y la distancia con unidades compatibles. La temperatura exterior, la temperatura HV y la altura actual conservan la caducidad de sus fuentes. Si se pierde la telemetría de los contadores, la tarjeta identifica la última lectura hasta que la muestra cumple treinta segundos.

El motor conserva el resumen normalizado y hasta 6.000 alturas GPS válidas, una cada diez segundos, en un único archivo que sustituye mediante escritura atómica. El gráfico conserva los extremos de las muestras dentro de cada intervalo de pantalla para acotar las órdenes de dibujo. Al reiniciar el motor recupera el historial de altura en el mismo arranque de la MGU si la duración y la distancia disponibles siguen siendo coherentes con el registro guardado. Una reducción del contador BMW abre otro historial. Los contadores vigentes se vuelven a leer del coche.

El servicio carga el cliente de la herramienta opcional `cluster-render` desde su instalación. El destino `widget` de ID8 anuncia un lienzo de 2240 × 896. El encuadre mide 1320 × 712 en (400, 143), con un píxel por píxel del destino. El mapa se proyecta con un ancho de 1025 píxeles y se difumina del píxel 819 al 1024, sobre el fondo de las lecturas. La telemetría ocupa el rectángulo (1219, 185, 501, 620), con un ancho de lecturas de 335 píxeles y el fundido hasta x=1720. Cuando cambia el mapa, su rectángulo se envía con las lecturas del solape ya compuestas. Las bandas que también cambian se envían a su derecha en la misma actualización. Cuando solo cambia una lectura se envía su banda completa sobre el fondo compuesto en caché. El encuadre se ajusta a la vista normal. En la vista M el KOMBI puede recortar las lecturas que sobrepasan x=1530. [Cluster renderer para ID8](https://github.com/robertnisipeanu/idrive-apps/tree/9da968c8644ef4f6bcce174b0836f9f24d8db7fb/native/cluster-render#idrive-8)

El motor ofrece el widget desde el arranque y mantiene la conexión hasta el cierre del servicio. Con el destino aparcado, se conserva la imagen anunciada y se detienen las actualizaciones de píxeles. El diagnóstico usa la negociación y los eventos de capa y destino. La selección de la versión publicada se hace desde Contenido con el volante.

El motor pide el widget cuando la vista central está confirmada. Si el renderer comunica que un widget visible pasa a `parked`, el motor puede volver a solicitar el foco en el mismo evento. Deja un segundo entre solicitudes de recuperación ante nuevas retiradas y cuatro segundos entre reintentos sin confirmación. Una renovación por segundo prolonga una petición activa y su ausencia la hace caducar en tres segundos. Al salir a iDrive o quedar cubierta la vista, el motor deja de pedir foco. Durante una llamada se conserva el margen de recuperación acotado y se permite una nueva solicitud al volver. [Compilación, protocolo y pruebas](tools/cluster-render/README.md)

`mguAppStartType: autostart` permite observar la telemetría y el guiado desde el arranque de la plataforma. Las órdenes de navegación y preacondicionamiento, el mando, la radio y el audio se habilitan con la visibilidad central efectiva. La potencia HV usa las consultas existentes cuando se muestra BMWLauncher o cuando el cuadro confirma su capa. Para esto último el motor renueva un permiso independiente que caduca después de 2,5 segundos. [Código de mgu-deploy 0.7.0](https://github.com/robertnisipeanu/mgu-store/blob/mgu-deploy%400.7.0/deploy/unit/mgu-deploy.js#L2363)

En la fila de temperatura HV, la batería de dos bornes se alinea a la izquierda del valor. El ventilador se dibuja más a la izquierda solo mientras una muestra vigente de `statusPredictiveThermalManagement` indique precalentamiento activo. Los cambios de ese estado actualizan la banda de batería del widget y centran la fila con los elementos visibles.

La sesión posee un único pronóstico para la tarjeta Tiempo y el cuadro. `weather-location.js` recibe la posición GPS y consulta Open-Meteo cada diez minutos o tras un desplazamiento de un kilómetro, con una comprobación por minuto. En paralelo, `GetFeatureInfo` del IGN identifica el municipio que contiene el punto. La localidad se presenta con el nombre municipal. Al arrancar se restaura el último pronóstico guardado con su localidad, fecha y posición, incluso si faltan GPS y conexión. Se conserva sin límite de edad hasta que llega un reemplazo válido. Si el pronóstico guardado ya tiene municipio, el reemplazo requiere un nuevo pronóstico completo y un municipio confirmado para la misma posición. La tarjeta indica «Sin actualizar» por separado mientras usa datos antiguos. El pronóstico se actualiza mientras se muestra la vista central o el widget del cuadro. [Unidades administrativas del IGN](https://www.ign.es/wms-inspire/unidades-administrativas?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities)

La tarjeta muestra las tres próximas horas en una fila con margen lateral. Un toque en esa fila desliza la previsión de tres días desde arriba y otro toque recupera las horas. Ambos contenidos comparten el área de dibujo y de toque. La salida y la puesta de sol se agrupan a la izquierda en la última línea. El código diario procede de Open-Meteo y los iconos meteorológicos de ambas pantallas usan `cockpit-weather.rgba.gz`, que la tarjeta carga bajo demanda. El arte se genera con `python tools/Preparar-ArteCockpit.py <BMWLauncher-Android>` y Pillow. [API de previsión de Open-Meteo](https://open-meteo.com/en/docs)

### DriveHub, Radio y TDTWorld

Cada actualización de Tiempo posee sus descargas de pronóstico y localidad. Se cancelan juntas al perder el último consumidor o quedar obsoleta la posición. El relay DASH reutiliza la selección del MPD solo para la primera lectura de cada pista en el arranque. Las siguientes consultas de pista vuelven a la fuente en directo. [Mediciones y escenarios](AUDITORIA-CONCURRENCIA-MGU21-2026-12.md)

Radio separa contratos/normalización (`radio-datos.js`), proxies y órdenes OAP (`radio-bmw.js`), transporte (`radio-model.js`), estado (`radio-ui.js`) y dibujo (`radio-view.js`). Al abrir la app, fuera de TDTWorld, MediaSource activa una fuente FM/DAB anunciada por BMW. TunerFmAmDab sintoniza mediante el identificador y la posición vigentes de la emisora. El sonido continúa al ocultar la tarjeta. Se leen favoritos y destacados de BMW. El filtro y los favoritos propios se guardan de forma privada en BMWLauncher. Música y deportes usan PTY europeo. Se priorizan logos del sintonizador y se usa el catálogo local de DriveHub cuando hay una coincidencia. El espectro es decorativo. [Contratos y prueba física pendiente](RADIO-MGU21.md).

TDTWorld ocupa una página de ancho completo como Noticias. `tdtworld.js` gestiona canales, programación, ajustes persistentes y el ciclo de reproducción. `tdt-catalog.js` lee TDTChannels para España, IPTV-org para los demás países y el formato EPG compacto de TDTWorld. Los datos de `tdtworld-data.js` se usan en el simulador sin `--live`. La guía y el índice de fanart se validan con sus SHA-256 antes de sustituir la caché de cada país. El auxiliar de la guía lee la caché acotada, descomprime y analiza los dos índices fuera del hilo de interfaz. Devuelve lotes pequeños, comparte la programación de los alias del mismo canal y se cancela al ocultar TDT o cambiar de país. El fanart se busca por canal y hora de inicio y se descarta si llega tras cambiar el foco. El giro mueve la selección, arriba y abajo recorren la programación y el deslizamiento horizontal vuelve a Noticias.

El catálogo sigue la prioridad por país de TDTWorld para Carlinkit, incluida la caché local. Los canales sin rango mantienen el orden del proveedor. Las siete emisiones Mediaset verificadas usan la resolución anónima oficial cuando falta HLS/DASH directo. Cuatro canales locales disponen de una alternativa HLS pública de Carlinkit. El catálogo español mantiene por separado los nombres que comparten un ID de guía. La consulta se ejecuta en un auxiliar con el UID de la app y el DNS de uplink, se cancela al salir o retunar y el manifiesto se entrega de forma temporal al reproductor existente. Back y «Volver» cierran la emisión y devuelven a la lista con el canal enfocado.

Tiempo y Noticias mantienen sus modelos, proveedores y estados propios dentro del mismo carrusel. Para nuevas tarjetas, reutiliza el foco, la entrada y el dibujo comunes. Trayecto usa la telemetría validada. Radio usa el sintonizador FM/DAB original mediante el adaptador descrito debajo.

`tdt-player.js` abre HLS y DASH con el UID de BMWLauncher a través del proxy de `mgu-uplink`. Con un renderer que anuncia `info.videoNv12`, el worker comprueba el nodo de render de la MGU21. `tdt-demux` recibe el canal una vez, entrega PCM estéreo de 48 kHz al reproductor y pasa solo el vídeo AVC con sus marcas de tiempo por una tubería MPEG-TS a `tdt-vaapi`. El auxiliar usa VA-API para decodificar y escalar, descarga los planos Y y UV y rellena las bandas cuando lo exige la proporción. El worker publica NV12 de 640 × 360 a 20 fps en tres ranuras MGVF. `mgu-render` compone la tarjeta con la operación 19. [Protocolo de vídeo](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/PROTOCOL.md#video)

El auxiliar de vídeo conserva el UID OAP y recibe el grupo de vídeo solo cuando `/dev/dri/renderD128` es un dispositivo de carácter del grupo 44 con lectura y escritura para el grupo. Su único protocolo compilado es la tubería. La falta de capacidad, acceso o soporte del códec, y los fallos del auxiliar activan FFmpeg software con salida I420. Si falla la GPU durante un directo, se conserva la imagen anterior hasta publicar el primer cuadro del nuevo formato. `JAVI_TDT_GPU=off` fuerza software para comparar la misma emisión. La sonda Intel anterior llegó a decodificar 100 cuadros AVC en este i4. La validación del directo completo queda pendiente. [Validación de TDTWorld](TDT-VALIDACION-MGU21.md)

El motor gráfico incluye FFmpeg 9.0.2 compilado como ejecutable estático x86-64 con musl y decodificación por software. El servicio usa su ruta absoluta y el almacén CA del paquete. Si la lista HLS anuncia resoluciones, elige la variante más grande que cabe en la salida del decodificador, o la más pequeña disponible si todas la exceden. FFmpeg toma vídeo y audio del mismo programa. La MGU acumula dos segundos de vídeo decodificado antes de presentarlo a un ritmo fijo, con un máximo de cuatro segundos y reutilización de memoria. El PCM sigue el ritmo de presentación y se drena aunque su salida se atasque. El reproductor conserva el último fotograma mientras repone el búfer o reconecta. [Receta y licencias](native/javi-carlab/bin/SOURCES.txt) · [Ritmo de lectura de FFmpeg](https://ffmpeg.org/ffmpeg.html)

La presentación continua vive en `tdt-worker.js`, separado del hilo de interfaz. `tdt-process.js` controla su ciclo de vida y comunica únicamente rutas de anillo, estados y contadores. Los fotogramas siguen en memoria compartida. El reloj usa `process.hrtime` y plazos compensados; no depende del redibujado de tarjetas. Al cerrar o caer el auxiliar, el padre libera proxy y anillo. El catálogo TDT se carga al entrar por primera vez en su tarjeta. La simulación visual conserva el reproductor en proceso; la prueba de transporte ejecuta el auxiliar real.

La cola llena aplica contrapresión al stdout del decodificador y conserva el resto del chunk; no descarta por adelantado los cuadros de una ráfaga. En MGU la entrada queda sin `-re` y la presentación se limita por el reloj/cola; la previsualización mantiene entrada acompasada. El descarte por retraso del reloj sigue siendo distinto del control de capacidad. Medir también imágenes repetidas: avanzar la secuencia MGVF no demuestra que el contenido cambie.

El PCM decodificado también puede adelantarse al vídeo. Su cola conserva el límite de cinco segundos; aplica contrapresión al productor al alcanzar cuatro segundos **solo si hay al menos dos segundos de vídeo acumulado**. Reanuda al bajar a dos segundos de PCM o al faltar reserva de vídeo. Esta regulación depende de las colas, nunca de la disponibilidad de ALSA: el reloj sigue consumiendo PCM si el dispositivo falla. El cierre libera ambas tuberías. Se contabilizan por separado desbordamiento, saltos de reloj, falta de PCM y descartes de salida por arranque/bloqueo. No aumentar búferes ni llamar «sin pérdidas» a una prueba que solo cuenta fotogramas. [Medición local y límite físico](TDT-AUDIO-MGU21.md).

Para DASH AVC/AAC con `SegmentTemplate`, `tdt-dash.js` conserva una representación de vídeo ajustada al panel y una pista española, sin modificar su línea temporal. `tdt-dash-relay.js` vive dentro del proxy OAP y mantiene allí las descargas HTTPS verificadas con el almacén CA del paquete. Reescribe solo plantillas registradas a HTTP de loopback protegido por una capacidad aleatoria por reproducción; no expone un proxy de URL arbitraria para los segmentos. Descarga y XML están acotados y se cancelan con el propietario. El manifiesto usa longitud explícita. Otros perfiles conservan la ruta original; no se intenta descifrar contenido protegido. [Pruebas MGU y límites del transporte integrado](TDT-VALIDACION-MGU21.md).

El auxiliar `tdt-pcm` carga `libasound.so.2` de la MGU y abre el destino de medios frontal mediante `plug:smartx`. Reintenta escrituras temporales durante un tiempo acotado. Informa por separado si la salida se bloquea o devuelve un código de error. `tdt-audio.js` drena PCM aunque falle el destino y permite hasta tres reintentos independientes de su auxiliar, con espera creciente. Se conserva la ruta de audio hasta verificar el comportamiento de SmartX y el foco de medios en el i4. [Interfaz PCM de ALSA](https://www.alsa-project.org/alsa-doc/alsa-lib/group___p_c_m.html) · [Evidencia estática y límites de verificación](AUDITORIA-RUNTIME.md)

La investigación del reproductor nativo usa una sonda manual independiente, no un backend activado en producción. TempMedia concede foco con heartbeat cero en esta unidad, pero seleccionar pista 0 deja el reproductor detenido: la primera pista es 1. La sonda corregida posee/restaura su token y autoplay, con vigilante independiente. El PCM SmartX de producción sigue sin validación audible. [Contrato y evidencia](TDT-AUDIO-MGU21.md).

### Mapa, rutas y Android Auto

Separar la vista del mapa, la posición, el cálculo de ruta y el guiado. Definir la salida de ruta alrededor de geometría, maniobras, distancia, duración y progreso. La previsión de carga consume esos datos y telemetría validada. Los modos de prueba pueden usar una ruta y una posición reproducibles.

La implementación local 0.2.11 separa el observador OAP (`navegacion-bmw.js`), las operaciones (`navegacion-acciones.js`) y las indicaciones (`navegacion-indicaciones.js`). Los módulos `navigation-*` del servicio validan mensajes, gestionan cámara/paneles y dibujan el mapa. El canal Unix privado está limitado a 128 KiB por muestra y 64 KiB por orden. Solo se permite una operación; las búsquedas tienen sesiones/vistas propias y el cálculo una sesión propia. Una ruta iniciada no se elimina por ocultar la app. Las preferencias de recarga y carreteras se aplican a nuestra ruta, no se escriben en la configuración global.

Los paneles Carlinkit comparten geometría con la cámara y los hitboxes en `navigation-layout.js`; `navigation-scene.js` elige marcadores y trazado por identidad de ruta. No ajustar el mapa al área tapada por la lista. Las coordenadas de resultados se completan con una consulta de fondo cada vez, caché limitada a la sesión y descarte tras cierre/reemplazo; no bloquean la presentación de la lista ni autorizan guiado. Los iconos vectoriales de la referencia se rasterizan en PC y se cargan asíncronamente en un atlas propio del proceso, sin parsear SVG/XML en la MGU. Detalle, discrepancias y pruebas en [NAVEGACION-INTERFAZ.md](NAVEGACION-INTERFAZ.md).

El modo Navegación BMW solo admite cartografía local instalada en la MGU. Para los modelos con altura, el auxiliar prioriza las hojas visibles con la cámara del mapa principal y el dibujante agrupa sus caras por fotograma sin alterar el orden de profundidad. Un giro puede renovar solo la selección 3D que alcanzó su presupuesto. El cliente conserva las mallas hasta recibir la selección de la vista vigente y usa una revisión separada de la geometría geográfica. El auxiliar prepara sus coordenadas e iluminación y el mapa principal recibe las mallas con vértices compartidos. `navigation-bmw-map.js` usa el lector regional NDS del cuadro en un proceso propio que se suspende al dejar de verse el mapa central. La perspectiva define la ventana de lectura, el recorte de superficies y la conversión inversa para arrastrar. La caché cartográfica es volátil y el grabador reutiliza los comandos de geometría mientras la vista permanece estable. El mapa principal conserva la última colocación de rótulos cuando coinciden la cámara, las fuentes y los obstáculos. La medida del texto se asocia a la vida de cada tramo BMW para reutilizarla al mover el mapa. El cálculo y el guiado siguen en BMW. La geometría activa se valida contra el destino y las previsiones ausentes se indican con guiones. [Diseño y verificación](NAVEGACION-MGU21.md).

Al alejar el mapa principal se reserva primero la ventana regional de
nivel 9 con respaldo de nivel 11. En la vista completa de un itinerario
por debajo de zoom 10, se usan los niveles 7 y 9. Al acercarse, las teselas
regionales del mismo producto y zona se vuelven a proyectar con la cámara
nueva mientras falta red o terreno a mayor detalle. La selección de vías
evita duplicar la representación de la región y el terreno más fino se
pinta sobre el general. La red regional se excluye del descarte de
duplicados de Routing en las vistas cercanas.

El mapa principal conserva el terreno por producto, tesela y clase.
La proyección identifica las teselas del panel y el auxiliar reserva
espacio para su tierra, mar y agua interior o litoral. Después añade
clases completas por proximidad visual y usa el sobrante para la
precarga. La prioridad acompaña las peticiones existentes. Al
estrechar la ventana, las clases nuevas se incorporan a la tesela
ya visible. Una lectura
completa puede actualizar la parte de una clase que llegó de un solo
miembro. Un fallo de decodificación del terreno marca la lectura como
incompleta y permite reintentar sin perder lo que ya se puede dibujar.
[Reproducción](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-del-terreno-durante-el-zoom).
[Prioridad en la primera lectura](MAP_RENDERING_QUALITY_TRACKER.md#terreno-visible-en-la-primera-lectura).

El auxiliar confirma las clases de terreno que el mapa principal
ya recibió completas para el mismo producto NDS. Si cabe otro paquete
de terreno en la caché, el presupuesto se dedica a clases nuevas,
con prioridad para las teselas del panel. Si aún queda terreno visible
que cabe en ese presupuesto, el navegador puede pedirlo una vez después
de grabar el primer cuadro. El auxiliar reutiliza la malla ya leída y
mantiene la petición de nombres y el callejero en curso. Cambiar de
ventana u ocultar el mapa invalida la ampliación anterior. El auxiliar
suelta por secuencia su referencia a las mallas si la ampliación se
descarta antes de utilizarla.
[Renovación y pruebas](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-clases-de-terreno-completas).

La respuesta de terreno indica qué teselas tienen algún miembro pendiente.
El navegador principal usa las máscaras terrestres y las teselas de mar
abierto para deducir el fondo únicamente cuando su tesela está completa.
Mientras tanto conserva el fondo de la escala anterior y dibuja las
superficies explícitas que ya han llegado.

Al renovar una ventana del mapa principal, el auxiliar omite las vías
BMD que el cliente ya tiene con la misma firma y el mismo producto NDS.
También puede confirmar la selección vigente del callejero Routing.
Los nombres se actualizan por su propio camino. El lector separa la
revisión de las teselas base de la revisión general de geometría. Si
solo cambia Routing, el mapa principal reutiliza las órdenes de terreno,
relieve y líneas de fondo con la misma cámara y el mismo tema.
Una selección vial conserva sus grupos y uniones si el origen y orden
de todas sus capas siguen siendo los mismos. Si cambia el terreno pero
siguen siendo válidas la proyección y la composición de las vías, el
mapa también reutiliza la grabación de carreteras y túneles.
[Evidencia](MAP_RENDERING_QUALITY_TRACKER.md#renovaciones-de-la-misma-geometría).

En el mapa principal, el auxiliar puede sustituir un anillo BMD por
su trazado Routing completo. Exige continuidad en el sentido de
circulación y correspondencia geométrica en ambas direcciones.
La misma revisión transporta los arcos nuevos y las geometrías
BMD exactas que reemplazan. El cliente aplica ambas a la vez al
seleccionar las vías del panel. Si un reemplazo no cabe completo,
se conserva el tratamiento normal de sus tramos.
[Reproducción](MAP_RENDERING_QUALITY_TRACKER.md#selección-de-un-solo-anillo-bmw).

Si una lectura indica que faltan líneas de una celda local, el mapa
principal conserva la red completa del padre más próximo que atraviese
esa celda. Dentro de ese padre usa una única representación de las vías
hasta confirmar el detalle. Las celdas vecinas conservan su propio nivel.
La selección tiene efecto solo en las vías BMD del mapa principal.

La traza opcional del mapa central mide el dibujo del panel BMW, el
cuadro completo y la llamada al cliente del Renderer. La recepción,
el dibujo nativo, el commit y el callback se miden con la traza de
Renderer. Los dos registros usan reloj monotónico y se analizan
por separado en el PC.
[Captura y análisis](MAP_RENDERING_QUALITY_TRACKER.md#medición-del-mapa-central-en-la-unidad).

Si una vista central supera los 40.000 vértices de líneas, el
auxiliar reserva espacio para las vías principales de las teselas
visibles y sus padres. Después incluye las líneas de ferri, hidrografía
y ferrocarril que se dibujan a esa escala, y continúa con el callejero
visible y la precarga. Usa los estilos vigentes para determinar las
clases visibles. Cada tramo se envía entero y la respuesta marca las
teselas recortadas por presupuesto.
[Comparativa](MAP_RENDERING_QUALITY_TRACKER.md#prioridad-de-las-vías-visibles-en-panorámica).

Aunque se mantengan las mismas teselas en la ventana solicitada,
el giro puede hacer visible una de las que se habían recortado.
El mapa central comprueba las teselas de la proyección y las clases
de líneas del zoom actual. El auxiliar devuelve solo las líneas de
hasta cuatro teselas por lectura complementaria. El cliente conserva
el terreno y el titular de la lectura de nombres. Un resultado
antiguo o con una red ya verificada queda fuera de esta actualización.
[Reproducción](MAP_RENDERING_QUALITY_TRACKER.md#red-vial-al-girar-dentro-de-la-misma-ventana).

La proyección del terreno del navegador principal reutiliza un
par de coordenadas intermedias y un búfer de pantalla por instancia.
La propia tira permite descartar el conjunto al caer completamente
fuera por un mismo lado. Si cruza el plano cercano, se proyectan
los triángulos recortados con el cálculo habitual. Los búferes se
liberan al cerrar el mapa.
[Medición](MAP_RENDERING_QUALITY_TRACKER.md#reutilización-de-coordenadas-del-terreno).

Los rótulos del mapa principal asociados a una superficie BMW usan el
mismo recorte de perspectiva que el terreno. Conservan la ubicación
anterior si sigue siendo válida y pueden buscar otro espacio en la
parte visible aunque el anclaje geográfico salga del panel. Recorren
los candidatos por proximidad y comprueban su rectángulo contra la
unión de los triángulos antes de colocar el texto.
[Evidencia](MAP_RENDERING_QUALITY_TRACKER.md#rótulos-de-superficies-al-salir-el-anclaje-del-panel).

El mar confirmado y el agua costera comparten color en el mapa principal
para que el borde de la malla 0x99 no cree un salto dentro del agua.
La cartografía mantiene ambas clases y sus reglas de cobertura.

Las bahías y golfos requieren una malla de agua costera que contenga
su anclaje BMW. La caja del texto queda dentro del agua y cerca del
anclaje, porque una malla continua puede abarcar varias bahías.
[Cotejo cartográfico](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-bahías-y-golfos).

El mapa principal encadena el cálculo de las coordenadas del suelo y
de la pantalla en la misma operación para sus vértices. La proyección
conserva el recorte cercano y el ajuste al cruzar el antimeridiano.
Los ferrocarriles y ferris reutilizan las dos posiciones del vértice
compartido por cada par de tramos y conservan la fase de su trazo al
recortar contra el panel.
Los rótulos de punto y superficie del mapa principal comparten el
recorte de los ferris. La grabación de fondo conserva el eje y el
grosor de los tramos visibles. La colocación usa la misma cuadrícula
de ocupación que protege el trazado y reserva espacio entre guiones
para que una variación de fase no desplace un nombre. Los rótulos que
siguen una línea conservan sus posiciones candidatas.
Los rellenos de las vías con contorno usan un búfer numérico del
grabador del mapa, reutilizado entre capas y cuadros. Su longitud
activa controla qué segmentos se escriben en el cuadro vigente.
[Perfil y reproducción](MAP_RENDERING_QUALITY_TRACKER.md#coste-del-dibujo-en-panorámicas-densas).

En perspectiva, el mapa principal aplica a calles y vías secundarias
un mínimo de grosor proyectado menor que a las carreteras principales.
Los contornos estrechos reducen grosor y opacidad de forma continua.
Los cruces a distinto nivel, los remates de puentes y las bocas de
túnel usan la misma medida proyectada que el tramo de su carretera.
[Comparativa](MAP_RENDERING_QUALITY_TRACKER.md#grosor-y-contornos-en-el-horizonte).

Los túneles usan tonos atenuados de la paleta principal. El tono se
calcula una vez por tema con el fondo base, de modo que solapar los
remates de trazos a plena visibilidad no cambie su interior. Las
calzadas de superficie y elevadas siguen dibujándose por encima.
[Reproducción](MAP_RENDERING_QUALITY_TRACKER.md#uniformidad-del-trazo-subterráneo).

El trabajador del mapa principal resuelve los nombres de población por
miembro NDS. Combina los municipios con las referencias exactas de
puntos BMD de niveles 3, 5, 7 y 9. El nivel más general disponible
determina cuándo se ofrece el rótulo y su prioridad. Al alejar la cámara,
la respuesta incluye únicamente los municipios con referencia regional.
La geometría llega antes de esta lectura opcional. Los cambios de
producto y de ventana invalidan las respuestas antiguas.

El atributo BMD de nombre también enlaza líneas de agua y canales
con los objetos nombrados del mismo miembro. El auxiliar reutiliza
el índice de nombres puntuales, con un presupuesto independiente.
El mapa centra esos textos en los tramos visibles y elige una sola
referencia cuando dos variantes comparten todos sus vértices. La caché
retiene hasta 96 nombres de cauces separados de las calles. Si ningún
tramo se puede rotular en el cuadro actual, el motor de etiquetas puede
usar el punto original de BMW. La elección se hace al comprobar las
colisiones y ambas formas comparten una sola etiqueta.
[Datos y capturas](MAP_RENDERING_QUALITY_TRACKER.md#nombres-de-ríos-y-canales-bmw).
[Datos y verificación](MAP_RENDERING_QUALITY_TRACKER.md#localidades-en-la-vista-regional).

El navegador principal trata los anclajes del municipio y su núcleo
homónimo como un solo rótulo cuando BMW enlaza sus identificadores en
el mismo miembro NDS. La preferencia según el zoom se conserva al abrir
un panel. Si el primer anclaje queda cubierto, se puede usar el otro.

En las vistas de detalle, el trabajador del mapa principal publica las
teselas BMD antes de leer la geometría complementaria. El lector NDS
entrega `routingTileTable` y `routingAuxTileTable` de la misma revisión para
hasta cuatro teselas de nivel 13. Se conservan las vías BMD y se comprueba
la proximidad, la orientación y la altura de los tramos adicionales
antes de enviarlos con un presupuesto independiente. La respuesta se
aplica únicamente a la ventana y el producto cartográfico vigentes.
Si al mover la cámara queda visible una celda de Routing que ya no
está entre las cuatro primarias, el auxiliar puede reutilizarla de la
caché. Añade hasta dos celdas completas del área visible. Las celdas
primarias conservan su prioridad y comparten el límite total de
10.000 vértices del suplemento. Se conserva el tope de 46.000
vértices de caché y de trabajo adicional por selección.
Para cotejar duplicados, el auxiliar indexa los segmentos BMD dentro
de la envolvente del suplemento y las celdas vecinas necesarias.
Conserva el muestreo, la distancia, la orientación y la comprobación
de estructura del cotejo exacto.
La respuesta de nombres de Routing añade los cruces próximos a sus
vías nombradas. Los deduce de los extremos exactos y los brazos
de las líneas visibles BMD y Routing. El cliente conserva junto a
ellos la respuesta de nombres BMD y excluye las separaciones de
nivel verificadas al colocar el texto.
Si llega una respuesta parcial para la misma secuencia ordenada de
teselas, la vista mantiene el callejero y los cruces ya confirmados.
El orden forma parte de la selección porque el auxiliar lee hasta
cuatro celdas de detalle. La primera respuesta parcial de una
selección puede aportar sus vías mientras se completa. Una confirmación
sin datos reemplaza la selección previa, igual que un cambio de producto.
La caché de Routing conserva las teselas válidas por miembro del producto.
Un miembro que falla o devuelve una tesela dañada se reintenta a los cinco
segundos. Los miembros válidos se reutilizan hasta que cambie el producto
o se expulsen de la caché. El cliente distingue una lectura incompleta de
una ventana que confirma la ausencia de geometría complementaria.
El auxiliar del mapa principal carga las coberturas del catálogo europeo
por nivel. El lector resuelve los miembros una vez por región y agrupa la
salida por archivo dentro del límite de 8 MiB del transporte. El auxiliar
reutiliza esa selección por producto y vuelve a delimitar la ventana en
cada consulta.
Cuando una tesela combina varios miembros, el auxiliar central retiene
las respuestas completas en el mismo presupuesto de teselas y vértices.
Reintenta los miembros pendientes y reconstruye la tesela en el orden
del índice. Un cambio de producto invalida las respuestas parciales.
El cuadro mantiene su lectura de catálogo independiente.
Una respuesta posterior resuelve los identificadores BMW de nombre y escudo
del callejero adicional a través de la caché regional de textos. Cuando el
enlace pertenece a otra tesela del mismo miembro, se consulta su bloque de
referencias y se utiliza el identificador del enlace propietario. El mapa
principal agrupa tramos de igual nombre, clase y altura con extremos
comunes para la colocación. La capa de líneas conserva sus tramos originales.
Los textos de BMD y Routing comparten la clave del miembro regional y el
objeto BMW. El cliente conserva hasta 768 textos y 144 asociaciones de
enlaces propietarios para teselas contiguas del mismo producto. Solo
consulta los textos ligados a la geometría elegida, descarta respuestas
de ventanas anteriores y vacía ambas cachés si cambia el producto NDS.
[Geometría de guiado y validación visual](MAP_RENDERING_QUALITY_TRACKER.md#calles-ausentes-de-la-capa-de-dibujo-en-ciutat-vella).

El mapa principal descarta ejes con un margen calculado a partir del
grosor y el contorno proyectados. El renderer recorta el trazo en el
rectángulo original del panel. El ancho de los tramos que ya cruzan
la pantalla conserva su muestra de profundidad en ese rectángulo.

El auxiliar del mapa principal transmite los cruces con niveles BMW
distintos junto con el callejero adicional de la ventana. El mapa
coteja las marcas con sus líneas visibles una vez por selección y
repinta el tramo superior con el ancho y la perspectiva del fotograma.
[Contrato y verificación](MAP_RENDERING_QUALITY_TRACKER.md#orden-entre-vías-según-el-nivel-bmw).

`navigation-map-vegetation.js` agrupa mallas contiguas de parque y bosque al mismo nivel y conserva área y centro mientras sigue vigente el conjunto de teselas. El dibujo del mapa principal usa la proyección de esa área para calcular el fundido. La caché pertenece a la instancia del mapa y se libera al cerrarla. [Mediciones y prueba de borde de tesela](MAP_RENDERING_QUALITY_TRACKER.md#aparición-progresiva-de-parques-y-bosques).

El trabajador prepara el sombreado de relieve DTM para todas las teselas de la selección de perspectiva. Los vértices XYZ que coinciden en los bordes comparten la normal antes de codificar el paquete. El cliente valida sus límites al recibirlo y lo conserva por producto y selección, incluso si se renuevan los nombres. [Protocolo y mediciones](MAP_RENDERING_QUALITY_TRACKER.md#carga-y-continuidad-del-relieve).

Las sesiones OAP de búsqueda, cálculo y detalle tienen propietarios independientes. La ficha de cargador seleccionada abre una sola suscripción privada a POISearch. Cada evento debe corresponder a su sesión y al identificador completo del POI. El dibujo guarda los comandos de la ruta por geometría y cámara. El atlas y los registros de imagen se liberan al cerrar la sesión que los creó.

La colocación de rótulos del mapa principal conserva el anclaje en Mercator y reserva el espacio real de lectura. El auxiliar NDS incluye un conjunto acotado de vértices compartidos con los nombres de la ventana. La interfaz prefiere las colocaciones que despejan esas intersecciones y conserva la colocación legible cuando no hay alternativa. Solo se usa en el mapa principal. Si una posición cubre un cruce, se prueba un desplazamiento lateral de seis píxeles en el mismo lado antes de conservar esa posición. Una obstrucción puede habilitar otro lado de la vía o un tramo suavemente curvo. Cuando la alternativa válida queda lejos de la posición anterior, el rótulo recupera opacidad con el reloj de presentación y reutiliza su colocación si la cámara permanece quieta. [Contraste en PC](MAP_RENDERING_QUALITY_TRACKER.md#alternativas-en-curvas-y-reubicación-de-nombres).

La selección de líneas con nombre se conserva mientras sigan vigentes las mismas capas decodificadas y la misma revisión de nombres. Los cruces se aplican según su propia revisión. Si llegan otros nombres, cada rótulo que mantiene el texto, los vértices y las condiciones de dibujo conserva su identidad para que pueda terminar su fundido. Al cambiar de producto se descartan esas selecciones. [Prueba de continuidad](MAP_RENDERING_QUALITY_TRACKER.md#continuidad-del-fundido-al-renovar-los-datos-bmw).

La placa de la calle actual se centra bajo el vehículo. Reutiliza
las cajas de avisos y controles de la vista central y recalcula su
ancho en cada posición candidata. La ocupación de los POI y rótulos
incluye la placa ya ajustada y su sombra.

La vista central usa el reloj de dibujo para la entrada de nombres
cartográficos. Durante la salida conserva hasta doce rótulos
lineales durante 160 ms si el objeto de origen sigue disponible y
su caja deja libres los controles, el trazado y los nombres vigentes.
Los rótulos de guiado utilizan el estado vigente de la maniobra.

El cálculo de tramos etiquetables del mapa principal comparte el
vértice proyectado entre lados contiguos. Comprueba los extremos
contra los bordes antes de recortar y conserva el tratamiento del
plano cercano para los segmentos que lo cruzan.

Los rótulos lineales usan la dirección proyectada para sus anclajes.
El paso de rotación del bitmap depende del ancho del texto. La
rotación previa se reutiliza mientras su error en los extremos
quede dentro del margen de lectura. La rasterización limita el
muestreo a la franja de cada fila que puede contener el texto.
Los bitmaps rotados guardan el área ocupada por tinta y halo con
un borde transparente. Conservan el anclaje en la cuadrícula
original y el modo de filtrado del renderer.
[Verificación](MAP_RENDERING_QUALITY_TRACKER.md#orientación-de-los-nombres-largos).

La cámara central guarda su orientación en las preferencias de BMWLauncher y aplica zoom por velocidad durante el seguimiento. La vista reutiliza la velocidad validada del seguimiento para elevar gradualmente el umbral de visibilidad de nombres secundarios y POI de fondo entre 65 y 110 km/h. El umbral usa el zoom como unidad de visibilidad y conserva el encuadre, la selección de teselas y los marcadores de navegación. La transparencia de los POI se comparte con su rótulo y con las áreas táctiles. La exploración manual utiliza el detalle habitual de su escala. [Mediciones](MAP_RENDERING_QUALITY_TRACKER.md#densidad-según-la-velocidad-de-seguimiento). El cuadro mantiene una interpolación independiente. Una lectura regional incompleta publica la geometría válida sin dar la tesela por completa. Una lectura posterior puede completar sus calles y terreno dentro del mismo producto NDS.

Los dos modos comparten el detector de radares. Lee un catálogo regional en un auxiliar Node 8 separado, con una sola búsqueda pendiente. La sesión visible recibe el aviso y gestiona el reproductor multimedia. En BMW, el cartel se coloca con los límites dibujados de los controles, las tarjetas y los marcadores. En Android Auto, el rectángulo reservado para la proyección se utiliza tanto en el compositor como en la transformación táctil. [Datos, límites y pruebas](RADARES-SERVICIOS-BMW.md)

La investigación previa de una instancia de MapViewerControlExt creó superficies propias de NavigationBasic sin recibir fotogramas. Se conserva como referencia para servicios y capas adicionales del navegador BMW. [Resultados del ensayo](NAVEGACION-MGU21.md#ensayo-temporal-con-bmwlauncher-y-cockpit-visibles).

Android Auto presenta la proyección del teléfono en el mismo espacio del panel izquierdo. Su superficie de vídeo y su ciclo de vida son independientes del lector cartográfico local.

La prueba de Android Auto prioriza obtener la proyección desde el compositor embebido o desde el callback de Cinemo. El renderizador de BMWLauncher puede recibir vídeo I420 por el protocolo existente. La captura final de Winston sirve para verificar el encuadre en la MGU. [Ruta de vídeo de Android Auto](ANDROID-AUTO-MGU21.md)

La decisión del 14-11-2026 mantiene dos adaptadores del panel izquierdo: **BMW local** para cartografía y navegación MGU, y **Android Auto** para proyección y navegación del teléfono. Comparten el área de presentación, pero no las órdenes de ruta ni el propietario de su sesión. Exigen capacidades separadas de conexión, flujo anunciado, fotogramas disponibles y entrada validada; ningún booleano de streaming debe marcar por sí solo el mapa como disponible. No sustituir la cartografía BMW con AA de forma silenciosa. El ensayo ha validado mantener anunciado el vídeo central de AA con BMWLauncher abierto, no su extracción/dibujo. Ninguno de los dos adaptadores controla `KOMBI_DISPLAY`, `AndroidAutoProjectedICManager` ni el mapa original del cockpit.

### Guiado en HUD y cuadro

El guiado se mantiene en BMW mediante `Guidance.startGuidance`; el motor original decide fases, cruces, carriles y carteles. `navegacion-pantallas.js` observa `GuidanceRenderedContent`/KombiIF y entrega metadatos acotados por el canal de navegación. `navigation-displays.js` valida y presenta el panel **HUD y cuadro**; `navegacion-acciones.js` limita los cambios a cinco preferencias booleanas explícitas, confirmadas por lectura. No se crean escenas propias ni se reclama HUD/guide/map, y no se adivinan máscaras o tiempos de animación. Anuncio de contenido y visibilidad física son hechos distintos. [Contratos y validación pendiente](HUD-NAVEGACION-MGU21.md).

### Asistente LLM

La sesión de DriveHub comparte un aviso temporal para el asistente, el botón HV, las acciones del mapa y el regreso a iDrive. La vista lo centra en la parte inferior del mapa. El aviso más reciente sustituye al anterior, caduca a los cuatro segundos y se limpia al ocultar la superficie.

La sesión posee `assistant.js` y el almacén asíncrono `assistant-config.js`. `assistant-panel.js` comparte controles y paletas de navegación; `assistant-tools.js` limita las herramientas y `assistant-drivehub.js` las resuelve contra los controladores existentes. El modelo no accede a credenciales ni ejecuta comandos arbitrarios. Radio requiere aceptación y anuncio de emisora activa antes de informar confirmación.

WebSocket vive en `assistant-worker.js`, con UID OAP/uplink y `ws` compatible con Node 8. Otro auxiliar, `assistant-audio.js`, coordina conversión PCM por FFmpeg y destino multimedia de la app. El almacén cifrado reside fuera del componente publicable, en el directorio de datos de la MGU o, para el simulador, en el perfil de usuario del PC. Las acciones tienen ID, cancelación y plazo. Micrófono, sonido y conexión del asistente requieren validación en la MGU. [Contrato, capacidades y límites](ASISTENTE-MGU21.md).

La conversación del mapa está disponible en la vista BMW. La sesión se cancela al abandonarla, al ocultar el launcher o al perder la capa. Las herramientas de guiado, ruta y HV reutilizan los controladores de toque. Las lecturas de confort usan un observador OAP independiente mientras la app tiene interacción. Se normalizan por zona y caducan antes de enviarse al LLM. El manifiesto de confort solo concede lectura y suscripción a sus campos. [Órdenes y evidencia de la MGU21](ASISTENTE-VEHICULO-MGU21.md).

## Investigación comunitaria y validación

- **MGU Store e IterioDev.** Sus repositorios muestran apps OAP de código fuente, herramientas de sistema, renderizado y conectividad por separado. El autor de MGU Store explica en Bimmerpost la evolución desde generar imágenes para RHMI hasta usar un renderizador. Utiliza la documentación y el código de los proyectos para tomar decisiones técnicas y el foro para localizar experiencias de montaje. [MGU Store](https://github.com/robertnisipeanu/mgu-store) · [IterioDev car-apps](https://github.com/IterioDev/car-apps) · [Hilo de los desarrolladores en Bimmerpost](https://g20.bimmerpost.com/forums/showthread/2260780/custom-native-idrive-7-apps/)
- **Otras apps.** El kit `idrive7-apps` muestra cómo compartir la lógica de app, las órdenes de dibujo y la simulación. Su compatibilidad con iDrive 7 no demuestra compatibilidad con ID8. Para fallos de compositor y rueda, consultar las incidencias de la versión instalada y contrastarlas con la prueba de nuestra unidad. [Kit de iDrive 7](https://github.com/cauliflowermossgrape/idrive7-apps) · [Incidencias de MGU Store](https://github.com/robertnisipeanu/mgu-store/issues)

Antes de dar un cambio por terminado, ejecuta las pruebas afectadas, comprueba la vista en el simulador cuando haya UI y valida el paquete cuando cambie lo que instala la Store. Distingue simulador, compilación con donante sintético y prueba en la unidad real. Para cambios de rendimiento conserva escenario y resultados. Si se cambia una frontera entre componentes, actualiza este documento y registra en la bitácora el motivo y la evidencia. Para conectar al coche, abrir SSH, instalar, reiniciar o escribir en la unidad hace falta autorización explícita. Los paquetes se publican en el canal **Tags** y toman el SDK de la propia unidad durante la instalación. [Publicación para MGU Store](https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md)


## Continuidad TDT · revisión 0.2.12

El relay de DASH expone un master HLS y una lista por pista a partir de SegmentTimeline. Mantiene los segmentos originales, sus números y duraciones, y registra plantillas reutilizables en vez de acumular cada segmento. Rechaza líneas de tiempo ilimitadas, solapadas o discontinuas; los perfiles no representables conservan el relay DASH. FFmpeg sigue decodificando en su proceso; no se inventan PTS ni se introduce un segundo motor. El proceso de red mantiene un agente HTTPS propio con cuatro sockets por origen y dos libres, destruido al cerrar. Verificación de certificados y límites de descarga permanecen activos. El HTTP de loopback cierra las respuestas explícitamente para evitar reutilización de sockets caducados. El ensayo del coche valida continuidad visual para ese canal y escenario, no disponibilidad universal de emisiones ni sonido por los altavoces.
