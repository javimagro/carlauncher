# Órdenes del asistente y software del vehículo

## Órdenes implementadas

En **BMWLauncher → BMW → Asistente → Escribir**, OpenAI y Gemini pueden interpretar frases como las de esta tabla. Las consultas sobre el coche se resuelven con datos vigentes. Las operaciones de BMW que aún esperan confirmación se comunican como solicitudes.

| Ejemplo | Efecto |
| --- | --- |
| «Busca la calle de Alcalá», «Busca aparcamientos», «Busca cargadores» | Abre los resultados de BMW Maps. BMWLauncher deja en pantalla la selección y el cálculo de ruta. |
| «¿Cuánto queda?», «¿Con qué batería llego?» | Usa distancia, tiempo, próxima maniobra y previsión cuando BMW las publica. |
| «Silencia las indicaciones», «Activa los cruces 3D del cuadro» | Cambia las preferencias de voz y presentación. También admite guiado con otros contenidos del cuadro, información adicional, avisos de maniobra y carteles. |
| «Pon Onda Cero», «Lista las emisoras», «Añádela a favoritos» | Usa FM/DAB y confirma la selección cuando BMW anuncia la emisora activa. También permite elegir categoría y gestionar los favoritos propios. |
| «¿Qué temperatura tengo puesta?», «¿Está encendido el aire acondicionado?» | Consulta consigna, encendido del sistema y del botón A/C por zona. |
| «¿Está encendida la calefacción del asiento o del volante?», «¿Está puesta la iluminación ambiental?» | Lee nivel efectivo del asiento, calefacción del volante y estado de luz ambiental. |
| «¿Está abierta mi ventanilla?» | Lee posición y movimiento como señales independientes. Una ventanilla quieta puede estar abierta. |
| «Activa el preacondicionamiento de la batería» | Solicita a BMW el mismo control HV que el botón de la barra. El calor del habitáculo tiene otro servicio. |
| «¿Qué autonomía, batería y temperatura exterior tengo?», «¿Dónde estoy?» | Consulta las lecturas vigentes y la posición GPS disponible. |
| «Evita los peajes», «Usa autopistas», «Añade paradas de carga», «Quiero llegar con un 20 %» | Guarda la preferencia local para el próximo cálculo de BMWLauncher. |
| «Pon el tema nocturno», «Muestra Trayecto», «¿Qué tiempo hace aquí?» | Cambia el tema o la tarjeta y puede consultar el pronóstico de DriveHub. |
| «Busca una noticia sobre el i4», «Pon La 2» | Busca en las noticias descargadas o solicita el canal de TDTWorld. |

El botón se dibuja en el mapa de BMWLauncher. La voz conversacional en el i4 sigue pendiente de validar, incluidos micrófono, salida audible y proveedor. Para uso por texto se introduce la clave en **Ajustes → Asistente**. [Configuración del asistente](ASISTENTE-MGU21.md)

## Inventario y alcance de la evidencia

Se examinó el catálogo OAP SOME/IP de MGU21 `036.010.004`, SHA-256 `a892d3143d75477fe573718beec33e837f7ac6a64a900dbb122ce20660ab2f61`. Contiene 728 interfaces, con 2.049 getters, 679 setters, 2.247 métodos y 691 eventos declarados sin expandir herencia. Estas cifras incluyen servicios internos, variantes y funciones ajenas al i4. Una declaración del catálogo acredita la forma de una operación. La disponibilidad, el equipamiento, los permisos OAP, la aceptación y el efecto físico se comprueban por separado.

BMW documenta climatización, iluminación, audio, ventanas, techo y My Modes en su asistente original. En el coche, **Vehículo → Personal Assistant → Ejemplos de comandos** lista ejemplos habilitados. [Funciones del asistente BMW](https://faq.bmwusa.com/s/article/Intelligent-Personal-Assistant-Difference-to-other-voice-assistants-0TXcT?language=en_US) · [Ejemplos de órdenes en iDrive](https://faq.bmwusa.com/s/article/Intelligent-Personal-Assistant-Voice-commands-Entertainment-control-W1QN9?language=en_US)

| Familia | Evidencia local y estado en BMWLauncher |
| --- | --- |
| Climatización y asientos | `ClimateMaster` declara control de temperatura, ventilador, A/C, distribución, luneta térmica, calefacción y ventilación de asientos, volante y funciones de estacionamiento. La ruta de voz `DevSpeechClimateMaster::setClimateSystemOn` en `0x9c57660` construye la petición por zonas en el mapper y llama al proxy con un grupo de cliente propio. `setAbsoluteTemperature` en `0x9c57330` y `setSeatClimateHeating` en `0x9c58cb0` acreditan los caminos de voz. Implementada lectura de las funciones de la tabla anterior. Para activar climatización desde la app queda acreditar un grupo permitido y comprobar el estado posterior a la petición. |
| Ventanillas | `DevWindowLifter::setWindowPosition` en `0x9d81800` comprueba disponibilidad y acota la posición antes de solicitar el movimiento. El catálogo distingue `WindowLifter` del maestro `WindowLifterMaster`, cuyo contrato incluye prioridad, consumidor y posición requerida de la llave. La lectura implementada usa el movimiento del maestro y el estado ordinal de `WindowsRoofMaster`. Para bajar o subir desde la app quedan por contrastar el contrato permitido, el equipamiento, el bloqueo infantil y el retorno de posición. |
| Luces, techo, persianas y puertas | `AmbientLight`, `FlexLight`, `SunBlinds`, `SunProtectionRoofWindows`, `CarAccessMaster` y `VisionAccess` declaran funciones separadas. `DevCarVisionAccess::doorOpenClose` en `0x9db4d40` muestra una vía condicionada por equipamiento y estado. Integrada la lectura de luz ambiente. El resto requiere identificar las funciones disponibles en la unidad y validar permisos y feedback por función. |
| Neumáticos y mantenimiento | `TPMS` publica presión actual y objetivo, temperaturas, estado y calibración. `DevTpmStatus::areMeasurementsReliable` en `0x78f7f20` confirma que Hmi8 comprueba fiabilidad antes de mostrar medidas. Falta comparar unidades y estados con el menú del i4. Pendiente también el origen de mantenimiento que usa esta unidad. |
| Audio, teléfono y modos | Radio FM/DAB y voz del guiado usan sus adaptadores actuales. Volumen, selección de otras fuentes, teléfono y modos requieren confirmar qué API usa la unidad y el estado que devuelve. |
| Controles de conducción | El catálogo declara servicios independientes de chasis, propulsión y asistencia. El asistente usa la lista de funciones de esta entrega y el LLM solo recibe esas herramientas. |

Hmi8 analizado, SHA-256 `7aa4f8d007ce505fada5572a9643f542e8f8056e7d0ac3d25acc524607d30e20`. REA identificó el ELF x86-64. El proveedor de análisis devolvió `provider_unavailable` para ese ELF en Windows. Las funciones anteriores se contrastaron con `llvm-nm -D -C` y `llvm-objdump -d -C`. Son símbolos y desensamblado, con firmware y catálogo conservados fuera del repositorio.

## Verificación y límites

- El observador de confort abre cinco proxies tipados solo durante la interacción de BMWLauncher. Publica registros acotados de lectura, expira las muestras y descarta notificaciones tardías al cerrar.
- Los permisos OAP de los cinco servicios solo incluyen los campos consultados. La única escritura a la batería usa la orden HV existente, que distingue una solicitud, un rechazo y el feedback de BMW. Los ajustes de guiado usan sus propios permisos ya declarados.
- Para comprobar el catálogo y reproducir los flujos locales se usan `node tools/Verificar-Telemetria-MGU.js RUTA_CATALOGO_JSON`, `node --test emulator/split/*.test.js` y `node tools/Previsualizar-Asistente.js`.
- En el i4 queda comprobar disponibilidad de los campos, permisos reales, respuesta física y convivencia del micrófono con el asistente original. Las pruebas de esta entrega son locales. No se conectó, instaló ni reinició la unidad.
