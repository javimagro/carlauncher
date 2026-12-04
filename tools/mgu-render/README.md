# Foco de BMWLauncher en Renderer 0.6.15

Parche para la revisión [54c656a de Renderer](https://github.com/robertnisipeanu/mgu-store/tree/54c656a79f08db3385393417a93b5608778fa571/native/mgu-render).
En la pantalla iDrive 8 de 2880 × 960, solo la conexión de BMWLauncher con UID 0
conserva su capa cuando un toque empieza en la barra inferior de BMW (y 840–959).
El gesto completo sigue llegando a Hmi8 por la ruta existente. Las demás capas,
perfiles y zonas conservan el cierre original. La cámara y el vídeo de BMW
siguen teniendo prioridad según la configuración original de Renderer.

El servidor incluye un cuarto campo de estado únicamente para esa conexión.
Indica que una superficie nativa configurada para tener prioridad está cubriendo
la capa. El cliente conserva la lectura del mensaje anterior de 12 bytes. Instalar
el ejecutable y su cliente juntos permite diferenciar esa ocultación de un cierre.

Desde el repositorio de Renderer en la revisión indicada, con Docker y
`BMWLAUNCHER` apuntando al checkout de BMWLauncher:

```sh
git apply --check "$BMWLAUNCHER/tools/mgu-render/bmwlauncher-focus-0.6.15.patch"
git apply "$BMWLAUNCHER/tools/mgu-render/bmwlauncher-focus-0.6.15.patch"
cd native/mgu-render
make test
make check-target
```

La pareja de prueba se distribuye aparte de la aplicación. Solo corresponde a
una instalación de Renderer 0.6.15 y se prueba con el coche estacionado.
Conservar y restaurar como pareja el ejecutable y el cliente de la instalación
original para revertir. No se modifica la configuración de captura de toques,
los modos de composición ni las superficies nativas de prioridad.
