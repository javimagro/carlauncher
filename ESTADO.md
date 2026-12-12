# Estado de BMWLauncher · 12-12-2026

## Versión de prueba 0.2.100

- Radio IP muestra hasta cinco emisoras y Noticias sitúa la foto junto al titular y el resumen. Tiempo reorganiza las lecturas y la previsión de precipitación. TV muestra siete filas de canal más altas.
- Ajustes separa Gasolineras, Cargadores y Servicios de carretera. La lista del asistente muestra cinco voces y destaca la activa. Los recientes del emulador incluyen visitas simuladas.
- Las pruebas reproducen la recuperación del trazado BMW si queda pendiente una exportación anterior o falta temporalmente la coordenada de llegada de la misma ruta. La reproducción del síntoma en el i4 sigue pendiente.

## Versión de prueba 0.2.99

- Tiempo usa la pestaña derecha para alternar entre curva horaria y rangos diarios. Los iconos se normalizan por área visible. El foco de mando y los gestos se han comprobado con entrada simulada.
- La cámara vuelve al coche al salir de un panel del mapa. El buscador y los destinos recientes de la vista principal tienen 378 píxeles de ancho. Durante el guiado, la barra vertical conserva su tamaño y el panel de llegada muestra valores e iconos en 62 píxeles de alto.
- El emulador puede usar noticias y fotos reales, decodificar la radio para animar el vúmetro y mostrar vídeo de TDT sin salida de audio. Queda validar el recentrado y el tamaño en el i4.

## Versión 0.2.98

- Radio IP y TDT ceden la salida durante las llamadas y el asistente, y se atenúan durante el guiado o el gong. El aviso de radar espera a que acabe la locución y a que una posición nueva confirme el radar.
- Android Auto usa su salida de audio original. Al elegir Radio desde MEDIA con la capa de BMWLauncher confirmada, la app vuelve a la última emisora IP.
- Quedan pendientes en el i4 la comprobación audible de estas transiciones, la recuperación del ritmo de SmartX y la validación del micrófono del habitáculo.

## Versión de prueba 0.2.97

- La casita abre la pantalla principal de iDrive con un toque desde BMWLauncher, Android Auto, Ajustes o Datos. La capa se oculta cuando iDrive cambia de pantalla.
- Las pruebas locales cubren la transición, el rechazo y la falta de cambio tras aceptar la orden. Queda comprobar la llegada al mapa en el i4.

## Versión de prueba 0.2.96

- El puente 1.0.11 conserva las anchuras MAIN de 1340 y 1312 y usa las 584 filas del canal táctil. El vídeo se sigue presentando al tamaño del panel.
- El i4 mostraba el mapa sin listas y seguía transmitiendo vídeo, con el filtro cargado pero sin conexión activa de FrontCCU ni permiso de captura. El servicio OAP abre el mando a partir de la visibilidad efectiva en cuanto el entorno está preparado, también durante una espera de recursos RHMI.
- Las pruebas locales cubren el toque de borde a borde en ambos perfiles, la ruta de mando normal, la cesión solo en listas y el toque después de girar el mando. Queda validar la barra, las pulsaciones y el giro con 1.0.11 en el i4.

## Versión de prueba 0.2.95

- El puente 1.0.10 vuelve a anunciar las áreas MAIN de 1340 × 660 y 1312 × 712 del puente 1.0.8. El búfer que recibe el renderizador sigue siendo 1038 × 464 o 1038 × 516. La vista y el toque usan el mismo encuadre.
- Se comprobó la negociación, el tamaño del búfer y la entrada localmente. El puente se carga en el siguiente arranque de iDrive. Queda confirmar la posición de la barra en el teléfono del i4.

## Versión de prueba 0.2.94

- En el i4 se leyó el motor 0.2.93 y el puente de Android Auto 1.0.8, con un búfer de 984 × 534. El renderizador de iDrive preservaba su proporción y volvía a dejar bandas, mientras el toque se calculaba sobre el ancho completo.
- El decodificador ajusta la imagen completa a 1038 × 464 o 1038 × 516 antes de enviarla al renderizador. El toque parte del rectángulo que dibuja el renderizador y se proyecta al recorte nativo.
- Se reprodujeron el encuadre del renderizador y el mapeo táctil en ambos perfiles. Queda probar la versión instalada con la barra izquierda y el teclado en el i4.

## Versión de prueba 0.2.93

- Android Auto ocupa el panel izquierdo también cuando sigue cargado un puente compatible anterior a 1.0.9. El ajuste horizontal conserva el fotograma entero y usa las coordenadas del rectángulo visible para el toque.
- Se comprobaron los perfiles normal y alto con los puentes compatibles simulados. Falta confirmar el puente activo en el i4 y comprobar el encuadre y los toques con el teléfono.

## Versión de prueba 0.2.92

- En Tiempo, el icono principal baja de 128 a 104 píxeles lógicos y la temperatura sube de 52 a 64. La precipitación y el viento tienen rótulos y valores más pequeños. Su bloque y la temperatura se centran en vertical respecto al conjunto del icono, la sensación y las máximas y mínimas.
- La previsión se centra en vertical en el espacio que deja la cabecera compacta. Los rótulos de horas y días quedan a la altura de su flecha.
- Radio centra la lista entre los filtros y Volver, retira el contador y muestra un logo de 176 píxeles en el reproductor. El nombre de la emisora y la pulsación corta del mando abren la lista.
- Radio sigue sonando al entrar en la lista de TDT. Al sintonizar un canal, la tele conserva su reproducción al pasar por Noticias y vuelve a mostrar el vídeo del mismo canal. Elegir otra fuente cierra la anterior.
- Se revisaron ambas tarjetas en el emulador a 1960 × 520 y 1960 × 572 y se comprobaron los cambios de fuente con reproductores simulados. Queda pendiente verlas y oírlas en el i4.

## Versión de prueba 0.2.91

- La cabecera de Tiempo usa un icono principal de 128 píxeles lógicos, la temperatura ampliada a su derecha y una columna de precipitación y viento ligeramente más baja en el extremo derecho. La sensación y las máximas y mínimas quedan centradas bajo el icono.
- Las previsiones por horas y días usan iconos de 68 píxeles y textos con más separación. El bloque queda centrado en vertical entre las lecturas actuales y las horas solares. Se revisó en el emulador a 1960 × 520 y 1960 × 572. Queda pendiente verlo en el i4.

## Versión de prueba 0.2.90

- Tiempo separa el resumen actual, las horas o días previstos y las horas solares. Los iconos de previsión crecen de 60 a 76 píxeles lógicos. La sensación y las máximas y mínimas siguen centradas bajo el icono principal de 160 píxeles.
- Se comprobaron los dos tamaños del emulador, el gesto que alterna horas y días y un pronóstico antiguo con valores largos. Queda pendiente verlo en el i4.

## Versión de prueba 0.2.89

- Los recientes del mapa principal comparten la superficie del panel. Se conservan el icono, el nombre, la distancia y las áreas táctiles.
- El icono actual de Tiempo pasa de 87 a 160 píxeles lógicos. La sensación y las máximas y mínimas se centran debajo, con la temperatura a la derecha en un tamaño más discreto. Se amplían la precipitación y el viento y se adapta el tamaño del texto para mostrar los valores completos.
- Radio amplía los textos del reproductor y de la lista, baja el logo y el vúmetro decorativo y retira la fila inferior de reproducción. Emisoras y Favoritos tienen acceso junto a la información de la emisora.
- Se han comprobado las capturas en el emulador a 1960 × 520 y 1960 × 572.

## Versión de prueba 0.2.88

- Android Auto negocia una imagen útil de 1038 × 464 en el perfil normal y 1038 × 516 en el alto. La entrada táctil sigue el mismo rectángulo que la imagen.
- El cartel y el gong de radar se activan solo en el mapa BMW. Se cancela el aviso en curso al pasar a Android Auto.
- Se ha validado en el emulador. Queda pendiente comprobar el encuadre y los toques con un teléfono conectado al i4.

## Versión de prueba 0.2.87

- Las fichas del mapa y de navegación siguen el diseño de Carlinkit y amplían los puntos de interés de la base BMW con los datos que devuelven Google Maps y OpenStreetMap.
- En el emulador se comprobó la ficha de Casa Carmela y el Tesla Supercharger de Aldaia con 250 kW al aplicar el filtro de más de 100 kW. La disponibilidad en directo depende de una fuente que la comunique. Queda pendiente la comprobación en el coche.

## Versión de prueba 0.2.86

- La tarjeta ETA del mapa BMW muestra Llegada, Distancia y Batería en tres columnas. Conserva el tamaño y las zonas táctiles. La batería usa la previsión de BMW cuando está disponible.
- Incluye la brújula facetada, los nuevos rótulos del mapa BMW, el fundido de edificios y la reutilización de mallas. También incorpora los ajustes de destinos y puntos de interés, la barra inferior bajo el mapa y los cambios de Tiempo integrados desde 0.2.85.
- Radio IP usa el catálogo de DriveHub. Radio, TDT, radar y asistente comparten el mezclador, con gestión de llamadas y locuciones. Pendiente comprobar la presentación, el toque, el micrófono y el sonido en el i4.

## Versión de prueba 0.2.85

- Nuevos avisos de retención y radar en el mapa BMW principal, con las previsiones de llegada separadas. La velocidad actual y el límite tienen el mismo diámetro.
- El guiado conserva el último trazado confirmado de la ruta activa. El mapa emplea el rumbo BMW y admite una estimación acotada con flecha gris si se pierde el GPS.
- La cartografía amplía coberturas y rótulos locales. Las pruebas visuales y de funcionamiento son locales. Quedan la presentación y las señales durante un guiado en el i4. [Seguimiento cartográfico](MAP_RENDERING_QUALITY_TRACKER.md).

## Versión de prueba 0.2.84

- El mapa principal conserva mejor los nombres al girar y muestra nombres de calles en curvas, escudos repetidos a lo largo de vías extensas y rótulos dentro de parques y masas de agua de BMW.
- El panel descarta triángulos de terreno que quedan fuera de su área visible. En el replay local se enviaron menos órdenes al Renderer y la imagen visible coincidió píxel por píxel. [Evidencia cartográfica](MAP_RENDERING_QUALITY_TRACKER.md).
- Pendiente comprobar la legibilidad, la cadencia y la actualización en caliente en el i4.

## Versión de prueba 0.2.83

- Precarga de cartografía BMW mientras se ve Android Auto o el menú de iDrive. Los nombres de calles conservan su posición sobre la vía al girar y desplazar el mapa.
- MGU Store puede reiniciar el servicio de BMWLauncher al actualizarlo si ya lo gestiona recmgr. Falta verificar la instalación en caliente de la app en el i4.

## Versión de prueba 0.2.82

- El mapa principal utiliza cartografía local BMW para carreteras por jerarquía, nombres, escudos, agua, parques, puentes, túneles y puntos de interés. La [evidencia y los pendientes](MAP_RENDERING_QUALITY_TRACKER.md) distinguen el replay local de las comprobaciones del i4.

## Versión de prueba 0.2.66

- Mapa BMW con rumbo 3D, rumbo 2D y norte arriba. Se interpolan orientación, inclinación y escala. Al pulsar Centrar se recupera el zoom por velocidad tras un ajuste manual.
- Aparcamientos obtenidos de la categoría nativa de BMW, marcadores elevados con posición confirmada y nombre de la calle que BMW comunica durante el guiado.
- El cuadro pide teselas detalladas si el GPS llega antes que la velocidad. Los giros interpolan el rumbo. Si un miembro regional tarda o falla, se dibujan las calles recibidas y se completa la tesela al recuperar los datos.
- El análisis identifica un bloque NDS de objetos 3D y el proveedor urbano original. Sigue pendiente decodificar una malla y contrastar su posición y altura con una captura de referencia.

## Versión de prueba 0.2.65

- Los cambios breves de contexto de AA y las coberturas de cámara o climatización conservan el vídeo. La entrada vuelve tras confirmar la pantalla. El cuadro mantiene el foco durante una cobertura breve y conserva la última posición durante una pérdida acotada de GPS con el coche detenido.
- El mapa central BMW inclina la cartografía local a 66°, interpola el zoom y dibuja el coche desde atrás y los cargadores resueltos por BMW. Queda por validar una fuente para el nombre de la calle actual, aparcamientos y geometría elevada de la cartografía.
- El micro del mapa muestra un aviso cuando la entrada no está disponible. Queda pendiente integrar una captura utilizable desde el micrófono del i4.

## Versión de prueba 0.2.64

- Tres indicadores seleccionables en central y cockpit, cartografía local NDS y detalle de cargadores por los servicios BMW. El aviso de radar adapta su posición a los paneles y conserva el toque de AA.
- El foco de mando caduca a los 700 ms. Se retira inmediatamente al pedir el retorno a iDrive. Las consultas de TDT, Noticias y POI dejan de pertenecer a la pantalla al salir. El atlas gráfico se abre bajo demanda.
- Se verificaron 149 módulos con Node 8.16.2, nueve ELF, los cinco paquetes Store y 683 pruebas del commit de código. Pendientes en el i4 la composición con cámaras y avisos, la audición, el micrófono y el uso del sensor 6 por Maps. [Resultados de diciembre](AUDITORIA-INTEGRAL-MGU21-2026-12.md)

## Versión de prueba 0.2.63

- La protección abarca toda la franja inferior de iDrive, incluidos extremos y borde de separación. El complemento 1.0.1 se activa con el binario oficial de Renderer 0.6.32.
- Si se interrumpe Android Auto tras haber mostrado el mapa, el panel conserva su último fotograma y muestra un indicador circular sin texto durante la reconexión. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.63)

## Versión de prueba 0.2.62

- La protección de climatización pasa a instalarse con BMWLauncher. El renderer sigue enviando el gesto de la barra inferior a iDrive y mantiene la capa. La cámara conserva la prioridad. La protección se activa con el binario oficial de Renderer 0.6.32 y queda pendiente verificar la transición en el i4. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.62)
- Al retirarse la cámara o cerrarse la página de climatización, BMWLauncher recupera su vista tras validar el contexto. Las coberturas breves reutilizan la proyección de AA.

## Versión de prueba 0.2.61

- Formato de Android Auto 1.0.7. BMWLauncher publica porcentaje de batería y autonomía durante la proyección activa si el coche proporciona una muestra vigente. Queda comprobar en el i4 si Google Maps utiliza estos datos para proponer paradas. El enlace automático de esas paradas con la preparación térmica sigue pendiente. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.61)

## Versión de prueba 0.2.59

- Los temas claro y oscuro tienen más contraste entre el agua, las zonas urbanas y el resto del terreno. El mapa en perspectiva atenúa el color a distancia y las calles llevan contorno. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.59)

## Versión de prueba 0.2.58

- El modo BMW dibuja en la pantalla central las calles, zonas urbanas y agua de la cartografía local que utiliza el cuadro. La vista recurre a una cámara inclinada, zoom de calle y posición en flecha naranja. La perspectiva se aplica a la superficie del mapa. Las listas y la vista general de ruta mantienen el encuadre cenital.
- Se han comprobado ambos temas y perfiles de pantalla con una muestra regional BMW y GPS simulado. Falta comprobar la cobertura de la base instalada y el seguimiento en marcha en el i4. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.58)

## Versión de prueba 0.2.57

- El formato de Android Auto 1.0.6 reduce el área útil a 1264 × 624 y 1260 × 684 para ampliar el texto y los controles. Se han verificado el ajuste al panel y el toque. Queda comprobar la posición de la barra con el teléfono conectado. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.57)

## Versión de prueba 0.2.56

- El bloque de temperatura de la batería baja 41 píxeles. En el renderizador de software quedan 57 píxeles de margen entre el bloque con lectura y cada uno de los límites de tiempo y potencia. Pendiente comprobar la posición en el i4. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.56)

## Versión de prueba 0.2.55

- El zoom del cuadro filtra variaciones de hasta 3 km/h alrededor de la última velocidad aceptada. Los cambios se animan durante 450 ms mientras el cuadro está visible, con los mismos límites de zoom en BMWLauncher.
- En parado, la última posición válida se conserva hasta dos minutos si falta una nueva lectura GPS y la velocidad sigue indicando que el coche está detenido. Mientras se carga el nuevo detalle de mapa se aprovechan las vías BMW visibles de la ventana anterior.
- El icono del tiempo crece hacia la izquierda. Se bajan icono, temperatura y lluvia y se aplica Roboto Condensed a tiempo, batería y potencia. Se ha comprobado el resultado en el renderizador de software. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.55)

## Versión de prueba 0.2.54

- Los bloques de tiempo, batería y potencia se desplazan otros 30 px a la izquierda. La temperatura exterior se dibuja a un tamaño previsto de 80 px. Potencia, línea azul, consumo medio y su fondo suben 10 px. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.54)

## Versión de prueba 0.2.53

- Los tres bloques del cuadro se desplazan 30 px a la izquierda. El mapa mantiene el encuadre y el fundido comienza al llegar a las lecturas.
- Si el trazado detallado no cruza la vista, el mapa comprueba las vías BMW de los niveles anteriores con el mismo zoom. El diagnóstico distingue falta de GPS de falta de calles disponibles.
- Android Auto 1.0.5 reduce el área proyectada a 1380 × 680 o 1368 × 744. Comprobados el encuadre y el toque en el emulador. Quedan por validar la posición de la barra y el mapa en parado en el i4. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.53)

## Versión de prueba 0.2.52

- Los datos y el GPS arrancan antes del registro de la pantalla RHMI. Se reintentan los permisos del socket y se conserva la identidad registrada mientras Store prepara el applet.
- El cuadro usa un tamaño de letra previsto un 13 % menor. Android Auto usa el formato 1.0.4 para ampliar los controles, con el mismo encuadre del vídeo.
- Renderer estándar recupera su último fotograma tras una comprobación inmediata de contexto si un toque exterior cierra la capa. La protección directa de climatización sigue en el parche de Renderer 0.6.15. El diagnóstico indica qué Renderer está activo. La recepción en el i4, la ausencia de destello y la posición de la barra de AA pendientes de prueba física. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.52)

## Versión de prueba 0.2.51

- El cuadro escala sus lecturas por la altura completa de la escena. El icono del tiempo y la barra de batería ganan tamaño con el encuadre del mapa existente.
- El parche independiente de Renderer 0.6.15 evita que la barra de climatización cierre BMWLauncher y comunica la cobertura nativa. La simulación confirma la recuperación del contexto al salir de la cámara. Queda comprobar la transición física y que el HUD mantenga la lista de emisoras al identificar la orden que retira la escena del cuadro. [Release y ZIP USB de BMWLauncher](https://github.com/javimagro/carlauncher/releases/tag/v0.2.51)

## Versión de prueba 0.2.50

- El mapa conserva las vías al cambiar la cobertura precargada o recibir una respuesta incompleta. Los tramos cortos se transportan con el resto de su tesela. El fundido empieza donde las dos capas comparten fondo y evita la raya junto al tiempo.
- Un toque en la barra inferior provoca una comprobación inmediata del contexto. Android Auto conserva el vídeo temporalmente con la entrada retirada. El renderer de serie aún puede ocultar la capa un instante. Queda medir el efecto en el i4.
- La barra vertical con el formato 1.0.2 está confirmada en el i4. El perfil intermedio 1.0.3 pasa a 1608 × 792 o 1596 × 868. Queda comprobar la posición de la barra y el tamaño de letra con el teléfono conectado. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.50)

## Versión de prueba 0.2.49

- Corrige la instalación de `cockpit-map-terrain.js`. Se verificó el arranque de los módulos del servicio con el kit de MGU Store descomprimido y Node 8.16.2. Queda confirmar el primer arranque en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.49)

## Versión de prueba 0.2.48

- Sustituida por la 0.2.49 tras reproducir el fallo de pantalla vacía al arrancar.
- El mapa del cuadro dibuja mar, agua interior, suelo natural y zonas urbanas con la paleta de CarLauncher y los datos BMW del disco. Se comprobó el resultado con teselas de Malta y Jersey. Queda probar la cobertura en el i4 y contrastar un tramo de río con cartografía disponible. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.48)

## Versión de prueba 0.2.47

- Mapa BMW de marcha libre orientado por desplazamiento GPS, escala de 16,5 en parado y de 13,9 a 70 km/h. Paleta azul y dos tonos de líneas. Validado con una trayectoria simulada sobre dos muestras NDS reales.
- AA conserva hasta ocho segundos la última imagen con un aviso durante la recuperación de vídeo. Se ceden los controles mientras se recupera.
- TDT vuelve a probar calidades más ligeras tras un fallo de transporte o un plazo de arranque agotado. El arranque DASH usa el relay en una sola ruta de validación.
- Pendiente identificar el disparador de los cortes de AA en el i4 y comprobar TDT con Internet compartido desde el móvil. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.47)

## Versión de prueba 0.2.46

- Android Auto utiliza un área proyectada mayor en ambos formatos. El puente 1.0.2 conserva el vídeo codificado a 1920 × 1080 y se activa tras reiniciar iDrive. Pendiente comprobar la posición de la barra y el toque con el teléfono conectado al i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.46)

## Versión de prueba 0.2.45

- TDTWorld llena la tarjeta durante la emisión. La lista se abre al inclinar la rueda a la izquierda y Atrás devuelve al catálogo. El formato de Android Auto sigue en 1.0.1. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.45)

## Versión de prueba 0.2.44

- El cuadro pide cartografía BMW del disco según el GPS y el zoom. Anticipa las teselas hacia el movimiento, conserva las visibles en caché y prescinde del mapa sintético en el coche. Verificado en el PC con teselas originales de dos muestras y un índice de producto de prueba. Sigue pendiente leer el índice activo en el i4 y comprobar el cuadro en movimiento.
- Tiempo, batería y potencia comparten el tono del fondo del mapa. La capa de potencia queda al 70 %. El formato de Android Auto sigue en 1.0.1. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.44)

## Versión de prueba 0.2.43

- Android Auto pide áreas útiles de 1038 × 512 y 1038 × 564 para ocupar el panel completo con escala uniforme. El puente 1.0.1 se activa con el siguiente arranque de iDrive. En el cuadro, la escala de batería baja 12 píxeles y el bloque de potencia y consumo baja 50. Pendiente comprobar composición y toque en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.43).

## Versión de prueba 0.2.42

- App y motor **0.2.42**. La barra de energía y ajustes queda bajo las tarjetas derechas. El panel izquierdo gana 48 píxeles de alto. Queda comprobar en el i4 la disposición de los botones de Android Auto. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.42).
- El mapa del cuadro pierde el título y usa el vector naranja y el zoom por velocidad de CarLauncher. Se extrajeron 23.778 polilíneas de dos muestras NDS de BMW y se dibujó la de Malta en el PC. La lectura automática de la zona del coche aún está pendiente. [Cartografía BMW](NAVEGACION-MGU21.md#muestras-íntegras-del-i4--03-12-2026).

## Versión de prueba 0.2.41

- App y motor **0.2.41**. El mapa de prueba se funde por debajo de los indicadores hasta la zona del icono de batería. El tiempo y la batería ganan transparencia y el recuadro conserva sus medidas exteriores. Validación visual local. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.41).
- El i4 proporcionó dos muestras completas de su cartografía local, con 297 entradas Basic Map Display. Se validó el índice de grupos de ambas. La geometría de carreteras sigue pendiente de comprobación. [Cartografía BMW](NAVEGACION-MGU21.md#muestras-íntegras-del-i4--03-12-2026).

## Versión de prueba 0.2.40

- App y motor **0.2.40**. Más separación entre la potencia, la línea azul y el consumo medio. La curva de batería se acerca 10 píxeles a su temperatura. Ajuste comprobado en las capturas del simulador. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.40).

## Versión de prueba 0.2.39

- App y motor **0.2.39**. El panel de espera de Android Auto usa el logotipo azul local, tres ondas y el texto «Esperando conexión con el teléfono». Arranque sin teléfono, llegada del primer fotograma, pérdida de vídeo, reconexión y ocultación cubiertos en local. Pendiente comprobar estas transiciones en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.39).

## Versión de prueba 0.2.38

- App y motor **0.2.38**. Android Auto espera y reintenta si iDrive no abre MAIN. El cuadro gana 80 píxeles útiles hacia la izquierda, centra sus lecturas y baja la potencia y la batería. El tiempo usa la consulta puntual del IGN para nombrar el municipio o la provincia.
- La prueba de radio del HUD en el i4 confirma que todavía se ve la vista de serie al aparecer y retirarse la lista. El renderer registró retirada y recuperación del widget. Sigue pendiente identificar la petición que causa el cambio de escena. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.38).

## Versión de prueba 0.2.37

- App y motor **0.2.37**. BMWLauncher pide de nuevo el foco del cuadro cuando el widget pasa de visible a aparcado con la app confirmada en pantalla. Pendiente comprobar continuidad al abrir y cerrar la lista de emisoras del HUD en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.37).

## Versión de prueba 0.2.36

- App y motor **0.2.36**. El cuadro mantiene el viewport de 1320 × 622 confirmado en el i4. Los bloques de tiempo, batería y potencia se desplazan 40 píxeles a la izquierda. La batería baja 10 píxeles y la potencia 20. Queda por comprobar este ajuste en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.36).

## Versión de prueba 0.2.35

- App y motor **0.2.35**. El bloque de lecturas empieza 100 píxeles más a la derecha y recupera su anchura de la 0.2.33. El usuario confirmó en el i4 que el desplazamiento llega hasta el margen que quería. En la vista M pueden quedar lecturas recortadas. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.35).

## Versión de prueba 0.2.34

- App y motor **0.2.34**. El viewport del cuadro gana otros 100 píxeles a la derecha. El mapa gana 50 píxeles y el bloque de indicadores avanza hasta el margen M. Pendiente comprobar la diferencia en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.34).

## Versión de prueba 0.2.33

- App y motor **0.2.33**. El cuadro gana 40 píxeles de ancho y el fondo se difumina hacia el borde derecho. Las lecturas respetan el recorte M. Queda por comprobar el resultado en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.33).

## Versión de prueba 0.2.32

- App y motor **0.2.32**. Incluye la reapertura de Android Auto con la última imagen y cierre verificable (PR #46), la recuperación de la capa tras usar climatización (PR #47) y el encuadre más a la derecha del cuadro (PR #48).
- Queda por comprobar en el i4 la separación física del cuadro, la reapertura de Android Auto y el ajuste de temperatura del habitáculo con BMWLauncher visible. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.32).

## Versión de prueba 0.2.31

- App y motor **0.2.31**. Mapa del cuadro 25 píxeles más ancho, indicadores desplazados a la derecha y pronóstico actualizado en segundo plano con el nombre de la unidad administrativa del IGN cuando está disponible.
- Pendientes la comprobación del recorte, la recepción del nombre y la actualización al cambiar de municipio en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.31).

## Versión de prueba 0.2.30

- App y motor **0.2.30**. Integra el arranque autónomo y la recuperación de Android Auto y Atrás en TDTWorld de la PR #42, y el encuadre, recuperación del widget y fila de batería de la PR #43. El mapa del cuadro sigue siendo de muestra.
- Captura del mando **1.1.0** y Formato de Android Auto **1.0.0**. La selección automática del cuadro necesita un Cluster renderer que anuncie `widget_focus: 2`. Pendiente verificar la versión integrada en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.30).

## Versión de prueba 0.2.29

- App y motor **0.2.29**. La PR #41 evita que un fallo en la suscripción a Atrás retire la lectura de la rueda necesaria para arrancar Android Auto. Conserva Captura del mando **1.1.0**, Formato de Android Auto **1.0.0** y el mapa de muestra del cuadro.
- Las pruebas locales cubren el rechazo y la demora de Atrás. La apertura de Android Auto con el paquete completo queda pendiente de comprobar en el i4. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.29).

## Versión 0.2.27

- App y motor **0.2.27**. Integra las PR #29, #30 y #31. Conserva Captura del mando **1.1.0** y Formato de Android Auto **1.0.0**.
- La revisión equivalente se activó por ENET en el i4 y el usuario confirmó que Android Auto volvió a mostrar el mapa. En PC, la combinación pasó 535 pruebas y los módulos cambiados superaron la comprobación con Node 8.16.2.
- Continúan las comprobaciones de la excepción de las listas de AA, del audio de TDT al compartir la pantalla con AA y de la continuidad del cuadro durante una llamada.

## Versión 0.2.26

- **Publicada y verificada.** `v0.2.26` apunta a `d43f6d91b30441035780d083d780ffbd758dff5f`. Se descargaron de nuevo los dos ZIP y sus sumas. El ZIP principal contiene 169 archivos y tiene SHA-256 `9f002d6223a28a53ef8a597f4b8c3e2bc49d1f94403ec5ab9205d9cd98aa5f4a`. El ZIP opcional del cuadro contiene 15 archivos y tiene SHA-256 `836c5d5a5a5b723dad2be2b0db6353438b818f3e2f899e9611a0bebdf3581530`.
- App y motor **0.2.26**. La numeración supera la 0.2.25 usada en las pruebas del i4. Captura del mando **1.1.0** y Formato de Android Auto **1.0.0**.
- Integra apertura del widget condicionado a BMWLauncher (#25), recuperación y diagnóstico de Android Auto (#26), última lectura válida (#27), y degradado de altura y Back en TDTWorld (#28).
- El foco del widget se probó físicamente con la variante de Cluster renderer 0.8.13. Android Auto, la captura física de Back y las lecturas retenidas quedan pendientes de verificación en el i4 con el paquete integrado.
- Los ensayos locales de mapa y audio siguen en el checkout de investigación. [Descargas](https://github.com/javimagro/carlauncher/releases/tag/v0.2.26).

## Versión 0.2.24

- **Publicada y verificada en GitHub.** `v0.2.24` apunta al commit `d473f0d69edd6d08494cd5edb8251bc3bb6dc169` de `main`. El ZIP de 169 archivos y `SHA256SUMS.txt` se descargaron de nuevo. SHA-256 `f6f229d71e404804fa58d5d8169d3576bb2c353af07add6dd35d08113070d9f5`.
- App y motor **0.2.24**, Captura del mando **1.1.0**, Formato de Android Auto **1.0.0**. La PR #24 incorpora el cuadro, el trayecto y la observación del guiado en segundo plano.
- El cuadro se ofrece al arrancar y actualiza los datos mientras está seleccionado. Trayecto sigue recibiendo las lecturas originales de BMW. El resumen de la ruta activa usa sus datos vigentes y las paradas que BMW confirma como completadas.
- Confirmado en el i4 el 25-11-2026: el cuadro muestra datos al ir al menú principal y aunque no se abra BMWLauncher. Tras salir con la llave, cerrar y volver, el cuadro muestra velocidad mientras BMWLauncher sigue anunciando el widget. Kernel y servicios conservaron su instancia durante la prueba. Las otras vistas conservan su selección según el usuario. La recuperación del widget sigue pendiente. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.24).

## Versión 0.2.23

- **Publicada y verificada en GitHub.** `v0.2.23` apunta al commit `e21081e21a97cb58764646b50621ac11dbf142e1`. Se descargaron de nuevo el ZIP de 168 archivos y `SHA256SUMS.txt`. La descarga dio SHA-256 `919be8aca035accdcd6c147184d69b88236bde031b4465669d5af2d9dca95d70`. [Release y ZIP USB](https://github.com/javimagro/carlauncher/releases/tag/v0.2.23).
- App y motor **0.2.23**, Captura del mando **1.1.0**, Formato de Android Auto **1.0.0**. La integración reúne las PR de arranque y cierre de AA/TDTWorld, energía útil del i4 y radio FM/DAB.
- Radio solicita la fuente al abrir fuera de TDTWorld y permite cambiar, guardar favoritos y filtrar desde el panel. BMW tiene prioridad en los logos. TDTWorld recupera Cuatro y otras señales y usa el orden de Carlinkit.
- La lectura de energía útil y los mensajes eléctricos de AA se verifican en local. Queda probar en el i4 el envío al teléfono, el cálculo de paradas, la conexión de AA y el sonido de radio y TDT. [Bitácora técnica](BITACORA.md).

## Prueba del i4 con 0.2.22

El usuario confirma que los sensores de 0.2.22 ya funcionan. AA original abre a pantalla completa y el integrado daba error. La corrección espera el arranque de la sesión si el puente aún anuncia `off` y muestra el código del fallo. TDTWorld adopta la prioridad de Carlinkit, resuelve siete canales de Mediaset, recupera cuatro señales locales mediante HLS y separa las emisiones que comparten guía. Los ensayos locales cubren ambas correcciones. Queda comprobar AA integrado y la reproducción de los canales recuperados en el i4. Consulte [la bitácora](BITACORA.md) para las causas y las pruebas.

## Versión unificada 0.2.22

- App y motor **0.2.22**, Captura del mando **1.1.0**, Formato de Android Auto **1.0.0**. Mantiene IDs, manifiestos y binarios nativos anteriores. La [release 0.2.22](https://github.com/javimagro/carlauncher/releases/tag/v0.2.22) es el destino del ZIP y `SHA256SUMS.txt`; el hash del commit está en la etiqueta y en el informe de empaquetado.
- Reconciliados el `main` remoto, los tres worktrees anteriores y la PR16 del icono reducido. El código local antiguo ya estaba integrado o superado; se conserva intacto para no perder trabajo del usuario. Se recuperan las notas pendientes de eRoute/RTTI, sin activar experimentos ni incluir firmware.
- **Publicada y descargada de nuevo para verificar:** `v0.2.22`, commit `8d4b9153ca0e0d3751389643592d6bb3d53725a7` de `main`. Integradas PR16 y PR17. ZIP de 166 archivos y 23618809 bytes; SHA-256 `80725275216c5beb03ed1864ea0bbfc23b058e52a2553deb7f8c0d82f4620837`. La etiqueta y ambos adjuntos se han comprobado en GitHub. El informe y la verificación descargada quedan en `dist/release-0.2.22/`, ignorado por Git.

## Comprobado en local

- **472/472 pruebas** con `node --test --test-concurrency=4 emulator/split/*.test.js`. Diez regresiones iniciales fallan contra los módulos anteriores; la nueva suite cubre conexión/reconexión, llamadas detenidas, baja/cierre, respuestas tardías, ocultación/reapertura inmediata y contrapresión PCM.
- **123 archivos JS instalados** pasan sintaxis Node **8.16.2**; cargan los tres módulos de producción modificados. La telemetría actualizada tras la última revisión vuelve a pasar sintaxis/carga.
- HLS sintético con FFmpeg **9.0.2** y Node **8.16.2**: 250 cuadros, cero vaciados/reconexiones y 14 avances durante bloqueo deliberado de UI. Los bytes PCM recibidos no acreditan sonido. No se presenta la diferencia de tiempos del PC como mejora medida en MGU.
- Lector Store en Node 8: cuatro componentes y enlace OAP con donante sintético (21 módulos). ZIP final de 166 archivos, versiones/dependencias comprobadas. CRC y contenido cotejados contra el commit; descarga pública y SHA-256 comprobados.

## Cambios y límites

La auditoría local de concurrencia cubre la cancelación de Tiempo, el arranque de TDT DASH y el coste de dibujar rutas con cámara en movimiento. El lote se verifica por separado de la versión distribuida. [Evidencias y alcance de la comprobación](AUDITORIA-CONCURRENCIA-MGU21-2026-12.md)

- Telemetría: plazos de ocho segundos, reintentos a dos segundos, cierre nativo antes de reemplazar una conexión y descarte de respuestas antiguas. Cerrar/reabrir espera la generación anterior; un cierre pendiente o fallido no crea proxies nuevos.
- AA: espera contexto HMI reciente antes de capturar y hasta cuatro segundos si caduca durante el arranque. Ocultar cancela. Se mantienen restauración y bloqueo por retirada incierta. La causa física de las conexiones fallidas del usuario no se ha capturado.
- TDT: cola PCM de hasta 100 ms durante contrapresión breve; conserva orden y retira únicamente audio si se desborda. Mantiene presupuesto de reintentos, vídeo y foco BMW. Los chasquidos reales siguen pendientes de contraste audible.
- Conservados cockpit, barra de energía, TDT/logos, navegación, Radio, temas, toast e icono reducido. Mapa BMW propio y micrófono físico del asistente siguen pendientes. No se anuncia como terminada ninguna de esas funciones.
- No se ha conectado por SSH, instalado ni reiniciado el coche. No reiniciar `aapd` aisladamente. Los preloads usan `hmi8.service` y `aapd.service` y sus cambios de instalación requieren el arranque completo previsto por Store.

## Prueba instalada pendiente

Actualizar BMWLauncher y Motor gráfico a 0.2.22 desde Store → `javimagro/carlauncher` → Tags → Comprobar ahora. Cerrar y volver a abrir la app. Comprobar varios arranques de Datos y AA, alternancia AA/BMW, controles, recuperación tras ocultación y cámara, cockpit intacto y TDT prolongada por altavoces. Registrar fase/diagnóstico del fallo antes de reiniciar. Conectar o escribir en la unidad requiere autorización expresa vigente.

Para volver atrás, reinstalar app y motor 0.2.21 conservando los datos privados. Las fuentes experimentales y extracciones permanecen fuera del paquete distribuido. Detalles y evidencia: [BITACORA.md](BITACORA.md), [ARQUITECTURA.md](ARQUITECTURA.md).
