# Calidad del mapa principal de BMWLauncher

## Desplazamiento lateral de los pines al mover el mapa

El ajuste lateral de los puntos de interés se elegía desde cero en
cada cuadro. Al abrirse un hueco, un pin ya visible podía volver de
golpe a su anclaje o saltar entre dos desplazamientos que seguían
siendo válidos. El mapa principal conserva el desplazamiento del
último cuadro mientras el anclaje y los metadatos de colocación del
punto sigan siendo compatibles. Vuelve gradualmente al anclaje cuando
se despeja el recorrido completo. Si se ocupa la posición previa,
busca el punto libre más próximo dentro de su margen de 52 píxeles.
Conserva las reglas de separación y la prioridad de los controles.

El avance lateral se limita a 0,18 píxeles lógicos por ms con un
máximo de 5,94 por cuadro. La regresión incluye una obstrucción
entre dos extremos libres, una actualización tras 900 ms de pantalla
en reposo y la aparición de un control sobre la posición anterior.
Se verifica que el anclaje conserva las coordenadas del POI y que el
desplazamiento desaparece al limpiar la colocación. Las zonas
táctiles proceden del cuadro que utiliza la posición animada.

Se repitieron 3.920 cuadros en Node 8.16.2 con datos BMW de Ciutat
Vella, Bonaire, Dénia y el enlace de la V-30. En cada cuadro se
conservaron exactamente los puntos visibles y su orden. Los cambios
laterales de al menos 8 píxeles bajaron de 12 a 4. Los cuatro saltos
de vuelta al anclaje se convirtieron en deslizamientos. Los cuatro
saltos restantes se dieron al quedar ocupada la posición anterior.
El p95 del paso aislado de colocación subió entre 0,02 y 0,06 ms en
el PC. La comparativa `comparativa-deslizamiento-pin-bmw.png` muestra
los Baños del Almirante, en el mismo encuadre 32 ms después de
despejarse el anclaje. Pasaron 978 pruebas en serie y la sintaxis y
carga en Node 8.16.2. Queda medir la presentación en la MGU.

## Selección del punto dibujado en el mapa principal

Al tocar un punto, la interfaz volvía a calcular los pines con los
datos y la cámara del momento del toque. Entre dos cuadros podía
recibir otros puntos y abrir una ficha distinta de la que se veía.
También se podía seleccionar un punto que aún no se había dibujado.

La vista principal entrega las zonas táctiles de los marcadores del
último cuadro compuesto. Se conserva el umbral de opacidad y la
prioridad de los controles dibujados encima. Al levantar el dedo se
comprueba que el mismo punto sigue bajo el toque. Antes de abrirlo,
también se valida su identidad, posición, categoría y tipo contra
los datos vigentes. Un pin local puede seguir aprovechando la ficha
BMW que llega mientras el dedo está sobre él. Si el mismo ID se usa
para un punto distinto, el toque se descarta.

Con cartografía BMW de Ciutat Vella se reprodujo el cambio de orden
entre la Real Academia de Cultura y la Fonoteca Municipal durante
un intervalo sin redibujado. La revisión `4096f1d` seleccionó la
Fonoteca al tocar la Academia. La corrección abrió la Academia y
permitió seleccionar la Fonoteca después de dibujar su pin. El
cambio de orden se reprodujo en el PC sobre dos puntos del lector
NDS real. La comparación `comparativa-toque-poi-bmw.png` se guardó
localmente. Pasaron 977 pruebas en serie y la sintaxis y carga en
Node 8.16.2. Queda verificar la entrega y los tiempos del toque en
la unidad iDrive.

## Continuidad del fundido al renovar los datos BMW

El fundido de salida termina inmediatamente si la geometría que lo
sustenta deja de estar disponible. La revisión de teselas podía
recrear todos los rótulos tras recibir terreno, aunque sus líneas
siguieran siendo las mismas. También ocurría al incorporar nombres
de otras vías. El cambio de objeto interrumpía el fundido incluso
con el mismo texto y los mismos vértices de origen.

El cargador del mapa principal conserva las selecciones de líneas
con el mismo contenido y orden. Los nombres reutilizan su selección
mientras se mantengan esas capas y su revisión de texto. Si cambia
el catálogo de nombres, se conservan los objetos que siguen teniendo
el mismo texto y vértices, referencias, alias y cruces pertinentes.
Los cruces se recalculan si cambia su propia entrada y se comparan
por posición. La retirada de un nombre o de su geometría y el cambio
de producto invalidan su fundido anterior.

La regresión une una calle de dos fragmentos e inicia su retirada.
La llegada de terreno, otro nombre y otro cruce mantiene su opacidad
del 50 % a los 80 ms. Un cambio de producto que retira la calle
la oculta inmediatamente. La comparación local de la CV-31 muestra
el escudo ausente en la referencia y aún a media opacidad con el
ajuste a los 80 ms. Usa el fondo BMW leído por el auxiliar real y
un cambio de nivel de detalle reproducido en el PC. La captura
`comparacion-fundido-con-recambio-bmw.png` se guardó localmente.

La referencia `734d3d5` y el candidato recibieron las mismas
respuestas del auxiliar durante 877 cuadros en la V-30 y Dénia.
Coincidieron las solicitudes, los valores entregados al colocador y
las órdenes del fondo. La referencia reconstruyó 986 instancias de
rótulos equivalentes, 958 en la V-30 y 28 en Dénia. El candidato
conservó las 986. En una pasada intermedia quedaban 73 cambios
porque los cruces podían venir en objetos nuevos con las mismas
coordenadas. Comparar su posición eliminó esos cambios. Queda
cotejar la cadencia y legibilidad del fundido en el i4.
Pasaron 976 pruebas en serie y la sintaxis y carga en Node 8.16.2.

## Reutilización de la selección y de los trazos viales

En la V-30, la traza con el auxiliar NDS real de `5fcc8e2` registró
28 listas de carreteras durante 382 dibujos. En 26 ocasiones cambió
la lista pero coincidían todos los objetos de vía y su orden. Al
cambiar la referencia, el dibujante volvía a agrupar las vías y a
comprobar las uniones de puentes y túneles. La selección principal y
su respaldo conservan ahora la última lista cuando las capas de las
teselas y de Routing coinciden en contenido y orden. Cambiar una capa
o su orden vuelve a preparar la selección.

El mapa distingue la grabación vial de la del fondo. Una respuesta
de terreno tardía puede completar el fondo reutilizando los trazos
ya grabados. La validez de esos trazos exige la misma proyección,
tema, reducción de detalle, red visible, cruces y modo de composición
con edificios. Si se está usando el respaldo, comprueba también su
selección. La regresión reproduce la llegada de terreno fino con el
mismo callejero y comprueba que cambia el color del terreno sin
volver a grabar los trazos. Otra regresión cubre el cambio de orden,
el suplemento Routing y el cambio de producto.

Con el cambio de selección activo, el auxiliar real devolvió las
mismas 2.661 líneas BMD de la escena. El dibujante recibió solo dos
listas en 393 dibujos, al llegar el mapa base y al incorporar Routing.
En Node 8.16.2 se repitieron 382 poses con las 4.838 líneas del estado
completo. Se simularon las 26 renovaciones sin cambios observadas.
Coincidieron todas las órdenes viales palabra a palabra. En esos 26
cuadros, la mediana de la preparación y el dibujo vial en el PC pasó
de 27,66 a 7,12 ms. Sobre la secuencia completa pasó de 7,66 a 7,30 ms.
Son resultados de un ensayo local con la misma geometría. Queda medir
el tiempo de presentación y las latencias de la MGU.

Una segunda comparación entregó los mismos mensajes del auxiliar a
ambas revisiones, con las mismas poses y el mismo reloj por cuadro.
Coincidieron todas las órdenes del mapa en 283 cuadros de la V-30 y
el puerto de Dénia, incluidos 269 con imagen. Las dos ejecuciones
solicitaron los mismos datos. La comparación aisló el mapa de los
fundidos de rótulos y pines que pueden variar entre capturas separadas.
Las capturas de la pasada se guardaron en `contraste-mismos-paquetes-viales`.
Pasaron 975 pruebas en serie y la sintaxis y carga en Node 8.16.2.

## Reaparición de un rótulo en otro tramo de la calle

Al recuperar espacio durante su fundido de salida, un rótulo
heredaba la opacidad anterior por el ID de la calle. Podía
reaparecer casi opaco en una posición muy alejada dentro del
panel. El dibujante reproyecta el anclaje geográfico de salida
con la cámara vigente. Si la nueva colocación está a un máximo
de 25 píxeles, continúa el fundido. Si está más lejos, usa la
transición de entrada de 160 ms desde transparente. El criterio
de 25 píxeles es el que ya se usa al recolocar un rótulo visible.

Se repitieron 270 secuencias con nombres y geometrías de BMW E19
en Ciutat Vella, Dénia, València en planta y perspectiva y Xàbia.
Se variaron giro, escala, nivel de detalle y ocupación por paneles.
En Node 8.16.2, las 1.051 reapariciones observadas conservaron
posición, rotación y orden respecto a la referencia 1c9020c.
834 continuaron el fundido cercano y 217 arrancaron desde
transparente al volver en otro tramo. La distancia máxima
detectada fue de 442,5 píxeles en un rótulo de la calle Carlos
Sentí. El caso cercano y el cambio de posición con un panel
quedan cubiertos por pruebas del emulador. La presentación y
la legibilidad durante la marcha se deben cotejar en el i4.

En el encuadre de 1042 × 468 del paseo del Saladar, el texto
recupera espacio a 42,6 píxeles de la posición anterior. En el
primer cuadro cambian 864 píxeles del rótulo y, a los 80 ms, 806.
A los 161 ms, los dos cuadros coinciden píxel a píxel. Las
capturas de comparación usan el mismo fondo BMW y la misma
cámara, con la reducción de detalle alternada en el simulador.
Pasaron las 972 pruebas en serie y la comprobación de sintaxis
y carga en Node 8.16.2.

## Proyección de cubiertas en la vista en planta

El perfil de `fba93b8` en el PC atribuye a las vías y su proyección
el mayor coste en la V-30. En 28 dibujos se examinó el recorte de
tramos dentro de una vía que ya superaba el filtrado por extensión.
Con bloques de ocho segmentos, podía descartar 3.586 de 190.500
segmentos. Los bloques de 16 descartaban 1.100. Se conservó el
recorte existente porque el nuevo índice solo ahorraría hasta el
1,9 % en esa muestra y exigiría más comprobaciones por vía.

En Ciutat Vella, la vista en planta proyectaba los vértices de las
fachadas antes de saltarse esas caras. El mapa principal conserva
por malla la selección de cubiertas y la lista de vértices que
utilizan. Proyecta cada uno una vez por fotograma. La caché se
libera junto a la malla. Se mantienen el recorte, los colores, la
profundidad, la opacidad y el orden originales de las caras.

El auxiliar de producción leyó seis modelos BMW en Ciutat Vella.
Se compararon las órdenes de ambas revisiones en Node 8.16.2 con
540 poses en planta y 540 en perspectiva, incluyendo día, noche y
fundido de modelos. Los 1.080 pares de órdenes coincidieron palabra
a palabra. En planta se pasó de 2.124 a 1.002 proyecciones en el
mismo cuadro. El p50 de dibujo aislado pasó de 0,334 a 0,181 ms y
el p95 de 0,734 a 0,490 ms en el PC. En perspectiva se mantuvieron
2.174 proyecciones y el p50 fue 0,894 → 0,890 ms. La captura
`validar-cubiertas-candidato/ciutat-vella-maximo.png` muestra la
vista en planta del mapa principal con el catálogo combinado.
Pasaron 974 pruebas en serie y la sintaxis y carga en Node 8.16.2.
Queda medir el coste total y la presentación en la MGU.

## Condiciones de vehículos y clasificación de caminos

El ELF BMW `libnav_ndslib.so`, SHA-256
`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`,
identifica `0x38` como `FrequentlyUsedVehicleTypes`.
El getter estándar compara el tipo en `0x235697`. El
decodificador en `0x25a342` toma la rama `0x25b9d6`
y lee ocho bits en `0x242752`. En ese mismo decodificador,
`0x21` es un marcador sin carga. Estas direcciones corresponden a
la lectura de atributos. Los constructores de los manejadores de
restricciones y los getters de valores tienen enumeraciones propias.

El directorio de guiado usa la pareja `(0x21, 0x38)` en
11.976 bloques de E19 y 20 de E35 y EAA. El formato observado es
disperso, con presencia por índice y listas alineadas por byte.
En los ámbitos 1 y 3 hay un bit adicional por registro. El valor
de vehículo se cuenta tal como viene en los datos.
`Inspect-NdsRouting.py --vehicle-conditions` solo lo asocia
a un enlace si se trata de un ámbito 1 o 2, el índice tiene el tamaño
del rango local y todas las posiciones con valor apuntan a enlaces
existentes. Los ámbitos 3 y 4 quedan como registros sin enlazar.

| Miembro BMW | Ámbitos 1 y 2, valores asociados | Registros leídos sin enlace verificado |
| --- | ---: | ---: |
| E19 | 101.103 de `0x81`, 162 de `0x59`, 10 de `0x51` | 7.566 |
| E35 | 7 de `0x81` | 0 |
| EAA | 67 de `0x81` | 12 |

En E19 quedaron fuera del cruce cinco teselas con topología no
reconocida por la sonda. En las ocho ventanas cotejadas con el BTN,
`0x81` aparece en 204 de 17.320 coincidencias con vías para
coches y en ninguna de las 868 peatonales ni de las 142 ciclistas.
La comparación exige coincidencia de geometría en al menos el 80 %
de las muestras del tramo, con umbral de 5 m y descarte de ambigüedad
con otra clase. Las fuentes públicas solo sirvieron de contraste.
[Capas del BTN del IGN](https://www.ign.es/web/ign/portal/estilos-de-los-servicios-de-teselas-vectoriales).

El dato recoge una condición de vehículo y no acredita que el tramo
sea un camino peatonal, un carril bici, una vía privada o un acceso
cerrado. El mapa conserva las clases de jerarquía verificadas para
esas vías. La siguiente prueba de clasificación requiere una muestra
con un atributo de usuarios lentos o una red peatonal específica y el
cotejo de sus identificadores. No se hallaron tablas peatonales o de
bici en los tres miembros BMD estudiados.
[Condiciones y atributos en NDS](https://nds-association.org/nds-map-attributes-and-conditions/).

## Unión del agua costera y el mar abierto

Las capturas de Alcúdia en perspectiva y Pollença en planta
mostraban un salto recto de color dentro del agua. Se invirtió
la cámara y se comprobaron cuatro puntos por escena, repartidos
a ambos lados del corte. El salto coincide con el borde de la
malla BMD 0x99 y, en Alcúdia, se encuentra dentro de la misma
tesela de nivel 13. Los ocho puntos están dentro de la misma
capa marina en las teselas de la Base Topográfica Nacional del
IGN. [Servicio de teselas BTN](https://www.ign.es/web/ign/portal/ide-area-nodo-ide-ign).

El mapa principal comparte el azul del agua costera con el fondo
marino confirmado. Toma #95CDE4 de día y #1B4860 de noche, los
colores que ya usaba junto al litoral. La malla 0x99 conserva
su identidad para los nombres de bahías y el orden de dibujo.
El agua interior, los ríos y los canales conservan su paleta.
La vista regional sigue usando fondo neutro donde falta una
máscara de agua o de tierra confirmada.

El ensayo con el lector BMW real reprodujo 256 cuadros de
Pollença, Alcúdia, Mazarrón y Sant Antoni durante pequeños
giros y desplazamientos. Se compararon ambas paletas con la
referencia edb47d5 en Node 8.16.2. Entre ambos lotes cambiaron
12.132 palabras de color del mar. Las longitudes de los paquetes
de dibujo y todas las coordenadas e instrucciones coincidieron.
La regresión renderiza la unión en día y noche y coteja también
los píxeles de tierra y agua interior.

Las capturas de 1042 × 468 de Alcúdia de día y Pollença de noche
conservan el encuadre y los nombres. En la fila 210, los cuatro
puntos de Alcúdia pasan de (151, 206, 228) y (162, 212, 232) a
(151, 206, 228) en ambos lados. En Pollença pasan de (27, 72, 96)
y (23, 63, 86) a (27, 72, 96) en ambos lados. Se inspeccionaron las
comparativas completas. Pasaron 971 pruebas con ejecución en serie.
Las pasadas concurrentes habían agotado plazos de pruebas de
arranque, radio y Android Auto. La sintaxis y la carga del mapa se
comprobaron con Node 8.16.2. Queda comprobar la presentación en la MGU.

## Nombres de bahías y golfos

En Europe JOY E19, los registros BMW de nombre 000e contienen el texto
y el anclaje de Badia de Palma (160167), Badia de Pollença (160168),
Badia d'Alcúdia (160169), Golfo de Mazarrón (160170), Badia de Fornells
(160179) y Badia de Sant Antoni (160205). Los seis anclajes caen sobre
agua costera BMD 0x99 en niveles 9, 11 y 13. Badia Gran (162394) cae
sobre tierra y tejido urbano. La verificación geográfica independiente
identifica varias de esas zonas marítimas.
[Inventario de masas de agua de Baleares](https://apps.caib.es/sites/aigua/f/415106#page=7) ·
[Cartografía del Ayuntamiento de Mazarrón](https://www.mazarron.es/export/sites/mazarron/es/infraestructuras-y-urbanismo/planes/.content/documentos/19_09_2025_MOD_PUNTUAL_REPARCELACION_FARO/MODIFICACION-PUNTUAL-DEL-PROYECTO-DE-REPARCELACION-DEL-FARO.pdf#page=86).

El mapa principal trata el nombre como rótulo de agua si el anclaje
BMW cae dentro de una malla costera explícita. Usa el contraste y la
escala de los nombres de agua, a partir de zoom 12,4 con fundido. La
caja completa debe caber en el agua y compartir espacio con el resto
de etiquetas. El centro del texto puede apartarse hasta 70 píxeles
del punto para evitar un obstáculo. Es un margen de presentación.
La malla de agua puede abarcar dos bahías vecinas y no delimita cada
topónimo por separado. Los nombres de localidades, el mar inferido
de una tesela y los lagos conservan su tratamiento anterior.

En la reproducción de 1042 × 468 con el auxiliar NDS real y la
misma cámara que en la referencia `1f0036c`, aparecen Palma,
Pollença, Alcúdia y Mazarrón. Los cambios se limitan a una caja en
cada captura, con 1.349, 1.693, 1.573 y 1.729 píxeles cambiados,
respectivamente. Se incluyen temas día y noche y vista en planta
e inclinada. Sant Antoni conserva la imagen de referencia, al
no haber una posición admisible para el texto en ese encuadre.
Los controles de Badia Gran y Mar Menor coinciden píxel a píxel.
La regresión valida la clase de malla requerida, el margen de
colocación, las exclusiones y la tinta de agua. Pasaron 970
pruebas y el módulo carga en Node 8.16.2. Falta comprobar la
legibilidad en la unidad.

### Cumbres y puertos de montaña

El ELF NavigationBasic original de SHA-256
`6c58158c13a7d6fe641319a46550b29553209c03572b7c45a52c1be12c8490f5`
contiene el perfil `mountain.naming` en `0x1adc2cd`. El
desensamblado de `0x1365c39` a `0x1365c46` vincula
`ePOINT_MOUNTAIN_PEAK` con `0x7d5`. La tabla de estilo
de `0x252bd00` enlaza ese identificador con `mountainPeak`.
Otra familia de funciones etiqueta la categoría
`POICAT_MOUNTAIN_PASS_SUMMIT` con `0x57` en `0xa8e477`
y con `0x59` en `0xa8ea63`. Son enumeraciones de dibujo
y catálogo interno. No se ha establecido la correspondencia con los
campos de NDS `catId`, `iconSetId` o `catIconSetId`.
En E19, E35 y EAA no hay coincidencias con el código de dibujo
2005 en esos tres campos. Tampoco se verificó un tipo de registro
de punto que contenga una cumbre con nombre. Los prefijos por sí
solos producirían errores como tratar la localidad Puig d'en Valls
como una cumbre. La siguiente prueba es seguir la tabla de
conversión de clases hasta su decodificador y comprobar una
tesela con el anclaje de una cumbre conocida.

## Continuidad de los espacios protegidos al leer una tesela

Al combinar los archivos regionales de una tesela, el lector indicaba
si faltaban partes, pero el clasificador de puntos solo consultaba la
geometría que había llegado. Una malla de tierra válida podía hacer que
se diese por definitiva una parte de la tesela. En el caso inverso, se
podía clasificar un punto con la malla de nivel 11 mientras faltaba una
parte del nivel 13.

El auxiliar conserva el estado de lectura del terreno por separado del
estado de las vías. Cuando queda terreno por leer en el nivel que debe
decidir sobre un punto, indica su identificador como pendiente. La vista
mantiene el pin ya confirmado si ese identificador sigue en una celda
solicitada del mismo producto BMW. Un punto nuevo espera la
confirmación. Si una respuesta completa descarta el punto, se retira de
la vista. La petición y el reintento de la tesela se reutilizan.

Con Node 8.16.2 se repitió la lectura de la tesela de l'Albufera
`629014441` con el auxiliar real. Se introdujo un segundo miembro en el
índice de ensayo y se interrumpió su primera lectura. Llegaron 184
mallas BMW del miembro legible. La referencia `8c6247d` dio el pin por
confirmado con la lectura parcial. El candidato marcó el identificador
como pendiente y lo confirmó cuando el segundo miembro terminó. La
regresión del simulador verifica además que se mantiene un pin previo
mientras falta terreno y que se retiran los puntos de fuera de la
ventana y los descartados por una respuesta completa.

Seis capturas a 1042 × 468 con lecturas completas coincidieron píxel a
píxel y en las distribuciones de palabras de órdenes. Cubren l'Albufera
de día y de noche, Marjal Pego-Oliva, Ses Salines, El Hondo y el control
del Parc Krekovic. Pasaron 969 pruebas y los cuatro módulos instalados
pasaron sintaxis y carga en Node 8.16.2. Queda verificar la presentación
durante una lectura parcial en el i4.

## Fronteras y tipos lineales sin clasificar

En `NavigationBasic` original de SHA-256
`6c58158c13a7d6fe641319a46550b29553209c03572b7c45a52c1be12c8490f5`,
REA identificó el ELF x86-64. El proveedor profundo no estaba habilitado
para ese formato en Windows. Los bytes ELF y sus relocaciones localizan
`line.countryborder` en `0x1adef12`, referenciado desde `0x252a9e8`.
Las entradas `0x252b690` y `0x252b6a0` asocian los códigos de estilo
`0x3fa` y `0x3fb` a `border0` y `border1`. La función `0x1364a0a`
asocia `0x411` a `eLINE_SPECIAL_ADMIN_REGION_BORDER` y `0x451` a
`eLINE_SEA_BORDER_COUNTRY`. Son identificadores de dibujo del motor.
La asociación con el código de capa de una tesela NDS sigue por verificar.

El censo de E19 resolvió las 10.627 filas, incluidas 2.927 referencias
a patrones. Sumando las otras 297 teselas íntegras E35 y EAA, en el grupo
lineal `0x20` solo se observaron los tipos `1`, `5`, `16` y `18`. Se
conserva la distinción existente entre vías, ferris, ferrocarril, cursos
de agua y canales. Las tablas `trafficZonePolygonTable` de los tres
miembros GPE comprobados están vacías. La jerarquía administrativa y las
capas de presentación son conceptos distintos en NDS.
[Descripción de capas de NDS](https://nds-association.org/nds-live-open-source-data-map-devlopment/).

El índice de ensayo europeo señala `EZ_/OMEZ_EI9.NDS` para los
encuadres regionales de El Pertús y Fuentes de Oñoro. También señala
`E2B/NHE2BEI9.NDS` y `E14/NHE14EI9.NDS` a mayor detalle,
respectivamente. Ninguna de las tres copias locales del ZIP contiene
una copia verificable de esos miembros. Para E16, que también figura
en El Pertús al nivel 7, se verificó la segunda de sus 21 piezas con
el SHA-1 del manifiesto. Se recuperaron 540 marcos Zstd de 65.536 bytes
entre los números de página candidatos 163 y 703. Todas sus páginas
SQLite eran hojas de índice. El prefijo con el índice ZV del miembro
y las filas BMD de la zona siguen ausentes. Los encuadres de frontera
quedan identificados para el cotejo cuando haya una muestra completa.

El lector principal daba el estilo de calle genérica a cualquier
tipo lineal desconocido. Se reprodujo con un bloque de ensayo junto a
un río. Ahora consume sus bits dentro del presupuesto de la tesela,
omite la geometría y conserva su ordinal para resolver el nombre del
río. El lector del cuadro conserva su interpretación. El cambio evita
categorizar como calle una capa que el mapa principal todavía no sabe
identificar.

Coincidieron píxel a píxel tres comparaciones con cartografía BMW
en el PC. Cubren la vista regional de l'Albufera, el norte del mismo
parque de noche y la vista urbana de Palma. También coincidió la
distribución de palabras de órdenes de los tres ensayos de cámara.
Pasaron 968 pruebas y se comprobó sintaxis y carga en Node 8.16.2.

## Descarte de vías por grupos fuera de pantalla

Con la cartografía BMW y el perfilador del PC, el trazado de vías, la
proyección y la prueba de sus límites concentraron el 42,9 % de las
muestras en Orriols y el 31,0 % en el centro de València. El peso de
colocar los nombres fue del 10,2 % y el 21,7 %, respectivamente. El perfil
incluye trabajo del propio inspector y orienta la búsqueda, sin atribuir
a los nombres de barrio las variaciones de tiempo entre pasadas.

Cada clase y altura de la red vial conserva su orden de pintado. En
grupos grandes se calcula una caja por cada 32 vías contiguas al preparar
la geometría. Si la caja queda fuera del área de dibujo ampliada, se
omite el grupo. Si toca esa área, se conserva la comprobación de cada
vía. Los grupos con límites ausentes y las cajas que cruzan el límite
del mundo mantienen el descarte conservador. El cuadro utiliza otras
funciones del módulo y sigue su propio recorrido.

Se comparó solo el tiempo de generar las órdenes de carretera con
Node 8.16.2. Ambas variantes recibieron la misma ventana BMW y las mismas
poses; el orden de ejecución se alternó por fotograma. Coincidieron byte a
byte las órdenes de vías de superficie, puentes y túneles en las 300
poses medidas por escena. También coincidieron los PNG completos de las
tres vistas, obtenidos en ejecuciones separadas.

| Escena BMW | Mediana antes → después (ms) | p95 antes → después (ms) |
| --- | ---: | ---: |
| Orriols, día, 2D | 3,781 → 3,743 | 5,539 → 5,554 |
| Centro de València, noche, 2D | 2,693 → 2,623 | 13,857 → 9,928 |
| Enlace V-30, día, perspectiva | 5,386 → 5,418 | 17,630 → 15,985 |

La mediana se mantuvo próxima a la referencia en las tres vistas. El p95
mejoró en dos en esta pasada. El dibujo completo presentó variación entre
ejecuciones independientes en el PC. Sigue pendiente medir el tiempo de
presentación, el coste al renovar ventanas y el uso de memoria en la MGU.
La regresión con el antimeridiano prueba un grupo descartable, un tramo
visible que cruza el límite y otro sin límites, manteniendo el orden.

## Alcance y referencia

Se trabaja en la MGU/iDrive 8 de BMWLauncher. El rediseño se aplica al navegador principal. La composición,
paleta, cámara y marcador del cuadro quedan fuera de esta iteración. El punto de comparación es el árbol local de
previsualización basado en 0.2.81, commit 3ab06c7f9134593c4a06ab090db5aaedf2bc4afc, más sus cambios locales
anteriores al rediseño. Longitud focal, anclaje y posición del marcador provienen de esa misma referencia. El
límite central sigue siendo 19,2 y la escala de seguimiento próxima 18,2. Los registros del cuadro conservan 16,5.

Las referencias públicas de Google muestran categorías semánticas y estilos por nivel. Sus valores corresponden
a Maps JavaScript. BMWLauncher mantiene su interfaz y su propia paleta.
[Categorías](https://developers.google.com/maps/documentation/javascript/cloud-customization/taxonomy).
[Estilos por zoom](https://developers.google.com/maps/documentation/javascript/cloud-customization/zoom-levels).
[Diseño de navegación de Google Maps](https://support.google.com/maps/answer/3273406?hl=en).

## Datos y recorrido de producción

La ventana de la cámara marca un conjunto de teselas. El auxiliar abre el ROOT.NDS activo en solo lectura y
obtiene la asociación de teselas en tileContentIndexTable. El lector x86-64 recupera bmdTileTable.ndsData
de los miembros regionales. La caché conserva padres de respaldo y reutiliza la geometría geográfica. El hilo de
la interfaz proyecta la geometría visible y genera comandos de Renderer. Los edificios y el relieve usan sus
miembros propios. La cartografía sigue siendo cien por cien BMW.

| Dato BMW | Uso y alcance demostrados | Representación principal |
| --- | --- | --- |
| BMD superficie 0x9f | Malla terrestre de la tesela | Fondo cálido suave de día, gris petróleo de noche |
| BMD 0x34 | Tejido urbano. Incluye barrios y usos mixtos | Suelo urbano gris |
| BMD 0x38 | Zonas de actividad industrial y comercial, con parcelas y viales de otros usos dentro | Gris azulado |
| BMD 0x06 | Recintos comerciales contrastados con centros y parques de tiendas | Beige apagado de día y pardo oscuro de noche |
| BMD 0x82 | Cobertura arbolada cotejada en Lorca | Verde de bosque |
| BMD 0x51 | Superficies verdes cotejadas con jardines y parques de València | Verde claro o verde oscuro según tema |
| BMD 0x97 y malla terrestre costera | Agua interior y separación mar/tierra | Azules de agua |
| BMD 0x52 | Suelo de espacios protegidos, coincide con perímetros de l’Albufera, Pego-Oliva y Sierra Espuña | Verde propio por debajo de otros usos y del agua |
| BMD 0x4a y 0x4b | Recinto y superficies de rodaje o pista del aeropuerto de València | Dos grises aeronáuticos |
| BMD superficie 0x40 | Dos recintos de aparcamiento en Son Sant Joan, comprobados en niveles 11 y 13 | Relleno gris azulado, bajo los accesos y con el POI de aparcamiento independiente |
| BMD detalle 0x03, 0x11, 0x1a y 0xb6 | Plantas de hoteles, una terminal, una iglesia y edificios singulares en València y Castellón | Rellenos según uso a escala próxima, sobre el terreno y bajo las calles |
| POI `catId=219` | Salidas numeradas y sin número con referencia al enlace vial | Placa del número BMW sobre su anclaje, o «Salida» a escala próxima para los registros sin número |
| BMD 0x54 | Recintos deportivos, entre ellos Mestalla y el Monte Tossal | Verde de instalaciones recreativas |
| BMD 0x59 | Superficie de golf comprobada en E19, incluidos El Saler, Oliva Nova y Xàbia | Verde oliva suave con la geometría BMW. Los POI de categoría 20020 llevan una bandera y su nombre |
| BMD 0x56 | Parques de atracciones y parques acuáticos cotejados con puntos BMW | Verde oliva suave bajo carreteras y zonas de agua |
| BMD 0x53 y 0x61 | Cementerios y parques de fauna, respectivamente | Dos verdes apagados |
| BMD 0xb1 y 0xb3 | Campus universitarios y recintos hospitalarios, respectivamente | Gris violáceo y gris rosado |
| BMD 0x95 y 0x99 | Canales con superficie y agua litoral, respectivamente | Canales con azul propio. El agua litoral comparte el color del mar de fondo. |
| BMD superficie 0x96 | Seis mallas de la desembocadura y la dársena de Guardamar en niveles 7, 9, 11 y 13 | Lámina de agua bajo calles y conducciones |
| BMD superficies 0x3a y 0x3b | Espacios pavimentados de Llano del Beal y Balsapintada, y plaza ajardinada del Río Duero | Relleno urbano cálido y verde suave, respectivamente |
| BMD 0x88 | Arenales costeros cotejados con playas y dunas | Arena clara de día y pardo apagado de noche |
| BMD grupo 0x20, tipo 1, clase 0–1 | Red de mayor jerarquía, con ejes de autopista observados | Autopista/autovía, color y ancho principales |
| BMD grupo 0x20, tipo 1, bits 0x10 y 0x20 del atributo de 17 bits | Marcas de estructura contrastadas con pasos elevados y subterráneos | Contorno elevado sobre las calles de superficie y paso inferior atenuado |
| Clase 2 | Red troncal BMD. Incluye tramos de N-332, N-340 y Ma-15 | Entre autovía y arterial en grosor y contraste |
| Clase 3 | Red arterial. Incluye tramos de N-332, N-340, CV-50 y CV-70 | Arterial |
| Clase 4 | Colectoras | Vía intermedia |
| Clase 5 | Red de detalle predominante en el callejero | Calle local |
| Clase 6 | Vías de servicio y vías menores en el cotejo | Trazo de servicio |
| Clase 7 | Jerarquía mínima, predominante en caminos y con algunos accesos para vehículos | Trazo local fino, con contraste y prioridad menores |
| BMD y Routing, bits `0x180` de la palabra de 17 bits | Sentidos permitidos respecto al orden de la geometría BMW | Flechas discretas junto a cruces y sobre calles próximas de sentido único |
| BMD grupo 0x20, tipo 5 | Ferrocarril y tranvía. Trazado cotejado en Lorca, Cartagena, Dénia, València y Águilas | Capa ferroviaria fina y discontinua al acercar, por debajo de las carreteras |
| BMD grupo 0x20, tipo 16 | Ejes hidrográficos cotejados con el IGN, incluidos cauces naturales y artificiales | Trazo continuo azul por debajo de las carreteras |
| BMD grupo 0x20, tipo 18 | Canales y acequias de trazado regional | Azul propio, bajo las carreteras, con geometría independiente a partir del nivel 9 |
| BMD superficie 0x01 en nivel 15 | Huellas de edificios cotejadas con fachadas de València | Silueta plana en acercamiento y por debajo de las calles |
| BMD superficie 0x05 en nivel 15 | Huellas de edificaciones comerciales en el producto comprobado | Silueta de tono cálido en acercamiento y por debajo de las calles |
| BMD 0xb2 en nivel 15 | Planta simplificada de instalaciones hospitalarias, contrastada con edificios de Catastro | Silueta gris rosada bajo las calles a escala urbana |
| LME / DTM | Triángulos XYZ y relieve validado, cobertura regional | Techo de planta real en 2D o malla completa en 3D, sombra de relieve |
| namedObjectTable 0009, 000a y 000e | Municipio, núcleo y punto con nombre, respectivamente | Nombre regional, nombre local y punto de detalle, con jerarquía según zoom |
| namedObjectTable 0015 y BMD 0x96, destino 9 | Nombres y anclajes de barrios y zonas locales. Las referencias en niveles 11 y 13 aportan la escala | Rótulo de barrio con prioridad y tamaño propios. Se retira gradualmente al entrar en la escala de calle |
| BMD grupos 0x02 y 0x01, atributo 0x96, destino 9 | Identificador de punto → objeto con nombre del mismo miembro | El primer nivel BMD con referencia al municipio determina su prioridad regional |
| BMD grupos 0x02 y 0x01, atributo 0xac, destino 9 | Clase comprobada de población vinculada al mismo punto que su nombre BMW | Tamaño y prioridad entre municipios en el mapa principal |
| BMD grupos 0x04 y 0x01, atributo 0x96, y objeto 000b | ID exacto de línea → ID de nombre → texto local | Calle alineada a la vía por clase, zoom y espacio disponible |
| BMD atributo 0x90 y objeto 000b ROAD_NUMBER | Referencia directa al número de la vía, con prefijo y sufijo del registro | Escudo en el tramo visible, con escala por clase y sin duplicados |
| currentRoad, ruta activa e indicación | Texto BMW y geometría real del guiado | Nombre alineado si la posición coincide con la ruta y existe un tramo legible antes de la maniobra |
| POI BMW existentes | Punto, categoría, nombre y disponibilidad descriptiva cuando llegan del puente | Pines y ficha de detalle |
| POI almacenados en NDS | Registro local con categoría, posición y nombre del miembro regional | Pines del navegador principal y ficha local con categoría y coordenadas |
| POI 17020 con relación principal de tipo 0 | Recintos de comercio con centros, parques comerciales y mercados cotejados | Bolsa, nombre BMW y ficha local a escala urbana |
| POI 11030 y 11040, relación BMW de tipo 0 con otro punto de la misma categoría | Aparcamientos y accesos vinculados, contrastados en Dénia y Nueva Condomina | Un pin accesible a escala de barrio. Los accesos conservan coordenadas y ficha propia al acercar el mapa |
| POI 14010 y 16020, relación BMW de tipo 0 con titular de la misma categoría | Aeropuertos y centros sanitarios con accesos del mismo miembro, incluidos terminales y urgencias | Pin principal para el recinto. A escala de calle se mantienen los accesos con nombre y ficha propios |
| POI 11020 y relaciones BMW de tipo 0 | Área de carretera, de descanso o de servicio en cada punto del catálogo | Icono genérico, mesa o señal S según el nombre y el vínculo del área con un servicio |
| POI 15020 con nombre explícito de recinto | Polígonos industriales y parques empresariales de la colección mixta de BMW | Símbolo de fábrica, ficha local y rótulo compartido con la superficie homónima cercana |
| POI 20060 situado dentro de un recinto BMD 0x56 de nivel 13 | Parque de atracciones o acuático con nombre y posición del catálogo BMW | Noria, nombre compartido con sus referencias cercanas y ficha local |
| POI 21090 con denominación explícita de playa, cala o mirador | Puntos costeros y panorámicos de la categoría de interés general | Sombrilla o prismáticos con rótulo y ficha propios |
| POI 15060 y 21080 | Bibliotecas, auditorios y centros de actividad cultural, contrastados con guías municipales | Libro o escenario, nombre BMW, coordenadas y ficha local a escala urbana |
| POI 20030 con denominación de parque, jardín o espacio protegido | Colección mixta BMW con jardines urbanos, parques naturales, playas y otros lugares de ocio | Árbol verde y ficha local para los parques identificables. Los espacios protegidos aparecen a escala de barrio y los urbanos a escala de calle |
| POI 21060 y 21090 con denominación explícita de castillo | Monumentos y lugares de interés cotejados con las guías de Dénia, Sagunt, Peñíscola y Forna | Almenas, rótulo y ficha local, con un único registro por coincidencia inequívoca |
| POI 15100 | Sedes municipales del catálogo BMW, incluidos los ayuntamientos de Dénia, València y Pedreguer | Edificio con bandera a escala de barrio, nombre del catálogo y ficha local |

## Hallazgos de firmware y cobertura

- libnav_ndslib.so x86-64, SHA-256 37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce.
  REA verificó la identidad ELF. La búsqueda profunda devolvió provider_unavailable en Windows.
  Las referencias siguientes se confirmaron con Capstone y los bytes del binario.
- 0x28f766 y 0x28f77c preparan búsquedas por ID en namedObjectTable. 0x291c4f prepara extRoutingTileRefs
  por tesela BMD. 0x28ec46 consulta ngFeatureTable. Los puntos y splines de ayuda al etiquetado tienen actividad
  propia de trazas en 0x176b9a y 0x176c9d. Se identificaron manejadores Bridge y Tunnel en el subsistema de routing.
  La función 0x12bb18 escoge una rama para enlaces base cuando ambos niveles son 13 y otra para
  referencias de líneas de mapa. Ambas ramas llegan a un callback que entrega un rango de línea
  (0x12984f y 0x12971e). El pseudocódigo de Ghidra 12.1.4 y las llamadas ELF distinguen el mecanismo.
  Falta identificar en el BLOB el enlace de esa topología a cada polilínea BMD.
  Los constructores de los manejadores de routing verifican los IDs de puente (0x11 en 0x18fe5c),
  túnel (0x10 en 0x195d6c), nivel topológico (0x51 en 0x194464), nombre (0x23 en 0x19344e)
  y referencia viaria (0x24 en 0x194364). Los getters Standard y Premium de altura comparan
  por separado el tipo 0x85 (0x2384f7 y 0x22c5c1). Estos valores identifican contratos de
  la biblioteca. Su posición y codificación dentro de los registros de tesela siguen por verificar.
  [Modelo de referencias de NDS Classic](https://cdck-file-uploads-us1.s3.dualstack.us-west-2.amazonaws.com/flex022/uploads/ros/original/2X/3/3644dd0e0d91d2d3c21ea38e8d7772e97ecfb9f8.pdf#page=3).
- Ghidra 12.1.4 confirma en 0x31f432 y 0x47c78 que el grupo 0x04 expande rangos inclusivos
  de IDs de línea a ordinales. Se cuentan todas las líneas del grupo de geometría, incluidas las auxiliares
  y degeneradas. Las funciones 0x24e0d8, 0x25db26, 0x25d750, 0x25d802 y 0x241814 verifican el
  directorio de atributos y sus variantes. El grupo 0x01, atributo 0x96 con destino 8, proporciona el
  ID big-endian de NamedObject para uno o varios IDs de línea. El orden, los rangos y ambas variantes
  se verificaron con los bytes de las teselas de Dénia (3.662 líneas), Lorca (4.388) y València (8.355).
  Se recuperaron 1.156, 702 y 2.701 IDs de nombre distintos, respectivamente. La proximidad sirve
  solo de cotejo: las líneas de la Glorieta del País Valenciano y de la Alameda de Cervantes enlazan con
  sus anclajes a 0,04 y 0,08 m. El lector resuelve los IDs en el mismo miembro NDS, omite ambigüedades
  y solo admite las formas 000b verificadas. Puentes y túneles tienen identificaciones de biblioteca y
  todavía carecen de unión comprobada con la línea de dibujo.
- En NHE19EI9 de Europe JOY 2026-4, SQLite reconstruido pasó quick_check. Contiene 10.627 BMD,
  12.666 teselas de routing y 242.471 objetos de nombre. El registro 000e simple contiene longitude y latitude
  NDS con signo de 32 bits desde los bits 22 y 54. Se verificaron 3.763 nombres con coordenadas, incluidos Lorca,
  Cartagena y el Parque de Orriols. Los índices BMD declarados incluyen jerarquías de áreas, líneas y puntos.
  Las 2.683 entradas 000a contienen una referencia de 30 bits que resuelve en una de las 654 entradas
  municipales 0009. Estas enlazan con 0003 (provincia) o 0002 (región en las entradas con varias
  referencias). Verificados el nombre principal y el anclaje de Dénia, Lorca, Cartagena, València,
  Alicante y Castelló de la Plana. En los registros con alias se lee la primera forma local incluida
  por el proveedor. Queda por investigar cómo elegir un alias para otros idiomas.
- La ventana central de Dénia a zoom 16,3 solo tenía asociada la tesela 33564840 de nivel 9 en el
  índice de producto de la muestra. La lectura directa acreditó que su miembro E19 contiene la tesela
  134384259 de nivel 11 (3.662 trazos de vía y 199 mallas de terreno) y dos hijas de nivel
  13. El mapa principal prueba los IDs de detalle en el miembro del padre indexado más próximo si no
  hay entrada exacta. La misma ventana vuelve a recuperar el callejero y el cuadro conserva su consulta.
- La tesela de nivel 11 139982151 de València tiene 8.355 vías y 33.981 vértices. La rama original superaba su
  límite de 24.000 y descartaba el callejero completo, dejando solo 12 vías auxiliares de un nivel vecino. La
  rama central admite hasta 80.000 vértices en el auxiliar y recorta vías completas al área solicitada antes
  del IPC. En la misma vista de Orriols transmite 166 vías y 880 vértices de esa tesela. El límite global de
  40.000 vértices de vías por respuesta se conserva. Una nueva ventana reemplaza su subconjunto solo cuando
  llega su respuesta vigente. La ruta del cuadro conserva la solicitud anterior.
- crossroadFtsTable contiene 898.207 pares de IDs de vías y cruces en la muestra. Separar los bits pares e
  impares del Morton de 64 bits reproduce las dos coordenadas NDS con signo. En varios cruces el punto
  coincide con el anclaje del registro de nombre de tipo 000b. La tabla solo tiene índice por los IDs de las
  vías. Las coordenadas de cruces y el anclaje del nombre aún no identifican una polilínea BMD completa.
- Se verificó el formato de extRoutingTileRefs en las 886 entradas disponibles: un contador de 7 bits,
  o de 15 bits si el bit alto inicial está activo, seguido por IDs de tesela de 32 bits big-endian.
  Las 23.203 referencias resuelven en routingTileTable de ese miembro. En las teselas de la Marina Alta,
  Lorca y Orriols son 36, 38 y 35 referencias respectivamente. El enlace confirmado es tesela BMD → teselas
  de routing. Falta resolver las referencias de cada geometría de vía.
- Ensayo offline con las líneas BMD de nivel 11, ventanas de ±0,009 grados y distancia al segmento
  de hasta 1,55 m, próxima a la tolerancia de su rejilla. Se midió cuántos cruces podían corresponder
  a más de un trazo y cuántos trazos tenían un solo candidato con dos cruces distintos.

  | Ventana | Cruces | Cruces cerca de varios trazos | Trazos con un candidato | Trazos con varios candidatos |
  | --- | ---: | ---: | ---: | ---: |
  | Parque de Orriols | 505 | 280 | 133 | 63 |
  | Lorca | 747 | 457 | 367 | 29 |
  | Marina Alta, interior | 202 | 130 | 87 | 18 |
  | Águilas | 730 | 370 | 264 | 31 |

  El método encuentra un candidato para un registro Calle Mayor en el interior de la Marina Alta. No recupera la avenida Juan Carlos I de
  Águilas ni con 6 m de tolerancia. Al ampliar la tolerancia en Orriols aumentan los cruces con varios
  trazos de 280 a 391 y los trazos con varios candidatos de 63 a 94. El experimento queda fuera del
  renderizador. El siguiente enlace verificable debe recuperar el identificador de la vía de routing
  y su referencia a la geometría. roadGeometry3DTileTable está vacía en este miembro.
- El desensamblado de 0x23857e y 0x22c648 identifica 0x86 como DrawingOrder de 16 bits.
  En las 3.574 entradas de líneas de la muestra se comprobó el modo disperso 2: el bit de
  presencia es también el bit alto de su selector de valor. El ID de línea es el índice disperso
  y se resuelve en los rangos del grupo 0x04. Los 4.672 valores son 0x80f0 y 0x80d2. En las
  seis teselas inspeccionadas, el primero corresponde a ferrocarriles y el segundo a líneas
  auxiliares de tipo 16. No se halló 0x85 RoadHeightLevel en los directorios BMD del miembro ni
  DrawingOrder asociado a una carretera de tipo 1 en esas seis teselas. Sigue pendiente unir
  el atributo topológico de routing a la carretera del mapa antes de separar niveles.
- Los consumidores 0x2387e7 y 0x22c8b1 verifican 0x90 como referencia absoluta al objeto de
  número de carretera. En NHE19EI9, 1.072 bloques de líneas enlazan con 1.333 objetos de clase
  000b. Se leyó el prefijo literal, cuerpo numérico y sufijo cuando corresponde, en una familia
  de registros a tres bits del límite de byte. Se contrastaron 1.271 registros de ese formato
  a través del lector de producción y SQLite, incluidos AP-7, CV-725, A-7, RM-11, N-340a,
  N-332a y V-30. El censo posterior de escudos identificó los prefijos compuestos y el texto
  detrás de metadatos variables. La muestra más reciente se documenta bajo [Referencias regionales](#referencias-regionales). La fuente también incluye roadNumberClassPrefixTable, pero esta forma conserva el
  prefijo del registro. [Estructura pública de referencia](https://data.epo.org/publication-server/rest/v1.2/publication-dates/20120905/patents/EP2495532NWA1/document.pdf#page=11).
- La clase vial 7 se cotejó por separado. Sigue pendiente identificar categorías específicas para
  senderos, carriles bici y recintos industriales. El guiado conserva su política vigente.
- En cinco ventanas de la muestra se decodificaron 3, 15, 2, 26 y 6 líneas de clase 5 en Lorca,
  Cartagena, Dénia, València y Águilas. Sus trazos siguen los accesos a estaciones y las redes de
  vías. En Lorca, la distancia a los edificios de Sutullena y San Diego fue 25 y 28 m, respectivamente.
  La línea en Dénia pasa a 8 m del punto de referencia del TRAM. Los datos públicos solo se usaron
  para cotejar la clase. El dibujo sigue tomando cada vértice del miembro NDS local.
  [Ayuntamiento de Lorca](https://datos.lorca.es/catalogo/estaciones-tren-autobus/HTML).
  [Renfe Cartagena](https://www.renfe.com/es/es/inspirate/estaciones/estacion-cartagena).
  [Guía de accesibilidad de Dénia](https://daniyadenia.com/wp-content/uploads/2025/06/GUIAACCESIBILIDADDENIA_2025.pdf#page=18).
- El miembro regional BMW contiene 89.043 filas en poiTable con mortonCode indexado y
  92.537 nombres en poiNameStringCollTable. Se verificó la consulta por intervalo Morton de
  nivel 13 y acceso a los nombres por poiId. El nombre principal usa registros con secuencias
  variables, así que exigir seqNr = 0 deja casi todos sin texto. La desintercalación del Morton
  conserva longitud y latitud en casos corroborables como Lorca-Sutullena y el Parque de Orriols.
  La consulta devolvió 374, 137 y 836 filas en las tres ventanas de Lorca, Dénia y València.
  El lector usa únicamente la colección de nombre principal (relación 6, uso 2). En las mismas
  tres celdas, el lector empaquetado recuperó 29, 22 y 77 puntos de categorías visibles, respectivamente.
  Se cotejaron Lorca-Sutullena, la terminal de ferris de Dénia y el polideportivo y metro de Orriols.
  Las categorías 11030/11040 se usan para aparcamientos, 12000/13000 para gasolineras y cargadores,
  14010/14030/14050/14060/14080 para transporte, 15030 para universidades y 16020 para centros
  sanitarios. Otras categorías amplias conservan un símbolo genérico de ocio, deporte o interés.
  Así se evita deducir, por ejemplo, que todo registro 21090 sea una playa.
- Renderer central 0.6.32 y variante de cockpit 0.8.13 con foco temporal son las referencias del proyecto. La
  revisión utiliza operaciones gráficas existentes. La comprobación de binarios activos y presentación física
  sigue dependiendo de registros de la unidad. [Central](tools/mgu-render/README.md).
  [Cuadro](tools/cluster-render/README.md).

## Estilo y selección

El lector del mapa principal pide hasta 144 nombres cercanos por ventana en un segundo mensaje.
La selección se actualiza al cambiar de tesela o celda de búsqueda, y el padre acepta la respuesta
de la ventana vigente. La caché del auxiliar se limita a 2.048 nombres por producto. Las calles se
priorizan por clase desde el zoom 14,6, se colocan junto a tramos rectos visibles y comparten el
control de colisiones de localidades, POI, vehículo y paneles. La densidad depende del espacio local.
El texto de la vía del guiado conserva prioridad. Los escudos del fondo se consultan desde el zoom 11,6
para autopistas y se anclan sobre la línea. Su prioridad y mínimo de escala dependen de la clase. Comparten
la rejilla de colisiones y la reserva de espacio local. El cuadro sigue recibiendo su geometría habitual.


map-style.js fija tonos de día/noche, orden de terreno, rango continuo de grosores, borde, filtro por zoom y
colores de ruta. A los niveles 12/16/18, la autovía usa 3,25/10,4/16,8 px lógicos, la vía troncal 2,58/8,68/13,85 y la arterial 1,95/7,2/11,5,
la colectora 1,3/5,2/8,3 y la calle local queda oculta/3,45/5,9. La perspectiva aplica su escala existente. El
ancho exterior es relleno + dos veces el borde, limitado a 2 px lógicos por lado. Se proyecta cada
red de la ventana y se emiten todos sus bordes antes de todos sus rellenos para que las uniones de distintas
categorías no queden separadas por una línea. Las calzadas provienen de la geometría BMW original. Las
capas comprobadas son fondo, usos de suelo, vegetación, agua, relieve, huellas en planta, ferris, ferrocarril,
carreteras, volúmenes 3D, ruta, etiquetas y pines. La capa ferroviaria se desvanece entre 12,6 y 13,7,
mantiene fase de la línea discontinua entre vértices y se selecciona por separado del callejero.
La cámara y el dibujo del marcador conservan su propio contrato.

Las etiquetas de punto usan coordenadas de BMW y disponen de una posición principal y alternativas cercanas.
La vista general prioriza el anclaje municipal desde zoom 11,6. Los núcleos aparecen desde 14,1 y los puntos
de detalle desde 14,5. Si un núcleo y su municipio visibles comparten nombre y enlace, la etiqueta cambia al
anclaje local cerca de 15,5, con una banda de 0,3 niveles para evitar saltos por cambios pequeños de escala.
Durante el guiado, la etiqueta de la vía activa usa los segmentos de ruta ligados a la posición del
vehículo y a la distancia a la maniobra. Las vías del fondo usan las referencias BMD 0x96 y 0x90.
Se rechazan los tramos que no permiten colocar una etiqueta legible y las asociaciones ambiguas. La colisión usa una cuadrícula y rectángulos
orientados entre sí y reserva espacio para carátulas, marcador y pines. Una posición previa válida recibe
preferencia y los nombres repetidos se separan en pantalla. El halo separa el texto de la geometría y los escudos
se reservan para referencias BMW explícitas. Las imágenes de texto rotado usan un máximo de 32 entradas. La
lectura de nombres se hace aparte del primer fotograma y conserva como máximo tres miembros. La caché se liga
a la versión activa del producto.

## Travesías de ferri y mar abierto

La muestra Europe JOY 2026-4 de `NHE19EI9.NDS` (SHA-256
`56191f2df96da00858244179d1379048d9fff95df60db1b5e26f9522d1a8e71d`)
contiene cuatro valores de tipo de línea 1 que coinciden con travesías.
Son `0x41c0`, `0x61c0`, `0x81c0` y `0xa1c0`. Comparten los 13 bits
bajos `0x01c0`. En el nivel 11 hubo 233 segmentos con 1.545 km de
longitud aproximada, un 1,03 % dentro de la máscara terrestre BMD y
ningún segmento íntegramente en tierra. En los niveles 7 y 9 hubo 24 y
65 segmentos, respectivamente. Algunas líneas salen de terminales
identificables en Dénia y València y continúan hacia las Baleares.
La comprobación geográfica usa los itinerarios publicados como referencia,
sin incorporarlos a la app. [Baleària](https://helpcenter.balearia.com/hc/en-gb/articles/360008128818-Routes-and-times-between-D%C3%A9nia-and-the-Balearic-Islands) · [Valenciaport](https://www.valenciaport.com/en/ports/passengers/ferries/).

La cartografía de Routing de Dénia contiene el mismo atributo. Añadía
segmentos sólidos encima de los ferris BMD al completar el callejero.
El suplente de Routing los descarta ahora. El fondo principal dibuja
las travesías de BMD con trazo de 6 px y hueco de 8 px lógicos, en azul
grisáceo diurno y azul claro nocturno. El grosor asciende de 1,2 a 2,2 px
con el zoom. Se recorta el dibujo al viewport y se mantiene la fase del
trazo entre vértices de cada polilínea. Las carreteras conservan su propio
orden y visibilidad.

Se identificaron 14 teselas de nivel 9 y 114 de nivel 11 de cabecera
`0x4a` con solo líneas de ferri y sin grupo de superficies. La versión
anterior dejaba ver el fondo terrestre entre teselas costeras. El lector
aporta el fondo marino en las teselas verificadas con esa estructura. Las
teselas sin datos y las regiones sin muestra permanecen como límites de
cobertura. Se conservan las terminales de ferri `14060`. La categoría
`20070` mezcla puertos con instalaciones náuticas y no se usa para inferir
el recinto de un puerto.

Se renderizaron Dénia en 2D, València en perspectiva, Formentera, el paso
a las Baleares y el control interior de Orriols con el lector de
producción, en día y noche. El binario Windows usa el mismo código del
lector que el paquete. Las comparativas parten de `695fa0b`, a igual pose
y cartografía. Las capturas de Orriols coinciden píxel a píxel en ambos
temas. Se generaron 72 fotogramas de medición por lado y encuadre
en Node 8.16.2. La tabla mide generación de órdenes en PC e incluye los
picos de la ejecución. Quedan por medir GPU, transferencia y fotograma
presentado en la unidad.

| Encuadre | Mediana antes → después (ms) | p95 antes → después (ms) | Palabras de órdenes antes → después |
| --- | ---: | ---: | ---: |
| Dénia | 8,68 → 8,63 | 55,99 → 48,96 | 57.605 → 58.390 |
| València | 8,10 → 8,09 | 150,70 → 89,27 | 39.781 → 41.490 |
| Formentera | 1,17 → 1,31 | 3,16 → 2,55 | 10.786 → 11.066 |
| Mar abierto | 0,35 → 0,68 | 0,96 → 2,29 | 613 → 2.966 |
| Orriols | 1,53 → 1,55 | 3,51 → 3,19 | 6.141 → 6.141 |

Pasaron 813 pruebas en los tres grupos del simulador y la comprobación de
sintaxis y carga en Node 8.16.2 de los ocho módulos instalados modificados.

### Nombres de las travesías

Los 233 segmentos de ferri del nivel 11 enlazan a ocho nombres del
miembro E19 mediante el atributo BMD 0x96. El lector conserva ahora esa
referencia, incluyendo los textos de cabecera larga. Una tesela
terrestre más detallada puede sustituir las carreteras del nivel 11
sin retirar las rutas marítimas ni su nombre. La consulta de nombres
incluye estas ocho referencias dentro del presupuesto existente.
El dibujo usa su trazado BMW y coloca el texto junto a la línea
discontinua desde zoom 11,6. Comparte las reglas de contraste, colisión,
orientación y retención de los rótulos del mapa.

Se reprodujeron Dénia y el paso a Baleares de día y de noche. En mar
abierto se leen Dénia-Palma y Dénia-Sant Antoni de Portmany. El control
interior de Orriols coincide píxel a píxel en ambos temas. En 160
cuadros por variante en Node 8.16.2, la mediana de órdenes de dibujo
en mar abierto pasó de 0,92 a 1,26 ms, con p95 de 1,88 a 3,33 ms.
En Dénia fueron 7,35 → 7,81 ms y 9,84 → 12,22 ms, respectivamente.
Las medidas son del PC. Se verificaron 826 pruebas y las diez
interfaces, y queda medir la presentación real en la MGU.

### Separación entre rótulos y líneas de ferri

En el replay de Dénia a zoom 11,26, el nombre se cruzaba con los trazos
BMW que parten del puerto. La capa de líneas terminaba antes de que
la colocación de rótulos evaluara colisiones. El mapa principal
reutiliza los segmentos ya proyectados y recortados al grabar el
fondo, con su grosor. El índice espacial que ya protege el trazado
del guiado reserva el eje del ferri incluso en los huecos del guion.
Los rótulos de punto y superficie prueban sus posiciones alternativas.
La primera comparación cerca del puerto mostró que una reserva común
también ocultaba los nombres de las propias travesías. Los rótulos
lineales conservan ahora su regla de colocación. Un cuadro estable
reutiliza la huella y una vista sin tramos visibles no construye su
índice.

Con la cartografía JOY 2026-4 E19 y base 0016861, el rótulo de Dénia
sale del cruce de trazos tanto de día como de noche. Ondara y Pego
conservan su posición. Los nombres Dénia-Palma y Dénia-Sant Antoni
de Portmany se siguen leyendo en mar abierto, con los mismos píxeles
en ambos temas. En el control de Lorca, con cero segmentos de ferri,
los cuadros también coinciden píxel a píxel. La regresión reproduce la
superposición en la vista del mapa principal y comprueba el anclaje
alternativo, la estabilidad en un cuadro posterior, la exclusión de
una línea fuera de cámara y la conservación del nombre de la travesía.

En la pasada final con Node 8.16.2, 160 cuadros medidos por variante
y vista, el tiempo mediano de generar órdenes en Dénia pasó de 10,31
a 10,20 ms y su p95 de 18,41 a 20,19 ms. La muestra contenía 73
segmentos visibles. En Lorca las medianas fueron 5,88 y 6,62 ms
y los p95, 12,59 y 12,92 ms. Son medidas del simulador en PC.
Queda medir el coste y verificar la presentación en la MGU.

## Puertos, marinas y clubes náuticos

Se compararon las mallas BMD de niveles 9, 11, 13 y 15 de `NHE19EI9.NDS`
(Europe JOY 2026-4, mismo hash que la muestra de ferris) con las zonas
portuarias CORINE 2018 en Dénia, València, Alicante y Cartagena. Se
comprobó el tipo `0x38` también en el control industrial de Lorca. En el
nivel 13, entre el 60,8 % y el 87 % de la superficie `0x38` de cada
ventana coincidía con terreno industrial o comercial CORINE `121`.
Entre el 0 % y el 2,5 % coincidía con su clase portuaria `123`. Las máscaras
terrestres BMW ya definen los muelles y la costa del mapa. En esta muestra
no hay una correspondencia para asignar un color de recinto portuario.
CORINE es una referencia de ocupación del suelo, con su propia escala y
fecha. [Nomenclatura CORINE](https://land.copernicus.eu/content/corine-land-cover-nomenclature-guidelines/html/index.html).

La tabla de POI aporta otra distinción. La categoría BMW `20070` contenía
122 nombres distintos y compartía el mismo icono de categoría `73` entre
puertos, clubes náuticos, piscinas, balnearios y centros de buceo. La
lectura de nombres explícitos reconoce 32 puertos, marinas o embarcaderos
y 31 clubes náuticos. Los 59 nombres restantes se tratan como instalaciones
acuáticas. Se conserva el texto, el identificador, la categoría nativa
y la coordenada del punto. La regla se aplica solo a `20070`. Por ejemplo,
«Puerto de Valencia» en `21060` conserva su condición de lugar de interés.
Los puntos `14060` son terminales de ferri y conservan el símbolo de barco.
[Club Náutico de Dénia](https://cndenia.es/) · [Directorio de marinas](https://marinasdeespana.es/).

Los puertos con nombre explícito tienen icono de ancla a partir del
nivel 15,5, los clubes a partir del 16,35 y las instalaciones genéricas
usan ondas a partir del 17,1. El pin y el título de un puerto comparten
la colocación con el sistema de colisiones del mapa. Cuando un pin próximo
ocupa su espacio, el ancla se puede separar del punto mediante un conector.
Se reprodujo ese caso con el aparcamiento del club náutico de Dénia.
Ambos pines siguen operativos y comparten el título si los nombres
equivalen y sus coordenadas distan 100 m o menos. La ficha de Botafoch y
el símbolo genérico de la piscina de la Carroja se comprobaron con el
lector de producción y registros BMW. Las comparativas usan `e86c2f5`
como base, la misma cámara en cada par y Node 8.16.2.

| Encuadre | Mediana antes → después (ms) | p95 antes → después (ms) | Palabras de órdenes antes → después |
| --- | ---: | ---: | ---: |
| Eivissa | 9,19 → 9,34 | 17,17 → 15,88 | 32.904 → 35.236 |
| Dénia | 2,97 → 3,71 | 8,17 → 8,60 | 17.067 → 17.205 |
| Cartagena | 4,99 → 4,81 | 8,21 → 9,13 | 31.291 → 32.375 |
| La Carroja | 1,04 → 1,10 | 2,62 → 2,06 | 4.587 → 4.580 |

Cada lado contiene 72 fotogramas medidos de generación de órdenes en PC.
Los nuevos pines y rótulos aumentan el volumen de órdenes en hasta un
7,1 % en las escenas costeras. Pasaron 815 pruebas del simulador y las
comprobaciones de sintaxis y carga de los cinco módulos modificados con
Node 8.16.2. La transferencia y la presentación en la MGU quedan por
comprobar.

## Seguimiento

| Criterio | Estado | Evidencia y siguiente comprobación |
| --- | --- | --- |
| Proveedor BMW, zoom máximo y marcador | Validado técnicamente | Misma fuente NDS, los límites y el archivo del marcador se comparan con la referencia local. |
| Red de la vista regional | Verificada en PC con teselas de BMW | Cobertura regional independiente del límite de teselas de detalle. Las vistas de itinerarios a zoom 7 y 8 leen BMD de nivel 7 con respaldo de nivel 9. Pendiente presentación en la MGU. |
| Jerarquía, anchos continuos, contornos y cruces al mismo nivel | Implementado | Pruebas sobre anchos y orden de comandos. Comparación de cruces reales en capturas. |
| Calzadas, pasos elevados y túneles | Verificado visualmente en PC con límites | Las marcas 0x10/0x20 y el nivel de guiado ordenan los cruces. Las bocas con una transición BMW verificable tienen un borde plano. Quedan la presentación en la MGU y las bocas sin correspondencia geométrica confirmada. |
| Sentidos de circulación | Verificado en PC con muestra regional y contraste municipal | Las flechas siguen la geometría BMW en vista plana e inclinada. Queda validar la representación en la MGU. |
| Canales lineales | Validado visualmente en PC con muestra regional | Xúquer–Túria, Campo de Cartagena y Eivissa. El canal no sustituye calles de niveles superiores ni ocupa el lugar de los ríos. Pendiente presentación en la MGU. |
| Capa ferroviaria | Validado visualmente en PC | La clase 5 se distingue de una calle en Dénia, Lorca y Cartagena. La ventana con ferrocarril conserva las carreteras de su padre. |
| Ferris, mar abierto y puntos portuarios | Validado visualmente en PC con muestra regional | Travesías locales, terminales y anclas distintas para puertos y clubes náuticos. La muestra regional BMD carece de una clase de superficie portuaria verificada. Pendiente presentación en la MGU. |
| Suelo urbano, vegetación, agua y edificios | Verificado en PC con muestra regional | Se distinguen espacios protegidos, instalaciones de recreo, aeropuertos, canales y agua litoral. Queda validar los usos urbanos mixtos, más tipos de vegetación y la cobertura de edificios. |
| Plantas de edificios singulares | Validado visualmente en PC | Cuatro tipos BMD verificados con el Catastro y seis encuadres reproducidos con el lector de producción. Pendiente comprobar la cobertura de la cartografía activa en el i4. |
| Calles, localidades, prioridad y escudos | Validado en el PC con muestra regional | Municipios, núcleos, calles de fondo y escudos desde objetos BMW. Queda ampliar muestras y verificar formas adicionales y lectura en marcha. |
| Nombre de la próxima calle | Reproducido en PC | La coordenada opcional de la maniobra permite destacar una calle corta tras el giro. Pendiente comprobar la entrega del punto en la MGU. |
| Señales de salida | Validado visualmente en PC | Cuatro enlaces en la AP-7, V-30 y CV-10. La salida activa se priorizó en una reproducción con geometría BMW e instrucción de ensayo. Pendiente la entrega de enlaces del guiado real y la presentación en marcha. |
| Salida de glorieta | Validado visualmente en PC | El enlace de salida BMW permite destacar la calle correcta aunque el recorrido por la glorieta exceda la ventana habitual. Pendiente comprobar la entrega de sus extremos en la MGU. |
| Anchura de la ruta activa | Validado visualmente en PC | AP-7 en Ondara y V-30 en 3D. El borde y el relleno se estrechan con la distancia y la colocación de rótulos usa el grosor del tramo. Pendiente presentación en la MGU. |
| POI de fondo y selección | Validado visualmente en PC | 24 categorías NDS, ficha por toque, vuelta al mapa, continuidad durante una lectura parcial y conservación del icono al incorporar la ficha BMW. Pendiente el contraste en la MGU y en otras regiones. |
| Colisiones y estabilidad del texto | Validado en PC con muestra regional | Se reutiliza la colocación si la cámara no se mueve y las medidas tipográficas durante el movimiento. La caja orientada, la retención y el fundido se aplican al cambiar de pose. Pendiente observación física. |
| Densidad en movimiento | Validada visualmente en PC con cartografía BMW y velocidad simulada | Comparaciones a escala fija para rótulos, pines y contraste de vías menores. En parado coinciden píxel a píxel. En marcha pierden protagonismo los elementos secundarios. Falta validación en el i4. |
| Continuidad de nombres entre ventanas | Reproducida y corregida en PC | La consulta parcial del mismo producto conserva nombres y escudos de vías que siguen en pantalla. El límite de caché y el cambio de producto se comprobaron por separado. Pendiente presentación en la MGU. |
| Continuidad de las calles de Routing | Validada en PC con cartografía BMW | Una lectura parcial de la misma ventana conserva la red confirmada. Al desplazar la vista se reutilizan celdas completas que siguen visibles. Evidencia en Ciutat Vella, Xàbia, Orriols y la V‑30. Pendiente presentación en la MGU. |
| Continuidad de las vías durante la carga | Reproducida y corregida en PC | La caché conserva una tesela completa cuando llega otra recortada del mismo producto BMW. Validado con ventanas de València. Pendiente la presentación en la MGU. |
| Continuidad del terreno al acercar el mapa | Reproducida y corregida en PC | La caché conserva la cobertura válida al estrechar la ventana y al pasar del itinerario al seguimiento. Pendiente la cadencia en la MGU. |
| Tráfico real y alternativa | Resumen validado en simulador y catálogo, pendiente en el i4 | La tarjeta distingue retención y atasco cuando `Routing2` los comunica para el tramo activo. La asociación de los intervalos al trazado y las geometrías alternativas siguen pendientes. |
| Continuidad del guiado con avisos incompatibles | Reproducida y corregida en PC | Se descarta el aviso de otra ruta, se conserva la llegada vigente y se espera la geometría correcta al recalcular. Pendiente observación en la MGU. |
| Rendimiento central y ciclo gráfico | Verificado en PC, pendiente en MGU | Las vías reutilizan sus vértices proyectados y conservan el recorte. El tiempo de GPU, IPC y presentación sigue por medir en el i4. |
| Cockpit | Fuera de alcance | Hashes del renderer, geometría, fondo y marcador comparados con la referencia local. |
| Comparación contra Google Maps y BMW a la misma escala | Pendiente físico | Requiere secuencia reproducible en la unidad. Las capturas del PC usan teselas BMW de la zona indicada y no acreditan el fotograma presentado en MGU. |

### Medición del mapa central en la unidad

Renderer 0.6.32 ya emite en `/run/mgu-render/trace.log` la recepción del `FRAME`, su
dibujo, el `commit` y el callback del compositor. `frame-same` identifica una orden
idéntica que el renderer no vuelve a dibujar. El contador nativo se reinicia al
reconectar. El callback informa de la cadencia del compositor y requiere una captura
en pantalla aparte para confirmar la presentación visible.
[Fuente de Renderer 0.6.32](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/src/main.c#L652-L728).

`JAVI_NAV_RENDER_TRACE=1` en el proceso `javi-carlab.service` registra solo los cuadros
de la vista BMW. Los lotes incluyen el tiempo de dibujo del mapa, el cuadro completo de
BMWLauncher, la llamada al cliente y los bytes de órdenes. Usan reloj monotónico y hasta
64 muestras por lote. El resultado `false` del cliente puede ser una escritura en cola.
El recuento de recepciones procede del renderer. El registro no incluye coordenadas,
destinos, textos, nombres de red ni imágenes.

Para un ensayo autorizado, activar la variable solo mientras dure la sesión de medida.
Activar la traza nativa con `/run/mgu-render/stats-log` y retirar el marcador al acabar
si se creó para este ensayo. Guardar una ventana corta con BMW visible. Separar las
capturas de mapa quieto, arrastre y giro, cobertura y retorno, y recorrido con una
grabación sin interacción del conductor. Extraer las líneas `BMWLauncher mapa-render`
del journal de `javi-carlab.service` y la instantánea de `trace.log` del mismo intervalo.
Desactivar la variable al terminar. No hace falta sustituir el binario del Renderer.

```powershell
node tools/Medir-FotogramasMapa.js .\bmwlauncher.log .\renderer.log
```

El informe separa ambos procesos y las conexiones nativas. Incluye media, p50, p95 y
máximo por etapa, y cadencia a partir de los callbacks con un `FRAME` identificado.
Un cuadro idéntico, otro que queda sin dibujar antes de un cuadro posterior y uno que
queda abierto al cortar la captura tienen recuentos distintos. Los picos coincidentes
se contrastan por sus ventanas de reloj. No se asigna un número de secuencia nativo
a una llamada del cliente ni se interpreta un cuadro sin callback como pantallazo negro.
La duración del dibujo del renderer combina trabajo del proceso y entrega al compositor.

En la misma ventana se puede tomar una muestra por segundo de CPU y memoria
residente del launcher y del Renderer. Si se ha identificado el PID del auxiliar
NDS de esa vista, se puede añadir como tercer proceso. El capturador se ejecuta
aparte con Node 8.16.2 e indica el intervalo monotónico de cada observación.
Una toma se acota a entre 2 y 180 segundos.

```sh
node Medir-RecursosMapa.js 45 "$BMW_PID" "$RENDERER_PID" > mapa-recursos.json
```

Los PID se toman de los procesos efectivos de la sesión. La CPU se expresa como
porcentaje de la capacidad total de la unidad durante la toma. El RSS máximo es
el mayor valor muestreado. Una ausencia o la reutilización del mismo PID corta
la serie de CPU. El registro contiene contadores y marcas de tiempo, sin nombres
de proceso ni argumentos. Al comparar dos versiones, repetir el escenario y
conservar solo la ventana que coincide con las trazas de fotogramas. Las cifras
abarcan procesos completos. La GPU, las diferencias entre versiones en el i4 y
la presentación visible siguen pendientes de una sesión real.

En un replay de siete segundos en Windows con Node 8.16.2, la sesión central y el
lector NDS local produjeron 108 cuadros en siete lotes y 5.495.848 bytes de órdenes.
El mapa registró p50 de 7,215 ms, p95 de 47,980 ms y un máximo de 253,292 ms durante
la ventana que incluye la carga. El cuadro completo registró p50 de 9,658 ms y p95
de 52,482 ms. El receptor del ensayo era simulado y los eventos nativos del ejemplo
son un fixture. Se verifican el camino de registro y la lectura del informe. Los
valores de tiempo del PC no acreditan el rendimiento de la MGU.

#### Retorno al mapa y memoria en una reproducción repetida

En Windows con Node 8.16.2 e Intel Core i5-8350U se comparó `76ce02c` con
el navegador que completa el terreno tras el primer dibujo y libera la
ampliación cancelada. El lector NDS y la interfaz de producción dibujaron tres
pasadas de ocho segundos en cada una de las tres zonas públicas de ensayo.
Se mantuvo un solo trabajador por variante. La reproducción alterna posición
detenida, velocidad simulada, tema, un intervalo de ocultación y apertura de
Ajustes. Entre zonas reinicia la cámara para excluir la interpolación de un
salto geográfico. El proceso sigue conservando su caché. Los cuadros se graban
en memoria y tres muestras se rasterizan fuera de las ventanas medidas.

| Medida en PC | Referencia | Candidato |
| --- | ---: | ---: |
| Cuadros grabados | 811 | 843 |
| Peticiones de mapa y ampliación | 74 | 75 |
| Vuelta al estado de carga o indisponibilidad tras el primer mapa de cada escena | 0 | 0 |
| Heap tras GC de la segunda y tercera pasadas, MiB | 31,46–33,70 | 31,72–33,55 |
| RSS máximo entre pasadas, MiB | 131,32 | 127,66 |
| Auxiliares arrancados y cerrados | 1 / 1 | 1 / 1 |

El p95 por pasada desde actualizar la vista hasta grabar el cuadro varió
entre 56 y 483 ms en la referencia y entre 61 y 421 ms en el candidato. La
dispersión impide atribuir una mejora estable de rendimiento a esta prueba.
El estado «listo» solo acredita que hay geometría visible. Las muestras
rasterizadas permiten verificar por separado que las vistas seleccionadas
contienen el callejero del centro de València, la red y el barranco de Ondara,
y los enlaces, litoral y puntos BMW de Palma. Aún se necesita una sesión larga
con la unidad para medir cuadros presentados, CPU, GPU y memoria reales.

## Evidencia local

El auxiliar consulta hasta 12 celdas vecinas y 128 filas por celda. La consulta de rango Morton aprovecha
el índice del miembro BMW y la clave del nombre. El auxiliar mantiene 48 celdas por producto y envía hasta
112 candidatos. El padre acepta los puntos con la secuencia y el producto vigentes de la consulta de
etiquetas. La vista reserva los resultados BMW del puente cuando coinciden, aplica el zoom de cada
categoría y muestra hasta 12 pines ambientales, con un máximo de tres por símbolo para los puntos NDS.
El toque abre la categoría y las coordenadas del registro. La ficha local no tiene un identificador de
los servicios BMW, ni confirma disponibilidad de cargadores, estado de aparcamientos o guiado.

La prueba local en el lector Windows y el ELF Linux bajo QEMU recuperó nombres y posiciones del mismo
miembro. En Linux se cotejaron 29 registros y la estación Lorca-Sutullena. Renderizado y selección se
verificaron en el simulador con datos reales de Dénia, Lorca y València. Pasaron 757 pruebas, la carga con
Node 8.16.2 y los cinco paquetes Store. El ELF x86-64 compila con avisos como errores, usa el intérprete
del sistema y requiere GLIBC hasta 2.14. SHA-256 del lector
0aa91b0a91d9e7504417a1813d9faf429a097437a4c378333790efa5551d2a9d.


Lorca de día y noche, Cartagena y Parque de Orriols en el simulador Canvas de Windows, con nombres, líneas y
modelos del miembro BMW. Se inspeccionaron las vistas 2D y 3D. La comparación de Orriols conserva posición,
orientación, zoom, escala y tamaño de panel. Está en comparacion-parque-orriols.png con las capturas del ensayo.
Las capturas de Ajustes, Datos y espera de conexión proceden de una interacción del simulador con Playwright.
La capa ferroviaria se comparó con la misma cartografía y cámara, representando antes esa clase como línea
genérica. Las parejas locales están en ferrocarril-denia, ferrocarril-lorca y ferrocarril-cartagena, antes
y después. En 100 giros alternados por escena, el p95 de generación de órdenes pasó de 5,96 a 7,68 ms en
Dénia, de 12,31 a 10,58 ms en Lorca y de 27,74 a 15,36 ms en Cartagena. La variación de PC no mide el coste
aislado de la capa ni la presentación del renderer físico.
Las referencias físicas a escala equivalente y las incidencias de tráfico siguen pendientes de una sesión del i4.

Reproducción de 100 rotaciones por escala en la misma máquina con Node.js 24.12.0. Se comparó el tiempo de
proyectar y grabar el mapa, sin incluir rasterizado Canvas, IPC ni presentación GPU. El caso cercano 19,2
incorpora ahora huellas en planta y la diferencia local queda por cotejar en la MGU.

| Zoom | p50 antes → ahora (ms) | p95 antes → ahora (ms) | Mediana de palabras de órdenes antes → ahora |
| --- | ---: | ---: | ---: |
| 19,2 | 0,80 → 1,26 | 1,76 → 2,54 | 855 → 855 |
| 18,2 | 3,02 → 2,81 | 4,71 → 4,93 | 15.003 → 14.730 |
| 14,2 | 13,22 → 3,06 | 19,93 → 4,73 | 177.569 → 27.195 |
| 12,5 | 21,51 → 3,98 | 33,87 → 7,18 | 444.214 → 54.317 |

Capturas emparejadas de jerarquía a escala y proyección fijas en Lorca y Dénia. En Dénia a zoom 13,8 la
versión anterior dibujaba polígonos industriales y un parque, pero omitía el nombre de la ciudad. La captura
actual muestra Dénia a esa escala y la vuelve a mostrar en su anclaje local a 16,3 con las calles
recuperadas. La selección y grabación de etiquetas en cinco vistas estáticas del PC tuvo p95 de hasta
0,211 ms en 100 repeticiones por vista. La medida excluye el dibujo de la cartografía, rasterizado y MGU.

En escenas regionales de Dénia, Lorca y València se cotejaron 100 giros alternados por zona. Los
escudos de fondo visibles pasaron de ninguno a tres, dos y dos, respectivamente. El p95 de generación
de órdenes pasó de 7,22 a 7,91 ms, de 3,92 a 4,57 ms y de 8,23 a 9,21 ms. Es una medida de PC que
excluye rasterizado y presentación. Pasaron 753 pruebas del emulador y los cinco paquetes Store.
Las líneas finas sobre el terreno en las primeras capturas se reprodujeron al pasar los mismos comandos
a dos rasterizadores del PC. El reproductor de capturas aplicaba cobertura parcial a cada triángulo plano
por separado y volvía a mezclar con el color inferior en las aristas compartidas. El adaptador de capturas
aplica ahora una sola cobertura por píxel en esas aristas, como los triángulos de Renderer 0.6.32. Sin cambiar
las órdenes de dibujo se recuperó el color del interior en 3.417 píxeles de Ondara, 11.392 de Lorca y
8.877 de València. El adaptador conserva la rasterización previa de los recursos estáticos, incluido el
marcador. Las capturas finales coinciden píxel a píxel con el ensayo de cobertura corregida.
El ensayo se limita a PC.
[Código de Renderer 0.6.32](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/src/gfx.c#L1088-L1106).

El mapa principal conserva el orden de las superficies de cada tesela y guarda su caja Mercator al
desempaquetarlas. Así omite la proyección de tiras completamente fuera de la vista, incluidos padres
de respaldo. En 120 giros por variante y seis escenas, dos capturas de cada escena conservaron los
mismos píxeles antes y después. La repetición en Windows con Node.js 24.12.0 midió la generación de
órdenes y no incluye IPC, rasterizado o presentación física.

| Vista | p50 antes → ahora (ms) | p95 antes → ahora (ms) | Máximo antes → ahora (ms) |
| --- | ---: | ---: | ---: |
| Ondara, 14,4 | 3,41 → 3,16 | 5,65 → 5,35 | 7,30 → 6,85 |
| Lorca 3D, 14,4 | 6,75 → 6,21 | 11,67 → 10,90 | 15,37 → 17,02 |
| València, 14,45 | 5,87 → 4,83 | 8,92 → 7,61 | 12,09 → 9,88 |
| València 3D, 18,2 | 0,81 → 0,52 | 2,04 → 1,50 | 3,13 → 2,19 |
| Costa de Dénia, 16,2 | 1,63 → 1,26 | 4,09 → 3,03 | 16,01 → 4,90 |
| Lorca, 12,5 | 2,05 → 1,57 | 3,85 → 2,75 | 4,25 → 3,25 |

Se hicieron 100 giros alternados a escala de calle por zona, con los nombres de calles activos o
desactivados en el mismo render. El p95 de generación de órdenes pasó de 2,57 a 4,11 ms en Dénia
(17,6), de 2,75 a 4,31 ms en Lorca (17,9) y de 1,18 a 1,95 ms en València (17,8). La medida excluye
rasterizado del emulador, transporte y presentación. Las capturas emparejadas muestran nombres reales en
planta y en perspectiva nocturna. Linux x86-64 bajo QEMU recuperó los tres objetos 000b solicitados
(266 bytes). El lector resultante compila con avisos como errores y requiere GLIBC hasta 2.14.
Su SHA-256 es f85319dfbe3d5ae2001555f6a6c60a71e6d3f2fab913e4a53a47082064653487.
Se verificaron los cinco componentes Store, la carga con Node 8.16.2 y 751 pruebas del emulador.

El lector Windows recuperó 329.009 bytes de nombres en una pasada opcional tras el primer mapa. En
siete pasadas alternadas y tras un calentamiento, la mediana pasó de 136 a 171 ms en la misma máquina,
con variación de 138 a 298 ms en la versión nueva. Los tiempos incluyen arranque del auxiliar y decodificación
JavaScript. La pasada es asíncrona y la salida anterior ocupaba 168.695 bytes.
La prueba en Linux x86-64 bajo QEMU leyó el mismo miembro y devolvió 654 municipios, 2.683 núcleos y
3.763 puntos. El ELF compila con avisos como errores, usa /lib/ld-linux-x86-64.so.2, libc.so.6 y
libm.so.6 y requiere GLIBC hasta 2.14. SHA-256 del lector
13e35ddc4b7cac2a796150a9ca37c8e96f9cb882c9f1e7963e6412f598169cef.
Se conserva el SHA-256 del marcador de referencia
1fc2398fdb495e6b7fb0cea041f30a00df44b5ddc86cda3e6d15a88eaf58d363.
Pasaron 748 pruebas del emulador. Regresiones de selección por jerarquía, estabilidad de anclaje, detalle recuperado por índice padre y
ferrocarril separado de la selección vial. Sintaxis y carga en Node 8.16.2.

### Proyección durante giros y cambios de zoom

El perfil de CPU en Windows con seis escenas situó el dibujo de vías como rutina con más muestras
propias. El camino anterior volvía a dividir por perspectiva para el extremo compartido entre
dos tramos. El mapa principal conserva dos vértices proyectados en buffers pequeños. Si ambos
extremos quedan por el mismo lado del panel o detrás del plano cercano, descarta el tramo antes
del recorte. Los tramos que cruzan el plano cercano o un borde pasan por los recortes existentes.
El orden de contornos y rellenos se mantiene. El marcador y los módulos propios del cuadro coinciden
por hash con la referencia local.

Con teselas de BMW ya cargadas, se alternaron ambas variantes en 140 poses por escenario y se midieron
las últimas 120. Los 840 pares generaron exactamente las mismas órdenes de dibujo. En Windows con
Node.js 8.16.2, la medida incluye actualización de cámara, proyección y grabación de órdenes.

| Vista | p50 antes → ahora (ms) | p95 antes → ahora (ms) | Máximo antes → ahora (ms) |
| --- | ---: | ---: | ---: |
| Ondara, 14,4 | 3,38 → 2,74 | 7,50 → 6,09 | 11,15 → 10,39 |
| Lorca 3D, 14,4 | 8,65 → 7,23 | 19,30 → 15,41 | 31,37 → 24,05 |
| València, 14,45 | 6,72 → 5,44 | 12,02 → 9,99 | 13,63 → 11,29 |
| València 3D, 18,2 | 0,73 → 0,66 | 1,48 → 1,66 | 4,91 → 6,54 |
| Costa de Dénia, 16,2 | 2,00 → 1,90 | 3,57 → 3,22 | 4,16 → 4,97 |
| Lorca, 12,5 | 2,27 → 1,95 | 4,91 → 3,69 | 6,65 → 12,52 |

El p95 mejora en cinco escenas y sube 0,18 ms en el plano cercano de València. Los máximos varían.
Las 758 pruebas del emulador y los cinco paquetes Store con donante OAP sintético pasan.
La próxima comprobación del i4 requiere el mismo punto y cámara, con trazas de entrega y tiempo
entre fotogramas presentados. Para calles de marcha libre, queda por enlazar una polilínea del
grupo BMD 0x20 a su referencia de routing, cotejar el nombre y la altura del cruce en más de un
miembro y medir el presupuesto de lectura antes de habilitar esa capa.

### Proyección del trazado durante el guiado

El mapa principal almacenaba la geometría geográfica de BMW, pero volvía a proyectar todos los
vértices del trazado al mover la cámara. Ahora guarda cajas Mercator para bloques consecutivos de
hasta 64 segmentos. Antes de proyectarlos, los contrasta con una caja conservadora del área visible.
Los segmentos con extremos fuera de pantalla conservan el cruce si atraviesan la vista. Los bloques
que cruzan el límite de proyección longitudinal conservan el recorte original. Si la pantalla
incluye el horizonte y el límite de suelo no es finito, se procesa todo el trazado. Los contornos
y rellenos conservan el orden y las coordenadas del dibujo.

Ensayo de perfil sintético con 12.000 vértices en Windows y Node 8.16.2. Se alternaron ambas
versiones en 200 poses por escenario y tamaño, con 160 poses medidas tras el calentamiento.
Los **2.000 pares** produjeron órdenes de dibujo idénticas. Los tiempos solo miden la preparación
del trazado en el PC. Los valores p95 para cada altura fueron los siguientes.

| Vista | Vértices por cuadro en altura normal, antes → después | p95 normal antes → después (ms) | p95 alto antes → después (ms) |
| --- | ---: | ---: | ---: |
| Seguimiento 3D | 12.000 → 146 | 5,662 → 0,255 | 4,701 → 0,210 |
| Seguimiento 2D | 12.000 → 129 | 6,867 → 0,231 | 5,723 → 0,161 |
| Vista general | 12.000 → 10.111 | 13,135 → 11,072 | 11,928 → 10,334 |
| Antimeridiano | 12.000 → 291 | 6,303 → 0,414 | 4,109 → 0,328 |
| Horizonte visible | 12.000 → 12.000 | 9,772 → 11,125 | 6,281 → 6,335 |

El descarte aporta la mayor reducción cerca del vehículo. No se observa mejora en esta repetición
del caso con horizonte. La comprobación de latencia y cadencia presentada sigue pendiente en MGU.

### Nombres de la próxima maniobra

El mapa principal recupera el texto y la distancia de la instrucción ya
decodificada de `Guidance.conclusiveDart`. Usa asimismo la geometría
exportada y validada de la ruta activa y los nombres locales BMW/NDS. La
distancia anunciada delimita dónde buscar, mientras el nombre y la
coincidencia con el tramo BMW confirman qué vía puede resaltarse. La
normalización conserva tildes y letras, y admite cambios de caja, espacios
y normalización Unicode. Las descripciones de destino quedan fuera de
la búsqueda de calles.

El intervalo examina de 8 a 140 m después de la distancia de maniobra
cuando faltan como máximo 650 m. Se contrasta el trazado con una tolerancia
de 8 m en tres posiciones por tramo. Los tramos consecutivos confirmados
se unen y se comprueba que al menos 24 m queden en la misma sección. El
dibujo exige además espacio legible, reutiliza el ajuste a la geometría de
la calle y respeta los obstáculos. La calle confirmada tiene prioridad
sobre los nombres ambientales y usa el azul de la ruta en ambos temas.
Cuando falta la geometría o no hay coincidencia, se conserva la tarjeta
de maniobra y los nombres cartográficos ordinarios.

En València se tomó el cruce BMW de la calle del Palau y la calle Avellanas.
La vista de día y noche usa nueve vértices de las calles NDS y una
instrucción de ensayo con el contrato de producción. La etiqueta de
Avellanas pasa de ambiental a destacada, manteniendo el número de
rótulos en el encuadre. El cálculo de prioridad y coincidencia de 150
muestras en Node 8.16.2 tuvo p50/p95/máximo de 0,19/0,39/4,64 ms en PC.
El ensayo utiliza un giro reconstruido a partir de cartografía real.
Queda comprobar el texto y la distancia emitidos durante un guiado activo
en el i4, incluidas incorporaciones y rotondas.

### Nombres entre fragmentos de la próxima calle

La primera comprobación sigue buscando las tres muestras del segmento en
un solo tramo nombrado por BMW. Si falla, la vista principal admite una
cadena con el mismo identificador de nombre, clase de estructura y tipo de rótulo.
Cada unión requiere un extremo BMW compartido dentro del margen existente
de 8 m. Un fragmento que conecta dos puntos del margen solo sirve de enlace
si sus vértices también están dentro. Así se conservan las bifurcaciones
sin enlazar dos calles por proximidad ni cubrir huecos del trazado. El
guiado y la geometría de ruta no cambian.

En València se probaron cuatro maniobras de ensayo. El callejero y los puntos
de unión son BMW. Se redujeron vértices de las calles hasta representar
el tramo siguiente con una sola línea, usando una instrucción inyectada.

| Caso | Longitud con nombre destacado antes → después |
| --- | ---: |
| Conde de Montornés, dos fragmentos | 0 → 125 m |
| Conde de Montornés, sentido inverso | 0 → 132 m |
| Plaza Tetuán, bifurcación | 0 → 126 m |
| Plaza Tetuán, unión a 8,19 m del tramo rectificado | 0 → 0 m |

Se inspeccionaron las capturas de Conde de Montornés de día y noche, en el
mismo encuadre. El texto pasa de ambiental a destacado y el trazo de la ruta
conserva su geometría. Las imágenes privadas se guardaron con el prefijo
`maniobra-fragmentada-` en `bmwlauncher-preview-navegacion`. El ensayo no
representa un itinerario calculado o seguido en el coche.

En Node 8.16.2, 1.800 muestras por variante del caso de Conde de Montornés
con 66 tramos nombrados dieron p50/p95 de 0,276/0,912 ms antes y
0,350/0,949 ms después. Los máximos fueron 32,81 y 29,60 ms, respectivamente.
La medición corresponde al emparejamiento local en PC. La entrega de la
instrucción y la cadencia en la MGU quedan pendientes.

### Rótulos en un túnel con posición estimada

En `drawNavigation` la flecha gris y el encuadre siguen la estimación cuando
falta la posición GPS. La vista entregaba `vehicle.location` al cálculo de los
rótulos del guiado. Durante el corte esa posición queda vacía y desaparecían
las etiquetas destacadas aunque la proyección siguiera la ruta. La vista
entrega ahora la misma fuente de posición que la cámara, sin la interpolación
del marcador. El motor conserva el margen de 30 m para ubicar la posición en
la ruta y descarta pasadas ambiguas. Al expirar la estimación o volver un
GPS fuera del itinerario, retira esos rótulos. La tarjeta de calle BMW bajo
el vehículo sigue su lógica anterior.

Se comprobó la composición de día y noche con los seis vértices BMW de
un tramo subterráneo de 479 m de la A-7, denominado «Autovía del Mediterráneo»
en `NHE19EI9`. La velocidad de 54 km/h, el corte GPS y la recuperación se
inyectaron en la interfaz del simulador. Se reprodujeron el GPS inicial,
dos avances de un segundo, una corrección GPS y una caducidad. La pantalla
presentó el rótulo de la A-7 junto al trazado con la flecha gris. Las diferencias
de píxeles quedan en el rótulo y en el escudo contiguo, que cede espacio. La regresión
del simulador también comprueba el nombre de la calle al salir, una posición
estimada fuera del itinerario y un GPS que vuelve fuera de la ruta mientras
el marcador todavía interpola. Las capturas privadas se guardaron con el
prefijo `rotulos-tunel-` en `bmwlauncher-preview-navegacion`.

En Node 8.16.2, 1.000 evaluaciones del emparejamiento local sobre ese tramo
pasaron de cero a 1.000 rótulos disponibles durante la estimación. El
p50/p95 pasó de 0,003/0,006 ms a 0,036/0,110 ms en el PC. El ensayo mide
la selección de rótulos, con la cartografía ya cargada. Queda observar la
frescura de rumbo y velocidad y el dibujo en un túnel con la MGU.

### Avance del guiado sobre rutas de alta densidad

El mapa principal consideraba ambiguo un punto cercano al GPS cuando
lo separaban más de dos índices del candidato anterior. Una calle con
vértices separados un metro podía perder ambos rótulos del guiado,
mientras dos pasadas de una ruta con pocos vértices podían aceptarse
como un mismo tramo. El emparejamiento compara la distancia recorrida
entre candidatos. Se buscan tramos a un máximo de 30 m del GPS y se
descarta la selección si dos candidatos con un error similar, dentro
de 4 m del mejor, quedan a más de 20 m de recorrido.

La sección se corta por distancia conservando los vértices intermedios.
El nombre requiere un tramo suficientemente largo y alineado. El
ajuste de la línea del nombre verifica que sus vértices intermedios
queden a un máximo de 6 píxeles de la alineación. Las regresiones
cubren una calle detallada, dos pasadas paralelas de la ruta y una
curva de 90 grados con 60 vértices.

En València se densificó el mismo giro cartográfico Palau–Avellanas
hasta 211 vértices sin alterar su geometría. Con la misma instrucción
de ensayo se recuperaron los dos rótulos del guiado en ambos temas.
La capa de ruta y las etiquetas reutilizan los mismos vértices
proyectados mientras vive el array de geometría BMW.

Se añadieron puntos de ensayo fuera del encuadre hasta el límite de
12.000 del decodificador y se alternó el orden de las variantes en
Node 8.16.2. En seis preparaciones de ruta y cálculo de rótulos, la
mediana pasó de 12,22 a 5,13 ms. En 150 muestras con la ruta ya
preparada, el p50/p95/máximo de la selección de rótulos pasó de
5,14/8,60/9,87 a 0,80/1,30/11,06 ms. La segunda serie mide la
selección geométrica y excluye la colocación final de texto, el
rasterizado y la MGU. Queda validar la asociación y la cadencia con
una ruta real que repita la misma zona en el i4.

### Separación entre rótulos y trazado activo

En el giro Palau–Avellanas, el halo de los nombres tocaba el contorno
de la ruta. El navegador principal reserva el trazo visible según
su grosor y la orientación de sus segmentos. Reutiliza el índice
mientras conserva la proyección y agrupa las piezas cortas de una
recta contigua. La ocupación compara la caja orientada de cada
rótulo con el trazo, incluidos el halo y las placas de referencia.
Cuando la posición habitual queda cubierta, se prueban desplazamientos
laterales y el lado opuesto. La regresión incluye seguir en ese lado
cuando se retira un panel y respetar los huecos entre tramos separados.

En 150 poses de planta y perspectiva se mantuvieron las 450
colocaciones y las mismas identidades de rótulo. El nombre de la
próxima calle apareció en todas. Pasaron de 300 a cero los contactos
entre cajas de texto y trazado. En el encuadre rasterizado, los nombres
anteriores cambiaban 149 píxeles de la ruta de día y 152 de noche.
Con la nueva colocación, los píxeles de la ruta coinciden con el
fotograma anterior a dibujar los rótulos en ambos temas.

En la pasada que generó las imágenes, el p50/p95/máximo de la selección
y grabación de rótulos pasó de 0,94/2,59/17,42 a 1,06/3,69/19,03 ms
en Node 8.16.2. En la repetición sin generar imágenes los p95 fueron
6,71 y 5,84 ms. La comparación solo mide el PC y queda pendiente
observar la colocación y la cadencia con guiado activo en el i4.

### Superficies de uso del suelo y agua

Se leyó el grupo BMD 0x40 de las 10.627 filas de NHE19EI9 y se cruzaron los triángulos de nivel 13
con polígonos públicos del IGN en 14 teselas de comparación. Se calculó qué porcentaje de cada área
BMW se superpone con la categoría de referencia. Se usaron únicamente los vértices BMW para dibujar.

| Clase | Superposición con la referencia | Interpretación usada |
| --- | ---: | --- |
| 0x4a | 98,6 % de la superficie coincide con recinto aeroportuario | Recinto |
| 0x4b | 79,0 % coincide con pista y el 100 % queda en el recinto | Pista y pavimento aeronáutico |
| 0x52 | 93,7 % coincide con espacio protegido | Espacio protegido. El perímetro incluye tierra y agua. Los polígonos de agua se dibujan encima. |
| 0x59 | 80,9 % coincide con instalaciones deportivas | Terreno de recreo, sin separar deportes ni golf |
| 0x95 | 96,9 % coincide con cauce artificial | Superficie de canal, incluida la salida visible de l’Albufera |
| 0x99 | 100 % coincide con agua marina | Agua litoral, incluido el Mar Menor |
| 0x38 | En el primer cotejo, 32,2 % coincide con huellas de construcciones industriales y 79,9 % con entidades de población | La referencia de construcciones mide área edificada. El cotejo posterior usa recintos completos. |

Referencias [BTN del IGN](https://www.ign.es/web/ign/portal/estilos-de-los-servicios-de-teselas-vectoriales),
[Aena, pista de València](https://www.aena.es/es/prensa/aena-licita-la-renovacion-de-la-pista-del-aeropuerto-de-valencia.html),
[cartografía de l’Albufera](https://parquesnaturales.gva.es/documents/80302883/166264158/MAPA%2BPARC%2BNATURAL%2BDE%2BL%27ALBUFERA.pdf/6a77c39a-573c-4c1b-8c0d-573bac53a093#page=1)
y [espacios protegidos de Murcia](https://www.miteco.gob.es/es/biodiversidad/temas/espacios-protegidos/red-natura-2000/lic_murcia.html).

La selección de detalle solo se activa para la vista central. El auxiliar reserva primero espacio
para todas las mallas ordinarias que cabían antes y añade las superficies nuevas completas por tesela
dentro del mismo límite de 36.000 vértices. La paleta separa mar de fondo, agua interior, canales
y agua litoral. En planta se comprobaron l’Albufera, Mar Menor, València y Sierra Espuña, y en
perspectiva nocturna, l’Albufera. En Orriols se conservan exactamente las órdenes de los 140 fotogramas
comparados. En el replay con Node.js 8.16.2, 120 giros medidos dentro de cada escena, el p95 de
preparación va de 7,58 a 8,42 ms en el aeropuerto y de 3,55 a 4,35 ms en el Mar Menor. Las medidas
excluyen rasterizado, IPC y presentación. Pasaron 759 pruebas. Queda validar la lectura en la MGU y
profundizar en la clasificación urbana e identificación de geometrías pequeñas.

### Campos de golf y recintos deportivos

El cotejo inicial agrupó `0x54` y `0x59` como instalaciones
deportivas. En las mallas `0x59` de los niveles 11 y 13 de
`NHE19EI9.NDS` caen 62 de las 76 entradas BMW de categoría 20020.
Son 70 contando los puntos a menos de 0,0005° de la superficie,
un margen de unas decenas de metros para entradas y casas club.
Los 24 recintos conectados de mayor área a nivel 13 tienen una
entrada de golf dentro de ese margen. Los otros dos equipamientos
`20040` que caen dentro de `0x59` son Spa La Manga Club y Adventure
Divers, dentro del mismo recinto de La Manga Club. Ninguno de los
76 puntos de golf cae dentro de `0x54`. En cambio, a nivel 13
`0x54` contiene 40 puntos de instalaciones deportivas `20040` y
113 de categoría `20050`.

Se usaron las referencias públicas para contrastar la identidad de
los campos. Los vértices, nombres y posiciones proceden del miembro
BMW. [Campo de El Saler](https://paradores.es/es/parador-de-el-saler-0) ·
[Oliva Nova](https://www.olivanova.com/deporte-ocio-golf) ·
[Club de Golf Jávea](https://clubdegolfjavea.com/).

El navegador principal usa `#CBDFAF` de día y `#3D553F` de noche
para `0x59`. El golf y las instalaciones deportivas mantienen sus
límites y su orden relativo respecto a agua y vías. Los POI de golf
usan la bandera y el mismo filtro y umbral del catálogo. La
regresión de decodificación exige que `0x54` siga siendo recreo y
que `0x59` conserve su tipo anterior en el cuadro.

Se compararon cinco escenas con la misma cámara en ambas versiones.
En El Saler, a zoom 14,4, 21.080 píxeles pasaron exactamente del
relleno de recreo al de golf diurno. En Oliva Nova a 16,75 fueron
123.316 y se inspeccionó la bandera con su rótulo. Xàbia se revisó
en perspectiva nocturna. Las capturas del control de Mestalla
coinciden píxel a píxel. Las capturas de El Saler nocturno muestran
el cambio de relleno y tuvieron distinto número de respuestas
previas del lector, así que no se usan como prueba del resto de
capas. Las imágenes se guardaron como `comparativa-golf-*.png` fuera
del repositorio. Queda verificar percepción en la unidad.

### Zonas de actividad y recintos comerciales

Se cruzó el área de los triángulos BMW de nivel 13 con los polígonos CORINE 2018 121
(zonas industriales o comerciales). Los porcentajes son fracciones de la superficie BMW en
cada ventana, agrupadas por clase de origen y sin contar dos veces triángulos superpuestos.
La clase 0x38 aparece también en niveles 9 y 11. La clase 0x06 se comprobó en niveles 11 y 13.

| Ventana | Área de clase 0x38 sobre CORINE 121 | Área de clase 0x06 sobre CORINE 121 |
| --- | ---: | ---: |
| València | 82,2 % | 83,3 % |
| Lorca | 87,0 % | Sin superficie muestreada |
| Murcia | 85,3 % | 92,5 % |
| Cartagena | 59,6 % | 97,6 % |
| Alicante | 78,7 % | 55,0 % |
| Dénia y Ondara | 77,2 % | 99,5 % |

En Vara de Quart, el SIOSE de alta resolución muestra para 0x38 un recinto de usos mixtos
con viales, servicios, logística y en menor proporción fabricación. En Fuente Álamo incluye
suelo agrícola y parcelas con uso sin especificar. La clase 0x06 cubre el entorno de Bonaire,
Nueva Condomina y Portal de la Marina. En Vara de Quart, un 87,3 % de su superficie coincide con
el uso de comercio de SIOSE. En Alicante, el 44,6 % de 0x06 coincide con tejido urbano discontinuo.
Se conserva el tejido urbano general de 0x34 sin distinguir parcelas residenciales.

[CORINE 2018 del Ministerio](https://mapas.fomento.gob.es/arcgis/rest/services/SIU/CORINE_2018/MapServer/0).
[Nomenclatura CORINE](https://land.copernicus.eu/content/corine-land-cover-nomenclature-guidelines/docs/pdf/CLC2018_Nomenclature_illustrated_guide_20190510.pdf#page=15).
[SIOSE de alta resolución](https://servicios.idee.es/wfs-inspire/ocupacion-suelo?service=WFS&request=GetCapabilities).
[Bonaire](https://bonaire.es/como-llegar/).
[Nueva Condomina](https://itrem.carm.es/es/centro_comercial/parque-comercial-nueva-condomina-1378/).
[Portal de la Marina](https://www.portaldelamarina.org/como-llegar/).

En producción, las dos clases se toman del grupo 0x40 del mismo producto local BMW.
Se dibujan encima del tejido urbano y debajo del verde, el agua y las calles. Entran en el
presupuesto de detalle después de las mallas ordinarias. El decodificador solo las emite cuando
se solicita el mapa principal. CORINE y SIOSE se utilizaron una vez en el PC para el cotejo.

Se compararon capturas con el commit 98c8a4e en ocho escenas con la misma cámara y el
renderizador de software. En el replay con Node 8.16.2 se midieron 90 posiciones y giros por
escena después de 10 de calentamiento. En Paterna 3D el p95 de preparación de dibujo pasó de
10,69 a 11,16 ms y el volumen mediano de comandos de 76.137 a 83.600 palabras. En Bonaire 2D
pasó de 2,39 a 2,52 ms y de 24.682 a 33.126 palabras. En Vara de Quart 3D pasó de 6,13 a
6,63 ms y de 35.792 a 38.323 palabras. La preparación excluye rasterizado, transporte y
presentación. Queda medir el coste de las mismas vistas en el i4.

### Polígonos industriales y parques empresariales

En `NHE19EI9`, la categoría `15020` cuenta con 899 puntos en 601
celdas de nivel 13. Los nombres canónicos incluyen recintos, instalaciones
sueltas y empresas. La clasificación exige una denominación explícita de
polígono industrial o parque empresarial. La lectura de producción aceptó
704 puntos industriales y siete empresariales. El contorno de un área
continúa siendo el del BMD y los puntos conservan su anclaje original.
[Fuente del Jarro](https://www.paternaciudaddeempresas.es/es/perfil-economico/areas-empresariales/poligono-industrial-fuente-del-jarro.html).
[Áreas industriales de Ondara](https://laveu.ondara.org/2026/04/01/lajuntament-dondara-impulsa-dos-nous-projectes-ivace-per-a-millorar-les-arees-industrials-de-marjals-i-lavinguda-dalacant/).

El lector reserva 12 registros por celda para esta categoría. El máximo
observado fue siete. Al comparar las 601 celdas, los 6.380 registros
anteriores conservaron contenido y orden. En Windows, la mediana de la
petición por lotes de hasta 12 celdas pasó de 74,62 a 75,91 ms, incluido
el arranque del lector. El ELF x86-64 se compiló con NDK 28.2.13676358 y
avisos como errores. Usa `/lib/ld-linux-x86-64.so.2`, `libc.so.6` y
`libm.so.6` y símbolos hasta GLIBC 2.14. En QEMU Linux, el lector devolvió
nueve puntos de actividad, incluidas las cuatro referencias de control,
junto con 34 registros de otras categorías de la muestra reducida.
SHA-256 del lector `b88f241f6e91f78c3dd89e0ac432d84aa9947d08cbbbe249d016291b28240a49`.
SHA-256 de la fuente `cbff073746905df4735d87066ec12c8b76065d5f1086bfe7b567b7330f8303e6`.

El mapa centra el símbolo en el punto BMW y lo aparta con un conector
si ocupa el lugar de un marcador prioritario. El símbolo se activa
progresivamente alrededor de zoom 16,25 con el filtro «Otros puntos de
BMW». Un nombre de superficie y un marcador comparten espacio de rótulo
cuando su título normalizado y su clase coinciden de forma única a 150 m
o menos. En el lector de producción y el simulador se revisaron Fuente
del Jarro, Vara de Quart, Carabona y Ondara, incluidas la ficha por toque
y la vuelta al mapa. En Fuente del Jarro la gasolinera conserva su anclaje
cuando aparece el icono industrial. En la pasada de 130 posiciones tras
30 de calentamiento, el p95 local de dibujo pasó de 3,19 a 3,18 ms en
Fuente del Jarro, de 7,06 a 8,00 ms en Vara de Quart y de 8,15 a 11,45 ms
en Carabona. En una segunda pasada aislada de Carabona con 260
fotogramas medidos y 60 de calentamiento, pasó de 3,91 a 4,06 ms.
Estas medidas de PC no incluyen rasterizado ni presentación.
Pasaron las 928 pruebas y la sintaxis y carga en Node 8.16.2.
Queda comprobar densidad, coste y legibilidad en la unidad.

### Equipamientos urbanos

Se unieron los triángulos del grupo 0x40 de nivel 13 por clase geométrica. El cruce de cada
polígono con los puntos BMW y las referencias públicas dio las siguientes asociaciones.
Los puntos se usaron para validar la clase. El relleno toma el contorno directamente de BMW.

| Clase | Evidencia |
| --- | --- |
| 0xb1 | Las cinco superficies de la muestra contienen un POI universitario BMW 15030. Incluyen Vera, Tarongers, Blasco Ibáñez, Burjassot y el campus de la Universidad de Alicante. |
| 0xb3 | Las diez superficies de la muestra contienen un POI sanitario BMW 16020. El inventario municipal independiente confirma La Fe, el General y Doctor Peset. La muestra regional incluye Santa Lucía, la Arrixaca, Mislata, San Juan, Alicante, Dénia y Morales Meseguer. |
| 0x53 | Los contornos comprobados coinciden con cementerios, entre ellos el General y Campanar en València y Nuestro Padre Jesús en Murcia. |
| 0x54 | Recintos de estadios y polideportivos comprobados con puntos deportivos 20040, entre ellos Mestalla, El Saler, Quatre Carreres y el Monte Tossal. Se reutiliza el estilo de instalaciones de recreo. |
| 0x61 | Los tres contornos de la muestra coinciden con el Bioparc y el Oceanogràfic de València y con Terra Natura Murcia. |

[Campus de Vera](https://www.upv.es/plano/directorio#page=1).
[Campus de Tarongers](https://www.uv.es/campus-tarongers/planol).
[Cartografía universitaria de Alicante](https://web.ua.es/es/sigua/mapa-de-la-universidad-de-alicante.html).
[Inventario municipal de hospitales de València](https://opendata.vlci.valencia.es/es/dataset/hospitales).
[Cementerio General](https://www.valencia.es/documents/20142/629631/9.06%2BCEMENTERIO%2BGENERAL%2BBRL_firmado.pdf/48183567-b366-8ecc-86b7-76931c0364da#page=1).
[Cementerio de Campanar](https://inmuebles.edu.gva.es/recursos/planeamientos/4024/20/1/17196.pdf#page=1).
[Cementerio Nuestro Padre Jesús](https://cementerionpj.murcia.es/).
[Instalaciones del Monte Tossal](https://www.alicante.es/es/noticias/alicante-habilita-renovacion-del-area-del-tossal-nuevos-accesos-y-zonas-verdes).
[Mestalla](https://www.valenciacf.com/mestalla).
[Bioparc](https://www.bioparcvalencia.es/ca/prepara-la-teva-visita/informaci%C3%B3-d%27inter%C3%A8s/com-arribar/).
[Oceanogràfic](https://www.oceanografic.org/planifica-tu-visita/como-llegar-y-parking/).
[Terra Natura Murcia](https://murcia.terranatura.com/como-llegar/).

Se generaron seis comparaciones día/noche con el commit 97f4761. La preparación de dibujo de
90 posiciones por escena con Node 8.16.2 dio p95 de 4,85 → 4,91 ms en Vera, 5,50 → 4,92 ms
en La Fe y 7,20 → 7,39 ms en el Bioparc. El volumen mediano de comandos pasó de 32.401 a
35.321, de 53.336 a 54.808 y de 55.437 a 56.756 palabras, respectivamente. La detección del
dato y el presupuesto de teselas están verificados en el simulador. La cadencia presentada
en la MGU queda pendiente.

### Playas y dunas

Las mallas 0x88 del grupo 0x40 se cotejaron con el litoral del IGN y la cartografía municipal.
Se observan en los tramos de la Malvarrosa, Cabanyal y El Saler, el Postiguet y la Albufereta,
y Les Bovetes. Una playa puede estar dentro del tejido urbano a escala CORINE. BMW proporciona
su contorno en una capa propia en esos ejemplos. La cartografía en ejecución usa esos contornos
BMW y pinta por encima el agua que aporta el mismo producto cuando coinciden ambas capas.

[Plan de playas de València](https://www.valencia.es/documents/20142/31897641/20250417%2BProyecto%2Bdel%2BPlan%2Bde%2BSeguridad%2By%2BSalvamento%2Bde%2BPlayas%2Bde%2BValencia.pdf/0dd11dbe-6cc5-513c-4319-644531ffa7d6?t=1744886357357#page=10).
[Mapa municipal de Alicante](https://www.alicante.es/sites/default/files/documentos/202105/mapa6-iverde.pdf#page=1).
[Les Bovetes](https://denia.net/playa/les-bovetes/).

La comparación con 9f2a5f8 mostró el arenal visible tanto de día como de noche. En el replay
de 90 posiciones con Node 8.16.2 el p95 de preparación de dibujo pasó de 4,24 a 4,77 ms en
la Malvarrosa, de 4,65 a 5,42 ms en Les Bovetes y de 6,05 a 5,78 ms en el Postiguet.
Las comparaciones usan el renderizador de software del PC. Queda medir presentación en la MGU.

### Puntos costeros y panorámicos

De los 682 nombres principales de la categoría BMW 21090 en NHE19EI9, 403 comienzan con
una denominación de playa o cala y siete, con mirador. Los campos inspeccionados de icono
de categoría y máscara de atributos tienen el mismo valor en los tres grupos. La
clasificación al leer el NDS usa la denominación explícita y conserva el nombre íntegro.
Los nombres ambiguos se muestran como lugares de interés.

Como contraste se usó la copia de 2020 de la Guía de Playas del MITECO publicada en ArcGIS.
En la ventana cotejada, con 1.153 playas de referencia, 378 de los 403 candidatos BMW
quedan a menos de 1 km de una playa de la guía y 245 tienen el mismo nombre o alias
normalizado a menos de 2 km. Las distancias comparan anclajes de registros distintos.
No se emplean para cambiar la ubicación del pin. Las coordenadas, el nombre y la
cartografía en ejecución siguen siendo BMW.
[Metadatos de la Guía de Playas](https://www.arcgis.com/sharing/rest/content/items/84ddbc8cf4104a579d579f6441fcaa8a/info/metadata/metadata.xml?format=default&output=html).
[Punta del Raset y playas de Dénia](https://denia.net/servicio-temporal/accesibilidad-bano-adaptado/).
[Mirador de Santa Cruz](https://alicanteturismo.com/jardines/).
[Mirador de ses Barques](https://www.illesbalears.travel/index.php/es/mallorca/pedaleando-entre-olivos-en-mallorca).

La selección separa el cupo de playas y calas, compartido por ambas, del de miradores y
del de lugares genéricos. Se mantienen los topes de 112 registros en el auxiliar, doce
marcadores ambientales en pantalla y tres marcadores por símbolo. Los pines costeros y
panorámicos aparecen a zoom 15,4–15,5. El nombre tiene alternativas junto al icono y sigue
sujeto a la detección de colisiones. La ficha y el filtro de puntos de BMW usan el flujo
habitual. Se comprobó Punta del Raset de día y de noche, Santa Cruz en planta y Baladrar
en perspectiva de noche.

El replay en PC con Node 8.16.2 comparó 100 poses por escena con el commit 56b1566 y la
misma cartografía local. El p95 de generación de órdenes pasó de 9,84 a 7,79 ms
en Punta del Raset, de 29,83 a 33,35 ms en Santa Cruz y de 12,88 a 13,48 ms en
Baladrar. La cadencia de presentación y el coste en la MGU quedan pendientes.

### Aparición progresiva de parques y bosques

El mapa principal dibujaba cada tira verde con opacidad completa al entrar su tesela. El
clasificador agrupa las tiras de parque `0x51` y bosque `0x82` que comparten un borde
BMW al mismo nivel. Calcula el área de los triángulos y su centro en Mercator una vez por
conjunto de mallas. Reutiliza el cálculo si se mueve la cámara o llega una respuesta de nombres
y las mallas siguen siendo las mismas.

El área estimada en pantalla se obtiene a partir de la escala y de la perspectiva a la altura
del centro del polígono. El parque se funde de 12 a 120 píxeles cuadrados lógicos y el
bosque de 8 a 80. La curva de suavizado conserva el mismo color en todos los trozos de una
superficie. El área considera el contorno completo de las teselas cargadas, por lo que un jardín
que entra lateralmente mantiene su opacidad al quedar cortado por el panel. Las zonas protegidas
conservan su presencia en la vista regional.

La regresión emite órdenes de dibujo desde el mapa principal con un jardín partido por dos
teselas de nivel 13. Comprueba el bosque visible en la vista abierta, la opacidad común
intermedia, el relleno completo al acercarse y la atenuación por perspectiva.

Se comparó con 4b08e7f en seis escenas con cartografía BMW. En un jardín de València, a zoom
14,55 el píxel central de día pasó de RGB 196/228/201 a 211/230/214. A zoom 15,2 los dos
dibujos recuperan el mismo verde 196/228/201. También se compararon Benimaclet, Sierra Espuña
y l’Albufera en perspectiva. En el replay con 90 fotogramas por escena y Node 8.16.2 el p95
de preparación de dibujo pasó de 19,08 a 18,47 ms a 14,55, de 10,75 a 12,93 ms a 15,2 y
de 62,72 a 61,55 ms en Benimaclet. El volumen mediano de comandos se mantuvo en cinco
escenas y pasó de 156.705 a 156.658 palabras en Benimaclet. Se midió con la ventana de
cartografía cargada. El coste de recambiar las teselas, el transporte y la cadencia de
presentación requieren comprobación en la MGU.

### Cauces de agua lineales

En las mismas 14 teselas de contraste se midió la longitud de los trazos del grupo 0x20 a
menos de 14 m de la red hidrográfica del IGN, uniendo cauces naturales y artificiales sin contar
dos veces la intersección. El tipo 16 coincide en el 93,3 % de 26,440 km de nivel 11 y en el
93,4 % de 26,505 km de nivel 13. El tipo 5, que corresponde al ferrocarril, tiene entre
1,5 y 1,6 % de coincidencia con cauces naturales. En la ventana de Murcia hay 4,606 km del tipo 16
y prácticamente todo coincide con el eje del Segura. También se corroboraron Sierra Espuña,
Cartagena, Pego-Oliva y el entorno de La Sella. El margen de 14 m es solo del cotejo. Los
vértices del dibujo proceden del BMD local. [Hidrografía del IGN](https://www.ign.es/web/ign/portal/seccion-hidrografia).

La vista central dibuja el tipo 16 en azul a partir del zoom 11,6 con entrada gradual, ancho
continuo y el mismo recorte de segmentos que las vías. Los cauces de superficie conservan el
polígono BMW. Los registros lineales comprobados carecen de un atributo validado para distinguir
ríos principales de arroyos o acequias. La capa de agua tiene su propia selección de teselas.
Una tesela con agua y sin calles conserva el callejero del padre. Las capturas del Segura,
Pego-Oliva y Sierra Espuña muestran los trazos nuevos. Los 140 fotogramas de control de Orriols
conservan exactamente las órdenes. En el replay con Node 8.16.2, el p95 de preparación en el
Segura diurno pasó de 10,34 a 9,45 ms y en el nocturno, de 7,69 a 8,52 ms. Los tiempos se
midieron en Windows sin IPC ni presentación. Pasaron 760 pruebas y los cinco paquetes Store
con enlace OAP sintético. Se conserva por hash el marcador y los módulos propios del cuadro.

### Nombres de ríos y canales BMW

El atributo BMD `0x96`, destino 8, enlaza los identificadores
del grupo lineal `0x20` con `namedObjectTable`. En la muestra E19
de Europe JOY 2026-4 se leyeron 165 teselas de niveles 9, 11,
13 y 15 sin contar repeticiones. Sus 566 cauces tipo 16 y sus
38 canales tipo 18 tienen una referencia de nombre. Los 326
tramos ferroviarios de la muestra carecen de esa referencia.
El lector retenía antes las referencias de las vías tipo 1.

Los nombres de agua se resuelven por miembro e identificador en
los registros de tipo 14. Se reutiliza la lectura de `map-names`
incluso si el punto original queda fuera de las teselas detalladas.
El mensaje limita a 48 los nombres de agua y conserva los cupos de
referencias y calles. Cuando hay una referencia al tramo, el rótulo
se coloca con la geometría del cauce y evita duplicar el punto del
mismo objeto. Los cauces y los canales entran desde zoom 12,65 y
13,15, con las reglas de posición, contraste, colisión y fundido del
mapa principal.

La muestra contiene 76 geometrías con más de una referencia exacta,
entre ellas `riu Túria` y `Río Turia`. Se elige un único identificador
estable por geometría, incluyendo las líneas con sentido invertido.
La comprobación compara todos sus vértices, incluidos los interiores.
El rótulo no se traslada a cauces cercanos por similitud de texto.

El lector Windows de producción consultó el miembro `NHE19EI9.NDS`,
SHA-256 `56191f2df96da00858244179d1379048d9fff95df60db1b5e26f9522d1a8e71d`.
La comparación con `0f6d526` usa el mismo panel, cámara y marcador en
cada pareja. El simulador muestra Río Segura, Río Turia y Canal Júcar
Turia de día y de noche. Se conserva la grafía entregada por BMW.
Orriols coincide píxel a píxel en ambos temas. La etiqueta puede pasar
al otro lado de un tramo recto si el primer lado está ocupado. El
contraste de tinta sobre tierra, ciudad y cuatro rellenos de agua es
como mínimo 4,75:1 en diurno y 5,29:1 en nocturno, sin contar el halo.

| Escena | Tamaño del mensaje de nombres, bytes | Generación de órdenes p50, ms | Generación de órdenes p95, ms |
| --- | ---: | ---: | ---: |
| Murcia, Segura | 16.173 → 18.431 | 5,00 → 4,61 | 9,02 → 9,23 |
| Tous, canal Júcar–Turia | 7.350 → 7.535 | 0,79 → 0,88 | 1,32 → 1,47 |
| València, Túria | 7.914 → 8.281 | 1,59 → 1,82 | 2,76 → 2,81 |
| Orriols, control | 6.076 → 6.277 | 1,28 → 1,24 | 2,39 → 2,48 |

Se midieron 120 cuadros alternados por variante en PC con Node 24.12.0.
Las cifras incluyen la preparación del cuadro y excluyen el dispositivo
BMW, el transporte y la presentación. Pasaron 844 pruebas y el contraste
de las diez interfaces. Los módulos instalados cargan con Node 8.16.2.
Queda comprobar la legibilidad, continuidad y coste en el i4.

### Respaldo del rótulo de agua al mover la cámara

La versión `66165cd` descartaba el punto nombrado en el trabajador
cuando resolvía una referencia lineal. La selección de tramos y el
espacio disponible para el texto se conocen más tarde, en la vista.
Una ventana parcial podía entregar de nuevo el punto y el texto
lineal ya almacenado podía quedar junto al nuevo rótulo puntual.

La respuesta conserva ambas fuentes y limita a 48 los nombres de
agua por lectura. La caché de esos nombres retiene hasta 96 entradas
por separado del cupo de 768 de calles y referencias. El motor de
etiquetas reserva una identidad al nombre por miembro e ID. Los
alias de líneas con todos los vértices coincidentes comparten esa
identidad. Solo si los tramos que comparten esa identidad quedan
sin hueco se intenta el anclaje puntual original. Un mismo número
de ID en otro miembro sigue siendo otro objeto.

El replay con el lector BMW y la muestra E19 movió el encuadre y
la orientación durante 120 cuadros por variante, con Node 24.12.0
en PC. El rótulo «Acequia del Vedat» pasó de 0 a 120 cuadros visibles
mediante el punto original BMW. El p95 de generación de órdenes pasó
de 2,27 a 2,39 ms. La «Séquia de Quart» ocupó su tramo en 120 de 120
cuadros en ambas variantes; el p95 pasó de 4,20 a 4,12 ms. Orriols
coincide píxel a píxel y su p95 pasó de 3,14 a 3,81 ms en ese replay.
Son medidas de generación de órdenes en un PC, sin transferencia ni
presentación en el i4. Las comparativas de ambos temas coinciden píxel
por píxel en Quart y Orriols. La regresión incluye una ventana parcial
con 768 nombres de calles, una respuesta tardía, un alias coincidente,
un punto de otro miembro y una obstrucción que fuerza el respaldo.

### Canales y acequias BMW

Se censaron 7.698 teselas del miembro E19 de Europe JOY 2026-4.
En el grupo lineal 0x20 aparecen los tipos 1, 5, 16 y 18. El tipo 18
contiene 12 líneas en nivel 9, 38 en nivel 11 y 100 en nivel 13. En
`bmdLineFClassHierarchyTable` comparte el padre 13 con el tipo 16.
De los 36 puntos de contraste, 28 quedan a 25 m o menos de un canal
artificial y otros dos corresponden a la Sèquia Llavanera. Los seis
restantes tienen un vial más cerca o carecen de coincidencia. El cotejo
incluye el canal Xúquer–Túria, el del Campo de Cartagena y acequias de
Eivissa y Alcúdia. La muestra regional examinada sigue sin aportar una
clase acreditada de fronteras o límites administrativos.
[Capas vectoriales del BTN del IGN](https://www.ign.es/web/ign/portal/estilos-de-los-servicios-de-teselas-vectoriales).

El navegador lee el tipo 18 de la cartografía BMW y lo pinta debajo de la
red vial. Su selección independiente recupera la geometría del nivel 9
cuando falta en los niveles de detalle. La entrada es gradual entre
zoom 10,8 y 11,8. El trazo usa `#73B2C9` de día y `#578EA8` de noche.
Se comprobó que la cartografía de calles sigue visible y que un canal
paralelo deja intactos los caminos y vías de servicio de Routing.

Las capturas comparativas de Xúquer–Túria, Campo de Cartagena y Eivissa
muestran el mismo encuadre antes y después, de día y de noche. Una cuarta
captura a zoom 11,6 confirma 102 segmentos visibles por tema con el fundido
activo. Se usó el auxiliar NDS de producción con un índice de ensayo y
los blobs regionales BMW. En Windows con Node 8.16.2, 160 cuadros por
variante registraron 2,01 → 2,10 ms de mediana y 3,39 → 3,42 ms de p95
en Campo de Cartagena. En la vista regional, 6,75 → 6,82 ms y
11,50 → 10,38 ms, respectivamente. Son tiempos de órdenes de dibujo con
las teselas ya leídas. Quedan por medir GPU y presentación en la MGU.
Pasaron 826 pruebas y la verificación de las diez interfaces.

### Pasos elevados, subterráneos y calzadas

Se cotejaron 467 líneas de la cartografía BMW de nivel 11 en 26 teselas del IGN. La coincidencia
requirió tres puntos a menos de 12 m, alineación de las tangentes y una categoría coherente en los
tres puntos. La comparación está limitada a líneas BMW de clase principal y a las que contienen
alguna de las marcas de estructura. Las marcas aparecen en la palabra inline o en el índice a su
paleta de 17 bits del grupo 0x20. Es una identificación por cotejo de geometrías, independiente
del directorio de atributos opcionales 0x85/0x86.

| Marca BMW | Pasos elevados IGN | Superficie IGN | Pasos subterráneos IGN |
| --- | ---: | ---: | ---: |
| 0x10 | 39 | 15 | 0 |
| 0x20 | 0 | 1 | 11 |
| Sin estas marcas | 5 | 396 | 0 |

Las delimitaciones de tramos de los dos proveedores difieren. El mapa respeta el intervalo
marcado por BMW. Se comprobaron los pasos elevados de la MU-33 y la A-30, un paso inferior en
València y túneles de la A-7. Los ejemplos tienen ejes BMW independientes con distancias locales
de unos 12,5 m en la MU-33, 9,9 m en la A-30 y 38,7 m en el tramo subterráneo comprobado
de la A-7. Se conservan esos ejes. Los mismos valores de clase aparecen en enlaces y tramos
troncales, de modo que siguen sin aportar una distinción fiable de la rampa.
[Especificaciones de carreteras del IGN](https://www.ign.es/resources/IGR/Transporte/20160316_Espec_RT_V0.5.pdf#page=102).

La vista central dibuja túneles atenuados, superficie y pasos elevados, en ese orden. Cada grupo
conserva su contorno completo antes de rellenar los cruces al mismo nivel. La marca no proporciona
una altitud absoluta ni permite ordenar dos pasos elevados que se cruzan entre sí. Las capturas
del viaducto de la MU-33, la A-30 de Cartagena y València comprueban el resultado. En el replay con
Node 8.16.2, 120 giros medidos dentro de cada escena, el p95 de preparación pasó de 1,76 a
2,20 ms en la MU-33 cercana y de 9,61 a 9,23 ms en su vista regional. En Orriols se conservaron
exactamente los 140 fotogramas de órdenes. Falta verificar presentación física.

En la capa de guiado se ha verificado el atributo BMW `0x85`. Dentro del
miembro E19, 192 cruces comparten un vértice interior con niveles distintos
en enlaces que la base clasifica como superficie. La evidencia corresponde
a marcadores sobre vértices concretos. El mapa combina su identificación
con el dibujo de superficie en los cruces verificados y conserva las marcas
de puente y túnel donde ya existían.
[Formato, recuento y reproducción](NAVEGACION-MGU21.md#nivel-de-un-enlace-en-los-cruces).

#### Orden entre vías según el nivel BMW

Cuando dos líneas que el navegador dibuja como superficie cruzan a
distinta altura, se repinta solo el tramo local de la vía superior con
su contorno y su color. El dibujo sigue su geometría de pantalla y
ajusta la longitud al ancho y ángulo del cruce. Las calles principales
conservan su jerarquía fuera de ese tramo. Los cruces empatados, las
uniones en T y las coincidencias dudosas conservan el trazo anterior.

El flujo de producción con Node 8.16.2, el lector nativo de Windows
y la cartografía BMW encontró cuatro cruces al cotejar las líneas
dibujadas de València y la A-7. En València, dos vías de servicio de
la misma clase se separan por sus niveles 0 y −8. El recorte diurno
cambió en 46 píxeles y el nocturno en 41. En ambos casos los cambios
quedaron dentro de 12 × 12 píxeles en el centro del cruce.

En PC se ensayaron 120 registros en frío por encuadre tras dos
muestras de calentamiento. El p95 de cotejo en cuatro encuadres con
cruces estuvo entre 0,11 y 2,95 ms. Al repetir la prueba mientras
se ejecutaba la suite de pruebas, el p95 máximo fue de 4,98 ms.
Durante los giros se reutiliza el
resultado mientras se mantengan las mismas vías y marcas. El p95
de grabación de carreteras en otros 100 fotogramas por vista cambió
entre −0,38 y +0,96 ms para los cuatro cruces comprobados. El caso
de túnel que ya estaba marcado conservó las órdenes exactas de los
110 fotogramas. Los tiempos se midieron antes del transporte y
dibujo en la MGU. El ELF x86-64 entregó 196.240 bytes de guiado
de tres teselas en Linux bajo QEMU. Una base SQLite de ensayo sin
la columna de guiado conservó idénticos los 180.531 bytes de
topología, geometría y nombres de una tesela.

En tres encuadres de Eivissa el catálogo de ensayo no sirvió el
callejero de guiado a través del proceso auxiliar. Esos encuadres
quedan fuera de la comprobación visual. También quedan pendientes
las transiciones en la unidad y los cruces que carecen de su enlace
completo.

#### Niveles BMW por intervalo

Se comprobaron diez cruces que la versión anterior clasificaba como
superficie, en València, Lorca y otras vistas de la
Región de Murcia. Las pruebas usaron el lector de producción y las
capas BMW reales. Incluyen dos vías de la misma clase y cruces
entre dos segmentos cuyos vértices están fuera de la intersección.
Una regresión reproduce los intervalos contradictorios y los
extremos de enlace.

El extremo redondeado del contorno local podía verse sobre el
interior de la vía superior. El relleno se prolonga a lo largo de
la línea real lo necesario para cubrirlo. En Lorca, dos trazos de
la misma clase se solapan con una separación de 2,47 m en el
cruce. Los dos cubrían la calzada antes del repintado. Se restaura
el relleno del fragmento paralelo en ese punto, si coincide en
dirección y posición, para evitar que el contorno local corte el
trazo compuesto. Una regresión comprueba 57 píxeles consecutivos
en cada eje probado. Los recortes finales de Lorca de día y de
la Región de Murcia de noche cambian en 99 y 52 píxeles.

Durante 120 repeticiones por tesela con Node 8.16.2, la selección
de la tesela más densa, con 4.122 vías y 98 enlaces con intervalo,
pasó de 2,13 ms a 3,91 ms en p95. Una variante previa que comparaba
todos los segmentos candidatos dio 7,27 ms. La búsqueda se ejecuta
en el auxiliar cuando cambia la selección. Los tiempos no incluyen
la transferencia ni la presentación en la MGU.

#### Uniones entre calzada de superficie y paso elevado

El renderer usa extremos redondeados. Al dibujar el puente después del viario inferior, el
contorno de su extremo podía atravesar la calzada que lo prolongaba. En la geometría BMW se
comprobaron 20 extremos con una continuación compatible en los 26 extremos de la muestra de
la MU-33. En Cartagena se localizaron tres en 20. La unión exige un punto común exacto a la
precisión del mapa, la misma clase, referencias compatibles y una sola continuación con una
desviación angular de hasta 21,6°. Las candidaturas ambiguas conservan el borde.

Se rellena la parte transversal del contorno utilizando el primer segmento existente de la
calzada de superficie. La longitud se limita al ancho proyectado del borde y al segmento
adyacente. La carretera inferior conserva el contorno del puente encima de su cruce.
En capturas a cámara fija cambiaron 143 píxeles en la MU-33 cercana y 42 en Cartagena,
mientras que los recortes de 21 × 21 píxeles sobre los dos cruces inferiores conservaron
exactamente los colores. La captura de Orriols y las dos vistas de túnel verificadas a cámara
fija conservaron los píxeles. En el replay con Node 8.16.2, el p95 de preparación de la MU-33
cercana pasó de 2,35 a 2,36 ms. Se trata de preparación en PC.

#### Empalmes de puente con cambio de clase

Se censaron las líneas de 812 teselas BMD de nivel 11 del miembro
E19. Nueve extremos de puente compartían coordenada, continuidad
angular y referencia de nombre o número BMW con un tramo de
superficie de otra clase. Incluyen cuatro transiciones de troncal
a autovía y cinco entre otras clases funcionales. El censo no
encontró otro caso equivalente para las bocas de túnel.

El mapa principal reconoce el empalme de puente de otra clase
cuando comparte una referencia BMW comprobada y existe una sola
continuación alineada. El relleno del extremo usa el menor ancho
proyectado de las dos vías para respetar la diferencia de clase.
La comprobación de ambigüedad se realiza con todos los candidatos
compatibles en ese extremo.

Se renderizaron los mismos tramos de la Ma-19 en Palma, la V-31
en València y un enlace de la A-3 con Node 8.16.2. De día cambiaron
110, 107 y 10 píxeles, respectivamente, concentrados en las
uniones. El corte de la Ma-19 pierde los bordes transversales
de sus dos calzadas. Los casos añadieron dos, dos y una orden de
trazo. Las capturas `empalme-puente-*.png` son recortes de las vías
BMW a zoom 17,2, con las teselas de nivel 11 del censo reproducidas
en planta y con un control adicional de la Ma-19 en perspectiva
de 61°. Ambos temas se verificaron en PC.

La regresión exige una referencia para el cambio de clase,
compara el ancho del relleno, descarta una continuación ambigua
y conserva las pruebas de cruces y túneles. Las dos ejecuciones
de la suite obtuvieron 936 aciertos de 937, cada una con un fallo
distinto en Android Auto. Los dos archivos de pruebas afectados
pasaron sus 11 casos al ejecutarlos por separado. Falta validar
el resultado cartográfico en el i4.

#### Entradas y salidas de túneles

Se cotejaron los extremos de vías BMD con marca de túnel `0x20`
en tres zonas. Se encontró una continuación de superficie en el
mismo punto y clase en 6 de 16 extremos de la A-7, 2 de 2 de la
CV-35 y 14 de 18 de València. El ángulo máximo de desvío de la
continuación es 21,6°. El mapa también coteja el nombre y la
referencia cuando llegan en ambas vías. Una segunda rama
subterránea o una continuación de superficie ambigua excluye el
marcador. Son transiciones de la geometría BMW.

En cada boca validada, dos trazos cortos enmarcan la transición
por debajo de las calles de superficie. Su visibilidad aumenta
gradualmente a partir de 3,5 píxeles de ancho proyectado. El extremo
de la calle de superficie usa un corte plano en la coordenada
BMW. Así conserva el relleno subterráneo atenuado sin el remate
redondeado de la calle encima. La figura se limita al extremo que
requiere el corte. El otro conserva el remate ordinario.

El lector de producción y el mapa dibujaron cambios en seis
encuadres con datos reales de la A-7, la CV-35 y València. Se
probaron planta, perspectiva, día y noche. En dos recortes de
308 × 216 píxeles cambiaron 327 píxeles en València de día y
855 en la A-7 de noche. Las capturas ampliadas muestran el cambio
de tono a lo largo de la calzada. En Orriols no hubo comandos
adicionales en los recortes y el fotograma final fue idéntico.

En Windows con Node 8.16.2, se midieron 120 fotogramas por vista
tras 60 de calentamiento. En la A-7 oeste, el p95 de grabación
de carreteras pasó de 0,91 a 1,58 ms. En el encuadre este pasó
de 0,57 a 0,85 ms y en València oeste de 0,48 a 0,60 ms.
Queda medir la presentación en la MGU. Las bocas cuya transición
carece de una continuación verificable conservan el trazo
atenuado original.

#### Uniformidad del trazo subterráneo

En la A-7 de Lorca se siguieron las órdenes de relleno y contorno
hasta dos uniones dentro de un túnel BMW. Cada segmento se dibujaba
con alfa 145 de 255. En noche, el centro del tramo era RGB
103/127/144 y el solapamiento de remates pasaba a 125/151/170.
El sombreado circular coincidía con los vértices compartidos.

El mapa calcula una paleta subterránea por tema y clase de carretera
a partir del tono atenuado sobre el fondo base. El trazo a plena
visibilidad mantiene ese tono al solaparse con el siguiente.
El fundido de entrada de las vías menores por zoom se conserva.
Las marcas verificadas de boca y las otras calzadas se pintan en
sus capas habituales. El auxiliar mantiene los mismos umbrales de
selección y no necesita cargar la paleta de dibujo.

La regresión compara píxeles de una curva y del extremo que comparten
dos fragmentos. También comprueba que la calzada superior tape el
túnel y que el borde plano conserve el tono al otro lado de una boca.

En los dos puntos reales de Lorca, el color nocturno quedó en
RGB 104/128/145 tanto en el vértice como en los dos lados.
En día los tres puntos coinciden en RGB 175/191/200. Se inspeccionaron
también el encuadre en perspectiva de la A-7 y un paso inferior en
València. El control de Orriols coincide píxel a píxel en ambos temas.
No cambió el número mediano de palabras de órdenes en los cinco
encuadres. Se grabaron 120 cuadros por variante, con Node 8.16.2
y las mismas teselas y cámara. Las comparativas locales son
`remates-tunel-*.png`.

| Encuadre | Mediana antes → después (ms) | p95 antes → después (ms) |
| --- | ---: | ---: |
| Lorca | 11,30 → 11,11 | 27,80 → 19,55 |
| Lorca 2D | 4,79 → 4,34 | 12,23 → 12,20 |
| A-7 | 1,57 → 1,51 | 10,83 → 5,32 |
| Paso inferior de València | 1,35 → 1,31 | 4,15 → 4,06 |
| Orriols | 0,66 → 0,69 | 3,27 → 4,05 |

Son tiempos de grabación del PC. Queda comprobar la apariencia del
trazo y la cadencia con el Renderer de la unidad.
Pasaron 869 pruebas por grupos. La prueba de AA que bloquea la
interfaz entró en reintento en la primera tanda y pasó al repetir
las cinco pruebas de esa batería por separado.

### Retención de los nombres al mover la cámara

La colocación anterior recordaba el índice de una posición. Al cambiar el recorte, dos tramos de
la misma calle podían intercambiar su prioridad por longitud y llevar la etiqueta al otro tramo.
La colocación guarda ahora el anclaje en coordenadas Mercator, lo vuelve a proyectar y lo mantiene
mientras el texto cabe en el tramo y respeta las colisiones. Al quedar cubierto, busca otra posición.

La regresión reproduce un salto de 175 px de altura con un desplazamiento horizontal de 24 px.
Con el cambio conserva la altura y acompaña el desplazamiento del mapa. Una cobertura del tramo
original obliga a usar el otro tramo. En un replay de 240 cuadros por escena con giro, traslación
y zoom, los desplazamientos consecutivos de más de 25 px bajaron de 13 a 8 sobre unas 1.900
comparaciones en Dénia. Lorca permaneció en 3 y València en 1. El p95 de generación de órdenes
en el PC con Node 8.16.2 fue de 3,17 a 3,60 ms en Lorca, de 4,39 a 3,15 ms en Dénia y de
0,61 a 0,57 ms en València. Son resultados del replay de etiquetas en el PC, con cadencia
de presentación pendiente en la MGU.

### Orientación de los nombres largos

La inclinación se redondeaba a saltos de 15 grados. Un texto largo
podía acercar uno de sus extremos a la carretera o a la línea del
ferri aunque su centro estuviera en su lado correcto. El mapa
principal coloca el centro en la perpendicular al segmento
proyectado. Reduce el salto angular según la anchura del texto para
acotar a tres píxeles lógicos la desviación de un extremo atribuible
al redondeo. Conserva el ángulo rasterizado anterior mientras
respete el mismo margen. El lado se mantiene al invertir la lectura.

El bitmap mantiene el halo y el mismo muestreo. La rotación recorre
solo la parte de cada fila que puede contener texto. La regresión
comprueba el margen para varios anchos, los segmentos en ambos
sentidos y la reutilización del ángulo con un giro pequeño. Otra
prueba conserva los nombres de las travesías al reubicar nombres
de localidades próximas.

En 483 combinaciones de tamaño y ángulo, las imágenes giradas a
igual orientación coincidieron byte a byte con la referencia.
El p95 para generar cada bitmap en ese microensayo pasó de 2,07
a 1,01 ms. Se ensayó la colocación sobre nombres de BMW con
22fb6c1 de referencia, Node 8.16.2 y 240 poses por ciudad. Se
mantuvo el límite de las cachés. Las cifras cuentan los bytes
producidos por el proceso del PC durante el ensayo.

| Escena | Deriva máxima antes → después (px) | Nombres visibles acumulados | Bitmaps distintos generados | p95 de generación de rótulos en PC |
| --- | ---: | ---: | ---: | ---: |
| Lorca | 9,38 → 2,99 | 2.489 → 2.499 | 45 → 67 | 10,49 → 10,58 ms |
| Dénia | 14,01 → 3,00 | 2.206 → 2.266 | 35 → 67 | 13,55 → 14,90 ms |
| València | 7,76 → 2,98 | 755 → 719 | 9 → 16 | 4,53 → 6,25 ms |

En Dénia, los bitmaps generados pasaron de 6,36 a 13,58 MB
a lo largo de la prueba con giros. El mismo rótulo largo que
tocaba el trazo en la vista marítima queda más paralelo y
legible, de día y de noche. Falta medir la transferencia y
la cadencia real en la MGU.

#### Tamaño de las texturas al girar

El cliente de Renderer 0.6.32 envía una imagen nueva como un rectángulo
RGBA premultiplicado y reutiliza su identificador mientras siga en
caché. En una muestra de 35 rótulos generados con el código de dibujo,
el camino PNG comprimía 7.758.144 bytes a 517.220. La mediana de
preparar cada envío subía de 0,99 a 4,75 ms en Node 8.16.2. Se conserva
el envío RGBA y se reduce su rectángulo.
[Contrato IMAGE y X_PNG](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/PROTOCOL.md#where-the-dialects-differ).

El bitmap base guarda los límites de los píxeles con alfa, incluido
el halo. La variante rotada proyecta esos límites, mantiene un borde
transparente y conserva el origen de la cuadrícula de muestreo. Así
puede enviar menos píxeles sin mover el anclaje visible. Se mantiene la
dimensión original si el recorte cambiaría el uso de mipmaps.
[Selección de filtro del renderer](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/src/gfx.c#L493-L504).

En 35 combinaciones de nombre y orientación, los bitmaps recortados
se reconstruyeron byte a byte en su rectángulo original. El total pasó
de 7.758.144 a 7.017.448 bytes. El cliente de Renderer 0.6.32
preparó 35 mensajes IMAGE por variante. La suma de sus cargas pasó
de 7.758.564 a 7.017.868 bytes antes de enviar por el socket.
Con nombres reales de las travesías de Dénia, las composiciones
en el simulador coinciden píxel a píxel de día y de noche. Las reproducciones de 240 poses conservaron los mismos
rótulos, posiciones e identificadores generados. La referencia fue
dc53704 y ambas variantes usaron Node 8.16.2.

| Escena | RGBA de texturas generadas, antes → después | Reducción | Mediana de generación de rótulos en PC |
| --- | ---: | ---: | ---: |
| Lorca | 1.856.232 → 1.514.496 bytes | 18,4 % | 1,18 → 1,10 ms |
| Dénia | 13.582.052 → 11.763.504 bytes | 13,4 % | 1,97 → 1,99 ms |
| València | 1.208.036 → 945.824 bytes | 21,7 % | 1,23 → 1,19 ms |

El p95 varió entre pasadas en el PC. Queda medir la transferencia y
la cadencia real de la MGU en una secuencia común de giros.

### Nombres sobre curvas suaves

El rótulo desaparecía cuando los fragmentos ligeramente curvos quedaban por debajo de la longitud
mínima por separado. Se conservan los candidatos rectos. Si ninguno alcanza la longitud del
nombre, se prueba un tramo continuo de hasta doce segmentos. Su eje proyectado debe separarse de
la línea de texto como máximo 6 px y cada tangente puede desviarse hasta 20°. Se aplican las
mismas comprobaciones de bordes, posición del vehículo, colisiones y prioridad. El texto sigue
siendo un bloque legible con la dirección del tramo. Los escudos mantienen su tratamiento.

Replay alternado con geometría BMW local, 240 poses por ciudad y Node 8.16.2. Se cuentan
apariciones de etiquetas por fotograma y referencias BMW distintas que antes no se colocaban
en esa pose. El bitmap del texto con halo se conserva en 16 entradas para reutilizarlo cuando
cambia la orientación. Las imágenes rotadas siguen limitadas a 32.

| Escena | Apariciones antes → después | Referencias añadidas | p95 para generar etiquetas en el PC |
| --- | ---: | ---: | ---: |
| Lorca | 1.372 → 2.482 | 14 | 3,94 → 3,67 ms |
| Dénia | 1.937 → 2.493 | 6 | 3,01 → 2,10 ms |
| València | 284 → 804 | 7 | 0,88 → 1,30 ms |

El rótulo de la Calle del Pintor Salvador Llorens aparece en la comparación de Dénia con el
mismo encuadre. La prueba automática distingue una curva suave de un giro recto. El replay
también mostró más cambios de posición de más de 25 px, de 3 a 8 en Lorca, de 8 a 9 en
Dénia y de 1 a 5 en València con más rótulos visibles. Quedan la lectura y la cadencia con
una secuencia presentada por el renderer del i4.

### Alternativas en curvas y reubicación de nombres

La selección de nombres de fondo terminaba al encontrar un tramo recto de
longitud suficiente. Si el coche, un panel o el borde de la vista bloqueaba
todos sus anclajes, todavía podía quedar espacio al otro lado de la vía o
en una curva suave distinta. Ahora se comprueban esas alternativas. El lado
opuesto se usa si hay una obstrucción física, sin duplicar la fila de
rótulos en cruces densos. Si un tramo recto tiene espacio y la colisión es
entre nombres, se conserva la prioridad de las calles próximas. El tramo
curvo ya usado se conserva mientras su anclaje siga siendo válido.

La selección comprueba la desviación máxima de los vértices respecto
al eje del rótulo. Así se descarta la recta imaginaria que corta
una curva cerrada aunque cada arista por separado sea pequeña. Los candidatos
de curva moderada se comprueban a lo largo del trazado y comparten el
límite, la orientación y la ocupación de los tramos rectos. Cuando deja de
caber un rótulo, se prueba primero la posición legible más próxima a su
anclaje anterior. Si la nueva posición se separa más de 25 px del anclaje
reproyectado, el texto vuelve a aparecer en 160 ms mediante el reloj de
cuadro. Durante el fundido se reutiliza la colocación si la cámara sigue
quieta. Los escudos y las instrucciones de navegación conservan su pintado.

Comparación con `23eb6d9`, cámara y cartografía BMW idénticas, 240 poses
alternadas a intervalos simulados de 33 ms y tiempo de ejecución medido en
PC con Node 8.16.2. El escenario incluye las reservas de buscador y vehículo.
Un salto cuenta cuando el mismo ID se desplaza más de 25 px entre dos
cuadros consecutivos y su opacidad es de al menos el 65 % en los dos. La
ubicación puede cambiar igualmente. La reaparición se ve gradual y el
rótulo ocupa su nueva caja desde que se elige.

| Escena | Apariciones | Saltos visibles | p95 de generación de rótulos en PC |
| --- | ---: | ---: | ---: |
| Lorca | 2.272 → 2.426 | 6 → 0 | 4,35 → 4,17 ms |
| Dénia | 2.134 → 2.428 | 4 → 0 | 2,61 → 3,19 ms |
| València | 720 → 793 | 1 → 0 | 1,35 → 1,96 ms |

Se inspeccionaron los recortes de Calle Santiago, Calle del Pintor
Salvador Llorens y Calle Avellanas. Las regresiones comprueban una curva
cerrada con 270 vértices, el lado opuesto ante una obstrucción, el cambio
al tramo curvo, la conservación del anclaje y la finalización del fundido
con la cámara quieta. Quedan la lectura y la cadencia en el i4.

### Espacio de lectura en cruces a nivel

Un nombre podía pasar por el centro de una intersección aunque hubiera
espacio a unos metros por la misma vía. El auxiliar encuentra los vértices
exactos de las líneas BMW visibles o de precarga. Una unión candidata tiene
al menos un extremo de línea, tres brazos diferenciados y dos trazados de
superficie. Se descartan puentes y túneles. La vista también descarta los
pasos con separación de nivel acreditada por el lector de routing. Una
mera intersección geométrica donde no hay un vértice común queda fuera.
La coincidencia geométrica sugiere un cruce en el dibujo. No establece por
sí sola las maniobras permitidas por BMW.

La preparación del grafo se trasladó fuera del hilo de interfaz al medir
el coste de preparar la ventana de Dénia. El auxiliar envía hasta 384
coordenadas en microgrados en la respuesta de nombres. La geometría inicial
se publica por separado y la caché del navegador acepta los puntos con la
secuencia y el producto vigentes. La vista relaciona los puntos con los
nombres de su propia vía. Primero intenta situar el rótulo sin cubrir el
margen del cruce. Si no queda otra opción legible, conserva la colocación
habitual en lugar de dejar vacías las calles cortas. Los escudos y los
nombres de maniobra mantienen su comportamiento.

Ensayo con el lector BMW y el mismo encuadre antes y después del commit
`6cb7d4a`. Se midieron 240 poses por población con Node 8.16.2 en PC.
Un rótulo cuenta en el margen si la caja del texto ampliada para lectura
contiene uno de los puntos candidatos de su vía. Los p95 son de la
colocación y dibujo de nombres en el PC. Varían entre ejecuciones y no
incluyen el coste de presentar el fotograma en el i4.

| Escena | Rótulos dentro del margen del cruce | Apariciones totales | Tamaño de los puntos en IPC | p95 de rótulos en PC |
| --- | ---: | ---: | ---: | ---: |
| Lorca | 1.036 → 644 | 2.426 → 2.451 | 4.301 bytes | 15,81 → 18,90 ms |
| Dénia | 751 → 542 | 2.428 → 2.441 | 6.380 bytes | 5,57 → 5,48 ms |
| València | 590 → 304 | 793 → 783 | 3.098 bytes | 4,03 → 4,82 ms |

Se inspeccionaron los recortes de Calle Lope Gisbert, Calle de San José y
Calle Milagro. Las regresiones cubren la unión en T, brazos casi paralelos,
un puente, un cruce a distinto nivel y un rótulo que ocupa todo el espacio
útil de la calle. Quedan por medir la cadencia y legibilidad en la MGU.

### Conservación del lado y del tramo del nombre

El replay reprodujo un salto lateral de 26 px al cruzar la orientación vertical. La normal
del texto se invertía cuando el rótulo cambiaba su sentido de lectura. Se guardan en Mercator
el anclaje en la calzada y la posición del rótulo. Al volver a proyectarlos, el rótulo conserva
el mismo lado aunque haya que invertir la lectura. También conserva un tramo curvo válido
cuando aparece uno recto y prueba desplazamientos cortos al acercarse a un borde.

Se volvió a ejecutar el mismo recorrido a 240 poses por ciudad y con Node 8.16.2. Referencia
local 47d1b3a con etiquetas en curvas. Los saltos cuentan desplazamientos de más de 25 px
entre poses consecutivas en las que se dibuja el mismo identificador.

| Escena | Saltos antes → después | Apariciones antes → después | p95 para generar etiquetas en el PC |
| --- | ---: | ---: | ---: |
| Lorca | 8 → 0 | 2.482 → 2.479 | 5,44 → 5,62 ms |
| Dénia | 9 → 4 | 2.493 → 2.528 | 2,91 → 3,56 ms |
| València | 5 → 2 | 804 → 801 | 1,44 → 1,46 ms |

En los fotogramas 88 y 89 de Lorca, la etiqueta de Calle Selgas mantiene su lado tras aplicar
el cambio. La comprobación de bordes y colisiones sigue en la selección de cada posición. Siguen apareciendo saltos al salir un tramo
de la vista. Falta medir la presentación y la lectura en la MGU.

### Densidad por espacio disponible

El tope de doce nombres y cinco escudos podía omitir un sector libre cuando los primeros
candidatos ocupaban otro sector. La selección conserva la prioridad y la colisión del rótulo
real. Además, busca posiciones en la rejilla de ocupación con una reserva orientada por rótulo.
Si la reserva del candidato toca dos reservas diferentes ya colocadas, prueba otra posición.
Los nombres en líneas largas prueban los extremos que conservan espacio para todo el texto.
El rótulo de la maniobra sigue teniendo prioridad y consume espacio en torno a él.

La regresión con espacio repartido da cabida a dieciséis nombres. Una región densa conserva
la arteria y adelgaza el grupo sin retirar el nombre lejano. Con ocho referencias regionales
legibles y una calzada paralela de la misma referencia, el mapa coloca ocho escudos.
Un nombre que no cabe en el centro de una avenida se dibuja cerca de su extremo libre.

Replay de 240 poses por ciudad, mismo encuadre y geometría BMW con Node 8.16.2. Se comparó
el mapa libre y una vista que reserva el espacio del buscador con tres destinos. Las zonas
se cuentan como sectores ocupados por frame de una cuadrícula de 4×2, independiente del
algoritmo de colocación. La medición es del PC.

| Escena | Apariciones antes → después | Zonas ocupadas antes → después | p95 antes → después |
| --- | ---: | ---: | ---: |
| Lorca | 2.479 → 2.371 | 1.397 → 1.438 | 5,34 → 4,97 ms |
| Dénia | 2.528 → 2.362 | 1.485 → 1.474 | 3,61 → 4,23 ms |
| València | 801 → 801 | 587 → 587 | 1,41 → 1,60 ms |
| Lorca con buscador | 1.635 → 1.570 | 1.073 → 1.062 | 2,28 → 2,53 ms |
| Dénia con buscador | 1.290 → 1.284 | 925 → 925 | 1,99 → 2,31 ms |
| València con buscador | 688 → 688 | 533 → 533 | 1,50 → 1,36 ms |

En un fotograma libre de Lorca se dibujan 15 nombres repartidos frente a los 12 anteriores.
El aumento describe ese encuadre. En el replay completo la densidad baja en varios escenarios.
Queda comprobar la lectura y la cadencia en el i4.

### Densidad según la velocidad de seguimiento

El autozoom centra y escala el mapa principal en función de la velocidad.
A igual encuadre, antes se elegían los mismos rótulos y pines parado que
a velocidad de autovía. La vista usa el umbral de cambio de velocidad
existente de 4 km/h. Entre 65 y 110 km/h sube gradualmente el zoom
mínimo de ciertos nombres y POI de fondo hasta 1,15 niveles. Es un
criterio de dibujo probado en el simulador, independiente del límite
de acercamiento y de la selección de teselas. El filtro visual de
450 ms avanza con el reloj de presentación. Una muestra ausente mantiene
la última velocidad válida de la vista. Arrastrar la cámara o pasar a una
previsualización devuelve el detalle de la escala en uso.

La reducción se aplica entera a vías locales y de servicio, y
parcialmente a colectoras y lugares secundarios. Se conserva el umbral
previo de los nombres principales, los escudos y las calles de la próxima
maniobra. Los pines secundarios usan el fundido junto con su texto.
Aparcamientos y otros POI ambientales pueden perder visibilidad. Las
salidas, cargadores y resultados de búsqueda conservan sus umbrales.
Durante el fundido deja de haber una zona táctil cuando el pin baja del
35 % de opacidad.

Se usaron el lector BMW y la muestra E19 en PC con Node 24.12.0. El
replay mantiene la cámara equivalente entre variantes y aísla así la
velocidad simulada del autozoom. La versión `0f9f406` y la posterior
coinciden píxel a píxel a 0 km/h en las tres escenas. En Quart quedan
visibles el hospital, tres cargadores y la V-30. En Benimaclet se
conservan tres cargadores, la estación y la gasolinera. La prueba
automatizada cubre también un escudo y una salida de autovía.

| Escena a 115 km/h simulados | Pines | Textos distintos registrados | p50 de cuadro en PC, ms | p95 de cuadro en PC, ms |
| --- | ---: | ---: | ---: | ---: |
| Quart, V-30 | 6 → 4 | 9 → 7 | 3,63 → 2,91 | 6,35 → 4,85 |
| Benimaclet | 7 → 5 | 7 → 5 | 3,45 → 3,07 | 5,98 → 4,40 |
| Ondara, AP-7 | 0 → 0 | 4 → 3 | 2,41 → 2,01 | 3,33 → 2,65 |

Se midieron 120 cuadros alternados por escena. El tiempo incluye la
preparación de la vista y la generación de órdenes. Los textos
registrados corresponden a órdenes tipográficas directas y excluyen
rótulos girados que se pintan como imagen. Falta medir la presentación
real, la legibilidad y el seguimiento en la MGU.

#### Contraste de las calles secundarias a igual escala

La reducción de detalle en seguimiento ya afectaba a los nombres y los
puntos, pero las calles locales, de servicio y de menor jerarquía se
dibujaban con el mismo contraste a cualquier velocidad. Los trazos
ahora usan ese mismo estado filtrado. Al llegar a la reducción máxima,
la opacidad base de las calles locales queda en el 59 %, la de servicio
en el 36 % y la de los accesos menores en el 26 %. La geometría, los
grosores y la selección por zoom se conservan. Se conserva el contraste
de las carreteras principales, los enlaces y el trazado guiado. Al
dejar de seguir el vehículo por un gesto, se recupera el contraste de
exploración.

El mapa graba terreno y vías por separado. Una variación del contraste a
igual pose reutiliza el terreno y no vuelve a pedir teselas. La prueba
recorre el fundido intermedio y máximo, comprueba el dibujo del terreno
una sola vez y compara todas las órdenes al recuperar el estado parado.

Se revisaron las capturas `trazos-en-marcha-v30-quart.png` en 3D diurno
y `trazos-en-marcha-noche-benimaclet.png` en 2D nocturno. Ambas se
reprodujeron con el lector BMW y Node 8.16.2. En la toma quieta de cada
escena se obtuvo la misma imagen antes y después. A 115 km/h simulados
se conserva la jerarquía de la V-30 y la Ronda Norte. Los pines y rótulos
del mismo estado de seguimiento coinciden. En Benimaclet, con la misma
respuesta del auxiliar para ambas versiones, el p95 de generación de
órdenes de 120 cuadros en movimiento fue 11,509 → 12,091 ms en el PC.
La toma de Quart fue más variable. Falta comprobar presentación, coste
del compositor y contraste a distancia de conducción en la MGU.

### Identidad del nombre y repetición de escudos

El rótulo de la calle conserva el NamedObject regional y la referencia de carretera BMW
cuando viene en la misma línea. Dos registros con el mismo texto pueden coexistir. Solo se
tratan como la misma calle si comparten identificador, referencia nativa o un extremo
geográfico exacto. Los otros tipos de etiqueta conservan su política de duplicados.
La comparación de doce ventanas urbanas recuperó 719 nombres sin homónimos con dos
identificadores visibles en la misma ventana. Las regresiones de homónimos, extremos
compartidos y calzadas con referencia común usan datos sintéticos.

Un escudo puede volver a aparecer en otro tramo de la misma referencia si ambos rótulos
quedan separados. La distancia es 320 px a zoom regional y baja gradualmente hasta 250 px
entre los niveles 14 y 16. Conserva el primer anclaje temporal para que un tramo secundario
no sustituya al principal. Se descartan antes del cálculo de colisiones las líneas que
quedan completas dentro de la separación mínima de un escudo ya dibujado.

En la cartografía BMW de Lorca a zoom 12,7, la A-7 usa un identificador en 49 fragmentos
con centros separados hasta 864 px. La captura local muestra tres escudos sobre la vía.
Replay alternado de 120 poses por escena y Node 8.16.2:

| Escena | Escudos del mismo código antes → después | Separación mínima observada | p95 de etiquetas en el PC |
| --- | ---: | ---: | ---: |
| Lorca, A-7 | 120 → 308 | 320,1 px | 13,98 → 7,04 ms |
| Elx, A-7 | 120 → 291 | 320,0 px | 4,31 → 3,00 ms |
| Cartagena, AP-7 | 120 → 321 | 327,9 px | 1,99 → 2,67 ms |

La primera variante recorría las posiciones de todos los fragmentos. En Lorca registró
23,56 ms de p95 frente a 2,56 ms de la base en esa ejecución. El rechazo temprano
conservó las mismas 308 colocaciones y la medida del PC mostró variación entre pasadas.
Queda medir la carga gráfica y la legibilidad en la unidad.

### Rótulos dentro de parques y masas de agua

BMW entrega nombres puntuales para el Parque de Orriols, el Parc del Ginjoler, l’Albufera,
el Mar Menor y el Parque Regional de Sierra Espuña. En las muestras cargadas, los anclajes
coinciden con triángulos BMW de parque, agua, agua litoral o zona protegida. Se exige que el
nombre indique el tipo de superficie y que su posición pertenezca a esa capa. Un anclaje sin
coincidencia conserva el tratamiento de punto. La clasificación evita interpretar un parque
industrial como zona verde.

Se enlazan tiras del mismo tipo y nivel si comparten al menos dos vértices BMW, con un límite
de 32 tiras y 4.096 vértices por superficie rotulada. El Parque de Orriols necesitó las piezas
de ambos lados de un borde de tesela para que cupiese el texto. El mapa busca espacio interior
mediante los intervalos cubiertos a la altura superior, central e inferior del rótulo. Comprueba
los obstáculos del panel, los otros rótulos y el grosor real de la ruta dibujada en el panel.
En una superficie amplia puede usar un punto visible del mismo terreno cuando su anclaje queda
fuera de pantalla.

Replay local con una base cartográfica fija, 100 poses por sitio y Node 8.16.2. Se comparó
la generación de etiquetas con el mismo conjunto de nombres y el mismo encuadre.

| Escena | Fotogramas con el nombre antes → después | p95 de etiquetas en PC |
| --- | ---: | ---: |
| Parque de Orriols | 100 → 100 | 4,00 → 4,47 ms |
| l’Albufera | 0 → 100 | 0,46 → 1,78 ms |
| Mar Menor | 0 → 100 | 1,04 → 3,19 ms |
| Parque Regional de Sierra Espuña | 0 → 100 | 0,05 → 0,78 ms |

El anclaje del Mar Menor está por debajo del panel en la captura local y se recupera dentro
del agua visible. Los casos con entrantes, uniones de tesela, trazado superpuesto y paneles
cubiertos se probaron con fixtures. Queda validar la colocación y el coste en la MGU, y ampliar
la comprobación a nombres de superficie sin un tipo reconocible en su texto.

### Rótulos de superficies al salir el anclaje del panel

El terreno seguía dibujándose cuando un triángulo cruzaba el plano cercano de la cámara.
En ese mismo fotograma, el mapa descartaba el triángulo al buscar sitio para el rótulo y
también descartaba la etiqueta entera si su anclaje quedaba detrás del plano. Los parques
tenían además una búsqueda limitada a las inmediaciones del anclaje.

El rótulo usa ahora el recorte de los triángulos del terreno y busca espacio en el área
visible del mismo conjunto de mallas BMW. Conserva su posición anterior mientras haya
espacio. Las comprobaciones de bordes, obstáculos y otros rótulos siguen vigentes. Dos
regresiones reproducen una malla costera atravesada por el plano cercano y el anclaje de
un parque que se desplaza fuera del panel.

Reproducción con cartografía BMW del lector NDS local en Node 8.16.2. Se mantuvo la misma
ventana de geometría y nombres durante 100 poses por sitio, alternando la referencia
`a260fe1` y el cambio en cada pose. La tabla mide solo el cálculo y la emisión de rótulos
en PC. Hay dispersión en la cola y sigue pendiente medir el coste total en la MGU.

| Escena | Zoom | Fotogramas con el nombre antes → después | p50 antes → después | p95 antes → después |
| --- | ---: | ---: | ---: | ---: |
| l’Albufera | 15,4 | 0 → 100 | 0,88 → 2,16 ms | 24,79 → 40,32 ms |
| Mar Menor | 14,5 | 0 → 100 | 1,92 → 3,55 ms | 31,64 → 27,49 ms |
| Parque de Orriols | 18,9 | 0 → 100 | 2,56 → 2,81 ms | 4,98 → 5,18 ms |
| Sierra Espuña | 14,5 | 0 → 100 | 1,37 → 2,35 ms | 4,79 → 50,84 ms |

Las comparativas locales `superficies-perspectiva-*.png` superponen ambos resultados con
el mismo encuadre. En Orriols se lee el nombre dentro del extremo visible del parque; en
l’Albufera, dentro del agua. Se mantiene la cartografía BMW y el cambio se limita al mapa
principal. Está validado en la reproducción local. Queda comprobar la estabilidad al
entrar y salir del área visible en la MGU con la cámara y el transporte reales.

#### Coste de comprobar el espacio de los rótulos

La referencia `93733b0` recorría la tira completa por cada fila candidata y volvía a
comprobar el área y los límites verticales de cada triángulo. Ahora agrupa las
filas de cada búsqueda, visita cada triángulo una vez por grupo y une los intervalos
por fila. Se conservan las comprobaciones en el centro y ambos bordes del texto y la
segunda búsqueda cuando el encuadre ofrece alternativas alejadas. Una regresión
comprueba las aristas horizontales y el hueco entre dos tiras.

Mismas escenas NDS con una instantánea fija de las teselas, nombres y calles. En cada
escena se compararon 460 poses alternando el orden, con 60 de calentamiento. En las
1.840 poses coinciden los candidatos ordenados y los nombres emitidos como texto en la
misma posición con tolerancia de 0,0000001 px. El nombre de cada superficie se conserva en las
460 poses. Los tiempos se midieron en Windows con Node 8.16.2.

| Escena | Colocación de la superficie p50 / p95 antes → después | Cálculo de todos los rótulos p50 / p95 antes → después |
| --- | ---: | ---: |
| l’Albufera | 0,804 / 2,092 → 0,618 / 1,524 ms | 1,570 / 6,276 → 1,275 / 4,700 ms |
| Mar Menor | 0,640 / 1,100 → 0,487 / 0,939 ms | 1,928 / 2,960 → 1,578 / 2,617 ms |
| Parque de Orriols | 0,088 / 0,132 → 0,097 / 0,144 ms | 1,397 / 2,644 → 1,357 / 2,552 ms |
| Sierra Espuña | 0,616 / 1,710 → 0,453 / 0,814 ms | 1,885 / 4,103 → 1,690 / 4,093 ms |

La malla pequeña de Orriols añade 0,012 ms en el p95 de esta etapa. La prueba local
mide cálculo y emisión de rótulos. El transporte y la presentación en la MGU requieren
medición propia.

#### Comprobación del rectángulo de un rótulo

En `ee89513`, un hueco con bordes entre dos filas podía quedar dentro del rectángulo
del rótulo. El caso se reproduce con dos bandas unidas por los extremos y un hueco de
10 px. La prueba falla con las tres filas incluso cuando hay una posición válida más
abajo. También añade una tira duplicada para comprobar que la superposición no aporte
dos veces la misma cobertura.

Las tres filas siguen buscando candidatos. Al probar cada candidato se resta del
rectángulo la unión de los triángulos BMW ya proyectados y recortados. La iteración se
detiene al encontrar un hueco libre también de otros rótulos y de la ruta. Se ignoran
residuos numéricos de hasta 0,000001 px² y se limita a 1.024 operaciones de recorte por
candidato. Si se alcanza el límite, se prueba otra posición.

Con las mismas cuatro ventanas NDS y las mismas 460 poses por escena, se conservan las
1.840 apariciones. l’Albufera, Orriols y Sierra Espuña mantienen la posición. En Mar
Menor, el rectángulo de la referencia rozaba un entrante de la costa y el nombre baja
66 px en la comparativa `superficies-contorno-mar-menor.png`. Se verificó el cambio por
el punto de entrada de dibujo, con los mismos nombres y el mismo encuadre.

| Escena | Primera posición de la superficie, p50 / p95 antes → después | Cálculo de todos los rótulos, p50 / p95 antes → después |
| --- | ---: | ---: |
| l’Albufera | 0,698 / 3,460 → 0,695 / 3,790 ms | 1,450 / 6,546 → 1,377 / 11,172 ms |
| Mar Menor | 0,561 / 2,513 → 0,641 / 2,818 ms | 1,882 / 13,546 → 1,820 / 10,391 ms |
| Parque de Orriols | 0,138 / 0,229 → 0,179 / 0,347 ms | 1,977 / 9,011 → 2,041 / 9,003 ms |
| Sierra Espuña | 0,495 / 0,850 → 0,537 / 1,110 ms | 1,869 / 3,735 → 1,887 / 3,543 ms |

Medición alternada en Windows con Node 8.16.2. La referencia solo prueba las tres filas,
mientras que la versión actual comprueba el rectángulo. Sigue pendiente medir los
tiempos de presentación de la MGU y comprobar cómo se recoloca en movimiento.

### Recorte del terreno antes de enviarlo al Renderer

El recorte anterior filtraba cada tira por sus límites completos. Una malla grande podía asomar en
pantalla y enviar también todos sus triángulos exteriores. El grabador del mapa principal rechaza
un triángulo solo si sus tres vértices están fuera por el mismo lado del rectángulo, con un píxel
de margen. Conserva el orden, la geometría y los colores de los triángulos restantes. Se utiliza
el comando TRIS existente y se protege el recorte real del Renderer.

Comparación alternada con la 0.2.83 en PC y Node 8.16.2. Nueve escenas locales a zoom 12,5–18,2,
140 poses por escena. En dos fotogramas por escena se comparó el rasterizado dentro del panel:
18 comparaciones sin diferencias de píxeles. La regresión incluye un triángulo que cruza el panel
cuyos tres vértices están fuera y tiras que rebasan cada lado.

| Escena | Palabras del cuadro antes → después | p95 de generación en PC antes → después |
| --- | ---: | ---: |
| Alicante, cerca | 12.621 → 11.622 | 5,27 → 5,09 ms |
| Salinas, costa | 1.012 → 616 | 1,34 → 1,21 ms |
| Lorca, cerca | 1.504 → 1.243 | 1,86 → 2,07 ms |
| Ondara | 42.618 → 41.358 | 28,29 → 21,95 ms |
| Lorca, 3D | 97.088 → 96.332 | 39,33 → 38,05 ms |
| València | 79.519 → 75.334 | 14,21 → 14,03 ms |
| València, cerca | 4.419 → 4.221 | 1,49 → 1,67 ms |
| Dénia, costa | 25.113 → 21.675 | 2,55 → 2,25 ms |
| Lorca, lejos | 34.910 → 34.064 | 3,07 → 3,36 ms |

Las palabras corresponden al fotograma 85 del recorrido de cada escena. La reducción del tamaño
se comprobó en las nueve muestras. Los tiempos de generación variaron por escena. Queda medir
el transporte y la cadencia de presentación en la MGU.

### Reutilización de coordenadas del terreno

En un replay de terreno real, el muestreo V8 de Node 8.16.2
situó la transformación a coordenadas de cámara y la proyección
en pantalla entre las funciones más frecuentes. Cada tira
creaba dos listas de coordenadas y recorría los puntos proyectados
para comprobar sus límites.

El mapa principal utiliza un par de coordenadas de cámara y
reutiliza las coordenadas de pantalla de una tira a la siguiente.
Calcula el descarte por lados en la misma pasada. El cruce del
plano cercano conserva el recorte exacto. La regresión incluye
una tira corta después de una larga, un triángulo que cruza
ese plano y otro completamente fuera. El búfer pertenece a una
instancia de mapa y crece con la tira más larga que proyecta.
La tira más larga recibida en las cuatro escenas tenía
101 vértices.

El replay compara `179f1ca` con la versión final usando el
lector BMW, la misma selección de teselas y Node 8.16.2. Combina
giro de hasta 48°, desplazamientos de hasta 26 y 35 píxeles
y una variación de 0,16 niveles de zoom. Se alterna el orden
de ejecución. De 400 fotogramas por escena, se midieron 320
después del calentamiento. Las 1.600 secuencias de órdenes
coincidieron palabra a palabra.

| Escena | p50 antes → después (ms) | p95 antes → después (ms) |
| --- | ---: | ---: |
| Palma | 10,39 → 8,84 | 18,19 → 15,44 |
| Sierra Espuña | 1,79 → 1,55 | 4,03 → 3,32 |
| Mar Menor | 6,27 → 5,27 | 14,86 → 13,89 |
| Benimaclet | 0,82 → 0,80 | 1,22 → 1,22 |

Se mide la preparación de órdenes en PC con teselas en memoria.
Palma recibió 35.999 vértices de terreno. Queda medir el
transporte, el tiempo de GPU y la presentación en la MGU.

### Estabilidad de rótulos al cruzar el umbral de zoom

El navegador principal descartaba los rótulos en el mismo nivel en el que los admitía.
La petición de nombres completos también pasaba a solo escudos al bajar de zoom 14,6.
Al oscilar el zoom, un rótulo legible podía perder su posición aunque la calle siguiera visible.

Se conserva el umbral de admisión por categoría. Un rótulo ya colocado puede seguir
hasta 0,18 niveles de zoom más allá del umbral si pasa las mismas pruebas de espacio y
colisión. La opacidad varía con la escala en una banda de 0,36 niveles. Se aplica a nombres
de vías, escudos, localidades, superficies y nombres de POI que tienen marcador visible.
El lector pide los datos hasta el extremo de la banda y el resto de la interfaz sigue
dibujándose con opacidad completa. No se utilizan temporizadores adicionales.

Comparación alternada con la 0.2.84 en PC y Node 24.12.0. Se mantuvieron la posición y
la muestra BMW de cada localidad. Se hicieron 180 poses por localidad con la misma
oscilación de zoom entre 16,51 y 16,69. Se cuentan entradas y salidas de rótulos de
calles locales entre fotogramas, además del coste de preparar todos los rótulos.

| Escena | Entradas y salidas antes → después | p95 de generación de rótulos antes → después |
| --- | ---: | ---: |
| Lorca | 97 → 61 | 5,03 → 4,83 ms |
| Dénia | 216 → 144 | 2,68 → 2,77 ms |
| València | 24 → 0 | 0,98 → 1,00 ms |

La captura emparejada de València muestra que Calle Avellanas y Calle Mar conservan su
posición y se atenúan a 16,51, mientras Plaza Tetuán y Calle de la Paz mantienen la
lectura. Dos regresiones reproducen la pérdida del rótulo y el cambio prematuro de
consulta. Se verificaron con Node 8.16.2 la sintaxis y la carga de los módulos instalados.
Falta comprobar cadencia y legibilidad en el i4 cuando cambia el zoom en marcha, y
medir las sustituciones que aún provoca el espacio disponible.

### Reutilización de la colocación y las medidas de los rótulos

Cada fotograma del panel volvía a medir textos, proyectar líneas y buscar espacio incluso
cuando el mapa estaba quieto. El colocador conserva únicamente el último resultado, con
posición, escala, orientación, perspectiva y área de dibujo exactas. Se vuelve a calcular
si cambian los nombres, la geometría de guiado o las obstrucciones del panel. Cambiar a modo
nocturno aplica los colores del tema al dibujar, con las mismas posiciones si los datos
geométricos siguen vigentes. Al ocultar o cerrar el mapa se descarta la caché.

Con la cámara en movimiento se vuelven a proyectar los puntos. El ancho de cada nombre de
calle se conserva por objeto cartográfico, texto, tamaño y escala tipográfica en una caché
de referencias débiles. La caché de imágenes conserva todos los rótulos girados que usa
el fotograma actual y conserva hasta 32 entradas cuando dejan de estar en pantalla.

Replay en Windows con Node 8.16.2. Se comparó el commit 0b23dde con el cambio, alternando
el orden de las dos ejecuciones en cada pose. Se usaron 150 poses por localidad y variante:
cámara quieta y giro con avance, ambos con cambio de día a noche a mitad del recorrido.
Los tiempos corresponden solo a preparar y emitir los rótulos en el PC.

| Escena | p95 en reposo antes → después | p95 con movimiento antes → después | Medidas de texto en movimiento antes → después |
| --- | ---: | ---: | ---: |
| Lorca | 4,74 → 0,17 ms | 6,89 → 5,28 ms | 31.050 → 356 |
| Dénia | 3,51 → 0,20 ms | 6,98 → 5,07 ms | 23.803 → 261 |
| València | 5,82 → 0,33 ms | 3,32 → 3,79 ms | 19.200 → 724 |

La mediana con movimiento bajó de 2,14 a 1,65 ms en Lorca, de 2,11 a 1,71 ms en Dénia y
de 1,70 a 1,47 ms en València. En reposo las proyecciones de rótulos bajaron de 445.897 a
2.920. Los 24 fotogramas de control coincidieron píxel por píxel. También se inspeccionó
la comparación diurna y nocturna de València. La regresión de imágenes fuerza más de 32
rótulos girados en un fotograma y comprueba su liberación.

Queda medir CPU, composición y cadencia en el i4. La escena de València mostró un p95 algo
mayor durante el movimiento en el PC, aunque bajaron las medidas de texto y la mediana.

### Reutilización de la selección de teselas

La revisión de cobertura cada 250 ms regeneraba la lista de identificadores
cuando cambiaba la cámara. Incluso con los mismos identificadores en el
mismo orden, el cargador interpretaba la nueva lista como otra selección.
Volvía a agrupar terreno y vías, a unir tramos con nombres y a buscar la
superficie asociada con cada lugar. El navegador principal conserva la
lista cuando el contenido y el orden coinciden. El cargador conserva sus
reglas de revisión y las respuestas nuevas siguen invalidando la caché.

Se repitieron 161 poses por lugar con Node 8.16.2 en Windows y la misma
secuencia de respuestas del lector BMW para ambas variantes. Se midieron
140 poses, con pasos de 42 ms en el reloj del mapa. La preparación de
rótulos de esta tabla reúne la consulta de nombres de lugares y calles,
sin incluir la tipografía, su proyección ni su colocación en pantalla.

| Vista | Reagrupaciones de nombres de lugares | Rótulos p95 antes → ahora (ms) | Mapa y rótulos p95 antes → ahora (ms) |
| --- | ---: | ---: | ---: |
| Santa Cruz 2D | 23 → 3 | 5,24 → 0,11 | 14,23 → 11,86 |
| Alicante 3D | 23 → 3 | 5,57 → 0,13 | 16,30 → 14,02 |
| València 3D | 23 → 5 | 8,28 → 0,28 | 24,42 → 20,65 |
| València 2D cercana | 23 → 0 | 4,78 → 0,09 | 11,12 → 6,32 |
| Benimaclet con inclinación alta | 24 → 22 | 7,29 → 7,65 | 20,19 → 19,10 |
| Lorca 3D | 23 → 7 | 3,33 → 0,15 | 9,94 → 10,85 |

En las 966 poses coincidieron las órdenes de la geometría y las consultas
al lector. Se compararon nombres, posición y geometría cada diez poses.
La regresión comprobó la reutilización durante un movimiento corto y que
al entrar en otra zona se piden sus teselas y se muestran sus calles.
En Benimaclet siguió cambiando la selección con frecuencia. En Lorca
el máximo de preparación de rótulos pasó de 5,81 a 9,59 ms. Quedan por
comprobar la cadencia y los picos del conjunto en la MGU.

### Prioridad de lectura y estabilidad de los rótulos

En Benimaclet, con la cámara inclinada a 71°, la muestra de movimiento produjo
26 órdenes diferentes para cuatro conjuntos de teselas. En 21 transiciones
cambió el orden sin cambiar la cobertura. Usar ese orden para buscar y unir
nombres invalidaba la caché incluso con la misma cartografía disponible.
El mapa principal mantiene la selección de los rótulos hasta que cambian sus
teselas, y conserva la prioridad por cercanía para las consultas y el dibujo
del terreno. Las revisiones cartográficas siguen invalidando la caché.

En Windows con Node 8.16.2 se repitieron 161 poses por escena y se midieron
140 de cada una. Se comparó con el commit b9632e6 usando una secuencia común
de respuestas del lector. La preparación geográfica incluye la unión de
tramos y la búsqueda de superficies. La medida del cuadro local añade
proyección, geometría, colocación y grabación de rótulos.

| Vista | Reagrupaciones de nombres antes → ahora | Preparación geográfica p95 (ms) | Cuadro local p95 (ms) |
| --- | ---: | ---: | ---: |
| Santa Cruz 2D | 3 → 0 | 0,21 → 0,19 | 22,84 → 21,81 |
| Alicante 3D | 3 → 0 | 0,19 → 0,16 | 23,11 → 21,92 |
| València 3D | 5 → 1 | 0,25 → 0,20 | 27,75 → 26,04 |
| València 2D cercana | 0 → 0 | 0,16 → 0,13 | 8,79 → 8,68 |
| Benimaclet con inclinación alta | 20 → 3 | 6,92 → 0,20 | 21,93 → 18,93 |
| Lorca 3D | 7 → 1 | 0,86 → 0,18 | 11,49 → 10,69 |

Coincidieron las consultas, las órdenes de geometría, los textos colocados,
sus posiciones y su giro en las 966 poses. La comparación de Benimaclet
conservó los 531.456 píxeles de la zona rasterizada. En València 3D se
observó un máximo aislado de 112,35 ms con la variante nueva. En una
repetición el máximo fue de 39,38 → 42,75 ms y el p95 de 25,64 → 25,92 ms.
El coste de transporte y presentación, la presión de memoria y los picos
reales quedan por medir en la unidad.

### Huellas de edificios BMD en el centro de València

Con la cámara en 39,4754 N y 0,3743 O, zoom 17,2 y giro 13°, seis de dieciocho sectores
de la pantalla no tenían un segmento de calle. Coincidieron los recuentos del BMD
decodificado, de la respuesta IPC y de las teselas seleccionadas. La tesela de nivel
11 139982151 tenía 8.355 vías. La tesela de nivel 9 33914708 aporta vías principales
fuera de esos seis sectores. Queda localizar otra fuente BMW de ejes viales para esa zona.

Las doce teselas de nivel 15 de la ventana constan en NHE19EI9, Europe JOY 2026-4.
Su cabecera 0x92 carece del grupo de líneas 0x20. Contienen un grupo de superficies
0x40 con clase 0x01, un directorio compacto 0x08 y atributos 0x01. No se asigna
altura a las superficies por esos campos. REA confirmó la identidad de libnav_ndslib.so
y devolvió provider_unavailable al intentar decompilar el ELF en Windows.
La clasificación procede de los BLOB y del cotejo espacial, sin derivar el estilo
ni el significado de una mera coincidencia de nombres.

En un rectángulo de unos 560 × 470 m se cruzaron 2.712 triángulos BMW con la referencia.
Las huellas cubren el 62,4 % de la superficie y el 94,0 % de 14,2 km de líneas municipales
de edificio de la muestra cae a menos de 3 m de su borde. Solo el 3,2 % de 11,2 km de ejes
de calle queda dentro de las superficies. Las líneas municipales sirven solo como
referencia y no forman parte del mapa instalado.
[Fachadas de València](https://geoportal.valencia.es/server/rest/services/OPENDATA/UrbanismoEInfraestructuras/MapServer/112) ·
[Ejes de calle de València](https://opendata.vlci.valencia.es/es/dataset/eixos-de-carrer-ejes-de-calle).

En producción el auxiliar añade las huellas solo a las teselas del mapa principal de
nivel 15. Da prioridad al terreno y a las capas opcionales ya existentes dentro del
mismo presupuesto. Una respuesta posterior añade las huellas que faltaban a su tesela
sin retirar el terreno acumulado. Las huellas se dibujan con sus propios tonos de día y
noche, con un fundido al acercar y por debajo de las vías y de las mallas con altura real.
La proyección usa buffers reutilizables y recorte temprano de tiras fuera de pantalla.

Replay local con Node 8.16.2, 100 poses por escenario y lectura de los mismos miembros
en las dos variantes, con 0.2.84 como referencia. Las palabras corresponden solo a
la geometría central, no al fotograma completo ni al tráfico IPC total.

| Escena | p95 de dibujo antes → después en PC | Mediana de palabras de órdenes antes → después |
| --- | ---: | ---: |
| València 3D, zoom 17,2 | 9,21 → 14,81 ms | 25.893 → 91.353 |
| València 2D, zoom 18,2 | 2,58 → 3,45 ms | 1.498 → 10.772 |
| València 3D, zoom 19,1 | 3,96 → 5,82 ms | 1.158 → 13.032 |
| Lorca 3D | 8,70 → 8,97 ms | 21.234 → 21.817 |
| Dénia 3D | 3,02 → 2,77 ms | 11.394 → 11.394 |

Se inspeccionaron comparaciones diurna y nocturna de València en perspectiva y en planta.
La vista recupera manzanas con geometría BMW; falta recuperar los ejes etiquetables de
las calles que siguen ausentes. En la MGU queda comprobar coste del dibujo y del
transporte de órdenes, cadencia de presentación y cobertura con el mapa instalado.

### Prioridad de modelos con altura real

En la muestra BMW se leyeron 95 hojas LME con 58.181 caras y una
malla de ciudad MCE con 2.744 caras en Praga. El lector antes tomaba
las primeras referencias del árbol espacial que caían en la ventana
de teselas. Esa ventana incluye precarga y se amplía con la inclinación.
En varios encuadres de València, las referencias fuera de pantalla
agotaban el cupo antes de consultar los modelos visibles.

El navegador principal pasa la cámara de dibujo en la petición de
modelos que ya hacía. El auxiliar proyecta los límites de cada hoja,
incluida su altura, y da prioridad a las que intersectan el panel.
Dentro de ese grupo ordena por cercanía al anclaje de cámara. Una
hoja que atraviesa el plano cercano se conserva como posible. No
cambian los periodos de lectura, el límite de ocho referencias por
miembro ni los máximos de 4.400 caras y 7.200 vértices. La prioridad
se actualiza al consultar. Las huellas procedentes de BMD siguen
ocupando la planta cuando falta una malla real.

| Escena del lector de producción | Mallas visibles antes → ahora | Caras visibles antes → ahora |
| --- | ---: | ---: |
| València, avenida del Puerto | 0 → 6 | 0 → 2.801 |
| València, Jardín del Turia | 0 → 6 | 0 → 2.543 |
| València, centro | 0 → 5 | 0 → 2.767 |
| Lorca | 2 → 2 | 944 → 944 |
| València, planta | 4 → 5 | 409 → 896 |

En las cinco consultas comparadas coincidieron las teselas de base.
El barrido aislado de hojas y presupuestos de la muestra LME incluyó
4.560 cámaras. El orden por proyección recuperó grupos visibles en
641 y eligió menos grupos en 37. El presupuesto sigue obligando a
elegir entre mallas del mismo entorno.

El grabador agrupa las caras en el comando de triángulos ya existente
y reutiliza los colores por sombra y tema. Se compararon 650 poses
con la misma selección de mallas y el orden, las coordenadas y los
colores coincidieron en todas. También coincidió el rasterizado de la
avenida del Puerto. Para el Jardín del Turia, la mediana de palabras
de dibujo de edificios bajó de 26.103 a 21.359 y el p95 de generación
del lote de 14,96 a 8,13 ms en PC con Node 8.16.2. En planta el p95
fue de 7,89 → 7,97 ms. La comparación solo mide los modelos y excluye
el envío y la presentación en la unidad. Falta observar la cobertura
sobre el producto del i4 y el cambio de prioridad en movimiento.

### Renovación de modelos al girar dentro de las mismas teselas

La ventana de teselas base conservaba la misma clave al girar, aunque
el orden de modelos visibles cambiase. En un barrido de vistas de la
muestra BMW, 728 giros sobre ventanas con presión de presupuesto
mantuvieron las mismas teselas. Volver a ordenar las hojas incorporó
mallas visibles en 119 de esos giros en el ensayo aislado.

El mapa principal pide una renovación de los modelos cuando cambia la
vista de forma apreciable y la selección anterior alcanzó un límite
del lector. Se detectan giros de 15 grados, cambios de inclinación de
8 grados, cambios de zoom de 0,4 niveles y desplazamientos de cámara
de 96 píxeles lógicos. Los cambios de modo o de encuadre también
actualizan la referencia. Hay como máximo una petición opcional en
curso y un intervalo mínimo de 800 ms entre peticiones. El mismo
encuadre fallido no se reintenta en bucle.

El lector trata los modelos por separado, con prioridad para la
lectura de la base. La respuesta se acepta solo con el catálogo, la
ventana y la vista vigentes. Se conserva la selección anterior durante
la espera o si la lectura es parcial. Si no cambia el conjunto de
mallas, se conserva su identidad gráfica. Su revisión no invalida las
calles, superficies ni nombres asociados a la selección geográfica.

| Giro de cámara en la cartografía BMW local | Modelos visibles antes → ahora | Caras visibles antes → ahora | Tiempo del auxiliar en PC |
| --- | ---: | ---: | ---: |
| Palau de la Música, 25° | 3 → 4 | 1.754 → 2.177 | 175–328 ms |
| Estació del Nord, 35° | 3 → 5 | 1.634 → 2.130 | 102–139 ms |

Ambas pruebas usaron el lector de producción y la misma vista final.
Hubo una petición de modelos por giro y la base no se volvió a leer.
La captura del Palau conserva el callejero y el encuadre en ambos temas.
Las regresiones comprueban respuestas obsoletas, igualdad de selección,
fallo de lectura y prioridad de una nueva ventana de base. Falta medir
cadencia y carga durante giros en el i4.

### Reutilización de mallas al renovar la vista

Cuando un giro cambia solo parte de la selección, el cliente compara
cada paquete compacto con los de la última selección válida. Una
coincidencia exacta conserva el objeto preparado y consume el mismo
presupuesto de puntos y caras que una malla recién decodificada.
La caché solo cubre la selección vigente. Se confirma la nueva
selección cuando todo el lote pasa las comprobaciones. Una respuesta
con bytes inválidos o que excede el presupuesto no invalida lo que
ya está dibujado.

La firma que envía el lector puede cambiar aunque los paquetes
efectivos sean iguales. Si el orden y las mallas coinciden, el mapa
conserva también la grabación de la cámara vigente. El ensayo
comprueba que una segunda respuesta no proyecta triángulos ni cambia
una palabra del fotograma.

Se usaron ventanas fijas del miembro BMW LME19EI9 y la selección
del lector de producción antes y después de girar. Las mallas
reutilizadas conservaron exactamente las órdenes de coordenadas,
profundidad y color en 2D y 3D, con los temas diurno y nocturno.

| Vista | Mallas antes del giro → tras el giro | Mallas reutilizadas | Vértices que se conservan | p50 de decodificación, ms | p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Palau, 25° | 5 → 6 | 3 | 1.521 | 4,91 → 1,95 | 69,22 → 11,98 |
| Estació del Nord, 35° | 6 → 5 | 4 | 1.884 | 4,45 → 0,96 | 26,75 → 11,18 |
| Centro de València, 32° | 6 → 5 | 4 | 1.870 | 5,18 → 1,23 | 40,91 → 18,07 |

Medición en PC con Node 8.16.2. Se alternaron las dos selecciones
200 veces por variante después del calentamiento. Los tiempos
reflejan decodificación, con dispersión en el sistema Windows.
La lectura del auxiliar y la presentación en la MGU requieren
mediciones independientes.

### Fundido de las mallas al renovar la vista

La selección de edificios BMW se podía sustituir de golpe tras recibir
una respuesta durante un giro. La identidad recuperada de cada paquete
permite conservar su opacidad si está en las dos selecciones.

Las mallas que salen pierden opacidad durante 120 ms. Cuando llegan a
cero, se cambia al conjunto validado y las figuras nuevas ganan
opacidad en otros 120 ms. Si solo cambia uno de los lados, se usa una
fase. Así se mantiene el orden de profundidad habitual y el máximo de
caras de una sola selección en el Renderer. Una respuesta adicional
vigente queda disponible para la siguiente transición. Sigue vigente
el fundido al cruzar el umbral de zoom.

En un encuadre fijo, la grabación de la fase actual se conserva. Los
fotogramas intermedios actualizan los bytes de opacidad de las tres
esquinas de las caras afectadas. Las coordenadas, la profundidad y los
colores de las otras caras se mantienen. La selección final vuelve a
la opacidad completa sin volver a proyectarla.

En un replay de Node 8.16.2 con selecciones del lector BMW real,
se mantuvo fija la cámara intermedia de cada giro y se cotejaron
cinco instantes con la sustitución inmediata. La imagen final usa
exactamente las mismas órdenes. En los instantes de 60, 180 y
240 ms se reutilizaron los triángulos ya proyectados.

| Vista | Mallas comunes | Caras de salida afectadas / visibles | Caras de entrada afectadas / visibles |
| --- | ---: | ---: | ---: |
| Palau de la Música | 3 | 147 / 1.658 | 524 / 2.035 |
| Estació del Nord | 4 | 262 / 2.487 | 444 / 2.669 |

La comparación `fundido-renovacion-mallas-palau.png` usa terreno
y mallas BMW fijos. Queda verificar la transición y la cadencia
del Renderer con el i4 en uso.

### Preparación de las mallas en el auxiliar

En el primer dibujo de una selección de edificios, la interfaz
convertía los vértices BMW a Mercator y calculaba luces y normales.
Las mallas de la avenida del Puerto contenían 4.502 vértices con
coordenadas XYZ repetidas dentro de la misma malla. Esos vértices
también se proyectaban en cada fotograma.

El auxiliar prepara las mallas una vez por selección, unifica los
vértices XYZ idénticos dentro de cada malla y conserva el orden de
las caras. Envía coordenadas Mercator de doble precisión, altura
relativa en centímetros, índices, iluminación y clasificación de
cubierta. El mapa principal valida el tamaño, índices y valores antes
de sustituir la selección visible. Un paquete malformado conserva las
mallas anteriores. El formato compacto se utiliza cuando el cliente lo
anuncia y se mantiene la lectura de las respuestas antiguas. Si el
auxiliar vuelve a elegir exactamente la misma selección, confirma la
firma y el cliente conserva las mallas que ya preparó.

| Vista | Vértices antes → ahora | Bytes de la selección antes → ahora | Recepción y preparación p95 (ms) | Proyección y dibujo p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| València, avenida del Puerto | 7.080 → 2.578 | 226.324 → 143.595 | 13,43 → 4,56 | 12,54 → 6,23 |
| València, Jardín del Turia | 7.080 → 2.578 | 226.324 → 143.595 | 13,82 → 4,86 | 10,33 → 7,57 |
| València, centro | 7.141 → 2.376 | 235.716 → 150.967 | 16,66 → 6,70 | 15,02 → 7,05 |
| Lorca | 2.000 → 923 | 65.510 → 45.647 | 2,13 → 1,19 | 1,81 → 1,21 |
| València, planta | 5.758 → 2.074 | 195.868 → 135.415 | 11,07 → 4,10 | 5,89 → 2,07 |

Prueba en PC con los dos procesos de lectura de producción y Node
8.16.2. Coincidieron los comandos de las mallas en 650 poses, en planta
y perspectiva, con los dos temas. También coincidió el mapa base de
las cinco vistas al reproducir las mismas teselas y los modelos,
excluyendo de ambas variantes la entrega tardía del callejero
complementario. El acuse de selección idéntica ocupó 434 bytes
incluyendo su envoltorio JSON.

La recepción y preparación mide el parseo local del mensaje y la
obtención de las mallas. La columna de dibujo mide la grabación de
órdenes, sin presentar el fotograma. Hubo máximos aislados de 58,72
y 76,36 ms en el centro de València antes y después. Los tiempos
observados del auxiliar incluyen lectura y codificación y variaron
entre escenas. Queda medir la llegada de los modelos y la cadencia
de presentación en la unidad.

### Carga y continuidad del relieve

El mapa principal calculaba las normales durante el primer dibujo de
cada respuesta DTM. Los cambios de nombres o de puntos de interés podían
volver a enviar la misma geometría. Ahora el auxiliar calcula la luz una
vez para la selección. Los vértices XYZ coincidentes acumulan las
normales de todas las teselas seleccionadas antes del empaquetado. El
paquete contiene coordenadas BMW enteras, contraste de doble precisión
e índices de caras. La selección conserva su límite de 24 teselas y
6.000 caras.

El cliente anuncia el producto y la firma de la selección que tiene
disponible. Cuando coinciden, el auxiliar omite la geometría. Una
lectura incompleta o un paquete corrupto del mismo producto conserva
las mallas válidas y acorta el plazo de renovación a cinco segundos.
El cambio de producto descarta la caché anterior.

| Vista BMW | Teselas | Bytes de relieve antes → ahora | Recepción y preparación p95 antes → ahora |
| --- | ---: | ---: | ---: |
| Sierra Espuña | 9 | 45.638 → 35.276 | 14,76 → 2,75 ms |
| Teide | 24 | 77.168 → 61.437 | 9,46 → 2,32 ms |
| València | 9 | 12.244 → 10.844 | 2,03 → 0,18 ms |
| Sierra de Guadarrama | 24 | 119.452 → 91.113 | 15,48 → 2,19 ms |
| Benidorm | 9 | 30.879 → 25.732 | 5,15 → 0,63 ms |

Prueba en Windows con Node 8.16.2, las dos versiones del productor
del mapa y el mismo lector NDS sobre archivos BMW. Se alternaron las
variantes durante 145 fotogramas por vista, con 25 de calentamiento.
La medición incluye el parseo JSON y la preparación en el cliente.
Se comprobaron los índices, las coordenadas y el sombreado por
vértice, y coincidieron todos los comandos de los 725 fotogramas
con cámara y tema variables. La vista de València conservó su
relieve por debajo del umbral de sombreado. En las cinco vistas
la consulta de nombres posterior conservó la misma selección
y el auxiliar omitió el paquete. Quedan la latencia completa y
la cadencia real al cambiar de zona en la MGU.

### Huellas de edificios comerciales

Se aislaron 29 superficies de la clase `0x05` en el BMD de nivel 15 de la muestra NHE19.
El 93,4 % de su área cae en recintos BMW `0x06` de nivel 13. Las huellas coinciden con
Bonaire, Nuevo Centro, Nueva Condomina y Thader. Dentro de los polígonos y en sus accesos
se comprobaron POI BMW con nombres de los centros o de sus locales. Una de las dos huellas
exteriores tiene un supermercado en el límite. La clasificación de los edificios ordinarios
sigue usando la geometría `0x01` y la altura de los modelos BMW cuando está disponible.
[Plano de Bonaire](https://bonaire.es/wp-content/uploads/2025/06/BO_Guia-Usuario-2025.pdf#page=5).
[Inventario de centros comerciales de Murcia](https://itrem.carm.es/es/centros_comerciales/).

Las huellas comerciales entran después de las huellas ordinarias en el presupuesto de
geometría. Al recibir una clase que faltaba, el cliente la añade a la tesela conservando
las huellas que ya tenía. En planta y en perspectiva se dibujan en el suelo, bajo las vías,
con opacidad gradual desde zoom 16,25.

Se compararon cuatro escenas con el commit 1eb5ef6, dos en planta y dos en perspectiva.
En Bonaire se recibieron 38 tiras comerciales que antes se omitían. En Nuevo Centro
llegaron 12 tiras junto con las mismas 3.237 tiras ordinarias. En el replay con 90 fotogramas
por escena, el p95 de generación en Node 8.16.2 pasó de 2,57 a 4,03 ms en Bonaire y de
9,54 a 9,33 ms en Nuevo Centro. Las palabras de órdenes pasaron de 8.624 a 9.845 y de
42.200 a 42.728, respectivamente. Son medidas de generación de órdenes en PC.
Queda verificar cobertura y cadencia en el i4.

### Reutilización de la proyección de huellas

En la ventana densa de Santa Cruz, 20.681 referencias de las tiras candidatas
corresponden a 10.238 posiciones distintas contando por tesela y clase. El
cliente comparte los vértices BMW idénticos al decodificar cada entrega de
huellas al navegador principal. La proyección y el código de recorte se
reutilizan dentro del fotograma y caducan al cambiar de cámara. Los buffers
se liberan con la tesela. El recorte de las tiras que atraviesan el plano
cercano sigue el mismo recorrido geométrico.

Se comparó con el commit 42cfbfa en Windows y Node 8.16.2. Los dos clientes
recibieron la misma secuencia del lector BMW. Se midieron 120 poses después
de 15 de calentamiento en cada vista y se alternó el orden de las variantes.

| Vista | Huellas p50 antes → ahora (ms) | Huellas p95 antes → ahora (ms) | Huellas máximo antes → ahora (ms) | Mapa completo p95 antes → ahora (ms) |
| --- | ---: | ---: | ---: | ---: |
| Santa Cruz 2D | 10,50 → 7,38 | 12,07 → 9,77 | 13,59 → 12,76 | 15,25 → 13,16 |
| Alicante 3D | 13,25 → 8,52 | 16,43 → 10,28 | 18,71 → 12,20 | 22,04 → 15,98 |
| València 3D | 6,87 → 4,71 | 9,22 → 6,58 | 21,54 → 13,38 | 15,21 → 12,73 |
| València 2D cercana | 1,55 → 1,11 | 2,12 → 1,47 | 13,41 → 2,92 | 3,81 → 2,94 |
| Bonaire 2D | 0,13 → 0,12 | 0,25 → 0,21 | 1,08 → 0,44 | 2,02 → 1,84 |
| Benimaclet 3D alto | 0,33 → 0,31 | 1,30 → 0,84 | 2,96 → 2,42 | 11,75 → 8,80 |
| Baladrar sin huellas | 0,03 → 0,03 | 0,06 → 0,06 | 0,09 → 0,09 | 4,17 → 4,29 |

Los 945 fotogramas generaron las mismas órdenes y coordenadas. Dos encuadres
densos se rasterizaron además en ambos temas con igualdad píxel a píxel. Las
regresiones comprueban la rotación con los vértices reutilizados y la llegada
tardía de huellas comerciales. La medición excluye rasterizado, transporte
y presentación. Quedan por medir en el i4 la memoria residente, el coste al
cambiar de tesela y la cadencia de presentación.

### Puntos de interés de recintos comerciales

En el miembro NHE19EI9 comprobado hay 1.343 registros de la categoría 17020. El nombre y el
icono de categoría por sí solos incluyen tiendas, recintos y entradas. Los 49 registros que
actúan como padre en `poiRelationTable` con tipo 0 incluyen Bonaire, Nuevo Centro,
Nueva Condomina, Thader, Portal la Marina y la Galería Jorge Juan. Las entradas de Bonaire
y Nueva Condomina pertenecen a los registros principales. También se observó algún mercado
y grandes superficies, por lo que la ficha usa «Recinto comercial».
[Bonaire](https://bonaire.es/como-llegar/).
[Nueva Condomina](https://itrem.carm.es/es/centro_comercial/parque-comercial-nueva-condomina-1378/).
[Thader](https://itrem.carm.es/es/centro_comercial/parque-comercial-thader-1374/).

El lector emite hasta ocho padres sin dependencia de tipo 0 por tesela de nivel 13,
con presupuesto independiente de los 128 POI que ya admitía. Si falta la tabla de relaciones,
conserva la consulta original. Los alias de igual nombre normalizado y a 100 m o menos se
agrupan antes de enviar el resultado al mapa. La Galería Jorge Juan pasa de dos registros
principales en la lectura a un punto visible. La normalización sirve para comparar nombres,
que se muestran y se abren con sus datos de BMW.

El icono y su nombre usan las reglas existentes de densidad y filtros de POI. Si el centro
coincide en pantalla con un cargador u otro marcador, el icono puede ocupar una posición
lateral con una línea hasta su anclaje real. Los nombres pueden quedar debajo, arriba o al
lado según el espacio disponible. Se comprobó el punto de Bonaire en planta de día y noche,
Nueva Condomina en perspectiva, la Galería Jorge Juan y la apertura táctil de la ficha de
Bonaire. En la vista comprobada de Bonaire se conservan los mismos tres cargadores y tres
aparcamientos visibles.

El binario x86-64 final se compiló con Clang 19.0.1 y avisos como errores para el lector.
Intérprete `/lib/ld-linux-x86-64.so.2`, dependencias `libc.so.6` y `libm.so.6`,
símbolos hasta GLIBC_2.14. SHA-256
`1cbe89d6c228573c2a63263ba5c3dffd8376bf4f8bf7e3cec2108f285c1962b1`.
Se ejecutó bajo QEMU Linux con las tres teselas reales de Bonaire, Nuevo Centro y Nueva
Condomina. Una tesela sintética saturada conserva 128 puntos generales y hasta ocho recintos.
El miembro de prueba sin tabla de relaciones conserva sus 128 puntos generales.

En 40 aperturas alternadas del lector de PC por escenario, la mediana de lectura
incluyendo arranque de proceso pasó de 21,3 a 22,2 ms en Bonaire y de 30,2 a 36,1 ms
en una ventana de 12 teselas de València. En esta última el p95 pasó de 50,5 a 74,6 ms.
La lectura se ejecuta en el auxiliar. Queda medir el coste y la cobertura en el i4.

#### Accesos con nombre propio

El registro `469817628` de Bonaire enlaza cinco accesos `17020`
identificados por «Puerta» o «Entrada». El mismo tipo de relación
enlaza tiendas y otros puntos del recinto. Se exige un nombre
explícito junto al vínculo al único recinto superior. Los sufijos
abreviados de Nueva Condomina y Nuevo Centro carecen de ese cotejo.
El plano del centro sirve para comprobar el entorno comercial. Los
nombres y las posiciones del mapa proceden de BMW.
[Plano de Bonaire](https://bonaire.es/wp-content/uploads/2025/06/BO_Guia-Usuario-2025.pdf#page=8).

`map-pois-with-commercial-accesses` añade hasta ocho accesos por tesela
al presupuesto separado de recintos. Los lectores anteriores conservan
las consultas de su versión. En las 363 celdas con registros `17020`
de NHE19EI9, se conservaron byte a byte los 7.416 registros anteriores,
con cinco nuevas entradas, todas del mismo recinto. El nuevo ELF
SHA-256 `835b56b7f3fa3ecde4bd8dcf849cb1e505ab91da5b9efc4e79b9dbb8668e54c7`
se compiló con el sysroot GLIBC 2.27 y `-Wall -Wextra -Werror`.
En QEMU Linux recuperó los cinco accesos y el titular de la muestra
BMW. El requisito máximo de símbolos del ELF sigue en GLIBC 2.14.

El titular conserva su escala. Los accesos entran con la transición
de zoom hasta 17,8 y compiten en el cupo de marcadores secundarios.
El nombre breve se usa en el mapa y la ficha conserva el texto BMW.
Si el titular queda fuera de pantalla, el acceso conserva su punto y
su ficha. El filtro «Compras» controla el recinto y sus accesos.

Con el lector de producción y las geometrías BMW se comprobaron cuatro
encuadres. En Bonaire a 16,7 se mantuvo el pin del centro. A 17,92 se
mostraron Puerta Norte, Entrada Norte y Puerta Sur junto al titular.
En perspectiva nocturna se seleccionó Entrada Este con el titular
fuera de pantalla, se abrió su ficha con el nombre completo y se
volvió al mapa. La panorámica de Bonaire y el control de Orriols
coincidieron píxel a píxel con la referencia. Pasaron 966 pruebas,
las seis regresiones relacionadas tras el último ajuste del rótulo y
la carga de los módulos cambiados con Node 8.16.2. Queda comprobar la
presentación, la selección y el coste de lectura en la MGU.

En 24 aperturas alternadas de cada consulta en Windows, la mediana
de la celda de Bonaire pasó de 95,3 a 104,6 ms y el p95 de 157,9 a
155,3 ms. En 12 celdas, mediana 67,4 → 65,7 ms y p95 118,4 → 98,1 ms.
Incluyen el arranque del auxiliar. La dispersión entre pasadas impide
atribuir una mejora global a la consulta nueva.

### Calles ausentes de la capa de dibujo en Ciutat Vella

En la vista de València a zoom 17,2, seis de los 18 sectores inspeccionados carecían de
ejes viales incluso al leer la geometría BMD antes de dibujarla. El nivel 9 devuelve vías
en sectores ya cubiertos y los niveles 13 y 15 de esta muestra aportan superficies,
edificios y algunas líneas de ferrocarril. La topología de guiado BMW sí tiene detalle
en la zona que queda vacía.

| Tesela de guiado de nivel 13 | Intersecciones | Enlaces base | Entradas de la paleta de atributos |
| --- | ---: | ---: | ---: |
| 629101684 | 2.870 | 4.032 | 47 |
| 629101685 | 3.019 | 4.336 | 61 |

En la ventana de Ciutat Vella hay 147 cruces en la topología. Las 108 coordenadas
distintas que publica el índice de cruces BMW para esa ventana coinciden bit a bit.
El barrido del miembro Europe JOY E19 leyó 9.861 teselas de nivel 13. De ellas,
8.591 contienen enlaces base, 893 contienen otros grupos y 377 están vacías.
También se comprobó el rechazo de cabeceras incompletas y desplazamientos inválidos.

El auxiliar de guiado contiene los puntos de forma. La reconstrucción aplica
la tabla de rangos de identificadores antes de asociarlos con cruces. En las
dos teselas de la escena quedan 8.214 tramos completos con extremos locales.
De ellos, 2.518 incorporan 5.512 puntos de forma. Otros 154 tramos requieren
resolver geometría o conexiones fuera de su tesela.

En una vista de diagnóstico con la misma ventana y escala, la geometría
de guiado dibuja la red de Ciutat Vella. El 94,0 % de los 11,18 km de ejes
municipales de referencia queda a menos de 6 m, frente al 10,9 % con las líneas
BMD. El 94,8 % de la longitud BMW reconstruida queda a esa distancia de los
ejes municipales. La imagen se compone exclusivamente con geometría BMW.
La referencia municipal se emplea para medir la cobertura.

Se procesaron los bloques auxiliares de las 9.861 teselas E19. El grupo
de geometría es legible en las 8.591 teselas con enlaces base. El cotejo
con BMD aceptó 3.009 tramos que comparten traza en València y encontró
coincidencia de clase en 3.008, aplicando los bits altos del atributo vial
de 17 bits. De los 74 tramos del cotejo con puente o túnel BMD, 73
comparten su marca de estructura en ambas fuentes. Las clases observadas
van de 2 a 6 y este cotejo se limita a ese rango.

Estado **integrado y validado visualmente en el simulador**. El navegador
principal muestra primero BMD y solicita en segundo plano hasta cuatro
teselas de guiado de nivel 13. El trabajador compara las trazas con BMD por
distancia, dirección y marca de estructura antes de enviarlas. Si una
tesela auxiliar no está disponible, el primer dibujo sigue usando BMD.
El mapa rechaza resultados de otra ventana o revisión.

Se inspeccionaron capturas 2D y 3D de día y de noche en València con los
mismos encuadres antes y después. Aparecen calles de Ciutat Vella y
trazados del jardín del Turia. Los nombres, los fragmentos de calles en el
límite de tesela y la densidad de los accesos menores se documentan más abajo.

| Vista en el PC, Node 8.16.2 | p50 sin → con callejero | p95 sin → con callejero | Mediana de palabras de órdenes |
| --- | ---: | ---: | ---: |
| València 3D, zoom 17,2 | 17,66 → 21,01 ms | 34,28 → 45,18 ms | 91.353 → 107.481 |
| València 2D, zoom 18,2 | 2,10 → 2,57 ms | 3,69 → 4,10 ms | 10.772 → 14.673 |
| València 3D, zoom 19,1 | 2,27 → 2,46 ms | 3,31 → 4,07 ms | 13.032 → 15.806 |
| Lorca 3D | 3,95 → 4,57 ms | 6,13 → 7,87 ms | 21.817 → 34.210 |
| Dénia 3D | 1,96 → 2,74 ms | 3,96 → 5,29 ms | 11.394 → 15.973 |

El replay usa 100 poses por vista en la misma máquina y con los mismos
datos. El ELF del lector consultó y transmitió las dos teselas reales en
Linux x86-64 bajo QEMU. La validación en la MGU sigue pendiente, en particular
el coste de dibujo en 3D y la continuidad visual al cambiar de tesela.
[Sonda local](tools/map-runtime/Inspect-NdsRouting.py) ·
[Detalle de la investigación](NAVEGACION-MGU21.md#red-de-guiado-bmw-y-calles-ausentes-en-el-dibujo).

### Rótulos BMW del callejero complementario

El lector difiere la resolución de los textos hasta después de entregar el
callejero. Selecciona hasta 72 referencias próximas de esa capa y reutiliza
el lector y la caché de nombres por miembro regional. En las dos teselas
reales se recuperaron referencias nominales para 2.655 de 3.955 tramos
completos al oeste y 2.167 de 4.259 al este, con 26 referencias de escudo
al este. Una referencia puede quedar sin texto si no se decodifica de
forma inequívoca. El mapa acepta los textos de su misma ventana y versión.

Las calles de Ciutat Vella incluyen enlaces cortos. Para elegir una posición
con espacio de lectura se encadenan enlaces del mismo nombre, clase y altura
cuando sus extremos coinciden y hay una única continuación. Los cruces, las
bifurcaciones y el orden visual de las líneas permanecen en la geometría
original. Se aplica el filtro existente de zoom y colisiones. En particular,
muchas calles del casco son de clase 6 o 7 y aparecen con su rótulo al llegar
a la escala de detalle de servicio.

| Captura en el PC, cámara y geometría fijas | Rótulos anteriores | Con nombres complementarios |
| --- | ---: | ---: |
| Ciutat Vella en planta, zoom 18,5 | 0 | 10 |
| Ciutat Vella en perspectiva, zoom 18,8 | 0 | 14 |
| València en perspectiva abierta, zoom 17,65 | 9 | 9 |
| Lorca en perspectiva, zoom 17,65 | 12 | 12 |
| Dénia en perspectiva, zoom 17,65 | 15 | 15 |

El replay de 100 fotogramas por modo midió solo la colocación y emisión
de rótulos en Node 8.16.2. En planta cercana y con movimiento, el p95
pasó de 0,30 a 4,41 ms, y en perspectiva cercana de 0,27 a 3,34 ms.
En la vista 3D abierta, que conserva los mismos rótulos, el p95 fue de
3,05 ms en la referencia y 2,88 ms con la nueva fuente. El máximo de la
muestra en planta cercana fue de 32,78 ms. Estas mediciones no incluyen
geometría, transporte ni presentación en la unidad.

Los dos encuadres cercanos se inspeccionaron de día y de noche. Las capturas
comparativas se guardaron fuera del repositorio. La referencia de cada par
usa el mismo dibujo de calles y desactiva únicamente los nombres adicionales.
El ELF x86-64 devolvió topología, geometría auxiliar y los nombres de las
dos teselas bajo QEMU Linux. SHA-256 del lector
`8c90ad7d50aff4fb3e4a1886b8f031cdd5d9a29384b29f601b10b620cc1d96d5`.
En la MGU faltan medir el coste y la estabilidad al atravesar una tesela.
[Formato y cotejo del índice de cruces](NAVEGACION-MGU21.md#nombres-y-escudos-de-los-enlaces-base).

### Continuidad en el borde de las teselas

Las dos teselas analizadas en València incorporan 167 y 171 fragmentos de
la capa de guiado BMW, con 380 y 448 vértices. En su frontera común se
encuentran 49 extremos distintos y hay coincidencia exacta en los 49.
No se añaden líneas entre extremos. Se utilizan los puntos de forma del
registro en la tesela que ocupa cada fragmento y se aplica la deduplicación
frente a BMD. La muestra mantiene la misma superficie y estilo.

En la captura de planta y perspectiva cercana, la calle que atraviesa la
frontera al oeste de Barón de Hervés recupera su tramo central. El trabajador
entregó 905 enlaces complementarios frente a 880 en planta y 1.245 frente a
1.206 en perspectiva, una vez eliminadas las líneas ya cubiertas por BMD. Las
capturas permanecen fuera del repositorio. La comprobación de continuidad
durante la carga de una ventana nueva en la MGU sigue pendiente.
[Formato de los fragmentos](NAVEGACION-MGU21.md#fragmentos-que-atraviesan-teselas).

### Nombres de la tesela propietaria

Las tres teselas comprobadas contienen 219 fragmentos cuyo enlace raíz
pertenece a otra tesela. Los 219 coinciden con la clase y el resto de los
24 bits de atributos del enlace seleccionado por el índice desde cero.
Con la pareja de Ciutat Vella se resolvieron 36 de 48 referencias de
fragmento a nombres o escudos. Tras resolver los identificadores y leer
los objetos reales quedan 29 textos distintos.

El auxiliar consulta solo los bloques de referencias de las cuatro teselas
propietarias más próximas que necesita rotular, con un máximo de 36 enlaces
externos candidatos por ventana. No vuelve a leer sus polilíneas. La caché
vive en el proceso auxiliar y conserva hasta ocho teselas por producto NDS.
En una lectura de los datos reales en Windows con Node 8.16.2 se midieron
62,93 ms en frío para resolver las referencias y 0,51 ms en la repetición
desde caché. Los tiempos excluyen la lectura de objetos de texto y el dibujo.

Se compararon cinco encuadres con idéntico callejero y cámara. En la
perspectiva cercana de Ciutat Vella se ve la calle Vergara en ambos temas.
La captura diurna mantiene 14 rótulos porque entra la calle Vergara y cede
otro candidato del mismo espacio. Los otros cuatro encuadres conservan los
rótulos visibles. Se comprobó el lector final en QEMU Linux y la regresión
del nombre que se coloca sobre dos fragmentos unidos. El resultado queda
pendiente de comprobar al pasar de tesela en la unidad. [Formato y límites](NAVEGACION-MGU21.md#fragmentos-que-atraviesan-teselas).

### Cartografía regional en itinerarios largos

El encuadre de itinerario con un área de 542 × 352 píxeles lógicos lleva
Madrid–Dénia y València–Murcia a zoom 7 y Dénia–Palma a zoom 8. La condición
anterior activaba el lector a partir de zoom 10 y dejaba vacío el
fondo. El lector local registra ahora BMD de nivel 7. El mapa principal
prioriza toda la ventana regional y utiliza datos de nivel 9 donde falta
cobertura. Se mantienen los límites del ajuste manual y el zoom máximo
de 19,2. El cuadro sigue con sus niveles propios.

Las pantallas de ensayo se produjeron con el tamaño real de la vista de
itinerario y los mismos extremos antes y después. Se usó un catálogo
de ensayo reconstruido a partir de identificadores del miembro BMW
E19 y se leyó la geometría del miembro original con el lector compilado
en Windows desde la misma fuente. La tabla cuenta registros recibidos
durante la lectura progresiva. Los extremos de ensayo solo definen la
cámara, de modo que estas capturas validan el mapa base.

| Encuadre | Zoom | Celdas BMW nivel 7 | Tramos y superficies recibidos | Respaldo nivel 9 |
| --- | ---: | ---: | ---: | ---: |
| València–Murcia | 7 | 14 | 1.121 y 1.342 | 0 celdas |
| Dénia–Palma | 8 | 12 | 1.121 y 1.306 | 1 celda con 28 tramos y 221 superficies |

Las máscaras regionales del miembro E19 solo identifican la tierra que
le pertenece. Al pintar de mar su complemento aparecían superficies
azules tierra adentro. En esta vista se deja neutro lo que carece de
máscara completa y se dibuja el agua acreditada por los datos BMW.
La regresión con una tesela hija duplicada y otra de respaldo verifica
que se pintan las dos vías esperadas y se conserva el fondo neutro.

Se ejecutó la suite de 926 pruebas con
`node --test --test-concurrency=1 --test-timeout=30000 --test-force-exit emulator/split/*.test.js`
y se comprobó sintaxis y carga de los módulos instalados modificados
en Node 8.16.2. `Build-NdsReader.ps1` compiló el lector Linux x86-64
con NDK 28.2.13676358 y avisos como errores. Se verificaron el
intérprete `/lib/ld-linux-x86-64.so.2` y los símbolos hasta GLIBC 2.14.
Fuente SHA-256 `8ab2e37cb860f8258feb33b5b9a976a1798f1629791b1238d411eefd44b6fbb5`.
Lector SHA-256 `5c7c32f053bd2e070e8c75c867ad07e96f2cfc928b08b8c69d8ecb94bc6126a1`.
El ELF se ejecutó en Linux x86-64 bajo QEMU. Leyó la entrada de índice
`7 / 8411125` del catálogo de ensayo y devolvió los 16.166 bytes del
BMD de esa tesela, conservados en un contenedor local ZV-zstd reducido.
En el i4 queda comprobar el catálogo activo y la continuidad al pasar
de vista completa a seguimiento en un itinerario largo.

#### Continuidad de itinerario a seguimiento

Al pasar de la cámara de itinerario a zoom 7 a la de seguimiento a
13,2, la selección perdía la tesela de nivel 7 aunque su geometría se
conservaba en caché. El nuevo encuadre no producía mapa hasta obtener la
respuesta de detalle. Ahora incluye antecesores del mismo producto y
reproyecta los que cubren la nueva ventana. Cada capa de línea cede
su sitio al detalle disponible de esa región. El terreno regional se
queda debajo de las capas detalladas hasta que hay una máscara más fina.
La máscara regional conserva el fondo neutro donde faltan datos.

La regresión reproduce la transición en perspectiva, el fallo de una
lectura, la llegada de dos calzadas y la sustitución del producto. Pasan
las 190 pruebas de los tres módulos cartográficos verificados, las 927
pruebas de la suite completa y la sintaxis y carga en Node 8.16.2.

En la reproducción de València se ejecutó el trabajador de producción
con el miembro E19 y catálogo de ensayo en PC. La transición de cámara
usó el encuadre de itinerario València–Murcia a zoom 7 y el seguimiento
en València a 13,2, con 23° de rumbo y 52° de inclinación. Se retuvo la
petición nueva de detalle para capturar el estado intermedio. El mapa
anterior emitía cero palabras y la variante emitió 7.854. Tras la
respuesta, ambos emitieron 176.786 palabras y la captura de día
coincidió píxel a píxel. También se revisó el estado intermedio y final
de noche. Una pasada de 100 giros pequeños tras 15 fotogramas de
calentamiento situó el p95 local de preparación y dibujo en 29,94 ms
antes y 28,62 ms con el cambio. La prueba no mide presentación en GPU ni
cadencia de la MGU. La comprobación física requiere abrir un itinerario
largo con cobertura BMW, iniciar el guiado y observar el encuadre hasta
que entre el detalle de seguimiento.

#### Nombres regionales a escala de itinerario

La lectura de nombres asocia cada municipio a un sector de nivel 9.
Al pasarle una tesela de nivel 7, antes tomaba solo su sector suroeste.
La consulta cubre ahora sus dieciséis sectores y pide solo rangos BMW
de nivel 7 o más generales en el encuadre regional. Las ciudades de
nivel 3 y las de nivel 5 de las dos clases de población más altas son
legibles desde zoom 7. El resto de nivel 5 entra al acercarse a 8,5.
Los rótulos pasan por la misma selección y rechazo de colisiones.

La regresión cubre un municipio fuera del sector suroeste y la selección
por clase de población. Con el miembro BMW E19, el mismo encuadre de
València–Murcia a zoom 7 mostró València, Alicante, Murcia y Lorca
en ambos temas. En el encuadre Dénia–Palma a zoom 8 se dibujó Palma.
Las comparaciones mantienen la misma red viaria y no incluyen un
guiado real. Falta observar la composición con los marcadores de un
itinerario en la MGU.

### Accesos de menor jerarquía

Se compararon los enlaces de guiado BMW con seis ventanas del BTN del IGN.
El cotejo pide al menos el 80 % de los puntos a 5 m o menos de la clase de
referencia y descarta las líneas que comparten traza con otra clase. De
1.495 caminos coincidentes, 1.141 son de clase BMW 7. De 776 tramos urbanos
peatonales o mixtos de peatón y bici, son 457. Entre 14.349 tramos aptos
para vehículos hay 380 de esa clase. El resultado diferencia jerarquía
y no acredita una regla de acceso ni de pavimento. El dibujo utiliza los
vértices de BMW y la comparación usa el BTN solo como referencia.
[Capas vectoriales del BTN](https://www.ign.es/web/ign/portal/estilos-de-los-servicios-de-teselas-vectoriales).

La clase 7 del navegador principal aparece entre zoom 17,0 y 17,65 con
un trazo sin borde, gris verdoso de día y verde grisáceo de noche. A
zoom 18 mide 1,65 píxeles lógicos frente a 3,2 de la clase 6 y conserva el
nombre si existe una posición legible. Una tesela de detalle con solo
estos accesos conserva las calles de su tesela superior. En el cuadro,
las clases 6 y 7 siguen usando el mismo trazo anterior.

Se inspeccionó el Turia con cámara fija antes y después en planta y en
perspectiva, de día y de noche. El replay local usó 90 fotogramas medidos
por vista, tras 10 de calentamiento. Se midió el dibujo de geometría en
Node 8.16.2. No se incluye la presentación en la MGU.

| Vista | p95 anterior → con accesos diferenciados | Mediana de palabras de órdenes |
| --- | ---: | ---: |
| Turia 3D, zoom 16,9 | 22,59 → 20,27 ms | 111.364 → 100.903 |
| Turia 3D, zoom 17,35 | 19,20 → 18,53 ms | 65.235 → 64.122 |
| Turia 2D, zoom 18,3 | 1,67 → 1,81 ms | 4.651 → 4.041 |
| Ciutat Vella 2D, zoom 18,45 | 2,97 → 3,42 ms | 10.305 → 9.754 |
| Lorca 3D, zoom 17,75 | 4,22 → 3,99 ms | 24.816 → 24.172 |
| Dénia 3D, zoom 17,75 | 2,62 → 2,90 ms | 7.387 → 6.869 |

El segundo cotejo conserva separados el firme, el acceso y la forma de
la vía. En ocho ventanas coinciden 20.466 tramos pavimentados, 1.512 con
firme tratado y 446 sin pavimentar. El valor cero del campo de forma de
Routing aparece en 12.914 pavimentados y 438 sin pavimentar. El valor
ocho aparece en 1.348 pavimentados, 1.405 tratados y ocho sin pavimentar.
También aparece en 111 coincidencias ciclistas, 537 peatonales y 541 con
tráfico de vehículos. Estos valores no separan el firme ni el acceso.

La tabla de `NavigationBasic` original en `0x1bc1c20` traduce su enum
propio a nombres como `ePEDESTRIAN_ZONE`, `ePARKING` y `eSLIP_ROAD`.
`libnav_ndslib.so` convierte el campo crudo mediante otra tabla
(`0x27050a`). El valor dos de la primera tabla es `eRAMP`, mientras
que el valor crudo dos coincide mayoritariamente con glorietas. No se
ha demostrado la conversión intermedia. El censo de directorios BMD
no encontró `0x62`, el atributo de pavimento del lector de Routing.

La extracción adicional de instrucciones en el mismo `NavigationBasic`
del 13/11/2026, SHA-256
`6c58158c13a7d6fe641319a46550b29553209c03572b7c45a52c1be12c8490f5`,
identificó la llamada de BMD en `0xb776ea` con código de API 4 y el
receptor tipado `TFlexibleBmdTileAttributesReceiver<PavementType>`
que comprueba ese código en `0xb5eed1`. En el ELF NDS, `0x130599`
solicita 4 y `0x168f8b` obtiene el valor y lo traduce en `0x26dd05`.
En Routing el lector `0x25bcd1` lee cuatro bits para `0x62` y el getter
`0x237387` comprueba ese identificador. El 4 pertenece a la API BMD y
su equivalencia con un código de disco BMD sigue por acreditar.

Entre 41.343 bloques de directorio válidos de 7.700 teselas BMD E19
no se observó ninguno de esos dos códigos. Tampoco apareció `0x62`
en las capas Routing de guía, nombres o ADAS de ese miembro. El
control positivo del censo identificó 353 valores de travesía de tipo
`0x67` BMD en 162 bloques, todos unidos al identificador de una vía de
clase 1 con el mismo atributo de travesía en la geometría fija. En
este producto regional se mantienen las clases acreditadas. [Organización NDS de atributos](https://nds-association.org/nds-map-attributes-and-conditions/).

#### Contraste de firme y accesos con otros miembros BMW

Se repitió el censo en las dos muestras íntegras del producto que
estaba activo en el i4. `NHE35BC5` y `NHEAABC5` conservan 165 y 129
directorios BMD reconocidos, con 818 y 732 bloques, respectivamente.
En esos directorios y en los auxiliares de guiado, ADAS, nombres y
camión reconocidos no apareció `0x62`. El conteo independiente de
tipos geométricos encontró 7.221 y 16.557 líneas BMD, todas del tipo
`1`. El E19 de control dio los cuatro tipos ya conocidos (`1`, `5`,
`16` y `18`) y ninguna tesela de líneas inválida. El alcance del
cotejo son esos miembros y los grupos cuyo directorio se entiende.
Sigue faltando una clasificación de carril bici o firme validada
para dibujarla como tal.

#### Obras cartografiadas y restricciones de paso

En el ELF BMW, el constructor en `0x195f82` usa `0x3c`
en el enumerado de manejadores de `CUnderConstructionHandler`.
`CPedestrianCrossingHandler` usa `0x91` y los manejadores
de prohibición estándar y premium usan `0x2a` y `0xb3`.
La coincidencia numérica con el identificador de un campo en disco
requiere comprobar su conversión. El caso `0x3c` del lector
de atributos en `0x25a342` consume ocho bits en `0x2428a6`,
y en el enumerado de valores el getter de `0x235a6f` lo usa
para `PublicServiceVehicles`. No se usa la igualdad del número
para clasificar una vía o mostrar un cierre.

Se censaron los directorios reconocidos de Routing de E19, E35 y EAA
con los controles de señalización `0x44` y de nivel `0x51`. En 146.179
bloques de guiado E19 aparecieron 77 con `0x3c`, 52 de ámbito 1 y 25
de ámbito 3. También declaran `0x20` y `0x47` o `0x48`. Los lectores
`0x242af0` y `0x242b1a` consumen 16 y 14 bits para esos dos últimos
tipos. En las capas reconocidas de los tres miembros no aparecieron
`0x2a`, `0xb3` ni `0x91`.

La lectura experimental del modo 2 con presencia por índice y
alineación por byte consumió por completo 35 de los 77 bloques. En
los 20 de ámbito 1, el tamaño del índice coincide con el identificador
local máximo más uno y todas las posiciones con valor corresponden a
enlaces de la tesela. En los 15 de ámbito 3 el tamaño no coincide. Los
42 restantes necesitan resolver el empaquetado. Sigue pendiente
interpretar el valor y las condiciones asociadas, acreditar el ámbito
3 y establecer si la marca está vigente. El mapa no usa ese byte para
dibujar obras o cierres activos.

### Forma de vía en Routing y en BMD

En `libnav_ndslib.so` de la extracción MGU21 del 13/11/2026, SHA-256
`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`, la
llamada en `0x192eb0` extrae `(atributos >> 9) & 15`, llama a `0x27050a`
y entrega el resultado a la comparación de atributo `0x1f4f82` con selector
`1`. El desensamblado de la tabla de saltos `0x4f1890` confirma esta
conversión de las entradas codificadas, en orden de 0 a 13.

| Entrada Routing | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Salida | 0 | 1 | 2 | 6 | 7 | 8 | 3 | Sin escritura | 4 | 10 | 5 | 9 | 11 | 12 |

El enum de dibujo de `NavigationBasic` contiene `eRAMP=2`. Aún falta una
correspondencia demostrada entre ese enum y la consulta de Routing. En
ocho ventanas del BTN comparadas con E19 JOY 2026-4, usando el 80 % de
coincidencia a menos de 5 m y descartando coincidencias con otras formas,
91 de 125 tramos de glorieta tienen código Routing `2`. Los 152 ramales
coincidentes reparten el código entre `0` (59), `5` (79) y otros (14).
En 18.726 tramos ordinarios aparecen también `0` (12.628) y `5` (4.629).
Los 77 tramos de vía de servicio se reparten entre `0` (50), `1` (1) y
`5` (26). Por separado, las 612 líneas principales BMD de nivel 11
cotejadas en 56 ventanas llevan los cuatro bits a cero. La comparación
con los tipos del BTN sirve de control fuera de la aplicación.
[Especificación de la red de transporte del IGN](https://www.ign.es/resources/IGR/Transporte/20160316_Espec_RT_V0.5.pdf#page=103).

Se cruzaron 1.151 POI BMW de categoría `219` con una única relación
`poiLinkAccessTable` de E19 y 1.738 teselas decodificadas. La sonda unió
los extremos locales a su coordenada original y exigió un extremo del
enlace asociado a 2,5 m o menos del punto. Contó solo enlaces locales de
sentido único. En 907 nudos vio dos entradas y una salida, en 126 una
entrada y una salida y en 54 solo una salida. Otros 61 carecían de enlace
principal local con sentido único y dos nudos tenían otra topología.
Solo un caso tenía una entrada y dos salidas, y le faltaba una referencia
de carretera que identificase la continuidad. La sonda devolvió cero
ramales de salida confirmados con esos requisitos.

En Ondara, el punto de la salida 62 de la AP-7 está asociado al enlace
487. Los enlaces 4 y 204 llegan al extremo inicial de 487 según el
sentido de Routing. El nudo y las tres geometrías coinciden exactamente.
La categoría del punto acredita el acceso, y para distinguir el papel
de cada enlace hacen falta el sentido y la continuidad. Queda cruzar el
grafo con los extremos del enlace que comunica `Guidance.conclusiveDart`
en guiado y con la línea BMD correspondiente. Se mantiene la jerarquía
actual hasta verificar ese cruce.

#### Señalización local de los nudos de autopista

La segunda sonda tomó el grado y los enlaces del nudo de la topología
BMW, sin agrupar extremos por proximidad. Leyó 293 teselas y 188.949
geometrías de Routing en la ventana de las 56 celdas de referencia.
Encontró 170 bifurcaciones o incorporaciones con exactamente tres
enlaces locales de sentido único, dos de clase autopista y un tercero de
otra clase. Hubo cobertura de referencia suficiente en 100 casos. Con
el mismo margen de 5 m y las bandas de coincidencia del 80 % y 20 %, se
identificaron 2 ramales, 22 tramos ordinarios y 76 casos ambiguos. Exigir
una diferencia de giro de 6° y limitar el enlace a clases `trunk` y
`arterial` dejó 30 casos, cuatro de ellos ordinarios, sin conservar
ninguno de los dos ramales confirmados. La topología y el giro aportan
contexto, pero no identifican por sí solos el uso del enlace.

En `libnav_ndslib.so` de la misma extracción, el getter estándar de
señalización compara el tipo con `0x44` en `0x235e47`. El getter de
atributos premium verifica el mismo valor en `0x229f11`. Ambos apuntan
al mensaje que identifica `AttributeType::eSIGNPOST`. En E19, las
teselas `539535400` y `539535401` contienen tres bloques cuyo primer
tipo es `0x44` y cuyo destino de aplicación es `1`. Usan el modo `2`
y anuncian 791 y 732 posiciones respectivamente en cada bloque. En
`629101684` también aparece el destino de aplicación `3`. En 44 teselas,
las 124 tablas de destino `1` coinciden con el máximo ID local de enlace
más uno. Las 22 de destino `3` tienen otra extensión. Los valores del
encabezado expresan capacidad de la tabla.

La especificación de Routing documenta referencias entre los enlaces
de ruta y las líneas de mapa. Queda localizar esa relación en los
miembros concretos de JOY y cotejarla con los dos enlaces asociados a
cada señal. [Modelo NDS de enlaces y referencias cartográficas](https://cdck-file-uploads-us1.s3.dualstack.us-west-2.amazonaws.com/flex022/uploads/ros/original/2X/3/3644dd0e0d91d2d3c21ea38e8d7772e97ecfb9f8.pdf#page=3).

La sonda local `Inspect-NdsRouting.py` acepta `--signposts`. Devuelve
los bloques de señalización, el número de valores decodificados y
el cotejo de extremos cuando la revisión auxiliar coincide con la
topología. La verificación en tres teselas conservó el resultado de
`--geometry --road-levels`. En 3, 3 y 4 bloques leyó respectivamente
11, 39 y 126 valores.

```powershell
python tools/map-runtime/Inspect-NdsRouting.py RUTA_NHE19_SQLITE 539535400 539535401 629101684 --signposts
```

En el modo disperso de destino `1`, la sonda recorre las marcas de
presencia hasta el primer valor y guarda su desplazamiento en bits
dentro de la capa. Comprueba el hueco contra los IDs originales de
Routing. En 124 bloques de 44 teselas, el hueco coincidió con un enlace
local con dos extremos. En la primera tesela de Ondara aparecen los
IDs `187`, `201` y `390`. Los bloques de destino `3` se conservan en
el inventario con su propia extensión.

El pseudocódigo de Ghidra de `0x25df8c` y `0x25db26` sigue la
cabecera hasta el recorrido de huecos dispersos. El desensamblado de
`0x25d9fa` y `0x25d94e` confirma la distinción entre un valor y una
lista, la alineación y el bit previo al atributo en los destinos 1 y
3. La rama `0x25a683` para el tipo `0x44` llega a `0x25808c` y
lee la referencia al segundo enlace en `0x24008e`. La referencia
incluye un índice de tesela opcional y una palabra de 16 bits. En los
pares locales, los 15 bits bajos corresponden al ID de enlace y el
bit alto selecciona el extremo de destino. El extremo de origen se
obtiene invirtiendo el bit previo al atributo. La sonda recorre
también el contenido variable de la señal y los atributos adjuntos
para poder llegar a los huecos siguientes. No exporta textos ni
coordenadas.

En 2.256 teselas E19 se consumieron 4.412 bloques y 27.416 valores
hasta el relleno final. En 11.991 pares, los extremos indicados
coinciden exactamente. En 12.824 son distintos y en 29 falta al
menos un extremo local. Otros 1.437 valores apuntan a otra tesela y
1.135 usan el índice de origen del destino de aplicación 3. Por
ejemplo, en la primera tesela de Ondara se confirma el par 187 →
188. Una coincidencia de extremos acredita una transición
señalizada. Su tipo vial requiere evidencia adicional.

Al cruzar las 100 bifurcaciones e incorporaciones de la muestra de
referencia, hubo 20 coincidencias de señalización entre los dos
enlaces de continuidad de autopista y ninguna en el enlace candidato
a ramal. Los dos ramales confirmados en el BTN quedaron fuera de
esa coincidencia. El dato sirve para identificar las parejas
señalizadas. Sigue pendiente resolver los enlaces entre teselas y
cotejar las transiciones con el guiado y las líneas BMD antes de
aplicarlas al dibujo.

### Conservación de calles al renovar la cobertura

El trabajador del mapa principal puede recortar las vías de una tesela para
respetar el presupuesto de 40.000 vértices del mensaje. La marca
`roadSlice` se refiere a ese recorte y es independiente de una lectura
incompleta del catálogo. La interfaz reemplazaba la tesela completa aunque
la respuesta posterior trajera solo parte de sus calles.

El mapa principal conserva una red completa en memoria mientras pertenezca
al mismo producto NDS. Una lectura íntegra sí reemplaza una red parcial.
El límite de caché permanece en 112 teselas o 114.000 vértices. La política
solo se usa cuando se solicita la geometría del navegador principal.

El lector de producción devolvió cinco pares con esta situación en
23 ventanas de València. En un par, la tesela BMW `139982162` pasó de
2.493 a 541 tramos. La reproducción de los mensajes con la misma cámara
y el mismo terreno conserva calles en el borde superior derecho del
fotograma. Cambian 104 píxeles en una de las diez vistas estáticas y hasta
2.060 durante el giro grabado. Las capturas son de la capa base en el PC.

En Node 8.16.2 se midieron 87 cuadros de dibujo por par, tras descartar
25 cuadros de calentamiento. Las medianas de los cinco pares variaron
entre −0,17 y +0,80 ms. En el giro con diferencia visual, la mediana fue
42,11 → 42,03 ms y el p95 fue 103,80 → 94,44 ms. Los percentiles altos
variaron entre secuencias y no permiten acreditar una mejora de cadencia.
Queda medir el transporte, la presentación y la continuidad en la MGU
con el suplemento de guiado activo.

La regresión de la caché falló con el código anterior y pasó con el cambio.
En la suite, 805 de 806 pruebas terminaron y la comprobación de arranque del
motor agotó su límite de cinco segundos. Esa comprobación pasó en 3,11 s
al ejecutarla de forma aislada. El módulo instalado también cargó con
Node 8.16.2.

### Coste de comparar las vías BMD y Routing

El trabajador del mapa principal compara los enlaces detallados de
Routing con los que ya dibuja BMD. La búsqueda consultaba las nueve
celdas de 32 m que rodean cada muestra mediante cadenas con sus dos
coordenadas. El índice usa ahora una clave entera. La separación entre
columnas supera la extensión de las filas para todas las latitudes
válidas, por lo que también conserva las celdas que tienen coordenadas
negativas. La distancia de coincidencia, el paralelismo y el nivel
estructural conservan los mismos valores.

Se compararon ambas versiones contra las mismas entradas de cartografía
local con Node 8.16.2. Se alternó el orden de las dos variantes, con
10 pasadas de calentamiento y 40 medidas por escena. El tiempo es el
del filtro de vías suplementarias en el PC.

| Escena | Enlaces Routing / BMD | Mediana antes → ahora | p95 antes → ahora |
| --- | ---: | ---: | ---: |
| Ondara, AP-7 | 371 / 169 | 6,09 → 3,12 ms | 9,95 → 5,44 ms |
| València | 2.449 / 246 | 15,08 → 7,28 ms | 19,61 → 10,65 ms |

En Ondara se conservaron las 111 líneas suplementarias y sus 830
vértices. En València fueron 1.783 líneas y 4.911 vértices. El ensayo
de recortar extremos de coincidencia parcial había reducido 10 y 2
vértices respectivamente, con los mismos píxeles y mayor tiempo de
búsqueda. El candidato conserva las geometrías de entrada y adapta
solo el índice. La cadencia de la MGU sigue pendiente de medir.

El trabajador produjo paquetes idénticos de vías y cruces en ambas
reproducciones planas y en la vista inclinada de València. En planta
coincidieron todos los píxeles en los dos temas. En la vista inclinada,
las órdenes de dibujo de la capa vial coincidieron al reproducir las
mismas entradas. Dos sesiones independientes del panel completo
presentaron diferencias de píxeles pese a recibir las mismas vías.
Una traza del caso distinguió 1.829 píxeles en día y 1.979 en noche.
Coincidieron los ocho mensajes del trabajador y las 42.461 palabras
de órdenes de terreno y las 8.715 de vías. En el fotograma completo
las diferencias de órdenes se concentraron en nueve imágenes de
nombres de calles rotados. Otras repeticiones coincidieron píxel a
píxel. Invertir el orden de esas nueve imágenes en un fotograma
estable tampoco cambió píxeles. Queda por identificar qué cambió
entre las imágenes de los rótulos en la secuencia original.
Pasaron las 924 pruebas de la suite y la sintaxis y carga del módulo en
Node 8.16.2.

### Orientación de los nombres al cruzar la vertical

El mapa normaliza el ángulo de lectura a media vuelta. Al cruzar la
vertical, la comparación directa rechazaba el ángulo anterior aunque
la orientación del tramo hubiera cambiado menos de un grado. El mismo
nombre cambiaba de arriba abajo a abajo arriba en un fotograma.

La comparación usa ahora la distancia angular entre ejes equivalentes
en media vuelta. Conserva el ángulo rasterizado dentro del margen de
desviación existente y permite rotarlo al apartarse de ese margen.
La regresión falla antes del ajuste y comprueba ambos sentidos de
giro, el lado del nombre y la actualización al superar el margen.
La captura del simulador reproduce el giro de −1° a +1° en ambos
temas con una vía de ensayo. Esta prueba es independiente de las
diferencias observadas en la secuencia 3D de València. Queda verificar
el comportamiento al girar y explorar el mapa en la MGU.

### Parques de ocio y huellas hospitalarias

En el miembro `NHE19EI9` de Europe JOY 2026-4 se agruparon los
triángulos del grupo de superficies BMD `0x40` por clase y nivel.
Los ocho recintos de clase `0x56` a nivel 13 contienen un punto BMW
del establecimiento o de su aparcamiento. Se identificaron Terra
Mítica, Aqualandia, Aquópolis Cullera, Aqualand El Arenal, Western
Water Park, Hidropark, Aguamar y Marineland. El recinto pintado
puede incluir viales internos y aparcamientos. [Terra Mítica](https://www.comunitatvalenciana.com/es/alacant-alicante/benidorm/parques-de-ocio/terra-mitica).
[Aquópolis Cullera](https://cullera.aquopolis.es/descubre-el-parque/mapa-del-parque).
[Hidropark](https://hidroparkalcudia.com/mapa/).

La clase `0xb2` a nivel 15 aporta superficies distintas de los recintos
sanitarios `0xb3`. En el cotejo con las plantas de Catastro, estas
fracciones de superficie de BMW coinciden con edificios.

| Instalación | Coincidencia de superficie | Con tolerancia de 3 m en EPSG:3857 |
| --- | ---: | ---: |
| Hospital Can Misses | 77,6 % | 89,8 % |
| Hospital Reina Sofía de Murcia | 78,6 % | 91,1 % |
| Hospital Juaneda Miramar | 96,6 % | 99,9 % |
| Clínica Rotger | 98,0 % | 100,0 % |

Las plantas son simplificadas y pueden incluir superficies asociadas
al edificio. Se dibujan como siluetas
planas con el fundido de huellas que ya empleaba el mapa principal.
Los recintos de ocio se pintan bajo las vías y las masas de agua.
Ambas clases utilizan exclusivamente los vértices BMW. La referencia
de edificios solo intervino en el cotejo. [Servicio de edificios del
Catastro](https://datos.gob.es/es/catalogo/e05250001-servicio-de-edificios-inspire).

Se compararon capturas con el trabajador real y el mismo encuadre en
Terra Mítica, Aqualandia, Aquópolis Cullera, Reina Sofía y Morales
Meseguer. La vista de control de Orriols coincide píxel a píxel en
ambos temas. El recorte local permite cotejar las plantas del miembro
regional en Baleares, aunque la selección de producto de la copia
activa del PC no permitió renderizar Can Misses.

Con Node 8.16.2 se midió el p95 de dibujo tras 12 cuadros de calentamiento,
en 42 cuadros por escena. En Terra Mítica pasó de 3,76 a 3,70 ms y en
Reina Sofía de 1,86 a 2,61 ms. El coste mediano de ambas vistas aumentó
menos de 0,1 ms. Las medidas excluyen transferencia y presentación.
La visibilidad y la cadencia en la MGU quedan pendientes.

Pasaron las 806 pruebas del emulador, con el arranque en un proceso
de prueba separado. La decodificación contrasta ambos perfiles y
el orden de pintado conserva las calles sobre las nuevas huellas.

También se inventariaron geometrías de nivel 15 alrededor de Feria
Valencia (`0x04`), del Oceanogràfic (`0xb5`) y de referencias
monumentales (`0xb6`). La proximidad a los POI todavía no permite
atribuir un uso único a cada clase.

### Nombres y fichas de parques de ocio

En `NHE19EI9` se consultaron los 23 puntos de la categoría BMW `20060`.
Ocho recintos BMD `0x56` de nivel 13 tienen puntos de esa categoría
dentro, con nueve registros en total porque Hidropark tiene dos alias.
El resto incluye parques sin recinto de esa clase y un quiosco.
La lectura acepta el nombre canónico que ya usa el lector para los POI.

La consulta nueva devuelve como máximo ocho candidatos por tesela en un
cupo separado de los 128 POI generales y los ocho recintos comerciales.
El trabajador comprueba la pertenencia al recinto de la misma tesela
antes de enviar el punto al mapa. Los alias normalizados se agrupan
dentro de 75 m. En el mapa, el nombre del parque y las referencias
homónimas de aparcamiento o lugar situadas a 180 m o menos solo reservan
un rótulo. Si el del parque no cabe, puede ocuparlo una referencia
alternativa. Los dos iconos conservan su propio destino y su ficha.

El mapa ofrece el icono a partir del zoom 15,8. Si colisiona, puede
mover su dibujo a un lado con un conector a la coordenada original.
Se comprobó en el simulador con el lector de producción en Terra
Mítica, Aqualandia y Aquópolis Cullera. Aqualandia conserva el icono
del aparcamiento, el del parque y un solo nombre. La ficha de Terra
Mítica abre al tocar su icono y vuelve al mapa. La captura de control
en Cullera, con el registro del quiosco fuera de la malla, coincide
píxel a píxel.

En seis teselas reales se conservaron el orden y el contenido de todos
los registros de las dos consultas anteriores. En Windows con Node
8.16.2, las diferencias entre medianas de la ejecución del lector
oscilaron entre −8,54 y +4,97 ms (13 lecturas medidas por versión y
tesela, con arranque del proceso incluido). En QEMU Linux, el ELF
devolvió 63 registros, entre ellos Terra Mítica, Aqualandia,
Aquópolis y la estación Lorca-Sutullena. Se compiló con Clang del
NDK 28.2, con avisos como errores para el auxiliar, para x86-64.
Usa `/lib/ld-linux-x86-64.so.2`, `libc.so.6` y `libm.so.6`, con
símbolos hasta GLIBC 2.14. SHA-256 del lector
`b858ce73d395137054557c4e620223eaf2727276fe7a309a760379b0045f0a08`.
Pasaron las 808 pruebas del emulador, con el arranque en un proceso
de prueba separado. Los módulos cambiados cargaron con Node 8.16.2.
Queda comprobar en el i4 la lectura y el encuadre durante la marcha.

### Superficies de aparcamiento

En `NHE19EI9` de Europe JOY 2026-4 se localizaron dos contornos de
tipo `0x40` dentro del grupo BMD de superficies. Cada contorno
aparece en niveles 11 y 13. En nivel 13 corresponden al aparcamiento
de larga estancia y a Park&Fly, junto al aeropuerto de Son Sant
Joan. Los puntos BMW de aparcamiento respectivos caen dentro de las
mallas. Sus contornos se cotejaron con las hileras de vehículos, las
marquesinas y los accesos de la ortofoto. [Ortofotos del Govern de
les Illes Balears](https://ideib.caib.es/geoserveis/rest/services/imatges/GOIB_Orto_IB/MapServer).
[Aparcamiento de larga estancia de Aena](https://www.aena.es/es/palma-de-mallorca/parking/nt/larga-estancia.html).

| Recinto | Tesela de nivel 13 | Área aproximada | Fracción del contorno fino cubierta por el nivel 11 |
| --- | ---: | ---: | ---: |
| Larga estancia | 539628911 | 9.340 m² | 96,9 % |
| Park&Fly | 539628922 | 7.450 m² | 95,9 % |

El mapa principal añade un gris azulado debajo de los accesos, con
colores propios para día y noche. El relleno se toma de la geometría
BMD. Los puntos de aparcamiento siguen saliendo de su catálogo
independiente. La clase `0x04` de detalle sigue sin atribuirse a
aparcamientos cubiertos por la mera cercanía de sus puntos.

El índice de la copia local carece de entradas para esta zona de
Palma. Se preparó un índice de ensayo que apunta al miembro BMW
original usando IDs de tesela presentes en él. Con ese índice, el
trabajador, el lector y el dibujante de producción presentaron ambos
recintos. Se tocó el icono de cada uno y abrió la ficha del punto BMW.
El índice de ensayo y las ortofotos quedan fuera del paquete.

En Node 8.16.2, las medianas de dibujo de 42 cuadros por vista
pasaron de 1,60 a 1,77 ms en larga estancia en planta y de 2,13 a
2,22 ms en Park&Fly en perspectiva. Los p95 fluctuaron entre
repeticiones. La vista de control de Orriols mantiene sus órdenes
de dibujo. Queda validar la cobertura del índice activo y la
presentación en el i4.

Las pruebas de decodificación y orden de capas pasan, incluida la
exclusión de esta clase del perfil del cuadro. Pasaron 806 de las
808 pruebas en el primer recorrido. Dos comprobaciones asíncronas
de los logotipos de radio agotaron su espera. Las 39 pruebas de
radio pasaron al ejecutar ese archivo por separado.

### Plantas de edificios singulares

El grupo de detalle 1 de `bmdAreaFClassHierarchyTable` en `NHE19EI9`,
Europe JOY 2026-4, incluye los tipos decimales 3, 17, 26 y 182. Se compararon
sus triángulos de nivel 15 con las plantas de edificios del Catastro en
EPSG:3857. El porcentaje mide el área de la planta BMW que cubre el Catastro.
El margen de 3 m se aplica en coordenadas proyectadas a la planta del Catastro.
[Servicio de edificios del Catastro](https://datos.gob.es/es/catalogo/e05250001-servicio-de-edificios-inspire).

| Tipo | Muestra | Área coincidente | Con margen de 3 m |
| --- | --- | ---: | ---: |
| `0x03` | Dos hoteles de Bonaire | 74,8 % / 90,0 % | 93,5 % / 99,8 % |
| `0x11` | Terminal del aeropuerto de Castellón | 93,4 % | 99,1 % |
| `0x1a` | Iglesia de Sant Agustí | 95,3 % | 100 % |
| `0xb6` | Plaza de Toros, edificio de la Alameda y Torres de Quart | 85,4 % / 99,8 % / 93,3 % | 98,3 % / 100 % / 100 % |

El contorno circular corresponde a la Plaza de Toros, junto a la Estació
del Nord. La proximidad del punto BMW de la estación había llevado a atribuirle
esa planta durante el primer inventario. Los tipos `0x04`, `0xb5` y `0xc0`
incluyeron superficies abiertas en las muestras y siguen sin clasificación
como edificios. [Plaza de Toros](https://cultural.valencia.es/es/monument/plaza-de-toros/).
[Torres de Quart](https://cultural.valencia.es/es/museu/torres-de-quart/).
[Iglesia de Sant Agustí](https://cultural.valencia.es/es/monument/esglesia-de-sant-agustin/).
[Instalaciones del aeropuerto de Castellón](https://aeroportcastello.com/es/aeropuerto/instalaciones/).

El mapa principal recupera estas plantas bajo el mismo presupuesto de transferencia.
El lector conserva la prioridad de las clases que ya estaban disponibles y reutiliza
el fundido de edificios al acercarse. El dibujante agrupa las superficies una vez por
tesela y reutiliza esos grupos en cada cuadro. Terminales y edificios singulares
tienen tonos propios en ambos temas. Las plantas mantienen su carácter plano y
la altura solo procede de las mallas tridimensionales de BMW.

Las comparativas locales usan el lector, el trabajador y el dibujante de producción
con el miembro regional BMW original. El índice de ensayo se reconstruyó a partir de
sus identificadores. Se inspeccionaron vistas en planta de la Plaza de Toros,
Sant Agustí y Bonaire, perspectivas de Quart y Castellón y el control de Orriols.
Los datos regionales y los índices de ensayo están fuera del ZIP.
El control de Orriols coincide píxel a píxel en los dos temas.

| Escenario | Mediana antes → después (ms) | p95 antes → después (ms) |
| --- | ---: | ---: |
| Plaza de Toros en planta | 2,04 → 1,90 | 8,66 → 5,97 |
| Torres de Quart en perspectiva | 2,55 → 2,02 | 4,80 → 4,09 |
| Sant Agustí en planta | 1,62 → 1,17 | 4,23 → 5,46 |
| Bonaire en planta | 0,73 → 0,64 | 2,29 → 1,85 |
| Terminal de Castellón en perspectiva | 0,56 → 0,54 | 2,07 → 1,83 |
| Orriols, control | 0,88 → 0,79 | 1,95 → 1,56 |

Cada medición incluye 42 cuadros en Node 8.16.2 en PC y mide la generación
de órdenes de dibujo. En Sant Agustí subió el p95 de esta serie. El control de
Orriols mantuvo las 6.052 palabras de órdenes de dibujo. Queda medir el cuadro
presentado, la cobertura del índice activo y el coste de composición en la MGU.
Pasaron las 808 pruebas en grupos separados y la carga de los módulos cambiados
con Node 8.16.2. Una comprobación asíncrona de logotipos de radio agotó la espera
en el primer pase. Las 39 de radio pasaron al repetir el archivo de forma aislada.

### Anchura de la ruta en perspectiva

El mapa base ya aplicaba `cameraProjection.strokeScale` al callejero 3D.
El itinerario usaba el mismo ancho en toda la pantalla. Su borde y su
relleno usan ahora la escala de la cámara en los extremos visibles del
tramo, con un máximo de uno. En los tramos con menos de medio píxel de
diferencia se usa el grosor medio. El resto se dibuja como un trapecio
con remates redondos. Se sigue dibujando todo el borde antes del relleno
para conservar las uniones. Los comandos de la ruta plana se compararon
con el recorrido anterior.

La capa de nombres reserva la anchura de cada tramo, incluyendo el borde.
El medio píxel de redondeo hacia fuera permite agrupar piezas contiguas
con un mismo grosor. Una prueba verifica que un nombre distante conserva
su posición junto al itinerario estrecho y que la misma separación resulta
insuficiente junto a un tramo ancho.

Se compararon las salidas 62 de la AP-7 (tesela NDS 539535400, enlaces
4 y 204) y 10 de la V-30 (629101680, enlaces 57 y 887) con el lector de
producción y el lienzo del simulador. Los mensajes de maniobra y llegada
son de ensayo sobre el trazado BMW. En el encuadre de Ondara el relleno
pasa de 7,11 px lógicos cerca del vehículo a 5,16 px en el extremo lejano.
En la V-30 pasa de 7,11 a 5,68 px. Se conservó la misma cámara en cada par
de capturas y se comprobó la visibilidad de la maniobra en ambos temas.

| Encuadre en PC, Node 8.16.2 | Mediana antes → después (ms) | p95 antes → después (ms) | Palabras de órdenes antes → después |
| --- | ---: | ---: | ---: |
| Ondara, mapa y guiado | 2,57 → 2,43 | 5,91 → 6,63 | 11.251 → 11.251 |
| V-30, mapa y guiado | 3,41 → 2,98 | 7,69 → 6,40 | 12.502 → 12.556 |
| Ondara, solo ruta remuestreada con 629 vértices | 0,24 → 0,40 | 0,83 → 1,11 | 8.792 → 8.792 |
| V-30, solo ruta remuestreada con 467 vértices | 0,16 → 0,26 | 0,40 → 0,72 | 6.524 → 6.524 |

Se usaron 72 cuadros por variante en la prueba de mapa y 190 para el
trazo aislado. La prueba densa remuestrea la misma geometría para medir
el coste adicional en el dibujo de la capa. Pasaron 817 pruebas y las
comprobaciones de sintaxis y carga de los dos módulos instalados en
Node 8.16.2. Está pendiente medir la transferencia y la presentación en
la MGU.

### Severidad del tráfico e intervalos sobre la ruta

`Routing2.routeInfoUpdate` entrega `TRAFFIC_STATUS` con sesión, ruta y tramo.
En el catálogo local MGU21, `TrafficStatus.trafficSituationValidation.trafficSituation`
distingue `QUEUING_TRAFFIC` (4) y `STATIONARY_TRAFFIC` (5). El puente conserva
el estado general `heavy` y transmite el detalle opcional. Con ambos módulos
actualizados, la tarjeta distingue «Retención en ruta» y «Atasco en ruta». El corte
explícito mantiene prioridad. La duración reduce la tipografía cuando comparte
espacio con un aviso largo. El primer render del ensayo cortaba «1 h y 6 min».

Las pruebas reproducen mensajes con otra identidad de ruta, segmentos aún no
activos, detalle inválido, caducidad a los 30 s y cambio de ruta.
Las capturas de la tarjeta se generaron con `tools/Previsualizar-Navegacion.js`
en los dos tamaños del simulador (41 por tamaño). Los avisos de las capturas son
de ensayo. Pasaron 808 pruebas en grupos separados y la carga de los tres módulos
instalados con Node 8.16.2.

| Origen BMW | Campos comprobados | Límite para dibujarlo |
| --- | --- | --- |
| `Routing2.routeInfoUpdate` | Estado y retraso de un tramo del itinerario | El resumen carece de extremos. |
| `TrafficInformation2` | IDs y detalles textuales de incidencias | Un texto con la vía y sus poblaciones carece de coordenadas fiables. |
| `GuidanceEventList.queryContent` | `TrafficFlowItem` hereda `distanceToDestination`, `unreliable` y `length`. La consulta devuelve también distancias del vehículo. | Candidata a lectura acotada. Falta comprobar el anclaje en guiados con paradas y tras un recálculo. |
| `TrafficWidget.trafficLineForActiveGuidedRoute` | Flujos con distancias al horizonte y referencia `ccpDistanceToHorizont` | Hace falta medir la relación con la distancia de la geometría exportada y la sustitución de ruta. |
| `DataProfile.getTrafficFlows` | Distancia solicitada, `originalLength`, `remainingLength`, demora y velocidad | Falta una entrega que permita confirmar el origen y sentido de la distancia de cada fila. |
| `Routing.currentAlternativeRoutes` | Relaciona los identificadores de alternativas y su ruta padre. | `exportActiveRoute` no acepta un identificador de alternativa. |

En `NavController` original de SHA-256
`f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`, el
pseudocódigo local de `0x2abb590` muestra que `getTrafficFlows` pasa el parámetro
de distancia al proveedor y devuelve una lista adaptada. Las funciones de diagnóstico
`0x01d35660` y `0x02ca9a50` exhiben los dos extremos del intervalo y el horizonte
del vehículo en el formato de `TrafficWidget`. El descriptor de `TrafficFlowInterval`
en `.rodata` (`0x02ed4eec`) identifica dos distancias al destino final en el modelo
interno. Estos resultados no fijan una conversión entre los tres contratos. Los
valores exactos del resumen y los permisos ya instalados se contrastaron con
`tools/Verificar-Navegacion-MGU.js` y la copia privada del catálogo.

La validación de la capa precisa una entrega BMW del mismo guiado con geometría
exportada y al menos una incidencia con longitud positiva. Se debe comparar su
anclaje BMW con los dos extremos visibles y repetir después de sustituir la ruta.
Queda por demostrar la correspondencia cuando la exportación simplifica el trazado.

### Estado del tramo activo y candidatos para anclar el tráfico

El catálogo `a892d3143d75477fe573718beec33e837f7ac6a64a900dbb122ce20660ab2f61`
confirma los cinco valores de `TrafficSituation`, de `FREE_FLOW_TRAFFIC`
a `STATIONARY_TRAFFIC`. El lector ya distingue lento e intenso si BMW los
entrega solo en ese campo. La tarjeta indica «Tráfico fluido» en verde
si el estado explícito es fluido y no hay corte, demora o severidad
superior. `GREEN` sin el estado detallado no basta. Se usa el único
tramo `ACTIVATED` del itinerario que tenga el mismo identificador. Los
avisos de paradas aún `UPCOMING` no sustituyen al del tramo activo.

Durante el recálculo con el mismo identificador, el puente descarta el
aviso anterior y los recibidos mientras espera la nueva geometría.
Tras aceptar la exportación, espera un informe nuevo. La regresión
entrega un corte de la ruta anterior durante la transición y verifica que
no aparezca sobre la ruta nueva. El bus no incluye una revisión de
geometría en cada aviso. Sigue pendiente medir en el i4 el orden real
de entrega cuando una incidencia coincide con un recálculo.

Se volvió a cotejar el ELF `NavController`, SHA-256
`f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`.
REA identificó el ejecutable x86-64. El proveedor profundo no estaba
habilitado para ELF en Windows. El catálogo y el pseudocódigo local
documentado delimitan tres contratos diferentes:

- `Guidance.conclusiveDart` trae `TrafficSegmentsInfo` con colores y
  símbolos, sin distancias individuales. Es un resumen de maniobra.
- `GuidanceEventList.queryContent` puede seleccionar `INCLUDE_TRAFFIC_FLOW_ITEMS`
  y pide una ventana con respecto al vehículo, el inicio o un destino.
  Cada intervalo incluye `distanceToDestination`, `length` y `flowStatus`.
  La respuesta no lleva un identificador de ruta. Las maniobras con
  `roadlinks.turningPoint` aportan cotejos geográficos independientes.
- `TrafficWidget.trafficLineForActiveGuidedRoute` trae los extremos
  relativos al horizonte y la distancia del vehículo a ese horizonte.
  La estructura tampoco incluye una identidad de ruta. Las distancias
  de este contrato no se suman a las de `GuidanceEventList`.

Para validar la asociación en el i4, capturar en una misma ventana de
guiado la identidad y generación de la ruta, su `routeExported`, una
incidencia de longitud positiva y dos puntos de maniobra con coordenadas
válidas a ambos lados del intervalo. Contrastar las distancias al destino
con las del trazado y repetir después de una parada y de un recálculo con
el mismo handle. Al menos un tramo debe coincidir con una incidencia
visible en el navegador BMW. La ubicación de la retención sigue pendiente.
La tarjeta y las pruebas trabajan con los datos del tramo, sin colorear
la ruta por la severidad agregada.

#### Cotejo de extremos de un flujo con el trazado exportado

En el `NavController` original de SHA-256
`f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`,
la tabla virtual de `DataProfileController` lleva la consulta a `0x2ac06d0`.
El desensamblado y el pseudocódigo de Ghidra muestran que el parámetro
de la consulta limita un campo de distancia del registro interno en
`+0x18`. `0x2abf6c0` copia ese campo a `+0x24` en la respuesta y multiplica
la velocidad por el factor `0,27777779` de `0x3514590`. Esa vía no devuelve
enlaces ni coordenadas con las que anclar de forma independiente el flujo.
Además, `Routing2.exportActiveRoute` añade `encodingDistance` a la firma
de exportación. El adaptador en `0x95dbe0` rechaza valores negativos y el
controlador en `0x9afd00` rechaza la petición si carece de ruta guiada o
de identificador válido. No resuelve la exportación de alternativas ni
la vista previa sin guiado.

El catálogo privado confirma que `GuidanceEventList.queryContent` devuelve
`TrafficFlowItem.distanceToDestination` y `length`, sin identificador de
ruta. Los puntos `MapElementActiveRoute` de BMW sí llevan el identificador,
el tramo, la posición y ambas distancias como `rawLengthMeter`. El verificador
usa estos puntos de contraste para probar si la distancia de cada intervalo
se refiere a su inicio o a su fin, hacia el destino final o hacia la próxima
parada. Rechaza cambios de generación, flujos que cambian durante la toma
y anclajes ambiguos en la polilínea. Comprueba el error de longitud local y
el de distancia restante para detectar una exportación simplificada o
recortada que parezca válida solo por su longitud local.

Se ejecutó `node tools/Verificar-Navegacion-MGU.js RUTA_CATALOGO_PRIVADO`
contra el catálogo MGU21 del hash documentado. La prueba de
`tools/Verificar-TraficoRuta.js` usó 10 vértices BMW de València y un flujo
de ensayo de 394,52 m. El error local fue 0,38 m y el máximo de distancia
restante fue 0,56 m. Se reconoció la referencia al fin respecto al destino
final, que era la impuesta por el ensayo. La misma captura con un recálculo
simulado se rechazó. Pasaron 932 pruebas y se repitieron los cuatro casos
del verificador con `sourceId` estructurado. Esta reproducción valida el cotejo, sin determinar
la convención real de los intervalos de BMW. [Formato de la comprobación en el i4](NAVEGACION-MGU21.md#cotejo-local-de-tráfico-con-la-ruta).

### Recálculo con el mismo identificador de ruta

El catálogo MGU21 de SHA-256
`a892d3143d75477fe573718beec33e837f7ac6a64a900dbb122ce20660ab2f61`
declara `Guidance.activeRouteChanged` en el evento `0x8022`, grupo
34. Entrega `routeChangeCause`, con `DESTINATION_CHANGED`, `DEVIATION`
y `DETOUR` en los valores 1, 2 y 3. El ELF original de `NavController`,
SHA-256 `f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`,
usa el símbolo `GuidanceStubDefault::fireActiveRouteChangedEvent`
en las relocaciones `0x3fda090` y `0x3fdaca8`. El catálogo confirma
la estructura y el ELF la referencia al emisor. El ensayo no mide
cuándo entrega el evento la unidad tras recalcular.

Antes se dependía del identificador y de la renovación periódica.
Con un cambio de ruta reproducido que mantiene sesión y handle,
el mapa conservaba los 11 vértices del trazado anterior. El observador
recibe ahora la notificación de solo lectura y retira inmediatamente
la línea y el resumen de tráfico anteriores. El mapa base, la llegada
y el guiado siguen disponibles. Si había una exportación para esa
ruta, el observador descarta su respuesta antes de emitir la próxima.
Si no llega, el plazo existente de 15 s permite volver a solicitarla.
El evento de exportación carece de identificador de petición. Una
entrega antigua que supere ese plazo y coincida con otra lectura del
mismo handle sigue siendo indistinguible por el protocolo.

En la V-30 se reprodujo el cambio con geometría BMW y notificaciones
de ensayo. En día y noche se retiró la línea anterior y se mantuvo el
tiempo de llegada. El trazado reapareció con los 11 vértices al llegar
la nueva exportación. La regresión automatizada cubre también un
aviso desconocido, la respuesta antigua y la falta de respuesta.
Pasaron 842 pruebas. Queda verificar el orden y la latencia en una
desviación real. Para anclar el tráfico al trazado siguen haciendo
falta los extremos de una incidencia de la misma ruta y el cotejo
de sus distancias con los puntos BMW.

### Continuidad del guiado ante avisos de otra ruta

Se reprodujo que un `traffic.key` de otra ruta, un detalle desconocido
o una duración inválida hacían que `consume` devolviera `false`.
`controller-input.listen` cierra la conexión cuando el lector devuelve
ese resultado. En el lector del navegador, un aviso opcional se valida
de forma independiente. La llegada, el recorrido y la siguiente maniobra
pueden actualizarse aunque se descarte el aviso. La validación estricta
del mensaje completo sigue disponible para las pruebas del contrato.

La identidad de la geometría se coteja con la ruta activa antes de
presentarla. Un trazado retrasado queda fuera del mapa hasta que se recibe
el de la ruta vigente. El modelo reconstruye el recorrido al cambiar el
identificador, aunque coincidan sus vértices. Se preserva la lectura de
los informes anteriores que solo identificaban la ruta en el propio
trazado.

El catálogo privado MGU21 cotejado tiene SHA-256
`a892d3143d75477fe573718beec33e837f7ac6a64a900dbb122ce20660ab2f61`.
`TrafficInformation2.trafficMessage` entrega `TrafficMessageDetails`;
sus nombres, longitud y demora carecen de extremos WGS84.
`GuidanceEventList.queryContent` (método 4) puede entregar
`TrafficFlowItem.distanceToDestination`, `length` y `unreliable`, junto
con las distancias del vehículo al destino final y al siguiente.
La salida carece de `RouteIdentifier`. `TrafficWidget` aporta distancias
de los extremos respecto al horizonte y severidad, también sin
identificador de ruta.
Los eventos de tráfico y los de flujo tienen estructuras distintas.

Se localizaron dos referencias para una futura comprobación en
`MapControl.getMapElementInfo` (20) y `getMapElementInfoWithOffset` (48).
Ambos aceptan posición de pantalla y `pressed`. En una vista original
que ya esté activa, el resultado `MapElementActiveRoute` identifica un
punto de la polilínea con coordenada WGS84, ruta, tramo y distancias al
destino. El resultado `MapElementTrafficStack` contiene identificadores
de incidencias, demora y longitud, sin coordenadas de sus extremos. El
resultado para una alternativa solo contiene su identificador.
Dos anclajes geográficos de la ruta activa, un flujo de longitud positiva
y el trazado exportado de la misma sesión permitirán cotejar sentido,
escala y tramo. Se necesita repetir la observación tras el recálculo.
La geometría de alternativas y la capa de intervalos siguen pendientes
de esa evidencia.

Con la geometría NDS de la salida 10 de la V-30 y mensajes de ensayo, el
aviso ajeno pasaba de dejar 0 vértices visibles en `e9d1a68` a conservar
los 11 del itinerario y actualizar la llegada a 245 s. En el ensayo de
recálculo, el aviso de ruta activa se conservó mientras se descartaban
los 11 vértices del trazado anterior. Los 11 reaparecieron al llegar el
trazado con el identificador correcto. Se inspeccionaron las capturas
diurnas y nocturnas del simulador con Node 8.16.2. Pasaron 819 pruebas,
la carga del modelo en Node 8.16.2 y la verificación de las diez
interfaces declaradas de navegación. Queda por observar el
comportamiento en la MGU.

### Salidas de autovía y autopista

En `NHE19EI9`, Europe JOY 2026-4, el grupo POI `219` contiene 1.151 puntos
con un registro por punto en `poiLinkAccessTable`. Las formas principales
(`nameStringRelationType=6`, `nameStringUsageType=2`) dan 940 referencias
con número y 211 nombres prefijados `HIGHWAY EXIT`. La AP-7 aporta dos
puntos para la salida 62 de Ondara y dos para la 63 de Benissa. Los números
coinciden con el esquema del BOE. Los distintivos regionales se conservan,
incluidos `1 Norte`, `1-B` y `6BIS`. [Relación oficial de salidas de la AP-7](https://www.boe.es/eli/es/res/2018/08/02/%284%29/dof/spa/pdf#page=89).

El lector incorpora una consulta con su propio límite de doce filas por
celda de nivel 13. Las 597 celdas que contienen salidas en la muestra cumplen
ese límite. En cuatro ventanas, los registros de las demás categorías
coincidieron byte a byte con la versión anterior. Los campos de enlace
prueban la naturaleza de estos registros. La placa se ancla a la coordenada
BMW del punto, que puede quedar antes de la bifurcación, según el enlace.

Las placas numeradas aparecen desde zoom 14,8 y las genéricas desde 16,25.
El mapa sigue aplicando presupuesto, colisiones y preferencias de POI. Solo
queda una placa visible por carretera y número, elegida entre los candidatos
que caben. Al tocarla se abre su ficha con los datos BMW. El guiado puede
dar prioridad a una de las placas mediante la asociación descrita abajo.

Se compararon cinco encuadres con los dos lectores y el mismo dibujante
en Node 8.16.2. Las capturas muestran la AP-7 en Ondara y Benissa, la V-30
y la CV-10. Las de Orriols coinciden píxel a píxel en ambos temas. El índice
local de ensayo se reconstruyó con 430 IDs del miembro original y se excluye
del paquete. Los tiempos abarcan la generación de órdenes en PC para 56
cuadros por vista y excluyen la presentación en la unidad.

| Encuadre | Mediana antes → después (ms) | p95 antes → después (ms) |
| --- | ---: | ---: |
| Ondara, AP-7 | 3,94 → 3,67 | 6,93 → 7,01 |
| Benissa, AP-7 | 3,04 → 3,14 | 6,46 → 6,08 |
| València, V-30 | 7,32 → 7,08 | 14,53 → 11,86 |
| Castelló, CV-10 | 0,84 → 0,85 | 1,85 → 1,95 |
| Orriols, control | 4,05 → 3,88 | 13,53 → 7,35 |

El ELF se compiló con el NDK 28.2.13676358 y avisos como errores para el
lector. Usa x86-64, `/lib/ld-linux-x86-64.so.2` y GLIBC hasta 2.14.
El SHA-256 del binario es `95d23cfeca010ec25389089a47ec3621734f4791042890b05b4840f4a31ee32a`.
En QEMU con Linux y glibc 2.27 se leyeron los 28 puntos esperados en
la ventana de Ondara, incluidos los dos registros de la salida 62.
Pasaron 809 pruebas en grupos separados y la carga de los cinco módulos
JavaScript modificados con Node 8.16.2. Queda verificar la cobertura y la
presentación en el i4.

### Sentidos únicos

En `libnav_ndslib.so` del i4 (SHA-256
`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`),
el desensamblado de `0x18f71d` y `0x18f7ef` toma los bits 7 y 8
del atributo fijo del enlace recuperado por `0x149ee6`. Cada consumidor
elige una de las dos máscaras según el bit de orientación del enlace.
En BMD, `0x24fd1c` termina en el mismo lector de la palabra de 17 bits
para una línea de vía que usa atributos en línea. El valor 1 indica
sentido contrario al orden almacenado de la geometría y el 2 coincide
con ese orden. Los valores 0 y 3 quedan sin flecha.

Como contraste independiente, se cotejaron 16 teselas Routing y
228 peticiones BMD en València con los puntos municipales de circulación.
Se admitió el candidato más cercano hasta 6 m cuando aventajaba al
siguiente en 2,5 m. Entre los pares con marca unidireccional de ambas
fuentes quedaron 547 de 556 coincidencias Routing y 584 de 592 BMD
dentro de 25 grados. Los 17 pares restantes eran oblicuos según ese
umbral. El punto municipal se usa exclusivamente para el cotejo.
[Capa de sentidos del Ayuntamiento de València](https://opendata.vlci.valencia.es/dataset/sentits-circulacio-sentidos-circulacion).

La vista principal aplica el atributo a las vías BMD y a los enlaces
locales del callejero complementario. La flecha se ancla al centro
geográfico de la sección recta más larga y sigue su orientación al
rotar e inclinar la cámara. Aparece gradualmente entre zoom 18 y 18,64,
con separación mínima de 30 píxeles lógicos y un máximo de 48 marcas por
vista. Se pinta sobre el relleno de la calle y bajo cruces superpuestos,
modelos y guiado. Se reserva para vías urbanas de superficie con anchura
suficiente. Los fragmentos de borde de Routing quedan sin flecha hasta
cotejar cómo conservan el orden del enlace propietario.

Las capturas locales `sentidos-bmw-eixample-2d.png` y
`sentidos-bmw-ciutat-vella-3d.png` comparan el mapa base de València
en ambos temas. Se ven siete y seis marcas, respectivamente. El control
a zoom 17,4 coincide píxel a píxel en ambos temas. En 74 cuadros por
variante con giro de cámara, la generación de órdenes en Node 8.16.2
en PC registró cambios de mediana y p95 de 1,22 → 1,30 y 3,33 → 5,40 ms
en 2D, y de 2,90 → 3,12 y 5,59 → 6,04 ms en 3D. El mensaje de BMD más
grande de las dos escenas pasó de 452.466 a 453.581 bytes y el
complemento Routing, de 98.211 a 101.072. Pasaron 823 pruebas, la
carga de los módulos cambiados en Node 8.16.2 y la verificación de
las diez interfaces de navegación. La presentación y el rendimiento
en la MGU siguen pendientes.

### Anclaje al cruce BMW

`Guidance.conclusiveDart` ofrece `roadlinks.value.turningPoint` en los
tipos `Intersection` y `Branch`, según el catálogo MGU21 extraído
(SHA-256 `a892d3143d75477fe573718beec33e837f7ac6a64a900dbb122ce20660ab2f61`).
El puente ya conservaba ese dato para las salidas de autopista. Lo
conserva también para los cruces y otras bifurcaciones si las coordenadas
WGS84 están marcadas como válidas. En rotondas, la ubicación de la salida
puede derivarse del enlace opcional de salida en vez del punto genérico.
[Cotejo y dibujo de la salida](#salida-de-glorieta).

El mapa verifica que el cruce queda delante del vehículo en el trazado
activo, a no más de 8 m de una sola pasada de la ruta y a no más de 45 m
de diferencia respecto a la distancia de la instrucción. Son umbrales de
validación del mapa. El rótulo de la próxima calle sigue exigiendo que
el callejero BMW confirme el mismo nombre sobre el tramo posterior. Una
coordenada incompatible elimina esa prioridad y deja el guiado y los
rótulos cartográficos disponibles. Si el puente omite el punto, se conserva
la selección por distancia.

La reproducción usa las polilíneas BMW de Calle Palau y Calle Avellanas,
en València. El recorrido de ensayo usa los primeros 60 m de Avellanas
y comunica 106,3 m hasta el giro, 39 m más que la geometría. El primer
caso permite comprobar una ventana de búsqueda desplazada y se usa solo
como ensayo. El nombre de Avellanas pasa de rótulo ordinario a rótulo
de la próxima maniobra, en azul y separado del trazado, en ambas paletas.
En 80 cuadros con giro de cámara y avance simulado, obtuvo prioridad en
0 → 80 cuadros. La generación de órdenes en PC con Node 8.16.2
registró mediana 1,78 → 1,83 ms y p95 6,86 → 6,16 ms. Los tiempos
excluyen rasterizado, transporte y presentación. La captura local es
`comparacion-cruce-bmw.png`.

Pasaron 821 pruebas, la carga con Node 8.16.2 y el verificador de las diez
interfaces declaradas. En el i4 queda comprobar si el campo opcional
llega al aproximarse a un cruce y si se mantiene el nombre correcto al
pasar al siguiente giro.

### Salida de glorieta

En `libnav_ndslib.so` del i4 (SHA-256
`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`),
`0x192e85` extrae los bits 9 a 12 del atributo fijo de Routing y los
pasa a la tabla de conversión de `0x27050a`. En 16 teselas de València,
993 enlaces tienen el valor 2. Sus extremos forman 137 anillos cerrados
de 8 a 300 m. En el cotejo independiente de ocho ventanas del BTN,
91 de los 125 enlaces que coinciden con tramos de glorieta tienen ese
valor. Aparece también en 11 de 18.726 coincidencias de tramos troncales.
Es una identificación parcial, útil para seleccionar ejemplos sin
confundir las calzadas o los ramales. En la misma zona, las 18.861 vías
BMD inspeccionadas llevan cero en ese campo.
[Capas vectoriales del BTN del IGN](https://www.ign.es/web/ign/portal/estilos-de-los-servicios-de-teselas-vectoriales).

La comparación de firmes y accesos del BTN no demuestra una máscara
equivalente para pavimento o permiso peatonal. En el binario,
`CPavementHandler` consulta `CStandardAttributeValue::getPavementType`
(`0x237314`), cuyo tipo de valor es `0x62`. Ese valor no apareció como
tipo en los directorios decodificados de guía, nombres, ADAS o camión del
miembro examinado. Queda abierta la correspondencia con los atributos
persistidos de otros productos o niveles.

El catálogo BMW declara `Roundabout.roadlinks` y la estructura `LinkInfo`
ofrece las dos coordenadas WGS84 del enlace de salida. El mapa principal
comprueba que ambas pertenecen al trazado activo, con tolerancia lateral
de 8 m. La primera que visita la ruta es la referencia, independientemente
del sentido de digitalización. Debe estar entre 45 m antes y 350 m después
de la distancia comunicada. El nombre tiene prioridad si el callejero BMW
también lo confirma en el tramo que sigue. La calle de aproximación
sigue usando la distancia a la maniobra. Si el enlace está ausente,
se conserva la búsqueda por distancia. Una vez visible el nombre guiado,
se evita una copia cercana de la misma referencia nominal BMW.

En València se reprodujo el enlace de Avenida de las Cortes Valencianas
a Calle El Camp de Túria. La entrada quedaba a 68 m y el trazado por el
anillo medía otros 166 m. El archivo `glorieta-bmw-salida-comparativa.png`
muestra el antes y el después, de día y de noche. Las calles y el anillo
usan geometría BMW. La instrucción, la distancia y los extremos del
enlace se suministraron mediante un mensaje de ensayo. En 80 cuadros con
giro de cámara, el nombre guiado pasó de 0 a 80 cuadros y se eliminó la
copia en la calzada próxima. La generación de órdenes del simulador
en Node 8.16.2 registró mediana 3,47 → 3,35 ms y p95 8,21 → 6,74 ms.
Pasaron 825 pruebas, la carga en Node 8.16.2 y la comprobación de las
diez interfaces de navegación. Falta observar la entrega real de los
extremos y la presentación en el i4.

### Prioridad de la próxima salida

`Guidance.conclusiveDart` distingue `HIGHWAY_OUT_LEFT`, `HIGHWAY_OUT_RIGHT`
y `HIGHWAY_OUT_STRAIGHT` en su variante `Branch`. BMWLauncher ya leía esa
variante para indicar el lado. Ahora la tarjeta identifica la maniobra
como salida. La propia estructura permite comunicar los enlaces entrante
y saliente y el punto de bifurcación en WGS84. El contrato se contrastó
con el catálogo privado y `tools/Verificar-Navegacion-MGU.js`.

Los diez puntos BMW cotejados en la AP-7, A-3, V-30 y CV-10 tenían un
enlace local de clase principal. Sus coordenadas quedaban a entre 0,25 y
0,69 m de uno de los extremos del enlace. Algunos POI están vinculados a
la calzada que continúa tras la bifurcación. Por ejemplo, en Ondara el
punto de la salida 62 con enlace 487 comparte nudo con la llegada 4 y
el ramal 204 de la tesela 539535400. El identificador de la rampa y el
identificador del punto representan enlaces distintos de la misma maniobra.

El lector incorpora tesela y enlace cuando el punto tiene una única
asociación válida. El código prioriza el enlace de salida y luego el de
entrada. Exige coincidencia de tesela e ID y un extremo a 12 m o menos del
punto local. Sin una coincidencia por enlace, acepta un solo punto que
coincida con el nudo WGS84 a no más de 5 m. Los casos ambiguos mantienen la
representación ordinaria. La prioridad se muestra en seguimiento hasta
1,2 km de la salida. Si tapa otro punto, la placa se recoloca lateralmente
y conserva el anclaje en la carretera. El formato anterior y los miembros
sin la tabla de acceso siguen entregando las placas ordinarias.

Se reprodujo la salida de Ondara con las polilíneas originales del tramo
entrante y de un ramal de la tesela. El mensaje de guiado se construyó en
el PC conforme al catálogo. La captura muestra la placa activa 62 con
el rótulo de maniobra a 430 m en ambos temas. En 56 cuadros por variante,
Node 8.16.2 empleó 3,16 → 3,21 ms de mediana y 7,37 → 7,27 ms de p95
para la generación de órdenes. En el lector Windows se cotejaron 30
asociaciones en cuatro ventanas con la tabla original. Las comprobaciones
sin tabla de acceso y con dos asociaciones devolvieron la placa básica.

El lector ELF se compiló con el NDK 28.2.13676358 y avisos como errores.
Usa x86-64, `/lib/ld-linux-x86-64.so.2` y GLIBC hasta 2.14. El SHA-256
es `388cbc5bca95d53ee135ec05c97690c5033efdc73b4ee07b202a1f8619670207`.
En QEMU con Linux y glibc 2.27 devolvió los 28 POI de Ondara, incluidas
las asociaciones 539535400/487 y 539535401/188.
Pasaron 810 pruebas en grupos separados y la carga de los módulos cambiados
con Node 8.16.2.

Falta observar en el i4 si la suscripción vigente a `conclusiveDart`
rellena el campo opcional `roadlinks` al aproximarse a una salida. Se puede
comprobar con la vista principal en seguimiento y una captura de solo
lectura de la maniobra durante un guiado. El rótulo debe cambiar a la
instrucción de salida y, si llegan los enlaces o el nudo, debe resaltarse
la placa de ese acceso y desaparecer la prioridad tras la maniobra.

### Flecha en el ramal guiado

El observador conserva el papel de `RoadLinks.exitLink` al normalizar
`Guidance.conclusiveDart`. `RoadLinks.entryLink` sigue sirviendo para
identificar la placa de salida. El mapa principal busca el enlace
saliente en la geometría exportada de la ruta activa y comprueba los
dos extremos con un margen lateral de 6 m. Verifica también el orden
con respecto al coche, la distancia informada dentro de ±45 m y, si
existe, que el nudo BMW quede a no más de 12 m de uno de los extremos.
Se omiten coincidencias ambiguas, fuera del enlace o por detrás del
coche. La flecha toma su posición y orientación del tramo exportado
después de la bifurcación y ajusta el tamaño al grosor visible de la
ruta. Solo se muestra en seguimiento, a un máximo de 350 m de la salida
y cuando la escala permite leerla.

El cotejo en Ondara utilizó el nudo de la tesela `539535400` donde el
enlace `316` se divide entre `3` y `505` en el sentido de Routing.
El replay construye la maniobra con ese nudo, los enlaces `316` y `505`
y una distancia de 106 m. La vista usa cartografía BMW y el mismo
decodificador de ruta y renderer software que el simulador. La
notificación de maniobra proviene del ensayo. La prueba automatizada
cubre el orden inverso de los extremos, el cambio de ruta, un nudo
distante y la recepción exclusiva del enlace de entrada.

A intervalos de unos 4 m sobre el enlace `505`, una línea BMD de clase
`trunk` y nivel 11 se acerca a 58 de las 67 muestras a 5 m o menos. La
segunda candidata es una línea de clase `highway`, con 28 muestras en
ese margen. A 2,2 m, las cifras bajan a 32 y 22. En la celda BMD de nivel
13 disponible solo se recuperaron cursos de agua. La prueba local
separa la confirmación del ramal activo del problema de reclasificar una
línea BMD generalizada. El marcador usa la geometría de ruta BMW.

Las comparaciones de Ondara en planta y perspectiva, de día y de noche,
conservan la misma imagen fuera del área de la flecha. La mediana de la
grabación sube 28 palabras por fotograma. Los tiempos de dibujo del PC
variaron durante el replay y no permiten estimar el efecto en la MGU.
Capturas locales `flecha-ramal-ondara-2D.png` y `flecha-ramal-ondara-3D.png`.

Pasaron 921 de 924 pruebas en la suite general con
`node --test --test-concurrency=1 --test-timeout=30000 --test-force-exit emulator/split/*.test.js`.
Las dos pruebas de imágenes pasaron aisladas. La prueba de arranque del
motor agotó su plazo de 5 s. Al repetir el mismo arranque simulado con
20 s, la base `b243365` y el candidato `0c3a0fe` llegaron al punto de
conexión con el renderer simulado en 7,94 s y 6,68 s con Node de PC.
Pasaron la sintaxis y carga de los módulos cambiados en Node 8.16.2.
El comprobador de navegación cotejó diez interfaces con el catálogo y
Store empaquetó los cinco componentes. El ZIP de `0c3a0fe` pasó la
comparación con los 235 archivos del commit y la carga desde los
archivos extraídos.

La captura de una salida real sigue pendiente. En el i4 se debe cotejar
que el siguiente `HIGHWAY_OUT` entregue `exitLink` con extremos válidos
y que la exportación de la misma ruta atraviese ambos. En la pantalla
hay que comprobar el contraste de la flecha en día y noche y que se
retire al desviarse o al finalizar la maniobra.

#### Flecha con geometría exportada de alta densidad

El mapa elegía el segmento individual más largo del ramal y exigía
que proyectase al menos 13 píxeles. Al subdividir la misma curva en
segmentos cortos desaparecía la flecha. La regresión reproduce la
misma curva con 4 y 109 posiciones y comprueba que la flecha se
dibuja en ambos casos con menos de 0,02 píxeles de diferencia en
sus vértices.

El centro se toma ahora en la longitud recorrida sobre el ramal
confirmado. Dos muestras vecinas de la curva dan la orientación
y el espacio proyectado a ambos lados determina si cabe la flecha.
Se conservan los criterios de coincidencia con el enlace saliente
BMW y la retirada al cambiar la ruta.

Con el enlace 505 de Ondara, se subdividió la geometría BMW cada 3 m
y se hizo pasar por el decodificador de ruta. El resultado contiene
127 posiciones. La instrucción es de ensayo. En Node 8.16.2 el mapa
pasó de cero a cuatro trazos de flecha en planta y perspectiva. Las
cuatro comparaciones de capturas, día y noche, cambiaron de 86 a 108
píxeles dentro del área de la flecha. La grabación añade 28 palabras
por cuadro visible. Sigue pendiente comprobar la densidad de la
exportación y la flecha en el i4.

### Referencias regionales

Se siguió el atributo 0x90 del grupo BMD hasta 1.311 objetos distintos
de los niveles 11, 13 y 15 del miembro E19. El lector previo aceptaba 1.251.
En 59 referencias el formato literal ya reconocido contiene un segundo
componente del prefijo. La letra se concatena con el cuerpo numérico tal y
como está almacenada en BMW. Así se obtienen `RM-D17`, `CS-V-6021` y
`TE-V-6134`. Los criterios de longitud, estructura y terminación del
registro se conservan. [Catálogo de Murcia](https://www.boe.es/buscar/act.php?id=BOE-A-2011-2210&lang=es&p=20080514&tn=1) · [Catálogo de carreteras de Castellón](https://transparencia.dipcas.es/es/indicador/apoyo-y-servicios-a-los-municipios/2-catlogo-de-carreteras-provinciales) · [Red autorizada de la DGT](https://sede-org.dgt.gob.es/export/sites/dgt/.galleries/movilidad/autorizaciones-especiales-de-circulacion/autorizaciones-complementarias/Redes-genericas-VEX-agricolas.pdf#page=104).

La referencia número 476177 de la ronda sur de Elche guarda el texto
`EL-20` en la forma 0x0300 común. La cabecera está en el byte 71, detrás
de sus referencias, y quedaba fuera del límite anterior de 64. El lector
examina todo el registro válido, de hasta 512 bytes, y sigue exigiendo
una terminación completa y un resultado unívoco.
[Identificación de la EL-20 en el Ayuntamiento de Elche](https://www.elche.es/2022/04/el-tramo-urbano-de-la-ronda-sur-pasa-a-ser-de-titularidad-municipal-y-el-ministerio-confirma-que-pronto-mejorara-la-a-7-entre-elche-y-crevillente/).

El censo devuelve ahora las 1.311 referencias y conserva las 1.251
anteriores. De 49.509 registros de clase 000b entre 69 y 512 bytes,
la ampliación leyó 132 textos adicionales y conservó los 47.705 textos
largos que ya interpretaba. En la vista principal se comprobaron
los escudos EL-20, RM-D19 y CS-V-6021 a idéntica escala en día y noche.
Sobre 160 cuadros por versión en PC con Node 8.16.2, la mediana al
preparar órdenes en Elche pasó de 7,20 a 7,52 ms y el p95 de 12,53 a
14,86 ms en la segunda ejecución. En la primera fueron 4,33 → 4,29 ms
y 11,43 → 10,13 ms. La variación entre pasadas impide atribuir una
mejora de rendimiento. Pasaron 826 pruebas y la comprobación del
catálogo. Queda por observar la presentación en la MGU.

### Jerarquía troncal BMW

Se censaron las vías del grupo lineal BMD de E19 y se resolvieron sus
referencias 0x90 con los objetos BMW. En el nivel 11 se leyeron 2.118
tramos de clase 0, 1.393 de clase 2, 13.112 de clase 3 y 35.698 de
clase 4. La clase 2 contiene 154 tramos rotulados N-332 y 31 de
N-340. En clase 3 figuran otros 254 y 349 tramos con esas mismas
referencias, respectivamente. CV-50 y CV-70 aportan 196 y 88 tramos
rotulados de clase 3. La clasificación de la vista sigue los bits
altos del atributo de cada tramo. La titularidad y el prefijo del
escudo se mantienen independientes de esa jerarquía.
[Contexto de clasificación funcional](https://eea.github.io/CLMS_documents/develop/products/products_Mapping_Guide_Land%20_Cover_Land_Use_2006.html).

El navegador principal distingue la clase 2 mediante una capa troncal
entre la autovía y la arterial. El ancho interpolado pasa por
1,32, 2,58, 5,15, 8,68, 13,85 y 18,6 px lógicos en los seis
niveles del estilo. Aplica relleno y borde `#C3D1DD/#90A4B3` de día
y `#7E96AA/#4A647A` de noche. Desde zoom 12,35 se admiten sus escudos.
Se conserva la continuidad del contorno cuando dos tramos unidos cambian
de clase en la boca de un paso elevado o subterráneo. La prueba
reproduce esa transición y conserva el orden de las calzadas a una
misma altura. El cuadro mantiene la clasificación anterior.

Se compararon Gandía, Ondara, Benissa y la N-340 de Castellón a igual
escala y pose, de día y de noche, con el auxiliar NDS de producción.
La captura de Ondara muestra la AP-7 y la N-332 diferenciadas del
callejero. En 160 cuadros por versión con Node 8.16.2, la mediana de
órdenes en Ondara pasó de 5,34 a 4,97 ms y el p95 de 7,11 a 7,41 ms.
En Gandía los tiempos fueron 4,46 → 4,58 y 5,96 → 7,04 ms,
respectivamente. Son mediciones del PC con teselas cargadas. Queda
verificar la presentación y la lectura de la jerarquía en la MGU.

#### Grosor y contornos en el horizonte

El límite de proyección de 0,55 mantenía el ancho de las calles locales
en los primeros 95 píxeles de la escena de Ondara. El contorno pasaba
de ausente a completo al superar 0,35 px proyectados por lado. Esto
añadía aproximadamente 0,7 px de ancho de golpe al variar la cámara.

El perfil central usa un mínimo de 0,34 en calles y accesos, 0,44
en enlaces y 0,48 en colectoras. La proyección sigue aplicando 0,55
a arteriales, troncales y autopistas. En Ondara, en la fila 10,
el interior de una calle local pasa de 2,01 a 1,55 px y una colectora
pasa de 3,01 a 2,62 px. La autopista conserva 6,02 px. En la fila 430
coincide el ancho interior en todas las clases. El contorno recupera
su grosor y su opacidad suavemente entre 0,35 y 0,65 px. Se conserva
el orden de rellenos, cruces, puentes y túneles. La vista 2D usa su
grosor anterior y comparte la transición de contornos.

Se grabaron 120 cuadros por variante y encuadre con Node 8.16.2,
geometría BMW, poses equivalentes y temas alternados. Las capturas
locales `jerarquia-horizonte-*.png` aíslan la capa cartográfica.
Se comprobó la diferencia de lectura diurna y nocturna en Ondara,
Alboraia, Palma y Lorca, con un control adicional plano.

| Encuadre | Mediana antes → después (ms) | p95 antes → después (ms) | Mediana de palabras antes → después |
| --- | ---: | ---: | ---: |
| Ondara | 6,07 → 5,96 | 50,88 → 44,71 | 25.666 → 22.563 |
| Alboraia | 8,39 → 8,20 | 41,99 → 45,95 | 26.487 → 26.487 |
| Palma | 3,82 → 4,27 | 4,91 → 6,21 | 36.772 → 35.778 |
| Lorca | 4,22 → 4,26 | 6,23 → 6,61 | 69.261 → 69.261 |
| Lorca 2D | 3,34 → 3,35 | 7,53 → 8,29 | 20.201 → 20.201 |

La medición incluye las órdenes del mapa en el PC. Queda medir la
transferencia, el coste en el Renderer y la lectura en la unidad.
La suite pasó 868 pruebas por grupos. La prueba de desconexión del
auxiliar de AA agotó su plazo interno en la primera tanda y pasó al
repetir las cinco pruebas de esa batería por separado.

### Nombres durante una lectura parcial

Cada consulta BMD o Routing sustituía todos los nombres obtenidos por
esa fuente. El trabajador limita las lecturas a las referencias
prioritarias de la ventana y puede enviar una respuesta sin nombres
si la lectura auxiliar falla. El cambio de respuesta borraba rótulos
de calles cuya geometría seguía visible. El lector comprobaba la
generación y el producto correctamente, pero el consumidor trataba
una selección parcial como un callejero completo.

Ambas consultas acceden al mismo objeto BMW mediante la pareja
miembro regional e identificador. El cliente conserva un máximo de
768 textos recientes y 144 asociaciones de enlaces propietarios.
Solo se usan para la geometría elegida en la ventana vigente. La
llegada de una nueva lectura refresca las entradas que contiene y
mantiene las otras hasta que se alcance el límite o cambie el
producto cartográfico. Los objetos con textos o asociaciones sin
cambios conservan su revisión de etiquetas. Los POI y los nombres
de lugares mantienen su política de actualización.

En una captura de Ciutat Vella se cargaron las teselas, los nombres
y los POI con el auxiliar NDS de producción. Después de desplazar la
cámara 8,5 m hacia el este, la segunda respuesta entregó la geometría
y los POI. Para reproducir la lectura parcial se omitieron sus
campos de nombres de carretera de forma controlada. Antes se
perdían los cinco rótulos visibles. Con el cambio permanecen la
calle de la Paz, Comedias, Salvá, Poeta Querol y General Palanca
en día y noche. La prueba conserva también un escudo y el nombre
de dos tramos unidos de Routing durante una respuesta parcial,
comprueba que las entradas antiguas caducan al llenar la caché y
vacía los nombres cuando cambia el producto.

En movimiento sin omitir datos se probaron 18 poses por vista en
València, Orriols y Dénia. En esos recorridos no se observó pérdida
de un rótulo visible causada por el reemplazo del lote. La mediana y
el p95 de generación de órdenes en la vista 2D de València fueron
6,74 → 6,60 ms y 16,53 → 14,61 ms en el PC con Node 8.16.2. La
medición no incluye el tiempo de presentación en la MGU. Pasaron
827 pruebas y se verificó el catálogo de navegación.

#### Renovaciones de la misma geometría

En `f6180c9` la revisión del mapa avanzaba en cada respuesta de teselas. Una renovación
con los mismos datos podía decodificar de nuevo las vías de una tesela que había entrado
recortada por presupuesto y rehacer el dibujo de terreno y carreteras. `Routing` volvía
a enviar el callejero suplementario aunque el auxiliar conservase el mismo resultado.

La respuesta BMD identifica el contenido de cada red de vías mediante SHA-256. El
auxiliar puede omitir las coordenadas ya confirmadas para ese producto. Para Routing
usa el número de la solicitud que creó la selección vigente del auxiliar. Se conservan
los nombres, el relevo de etiquetas y su consulta por separado. Una confirmación que el
cliente no reconoce conserva lo que ya está visible y acorta el plazo de reintento.
Eliminar vías, cambiar de producto, cargar relieve distinto o incorporar una tesela
siguen invalidando el dibujo que corresponda. El cuadro mantiene su revisión anterior.

El auxiliar y el lector NDS de producción confirmaron las renovaciones en dos ventanas
reales y enviaron el paquete completo cuando se comunicó otro producto cartográfico.
Se reprodujeron después las mismas respuestas en el mapa principal, con 180 renovaciones
medidas por escena y cámara y tema fijos. Todas las órdenes coincidieron palabra a
palabra. El nuevo grabador reutilizó las vías ya dibujadas en las 360 renovaciones.

| Escena | Respuesta BMD, bytes completa → reutilizada | Respuesta Routing, bytes completa → reutilizada | Recibir y grabar en PC, p50 antes → después | p95 antes → después |
| --- | ---: | ---: | ---: | ---: |
| València | 331.664 → 253.790 | 69.737 → 265 | 5,116 → 0,647 ms | 14,266 → 1,564 ms |
| Lorca | 165.555 → 52.513 | 125.703 → 265 | 5,777 → 0,355 ms | 15,185 → 0,838 ms |

Las cifras de PC usan Node 8.16.2 e incluyen procesar las respuestas y reutilizar el
cuadro. Excluyen el lector NDS, el cálculo de las firmas, el transporte y la presentación.
El coste aislado de calcular las firmas de una renovación en el auxiliar tiene un p95
de 1,249 ms en València y 2,097 ms en Lorca, medido en el mismo PC.
El cambio de cámara sigue generando un cuadro nuevo. La mejora de cadencia en conducción
queda pendiente de medir en el i4.

### Continuidad de las calles de Routing

La caché anterior caducaba los miembros válidos al cabo de 60 s,
los volvía a consultar juntos y sustituía todo el conjunto aunque
fallara una lectura. Una tesela dañada podía omitir las calles que
solo aporta Routing. Si fallaban todos los miembros, el cliente
carecía de una respuesta explícita y podía esperar hasta 60 s para
el siguiente intento en una vista inmóvil.

Los miembros leídos correctamente se conservan dentro del producto
cartográfico detectado, con los límites de 12 teselas y 46.000
vértices. Se reintentan a los cinco segundos los miembros pendientes
y se conserva el callejero de los que ya respondieron. Una trama de
tesela con geometría inválida cuenta como lectura incompleta. El
cliente mantiene el dibujo si no llega geometría válida y retira el
complemento anterior cuando la vista confirma una cobertura vacía.
El cambio de producto invalida las teselas y el cliente conserva el
filtro de peticiones antiguas.

La regresión cubre dos miembros que comparten una tesela. El que
respondió conserva su geometría mientras el otro agota el plazo,
devuelve un bloque dañado y se recupera. Otra prueba comprueba el
reintento con la cámara quieta y la aceptación de una respuesta vacía
válida. En el replay con el lector de producción se conservó el
encuadre de Ciutat Vella y se adelantó 62 s el reloj de lectura. Se
marcó inválido el byte de cabecera topológica del bloque 629101685
si el lector volvía a pedirlo. La versión anterior hizo dos
consultas nativas de Routing y pasó de 1.783 a 739 polilíneas
complementarias enviadas. La versión nueva conservó las 1.783 y
necesitó una sola consulta. Las capturas muestran los caminos
interiores de la Glorieta y de las manzanas próximas. Pasaron 829
pruebas y la verificación de las diez interfaces. Queda validar la
presentación y la cadencia en el i4.

### Red vial de la vista regional

En el miembro E19 de Europe JOY 2026-4 se decodificaron las 90 teselas
de nivel 9 con datos. Su capa lineal incluye 1.436 tramos de autovía,
1.064 troncales y 10.389 arteriales. También se recuperaron 65 trazos
de ferri, 456 ejes de agua y 12 de canal. Se resolvieron 254 referencias
de carretera de la capa regional, entre ellas AP-7 y N-332. El nivel
11 aporta más detalle y se conserva para el acercamiento.

La cámara principal usa el nivel 9 alrededor de zoom 11,4, con una
banda de 0,18 niveles a cada lado. La ventana regional tiene prioridad
dentro del límite de 64 claves. El auxiliar usa el terreno y las vías
BMW de nivel 9 donde están presentes. Lee el nivel 11 en las regiones
sin esa cobertura o si la lectura regional fue incompleta. Se evita
duplicar las líneas de nivel 9 y 11 de una misma zona. Las vías
regionales se excluyen al comprobar el solapamiento con Routing de
detalle. El cuadro mantiene su selección previa.

En un catálogo con varios miembros, una sola lectura incompleta
activaba el respaldo detallado para toda la vista. Buena parte de ese
detalle se descartaba después al componer la red vial regional. El
trabajador aprovecha ahora la lista de teselas incompletas del lector
para conservar las regiones ya confirmadas. Ante una respuesta
incompleta sin esa lista, conserva el respaldo anterior. La regresión
cubre los niveles regionales 7 y 9.

Se reprodujo la lectura con el miembro BMW E19 y un catálogo local que
declara un segundo miembro inaccesible para una de cuatro celdas
regionales. De las 48 teselas detalladas de la ventana, antes se
pedían las 48 y ahora se piden las 12 de la región afectada.
Los datos recibidos del lector pasaron de 1.451.904 a 220.244 bytes.
Los 1.987 tramos seleccionados se mantuvieron en el mismo orden y con
las mismas coordenadas. Las mallas de las tres regiones sanas se
mantuvieron idénticas a una lectura sin incidencia. El ensayo se hizo
en PC con Node 8.16.2. Pasaron 932 pruebas de regresión. Queda validar
un cruce en la unidad.

Se reprodujeron València, Murcia y Baleares de día y de noche con
el lector de producción. En València a zoom 10,15, las vías
principales ocuparon 17 de 32 sectores del encuadre frente a 4 en
la versión anterior. Los datos serializados de teselas pasaron
de 1.645.325 a 596.861 bytes. En Murcia se ocuparon 29 sectores
frente a 4 y los datos bajaron de 1.720.457 a 478.818 bytes.
En 160 cuadros con teselas ya leídas, el p95 de generación de órdenes
en València pasó de 20,90 a 11,45 ms y en Murcia de 25,92 a 11,47 ms.
Son mediciones de Node 8.16.2 en PC. La vista de control de Ondara
a zoom 14,95 coincide píxel a píxel en ambos temas. Pasaron 831
pruebas y el contraste de las diez interfaces. Queda medir la
presentación y el coste de lectura en la MGU.

En una transición del mapa principal de 10,8 a 12,2, la selección
excluía el nivel 9 antes de recibir la red de detalle. Ahora cada
región conserva su red BMW en caché mientras ninguna tesela de
detalle seleccionada tenga una red vial que la sustituya. En ambos
casos se dibuja un único nivel por región. El búfer de dibujo también
se invalida cuando cambia la selección geográfica durante la pausa
de lectura, aunque la cámara se haya detenido y las teselas ya estén
en caché.

En una repetición con teselas BMW de Ondara, la 0.2.85 dibujó cero
trazos de autovía durante la espera y después de un error temporal.
El candidato dibujó 36 en ambos estados. Tras recibir el detalle,
ambos dibujos coincidieron píxel a píxel de día y de noche. En un
corte del mismo tramo de la AP-7, la distancia proyectada entre
calzadas fue de 0,15 px a zoom 10,8, 0,51 px a 12,2, 7,05 px a 16
y 64,76 px a 19,2. A 16 el relleno forma una banda continua de 17
píxeles. A 19,2 se distinguen dos rellenos de 21 píxeles cada uno.
Estas cifras corresponden al rasterizador del simulador y a ese
tramo. Queda verificar la transición con el renderer de la MGU.

Las líneas auxiliares del mapa principal tenían la misma transición
pendiente. El cargador conserva por separado los ferris, los cauces y
el ferrocarril de nivel regional mientras la selección de detalle de
esa región no contenga líneas de su clase. Una respuesta con calles
y ferrocarril puede actualizar esas capas y seguir mostrando los
ferris y cauces de la caché. Los canales ya seleccionaban el nivel
regional y conservan ese criterio.

En la repetición de 10,8 a 12,2, el lector BMW proporcionó teselas de
Dénia y Ondara. En la espera y después del error de lectura inyectado,
el candidato dibujó 184 trazos del estilo de ferri frente a Dénia y 74
del estilo de cauce en Ondara. En las mismas fases, la referencia
dibujó cero en ambas escenas. Al entregar una tesela de detalle,
los dos dibujos pasan a 19 trazos de ferri y 308 de cauce,
respectivamente, con el mismo resultado de día y de noche. Las
capturas de esta repetición ilustran la espera y la sustitución de una
tesela, y no representan la cobertura completa. La regresión incluye
una respuesta de detalle parcial y comprueba la selección de cada
capa sin duplicarla. Pendiente comprobar la presentación en la MGU.

Al ampliar la muestra de Dénia a toda la ventana solicitada, la
cartografía local devolvió 11 entradas de detalle, incluidas teselas
padre, y quedó una clave pendiente. La espera siguió dando 184 trazos
de ferri. Con el detalle recibido, ambos dibujos emitieron 129 y
coincidieron píxel a píxel en ambos temas.

En Ondara se resolvieron las 18 claves detalladas solicitadas.
En la espera, el candidato dibujó 131 trazos de cauce. Con el detalle,
las dos variantes dibujaron 966 y coincidieron píxel a píxel en ambos
temas. Las medidas cuentan órdenes, sin atribuirles tiempos de GPU
ni de presentación en la unidad.

#### Relevo de una red regional incompleta

Si un miembro faltaba desde la primera lectura, bastaba con que otro
aportara alguna carretera a la celda regional para que el mapa
descartara sus carreteras de detalle. El cargador usa la red detallada
para una celda regional pendiente cuando las 16 teselas hijas
solicitadas tienen una red completa. La condición excluye teselas
recortadas por presupuesto. Todas las carreteras de la celda se
sustituyen juntas para evitar duplicados y empalmes entre niveles con
distinta simplificación. Una red regional completa en caché conserva
su prioridad durante una incidencia posterior.

La reproducción usa la celda BMW `33914704` de nivel 9 y las 16 teselas
de nivel 11 del miembro E19. Se simula una entrega regional parcial
retirando parte de sus líneas originales. El mapa de referencia
selecciona 19 tramos de autovía, troncal o arterial. El candidato
selecciona 176, con las coordenadas y el orden exactos de una lectura
completa del detalle. Al entregar la celda regional íntegra, ambas
implementaciones seleccionan los mismos 116 tramos principales. Los
recuentos corresponden a la selección geográfica previa al recorte
de pantalla. Las capturas `relevo-red-regional-*.png` son del dibujo
de carreteras a zoom 10,4 en el PC, con los estilos diurno y nocturno.

Pasaron 933 pruebas de regresión y la carga del módulo en Node 8.16.2.
Queda medir este relevo con lecturas reales en la MGU.

#### Continuidad al recibir una ventana incompleta

En Dénia quedó sin leer la tesela de detalle `134384259`. La copia
regional y una segunda lectura íntegra sitúan en esa tesela los
cuatro tramos de salida del puerto. La capa de ferris abandonaba el
nivel regional al recibir una tesela de mar de la misma región y
quedaba un corte cerca de tierra. El lector ahora distingue una
lectura lineal incompleta de un problema exclusivo de terreno.
Si falla el decodificador de líneas, esa respuesta no se guarda
como una tesela vacía confirmada.

El cargador conserva la capa regional si una de sus líneas atraviesa
una tesela de detalle pendiente cuya geometría no está confirmada.
Conmuta la capa por región para evitar superponer trazados de dos
niveles que tienen distinta simplificación. Las capas que no cruzan
la tesela pendiente pueden usar el detalle. Si ya hay detalle
completo en caché, un nuevo error de lectura no lo degrada. La
comprobación geométrica se ejecuta al reconstruir la selección de
teselas, solo si hay una lectura incompleta.

Con cartografía BMW de Dénia, la entrega incompleta reducía los
trazos de ferri de 184 a 129. El candidato conserva 184 en esa fase.
Tras reponer la tesela con una lectura válida, los dos dibujos
emiten 180 trazos y coinciden píxel a píxel, de día y de noche.
La regresión cubre el error en el lector, el relevo de la capa y
una segunda lectura parcial con la tesela ya en caché. Los datos
proceden del lector de producción y la presentación se comprobó
en el simulador de PC. Falta verificar el mismo escenario en el i4.

#### Punteado continuo entre teselas

La captura detallada de Dénia permitió separar la ausencia de
geometría del reinicio del punteado.
En la muestra anterior faltaba `134384265`, que una lectura
individual devolvió con sus dos trazos de ferri. En Windows, al
repetir la misma ventana con diez claves, el lector algunas veces
devolvió las doce entradas, incluidos los padres, y otras agotó el
plazo de 1.250 ms. En la repetición instrumentada el proceso terminó
con SIGTERM y cero bytes. El límite de 8 MiB del paquete no se
alcanzó en esa llamada. Estos tiempos pertenecen al PC. Se conservó
el plazo del lector y la recuperación del mapa para ventanas
incompletas.

Tras reponer las teselas de enlace, se verificaron cuatro referencias
de travesía de BMW. Los catorce fragmentos se ensamblan en cuatro
polilíneas cuando comparten referencia y extremo exacto, conservando
bifurcaciones, puntos sin referencia y extremos separados. La
selección se ensambla una vez por revisión de caché. Los segmentos
geográficos coinciden antes y después. La representación pasa de 83
a 73 vértices al compartir los extremos.

En el encuadre 2D a zoom 12,2, reiniciar el punteado en cada tesela
unía dos guiones en marcas de hasta 11,54 px. Con una fase por
travesía, los guiones interiores de las cuatro referencias llegan
a 6 px y sus huecos máximos a 8 px, según el estilo existente. Se
inspeccionaron las capturas de día y de noche. Queda comprobar la
composición en el i4.

#### Lectura nativa interrumpida después de entregar teselas

El lector de BMD emite cada tesela con una cabecera independiente.
Cuando el proceso terminaba con error, el lanzador descartaba toda
la salida, incluidas las teselas completas. Ahora el mapa principal
valida y conserva los registros completos recibidos. Una cabecera
parcial o una carga que termina antes de su longitud declarada deja
la clave pendiente. Si la tesela depende de varios miembros, todos
deben completar su parte antes de guardarla en caché como verificada.

La repetición de Dénia usa la salida del lector de producción y
simula una interrupción tras cuatro registros completos y uno
truncado. La referencia conserva cero teselas y pide de nuevo las
doce claves. El candidato conserva cuatro y solo pide las ocho
pendientes. La imagen tras el reintento coincide píxel a píxel en
los dos temas. La copia de PC se obtuvo con margen extra para
arrancar el lector local. El código instalado conserva los plazos,
el tamaño máximo de salida y la política de reintento. Falta medir
en la MGU la frecuencia de este fallo y su impacto en la primera
imagen.

### Localidades en la vista regional

En Europe JOY 2026-4 E19, los bloques BMD de atributo `0x96` con
destino 9 enlazan identificadores del rango de puntos del grupo
`0x02` con objetos de `namedObjectTable`. Se cotejaron 3, 14, 152 y
432 referencias de localidades en los niveles 3, 5, 7 y 9. La
selección usa los identificadores exactos del miembro cartográfico
y el tipo BMW `0x0009` para municipios. El nivel mide la presencia
en la cartografía a distintas escalas. El registro `0x000a` conserva
el tratamiento de núcleo a escala local.

El auxiliar consulta los padres regionales de las teselas de la
ventana en lotes de hasta 32. Conserva hasta 128 claves por miembro
y un máximo de tres miembros. Devuelve los nombres en una respuesta
posterior a la geometría. Si cambia la ventana, deja de abrir nuevos
lotes de la lectura anterior. Si falta un bloque, la lectura de
nombres urbanos conserva su escala habitual. En la vista alejada,
el auxiliar transmite solo municipios con nivel BMD comprobado.

En el replay se usaron el lector de producción y las posiciones y
nombres BMW de ese miembro, con referencia al commit `27ac124`.
València y Palma aparecen en zoom 10,15, Alicante en 10,65 y Dénia
en 11,24. En cada pareja se mantuvieron cámara, tema y controles.
En València, la lista de nombres pasó de 267.352 a 24.902 bytes al
filtrar el resultado regional en el auxiliar. En los 160 fotogramas
medidos por muestra, el p95 de generación de órdenes pasó de 12,50
a 13,91 ms en València y de 7,36 a 7,17 ms en Dénia, entre el
commit base y la versión final. Son medidas del simulador en PC.
La regresión valida la prioridad por nivel, el ámbito del
identificador, un punto fuera de su rango, la reutilización de
lecturas, el cambio de producto y el descarte al mover la cámara.
Pasaron 832 pruebas, la carga con Node 8.16.2 y el contraste de
las diez interfaces.

#### Jerarquía por clases de población

El lector de producción enlaza el atributo BMD 0xac, destino 9, con el
mismo ID de punto que usa el atributo de nombres 0x96. El símbolo
ndslib_CStandardAttributeValue_getPopulation de libnav_ndslib.so
comprueba el selector en 0x23978f y lee un byte en 0x239804. La variante
Premium comprueba el mismo selector en 0x22d859. El hash del binario es
37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce.

En Europe JOY 2026-4 E19 se inspeccionaron 2.337 bloques de los niveles
3, 5, 7, 9, 11 y 13. El lector acepta 2.294 con el patrón verificado
de presencia dispersa y clase de cuatro bits alineada. Los otros 43
conservan el nombre y la prioridad por nivel. La muestra sitúa València
en clase 5, Alicante y Palma en 4, Gandia en 3, Dénia en 2 y Ondara en 1.
Son categorías cartográficas; no expresan cifras de habitantes.

La pantalla principal distingue las clases 0 a 5 con tamaños de 17 a
25 y las usa como criterio de prioridad al compartir espacio a igual
escala. El nombre sigue entrando a la escala que acredita su nivel BMD.
La comprobación de colisiones, la caché y el ciclo de lecturas se mantienen.
Los datos ausentes, incompatibles o contradictorios conservan el criterio
por nivel. La regresión reproduce la clase cero, un bloque ilegible y
dos nombres para un único hueco.

En la comparación diurna y nocturna con 5b25137, València conservó
25 y Alicante 23. Dénia quedó en 19 y Ondara en 18, frente a 21 para
ambos antes. El paquete de nombres del replay de Dénia pasó de 6.740 a
7.520 bytes. Durante la misma pasada se alternaron 160 fotogramas
medidos por versión y muestra. El p95 de generación de órdenes pasó
de 51,31 a 45,52 ms en València, de 24,94 a 20,67 ms en Alicante y de
21,49 a 18,84 ms en Dénia. Son valores de una sesión del simulador
en PC. Queda medir el coste y confirmar la legibilidad en la MGU.

El análisis independiente de NavigationBasic, SHA-256
6c58158c13a7d6fe641319a46550b29553209c03572b7c45a52c1be12c8490f5,
sitúa CFormOfWayReceiver en 0xb6dcf4. Su constructor en 0xb6ddec y su
consumidor en 0xb3150d recorren los selectores 1, 0x4f, 6 y 0x3e. Es el
contrato del receptor de navegación. Falta demostrar su vínculo con las
líneas de dibujo BMD para usarlo en ramales o accesos del mapa.

#### Nombres de barrios y zonas locales

El miembro E19 contiene 336 objetos `0x0015` que el lector anterior
omitía. Se verificaron tres variantes de colección, de uno a tres
nombres, y sus coordenadas NDS. En el área de cotejo de València hubo
83 puntos BMW. De ellos, 82 caían en los polígonos municipales de
barrios y 78 coincidían también por el nombre o por una variante.
Entre los cuatro restantes están «Orriols» frente a «Els Orriols» y
otras diferencias de grafía. Solo cuatro nombres coincidían con el
distrito que contiene el punto. El tipo BMW también abarca zonas
locales sin categoría administrativa acreditada. El nombre primario
y su anclaje se leen del catálogo BMW. Los límites municipales solo
se usaron en el cotejo. [Barrios del Ajuntament de València](https://opendata.vlci.valencia.es/es/dataset/barris-barrios) · [Distritos del Ajuntament de València](https://opendata.vlci.valencia.es/dataset/districtes-distritos).

El atributo BMD `0x96`, destino 9, enlaza 313 de esos nombres por ID
dentro de su miembro. En 101 casos el primer nivel es 11 y en 212 es
13. El trabajador anota el nivel más amplio al leer la tesela para el
mapa, con una caché de 4.096 referencias por producto. El nivel 11
entra en torno a zoom 14,45, el 13 a 15,3 y, si falta el enlace, se
emplea 15,65. Se aplica el fundido de escala de los demás rótulos y se
retiran en torno a 17,9. La prioridad del barrio queda por debajo de
municipios y núcleos. Se aplican las colisiones y la distancia para
nombres repetidos del motor existente.

El lector amplía `map-names-with-neighbourhoods` con hasta 1.024
registros `0x0015` por miembro. En E19, la respuesta pasó de 329.009 a
343.709 bytes. El comando anterior devolvió los mismos bytes en E19,
E35 y EAA. E35 y EAA carecían de este tipo en las muestras examinadas.
Funcionó con GLIBC 2.27 en QEMU y el ELF conserva como máximo símbolos
GLIBC 2.14. El SHA-256 de `nds-read` es
`d323513046f771628aa836c31b05618300eedbb9c78099c56c24c97533e3070a`.

Con el auxiliar de producción y la muestra BMW, se vieron Benicalap,
Torrefiel, Sant Llorenç y Camino de Vera a zoom 14,84. Gran Vía y Sant
Francesc aparecieron de noche a zoom 15,65. En Alicante se vieron
Carolinas Bajas y Mercado a zoom 15,53. Los controles de València a
zoom 13,55 y Orriols a 18,2 coincidieron píxel a píxel con `f3f8911`.
Pasaron 965 pruebas y la sintaxis y carga de los módulos cambiados
con Node 8.16.2. En la repetición aislada de 60 cuadros por escena,
el p95 de generación de órdenes pasó de 7,89 a 10,33 ms en el norte
de València y de 7,00 a 6,39 ms en el centro. La medida es del PC.
Queda comprobar la densidad y la cadencia al conducir en la MGU.

#### Alternativa al cubrir el anclaje de una población

En `7931967` se ocultaba uno de los candidatos antes de comprobar las colisiones.
Si una tarjeta cubría el anclaje elegido por el zoom, desaparecía el nombre incluso
con el otro anclaje visible. El navegador principal agrupa las dos posiciones solo
cuando el núcleo referencia el identificador de su municipio BMW en el mismo miembro
y ambos nombres coinciden. El anclaje preferido pasa por el cálculo de ocupación
primero. El otro puede usar espacio si el primero no llega a colocarse. Una posición
colocada marca el grupo y evita repetir el rótulo.

Se conserva la banda de zoom de 15,35–15,65. La preferencia dentro de la banda queda
asociada al grupo, de modo que usar el anclaje alternativo mientras hay un panel
abierto no cambia la preferencia al cerrarlo. La regresión tapa y destapa ambos
anclajes, cruza la banda y conserva una población homónima con un ID distinto.

Se usaron nombres y coordenadas BMW de Silla, San Javier y Alhama de Murcia con la
misma cámara a zoom 16,05. Cada secuencia tiene 120 poses sin cobertura, 120 con un
panel de ensayo de 210 × 130 px y 120 tras retirarlo. En las tres escenas se pasó de
120 / 0 / 120 apariciones a 120 / 120 / 120. La captura local
`poblacion-cubierta-silla.png` muestra el anclaje municipal conservado junto a la V-31.

| Escena | Cálculo de rótulos en PC, p50 antes → después | p95 antes → después |
| --- | ---: | ---: |
| Silla | 0,767 → 0,718 ms | 5,558 → 8,693 ms |
| San Javier | 1,264 → 1,159 ms | 10,618 → 18,150 ms |
| Alhama de Murcia | 1,481 → 1,555 ms | 21,157 → 18,547 ms |

Ensayo alternado en Node 8.16.2. Una repetición de Silla devolvió un p95 de
1,972 → 2,335 ms con el mismo resultado de colocación. La variación limita la
comparación del coste en PC. Queda validar la presentación en la MGU al abrir y
cerrar paneles reales.

#### Retorno del anclaje de población tras una lectura incompleta

Si un anclaje quedaba fuera del encuadre o faltaba en una respuesta
de teselas, el grupo dejaba de estar entre los candidatos y perdía su
preferencia de zoom. Al recibir los dos puntos otra vez, el mapa
podía dejar el rótulo en el punto alternativo pese a seguir en la
misma banda. El navegador conserva la preferencia de hasta 64 grupos
recientes. Si el zoom atraviesa un extremo durante la ausencia,
actualiza también esos grupos. El otro anclaje sigue disponible
durante la ausencia del preferido.

Con los puntos BMW de Silla, San Javier y Alhama de Murcia, se entró
desde zoom 15,72, se mantuvo el encuadre a 15,45 y se retiró y repuso el
núcleo de la respuesta en cada escena. La referencia mantuvo el anclaje
alternativo, a 270, 148 y 133 píxeles lógicos, respectivamente. El
candidato volvió exactamente a la posición elegida al principio. En
las tres escenas se dibujó un nombre durante la ausencia. Las capturas
`anclaje-al-recuperar-silla-*.png` usan fondo BMW y comparan ambas
posiciones con la misma cámara en día y noche. La regresión incluye
un cambio de zoom mientras faltan ambos puntos, un homónimo independiente
y el caso de los paneles. Pasaron 933 pruebas y la carga en Node 8.16.2.
Queda comprobar un cambio de cobertura en la MGU.

#### Entrada de nombres de vía tras el primer dibujo

Los nombres y escudos que llegan después del primer dibujo aparecían
con toda su opacidad en el primer cuadro. Al situar por primera vez
un nombre de vía de fondo, el mapa principal aplica un fundido de
160 ms con la misma curva que usa al recolocar un rótulo. El tiempo
de inicio se conserva si se recalculan las posiciones sin desplazar
el rótulo a otro tramo. La primera composición y los nombres del
guiado se presentan directamente.

En Orriols se leyó el fondo BMW y se reprodujo la llegada de los datos
de nombres con un primer lote de 30 líneas y un segundo con las 148
líneas. Los tres nombres iniciales se mantuvieron a opacidad completa.
Los cuatro nuevos pasaron de aparecer completos en el primer cuadro
a una opacidad del 50 % a los 80 ms. A los 170 ms la imagen final
coincidió píxel a píxel con la referencia en día y noche. El ensayo usa
el compositor de PC y Node 8.16.2. Las capturas locales
`entrada-rotulos-orriols-*.png` guardan 0, 80 y 170 ms de ambas versiones.

Pasaron 934 pruebas. La regresión mide la opacidad de un nombre y un
escudo, una actualización de cámara durante el fundido, la primera
composición y la entrada inmediata del nombre de la maniobra. Queda
comprobar la cadencia y legibilidad en la MGU.

#### Fundido independiente de escudos repetidos

El fundido de los escudos se guardaba por identificador de carretera.
Una segunda copia heredaba la opacidad de la primera y podía aparecer
directamente al 100 %. Si seguía colocada una copia, también se descartaba
el fundido de salida de las demás. El mapa principal conserva el anclaje
anterior por carretera para elegir posiciones y asocia cada fundido al
escudo previo de la misma referencia reproyectado a 25 px o menos. Una
copia empieza desde la opacidad visible si vuelve al mismo tramo durante
su retirada. La salida requiere cartografía vigente, espacio libre y la
misma separación mínima respecto a los escudos activos.

La regresión comprueba entrada, salida, inversión a mitad del fundido y
desaparición inmediata al retirar la fuente. `node --test --test-concurrency=1
emulator/split/*.test.js` completó 973 pruebas. La sintaxis y la carga del
módulo pasaron en Node 8.16.2. Con el lector NDS y la fuente de producción,
se cotejaron 600 cuadros en Lorca, Elche, Cartagena y Alicante. Las 19
entradas de escudos repetidos registradas se suavizaron. Se conservó
también una salida mientras quedaba visible otra copia. Las posiciones
activas fueron idénticas en ambas versiones. El p95 de este paso en el PC
con Node 8.16.2 quedó entre 2,65 y 4,86 ms, frente a 2,16–4,28 ms en la
referencia. La captura local `comparativa-fundido-escudos.png` muestra la
entrada de un segundo escudo de la A-7 en Lorca. Queda medir la cadencia
del fundido en el i4 con cambios de cámara y cobertura.

#### Cobertura y recorte de las capturas del mapa principal

Las primeras capturas del fundido en Orriols habían usado el
reproductor genérico de `kit_record`. Se repitió la escena con el
adaptador `emulator/split/software-renderer.js` y las mismas órdenes
BMW. En un rectángulo de 50 × 52 píxeles dentro del parque, el
reproductor genérico devolvía 16 colores de día y 10 de noche. Con
una sola cobertura por arista, los 2.600 píxeles tienen el mismo
color en cada tema. Las líneas eran visibles en la captura y
dependían del reproductor de PC.

El ensayo también puso de manifiesto que el adaptador perdía el
recorte anterior si llegaba un segundo `CLIP` antes de `NOCLIP`.
Asimismo descartaba el último rectángulo si seguía activo al
terminar el cuadro. Ahora conserva lo dibujado antes de reemplazar
el rectángulo y al finalizar. Los extremos de las coordenadas
lógicas se convierten con piso para el inicio y techo para el fin,
como `OP_CLIP` de Renderer 0.6.32 en la revisión `4e4f11c`.
La regresión usa rectángulos consecutivos, coordenadas fraccionarias,
un paso de composición en coordenadas físicas y un último recorte
activo. [Implementación de Renderer](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/src/gfx.c#L1218-L1229).

Pasaron 935 pruebas. Las capturas regeneradas
`entrada-rotulos-orriols-raster-corregido-*.png` mantienen los tres
nombres iniciales y el fundido de los cuatro nuevos. A los 170 ms
ambas imágenes siguen coincidiendo píxel a píxel en día y noche.
Esta comprobación corresponde al compositor de PC.

#### Atenuación de los nombres de vías en los bordes

Al mover la cámara, la caja de lectura de un nombre podía pasar de
estar totalmente visible a quedar excluida por el borde. El mapa
principal atenúa los nombres de vías y sus escudos a lo largo de los
últimos 18 píxeles lógicos de espacio disponible. La distancia usa
la caja de lectura completa y su rotación. El fundido se aplica junto
con la opacidad de zoom y entrada. La selección de la maniobra
conserva su contraste hasta el límite de recorte.

En PC se reprodujeron 161 poses sobre el callejero BMW de Orriols
con el viewport de etiquetas de la pantalla principal. En el
encuadre de cotejo se mantuvieron las cinco posiciones de lectura.
Tres conservaron su opacidad y las dos próximas al borde pasaron a
aproximadamente el 63 % y el 15 %. Las capturas locales
`rotulos-borde-orriols-*.png` comparan el mismo encuadre en día y
noche. Pasaron 936 pruebas. La regresión mide nombre, escudo,
salida completa del campo y contraste de la maniobra. Sigue
pendiente el paso en movimiento en la MGU.

#### Cambio de encuadre fuera de la cobertura consultada

La cámara se actualizaba antes de que venciera el intervalo de 250 ms
para consultar teselas. Si el encuadre no intersectaba la vista
anterior, el mapa ya tenía la nueva proyección pero aún consultaba las
teselas de la zona de origen. Sin una petición activa, el panel
indicaba que la zona no estaba disponible. Un regreso a una zona
presente en caché esperaba el mismo intervalo.

El mapa principal recuerda el área consultada en coordenadas Mercator.
Si el encuadre nuevo queda fuera de ella, actualiza en el acto las
teselas seleccionadas y solicita la ventana al trabajador. Los
encuadres que se solapan siguen agrupando lecturas y el trabajador
mantiene una petición activa. Un regreso puede usar los datos en
caché en el mismo cuadro.

En Node 8.16.2 con el catálogo de ensayo BMW E19 se reprodujo
un cambio de Dénia a Palma a zoom 15,8. La petición empezó a los
234 ms en la referencia y en el primer cuadro con el cambio.
En esa ejecución, el primer mapa disponible llegó a los 735 y
464 ms, respectivamente. Una vez recibida toda la cobertura, las
imágenes de Palma coincidieron píxel a píxel. Al volver a Dénia
25 ms después de actualizar la cobertura de Palma, la referencia
dejó el mapa sin dibujar durante la espera y el candidato dibujó
el contenido en caché. Se guardó la captura
`recentrado-denia-palma-despues-regreso.png`.

Pasaron 937 pruebas y la carga del módulo en Node 8.16.2.
La regresión comprueba el movimiento cercano, el salto con carga
y el retorno inmediato a teselas cacheadas. Las latencias del PC
no miden el Renderer del i4.

### Coste del dibujo en panorámicas densas

El perfil de V8 de Node 8.16.2 toma 5.578 muestras al generar
órdenes del mapa principal con las teselas BMW ya leídas. El dibujo
del terreno ocupa el 12,3 % de las muestras y el de las vías el 11,5 %.
La conversión al suelo y a pantalla y la escritura de los rellenos
aplazados aparecen también entre las operaciones más repetidas.

#### Proyección de ferrocarriles y ferris

El replay de arranque del mapa central en Node 8.16.2 produjo 8.771 muestras de V8.
El dibujo de vías y sus proyecciones seguían entre las tareas con más muestras. Las
líneas discontinuas proyectaban los dos extremos por tramo incluso cuando el anterior
ya se había calculado. El mapa principal conserva el vértice de unión en coordenadas
de suelo y pantalla. Usa el recorte de perspectiva si un extremo cruza el plano
cercano. Prueba los bordes antes de recortar en pantalla y mantiene la fase de los
guiones aunque una parte de la línea quede fuera del panel.

Comparación con `5d77223` en Windows y Node 8.16.2. Se usaron líneas NDS de la misma
ventana, 100 poses de calentamiento y 640 medidas por escena. En cada pareja se alternó
el orden y se compararon todas las órdenes en las 740 poses. Las cuatro escenas
coincidieron palabra a palabra en ambos temas.

| Escena | Capa de tren y ferri p50 antes → después | Capa de tren y ferri p95 antes → después |
| --- | ---: | ---: |
| València 3D | 0,9222 → 0,7660 ms | 1,3670 → 1,0853 ms |
| València 2D | 0,4720 → 0,3778 ms | 0,6465 → 0,5350 ms |
| Cartagena | 0,2837 → 0,2323 ms | 0,4826 → 0,4073 ms |
| Dénia, ferri | 0,1256 → 0,0960 ms | 0,2119 → 0,1627 ms |

En el grabador del mapa completo, las 780 parejas de órdenes también fueron iguales.
En 180 poses medidas por escena, el p95 de generación del mapa completo pasó de
17,691 a 16,422 ms en València 3D, de 17,391 a 17,633 ms en Cartagena y de 4,073 a
4,184 ms en Dénia. La reducción medida corresponde a la capa de líneas discontinuas.
La latencia del compositor y los máximos durante la carga en MGU siguen pendientes.

#### Proyección y relleno de carreteras

La proyección prepara suelo y pantalla en la misma llamada para el
terreno y las vías. Los vértices con longitud cercana al centro
requieren una resta exacta en vez del cálculo general del resto.
El grabador reutiliza los rellenos aplazados en un búfer de doble
precisión. Se mantienen los recortes, el orden de bordes y rellenos
y los remates planos en las bocas de túnel. Las regresiones cubren
el antimeridiano, vértices detrás de la cámara, la ampliación del
búfer y su reutilización con menos segmentos en el fotograma siguiente.

Comparación contra `efedabd` con Node 8.16.2 en Windows y 180 muestras
medidas por escena y versión, alternando el orden de cada pareja.
Las teselas y las poses son las mismas. Los tiempos se refieren a
generación de órdenes, con la lectura de teselas fuera de esta fase.

| Escena | Mediana antes → después (ms) | p95 antes → después (ms) |
| --- | ---: | ---: |
| Palma | 11,52 → 10,07 | 19,49 → 17,70 |
| l’Albufera | 13,03 → 10,06 | 26,00 → 22,38 |
| València | 16,58 → 14,30 | 30,83 → 27,87 |
| Ondara 2D | 2,61 → 2,09 | 4,47 → 4,13 |

La repetición de València da 15,33 → 12,20 ms de mediana y
29,83 → 23,13 ms en p95. La de l’Albufera da 22,89 → 19,93 ms
y 41,91 → 31,60 ms. En ambas series, las órdenes coinciden palabra
a palabra en 2.340 cuadros, incluidos giros, inclinación, cambios de
tema y una escena hasta el zoom máximo 19,2. Pasaron 841 pruebas,
la carga con Node 8.16.2 y el contraste de las diez interfaces.
Queda medir CPU, transferencia y presentación en la MGU.

#### Memoria para contornos y rellenos de carretera

La descomposición del enlace de la V-30 registró 86.026 palabras en
la capa de vías, 85.925 de ellas en órdenes LINE. El terreno y los
trazos auxiliares emitieron 13.676 palabras. Reutilizar la proyección
de vértices compartidos evitó 2.332 de 13.060 llamadas. En ese primer
ensayo, la mediana de la capa de vías aumentó de 7,67 a 8,67 ms.
Se descartó esa caché.

Para pintar los contornos antes de los rellenos, se guardaban
coordenadas y color en Float64Array y después se convertían a órdenes.
Ahora se graban los rellenos en su formato de salida de 32 bits. Se
reutiliza un grabador auxiliar con una capacidad inicial de 8 KiB.
El recorte, el cálculo de las bocas de túnel y las posiciones y anchos
se resuelven con la misma precisión antes de empaquetar cada primitiva.
Se mantiene el orden de las capas y de las órdenes dentro de cada una.

Comparación alternada con 99c22ad en Node 8.16.2. Se usaron las mismas
vías BMW y se comprobaron las órdenes palabra a palabra en 300 poses
por escena. La captura completa de la V-30 coincide antes y después,
también en su SHA-256. Las reservas se midieron en los búferes de
relleno mantenidos por el proceso. Los tiempos se refieren a generación
de órdenes de la capa y del mapa en PC, con teselas ya leídas.

| Escena | Búfer de relleno antes → ahora (KiB) | p95 vías antes → ahora (ms) | p95 mapa antes → ahora (ms) |
| --- | ---: | ---: | ---: |
| l'Albufera | 192 → 64 | 2,43 → 2,49 | 7,97 → 10,17 |
| Ciutat Vella, zoom 19,2 | 12 → 8 | 0,72 → 0,80 | 5,77 → 5,07 |
| AP-7 en Ondara | 384 → 128 | 5,51 → 5,65 | 13,68 → 13,18 |
| Enlace V-30 | 384 → 256 | 9,17 → 8,98 | 22,97 → 21,89 |

El ahorro demostrado es de memoria para la preparación de órdenes.
El tamaño de las órdenes enviadas se conserva. Los tiempos varían
según el encuadre y no acreditan una mejora general de latencia.
Pasaron las 939 pruebas y la carga con Node 8.16.2. Queda medir el compositor y el uso de memoria del proceso en la MGU.

#### Descarte temprano de vías en perspectiva

La envolvente rectangular de la consulta abarca las esquinas del
encuadre inclinado donde no se ve el mapa. El dibujante proyectaba
vías enteras de esas esquinas antes de poder descartarlas. En 3D
comprueba ahora la caja de cada vía contra el cuadrilátero real de
suelo. Solo descarta si una arista del perímetro deja la caja entera
fuera. Si la proyección cruza el horizonte o la caja no se puede
situar entera en la misma vuelta del mundo, conserva el recorte
anterior. El recorte fino queda activo. La planta conserva el cálculo
anterior, igual que cauces, ferris, ferrocarril y mapa del cuadro.

Se alternaron las dos versiones en el mismo Node 8.16.2 de Windows,
con el mismo mensaje del lector BMW E19 y 320 poses por escena. Se
compararon todas las palabras de las órdenes de carretera. La
instrumentación contó proyecciones cada diez poses. Los tiempos se
midieron sobre el dibujante vial, desde la pose 71, y no incluyen GPU.

| Escena | Vértices proyectados en 32 poses, antes → después | Mediana de dibujo vial | Percentil 95 de dibujo vial |
| --- | ---: | ---: | ---: |
| Sierra Espuña, 3D | 209.248 → 136.745 | 3,365 → 3,109 ms | 6,514 → 6,552 ms |
| AP-7 en Ondara, 3D | 283.808 → 196.498 | 4,883 → 4,685 ms | 5,977 → 6,058 ms |
| V-30, 3D | 417.920 → 286.157 | 3,667 → 3,327 ms | 6,343 → 5,641 ms |
| l’Albufera, planta | 96.800 → 96.800 | Control | Control |
| Ciutat Vella a zoom 19,2, planta | 6.976 → 6.976 | Control | Control |

Coincidieron las órdenes de las 1.600 poses. La captura completa
coincidió también en Sierra Espuña, la AP-7, la V-30 y l’Albufera.
Las capturas completas de Ciutat Vella se tomaron con distinto número
de respuestas del auxiliar, por lo que allí la comparación se limita
al par controlado de órdenes viarias. El tiempo total por cuadro fue
variable. La reducción de vértices proyectados está medida y queda
pendiente comprobar su efecto en CPU y cadencia en la MGU.

La regresión cubre un túnel fuera del plano visible y un puente que
lo atraviesa, incluido un encuadre que cruza el antimeridiano. Verifica
que se descarta antes el túnel y que las órdenes visibles coinciden.

### Red vial al girar dentro de la misma ventana

El conjunto de teselas solicitadas puede conservarse al girar
la cámara. La selección de vías del paquete está limitada a 40.000
vértices. Al entrar una tesela que había quedado fuera de esa selección,
la vigencia del paquete impedía completar su callejero.

El navegador principal comprueba de nuevo las teselas de la proyección
y las clases de líneas activas al cambiar de escala. Solo pide las
teselas recortadas que ganan prioridad o que necesitan una clase nueva.
La respuesta envía las clases visibles a esa escala. Se actualizan
esas clases y se conservan las demás si ya están en caché.
La lectura complementaria se limita a cuatro teselas y a una petición
cada 800 ms. Conserva el terreno, los nombres y los modelos de la
petición principal. El cliente verifica la ventana, el producto y la
visibilidad antes de convertir las coordenadas. Una respuesta recortada
no sustituye la red que ya se puede dibujar. El caso de zoom y la
salida de la vista durante la petición tienen una regresión con reloj
simulado.

En l’Albufera, un giro de 25° a 27° a zoom 12,35 conservó las 64
teselas de la ventana. La lectura complementaria de dos teselas
recuperó 36 tramos principales de la tesela que acababa de entrar en
el margen de proyección. La respuesta ocupó 31.564 bytes y llegó
en 369 ms en el PC con Node 8.16.2. Como las nuevas vías todavía
quedaban fuera del área dibujada, ese ángulo coincide píxel a píxel.
En Benimaclet, un giro de 204° a 236° a zoom 12,55 deja invariables
las 54 teselas solicitadas. Vuelven a verse vías alrededor de
la CV-35 y el sur de València. En una de las teselas, el auxiliar
entrega 93 tramos principales que faltaban. Las tres respuestas
complementarias suman 338.886 bytes y tardan 338, 84 y 52 ms en el
PC, incluido el tránsito por el proceso de la interfaz. Ninguno de
los dos giros provoca una nueva lectura de la ventana completa.
Pasaron 839 pruebas y el contraste de las diez interfaces. Queda
medir la llegada y la presentación en la MGU.

### Contraste diurno de vías locales y de servicio

En las capturas del mapa principal, el contorno de algunas vías
locales se perdía sobre el fondo claro. El caso más próximo al fondo
era el de las vías de servicio sobre zonas industriales. Se eligieron
tres tonos de contorno diurno en `map-style.js`, según la clase.
La colectora sigue por encima de las calles locales en contraste.
Las medidas usan la razón de luminancia relativa del color del
contorno sólido y el fondo. El grosor proyectado y la cobertura
parcial afectan al contraste percibido en un fotograma.

| Clase | Contorno diurno | Sobre suelo urbano, antes → después | Sobre suelo industrial, antes → después |
| --- | --- | ---: | ---: |
| Servicio | `#CFD6D1` | 1,12 → 1,23 | 1,03 → 1,13 |
| Vía sin clase | `#C0CBC7` | 1,26 → 1,39 | 1,16 → 1,27 |
| Local | `#B9C6C1` | 1,33 → 1,47 | 1,21 → 1,35 |
| Colectora | `#B4C3C8` | 1,51 → 1,51 | 1,38 → 1,38 |

El lector de producción suministró la misma respuesta BMD a ambas
versiones. Se compararon Orriols, Dénia y Fuente del Jarro en planta
y Orriols en perspectiva de 66°. Se inspeccionaron las capturas de la
capa vial. El número de palabras de dibujo coincidió en los cuatro
encuadres y todas las imágenes de noche coincidieron píxel a píxel.
El ensayo se realizó en PC con Node 8.16.2. Pasaron 937 pruebas.
Queda observar el contraste diurno en la pantalla del coche.

#### Contraste de vías locales al entrar en la escala de barrio

En Sierra Espuña a zoom 14,5, la capa vial emitía 3.043 trazos en
perspectiva y 1.544 en planta. Todos eran de clase local. El blanco
entraba con baja opacidad y el contorno desaparecía por debajo del
umbral de grosor proyectado. Una prueba con un tono intermedio gris
mejoró el contraste a distancia, pero lo redujo durante la transición
al blanco. Se descartó tras comparar Sierra Espuña y la V-30.

La variante final aplica `1 - (1 - t)^3` a la entrada diurna de
aquellas vías, manteniendo el intervalo de zoom, grosor, color y
reducción por velocidad. Los túneles y el tema nocturno conservan
su curva. Las mediciones usan la misma geometría local BMW E19 y
un panel de 1.042 × 468 píxeles. La razón de contraste se calcula
frente a una captura equivalente con la capa vial desactivada y se
resume en los píxeles que cambiaron.

| Escena | Zoom | Mediana antes → después | Percentil 90 antes → después |
| --- | ---: | ---: | ---: |
| Sierra Espuña, perspectiva | 14,5 | 1,057 → 1,130 | 1,123 → 1,223 |
| Sierra Espuña, planta | 14,5 | 1,072 → 1,171 | 1,147 → 1,241 |
| Orriols | 14,75 | 1,106 → 1,128 | 1,170 → 1,190 |
| Fuente del Jarro | 14,75 | 1,109 → 1,150 | 1,204 → 1,288 |

Sierra Espuña de noche y las tres vistas más próximas coincidieron
píxel a píxel, al igual que la V-30. La regresión de dibujo valida el
contraste sobre suelo claro y protegido, la progresión de opacidad y
la conservación de túneles y noche. Pasaron 940 pruebas del emulador
y la carga de los módulos de estilo y dibujo vial con Node 8.16.2.
Queda la comprobación de contraste en la pantalla de la MGU.

### Prioridad de las vías visibles en panorámica

El auxiliar agotaba el límite de 40.000 vértices en las primeras
teselas solicitadas. En Palma, las calles locales ocupaban parte del
mensaje a zoom 12,35, donde aún no se dibujan. Faltaban carreteras
principales en otras teselas del panel.

La primera selección usa la prioridad de las teselas de la cámara
del mapa principal y el zoom de la vista. En cada tesela se conserva
el tramo íntegro. Las autopistas, troncales y arterias pasan primero
en las teselas visibles. Les siguen ferris, cauces y ferrocarril
cuando su estilo los muestra. Después entran las otras clases y
el margen de precarga. Las teselas recortadas conservan su marca de
lectura parcial. La prueba fuerza saturación y comprueba la reserva
de la red principal y la travesía, así como la respuesta bajo el límite.

Con el lector BMW y el mismo encuadre que `5432603`, la primera
respuesta entrega 1.040 de 1.040 tramos principales de las teselas
prioritarias en Palma, frente a 316. En l’Albufera pasan de 1.174 a
2.552 y en Benimaclet de 595 a 2.382. Son tramos del paquete, antes
del recorte final en pantalla. El límite se mantiene y ambos temas
de Ondara cercana coinciden píxel a píxel.

El coste adicional se concentra en la fase de dibujo de vías. En
una segunda comparación con la misma red recuperada, el grabador
prepara el color una vez por clase y las funciones de proyección
leen las coordenadas sin crear iteradores en cada vértice. En 160
fotogramas medidos de Palma con Node 8.16.2 en PC, la mediana de la
fase de vías pasa de 29,42 a 19,09 ms y el p95 de generación del
fotograma completo pasa de 89,77 a 75,49 ms. Las órdenes de los
fotogramas de control de día y noche coinciden palabra a palabra.
En la comparación final contra `5432603`, con distinta cobertura,
Palma pasa de 26,50 a 41,66 ms en p95 de generación del fotograma
completo. Estos tiempos incluyen la red adicional y corresponden a
una serie separada en el PC.
Pasaron 838 pruebas y el contraste de las diez interfaces. Queda
medir la frecuencia de presentación y el rendimiento en la MGU.

### Terreno visible en la primera lectura

En Palma, la primera panorámica podía agotar el presupuesto de
terreno antes de codificar la bahía y el aeropuerto. La misma
petición incluía teselas fuera del panel que pertenecían al
margen de precarga. También podía ocurrir que las tiras de
arbolado ocuparan el espacio de varias teselas con costa visible.

El mapa pasa al trabajador las teselas que pueden cruzar el
panel, con un margen de 24 píxeles. La selección usa la
proyección inclinada y el recorte en el plano cercano. En el
mensaje, la tierra y las láminas de agua de esas teselas y sus
padres pasan primero. El orden de las demás clases se calcula
por distancia a la zona central e inferior del panel. Una clase
se envía completa o queda pendiente de una petición posterior.
La precarga aprovecha el presupuesto sobrante. El límite sigue
en 36.000 vértices y la prioridad viaja en las lecturas normales.

El replay con el lector BMW y Node 8.16.2 comparó la primera
respuesta con `bc8fcd9`. Palma pasó de 31 a 38 teselas con
terreno dentro de la selección prioritaria. El mensaje pasó de
35.987 a 35.991 vértices y de 1.595.477 a 1.598.665 bytes.
Aparecen el litoral y Son Sant Joan a zoom 12,35. Parte del
arbolado se pospone en esa panorámica. Benimaclet gana 1.002
vértices en la selección prioritaria. Ondara coincide píxel a
píxel de día y de noche.

En 160 fotogramas por escena, el p95 de generación de órdenes
en PC pasó de 19,00 a 17,77 ms en Palma y de 24,36 a 37,89 ms
en Benimaclet. Dos repeticiones de Benimaclet dieron
36,19 → 36,54 ms y 24,83 → 21,75 ms. Son medidas de casos concretos, con distinta
geometría dibujada tras recuperar las superficies. Las
regresiones comprueban el presupuesto, la conservación de la
costa, la degradación de precarga al agotarse el espacio y el
cruce de la línea internacional de cambio de fecha. Pasaron 837
pruebas y el contraste de las diez interfaces. Queda
medir la llegada y la presentación en la MGU.

### Continuidad del terreno durante el zoom

Las respuestas del trabajador tienen un presupuesto de 36.000
vértices de terreno. En la vista amplia de nivel 11 se midieron
omisiones de clases elegidas en 32 teselas de Palma, 12 de
Benimaclet y 9 de l’Albufera. El cliente conservaba la primera
versión del terreno de cada tesela. Después de acercarse,
seguía usando esa versión aunque el auxiliar entregara más
superficies en una ventana con menos vértices.

El cliente integra las clases nuevas en la tesela correspondiente
al mismo producto y reutiliza las clases ya completas. Si falta
un miembro, conserva las clases utilizables y permite que una
lectura completa sustituya la parte inicial. El lector marca el
terreno que no puede decodificar como incompleto. La regresión
cubre una omisión por presupuesto, la llegada posterior, el
regreso a la vista amplia, el cambio de producto y el reintento
tras recibir una malla dañada de uno de dos miembros.

Con el lector BMW y Node 8.16.2, la primera vista inclinada
de Palma entregó cero mallas de pista para la tesela
`134390109`. Al acercar, entregó once en ambas variantes.
La referencia `0f0d054` dejaba la pista vacía y la versión
corregida la dibuja junto con la franja de litoral que faltaba.
El regreso a la panorámica vuelve a omitir el detalle en la
transferencia y la caché conserva las mallas. En Cullera se
recuperaron las seis mallas de zona protegida del nivel 11.
En los 140 fotogramas medidos por encuadre próximo, el p95
de generación de órdenes pasó de 7,72 a 9,02 ms en Son Sant
Joan y de 6,48 a 6,12 ms en Cullera. Son tiempos de PC.
Pasaron 834 pruebas. Queda medir la presentación y la
continuidad del zoom en la MGU.
Queda contrastar en el i4 el tiempo hasta el primer rótulo y su
estabilidad al cambiar de escala.

#### Cubierta general mientras se recibe el detalle

En la panorámica de Palma a zoom 12,35, el primer paquete BMW de 36.000
vértices podía incluir la máscara de tierra de una tesela y posponer su
bosque. Esa máscara tapaba el bosque disponible del nivel general en el
interior de la tesela. Dar prioridad a todo el bosque recuperaba más
vegetación a costa de dejar fuera pistas y superficies urbanas del primer
cuadro. La selección de terreno y carreteras conserva ahora su orden original.

El auxiliar indica si una cubierta de bosque, parque o espacio protegido
quedó fuera por presupuesto. Solo propone como respaldo el padre que pinta
el fondo inmediatamente inferior, con la misma clase en esa zona. Deben
constar dos máscaras de tierra completas, comprobadas por sus cuatro
esquinas y la diagonal del strip BMD. El cliente verifica que conserva el
padre y sus clases en la selección vigente. En ese caso omite el repintado
del rectángulo de tierra detallado mientras falta esa cubierta. Las capas
detalladas que ya están disponibles se siguen dibujando y, cuando llega la
clase pendiente, vuelve a utilizarse el fondo detallado. Las máscaras de
costa conservan su pintado. También se reconoce un padre o una máscara ya
confirmados en caché.

En el replay de Palma el primer paquete señaló cuatro teselas del mismo
padre. Las cuatro recibieron su bosque en el segundo paquete. En el primer
cuadro difieren 1.134 píxeles y 1.060 coinciden exactamente con el cuadro
que ya contiene el bosque de detalle, de día y de noche. Se inspeccionaron
las capturas `cubierta-palma-*` del directorio privado de prueba
`bmwlauncher-preview-navegacion`. Los paquetes de siete vistas de Palma,
l’Albufera, Benimaclet, Lorca, la A-7, Dénia y Ondara coinciden antes y
después en sus coordenadas, orden y contenido. Solo Palma añade los avisos
de cubierta pendiente. El contorno de color observado en la A-7 queda
fuera de esta causa reproducida.

En 100 cuadros inclinados por variante, con Node 8.16.2, la media de
palabras del Renderer pasó de 252.822 a 252.680. El p50/p95 de generación
pasó de 37,12/53,59 ms a 37,65/53,96 ms en el PC durante esa repetición.
Queda medir la presentación y la latencia efectiva en la unidad.

#### Reutilización de clases de terreno completas

La respuesta BMD de renovación aún serializaba todo el terreno de la ventana aunque
el mapa principal ya hubiera confirmado sus clases. El cliente comunica las clases
completas por tesela y producto NDS. El auxiliar confirma las que conserva y evita
volver a serializar sus vértices. Ante una confirmación que el cliente no puede
satisfacer, conserva el terreno visible y pide de nuevo la cobertura. Nunca anuncia
como completa una clase recibida en una lectura incompleta.

Con espacio para otro paquete de terreno en la caché, el presupuesto de 36.000
vértices se aplica a las clases aún necesarias. Cerca del límite de caché se mantiene
el orden y presupuesto de selección anteriores y se omiten del envío las clases
confirmadas. En la panorámica de Palma a zoom 12,35, una renovación con espacio
recuperó 35.820 vértices sin reenviar las superficies conocidas. La comparativa local
`reutilizacion-terreno-palma.png` muestra más bosque y detalle costero en el mismo
encuadre. Cambian 10.472 píxeles en el programa de capturas con la cobertura de
triángulos del Renderer. El nuevo paquete mide 658.881 bytes y el anterior 663.716.

Si se reutiliza el terreno y no se amplía la cobertura, las órdenes de dibujo
coinciden palabra a palabra en las 450 renovaciones medidas. En las tres escenas se
midieron 150 renovaciones por variante con Node 8.16.2. El tiempo de PC incluye analizar
el JSON, aplicar el mensaje y grabar el cuadro con cámara fija.

| Escena | Respuesta BMD, bytes antes → después | Renovación en PC, p50 antes → después | p95 antes → después |
| --- | ---: | ---: | ---: |
| València | 565.118 → 3.664 | 10,253 → 0,787 ms | 29,905 → 3,202 ms |
| Lorca | 70.141 → 2.550 | 1,069 → 0,442 ms | 1,712 → 0,702 ms |
| Palma | 663.716 → 6.631 | 7,095 → 0,671 ms | 14,061 → 1,421 ms |

El lector BMW devolvió el terreno íntegro al indicar una caché de otro producto.
Queda verificar la ocupación de caché durante un trayecto y la cadencia del Renderer
en la unidad.

#### Costa y teselas con un miembro pendiente

Se invirtió la proyección de la vista de Ondara para identificar la franja azul
del horizonte. Los 15 puntos de esa franja comparados con las teselas de la
Base Topográfica Nacional están en el Mediterráneo. El punto de control
sobre las carreteras del primer plano está en tierra.
[Servicio de teselas BTN del IGN](https://www.ign.es/web/ide-area-nodo-ide-ign).

Un fallo de lectura de un miembro sí dejaba otra mancha azul. Una sola malla
terrestre activaba el relleno de mar para el rectángulo entero, incluso si
faltaban más fragmentos de tierra. También podía aceptarse como definitiva
la tesela de mar deducida de un miembro con solo líneas de ferri. El lector
comunica qué teselas tienen miembros pendientes. En el mapa principal solo
se confirma el relleno marino al completar su propia tesela. El fondo de
la escala anterior y los polígonos explícitos disponibles se conservan.
Un fallo en una tesela vecina no invalida una máscara íntegra.

Se retiraron dos de los tres fragmentos terrestres de la tesela BMW
539535489 de la misma escena para reproducir una entrega parcial.
La versión anterior pintó de azul una cuña que cruzaba varias calles.
De los 25.655 píxeles que cambiaron con la corrección, 25.654 coinciden
con la lectura BMW completa. Las órdenes de los diez controles completos
coinciden palabra por palabra, con cinco encuadres de Ondara, Alboraia,
Palma y Lorca en día y noche. La comparación se generó en el PC y se
inspeccionó en `comparacion-mascara-parcial-ondara.png`. Falta comprobar
el retorno al mapa y su cadencia en el dispositivo.

#### Terreno pendiente tras dibujar una zona nueva

Al mover el navegador principal a una zona sin teselas, el dibujo podía dejar de
estar listo durante un cuadro. Se desactivaban entonces las capas de detalle y
cambiaba la identidad de la petición. Dependiendo del orden entre la respuesta del
auxiliar y el siguiente ciclo, el cambio invalidaba una lectura en curso o lanzaba
otra lectura con opciones distintas. Tras el primer dibujo, el navegador conserva
las capas solicitadas mientras la misma vista sigue activa.

El auxiliar indica si omitió por presupuesto una clase completa del terreno
visible que cabe en un paquete de 36.000 vértices. Después de grabar el primer
cuadro, el mapa puede pedir una sola ampliación con las mallas ya leídas. La
petición no vuelve a decodificar el NDS ni sustituye los nombres o el callejero.
La ampliación se descarta al cambiar de ventana u ocultar la vista y solo se pide
si queda capacidad en caché para otro paquete. Las lecturas incompletas conservan
su ciclo de reintento.

En PC con Node 8.16.2 y cartografía BMW, el replay desplazó una cámara ya activa
hasta Palma a zoom 12,35. Las dos variantes grabaron primero 266.363 palabras de
dibujo y terminaron con 283.411 tras recibir 35.820 vértices más. En la repetición
documentada, el primer dibujo se grabó a 1.170 ms en la referencia y a 1.182 ms
con el cambio. La ampliación de solo terreno salió junto al primer dibujo y
el auxiliar contestó 34 ms después. La referencia obtuvo los mismos vértices
en una renovación ordinaria que dependió del ciclo de actualización. En otra
ejecución la versión de referencia llegó a emitir tres peticiones. El replay
graba cada 900 ms. Mide el intercambio local y no la presentación en la MGU.

El cargador avisa al auxiliar si la ampliación se descarta al ocultar el mapa,
cambiar de ventana o comprobar que no cabe otro paquete. El auxiliar elimina
su referencia a las mallas de esa secuencia. La caché general del lector y el
callejero conservan sus propios ciclos de vida. La regresión cubre tanto una
respuesta que llega al ocultar como la cancelación entre el primer dibujo y
la ampliación. En el lector real de Palma, pedir una ampliación tras liberar
esa secuencia devolvió una confirmación vacía y el cuadro mantuvo sus 266.363
palabras de órdenes.

### Plazas y superficie del río Segura

Se inventariaron los tres tipos del grupo de superficies BMD
`0x40` en la copia E19 de Europe JOY 2026-4. Se proyectó el
contorno de cada malla sobre la ortofoto PNOA. Las dos mallas
`0x3a` dibujan un espacio pavimentado junto a la calle Isaac
Peral de Llano del Beal y la plaza del Camionero de Balsapintada.
La malla `0x3b` sigue la plaza del Río Duero, un recinto con
arbolado en Benimaclet. La cobertura de estas plazas en la
muestra corresponde al nivel 13. El parque existente, la plaza
ajardinada y el espacio pavimentado tienen rellenos distintos.
[Ortofotos del IGN](https://pnoa.ign.es/web/portal/pnoa-imagen/ortofotos-pnoa-maxima-actualidad).
[Plaza del Río Duero](https://www.valenciaparcsdebarri.es/es/parques/plaza-rio-duero/).
[CartoCiudad](https://www.cartociudad.es/).

Las seis mallas `0x96` corresponden al mismo tramo del Segura.
Su polígono sigue el cauce y la dársena junto a su desembocadura,
con detalle creciente en niveles 7, 9, 11 y 13. El fondo del
mapa principal dibuja su superficie bajo las líneas del mapa.
`0xac` identifica recintos insulares en la muestra y coincide
con la máscara de tierra en el 99,63 % o más del área según
el nivel. Se conserva la máscara de tierra existente.
[Plano público de Guardamar](https://guardamarturismo.com/wp-content/uploads/2022/09/PEDI-2022-2026-taman%CC%83o-reducido.pdf#page=26).

El trabajador central añade estas mallas después de completar el
terreno base. La plaza ajardinada usa el fundido por superficie
proyectada de los jardines. Las calles pasan por encima y se
mantiene la posición del rótulo de la plaza. La comparación
usa `b9faeb7`, el lector de producción y Node 8.16.2. En 160
fotogramas medidos por muestra, el p95 de generación de órdenes
pasó de 7,75 a 7,39 ms en Benimaclet, de 13,11 a 17,04 ms
en Balsapintada y de 3,15 a 3,90 ms en Guardamar. Orriols
coincide píxel a píxel en ambos temas. Un segundo encuadre
de Guardamar a zoom 14,95 dio 6,13 a 6,91 ms. Son tiempos
de PC, sin transferencia ni presentación en el i4.
Se verificaron los tres tipos y su orden de pintado en las
regresiones del mapa. Pasaron 832 pruebas y el contraste de
las diez interfaces.

### Puntos de parques, jardines y espacios protegidos

El miembro regional `NHE19EI9` de Europe JOY 2026-4 contiene 1.048 filas de
la categoría 20030 en 493 celdas. Todas comparten `catIconSetId=69`,
`iconSetId` nulo y `attrBitMask=61`. El nombre principal distingue los
parques y jardines con denominaciones explícitas. Se descartan los nombres
que indican negocios, recintos temáticos o industriales y se conservan las
playas que ya entraban por sus categorías propias. Las denominaciones
ambiguas y los jardines sin un prefijo inequívoco quedan fuera de esta lectura
visual. Las mallas BMD mantienen su selección original.

El cupo separado de 32 filas cubre el máximo de 27 por celda observado.
Comparación del lector Windows sobre el miembro original, antes y después,
con `map-pois` para todas las celdas que contienen la categoría. El nuevo
lector entrega las 1.048 filas y preserva los bytes y el orden de los 5.689
registros anteriores. La selección de iconos sigue acotada por distancia,
prioridad y espacio visible. El filtro «Deporte y ocio» gobierna los nuevos
puntos. Cuando el punto y el rótulo cartográfico comparten el nombre y la
ubicación próxima, el sistema de etiquetas utiliza un solo espacio de lectura.

| Caso | Encuadre | Órdenes de dibujo, palabras medias antes → después |
| --- | --- | ---: |
| Parque de Orriols | Día, planta, zoom 17,4 | 8.026 → 8.122 |
| Jardines de Monforte | Noche, perspectiva, zoom 17,5 | 35.863 → 36.737 |
| Parque Natural del Montgó | Día, planta, zoom 15,6 | 23.713 → 23.809 |

Se inspeccionaron las capturas del simulador de 1.038 × 464 y se probó
abrir y cerrar las tres fichas. Se conservaron las vistas comparativas y de
detalle en el directorio privado de prueba `bmwlauncher-preview-navegacion`,
con prefijo `parques-`. La medición usa los mismos giros con la cartografía
cargada. Los tiempos de cuadro del PC variaron durante el ensayo. La tabla
recoge volumen de órdenes y sigue pendiente medir la presentación en la MGU.
El binario x86-64 pasó la lectura de las tres celdas en Linux bajo QEMU.
Se cotejaron el total por celda, el identificador de cada lugar de referencia
y la huella de los registros anteriores. Los módulos instalados modificados
pasaron sintaxis y carga en Node 8.16.2.

#### Agrupación de puntos del mismo parque

En `NHE19EI9`, la categoría `20030` aporta 36 vínculos de tipo 0
hacia 16 titulares. Ambos extremos tienen la misma categoría y el
mismo nombre principal exacto. Los puntos pueden distar kilómetros,
como en Sierra Espuña. El nombre por sí solo no identifica un grupo.
Se reconocen las denominaciones «P. Reg.» y «Antiguos Jardines» que
aparecen en el miembro. Quedan fuera de esta clasificación los nombres
ambiguos cuya categoría visual carece de confirmación, aunque haya
una relación entre sus puntos. [Parques regionales de Murcia](https://murcianatural.carm.es/web/guest/parques-regionales).

El nuevo comando `map-pois-with-site-relations` añade el identificador
del titular a cada punto alternativo que cumple esos requisitos. Una
comparación del lector sobre 493 celdas encontró los 36 vínculos.
Al retirar el campo nuevo y su flag, coincidieron los 6.985 registros
anteriores byte a byte y en el mismo orden. El comando anterior se
cotejó por separado. El binario x86-64
SHA-256 `347afbcca21315681fb12c8f13e8c5986001480751d999d5fb4929b9bbc04a2f`
se compiló con `-Wall -Wextra -Werror` contra GLIBC 2.27 y requiere
símbolos hasta GLIBC 2.14. En QEMU Linux leyó el titular de Krekovic,
sus cinco puntos vinculados y dos referencias costeras sin vínculo.

El titular se presenta primero. Si queda fuera del encuadre, lo
cubre un panel o colisiona, se prueba un punto alternativo dentro
de la vista. El nombre comparte identidad durante la transición y
el toque utiliza la posición del punto presentado. Los parques
homónimos que carecen de vínculo siguen siendo independientes.

Con cartografía BMW en el simulador, el Parc Kristian Krekovic pasó
de tres pines a uno en la panorámica de día. En 60 fotogramas de ese
encuadre, la media de palabras de órdenes bajó de 32.218 a 30.468.
Al desplazar la cámara hacia el sur se conservó el punto alternativo
de noche. Se abrió su ficha por toque y se volvió al mapa. Aparecieron
los Antiguos Jardines del Real en un encuadre de València. Los cinco
encuadres de control y de puntos alternativos
donde ya se mostraba un único resultado coincidieron píxel a píxel.
Pasaron 967 pruebas y la carga de los módulos cambiados en Node 8.16.2.
Queda medir la presentación y la cadencia en el i4.

#### Espacios protegidos identificados por su malla BMW

El nombre principal de seis espacios de E19 carece de un prefijo
inequívoco. Se cotejaron 18 anclajes con la malla BMD `0x52`.
Encajaron 17 de ellos, correspondientes a Tinença de Benifassá,
Albufera de Valencia, Sierra Mariola, Marjal Pego-Oliva, El Hondo y
Ses Salines d'Eivissa i Formentera. Un anclaje alternativo de
Tinença quedó fuera. Se conserva el nombre literal del catálogo.
[Espacios Natura 2000 de la Comunitat Valenciana](https://www.miteco.gob.es/es/biodiversidad/temas/espacios-protegidos/red-natura-2000/lic_cvalenciana.html) ·
[Parc Natural de ses Salines](https://www.caib.es/sites/espaisnaturalsprotegits/ca/parc_natural_de_ses_salines_deivissa_i_formentera/).

`map-pois-with-protected-sites` incluye también la identidad de los
titulares. Un punto puede confirmarse cuando la ventana contiene
únicamente su celda. La igualdad del nombre y la relación `20030`
acotan la búsqueda. La prueba espacial descarta puntos fuera y el
texto mantiene las exclusiones explícitas de playas y recintos
comerciales o industriales. Una cobertura de nivel 13 que excluye
el punto prevalece sobre la aproximación de nivel 11. Las mallas ya
están en el auxiliar. La confirmación no añade lecturas BMD ni se
repite por fotograma. El mapa conserva un representante por grupo.

En 493 celdas, el lector conservó los 6.985 registros existentes y
los 36 vínculos anteriores. La operación nueva añadió 16 marcas de
titular. El comando anterior devolvió los mismos registros y
relaciones. El ELF x86-64
SHA-256 `1019d9fd7dc980bc551996b5d53b6710b952d0e16142f767e77f610db462e849`
se compiló con `-Wall -Wextra -Werror` contra GLIBC 2.27 y requiere
símbolos hasta GLIBC 2.14. En QEMU Linux se leyeron los dos puntos
de l'Albufera en celdas distintas con el mismo identificador canónico.

El mapa simulado mostró el punto principal al sur de l'Albufera y
su alternativa en el encuadre nocturno del norte. También mostró
Marjal de Pego-Oliva, El Hondo y Ses Salines. Se tocaron los dos
puntos de l'Albufera y se verificó la categoría y el retorno desde
la ficha. El control de Krekovic coincidió píxel a píxel.

En el cotejo aislado en Node 8.16.2, con 180 pasadas por cada uno
de los seis grupos BMW y sus teselas 11/13 en memoria, el p95 de
confirmación varió entre 0,060 y 0,538 ms. Pasaron 968 pruebas y la
comprobación de sintaxis y carga en Node 8.16.2. El coste del lector
y la presentación física quedan fuera de esa medida.

### Estaciones de metro y Cercanías

En `NHE19EI9` de Europe JOY 2026-4, la categoría BMW 14050 tiene
287 registros en 155 teselas, con un máximo de 21 registros brutos
en una tesela. Hay 54 accesos enlazados a su estación por una
relación de tipo 0 dentro de esa misma categoría. Algunos accesos
de una estación se encuentran a más de 200 m entre sí. El lector
usa el vínculo BMW y conserva la posición del punto principal. Su
cupo de 32 por tesela es independiente de los 128 registros de
la consulta habitual, cuya selección y orden se conservan para
las demás categorías. El miembro sin tabla de relaciones recibe
una consulta que conserva todos sus registros ferroviarios.

La muestra pasó de 226 a 233 estaciones principales. Entre las
siete recuperadas están Alameda, Aragó y Pont de Fusta. En la
tesela `-17:1796` pasaron de tres registros brutos a siete estaciones,
cinco de las cuales estaban ausentes. Los 2.769 registros de otras
categorías conservaron exactamente sus bytes y orden en el recorrido
de las 155 teselas.

El mapa identifica los prefijos explícitos del nombre BMW dentro
de la categoría 14050. Metro y Metrovalencia usan una M con la
ficha «Parada de metro o tranvía». La agrupación incluye
Ciutat Arts i Ciències–Justícia, que figura en la línea de
tranvía de FGV. Cercanías mantiene el tren y la ficha específica.
FEVE y RENFE sin la denominación Cercanías mantienen la ficha
ferroviaria. Los nombres sin prefijo reconocido mantienen su
clasificación mixta. Todas las variantes usan el filtro guardado
«Transporte» y la misma prioridad y transición de zoom.
[Estaciones de Metrovalencia](https://www.metrovalencia.es/es/consulta-estaciones/).
[Plano de Cercanías de València](https://www.renfe.com/content/dam/renfe/es/Viajeros/Secciones/Cercanias/Mapas/2025/Mapa_Valencia_Cercanias_mar2025.pdf#page=1).

Se comprobó el lector de Windows con el miembro completo y la muestra
reducida. El ELF del paquete pasó cinco teselas en Linux bajo QEMU,
con igualdad de los registros de otras categorías. Se compiló con
avisos como errores para x86-64 y requiere como máximo GLIBC 2.14.
En el simulador se abrieron Alameda de día y Pont de Fusta de noche,
se comprobó su ficha por toque y se ocultaron con el filtro guardado.
Las capturas locales son `estaciones-alameda-dia-*` y
`estaciones-pont-noche-*`. El punto de Alfafar-Benetússer se comprobó
en el lector y el símbolo de Cercanías en la prueba de interfaz. El
índice de ensayo no sirvió esa ventana para una captura de mapa.
Queda comprobar la presentación en la MGU.

### Bibliotecas y centros culturales

En NHE19EI9 de Europe JOY 2026-4 se localizaron 218 puntos con
nombre principal de categoría 15060 y 162 de categoría 21080.
La primera incluye bibliotecas y agencias de lectura. La segunda
incluye auditorios, escuelas de música y centros culturales. El
punto y el nombre proceden de BMW. Las guías públicas confirman la
clase de los ejemplos cotejados.
[Plano municipal de Ondara](https://www.ondara.org/wp-content/uploads/2025/09/PLANOL-ONDARA.pdf#page=2).
[Cultura de Dénia](https://denia.es/es/info/cultura/).

El lector mantiene el presupuesto anterior para cargadores y el
resto de categorías. Consulta los recintos culturales por separado
con un límite de 48 entradas por tesela. En 197 teselas de la muestra,
la mayor concentración fue de 38 entradas con nombre en València.
Dos teselas superaban el límite inicial de 12. El trabajador sigue
ordenando por distancia e importancia y la vista aplica sus límites
de densidad antes de pintar.

La biblioteca figura desde 16,5 con un libro azul y el centro cultural
desde 16,2 con un escenario violeta. Ambos respetan el filtro «Otros
puntos de BMW». En El Verger, la biblioteca y un cargador quedaban a
39 px en horizontal y 44 px en vertical. Al no caber los dos iconos
en sus coordenadas, la biblioteca busca un hueco horizontal y conserva
un enlace corto a su anclaje. El cargador mantiene su prioridad y
sus coordenadas de pantalla.

| Captura comparada | Puntos anteriores idénticos | Puntos culturales nuevos en la tesela | Paquete antes → después (bytes) | p95 PC antes → después (ms) |
| --- | ---: | ---: | ---: | ---: |
| Ondara, día | 11 | 2 | 344 → 418 | 23,98 → 31,11 |
| El Verger, noche | 7 | 2 | 250 → 335 | 38,29 → 20,39 |
| Dénia, día | 41 | 1 | 1.529 → 1.571 | 6,43 → 6,79 |

Capturas locales en pares `cultura-ondara-dia`, `cultura-verger-noche`
y `cultura-denia-dia`, con fichas obtenidas por toque y vuelta al mapa.
Se inspeccionaron los iconos, los nombres disponibles y el anclaje
junto al cargador. Se midieron 130 fotogramas por variante con Node
8.16.2 en el PC, alternando el orden de dibujo. En una segunda
medición de Ondara el p95 fue 12,16 → 8,96 ms. La dispersión
impide atribuir una mejora de rendimiento. La medición solo cubre
la generación de órdenes. Quedan la presentación y la cadencia en el i4.

El ELF final x86-64, con GLIBC máxima 2.14, leyó las cinco
teselas en Linux bajo QEMU. La muestra de esa prueba conserva
las filas de posición, nombre y relaciones de las cinco teselas
BMW. Se cotejó el contenido del recorte con el miembro original
mediante el lector Windows. Los 318 registros que la versión
anterior ya obtenía conservaron sus bytes y el nuevo lector
entregó 56 puntos culturales adicionales. Las dos teselas de
València devolvieron 38 y 13 puntos culturales respectivamente.
SHA-256 del ELF
485cd8bc73d0508282bde699a0ce84a760498d726ffdce95386f0cebfba86ba5c.

Pasaron las 123 pruebas de los dos archivos del mapa y la carga
de los módulos instalados con Node 8.16.2. La suite general dio
885 de 888 con tres vencimientos de plazo en Windows. Las dos
pruebas del capturador de Android Auto y la del arranque del motor
pasaron al repetirlas por separado con sus plazos originales.

### Continuidad de puntos de interés con una lectura incompleta

El lector de POI de fondo conservaba hasta 48 pares de miembro y
tesela por orden de inserción. Consultar de nuevo un par ya leído
no actualizaba su antigüedad. Cuando entraban teselas vecinas, el
lector podía expulsar un par que pertenecía a la petición en curso
antes de reunir sus puntos. Ahora se actualiza el orden de uso de
los pares de la petición. El límite sigue siendo 48.

Una lectura fallida podía producir la misma lista vacía que una
lectura correcta sin puntos. El auxiliar identifica las teselas
pedidas que no ha podido leer. El navegador principal conserva sus
puntos anteriores solo dentro de esas teselas y del mismo producto
BMW. Junta el resultado con los puntos leídos y aplica el orden por
distancia y prioridad. Reprograma la lectura a los cinco segundos.
Una respuesta completa sustituye la selección y un cambio de
producto invalida los datos anteriores.

Se reprodujo con el código del navegador y el lector NDS de Windows
usando cartografía real de Ondara. Se cerró el proceso auxiliar y se
inyectó un fallo en su primera consulta de POI al volver a abrirlo.
La versión de referencia mostró 3 → 0 → 3 iconos y su renovación
salió a los 60,5 s del reloj simulado. La variante mostró
3 → 3 → 3 iconos y pidió de nuevo la lectura a los 5,05 s.
En el fallo cambiaron 7.093 píxeles de la captura de referencia.
La captura nueva durante el fallo y tras recuperarse coincidió
píxel a píxel con su cuadro estable. Se comprobó el cargador y
los dos iconos culturales próximos. El ensayo no mide tiempos de
presentación en la MGU.

La regresión de caché llena cubre la tesela reutilizada y un reintento
del dato pendiente. La regresión del cliente cubre el orden de los
puntos conservados, la salida de una tesela, un resultado tardío,
la confirmación de una tesela vacía y el cambio de producto.
Pasaron las 890 pruebas del simulador y la comprobación de sintaxis y carga de los cuatro módulos instalados con Node 8.16.2.

### El icono local cuando llega la ficha BMW

`navigation-scene` descartaba un punto NDS si otro punto de la misma
familia OAP estaba cerca. «Otros puntos de BMW» agrupa tipos distintos.
Cuando el puente resolvía un punto de ese grupo, podía reemplazar el icono
específico, cambiar su posición o eliminar un sitio vecino antes de resolver
las colisiones de dibujo.

Ahora se compara el nombre normalizado y la familia del punto, con una
distancia máxima conservadora de 20 m. Ese umbral es un criterio de la
aplicación. El catálogo no declara equivalencias de identificadores NDS
y OAP. Si hay varios candidatos de cualquiera de las dos fuentes, se
mantienen separados. Los resultados de búsqueda conservan su prioridad.
Para una pareja de fondo se conserva la posición, el rótulo, el icono
y la acción táctil del punto NDS. La ficha utiliza el identificador
de OAP. Si llega durante una pulsación, el mapa sigue reconociendo el
mismo punto al levantar el dedo. Las claves de nombre tienen un límite
de 256 entradas y se reutilizan entre cuadros.

En el replay de Ondara se usaron el lector NDS y las teselas BMW de
`NHE19EI9.NDS`. La respuesta OAP equivalente se inyectó con el nombre
en mayúsculas y una pequeña diferencia de posición. La referencia
desplazó el icono del Auditori d'Ondara 5,46 px y lo sustituyó por el
símbolo de información. Con la corrección mantiene las coordenadas, el
icono cultural y el nombre. La llegada del dato cambió 3.104 píxeles
de día y 3.275 de noche en la referencia. Con la corrección, los
cuadros antes y después del dato coinciden píxel a píxel en ambos temas.
Las comparaciones se guardaron en el directorio de previsualizaciones
del PC como `identidad-poi-antes-detalle-dia.png`,
`identidad-poi-despues-detalle-dia.png` y sus variantes nocturnas.
Con las 26 entradas de Ondara y una coincidencia OAP, 30 tandas
alternadas y de 250 llamadas cada una midieron la preparación de los
marcadores en Node 8.16.2. La mediana de la referencia fue de 299 µs
y la de esta revisión de 304 µs. El p95 de las tandas pasó de 594 a
603 µs por llamada. Son medidas del PC para esa función, sin el dibujo.
La ficha en el simulador verifica el envío de la orden con el ID
correcto. Pasaron 892 pruebas y la verificación de sintaxis y carga
de los dos módulos instalados con Node 8.16.2. Queda observar nombres
y coordenadas entregados por el servicio del i4 en uso real.

### Espacio de los avisos sobre el mapa

La rama se sincronizó con `main` en `ce25725`. Los filtros nuevos
reutilizan la coincidencia entre NDS y OAP por nombre, familia y posición.
La ficha genérica de un punto identificado respeta el interruptor de su
categoría. Los identificadores OAP distinguen fichas diferentes aunque
sus coordenadas publicadas coincidan.

Antes la vista de rótulos reservaba las sombras del radar y de la
retención, pero el cálculo de iconos y de toque usaba solo la tarjeta
de llegada y una estimación del bloque de búsqueda o de maniobra.
Con ambos avisos visibles, la regresión encontró dos cargadores
colocados detrás de ellos. El navegador usa el mismo conjunto de
rectángulos para colocar los rótulos y los iconos y para resolver el
toque. Incluye la posición del botón Centrar que dibuja el panel y el
rótulo de la calle actual. Los límites de la tarjeta y los círculos
flotantes del radar se reservan durante su animación.

La prueba verifica que tocar sobre cualquiera de los dos avisos no
abra una ficha, que el punto libre siga seleccionable y que el
cargador vuelva a responder al retirar el radar. Se ejecutó en los
perfiles de 1960 × 520 y 1960 × 572 del simulador.

Con el lector y la cartografía BMW de Ondara, la captura de referencia
dejaba recortados el icono del cargador y el del auditorio. El cambio
reserva ese espacio y mantiene el icono del auditorio 52 px a la
derecha de su ancla. Se recupera el cargador al retirar el radar.
Los tres iconos originales reaparecen en sus posiciones al retirar
ambos avisos. Se inspeccionaron las capturas `avisos-poi-antes-activo-dia.png`,
`avisos-poi-despues-activo-dia.png` y la variante nocturna del directorio
local de previsualizaciones. Los avisos y la maniobra eran datos de
ensayo. Queda comprobar la composición y el toque en el i4.

La suite secuencial de `emulator/split` superó 896 de 897 pruebas.
El arranque del proceso de la prueba de pantalla alta agotó su plazo
en esa pasada. La misma prueba pasó al ejecutarla sola con las
opciones originales, en 3,94 s. Los seis módulos comprobados cargan
con Node 8.16.2.

### Transición de los iconos al cambiar de escala

El mapa ocultaba cada punto NDS al quedar por debajo de un umbral de
zoom. La consulta de proximidad descartaba igualmente su última
respuesta al pasar por debajo de 15,5. Si un punto NDS tenía además una
ficha OAP, ese icono genérico podía reaparecer al desaparecer la
versión específica.

Los puntos de fondo y sus rótulos comparten un fundido de 0,35 niveles
antes de su escala de opacidad completa. Se mantiene la escala
de opacidad completa de cada categoría. La reducción en marcha se
aplica a los puntos secundarios. El contacto mantiene el umbral
anterior de opacidad 0,35. Las salidas vinculadas a la maniobra y los
puntos elegidos en una búsqueda conservan su prioridad.

La lectura de los puntos NDS empieza a 14,05, con el mismo límite de
teselas. Los resultados OAP confirmados se conservan hasta que salen
de su banda de fundido. Las peticiones nuevas mantienen el umbral de
15,5 y la cadencia existente. Cuando se encuentra una coincidencia
única, la ficha respeta la escala del icono NDS y conserva el
identificador de la acción táctil.

El lector NDS y la cartografía BMW de Ondara se usaron en una
secuencia de 12 escalas de ida y vuelta. El Auditori d'Ondara antes
saltaba de invisible a opaco en 16,2. Con la corrección registró
14 %, 36 %, 50 % y 71 % en 15,9, 15,975, 16,025 y 16,1,
respectivamente, y la secuencia simétrica al alejar el mapa.
Se inspeccionaron las capturas `zoom-poi-antes-mitad-dia.png`,
`zoom-poi-despues-mitad-dia.png` y la variante nocturna del directorio
local de previsualizaciones. Los rótulos viales se entregan por separado
y variaron entre ejecuciones del lector. La medida del icono se obtuvo
de su colocación en cada cuadro.

Pasaron las 157 comprobaciones dirigidas de cartografía e interfaz y
la carga con Node 8.16.2. Tras integrar la brújula y los grupos de
`cb18dc0`, pasaron las 901 pruebas de `emulator/split` en la ejecución
secuencial y la carga de los módulos del mapa con Node 8.16.2.
Bibliotecas y centros culturales quedaron en «Cultura y turismo».
Queda validar la cadencia del fundido en el i4.

### El orden de los pasos elevados al alejar y girar

El mapa principal dejaba de usar las marcas de nivel BMW al cruzar el
umbral de zoom 15,5 aunque tuviera las mismas vías y ambas fueran
visibles. El parche local del cruce también dependía de que los
vértices de los tramos fueran proyectables. La vía base ya se dibujaba
con los tramos recortados por el plano cercano de la perspectiva.

Cuando la cartografía ya aporta la relación de nivel, el mapa decide
según las vías realmente pintadas, el grosor proyectado de su contorno
y el ángulo del cruce. Las tangentes y las dos ramas del tramo que se
repinta usan el recorte de perspectiva de las carreteras. Se mantienen
las comprobaciones de coincidencia geográfica y de estilo opaco.

La regresión con el cliente real comprueba el dibujo del tramo
superior en 15,35. La prueba de perspectiva corta un extremo de cada
vía por separado y comprueba, con ángulos de 0° y 90°, que el píxel del
centro del cruce use el color de la vía superior.

Se reprodujeron 15 ventanas tomadas del lector NDS y sus respuestas
de Routing de BMW. A zoom 15,35 hubo un cambio de orden confirmado en
nueve ventanas. En las capturas diurnas de Lorca y su entorno
cambiaron entre 28 y 102 píxeles por recorte de 300 × 192, todos
próximos al cruce. A zoom 18,55, las 30 comparaciones de órdenes con
inclinación de calle coincidieron palabra a palabra en ambos temas.
No se reprodujo un vértice cortado a la inclinación habitual con
esas 15 ventanas de cartografía. Ese caso se verificó con la
regresión de geometría controlada.

Se inspeccionaron las capturas `cruce-escala-1-antes-dia.png`,
`cruce-escala-1-despues-dia.png` y la variante nocturna del directorio
local de previsualizaciones. Pasaron 903 pruebas de `emulator/split`
y la comprobación de carga de los dos módulos con Node 8.16.2.
Queda validar presentación y coste del dibujo en la MGU.

### El trazo de la ruta en el borde del mapa

El descarte espacial y el recorte de segmentos de la ruta usaban el
rectángulo exacto del panel. El Renderer ya recorta los píxeles al
dibujar. Al salir el eje de la ruta quedaba dentro parte del contorno,
pero se descartaba el segmento entero.

Se amplía el rectángulo de descarte con la mitad de la anchura del
contorno y un píxel lógico de margen para el suavizado. El recorte
final sigue en los límites del mapa. La anchura, los colores, la
geometría de origen y el máximo de zoom conservan sus valores. La
pantalla de carga requiere un segmento con eje dentro del panel,
como antes.

La regresión proyecta 130 puntos con un giro de 41°. Con el eje a
2 px del borde, el trazo se ve dentro y los píxeles de fuera conservan
el fondo. A 12 px se descarta. La prueba cubre 2D y 3D y usa el
intérprete del simulador que aplica las órdenes de recorte.

Se reprodujeron la salida 10 de la V-30 y la salida 62 de la AP-7
en Ondara, con cartografía y geometría de enlaces BMW. La sesión de
guiado se construyó con esos enlaces para el ensayo. En 2D la
diferencia se limita a los primeros 8 px del panel, con 983 píxeles
en València y 919 en Ondara. En 3D recuperó respectivamente 46 y
44 píxeles en esa franja. Se inspeccionaron las capturas locales
`ruta-borde-v30-2d-antes.png`, `ruta-borde-v30-2d-despues.png` y la
variante en perspectiva. La carga de los módulos del mapa pasó en
Node 8.16.2. Queda validar la presentación en la MGU.

La suite secuencial registró 903 de 904 pruebas superadas. La prueba
del proceso de Android Auto agotó su plazo de arranque y pasó al
repetirla de forma aislada con sus límites originales.

### Nombres de embalses y sierras

Se cruzaron nombres genéricos BMD de tipo 14 y mallas reales en
`NHE19EI9.NDS`. La prueba usa el lector nativo y el recorrido
`cockpit-nds-worker` → `createBmwMap` → `createMapLabels` de la pantalla
principal. Las comparativas parten de `ac1d9fd` y usan los mismos datos,
encuadre y tema.

| Nombre BMW | ID BMD | Coincidencia local | Dibujo comparado |
|---|---:|---|---|
| Embassament del Sitjar | 457351 | Agua en niveles 9, 11 y 13 | Aparece a zoom 13,35 junto al anclaje hidrológico |
| Embalse de Maria Cristina / embassament de Maria Cristina | 162117 / 162118 | Misma coordenada y misma malla en niveles 9, 11 y 13 | Aparece a 13,85. A 15,25 pasa de dos rótulos a uno |
| embassament de Guadalest | 161650 | Agua en niveles 11 y 13 | Aparece a 14,15 con el nombre local |
| Sierra de Irta | 536544 | Área protegida en niveles 9 y 11 | Aparece a 13,3 dentro de la malla |

Las mallas de Gorg Blau y s’Albufera se comprobaron directamente en el
miembro BMD a niveles 11 y 13. El replay de s’Albufera carece de cobertura
de mapa en esa copia regional. Tibi y el pantà d’Elx conservan los
rótulos genéricos porque sus anclajes caían fuera de una superficie de
agua en los niveles comprobados. La clasificación de una sierra exige
una malla protegida.

El motor prueba primero el rectángulo completo dentro de la malla. En
Sitjar a 13,35 se comprobaron rectángulos de 110 × 43, 95 × 35 y 60 × 25
px que no cabían. Un depósito con anclaje confirmado puede conservar su
rótulo en el punto BMW o a un máximo de 22 px de él, sujeto a recorte y
colisiones. La deduplicación exige coordenadas idénticas, el mismo
título tras retirar el genérico y la misma superficie conectada. La
referencia BMD ordena las variantes de forma determinista.

Las capturas locales `nombres-regionales-*-dia.png` y
`nombres-regionales-*-noche.png` muestran las dos versiones. El registro
de terreno y vías coincide en número de palabras en las diez
comparaciones. En el encuadre detallado de Maria Cristina se pasan de
37.296 a 36.236 palabras totales al suprimir el rótulo duplicado. Son
medidas de las órdenes del simulador, con la presentación y la cadencia
del renderer pendientes en el i4.

### Museos y salas de exposiciones

El miembro NHE19EI9 contiene 68 registros de categoría 21010 y
los 68 comparten identificador con entradas 21070. La lectura
general de 128 registros por tesela dejaba fuera parte de estos
lugares. Entre los ejemplos confirmados están el IVAM, el Centre
del Carme, el Museu de Belles Arts de València y el MACA.
[IVAM](https://ivam.es/es/) · [Centre del Carme](https://www.consorcimuseus.gva.es/centro-del-carmen/) · [Plano de museos de València](https://cultura.gva.es/documents/161868724/164293680/Plano%2BMuseos%2BValencia.pdf/233b8351-4a8d-4740-bb57-c26b411575a3#page=1) · [MACA](https://maca-alicante.es/en/home).

La consulta 21010 tiene un límite propio de doce y va después de
las consultas anteriores. Conserva el nombre y la posición BMW.
El mapa usa el icono existente, el filtro de museos y el umbral
completo 16,3 con su transición de escala. En cinco teselas se
compararon los resultados del miembro y de un recorte con las
mismas filas. Coincidieron los 595 registros previos, en el mismo
orden, y se obtuvieron 25 registros 21010 con ocho identificadores
previamente ausentes.

| Tesela | Registros previos | Registros 21010 | Identificadores nuevos | Bytes previos → actuales |
|---|---:|---:|---:|---:|
| València, `-18:1796` | 167 | 7 | 6 | 6.193 → 6.496 |
| València, `-17:1796` | 143 | 1 | 1 | 5.571 → 5.624 |
| Alicante, `-22:1745` | 73 | 5 | 0 | 3.083 → 3.293 |
| Murcia, `-52:1728` | 137 | 6 | 1 | 5.455 → 5.688 |
| Palma, `120:1800` | 75 | 6 | 0 | 2.725 → 2.967 |

El identificador BMW conserva el punto preferido cuando coinciden
21010 y 21070. Si otro registro cultural o monumental tiene el
mismo título, se agrupa solo cuando coincide con un único recinto
21010 a 70 m o menos. La Llotja y el Palacio Almudí pasan de tres
referencias brutas a un punto. Los recintos cercanos con otro
título y las coincidencias ambiguas conservan sus propios puntos.

El binario x86-64 se compiló con el script del proyecto y
`-Wall -Wextra -Werror`. Usa libc, libm y símbolos hasta GLIBC
2.14. El ELF del paquete pasó la comprobación de las cinco teselas
en Linux bajo QEMU, con hash de los registros anteriores idéntico
y los veinticinco registros adicionales presentes. Los hashes
quedan en `native/javi-carlab/bin/SOURCES.txt`.

El simulador abrió las fichas del IVAM, Bellas Artes y MACA desde
sus marcadores, volvió al mapa y comprobó el filtro. Se compararon
130 fotogramas por variante con Node 8.16.2. El p95 de generación
de órdenes en el PC fue 6,53 → 6,53 ms, 20,08 → 17,07 ms y
21,72 → 24,83 ms respectivamente. La dispersión de la prueba
impide atribuir una mejora global de rendimiento. Las capturas
locales se llaman `exposiciones-*-antes.png`,
`exposiciones-*-despues.png` y `exposiciones-*-ficha.png`.
Queda comprobar la presentación y la cadencia en el i4.

### Transición de los edificios con altura

Las plantas BMD de los edificios entraban entre los niveles 16,25 y 16,8.
Al llegar al primer nivel se dibujaban de golpe todas las mallas con altura
disponibles. En la escena del Palau de la Música eso añadía 2.177 caras
opacas en perspectiva y en la Estació del Nord añadía 382 en planta.
El problema se reproduce al cruzar el umbral incluso con las mallas
ya leídas. La primera respuesta del lector también podía hacer aparecer
un conjunto entero con la cámara quieta.

Las mallas con altura siguen una curva entre 16,25 y 16,8, con un fundido
de 240 ms al llegar el primer conjunto válido. La lectura opcional sigue
activándose a 16,25. Una vez activa, se mantiene hasta 15,975 para que un
pequeño vaivén no alterne la solicitud. Se preservan la altura, el orden
de profundidad y, en este ensayo, la composición anterior de cubiertas
y mallas. A cámara quieta
varía el valor de una orden ALPHA y se reutiliza el resto del fotograma.
El valor se restablece al salir de la capa. [Protocolo de Renderer 0.6.32](https://github.com/robertnisipeanu/mgu-store/blob/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render/PROTOCOL.md#draw-ops).

En Node 8.16.2 se repitió la cámara sobre una selección fija de geometría
de València. Se decodificaron las mallas del miembro LME19EI9 y se
introdujeron en la respuesta del lector, dejando que producción procesara
el paquete y dibujara el mapa. A zoom 16,27, 16,38, 16,52, 16,67 y 16,8
la opacidad del modelo pasó de 255 constante a 1, 36, 124, 219 y 255
sobre 255. En la animación con cámara quieta la regresión comprueba que
las palabras del fotograma que siguen a ese valor permanecen idénticas.
Con terreno BMW y mallas fijados para las dos variantes, las imágenes
2D nocturna y 3D diurna coincidieron píxel a píxel al alcanzar la
opacidad completa. En 60 muestras alternadas por vista, con carga
concurrente en el PC, el p95 de generación de órdenes fue 109,49 → 130,25 ms
en Palau 3D y 5,58 → 13,40 ms en la Estació 2D. Hubo dispersión
entre pasadas. Queda medir el coste de composición y la cadencia en el
i4. Las capturas locales se llaman `transicion-edificios-*`.

#### Fachadas que cruzan el plano de recorte de la cámara

En la vista inclinada, el dibujante descartaba toda cara del edificio
si un vértice quedaba detrás del plano de recorte cercano. En la
muestra `LME19EI9.NDS` se reprodujo al acercar hasta 19,2 y girar junto
a edificios altos de Benidorm, Alicante, València y Palma. El lector
entregaba el modelo completo y la cara faltaba aun con la cámara fija.

El mapa recorta la cara que cruza el plano antes de dividir sus
coordenadas por la profundidad. Dibuja la parte que queda dentro y
conserva su color y su fundido. Las caras completas siguen usando la
proyección anterior. Una cara que queda completamente detrás de la
cámara no genera comandos. Los vértices en coordenadas de cámara solo
se guardan si un modelo tiene caras que necesitan ese recorte.

En siete capturas con el trabajador real, la calibración de cámara,
las vías, las superficies y la cantidad de modelos coincidieron con
la referencia `2d80b6c`. La comparación en cinco poses de día y dos de
noche mostraba el fragmento recuperado. Las capturas se pueden repetir
con `tools/map-runtime/Capturar-MapaCentral.js` y el catálogo E19 con su
miembro LME. La regresión reproduce una cara que cruza el plano con uno
o dos vértices, y una cara completamente fuera.

Se compararon órdenes del dibujante con Node 8.16.2. En seis vistas de
control de València, tres en planta y tres en perspectiva, coincidieron
los 1.680 cuadros. En las siete vistas cercanas se recuperó geometría
en los 1.960 cuadros. En la vista cercana de Alicante el p95 del
dibujante de edificios pasó de 0,685 a 0,955 ms. En el control del
Mercat Central en perspectiva pasó de 2,746 a 3,116 ms. El coste medido
corresponde solo al PC y a la generación de órdenes. Pasaron 963 pruebas
y la carga de los dos módulos con Node 8.16.2. Falta medir el coste y
observar la continuidad visual al acercar y girar en la MGU.

#### Carreteras visibles junto a edificios con volumen

En la vista inclinada, las mallas BMW se dibujaban después de la red
vial. Una fachada podía ocultar una calle o un tramo de vía férrea
aunque el mapa hubiese recibido y proyectado toda su geometría.

El mapa abre el recorte con el terreno y lo cierra al terminar la red.
Cuando hay volumen visible, intercala los túneles debajo de los
edificios y pinta el ferrocarril, los contornos, los rellenos y los
puentes encima. Los cruces entre los trazos viales mantienen el orden
según su topología. El fundido de los edificios actualiza su grabación
sin recalcular sus caras. Una respuesta suplementaria de Routing
reutiliza esa grabación y solo actualiza los trazos viales.

La regresión transmite al mapa un túnel, un modelo, un ferrocarril,
una calle y un puente. En `801e1c1` falla el orden y con la corrección
verifica las cinco capas. Una respuesta posterior añade otra vía y el
mapa la dibuja sin volver a proyectar el modelo. Las pruebas anteriores
siguen cubriendo las transiciones de opacidad de las cubiertas y el
reemplazo de un edificio.

Se compararon cinco escenas con `Capturar-MapaCentral.js`, el lector
de producción y E19 con sus modelos LME. En Alicante, 3.111 píxeles
recuperaron un color exacto del relleno, contorno o ferrocarril que
antes quedaba tapado. En Benidorm y València también se recuperaron
trazos. Los controles en planta y en Orriols sin modelos coincidieron
píxel a píxel. Las cinco parejas conservaron la calibración, los
recuentos del lector y la distribución de palabras enviadas por cuadro.

En 60 cuadros de movimiento por escena con Node 24 en PC, el p95 de
generación de órdenes pasó de 4,03 a 5,01 ms en Alicante y de 15,70 a
15,88 ms en el centro de València. Pasaron 964 pruebas y la carga de
los dos módulos instalados con Node 8.16.2. Falta medir la presentación
y la cadencia en la MGU.

### Nombres de polígonos y parques empresariales

El lector devuelve 3.763 nombres de objeto simple de tipo 000e del miembro
NHE19EI9. De estos, 632 coinciden con la familia de denominaciones industriales
probada en la muestra. El anclaje BMW queda dentro de una malla BMD 0x38
de niveles 11 y 13 en los nueve recintos comprobados directamente. Algunos
también tienen una malla urbana en el mismo punto. La clase industrial no se
deduce de la malla urbana, de la proximidad a una carretera ni de que el
nombre lleve «Parque». La categoría 15030 del catálogo POI devuelve 95
registros de universidades y sus edificios. La muestra no permite
atribuir una categoría análoga a colegios e institutos de enseñanza secundaria.

El mapa principal da la prioridad de superficie industrial a los nombres
con anclaje sobre una malla 0x38. El texto exacto del registro entra a
partir del zoom 13,65 con la transición de etiquetas existente. El anclaje
interior se comprueba al preparar los nombres, se proyecta en cada vista
y se somete a las colisiones con el resto de rótulos, la ruta y los
controles. Los recintos contiguos pueden compartir clase BMD. Por eso se
conserva el punto BMW en vez de buscar una posición en las parcelas vecinas.
Con un obstáculo se omite el rótulo y se puede volver a mostrar al liberarse.
Un nombre sin malla confirmada conserva su tratamiento anterior.

| Replay BMW, Node 8.16.2 | Visible antes → ahora (151 poses) | p50 de órdenes de etiquetas, ms | p95, ms |
| --- | ---: | ---: | ---: |
| Cabezo Beaza, día, 2D | 0 → 151 | 2,01 → 2,45 | 5,46 → 6,34 |
| Son Oms, noche, 3D | 0 → 151 | 2,07 → 2,27 | 9,66 → 12,19 |
| Marratxí, día, 2D | 0 → 151 | 2,09 → 2,55 | 4,87 → 5,78 |

Medición alternada con los mismos datos, 21 poses iniciales de calentamiento
y 130 medidas por versión. En Cabezo Beaza, la variante descartada que
buscaba espacio en toda la malla alcanzó un p95 de 14,95 ms. Los valores
corresponden a generación de órdenes en el PC. Queda medir el impacto sobre
la CPU y la presentación en la MGU. Capturas locales de las familias
`industrial-cabezo-beaza-dia-*`, `industrial-son-oms-noche-*` e
`industrial-marratxi-dia-*`.

### Agrupación de aparcamientos y accesos

«La Via» aparecía dos veces en Dénia. El catálogo BMW asigna
`1207960674` como hijo de `1207960816` mediante `poiRelationTable`
tipo 0. Los dos registros `11040` distan 317 m y enlazan con dos
tramos distintos. El operador confirma que el recinto tiene varias
entradas. Nueva Condomina comparte `1375758707` con ocho puntos de
aparcamiento relacionados. Los operadores se usaron para contrastar
la interpretación, y las posiciones y relaciones vienen de BMW.
[Parking La Vía](https://parkingdenialavia.es/tarifas/) ·
[Aparcamientos de Nueva Condomina](https://nueva-condomina.klepierre.es/servicios/aparcamiento-para-coches).

La muestra E19 tiene 49 relaciones de tipo 0 entre registros de una
misma categoría de aparcamiento. Se emite la relación solo cuando el
titular es único. `map-pois` añade el identificador de 32 bits antes
del nombre y lo indica con `0x20000000`. Se mantienen la selección,
el límite y las coordenadas del paquete anterior. En 23 celdas
coincidieron identificadores, categorías, coordenadas, nombres y
orden de los 1.770 resultados. Se recuperaron los 44 vínculos que
entraban en esa selección. Los cinco restantes tampoco estaban en
la lista anterior. Una muestra sin `poiRelationTable` produjo las
mismas tramas antes y después.

La vista da prioridad al titular. Si este está fuera del encuadre,
tapado o colisiona, el primer acceso visible representa al grupo.
Al acercar el mapa, los accesos adicionales aparecen gradualmente
hasta zoom 17,8, con un pin más pequeño y ficha propia. Se evita
repetir el nombre junto a esos pines secundarios. Los aparcamientos
homónimos que BMW no enlaza siguen siendo puntos independientes.
La búsqueda, las categorías y el dibujo del cuadro mantienen sus
rutas existentes.

En PC se compararon cuatro escenas con el mismo encuadre y tema.
A escala de barrio el recuento bajó de dos a un pin del mismo
aparcamiento tanto en Dénia como en Nueva Condomina. En Murcia se
vio el acceso que quedaba disponible en el encuadre. En el acercamiento
diurno y nocturno de Dénia se vieron el titular y su acceso secundario.
Se abrió por toque la ficha «Acceso al aparcamiento» de `1207960674`
y se volvió al mapa. Las capturas son `comparativa-denia-aparcamiento.png`,
`comparativa-denia-aparcamiento-detalle.png`,
`comparativa-denia-aparcamiento-noche.png` y
`comparativa-murcia-aparcamiento.png`.

El lector se compiló con MSVC `/W4 /WX` y `Build-NdsReader.ps1` con
Clang 19 de NDK 28.2, sysroot GLIBC 2.27 y `-Wall -Wextra -Werror`.
El ELF x86-64 usa `/lib/ld-linux-x86-64.so.2`, depende de libc y libm
y requiere como máximo el símbolo versionado GLIBC 2.14. En QEMU
arrancó con GLIBC 2.27 y recuperó 9 relaciones y 2 titulares de la
muestra BMW. El SHA-256 del binario es
`27f9232d91a0da478dc3d13f197b25d2e8c7ee7baffe21845150f11ee7148ad3`.
Falta comprobar la selección y la legibilidad en la unidad.

### Aeropuertos y centros sanitarios

En E19, BMW enlaza las llegadas y salidas de Palma, Menorca, Alicante
y València con sus aeropuertos `14010`. En `16020`, los accesos de
urgencias de Dénia y Formentera están vinculados a sus hospitales.
E35 y EAA ofrecen el mismo tipo de relación para ejemplos de Guernsey,
Jersey, Malta y Gozo. El lector conserva un vínculo solo si el titular
es único, de la misma categoría, y figura en ese miembro. La selección
de la tesela sigue respetando su cupo anterior.

En 86 celdas de esos tres miembros se cotejaron 3.081 POI entre el
lector anterior y el nuevo. Coincidieron sus identificadores, nombres,
coordenadas y orden. El nuevo comando añadió 99 vínculos, 91 en E19,
tres en E35 y cinco en EAA. El comando anterior devolvió los mismos
bytes con ambos ejecutables. En Linux bajo QEMU, con GLIBC 2.27, se
recuperaron dos titulares y sus tres accesos BMW en las celdas de Palma
y Dénia. El ELF x86-64 usa `/lib/ld-linux-x86-64.so.2`, necesita `libc`
y `libm` y su requisito máximo de símbolos es GLIBC 2.14. Se compiló
`tools/map-runtime/nds-read.c` con NDK 28.2, sysroot GLIBC 2.27 y
`-Wall -Wextra -Werror`. El SHA-256 del binario es
`af5e2ece8d7bfeb4eccf5182616d22bd5d36c4aa09f10154fe523c1dd9601675`.

La vista prueba el titular primero. Si queda fuera, lo tapa un panel o
colisiona con otro pin, un acceso visible representa al recinto. Los
accesos tienen un cupo separado por categoría y entran gradualmente
hasta zoom 17,5. El pin secundario es más pequeño. Su nombre compite
por espacio después del nombre del titular y puede abrir su propia
ficha. Un recinto homónimo sin vínculo BMW conserva su identidad.

En `Capturar-MapaCentral.js`, con un índice de ensayo y los datos E19,
Palma a zoom 16,7 pasó de tres pines del mismo aeropuerto a uno. En
el acercamiento a 18,15, con el titular fuera de la vista, quedaron
seleccionables Sortides y Arribades. En Dénia de noche a zoom 19 se
conservaron el hospital y el acceso de urgencias, ambos con su nombre.
Las vistas de control en Orriols y la vista general de Dénia coincidieron
píxel a píxel.
La calibración de cámara y el número de vías y mallas recibidas
coincidieron. Pasaron 962 pruebas y la sintaxis y carga de los módulos
instalados cambiados con Node 8.16.2. Queda comprobar la lectura y el
toque en la MGU.

### Castillos en el mapa principal

El miembro BMW `NHE19EI9.NDS` contiene 27 entradas con nombre que
empieza por «Castell» o «Castillo» entre las categorías 21060 y 21090.
Una identifica el ayuntamiento de Castelló y conserva el tipo
anterior. La coincidencia de categoría y denominación explícita limita
la regla a 26 candidatos de patrimonio en la muestra. El catálogo
mezcla nombres parecidos en restaurantes y alojamientos de otras
categorías, que quedan fuera de la regla.

| Lugar cotejado | Categoría e identificador BMW | Comparación con `e0aa392` |
| --- | --- | --- |
| Castell de Dénia | `21060`, `1207960712` | Icono y rótulo de día a 16,3 y en perspectiva nocturna a 16,4 |
| Castillo del Papa Luna | `21060`, `167778145`; `21090`, `167778146` | Dos registros BMW con el mismo nombre separados unos 42 m. El mapa conserva el de monumento y distingue el icono del museo contiguo |
| Castell de Sagunt | `21060`, `402723077` | Icono específico a 16,35 |
| Castell de Forna | `21090`, `1208007450` | El icono aparece a 16,5. El registro secundario sigue visible cuando no hay uno de monumento |

Se usaron las referencias públicas para verificar qué son esos
lugares. El nombre, la categoría y las coordenadas del mapa vienen
del miembro BMW. [Dénia](https://denia.net/que-visitar/castillo-de-denia/) ·
[Peñíscola](https://castillodepeniscola.dipcas.es/es/exposiciones/public/ver?id=8) ·
[Sagunt](https://www.comunitatvalenciana.com/es/valencia/sagunt-sagunto/monumentos/castillo-de-sagunto) ·
[Forna](https://www.comunitatvalenciana.com/va/alacant-alicante/latzubia).

El icono llega a opacidad completa a zoom 15,65, conserva el filtro
«Lugares de interés» y usa la paleta patrimonial en ambos temas.
El punto 21090 se omite si coincide en nombre con exactamente un
monumento a 60 m o menos. La regresión reproduce la coincidencia,
el homónimo distante, el punto alternativo que llega solo y la
ambigüedad entre dos monumentos. La ficha local se abrió por toque
sobre el icono de Dénia y se cerró con el botón de vuelta.

Se inspeccionaron las capturas `comparativa-denia-castillo.png`,
`comparativa-denia-castillo-noche.png` y la ficha. Las cinco escenas
usan el lector nativo de BMWLauncher y la misma cámara en ambas
versiones. Pasaron 942 pruebas del emulador y cargaron los cuatro
módulos JS modificados con Node 8.16.2. Pendiente comprobar la
legibilidad y el toque en la MGU.

### El recorte del terreno en perspectiva

El mapa principal proyectaba una malla hasta encontrar un vértice
tras el plano cercano. En ese caso volvía a calcular sus vértices
desde el principio y aplicaba el recorte de perspectiva a cada
triángulo. Ahora conserva la proyección de los vértices anteriores,
recupera las dos coordenadas de suelo que alimentan el primer cruce
y reutiliza tres posiciones de suelo durante el resto de la malla.
Los triángulos enteramente visibles conservan sus coordenadas y su
orden, y se recortan por el plano cercano los que lo cruzan.

Se comparó con `e3b470a` en Windows y Node 8.16.2, alimentando ambas
versiones con la misma respuesta del lector BMW. Coincidieron todas
las palabras de 3.100 registros de terreno, con 620 poses por escena,
en Palma 3D, Sierra Espuña 3D, Mar Menor 3D y València en 2D y 3D.
Se incluyeron cambios de rumbo, inclinación, zoom y tema. La
regresión reproduce una malla con triángulos visibles antes y
después de una secuencia tras el plano y coteja las coordenadas del
grabador con el recortador original.

En una repetición de València 3D, en 21 poses instrumentadas,
las proyecciones pasaron de 202.151 a 201.401 y las llamadas a
`clipTriangle` de 2.855 a 901. Los tiempos de generación de órdenes
se midieron en 520 poses por variante, alternando el orden:

| Pasada de València 3D | Mediana antes → después | p95 antes → después |
|---|---:|---:|
| Serie de cinco escenas | 7,404 → 7,174 ms | 32,425 → 24,106 ms |
| Repetición de una escena | 3,339 → 3,291 ms | 6,836 → 7,612 ms |

Las mediciones confirman el menor número de operaciones y muestran
dispersión en la latencia. Falta medir CPU, transferencia y
presentación en la MGU.

#### Agrupación de triángulos visibles en mallas recortadas

Se reconstruyó el fondo del encuadre de la A-7 con la respuesta BMW de
17 teselas. Dos cortes verticales ubican el cambio de color a unos 53 y
68 m del borde de tesela más cercano. En ambos, las mallas de niveles 11 y
13 pasan de tierra a zona protegida en el mismo sitio. El nivel 9 mantiene
una zona protegida más general sobre ambos lados. El borde visible es el
contorno de la superficie de detalle en esta muestra. La captura local
`diagnostico-corte-a7-fondo.png` conserva ese límite.

Tras entrar en el recorte de perspectiva, el dibujante enviaba los
triángulos enteramente visibles uno a uno. Ahora graba las rachas
consecutivas juntas hasta que un triángulo se recorta o sale de pantalla.
El recorte, descarte, conjunto, color y orden de las caras se conservan.
La regresión compara los vértices antes y después de tres puntos detrás
de la cámara y exige dos grupos de tres caras visibles.

| Replay en Node 8.16.2 | Cuadros | Llamadas medidas al grabador, antes → después | Palabras de terreno, antes → después |
| --- | ---: | ---: | ---: |
| València 3D, solo mallas que cruzan el plano | 900 | 772 → 450 | 295.744 → 276.336 |
| A-7 3D, escena completa | 320 | 406 → 329 | 166.783 → 162.079 |
| València 3D, escena completa | 320 | 18.470 → 18.334 | 24.449.461 → 24.441.745 |
| València 2D, control | 320 | 810 → 810 | 964.203 → 964.203 |

Las llamadas se instrumentaron cada 30 cuadros. Las palabras se sumaron
en todos. En los 1.860 cuadros se comparó cada coordenada y color del
flujo de triángulos en su orden original. La latencia en PC fue variable
y no acredita una mejora de tiempo total. Falta medir el coste de envío
y la presentación en la MGU.

### Sedes municipales en el mapa principal

El miembro regional `NHE19EI9` contiene 380 registros `15100` en 361 celdas
de nivel 13. En la muestra hay hasta tres por celda. El lector anterior no
seleccionaba esa categoría. Los nombres y las posiciones del Ajuntament de
Dénia y del Ayuntamiento de València corresponden a sus sedes de la plaza
de la Constitució y la plaça de l’Ajuntament, respectivamente.
[Sede de Dénia](https://sede.denia.es/sta/CarpetaPublic/doEvent?APP_CODE=STA&PAGE_CODE=PTS2_TITULARSEDE&lang=ES).
[Casa consistorial de València](https://www.valencia.es/es/-/infociudad-ayuntamiento-de-val%C3%88ncia-plaza-de-l-ajuntament-visitas).

La consulta `map-pois` reserva hasta ocho registros por celda para esta categoría.
Conserva el nombre principal original y no comparte el límite de lectura de los
servicios y puntos existentes. El mapa aplica el fundido habitual de 0,35 niveles
hasta 16,3 y usa el filtro de lugares de interés. El edificio con bandera tiene
colores propios de día y noche. El rótulo puede desplazarse al lado libre del
icono y cede espacio a las calles y a las indicaciones del guiado. La ficha local
utiliza el nombre, la categoría y las coordenadas del registro.

Comparación del lector de Windows con el miembro BMW y del ELF de producción en
Linux x86-64 sobre cinco celdas. Se obtuvo un punto municipal adicional en
cada una. Los 343 registros anteriores conservaron sus bytes y orden. El ELF
usa el intérprete `/lib/ld-linux-x86-64.so.2` y referencias a glibc hasta 2.14.
SHA-256 del binario `25dcd6b19fb363bff4788c8596861c08d2389d27d00784fccb2d2a65d456b287`.

En PC con Node 8.16.2 se revisaron las capturas `ayuntamientos-*-antes.png`,
`ayuntamientos-*-despues.png` y `ayuntamientos-*-ficha.png` de Dénia y
Pedreguer en 2D diurno y de València en perspectiva nocturna. El nombre es
visible en Dénia. En Pedreguer y València el icono permanece identificado y
la ficha da el nombre completo al tocarlo. La prueba volvió al mapa y comprobó
también el filtro de lugares de interés. Falta revisión física en la MGU.

### Teselas BMD compartidas

El ELF original `libnav_ndslib.so` contiene una consulta de `ndsData`,
`versionId` y `tilePatternId` para la tesela y otra de `ndsData` y
`versionId` por patrón. Estas cadenas se verificaron con `llvm-strings`.
SHA-256 del ELF
`37d89e92fc3747efac69fa8d39d913c341e2ce3dfe4114f3e25893a29c4ea0ce`.
Las tres bases reconstruidas del ensayo comparten el esquema BMD.

| Miembro BMW | Ámbito de la muestra | Filas BMD | Referencias a patrones |
| --- | --- | ---: | ---: |
| `NHE35BC5.NDS` | Islas del Canal | 167 | 0 |
| `NHEAABC5.NDS` | Malta | 130 | 0 |
| `NHE19EI9.NDS` | Levante y Baleares | 10.627 | 2.927 |

Las dos muestras insulares tienen agua litoral BMD `0x99` desde el
nivel 7. El cambio conserva la regla de dibujar el agua acreditada en la
vista regional. En el Levante, las 2.927 teselas comparten 17 patrones de
nivel 13. Todas contienen la clase terrestre `0x9f`, 58 incluyen zona
protegida `0x52`, 41 agua litoral `0x99` y 12 bosque `0x82`. Ninguna
tiene un BLOB directo o una referencia huérfana en esta muestra.

`map-tiles` reúne cada tesela con su patrón solo si falta su BLOB
directo. La cabecera transporta el ID solicitado y el decodificador
conserva esa proyección, el orden de petición y sus límites existentes.
El mecanismo `tiles` del cuadro conserva la consulta anterior.

Las 2.927 respuestas del lector Windows coinciden byte a byte con los
patrones de la base original. Se conservaron también 117 controles
con BLOB directo en los tres miembros. El mismo comando devolvió los
99 bytes del patrón litoral de Mallorca en Linux x86-64 bajo QEMU,
usando una muestra SQLite ZV-zstd reducida. `Build-NdsReader.ps1`
compiló con NDK 28.2.13676358 y avisos como errores. El ELF usa
`/lib/ld-linux-x86-64.so.2`, libc, libm y símbolos hasta GLIBC 2.14.
SHA-256 de la fuente
`6893542366d7296a0aa356202e66fb6e3368c793539f7bdd4e4a17ba342c0008`.
SHA-256 del binario
`3591f7c3e59afd8706df4d2f1ab8de852600a2b47dd1392535400254e440fd54`.

En PC se compararon cuatro escenas a zoom 14. Con cobertura normal del
catálogo las imágenes de día y noche coinciden píxel a píxel, aunque el
lector nuevo dibuja las superficies de nivel 13 antes omitidas. Con un
catálogo de ensayo limitado a filas con patrón y a la misma escala, el
lector anterior deja en blanco el encuadre del bosque de Mallorca y
dos encuadres litorales. La lectura por patrón presenta las clases BMW
de bosque y agua litoral en esos tres controles.

Pasaron 932 pruebas con
`node --test --test-concurrency=1 --test-timeout=30000 --test-force-exit emulator/split/*.test.js`,
y la sintaxis y carga del módulo en Node 8.16.2. La regresión del
lector comprueba que la ruta de carga del cuadro sigue separada. Queda
medir el efecto de lectura y dibujo en el catálogo activo de la MGU.

### Áreas de descanso y de servicio en el mapa principal

El código 11020 de NHE19EI9 incluye instalaciones con servicios, zonas de
descanso y puntos que solo tienen el nombre del área. Todos se dibujaban
con el mismo icono de descanso y la ficha repetía esa categoría. En la
muestra BMW hay 34 puntos repartidos en 24 teselas de nivel 13. El máximo
observado es de tres por tesela. En 24 puntos el catálogo relaciona el área
con una gasolinera, un cargador o un restaurante mediante una relación
padre → hijo de tipo 0 y categorías 12000, 13000 o 19030. El sentido de la
relación se contrastó con los nombres y los registros de acceso. El informe
de concesiones identifica San Antonio y La Safor como áreas de servicio de
la AP-7. [Ministerio de Transportes](https://publicaciones.transportes.gob.es/downloadcustom/sample/1388#page=64).

El lector anuncia el vínculo con el bit 30 del código y conserva el
tamaño del registro. El bit 31 sigue reservado al acceso de una salida.
El lector extrae hasta ocho puntos 11020 por tesela y usa el nombre si el
miembro carece de tabla de relaciones. Las áreas cuyo nombre identifica
el descanso mantienen la mesa. Las que BMW denomina área de servicio o
vincula a un servicio presentan una señal azul S. Las demás conservan un
símbolo de información y la ficha usa «Área de carretera». El filtro
«Servicios en carretera» abarca las tres variantes. Cada ficha conserva
las coordenadas BMW. Un punto de servicio próximo conserva su icono y el
área puede desplazarse en pantalla con un enlace visual a su anclaje.

Las 34 áreas conservaron el nombre, las coordenadas y su ID. La marca
binaria coincidió con las 24 relaciones verificadas mediante consulta
independiente. Los 186 registros de otros tipos en esas teselas conservaron
sus bytes. El ensayo del lector bajo QEMU recuperó cinco áreas y verificó
cuatro controles: La Plana en ambos márgenes, San Antonio I y el área de
descanso de Murcia con servicio asociado. El caso de descanso mantiene
la clasificación explícita del nombre aunque el dato binario indique
también un servicio. El miembro de prueba con el esquema sin relaciones
conservó 43 registros.

Se capturaron el mapa y las fichas de La Plana de día y San Antonio de
noche, con dos puntos distintos en cada caso. En el acercamiento 3D de
Murcia el surtidor tapaba el icono del área de descanso. Con el ajuste
los dos iconos son visibles y la ficha se abre desde el de descanso.
Las capturas areas-carretera-*.png se guardaron en la carpeta local
de previsualización. El binario x86-64 se compiló con LLVM 19.0.1
y avisos como errores. Usa /lib/ld-linux-x86-64.so.2, libc y libm,
con GLIBC máxima 2.14. SHA-256
09b92b04d74e4f47ae3444b3952e16541cff2a241c6ebca4a3aa01772edb40b9.

Pasaron 938 pruebas del simulador, la comprobación de carga con Node
8.16.2 y la regresión del solape con el surtidor. Queda la revisión de
la presentación y el toque en la MGU.

#### Nombres bilingües de una misma población

La captura nocturna del casco de Jávea mostró juntos «Jávea» y «Xàbia».
El miembro BMW NHE19EI9 tiene el municipio 237223 y el núcleo 432821.
Cada registro contiene el nombre primario del otro como variante. El núcleo
referencia al municipio. Cerca del núcleo hay un tercer registro de tipo
0x000e, 160200, con «Jávea» a 23,26 m. Era el rótulo duplicado a escala
17,4, cuando el municipio ya queda fuera de su intervalo de zoom.

El lector interpreta dos formatos comprobados de la colección de dos nombres.
Cuando es un municipio y su núcleo, ambos deben pertenecer al mismo miembro,
el núcleo debe identificar al municipio y cada variante debe coincidir con
el nombre primario del otro. El zoom sigue eligiendo el anclaje preferente
y el de reserva puede dibujarse si el preferente queda cubierto. A escala
de calle, un punto auxiliar del mismo miembro, con el nombre alternativo
exacto y cerca de un único núcleo que lo anuncia, comparte su espacio de
rótulo. El margen de 50 m es un criterio de asociación local de BMWLauncher.
Las variantes de formato desconocido conservan el nombre primario.

Se comprobaron los 7.100 registros del lector de producción. Todos
conservaron el texto primario, las coordenadas y los identificadores.
Se recuperaron 100 variantes de los formatos admitidos y 12 pares con
referencia recíproca. En Jávea, Jalón, Useras y Mogente hay además un
punto con el nombre alternativo a menos de 50 m del núcleo. La
regresión cubre los dos formatos, los bytes truncados de la variante,
la cobertura del anclaje, un barrio distinto y los homónimos distantes
o de otro miembro. En la repetición nocturna de Jávea a zoom 17,4 se ve
«Xàbia» una sola vez. Queda validar la lectura en la MGU.

### Comparación reproducible del mapa principal

**Capturar-MapaCentral.js** usa Node 24 en el PC, el auxiliar NDS de cada
revisión y el mismo reproductor de órdenes para las capturas. Requiere un
catálogo BMW local y un lector ejecutable para el PC. Genera un PNG por
escena y **medicion.json** en la carpeta de salida. El archivo de escenas
es JSON. Cada entrada requiere **id**, **latitude**, **longitude**,
**zoom**, **pitch**, **bearing**, **theme** y **speed**. **route** admite
una lista de puntos BMW ya verificados para reproducir el trazado; este
ensayo no inicia guiado en la unidad. **missing** marca un control que
debe acabar sin cobertura.

```powershell
node tools/map-runtime/Capturar-MapaCentral.js RUTA_CATALOGO_NDS RUTA_LECTOR_PC RUTA_ESCENAS_JSON RUTA_SALIDA [CHECKOUT]
```

En una revisión anterior al adaptador gráfico del PC se usa una copia de
ese mismo adaptador en el árbol de ensayo. Se iguala la altura visible
a 464 píxeles lógicos para fijar el anclaje del coche y la focal de ambas
revisiones. Las calibraciones comprueban tres puntos por cámara.
La herramienta mide generación de órdenes en PC en 60 cuadros con
pequeños desplazamientos y giros. Excluye la rasterización del PNG, el
transporte al renderer y la presentación. El recuento de caminos y mallas
describe lo recibido del auxiliar y puede incluir geometría de respaldo
y mensajes sucesivos. El tiempo del primer mapa incluye arranque del
auxiliar y carga local. `stages` registra la geometría inicial, el mensaje
que confirma la primera ventana detallada, los primeros modelos, los
primeros nombres y los primeros POI. Estos hitos son de recepción en el
PC. `firstMapMs` marca el primer dibujo que declara listo el mapa.

#### Espera de capas por escena

Una vista puede estar dibujando suelo y carreteras aunque falte
una entrega opcional. Para comparar la misma riqueza cartográfica,
usar `requiredLayers` además del encuadre. Por ejemplo, añadir a
la escena del puerto de Dénia los siguientes campos:

```json
{
  "requiredLayers": ["routing", "placeNames", "pois"],
  "timeoutMs": 22000
}
```

`requiredLayers` admite `routing`, `models`, `relief`, `placeNames`,
`streetNames` y `pois`. El capturador toma los nombres y los POI
de la selección que tiene la vista y cuenta los registros de
Routing, edificios y relieve en los paquetes completos de la revisión
del mapa. Una capa exigida debe aportar al menos un registro. El
recuento acredita disponibilidad para dibujar. El resultado visible
se comprueba en el PNG, donde siguen aplicándose zoom y colisiones.
El plazo por defecto es de 14 s y se admite un valor entre 5 y 60 s.
Al vencer, el error identifica cobertura y capas que falten.
Las escenas antiguas siguen pudiendo indicar solo `minimumReplies`.

El archivo `medicion.json` incluye los recuentos de la captura en
`layers`. `Comparar-CapturasMapaCentral.js` exige evidencia positiva
de cada capa solicitada en las dos revisiones y muestra los recuentos
junto a las imágenes. Se pueden comparar revisiones que contienen
cantidades diferentes, por ejemplo para comprobar una mejora de
cobertura. El SHA-256 liga cada PNG a su fila de medición. El informe
rechaza un PNG de otra toma aunque coincidan su nombre y dimensiones.
Un JSON de escenas con BOM de Windows se puede usar con ambas
herramientas.

En la escena de Dénia se retuvo 5,5 s la respuesta de POI del auxiliar
de producción, con el catálogo BMW E19 y el mismo lector de PC.
La herramienta anterior guardó el mapa sin la entrega de POI.
La nueva observó los 64 puntos a los 7,77 s en la primera pasada y
guardó la captura cuando se estabilizó la escena. El comparador
rechazó la captura anterior por falta de evidencia de capas. En
otra pasada se descartó la respuesta de POI y la herramienta agotó
el plazo indicando `faltan capas: pois`, sin guardar un PNG de
esa escena. Con un encuadre que deja visible el icono del ferri,
las pasadas normal y retrasada dieron el mismo PNG de 1.042 × 468.
El comparador rechazó la mezcla de la medición con un PNG de otro
encuadre del mismo tamaño. Son pruebas en el PC sobre el proceso
auxiliar real, con la espera provocada por el arnés.

#### Resultado del lote comparativo

Referencia histórica 3ab06c7 con su lector y candidato 0.2.85 con el
lector de a11dcad. Ambos leyeron la misma muestra BMW E19 y usaron el
mismo anclaje, orientación, zoom y focal del panel de prueba. Se
comprobaron diez escenas con cobertura, entre 12,6 y 19,2 de zoom,
en los dos temas y con velocidades de ensayo entre 0 y 118 km/h.
El guiado de Ondara reproduce nueve vértices BMW del enlace. Los
guiones de la tarjeta se conservan porque la prueba no inyecta ETA.

| Escena | Qué se ve en las capturas | p95 generación PC antes → ahora (ms) | Mediana de palabras antes → ahora |
| --- | --- | ---: | ---: |
| Puerto de Dénia | Costa, tres trazos de ferri discontinuos, nombres y referencias de acceso | 8,20 → 7,69 | 77.228 → 56.580 |
| Casco de Jávea | Jerarquía nocturna, calles, POI, un rótulo de la localidad | 5,11 → 8,19 | 9.572 → 19.181 |
| Fuente del Jarro | Zona de actividad, nombre, cargador y referencias sobre vías principales | 4,94 → 2,57 | 4.840 → 9.688 |
| Sierra Espuña | Contorno arbolado y nombre del parque. Las vías menores quedan pálidas en el tema diurno | 5,70 → 7,31 | 24.224 → 29.516 |
| l'Albufera | Agua, costa, nombre del humedal y jerarquía regional legible con menos viales secundarios | 18,72 → 7,04 | 151.233 → 44.353 |
| Orriols | Calles de detalle desde BMW donde la referencia entrega solo superficies para la ventana | 1,07 → 1,60 | 1.568 → 1.959 |
| Ciutat Vella, zoom 19,2 | Calles, plantas de edificios y puntos de interés en una ventana antes vacía | 2,20 → 5,10 | 1.691 → 3.758 |
| AP-7 en Ondara | Ambas calzadas, salidas, escudos, localidades y cursos de agua | 10,14 → 10,05 | 44.313 → 65.641 |
| Enlace de Ondara con trazado | Línea azul sobre el ramal, contorno y cruce viario legibles en perspectiva | 5,38 → 4,61 | 4.033 → 9.058 |
| Enlace V-30 | Ramales y entorno viario visibles frente a una vista con cobertura de vías parcial | 4,65 → 11,09 | 5.011 → 102.275 |

Las cifras comparan revisiones con distinta cantidad de información
visible. El primer mapa en el candidato llegó entre 0,74 y 1,10 s en
este lote frente a 0,55–0,87 s en la referencia histórica. La V-30
concentra el incremento mayor de palabras y queda como caso prioritario
del ensayo de rendimiento MGU. Dénia y l'Albufera muestran el descenso
de órdenes de una panorámica cuando se aplica la jerarquía del nivel.
Las parejas **comparativa-central-*.png** y la lámina de seis casos se
guardaron fuera del repositorio. La comparación aislada con a11dcad
en Jávea cambia 466 píxeles dentro de un rectángulo de 44 × 15 del
rótulo duplicado. El resto de esa captura coincide.

Pedrezuela, Colmenar Viejo, Madrid y la A-1 se comprobaron como
controles sin datos de la muestra. Ambas revisiones muestran
«Mapa BMW no disponible en esta zona» y reciben cero geometrías. La
muestra E19 carece de esas teselas y el índice del ZIP incompleto
falla su CRC. Quedan por validar esas cuatro zonas con cobertura
BMW íntegra, la comparación equivalente con AA y BMW, y la cadencia
de presentación en la unidad.


### Índice europeo del mapa principal

El primer fragmento de 8 MiB del ZIP, cotejado con el SHA-1 del
manifiesto de fragmentos original, permite leer parte de las páginas
del catálogo europeo `ME__/0ME__EI9.NDS`. La extracción encontró
87.248 filas distintas para los niveles 7, 9, 11, 13 y 15. La página
inicial de SQLite queda fuera de lo recuperado. Las filas se probaron
en un catálogo de ensayo con esquema reducido e integridad SQLite
comprobada. El resto de datos del producto sigue siendo parcial.

| Comparación en el PC | Lectura anterior | Mapa principal |
| --- | ---: | ---: |
| Filas del lector en el catálogo de ensayo | 8.192 | 87.248 |
| Miembros NHE seleccionables | 50 | 115 |
| Roma, Praga y Varsovia | Fuera de las filas devueltas | Miembros B3, 81 y 83 |

El lector completo produjo 1.641.157 bytes con el protocolo agrupado.
La consulta materializada tardó unos 196 ms en el lector del PC. El
auxiliar seleccionó 80 ventanas repetidas de 64 teselas en una media
de 3,80 ms por ventana con Node 8.16.2. La memoria y la cadencia en
la MGU quedan pendientes. El límite de respuesta sigue en 8 MiB.
El lector Linux x86-64 se compiló con el NDK 28.2, requiere hasta
GLIBC 2.14 y reprodujo en QEMU las 8.192 entradas del cuadro y las
87.248 del mapa principal. Pasaron las 944 pruebas del emulador.
Las capturas de El Saler de día, Oliva Nova, Xàbia y Mestalla
coincidieron. El Saler nocturno difirió en un único recuadro de 68 × 21.

El catálogo de ensayo conserva el miembro de detalle de Madrid,
Pedrezuela, Colmenar Viejo y la A-1 en ambas lecturas.
La selección al nivel 13 incluye `E17/NHE17EI9.NDS`. Hay dos de
sus once fragmentos verificados en las copias disponibles y ambos
siguen siendo insuficientes para extraer las teselas de esas zonas.
La validación visual requiere el miembro íntegro o capturas equivalentes
del i4.

#### Comprobación de los fragmentos de Madrid

La pieza no consecutiva de E17 coincide con el SHA-1 del manifiesto.
Contiene un bloque DEFLATE almacenado que permite reanudar la lectura
desde ese límite dentro de la pieza. Se cotejaron el identificador de
cada página y el tamaño de su bloque con el índice ZV del prefijo.
Cada marco admitido produjo exactamente 65.536 bytes. Se recuperaron
265 páginas adicionales (1208–1472), frente a las 31 visibles sin
reanudar la descompresión. Las dos piezas aportan 488 páginas de
las 2.645 declaradas. El inventario sigue sin recuperar un registro
BMD de geometría completo. El mismo inventario identificó 7.372 registros
compatibles en el control E19, incluidos registros con páginas de desborde.

Se siguieron los límites de fila SQLite con signo desde la página 37.
Como control, en E19 completo esa página es la raíz de `bmdTileTable`
y 78 búsquedas de teselas existentes llegaron a la hoja que contenía
su identificador. En E17 se recuperó la misma estructura interior.
El recorrido localiza las hojas esperadas, aunque la primera página
con el esquema y las hojas necesarias están ausentes de los fragmentos.

| Centro del encuadre | Nivel 7 | Nivel 9 | Nivel 11 | Nivel 13 | Nivel 15 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pedrezuela | 601 | 604 | 660 | 704 | 600 |
| Colmenar Viejo | 601 | 604 | 657 | 703 | 600 |
| Madrid | 601 | 602 | 629 | 691 | 588 |
| A-1 | 601 | 604 | 659 | 704 | 600 |

El índice europeo parcial señala también E14 y E15 para algunas
teselas y `OMEZ_EI9.NDS` en el nivel 7. Las tres copias locales del
ZIP solo contienen una pieza comprobada de E14 y ninguna de E15 ni del
miembro de nivel 7. En E14 se identificaron 221 páginas candidatas
por su marco Zstd. Falta su índice para confirmar los números lógicos
y el inventario no encontró geometría BMD completa. Las pruebas se
hicieron en copias locales, fuera del repositorio. Los cuatro casos
siguen siendo controles de ausencia de cartografía de la muestra.


### Reintento selectivo de teselas entre miembros

El catálogo contiene un campo binario cuyo tamaño coincide con un
bit por celda y relleno a cero en las 87.248 filas verificadas. Se
cotejaron ocho recorridos de esos bits con los identificadores reales
de E19. Al nivel 13, 1.953 de las 9.389 teselas BMD del miembro
quedaron fuera de los rectángulos E19 recuperados del prefijo, y cada
interpretación de bits dejó más teselas fuera. El prefijo del catálogo
es parcial. Falta acreditar el significado de cada bit y su relación
con BMD. Se conserva la lectura por rectángulos y nivel padre.

Con una lectura interrumpida o una tesela dañada, el lector principal
marcaba pendiente la tesela entera y descartaba las respuestas válidas
de otros miembros. La caché conserva ahora los miembros confirmados,
incluido el resultado vacío cuando el proceso termina correctamente.
Comparte los topes de 112 teselas y 95.000 vértices con las entradas
completas. La tesela combinada sigue incompleta hasta resolver todos
sus miembros. El cuadro conserva su lector.

La regresión con terreno válido en un miembro y un bloque malformado
en otro falló con la referencia y pasó con la corrección. Se repitió
la misma ventana de nueve teselas BMD de nivel 13 cerca de Dénia
24 veces, con el proceso nativo del PC, E19 real y un catálogo con un
segundo miembro deliberadamente ausente. La respuesta geométrica fue
idéntica en cada repetición. Medición de los 23 reintentos calientes
con Node 8.16.2, fuera de la MGU.

| Métrica | Referencia 5ca5edb | Reintento selectivo |
| --- | ---: | ---: |
| Procesos lectores para E19, incluida la primera consulta | 24 | 1 |
| Procesos lectores para el miembro no disponible | 24 | 24 |
| Bytes BMD enviados por E19 | 353.280 | 14.720 |
| Mediana | 64,65 ms | 31,71 ms |
| p95 | 68,31 ms | 33,71 ms |

Las capturas de El Saler de día y de noche y de Oliva Nova coinciden
píxel a píxel al repetir el mismo catálogo con sus archivos presentes.
Pasaron las 944 pruebas del emulador y la comprobación de sintaxis,
carga y ejecución con Node 8.16.2. Queda registrar esta situación con
dos miembros activos de la cartografía completa del i4.


### Continuidad del trazo en los bordes

El límite del eje en plano se usaba también como límite de la carretera
pintada. Al desplazar horizontalmente dos calzadas BMW, una desaparecía
cuando salía su eje aunque aún quedara parte de su ancho en pantalla.
El recorte de segmentos generaba además remates falsos en el límite
de la vista.

El mapa principal proyecta los ejes con un margen derivado del radio
máximo del relleno, el contorno de puente y la escala máxima de
perspectiva. Al borde se conserva el ancho que produce el tramo
interior. El rectángulo de dibujo se mantiene en el renderer. La
regresión verifica calzada, margen exterior y calzada paralela en 2D
y 3D. El cockpit, el zoom máximo y el marcador siguen en su flujo.

Se cotejó la misma selección de geometría E19 y la misma cámara en
tres casos. En la capa vial, cambiaron 191 píxeles en la AP-7 de día y
434 de noche, y 588 en la V-30. Cuatro píxeles del caso diurno
cambiaron más allá de la franja exterior de 32 píxeles. La
comparativa ampliada de los tres bordes y las capturas completas se
guardaron fuera del repositorio.

| Escena | p95 de generación de órdenes viarias | p95 de dibujo central |
| --- | ---: | ---: |
| AP-7 en 2D | 0,51 → 0,78 ms | 2,84 → 3,11 ms |
| AP-7 en 3D | 0,94 → 1,04 ms | 5,41 → 5,64 ms |
| V-30 en 3D | 5,17 → 6,02 ms | 12,01 → 13,67 ms |

El replay del PC usó 250 posiciones medidas para las vías y 180
para el dibujo central, con Node 8.16.2 y dos versiones sobre la
misma selección de datos. Los recortes recuperan la parte visible
de los trazos y el trabajo de proyección aumenta al recuperar esa
franja. Los tiempos se midieron antes de transferir o presentar en
la MGU. Pasaron las 945 pruebas del emulador y la carga en Node
8.16.2. Falta comparar la cadencia y los bordes físicos en el i4.


### Anclaje del tráfico de TrafficWidget

El catálogo MGU21 de SHA-256
`a892d3143d75477fe573718beec33e837f7ac6a64a900dbb122ce20660ab2f61`
declara el getter 1 y el evento 0x8001 de
`TrafficWidget.trafficLineForActiveGuidedRoute`. Cada flujo trae sus
dos distancias al horizonte y la línea incluye la distancia del
coche al mismo horizonte. En NavController original de SHA-256
`f504557e86b7dbe49527008cf23ca4e7e834afb0027f2689cc22515299f7f400`,
la tabla virtual de `WidgetController` lleva a `0x1c67010`. Esta
rutina llama a `0x1c668b0`. El desensamblado compara con cero los dos
`Float` de la cabecera de línea en `0x1c668f4` y `0x1c668fe`.
La rama de línea no válida inicializa los dos campos a −1.
El diagnóstico de `0x1d36300` imprime los dos límites del flujo.
Estos resultados verifican el estado no válido y la posición de los
campos. La orientación y el alcance geográfico requieren una toma
del guiado.

`Verificar-TraficoRuta.js` añade un modo independiente para
`TrafficWidget`. Usa un flujo estable, dos posiciones del mapa BMW,
la polilínea exportada y la distancia BMW del coche a un destino
común. Compara los dos sentidos posibles del horizonte y exige
coherencia de longitud y distancia restante. Las regresiones
abarcan ambos sentidos, cambio de flujo, movimiento y desplazamiento
del intervalo. El control de València usa 10 vértices BMW y un flujo
de ensayo de 394,52 m. El error local fue de 0,38 m y el máximo de
distancia restante fue de 0,56 m. Se verificó el contrato contra el
catálogo y pasaron las 947 pruebas del emulador. Solo cambia el
verificador de PC. El mapa pintará intervalos cuando se confirme
su referencia con tráfico real del mismo guiado en el i4.


### El nombre de la calle ante los avisos del mapa

Al bajar para esquivar la burbuja de tráfico, la placa de la calle
conservaba el ancho calculado para la posición de arriba. En una
reproducción diurna de València, 64 píxeles de la placa quedaban
por debajo del panel de llegada. Un aviso nocturno de radar tapaba
89 píxeles en otro encuadre. En ambos casos desaparecía el principio
del texto.

El cálculo usa las cajas de la maniobra, retención, ETA, radar y
controles. Evalúa el ancho disponible bajo el coche y al pasar el
borde de cada caja. Si un nombre legible cabe en la zona próxima,
se conserva la proximidad al vehículo incluso si hay más espacio
lejos. El texto se acorta por caracteres completos cuando el
espacio lo requiere. La caja final incluye su sombra para el
cálculo de ocupación de etiquetas y POI.

Las capturas del mapa principal usan cartografía BMW E19 de València
y estados simulados de guiado y avisos. Conservan la misma cámara en
cada pareja. La placa sigue centrada y deja 10 píxeles junto al ETA
y 11 junto al radar. No se mueven los avisos ni el icono del coche.
Pasaron las 948 pruebas y la carga con Node 8.16.2. Se repitieron
las cuatro comprobaciones del rótulo y los avisos a 1960 × 520
y 1960 × 572. Las capturas están fuera del repositorio. Falta
observar las transiciones en la MGU.


### Entrada y salida temporal de rótulos

La entrada dependía del tipo de rótulo. Las calles usaban el reloj
de presentación y las poblaciones o superficies nuevas aparecían
en el primer fotograma de la respuesta. Cuando la reducción de
detalle retiraba una calle de la selección, su imagen desaparecía
en ese mismo fotograma.

Se aplica la entrada de 160 ms también a nombres de lugares y
superficies que llegan a un mapa presentado. Al perder la
colocación, hasta doce nombres o escudos de calles vigentes
conservan su anclaje geográfico durante una salida de 160 ms.
La caja del texto saliente se vuelve a proyectar y respeta el
trazado, los controles y los nombres ya colocados. Un cambio de
objeto fuente elimina la transición. Si un nombre recupera
espacio durante su salida, continúa desde la opacidad visible.
Los nombres que aporta el guiado conservan su aparición inmediata.

Se repitió la misma transición de detalle sobre 64 rótulos lineales
candidatos en València de día y 177 en perspectiva de noche, con
cartografía BMW E19. El fotograma inicial y el final coincidieron
píxel a píxel en ambas vistas. A los 80 ms cambiaron 3.415 y
6.130 píxeles, respectivamente, por los rótulos aún en transición.
El emulador mantiene la colocación de la maniobra y prueba la salida
ante un panel y la pérdida de la fuente cartográfica.

| Vista | Generación de rótulos p50 | Generación de rótulos p95 |
| --- | ---: | ---: |
| 2D día | 1,81 → 2,02 ms | 3,92 → 3,88 ms |
| 3D noche | 2,42 → 2,74 ms | 4,81 → 5,59 ms |

Se midieron 200 poses por vista en Windows con Node 8.16.2,
variando la cámara y la reducción de detalle. La medición
termina antes de la transferencia al renderer. Pasaron las 950
pruebas del emulador. Queda medir la transición y la cadencia
en el i4. El cockpit conserva su dibujante.


### Reutilización de vértices al colocar rótulos

La colocación de rótulos lineales proyectaba dos veces cada vértice
interior y calculaba el recorte rectangular incluso cuando ambos
extremos quedaban dentro o compartían el mismo borde exterior.
Ahora reutiliza las coordenadas del vértice, admite o descarta el
segmento completo cuando es seguro y recorta en los demás casos.
Los segmentos que cruzan el plano cercano conservan el proyector
de perspectiva. La geometría guardada tiene sus propios extremos.
La regresión coteja la forma y el orden de los tramos en planta y
perspectiva junto al antimeridiano y cuenta las proyecciones por
vértice y por segmento.

Se comparó con `030876e` usando las mismas respuestas BMW E19,
64 rótulos lineales candidatos en 2D y 177 en 3D. En 23 poses
instrumentadas por vista, las llamadas al proyector de segmentos
pasaron de 4.967 y 11.947 a cero en esta muestra. El caso de
regresión que cruza el plano cercano conserva una llamada.
Coincidieron los seis cuadros de 1042 × 468, incluidos los
fotogramas intermedios del fundido.

| Vista | Rótulos p50 | Rótulos p95 |
| --- | ---: | ---: |
| València 2D | 1,95 → 1,92 ms | 4,68 → 3,87 ms |
| València 3D | 1,39 → 1,39 ms | 4,37 → 3,79 ms |

Se midieron 180 poses por vista en Windows con Node 8.16.2,
alternando el orden de las dos versiones. Un control A/A mostró
variación entre muestras. La mediana sigue prácticamente igual.
La reducción de llamadas es exacta para las poses instrumentadas.
Las 951 pruebas del emulador y la carga con Node 8.16.2 pasaron.
Falta comprobar la cadencia y el coste de la MGU. El cuadro
mantiene su camino de dibujo.

### Relevo de la red local durante una lectura parcial

`cockpit-map-loader.js` elegía la primera tesela local con vías, aunque
el trabajador la hubiera marcado en `incompleteLineTiles`. La regresión
reproduce una calle que cruza dos celdas de nivel 13. Una conserva un
fragmento y la otra tiene una lectura incompleta con una calle distinta.
La selección anterior omitía la calle continua disponible en nivel 11.

El mapa principal mantiene el padre completo más próximo cuando una vía
de ese padre cruza la celda incompleta. Usa una representación por cada
padre retenido. El segundo envío con geometría confirmada vuelve a elegir
las dos celdas detalladas. La regresión incluye una celda vecina con red
completa y una pendiente sin ninguna vía del padre que la atraviese.

La prueba controla las respuestas del trabajador. Pasaron las 952 pruebas
del emulador y la comprobación de sintaxis y carga con Node 8.16.2. Falta
observar el relevo durante cambios de cobertura en la MGU.

### Conservación del callejero al renovar Routing

El censo de E19 resolvió también los patrones compartidos de
bmdTilePatternTable. El grupo lineal BMD de nivel 11 aporta vías de
tipo 1 en 794 teselas. Ninguna de las 9.389 teselas de nivel 13 ni de
las 314 de nivel 15 aporta vías de ese tipo. La regresión anterior
del relevo entre niveles sigue siendo una prueba de transporte.
En este producto, la geometría complementaria a esas escalas se
verificó a través de routingTileTable y routingAuxTileTable.

El cliente ya conservaba el callejero ante un fallo sin geometría.
Si llegaban calles de algunas teselas, el auxiliar enviaba un
suplemento parcial y el cliente sustituía el mapa detallado de la
ventana entera. Se mantiene la última red confirmada, incluidos los
cruces, mientras la selección ordenada de teselas y el producto
coincidan. Se respetan los cinco segundos del reintento. El cliente
admite una selección nueva provisional, y un mensaje sin cambios
puede confirmar una geometría que llegó incompleta. La regresión
de navigation-bmw-map.test.js reproduce los tres casos.

Se reprodujo Ciutat Vella a zoom 17,4 en planta. El lector Windows
extrajo las geometrías BMW de E19 y se usó el empaquetador de Routing.
Se omitió temporalmente la tesela 629101684 al formar el segundo
paquete para la misma ventana. Permanecieron 381 de los 1.159 tramos
del suplemento original. En la revisión 1d7e327 cambiaron 33.721
píxeles de día y 34.077 de noche. La corrección conservó las órdenes
y los píxeles de los dos fotogramas completos, incluso durante la
petición de recuperación. Las capturas routing-ventana-parcial-*
se guardaron fuera del repositorio. La simulación omite datos;
el fallo del almacenamiento y la presentación en la MGU siguen
pendientes de comprobar en el i4.

Pasaron 953 pruebas del emulador, sintaxis y carga con Node 8.16.2.

### Continuidad del callejero al desplazar la vista

La pantalla central elige hasta cuatro celdas de nivel 13 para las
lecturas de Routing. Tras desplazar la cámara entre 60 y 155 m en
E19, la ventana siguiente podía solaparse con una de las celdas
que salía de esa selección. El mapa dejaba de representarla aunque
todavía intersectaba el panel. El fallo se reprodujo al renovar la
vista, sin omitir ni dañar los datos del lector nativo.

El proceso auxiliar puede reutilizar hasta dos celdas visibles y
completas del mismo producto. Se añaden después de las cuatro
primarias y se descartan al salir de la vista. Se conserva el
presupuesto de 10.000 vértices enviados y el de 46.000 vértices
de caché. Si la selección primaria supera ese presupuesto de
trabajo, no se añade ninguna celda. La regresión mide las consultas,
el orden, el tope y la exclusión de celdas fuera de la vista.

Se recorrieron dos poses por zona con el auxiliar de producción
en Node 8.16.2 y el lector nativo de Windows. La prueba comparó
el segundo encuadre con y sin la caché anterior.

| Escena | Zoom | Tramos suplementarios sin la celda → con la celda | Celda reutilizada |
| --- | ---: | ---: | ---: |
| Xàbia | 14,2 | 365 → 906 | 539535415 |
| Orriols | 15 | 2.194 → 2.428 | 629101858 |
| V‑30 | 15 | 1.931 → 2.096 | 629101683 |

En las tres escenas, ambas variantes solicitaron cuatro teselas
al arrancar y solo una al mover la cámara. El primer fotograma
coincidió. En el encuadre desplazado cambiaron 1.150 píxeles de día
y 1.140 de noche en Xàbia, 810 y 847 en Orriols y 1.097 y 1.091 en
la V‑30. Las capturas del mapa base se guardaron fuera del repositorio.

Con 24 muestras alternadas por revisión en Node 24, el p95 de
empaquetado del suplemento en el PC pasó de 73,75 a 78,61 ms en
Xàbia, de 82,70 a 86,69 ms en Orriols y de 444,16 a 562,63 ms en
la V‑30. Son tiempos de preparación en el auxiliar, sin E/S,
IPC ni dibujo. La V‑30 es el siguiente caso para perfilar el coste
de cruzar la tesela retenida con la red BMD. Queda por medir el
coste y la cadencia visible en la MGU.

Pasaron 954 pruebas del emulador y se verificó sintaxis y carga
de los módulos instalados con Node 8.16.2.

### Índice espacial del mapa base para Routing

El perfil del auxiliar en la V‑30 concentró la preparación en el
cotejo de vías BMD con Routing. La ventana BMD puede ser bastante
más grande que la región cubierta por las teselas de detalle. El
índice se limita a la envolvente de los puntos Routing redondeada
a celdas de 32 m más las celdas vecinas de consulta. Conserva el
muestreo de segmentos y los límites de distancia, orientación
y estructura. Las vías se envían en el mismo orden y con el
mismo presupuesto.

La regresión cubre vías paralelas a ambos lados de un borde y
tramos diagonales próximos a una esquina. También se compararon
2.000 tramos generados, con ambos sentidos, cinco latitudes y
distintos desplazamientos, contra la revisión 9bcceda en Node 8.16.2.

La medición alternó 30 muestras por implementación después de 12
de calentamiento con Node 8.16.2 en el PC. Cada par usó las mismas
teselas y conservó el detalle de la vista anterior. Los tiempos se
refieren al empaquetado del suplemento. Excluyen las lecturas,
el envío IPC, la composición y la presentación en la unidad.

| Escena | Celdas del índice antes → ahora | Referencias antes → ahora | p50 (ms) | p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Xàbia | 24.613 → 2.989 | 43.813 → 6.086 | 25,88 → 17,24 | 44,26 → 34,81 |
| Orriols | 13.509 → 9.243 | 27.599 → 18.862 | 34,84 → 35,42 | 55,41 → 57,71 |
| V‑30 | 46.974 → 10.055 | 98.292 → 21.300 | 82,65 → 57,08 | 148,95 → 90,39 |

Los registros suplementarios, los cruces, las órdenes de dibujo y
todos los píxeles coincidieron en seis capturas. La V‑30 mantuvo
2.096 tramos y ocho cruces. Se verificaron los módulos con Node 8.16.2
y pasaron 954 pruebas del emulador. La cadencia, la carga del auxiliar
y el uso de memoria en la MGU siguen pendientes de medición física.

### Cruces a distinta altura con la cámara inclinada

Los cruces siguen exigiendo niveles BMW distintos y una coincidencia
espacial de las dos vías dibujadas. El contorno de la vía superior
se repinta en un tramo local. La revisión 42f100e descartaba ese
repintado cuando el seno del ángulo proyectado bajaba de 0,26.
La inclinación podía aplanar un cruce válido hasta dejarlo sin su
orden de altura durante parte del giro.

La perspectiva determina el alcance local del repintado. Se conserva
su límite de 26 píxeles por lado para el contorno. Los casos de
proyección degenerada, fuera de plano y sin niveles verificados
conservan sus comprobaciones.

Se revisaron las capturas en los dos temas con geometría BMW de
la A-7 y València. En la ventana solapada de la V‑30, con seno
proyectado de 0,208, el cambio ocupó 253 píxeles de día y 250 de
noche, dentro de un rectángulo de 68 × 27 píxeles. La reproducción
tuvo 81 poses con el cruce en pantalla. El repintado aparecía en
30 poses con la referencia y en las 81 con el ajuste. Las órdenes
de las vistas sin marcas coincidieron en todo el recorrido.

Pasaron 955 pruebas del emulador. La regresión reproduce la vía
inferior pintada sobre la superior al aplanar un cruce confirmado.
Se comprobó sintaxis y carga con Node 8.16.2. Los recortes
detalle-cruce-v30-inclinado-* se guardaron fuera del repositorio.
La presentación en la unidad sigue pendiente.

### Espacio de lectura en cruces del callejero complementario

El primer paquete de nombres calculaba los cruces solo sobre
las vías BMD. Los cruces que aparecen al incorporar Routing
no influían en los rótulos. La respuesta de nombres de Routing
aplica la misma regla de extremos coincidentes y tres brazos
diferenciados al conjunto de líneas que se dibuja. También
reconoce un nombre mediante la referencia de su tesela de origen.

Se envían hasta 384 puntos adicionales y se combinan con el
paquete BMD para la colocación. Se mantiene la exclusión de
estructuras y cruces con una separación de nivel verificada.
El cliente acepta los dos paquetes en cualquier orden para la
misma selección. La prueba cubre un nombre por referencia
vecina, la llegada tardía de BMD y el cambio de producto.

El auxiliar de producción con Node 8.16.2 y el lector nativo
de Windows transmitió los cruces del producto BMW E19. Se
eligió un encuadre por zona para examinar los márgenes nuevos.
Son 180 poses por encuadre con el mismo conjunto de rótulos
disponibles y la misma geometría antes y después.

| Escena | Cruces añadidos | Nombres afectados en la ventana | Apariciones en los márgenes añadidos | Apariciones totales |
| --- | ---: | ---: | ---: | ---: |
| Ciutat Vella | 121 | 73 | 174 → 0 | 308 → 306 |
| Orriols | 18 | 7 | 144 → 0 | 360 → 360 |
| Dénia | 14 | 16 | 21 → 21 | 2.043 → 2.043 |
| Lorca | 39 | 20 | 112 → 0 | 404 → 394 |

Las capturas del mapa base con rótulos muestran el movimiento
de Calle Serranos, Grupo San Rafael y Calle del Caballero.
En el PC con Node 24, el p95 de incorporación de cruces en el
auxiliar estuvo entre 2,02 y 3,19 ms por paquete en estos casos.
Las 956 pruebas pasaron y se verificó sintaxis y carga con
Node 8.16.2. Falta medir la presentación y la legibilidad en el i4.

### Separación lateral de rótulos en un cruce

Las 21 apariciones restantes de Dénia en la revisión c82e59d
correspondían al nombre Calle Marqués de Campo. Las posiciones
normales que evitaban el cruce quedaban recortadas por el borde
inferior. El nombre cabía en el lado habitual, pero su caja de
lectura ocupaba el margen de la unión con la calle Diana.

Cuando una posición habitual cubre un cruce, se propone una
separación de seis píxeles adicionales respecto a la vía. Se
conservan el lado, la altura tipográfica y el ángulo. Esa
posición pasa por las mismas comprobaciones de bordes,
obstáculos, ruta y densidad que las demás. Si falla, queda
disponible la posición anterior. También se conserva la
separación habitual cuando la calle carece de ese obstáculo.

Se compararon las mismas 180 poses en cada escena con ambas
revisiones y cartografía BMW E19. El p95 registra colocación y
generación de órdenes en el PC con Node 8.16.2. Excluye la
transferencia, la composición y la presentación en la unidad.

| Escena | Apariciones en los márgenes de los cruces añadidos | Apariciones totales | p95 (ms) |
| --- | ---: | ---: | ---: |
| Dénia | 21 → 0 | 2.043 → 2.100 | 7,63 → 8,34 |
| Ciutat Vella | 0 → 0 | 306 → 303 | 9,52 → 9,01 |
| Orriols | 0 → 0 | 360 → 360 | 6,25 → 7,05 |
| Lorca | 0 → 0 | 394 → 394 | 6,94 → 6,37 |

Las capturas separacion-rotulos-cruces-denia-* muestran la
posición antes y después en el fotograma 177, reproducido con
sus posiciones anteriores. Pasaron 957 pruebas, incluida la
regresión para un cruce cerca del borde, y la carga con
Node 8.16.2. La legibilidad y el coste en el i4 siguen
pendientes de comprobar.

### Contraste nocturno de las vías locales

En la vista nocturna de Sierra Espuña, la entrada lineal de opacidad
dejaba un trazo local tenue sobre el terreno protegido cuando la
perspectiva todavía eliminaba su contorno. Se ensayaron dos curvas con
la misma geometría BMW. La elegida, `1 - (1 - t)^2`, refuerza el tramo
medio de la entrada nocturna. La curva cúbica hacía más visible la red
menor en la misma vista. Se eligió la cuadrática para mantener mayor
separación visual entre la red menor y las vías principales.

Se compararon capturas con el mismo lector, el mismo encuadre y una
referencia del suelo sin la capa vial. La tabla resume el contraste
de luminancia de los píxeles que cambiaron en el PC.

| Escena nocturna | Píxeles | Mediana antes → después | Percentil 90 antes → después |
| --- | ---: | ---: | ---: |
| Sierra Espuña, perspectiva | 25.903 | 1,153 → 1,279 | 1,335 → 1,550 |
| Sierra Espuña, planta | 15.401 | 1,255 → 1,415 | 1,466 → 1,646 |
| Montgó | 64.969 | 1,268 → 1,458 | 1,550 → 1,754 |
| Orriols | 67.935 | 1,483 → 1,656 | 1,813 → 2,001 |
| Enlace de la V-30 | 83.099 | 1,185 → 1,327 | 1,466 → 1,702 |

Las órdenes de la red vial solo cambiaron en el alfa de las vías
locales. En la V-30 también se observó un desplazamiento de un glifo
de 0,000015 px en el cotejo del fotograma completo. Los controles
diurno y nocturno a zoom 15,35 coincidieron píxel a píxel. La regresión
comprueba el tono en planta y con reducción en perspectiva, el umbral
de entrada, la progresión y el fundido de los túneles. Pasaron 960
pruebas y la carga con Node 8.16.2. Queda valorar la iluminación real
del panel de la MGU.

### Repetición integrada de la validación visual

Se repitieron 14 escenas con la referencia histórica 3ab06c7
y el candidato 56e82b9 usando la misma muestra BMW E19. Cada
revisión se ejecutó con su lector de PC y las dos usaron
Node 24.12.0. Coinciden los tres puntos de calibración de cada
pareja a la precisión de las mediciones. La cámara se fija
para comparar el dibujo. En 3ab06c7 el control manual de la
interfaz limitaba el zoom a 18. El ensayo inyecta el encuadre de
19,2 en ambas revisiones para comparar esa escena.

Comparar-CapturasMapaCentral.js genera un HTML autónomo con
las 28 capturas, metadatos de escena y tiempos. Comprueba los
tamaños lógicos, la cobertura esperada y los tres anclajes con
tolerancia de 0,01 píxeles. En el control negativo rechazó
un desplazamiento de 0,05 píxeles. Se guardó la salida fuera
del repositorio.

```powershell
node tools/map-runtime/Comparar-CapturasMapaCentral.js RUTA_CAPTURAS_REFERENCIA RUTA_CAPTURAS_CANDIDATO RUTA_ESCENAS_JSON RUTA_INFORME_HTML
```

| Escena | Qué se comprobó en la revisión integrada | Primer mapa en PC, referencia → candidato (ms) | p95 de preparación en PC, referencia → candidato (ms) |
| --- | --- | ---: | ---: |
| Puerto de Dénia | Costa, accesos, ferris y nombres | 579 → 688 | 10,33 → 4,72 |
| Casco de Xàbia | Calles y rótulos de noche en perspectiva | 475 → 375 | 4,53 → 5,74 |
| Fuente del Jarro | Zona de actividad y puntos de interés | 488 → 490 | 2,02 → 1,62 |
| Sierra Espuña | Zona protegida y vías de montaña en perspectiva | 485 → 381 | 6,67 → 4,12 |
| L’Albufera | Agua, costa y encuadre regional de noche | 454 → 560 | 31,08 → 5,81 |
| Orriols | Calles a escala de barrio | 517 → 344 | 0,72 → 0,86 |
| Ciutat Vella | Calles y plantas de edificios en el zoom 19,2 | 348 → 420 | 0,80 → 6,57 |
| AP-7 en Ondara | Dos calzadas y signos a velocidad reproducida | 421 → 953 | 9,34 → 8,60 |
| Enlace de Ondara con trazado | Trazado de nueve puntos BMW y panel de llegada | 343 → 446 | 1,56 → 3,95 |
| Enlace de la V-30 | Ramales, cruces y entorno vial en perspectiva | 386 → 700 | 1,92 → 8,44 |

Los tiempos incluyen las órdenes de la interfaz y del mapa en
el PC. Excluyen el transporte, la composición y la presentación
de la MGU. Ciutat Vella y la V-30 pasan de una cobertura de
red ausente o parcial a mostrar más callejero. El mayor coste
de ambas escenas requiere la comprobación en la unidad.
El recorrido de Ondara reproduce geometría, sin obtener una
ruta o un ETA desde el vehículo.

Las cuatro escenas de Pedrezuela, Colmenar Viejo, Madrid y
la A-1 conservan el mensaje «Mapa BMW no disponible en esta
zona». Son controles de ausencia de cartografía de la muestra,
no una medida de cobertura de la MGU.

La comparación del marcador se hizo por separado del
rediseño histórico. Sesenta rasterizaciones del marcador
normal coinciden píxel a píxel con e3b65c8 (0.2.82).
Sesenta rasterizaciones de la flecha gris durante la
estimación coinciden con 7aac9e6 (0.2.85). Se cruzaron tres
orientaciones, cinco rumbos, dos temas y dos posiciones,
incluido el anclaje fraccionario. Con estas referencias
reproducibles, el límite de zoom 19,2 y la escala próxima
18,2 conservan sus valores. La comparación con el binario
histórico 0.2.81 muestra el aspecto de esa revisión y usa
un encuadre de ensayo común, con sus controles antiguos.

Para la unidad, el manifiesto del complemento
javi-render-climate 1.0.1 requiere Renderer 0.6.32. La
activación exige el binario oficial compatible con su hash.
El paquete 0.2.85 del candidato se comprobó en PC. La toma
en el vehículo debe identificar el proceso Renderer y
comprobar la protección activa antes de medir. Cluster
renderer 0.8.13 con widget_focus:2 queda como referencia de
la prueba anterior del cuadro, fuera de esta comparativa.

Quedan por acreditar la comparación con BMW y Google Maps
en Android Auto en una misma toma, la cobertura BMW del i4
en las cuatro zonas de Madrid y las mediciones de estabilidad,
rendimiento y presentación de la MGU. El trabajo se limita
al mapa principal.

### Perfil del dibujo con la cámara en movimiento

`Capturar-MapaCentral.js` acepta `--profile`. Tras la captura y
100 poses de calentamiento guarda un `.cpuprofile` por escena,
mientras genera las órdenes de las 280 poses siguientes. Registra
el tiempo de CPU acumulado del proceso y los percentiles de tiempo
transcurrido por pose por separado. El muestreo se activa solo en la
fase de dibujo. Para comparar tiempos sin la sobrecarga del perfilador
se ejecuta el modo de captura normal. En ambos modos, el reloj de
presentación avanza 16 ms entre poses, con independencia de lo que
tarde el PC en generarlas.

```powershell
node tools/map-runtime/Capturar-MapaCentral.js CATALOGO_NDS LECTOR_NDS ESCENAS_JSON SALIDA CHECKOUT --profile
```

Puede fijarse `minimumReplies` en la escena si ya se conoce el número
de respuestas esperado para ese catálogo, cámara y lector. En el enlace
de la V-30 y en Ciutat Vella se fijaron seis. En las primeras pasadas
de la AP-7 y Ciutat Vella, algunas capturas se tomaron con cuatro
respuestas y otras con seis, con distinto volumen de órdenes.
Una comparación de rendimiento requiere comprobar también que se está
dibujando el mismo contenido.

En la primera ejecución con 63f4582 y Node 24.12.0, el dibujo de vías más
su proyección sumó el 35,6 % de las muestras del perfil en la V-30.
En Ciutat Vella destacaron el terreno (11,6 %) y la colocación de rótulos
(7,7 %). Se ensayó evitar lecturas repetidas en la conversión de vértices
y en el recorte de vías. En Node 8.16.2 el resultado varió entre escenas
y pasadas. Se conserva el código de dibujo probado anteriormente.
El perfil abarca la generación de órdenes del mapa principal en el PC.
La transferencia, el compositor y la presentación en la MGU quedan
pendientes de medir.

### Reutilización del fondo cuando llega Routing

La respuesta que añade o sustituye calles de Routing cambiaba la revisión
general y obligaba a proyectar de nuevo el terreno con la misma cámara.
El mapa principal conserva el grabador del fondo con su revisión de
teselas base. Al cambiar solo Routing, actualiza el grabador de vías.
Al llegar nuevas teselas, relieve o modelos, cambiar la cámara o cambiar
el tema, el fondo se vuelve a calcular según su propia invalidación.

Se reprodujeron los paquetes recibidos del lector BMW E19 de Ciutat
Vella y del enlace de la V-30. En cada pareja se alternó el orden de
ejecución y se mantuvo la cámara al entregar Routing. Las 160 parejas
de todas las órdenes coincidieron palabra a palabra en los dos temas.
Con Node 8.16.2, en las 64 poses medidas por escena, las llamadas para
dibujar tiras de terreno al llegar Routing pasaron de 3.221 a cero en
Ciutat Vella y de 10.816 a cero en la V-30. El recuento cubre solo la
actualización de Routing con la cámara ya dibujada.

En la repetición, la mediana de generación de órdenes pasó de 6,004 a
4,335 ms en Ciutat Vella y de 37,396 a 29,075 ms en la V-30. El p95 de
la V-30 varió entre pasadas. El resultado reproducido es la proyección
de terreno que se evita, con el mismo dibujo. Los tiempos se midieron
en el PC antes del transporte al Renderer.

La regresión del simulador fallaba porque la primera respuesta de
Routing duplicaba los dos dibujos de terreno de la vista. Comprueba
también la retirada de las calles complementarias con cobertura vacía
confirmada y el redibujado del fondo cuando cambia el tema. Pasaron
957 pruebas. Queda medir el primer fotograma presentado tras una
respuesta de Routing en la MGU.

### Fundido de rótulos con nombres iguales

El fundido de salida descartaba cualquier rótulo si su texto seguía
visible en otra posición. Ese criterio incluía tramos con identidades
distintas en el callejero BMW. El mapa principal conserva el fundido
si la otra etiqueta pertenece a una vía distinta y la caja saliente
sigue teniendo espacio. Mantiene el criterio anterior para un rótulo
que ya tiene reemplazo en la misma vía, un escudo o un nombre sin
geometría vial con la que cotejar la identidad.

Se compararon 1.680 transiciones con Node 8.16.2, sobre cinco encuadres
de BMW E19 y combinaciones de giro, escala y reducción de detalle.
El fundido adicional se observó en siete transiciones de la calle
Palau en Ciutat Vella y nueve de la calle Magallanes en Dénia.
No apareció en las otras tres escenas de ese lote. A los 80 ms,
las capturas comparadas cambiaron 438 y 703 píxeles, respectivamente.
Ambas parejas volvieron a coincidir píxel a píxel al terminar.

La regresión comprueba la salida de un rótulo cuando sigue visible
otro con el mismo texto y el control con una referencia vial común.
Pasaron 960 pruebas y la carga con Node 8.16.2. Las capturas son de
la reproducción local. Queda valorar la transición en marcha en el i4.

### Dibujo del relieve y comprobación con el catálogo combinado

El relieve proyectaba y calculaba el color de un vértice tantas veces
como se usaba en caras contiguas. Ahora reutiliza ambos resultados
durante el fotograma y recorta solo las caras que cruzan el plano
cercano. Conserva la interpolación de color en los puntos de corte.

Se compararon 1.800 parejas de órdenes en Node 8.16.2, con diez
selecciones DTM BMW de Guadarrama, Sierra Espuña, el Teide, Benidorm y
València. En todas coincidieron las órdenes. En los 150 cuadros
instrumentados, las proyecciones bajaron de 402.125 a 105.824 y las
llamadas al recortador de 173.460 a 4.586. En Sierra Espuña a nivel 10,
el p95 local pasó de 3,24 a 1,89 ms. En Guadarrama a nivel 11 subió de
6,09 a 7,77 ms en esa pasada. La reducción demostrada es de operaciones
en el dibujante. La medición excluye la transferencia y la GPU.

Se reunió en el PC un catálogo de ensayo con la cobertura BMD de E19,
los miembros de elevación `0TE__EI9.NDS` y `NDE__BC4.NDS`, y el miembro
de modelos `LME19EI9.NDS`. El auxiliar real entregó cuatro teselas de
relieve en Sierra Espuña en ambos temas, seis en el Montgó, cuatro en
Benidorm y dos junto a l’Estació del Nord. En la última vista entregó
también cinco modelos. Las capturas completas del Montgó, Benidorm y
l’Estació del Nord coincidieron píxel a píxel al comparar el dibujante.
En Sierra Espuña las dos pasadas recibieron distinto número de
respuestas. Las diferencias se concentraron en la misma caja de
rótulo en día y noche. El cotejo aislado de órdenes sí cubre su relieve.

Pasaron 960 pruebas, la regresión de vértices compartidos y la carga
con Node 8.16.2. La vista mide el sombreado que se calcula a partir de
las altitudes BMW. La cadencia y el resultado visual de la MGU siguen
pendientes de comprobar.

### Fichas turísticas duplicadas del mapa principal

Se confirmó en el catálogo NDS de BMW que hay monumentos con una
ficha de monumento (21060) y otra de información turística (21090).
El mapa conserva solo la ficha de monumento cuando coincide el nombre,
está a 45 m o menos y el emparejamiento es único en ambos sentidos.
Los castillos conservan su radio de 60 m y los miradores quedan fuera
del emparejamiento. Pasaron cuatro regresiones de POI y la carga del
módulo con Node 8.16.2. En la tesela urbana ensayada hay fichas que
seguían sin llegar al mapa por el límite del lector NDS.

En Ciutat Vella el cupo general de 128 registros por tesela se agotaba
antes de llegar a ambas fichas del Palacio del Almirante. La consulta
del mapa principal admite hasta 128 fichas adicionales por tesela de
nivel 13 de las categorías 21060 y 21090. Alterna por categoría y por
subcelda Morton de una cuadrícula de 8 × 8, y excluye las ya leídas en
el cupo general. El orden, los registros y el protocolo anteriores se
conservan. El trabajador sigue limitando la selección final a 112 POI.

En cinco teselas E19 los paquetes previos se conservaron byte a byte.
Las dos teselas densas de València pasaron de 164 y 181 registros a 232
y 309. Las otras tres teselas, en Peníscola, Dénia y València, dieron
paquetes idénticos. Con el lector Windows y el trabajador en Node
8.16.2, las dos fichas del Palacio (41,6 m de separación) llegan del
catálogo y el mapa selecciona un solo monumento. Las capturas diurna
y nocturna de Ciutat Vella también muestran la Catedral y otros
monumentos que faltaban en los mismos encuadres.

La reproducción del panel completo confirmó dos límites de la
selección. En la primera cámara, el Palacio quedaba fuera del
presupuesto de doce candidatos de monumentos con el centro de consulta
redondeado. En la segunda, el trabajador ya lo incluía y el presupuesto
de pantalla y las colisiones podían ocultar el pin. El cotejo de las
dos fichas prueba la lectura y deduplicación, no que aparezca en
cualquier encuadre.

El suplemento recupera también `Banys de l'Almirall` (21060, icono 80).
BMW tiene otra ficha, `Baños del Almirante` (15060, icono 36), a 2,4 m
y sobre el mismo enlace, sin relación explícita entre ambas fichas.
La coincidencia de nombre normalizado no cubre nombres traducidos.
La vista de ensayo muestra ambos anclajes y el toque sobre el
monumento abre la ficha BMW en valenciano. Se conserva la categoría
original de la ficha castellana en ese ensayo. El cotejo posterior
usa el enlace y el título para distinguir el alias. [Comprobación de fichas bilingües](#fichas-culturales-bilingües-en-un-mismo-acceso-bmw). Las fichas
de título compuesto están a unos 650 m del punto. [Inventario de Cultural València](https://cultural.valencia.es/es/monument/banys-de-lalmirall/).

En 24 pares de lecturas con 12 teselas de València, tras ocho pares
de calentamiento y con orden alterno, la mediana de la llamada al
lector completo en Windows fue 75,94 → 77,10 ms y el p95 fue
107,03 → 108,34 ms. El paquete pasó de 47.746 a 57.091 bytes. Las
medidas incluyen el arranque del proceso y no acreditan el coste en
la unidad. Se revisaron las capturas locales de ambos temas, con la
misma escala, posición y geometría.

Se compiló con el NDK 28.2.13676358 y avisos como errores. El ELF
x86-64 usa /lib/ld-linux-x86-64.so.2 y GLIBC hasta 2.14. Su SHA-256
es 450fbc7e00543b6a6335b9063b7eb6afa3d3346e7616f52fff87b56b1ca192a9.
QEMU con Linux y glibc 2.27 leyó las dos fichas y la de los Baños una
vez cada una. Pasaron 979 pruebas de JavaScript. Falta comprobar la
presentación y la cadencia en la MGU.

### Candidatos de POI al desplazar el mapa principal

El trabajador compartía el centro redondeado de los nombres de calles
con la selección de puntos de interés. En la escena de Ciutat Vella,
el redondeo desplazaba el centro de POI unos 110 m. El Palacio del
Almirante podía quedar fuera del cupo de su categoría aunque estuviese
dentro de la cartografía que el lector devolvía.

El centro de POI se obtiene proyectando el centro útil de la cámara
sobre el suelo. La búsqueda de las calles conserva su resolución.
El trabajador retiene solo los candidatos validados de la ventana
vigente y los reordena en memoria al variar el encuadre unos 28 m, con
un intervalo mínimo de 750 ms. La actualización lleva el identificador
de ventana y la versión de la cartografía. Una respuesta atrasada se
descarta. Si el trabajador no responde, se conserva la selección hasta
recibir una ventana completa, sin acumular solicitudes.

En una reproducción con el lector real de cartografía BMW en
Ciutat Vella, ocho posiciones de cámara por tema produjeron dos
peticiones completas de POI por pasada en ambas versiones. El Palacio
pasó de aparecer en cero de 16 listas de candidatos a aparecer en 15.
La primera lectura nocturna aún no había llegado al capturar el
fotograma. El Palacio siguió fuera del conjunto dibujado por los
límites existentes de pantalla. Se inspeccionaron las capturas
diurnas y nocturnas y una escena inclinada de 64°. En la diurna
apareció la Casa de la Baronesa de Alacuás y cambió la selección de
los pines cercanos a las calles del Milagro y Avellanas. Los pines
añadidos conservan las coordenadas del catálogo.

En 32 actualizaciones de la ventana de ensayo, tras ocho de
calentamiento, el IPC entre dos procesos Node 8.16.2 en Windows
dio 3,87 ms de mediana, 21,78 ms de p95 y 29,28 ms de máximo.
Cada respuesta llevó entre 16.735 y 16.788 bytes de POI y ninguna
tesela de geometría. Incluye la clasificación y la transferencia
local. Se mantiene el límite de 112 candidatos. Queda medir el
coste y la continuidad en la MGU.

La regresión falla con el centro de la versión anterior y pasa
con el centro propio. También comprueba un movimiento corto,
la ausencia de una segunda petición completa, una respuesta de
otra ventana y un trabajador que deja de responder.

### Pines junto al borde superior y densidad de monumentos

En la traza de dieciséis vistas de Ciutat Vella, el Palacio del
Almirante llegó como candidato en quince. En siete quedó fuera de
los límites útiles, en dos lo descartó el margen superior uniforme
de 54 píxeles y en seis ya había tres pines del mismo símbolo. Las
dos vistas del margen adicional tenían sitio para el pin plano a
102,9 px, con un borde de mapa a 68 px. El margen antiguo se aplicaba
también a los símbolos que no se elevaban.

El filtro usa ahora la altura del símbolo y su zona táctil. Un pin
plano necesita 22 px por encima del anclaje, una placa de salida
32 px y un pin elevado 52 px. La comprobación de colisiones con el
vehículo, paneles y otros pines se aplica después. El mapa en planta
utiliza el espacio libre sin permitir que el símbolo invada los
controles. El caso cercano al borde pasa de no tener pin a abrir la
ficha BMW correcta al tocar el Palacio, de día y de noche.

El mapa admite un cuarto monumento BMW 21060 a escala de calle si
queda un hueco tras colocar las demás categorías. Comparte las
colisiones habituales y el límite de doce pines ambientales. El
cuarto pin entra con fundido de zoom, que llega a la opacidad normal
en 18,6 si el seguimiento no reduce el detalle. El mapa no crea una
clasificación de relevancia patrimonial a partir del nombre.

Con el mismo lector BMW, ocho encuadres por tema y carga inicial de
POI confirmada, el Palacio pasó de 0 a 2 vistas en pantalla. El
máximo de pines juntos pasó de 6 a 7. Las capturas son de la
reproducción en PC. La cuarta plaza se ocupó con otros monumentos
en cuadros donde el Palacio competía por el mismo espacio.

En 256 poses reproducidas con los mismos candidatos y Node 8.16.2
en Windows se verificó la altura de todos los pines y el máximo de
densidad. La mediana del cálculo de colocación fue 0,78 → 0,76 ms y
el p95 de los lotes 1,02 → 1,11 ms. No incluye rasterización, GPU ni
presentación. Las dos regresiones reproducen el descarte previo y
comprueban los límites del borde, la exclusión por superposición, la
zona táctil, el fundido, la reducción en marcha y el respeto al cupo
normal de otras categorías. Las capturas inclinadas de control de
Ciutat Vella y Peníscola coinciden píxel a píxel. Pasaron 982 pruebas
y la carga de los módulos cambiados con Node 8.16.2. Falta comprobar
la legibilidad y la cadencia en la MGU.

### Fichas culturales bilingües en un mismo acceso BMW

El catálogo E19 identifica Banys de l'Almirall y Baños del Almirante
a 2,4 m y sobre el mismo enlace vial. Casa Rocas y Casa de les
Roques coinciden en coordenadas y enlace. El catálogo asigna la
categoría 21060 a la ficha de monumento y 15060 a la otra ficha de
ambos lugares. El Ayuntamiento describe ambos pares como los
mismos lugares. [Baños del Almirante](https://cultural.valencia.es/monument/banys-de-lalmirall/).
[Casa de les Roques](https://cultural.valencia.es/museu/museu-del-corpus-casa-de-les-roques/).

El enlace y la coordenada por sí solos no identifican un lugar. En
tres miembros JOY se compararon las categorías 15060 y 21060 que
comparten un enlace único. Los doce pares encontrados estaban en
E19. Entre ellos están la ficha de la biblioteca Carles Ros y la
de la Casa Vestuario, con coordenadas idénticas y usos distintos.
El directorio municipal también documenta el traslado de la
biblioteca. La aplicación conserva ambas fichas del catálogo.
[Nota del Ayuntamiento sobre la biblioteca](https://www.valencia.es/es/-/biblioteca-carles-ros).

El presupuesto anterior de la tesela dejaba fuera Casa Rocas
aunque conservaba la referencia que figuraba como biblioteca. El
nuevo comando opcional consulta un máximo de 24 titulares por
miembro y lee hasta ocho candidatos de monumento con el mismo
enlace BMW. Si un enlace tiene más, se descarta la consulta para
ese titular. La selección exige coordenadas en las teselas pedidas,
distancia de hasta 5 m, un título completo equivalente con términos
castellanos y valencianos y una sola coincidencia en ambos sentidos.
Una coincidencia literal en dos categorías no acredita por sí sola
un alias bilingüe. Se conservan el identificador, nombre y categoría
del monumento BMW. La lista general mantiene su paquete anterior.

Sin el nuevo comando, ante un paquete inválido o sin coincidencia,
las dos fichas permanecen. La comprobación no usa servicios
externos. El mapa conserva hasta 96 consultas resueltas por
versión de cartografía. En dos lotes de 24 lecturas locales de tres
IDs, con ocho de calentamiento, la mediana varió de 40,00 a 63,31 ms
y el p95 de 49,81 a 88,34 ms. Incluye abrir el lector Windows y el
miembro comprimido. El
paquete de control tuvo 103 bytes. Dos lecturas consecutivas de
la misma ventana con Node 8.16.2 confirmaron una sola consulta
adicional con el lector compatible.

Se cotejaron las capturas del mapa principal de día y de noche.
Desaparece el pin duplicado con icono de biblioteca junto a los
Baños. La ficha de Casa Rocas llega al trabajador y se puede
seleccionar en ambos temas. Se conserva la geometría BMW de la
ventana. Pasaron 983 pruebas y la carga con Node 8.16.2.

El auxiliar se compiló con el NDK 28.2.13676358 y avisos como
errores. Es ELF x86-64, con /lib/ld-linux-x86-64.so.2 y GLIBC
hasta 2.14. SHA-256
2678382598d5ce9d7399c9d7cc569e50349eb6e39b3a0029309344e86c03b638.
En Linux con glibc 2.27 y QEMU se verificaron los dos pares y el
control de Carles Ros. Queda medir el primer mapa y comprobar la
presentación en la MGU.

### Contraste del punto seleccionado en su ficha

La cámara de una ficha local se centra a zoom 16. El rótulo normal
de un POI usa ese valor como centro de su fundido por escala. La
traza de Casa Rocas y Banys de l'Almirall mostraba opacidad 0,5
incluso después de más de 700 ms con la ficha abierta. El pin
también podía conservar la opacidad del instante en que se seleccionó.

La ficha presenta una copia visual del punto a opacidad completa,
con prioridad sobre nombres secundarios y con posiciones laterales
si hay espacio. El rótulo conserva la animación de entrada, pero su
opacidad de reposo ya no depende del umbral de los POI de fondo.
Las cajas de colisión, el anclaje BMW y el zoom de la ficha se
conservan. Al cerrar se recuperan los umbrales normales de escala
y opacidad. Las indicaciones de guiado mantienen su prioridad.

En el tema diurno, la tinta de los POI de fondo pasa de
`#4C656E` a `#405660`. Contra la huella de edificio singular
`#CBC7CB`, la razón nominal pasa de 3,70:1 a 4,63:1. Las calles
conservan su tinta. El punto seleccionado usa la tinta principal,
que ya estaba en la paleta de cada tema.

Se reprodujeron ambos sitios con el lector BMW y la misma cámara en
el simulador. Se comparó cada píxel en la dirección de la tinta con
el fondo del mismo fotograma, sin dibujar ese texto. El percentil 95
de esos contrastes, en la vista estabilizada, fue el siguiente.

| Vista | Contraste P95 antes → después |
| --- | ---: |
| Casa Rocas, mapa diurno | 3,51:1 → 4,19:1 |
| Casa Rocas, ficha diurna | 1,65:1 → 5,36:1 |
| Casa Rocas, ficha nocturna | 2,38:1 → 6,87:1 |
| Banys de l'Almirall, mapa diurno | 3,77:1 → 4,59:1 |
| Banys de l'Almirall, ficha diurna | 1,55:1 → 5,72:1 |
| Banys de l'Almirall, ficha nocturna | 2,22:1 → 7,77:1 |

En las fichas, el rótulo nuevo ocupa la posición lateral cuando
cabe. El mapa nocturno de Casa Rocas con la ficha cerrada coincide
píxel a píxel. Las capturas son de la composición en PC. La regresión
muestra que el estado de selección actualiza el rótulo incluso con
la misma cámara, y que un punto ambiental deja de verse por debajo
de su escala habitual. Pasaron 984 pruebas y los módulos cargaron
con Node 8.16.2. Queda comprobar la legibilidad y el fundido en el i4.

### Puntos de instalaciones deportivas en teselas densas

En la vista del Jardín del Turia que acompaña a la ficha de Casa Rocas,
«Estadi de Sofbol-Béisbol» procede de un objeto con nombre de BMW de
tipo 14. El catálogo E19 contiene además un POI de categoría `20050`
con el mismo nombre, a 68,6 m del primero. Ambos anclajes caen en
superficies `recreation` de niveles 11 y 13. El nombre del recinto y
el punto consultable son dos registros cartográficos distintos.

La consulta general de `tools/map-runtime/nds-read.c` ordena por Morton
y limita cada tesela de nivel 13 a 128 candidatos antes de devolverlos
al cliente. El POI del estadio ocupa el puesto 364 de 391 en su tesela.
El suplemento de monumentos admite las categorías `21060` y `21090`.
La llamada a `createLocalPoiSource` con las teselas de ambos anclajes,
el lector de Windows y Node 8.16.2 terminó sin celdas incompletas y
sin ese POI. El filtro actúa antes de la selección de pines en pantalla.

En E19 se contaron 1.286 POI `20040` y 171 POI `20050`. Se cotejaron
163 parejas de POI y objeto con el mismo nombre normalizado y a una
distancia de hasta 250 m. Ambos anclajes cayeron en alguna superficie
recreativa o de golf en 148 casos, y en superficies recreativas en 131
casos deportivos. Esto mide la pertenencia por tipo de superficie. La
pertenencia a un mismo componente conectado requiere otra comprobación.

`poiRelationTable` asocia mediante `relationType=0` un POI `20040` a
uno `20050` con el mismo nombre en Mestalla y en el Polideportivo El
Saler. La relación permite distinguir esos pares de instalaciones
distintas y cercanas.

El lector aporta hasta 32 registros de ambas categorías por tesela,
excluyendo los IDs de `POI_GENERAL`. Ordena primero por rango dentro
de cada categoría y subcelda de Morton. La selección final mantiene
los cupos del trabajador y de la pantalla. Las fichas relacionadas
necesitan un único titular de categoría `20050` con el nombre
principal exacto. Los miembros sin tabla de relaciones pueden entregar
los registros del nuevo cupo sin agruparlos. El comando anterior se
mantiene y la aplicación lo solicita si el lector desconoce el nuevo.

El mapa mantiene el anclaje BMW del nombre del recinto. Cuando el
nombre y el pin coinciden, distan como máximo 120 m y ambos están
en el mismo componente de la malla recreativa, el compositor comparte
el cupo de etiqueta. Al seleccionar el pin, la ficha tiene preferencia.
Dos polígonos próximos con el mismo título se evalúan por separado.

En las teselas de Turia, Mestalla y El Saler, el comando anterior
del lector nuevo devolvió los mismos 22.783 bytes que su predecesor.
El nuevo conserva los 548 registros anteriores y añade 64 deportivos,
con un total de 25.176 bytes. Una serie intercalada de 24 lecturas
por variante en Windows, con caché del sistema caliente y contando
el arranque del auxiliar, dio P50/P95 de 40,00/48,21 ms antes y
45,81/53,07 ms después. La ejecución tiene lugar al leer la ventana
cartográfica en el auxiliar, fuera del hilo de interacción. También
se comprobó que la lectura completa de 12 teselas terminaba en dos
ventanas del catálogo de València y Murcia. Son medidas del PC.

El ELF de Linux se compiló con `-Wall -Wextra -Werror`. Es x86-64,
usa `/lib/ld-linux-x86-64.so.2` y su huella SHA-256 es
`9b7dd3d98ff9cd21ed5b349787905ab3547633f846b3b2e0f2929d98c07926c1`.
El lector Linux en QEMU recuperó el punto del Turia y la pareja de
Mestalla con su relación correcta en dos teselas del catálogo BMW.
Una tesela sintética sin tabla de relaciones devolvió los seis POI
deportivos fuera del cupo general. Con la tabla, solo se agrupó la
pareja de nombre exacto y titular único. Un nombre distinto y dos
posibles titulares quedaron como puntos independientes.

El simulador confirmó el anclaje común del rótulo y el pin del Turia
sobre la misma malla recreativa. Con zoom 17,7, el pin del Turia abrió
su ficha en día y noche. En Mestalla, a la misma escala, el catálogo
entregó ambas fichas relacionadas y la vista mostró un solo pin, que
abrió la ficha del titular. El test automatizado comprueba que al
tapar el titular se puede usar el otro punto, y que un homónimo sobre
una superficie vecina conserva su etiqueta independiente.

Dos pasadas intercaladas por variante en el Turia diurno, con 144
fotogramas por pasada, dieron P95 de dibujo de 4,10 a 16,67 ms en
la referencia y de 8,75 a 10,37 ms con la corrección. La dispersión
entre pasadas impide atribuir una diferencia en el tiempo de dibujo.
La mediana de órdenes de dibujo pasó de 17.275 a 17.700 palabras con
los pines nuevos. El primer mapa en PC pasó de 519–527 ms a
852–890 ms en esas pasadas. Esta prueba no aísla el tiempo de arranque
del trabajador ni acredita que la diferencia se reproduzca en la MGU.

Pasaron las 985 pruebas de `node --test --test-concurrency=1
emulator/split/*.test.js` y la comprobación de sintaxis y carga de los
cuatro módulos instalados modificados con Node 8.16.2. El ELF usa
`libc.so.6` y `libm.so.6` y requiere como máximo `GLIBC_2.14`.
Queda probar la presentación y latencia en el i4.

### Entrega independiente de nombres y puntos

La traza del Turia separa tres etapas. El trabajador envía la geometría
antes de iniciar las lecturas opcionales. En una pasada del lector de
deportes, la respuesta de geometría falló a los 4.666 ms, después del
índice y de la lectura de teselas, cuando todavía no había una llamada de
POI. Esa traza sitúa el fallo antes de los deportes. Las pocas medidas del
primer dibujo del ensayo anterior mezclaban el arranque del trabajador y
las lecturas, por lo que queda por aislar el tiempo de la geometría.

La demora reproducible estaba en los datos opcionales. El trabajador
agrupaba en un `Promise.all` los nombres de lugares, los nombres de
carreteras y los POI. Una respuesta lenta retenía el mensaje completo.
Ahora el mapa principal solicita entregas separadas cuando hay teselas
de POI. El auxiliar acepta una lectura de puntos en curso y la petición
más reciente. Se puede ajustar la selección de los pines a la cámara sin
esperar a los nombres. La carga de puntos verifica su vigencia después de
cada lectura, antes de decodificar, pasar a otro miembro o consultar una
relación cultural. El formato combinado sigue disponible para quien no
solicite la separación.

Se probó el trabajador de producción con Node 8.16.2 y el mismo lector
Windows y catálogo E19 en las dos revisiones. Una sonda de PC retuvo la
respuesta del lector a los POI o a los nombres. En la referencia
`46d1b77` ambos resultados llegaron juntos en las dos pruebas. En el
candidato llegaron los nombres con los POI retenidos, y los pines con
los nombres retenidos. La geometría se recibió antes, en todos los casos.
El retraso fue artificial. Las pruebas de secuencia rechazan un cambio
de ventana o producto y mantienen el orden de pines resultante de un
nuevo encuadre aunque después lleguen nombres de la misma lectura.

En cuatro pasadas sin retención por revisión y zona, los POI se recibieron
234–384 ms antes que el paquete de nombres en el Turia y 137–289 ms antes
en Mestalla. Antes compartían mensaje. La ventana acotada de Mestalla no
entregó nombres de lugar y se midió la recepción del paquete. Los
arranques variaron entre pasadas. Estas cifras miden la separación entre
mensajes, no la mejora del arranque ni el tiempo que tarda el i4 en
mostrarlos.

Con el flujo completo de la interfaz y el encuadre fijo, los PNG de
1.042 × 468 del Turia diurno, Turia nocturno y Mestalla diurno coincidieron
píxel a píxel al terminar ambas cargas. Pasaron 987 pruebas mediante
`node --test --test-concurrency=1 emulator/split/*.test.js`, y la
comprobación de sintaxis y carga con Node 8.16.2. Quedan la presentación
física de las dos entregas y el tiempo del primer dibujo en el i4.

### Primera entrega de calles y edificios

La vista inicial de `navigation-bmw-map.js` pide el mapa base antes
de activar `hasDrawnMap`. En el siguiente encuadre se habilitan el
detalle, los nombres, los puntos de interés y la primera selección de
edificios a la escala que corresponde. En `2b49061`, `createSource`
esperaba las mallas de edificios antes de devolver esa segunda
geometría. Solo después se podían leer los nombres y los POI.

La sonda en PC retuvo la respuesta `bodies` del lector unos 850 ms sin
cambiar sus datos. En el trabajador de producción, con BMW E19 y Node
8.16.2, la referencia dibujó el mapa base antes de esa consulta. La
respuesta de detalle, los nombres y los pines llegaron después de
liberar `bodies`. Con la corrección, la geometría detallada y sus dos
lecturas opcionales llegaron mientras los edificios seguían pendientes.
Las mallas llegaron después, para la misma cámara y producto BMW.

El cambio se aplica a la primera selección de modelos del mapa
principal. El cliente solicita primero el detalle y utiliza después el
canal de actualización de edificios. Una lectura incompleta deja las
calles y los modelos válidos ya dibujados y reintenta la selección de
edificios con un intervalo acotado. Una respuesta de otra ventana se
rechaza antes de decodificar su malla o al recibir el paquete si el
encuadre ya cambió. La carga combinada sigue disponible para clientes
anteriores. El fundido y el orden de composición de los edificios
son los mismos.

En cuatro pasadas por variante, intercaladas y con la misma cartografía
y lector en Mestalla, se midió el lapso desde el primer dibujo del
mapa base hasta que se recibió cada paquete. Las cifras son medianas
del PC con la caché del sistema caliente.

| Entrega | Referencia | Candidato |
| --- | ---: | ---: |
| Primera respuesta de detalle | 292 ms | 130 ms |
| Nombres de lugares y calles | 652 ms | 508 ms |
| Puntos de interés | 494 ms | 324 ms |
| Selección inicial de edificios | 292 ms | 640 ms |

La espera del mapa de detalle baja a cambio de que los primeros
edificios lleguen después. El tiempo previo al mapa base varió entre
pasadas. Queda por comprobar en la unidad el tiempo entre abrir la
pantalla y presentar ese mapa.

Al terminar de cargar, las tres capturas de 1.042 × 468 coincidieron
píxel a píxel. Las escenas fueron Turia y Mestalla de día en 2D y
Mestalla de noche con perspectiva. Las pruebas de secuencia cubren
giro durante la lectura, fallo transitorio, confirmación de las mallas
en caché y reintento de edificios sin renovar calles.
Pasaron las 988 pruebas del emulador y la comprobación de sintaxis y
carga de los cuatro módulos instalados con Node 8.16.2.

### Carga JavaScript del índice europeo

Se instrumentó la apertura del catálogo, el comando nativo `map-index`,
el análisis del índice, la selección de miembros, la lectura y el
descodificado BMD, el empaquetado y el primer dibujo. El catálogo
reconstruido del ensayo europeo entrega 1.641.157 bytes. En una pasada
con Node 8.16.2, leer ese índice con el binario ocupó 246 ms y convertirlo
a las estructuras JavaScript ocupó 413 ms. En la misma escena de
Mestalla con el catálogo regional de 462 filas, convertirlo ocupó 4 ms.
Ambos catálogos de ensayo usaron el mismo miembro E19.

El código recorría todo el texto por líneas, creaba un array por cada
fila y extraía el nombre de archivo durante el registro de cada
rectángulo, incluso cuando el archivo anterior era el mismo. El nuevo
lector de `map-index` usa la cabecera de grupo para obtener el miembro
una vez. Lee los cuatro campos numéricos de cada fila y actualiza el
registro de nombres de archivo al cambiar de miembro. Las filas con URI
siguen usando la misma validación de ruta del árbol NDS.

Se compararon los 77.965 rectángulos compatibles y los 115 miembros del
catálogo reconstruido, con sus coordenadas, dimensiones, archivo y
orden. Coincidió también la selección de miembros en Madrid,
Pedrezuela, València, Dénia, París, Roma, Praga, Varsovia y Reikiavik.
La prueba sintética cubre una tesela 15 con signo, un rectángulo que
cruza el meridiano 180, encabezados inválidos y separadores CRLF. Un
encabezado rechazado retira su miembro anterior.

| Etapa medida en PC con Node 8.16.2, seis pasadas intercaladas por variante | Referencia | Candidato |
| --- | ---: | ---: |
| Análisis y agrupación del mismo índice, ensayo aislado | 207,6 ms | 117,4 ms |
| Análisis y agrupación durante el arranque en el simulador | 342,6 ms | 190,4 ms |

El primer dibujo completo varió entre pasadas. El tiempo del comando
nativo, la carga BMD y la puesta en marcha del trabajador se incluyen en
ese total. Los resultados acreditan la reducción de la etapa JavaScript.
Queda evaluar el tiempo del arranque completo en la MGU.

Las tres capturas de 1.042 × 468 del Turia y Mestalla de día y
Mestalla nocturna en perspectiva coincidieron píxel a píxel. Pasaron
las 989 pruebas del emulador y la comprobación de sintaxis y carga
con Node 8.16.2.

### Primer mapa con un miembro regional pendiente

Con el catálogo de ensayo de Dénia, el lector E19 devolvía 14.720
bytes válidos de nueve teselas. En `216004a`, el trabajador retenía
esas teselas hasta terminar también la lectura del siguiente miembro.
El reintento selectivo ya conservaba los datos confirmados y resolvía
la siguiente carga de forma independiente.

Para el mapa principal visible con la caché vacía, el auxiliar puede
entregar una sola muestra de la geometría leída. Programa 120 ms al
esperar una lectura posterior si hay contenido. Cancela el temporizador
cuando llega la respuesta. Solo empaqueta la muestra si hay calles o
suelo útil para la tesela prioritaria del centro o un nivel padre.
El paquete se considera incompleto y conserva el propietario y plazo
de la solicitud. Cuando termina, se incorporan las teselas restantes
y se habilitan las lecturas de nombres y puntos. La vista rechaza
muestras duplicadas y las que llegan después de cambiar de encuadre
u ocultar el panel.

En el plano de Dénia, el BMD de la primera entrega contenía el suelo
urbano y vías de ferrocarril fuera del área visible. Las calles del
centro estaban en Routing. El auxiliar añade las vías de Routing del
miembro disponible al primer paquete. Reutiliza ese miembro en la
consulta final y consulta entonces los miembros pendientes. La vista
retira la espera cuando el compositor ha dibujado alguna vía de la
primera entrega dentro de la pantalla.

Se usaron el trabajador de producción, Node 8.16.2 y el lector nativo
Windows. Se retuvo la respuesta del miembro vecino en el escenario de
Dénia. La primera imagen con calles llegó a los 1.714 ms. La captura
hecha a los 2.090 ms muestra las calles antes de liberar la respuesta,
a los 3.082 ms. El retardo de la sonda y las medidas son del PC. Se
conservaron las calles aunque la primera muestra BMD solo tenía
suelo visible. Al quedar libre el miembro vecino, se completaron
los nombres y puntos del encuadre.

Las pruebas de regresión comprueban que una segunda entrega añade
carreteras y mallas a la primera, incluso si al empezar a pintar se
pide el detalle. Cubren cambio de ventana, ocultación, muestras
duplicadas y un fondo sin vías. El test de Routing confirma que la
consulta final reutiliza el primer miembro y lee el siguiente de
inmediato. Queda medir el primer mapa con dos miembros reales de la
cartografía completa en la unidad.

La comprobación de sintaxis y carga pasó con Node 8.16.2. En la suite
completa pasaron 991 de 992 pruebas. El guardado de ajustes alcanzó
su plazo bajo la carga del ensayo y la misma prueba pasó al ejecutarla
por separado, tanto en `216004a` como en el candidato. Unas pasadas
adicionales del arranque excedieron el plazo del simulador. Se conserva
la captura válida de Dénia y queda pendiente una comparación repetible
de los tiempos completos del arranque en el i4.

### Rótulos en el borde inferior del mapa principal

En el encuadre de Orriols a zoom 17,35, la sonda del auxiliar de
producción entregó 73 vías adicionales de Routing y 25 nombres de
vías en la respuesta de nombres del mapa base. Seis tramos con nombre alcanzaban la ventana
de dibujo. El tramo visible de Camino de Alqueria de Albors admite
el rótulo de 197 píxeles cuando se cuenta la franja inferior en la
que el mapa ya se pinta. El recorte de cámara terminaba en la fila
420, aunque el terreno y las vías llegaban a la fila 468 del ensayo.
Por eso el tramo no alcanzaba el largo mínimo exigido. En el encuadre
de control junto al parque de Orriols sí había tramos largos en la
zona común y sus nombres se dibujaban.

En la vista sin un panel abierto se amplía solo el recorte inferior
de los rótulos. Las colisiones con el cuadro de llegada, el radar, los
pines y el vehículo siguen usando sus rectángulos. La cámara y el
dibujo de ruta conservan sus recortes. Se mantiene la zona anterior
con un panel abierto, con el teclado o si se muestra el aviso de GPS.
Continúa el fundido junto al borde físico del mapa.

Se guardaron dos capturas de 1.042 × 468 con la misma cartografía BMW,
posición, proyección y escala. En la referencia fbf322e no figura
el nombre del camino. En el candidato se dibuja cerca del borde, con
la atenuación prevista. Los 1.132 píxeles que cambian quedan en el
rectángulo del rótulo, de (218, 311) a (367, 446). En el replay de
60 fotogramas, las órdenes de composición pasan de 1.984 a 2.001
palabras por cuadro de media. Las diferencias de tiempo entre pasadas
del PC no permiten medir el coste adicional en la unidad.

La regresión falla con la vista de fbf322e y pasa con el candidato
en los tamaños estándar y alto. Comprueba el dibujo en la franja
inferior, el espacio de la tarjeta de llegada y la vuelta a la zona
reducida al abrir Ajustes. Queda comprobar la lectura y las
transiciones en marcha en el i4.

### Contraste de los nombres junto al borde del mapa

En Orriols, el nombre Camino de Alqueria de Albors aparecía en
9df1411 a zoom 17,35. El texto y el halo terminaban a unos 21 píxeles
del límite inferior. La regla de fundido medía la caja de colisión
más el margen de otros rótulos y calculaba solo 3,69 píxeles libres.
Desplazar el mismo nombre al mejor punto alternativo daba 5,41
píxeles según esa regla. Ambas posiciones quedaban tenues.

Los nombres de vías calculan el espacio disponible para el texto y su
halo con una envolvente conservadora del bitmap girado. Se reserva un
margen adicional de 2 píxeles. La caja que modela las colisiones sigue
dando el mismo espacio al resto de elementos. Continúa el fundido de
18 píxeles y la comprobación de encaje durante la salida. Los escudos
y las etiquetas ajenas a las calles conservan su caja de lectura.

En las capturas locales de 1.042 × 468 de Orriols, los cambios están
dentro de la zona del rótulo. El contraste se calcula frente al mismo
fondo BMW sin el nombre. En los 1.130 píxeles oscurecidos por el texto,
la mediana pasa de 1,07:1 a 1,52:1 y el percentil 95, de 1,14:1 a
2,77:1. Se revisó también el mismo encuadre de noche. Las capturas son
del compositor de PC. El contraste físico en la pantalla central del i4
queda pendiente.

Las 197 pruebas de navegación y calidad del mapa pasaron. Cubren el
desplazamiento de un nombre por su vía, su fundido hasta salir y el
margen de escudos y maniobras. El módulo instalado pasó sintaxis y carga
con Node 8.16.2.

### Terminales de ferris en el encuadre costero

En la reproducción de Dénia, a zoom 14,1, el lector BMW devolvía
el punto 14060 «Dénia». Se dibujaban las cuatro travesías, pero la
regla del punto exigía zoom 14,6 para opacidad completa y el icono
quedaba fuera de su intervalo de entrada. En Eivissa, a zoom 14,3,
BMW devolvía cuatro registros de terminales, dos llamados
«Eivissa/Baleària». La colocación dejaba un barco visible al 14 %.

Las terminales BMW 14060 alcanzan su opacidad completa a zoom 14,25.
A 14,1 el punto de Dénia se dibuja al 57 % y su zona de toque
apunta a la misma ficha BMW. En Eivissa, el icono que cabía entre
los puntos próximos se dibuja al 100 %. Ambos usan el filtro
de transporte y las colisiones existentes. El umbral de lectura
de POI conserva el perfil de 14,05. Los muelles y el agua
proceden del mismo terreno BMW.

Se compararon capturas con la misma cartografía y encuadre en
Dénia de día, en Eivissa de noche y en Paterna como control interior.
Cada comparación usa la misma selección del lector BMW. En Paterna
coinciden los 1.042 × 468 píxeles. En Eivissa cambia solo el rectángulo
del icono. El icono nuevo de Dénia deja sitio al nombre y al
escudo de carretera. La regresión usa registros de varias categorías
para comprobar la opacidad, la zona de toque y el filtro de ferris.
Pasaron las 197 pruebas del mapa principal y la carga del estilo
con Node 8.16.2. Queda comprobar la presentación en la MGU.

### Huellas pequeñas en perspectiva

Al repetir el encuadre 19,2 de Ciutat Vella con un catálogo que
contiene `LME19EI9.NDS`, el lector entregó seis registros de modelos
en la vista en planta. El catálogo anterior contenía `NHE19EI9.NDS`
con huellas BMD y carecía del miembro de modelos. Las huellas se
siguen dibujando como superficies y los modelos usan la altura BMW.

En la vista inclinada de València a zoom 16,95, 598 de 3.718 tiras
de huellas potencialmente visibles ocupaban menos de 9 píxeles
cuadrados. El dibujante mide el área de cada tira ya proyectada.
A esa escala, oculta las tiras de hasta 9 píxeles cuadrados y aplica
un fundido hasta 36. Las demás conservan su opacidad. El efecto se
reduce progresivamente de zoom 17,7 a 18,2. Las caras que cruzan el
plano cercano conservan el recorte de detalle. La planta conserva
la representación que usa para las huellas cercanas.

Se alternaron 80 poses por variante con una única selección de
cartografía BMW por escena. Se mantuvieron cámara, capas, tamaño
y reloj de presentación. En perspectiva a 16,95, la mediana de
palabras por cuadro pasó de 233.380 a 212.557. El p95 de preparación
en esa pasada de PC fue de 16,70 a 12,54 ms. El máximo varió entre
23,55 y 38,61 ms, por lo que queda medir la cadencia en la MGU.
La vista nocturna cercana y la vista en planta de control coincidieron
píxel a píxel y conservaron el mismo recuento de palabras. La
regresión cubre los tres tamaños de huella, la vista cercana y la
planta. Las capturas tienen 1.042 × 468 píxeles lógicos.

### Glorietas superpuestas al mezclar BMD y Routing

En Campanar, a zoom 19,2, la cartografía BMW contiene dos arcos BMD
generalizados que cierran el anillo y cinco arcos Routing que cierran
el trazado de mayor detalle. El filtro por cobertura selecciona los
tramos de Routing uno a uno. En la captura se ven partes de ambas
representaciones, con pequeños huecos triangulares entre sus trazos.

El ensayo que también comprueba los extremos de cada tramo recuperó
nueve enlaces en 123 anillos examinados. El defecto de Campanar
persistió y en el encuadre del sur de València aparecieron trazos
adicionales en calzadas próximas. Se descarta ese cambio general del
filtro. La selección de un anillo completo entre ambas capas queda
en análisis. El valor 2 del campo de forma de Routing también aparece
en vías ordinarias, por lo que requiere confirmación geométrica.

Las capturas locales `glorietas-extremos-antes` y
`glorietas-extremos-despues` se generaron con
`tools/map-runtime/Capturar-MapaCentral.js`, la misma lectura BMW
y `replay-glorietas-extremos.json`. Los datos originales y las
capturas permanecen fuera del repositorio.

### Selección de un solo anillo BMW

El auxiliar del mapa principal usa el valor Routing 2 para localizar
candidatos. Comprueba que los enlaces de un solo sentido cierran un
ciclo sin bifurcaciones. Busca en cada tesela un anillo BMD de la misma
clase a partir de una línea cerrada o de dos arcos con extremos comunes.
La coincidencia exige proximidad de contornos en ambos sentidos, con
un máximo de 4,5 m para los vértices y los puntos medios comprobados.
Las coincidencias ambiguas y las estructuras a distinta altura quedan
fuera. El auxiliar reserva hasta 768 vértices entre trazados de detalle
y referencias BMD, dentro del presupuesto de 10.000 vértices de Routing.

El paquete lleva en la misma revisión el anillo fino completo y la
identidad geométrica exacta de cada arco BMD reemplazado. La selección
normal de la base conserva los accesos, el resto de vías y las capas de
suelo. Una respuesta parcial de la misma ventana conserva la elección
confirmada. Al retirar el paquete Routing vuelven los arcos de la base.
La sustitución solo se aplica al panel principal. La cota de zoom sigue
en 19,2 y la flecha del vehículo conserva su dibujo.

Se repitieron los tres encuadres de 1.042 × 468 de
`replay-glorietas-extremos.json`. En Campanar entran dos tramos de
Routing que el cotejo anterior eliminaba y se retiran los dos arcos
BMD. Los huecos triangulares desaparecen y quedan visibles los accesos.
Las capturas del sur de València y de Orriols coinciden píxel a píxel.
La comparativa local usa `glorietas-extremos-antes` y
`glorietas-un-anillo-final`. La regresión prueba un anillo completo,
una cadena abierta, una bifurcación, un paso elevado y la retirada del
reemplazo. Queda validar la presentación en la MGU.
