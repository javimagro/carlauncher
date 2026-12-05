# Protección de climatización de BMWLauncher

Renderer 0.6.32 cierra las capas reclamantes cuando un gesto se envía al HMI. En iDrive 8 de 2880 × 960 esto incluye los mandos de climatización que quedan debajo de la capa. El parpadeo ocurre antes de que el servicio de BMWLauncher pueda reaccionar a `CLOSED`.

El parche de [Renderer 0.6.32, revisión 4e4f11c](https://github.com/robertnisipeanu/mgu-store/tree/4e4f11c0f34c8c73445ccb0b4ad2a0088f64034d/native/mgu-render) mantiene visible la capa nativa de `javi_carlab_frame` (UID 0) en esa pantalla cuando el gesto comienza entre las filas físicas 840 y 959. iDrive sigue recibiendo el gesto entero. Los toques que salen de la capa por otras zonas conservan la lógica de cierre original. La cámara y el vídeo nativo conservan sus prioridades.

El mensaje `X_STATE` de esa capa lleva un cuarto entero. El bit 0 informa de cobertura por una superficie prioritaria y el bit 1 avisa del inicio de un gesto en la barra nativa. El cliente de BMWLauncher los usa para distinguir una interrupción de una salida de la app. El resto del protocolo y la configuración de las superficies se conservan.

## Instalación y reversión

MGU Store instala el componente ID8 `javi-render-climate` con BMWLauncher 0.2.62. La protección entra en vigor al iniciar Renderer con su drop-in. Reinicia iDrive con el coche estacionado y comprueba **Datos del coche → Pantalla central · Renderer**. Si muestra **Renderer estándar**, el ejecutable activo carece de la extensión. La selección solo usa el binario modificado cuando el SHA-256 del ejecutable oficial coincide con el del artefacto publicado de 0.6.32. Esto preserva el arranque oficial tras instalar una revisión distinta de Renderer.

Para revertir la protección, vuelve a una versión de BMWLauncher que no dependa de ella, retira **Protección de climatización de BMWLauncher** en MGU Store y reinicia. El gestor retira el drop-in del complemento. Los archivos de Renderer oficial y su configuración local permanecen en su sitio.

## Reproducir la compilación

Desde el repositorio de Renderer en la revisión indicada, con Docker y `BMWLAUNCHER` apuntando al checkout de BMWLauncher:

```sh
git apply --check "$BMWLAUNCHER/tools/mgu-render/bmwlauncher-focus-0.6.32.patch"
git apply "$BMWLAUNCHER/tools/mgu-render/bmwlauncher-focus-0.6.32.patch"
cd native/mgu-render
make test
make check-target
```

La [versión anterior del parche](bmwlauncher-focus-0.6.15.patch) queda como referencia de la compilación independiente de Renderer 0.6.15.
