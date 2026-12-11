# Kusi

Aplicación web educativa para aprender quechua con cartas físicas, modelos 3D y audio. Las cuatro categorías están habilitadas en el mismo visor modular, con cinco cartas por categoría.

## Categorías disponibles

- **Granja:** Conejo, Gallo, Pato, Cerdo y Oveja.
- **Cocina:** Pan, Huevo, Leche, Cuchara y Plato.
- **Colores:** Rojo, Azul, Amarillo, Verde y Arcoíris.
- **Familia:** Papá, Mamá, Hijo, Hija y Familia.

Los cuatro enlaces de la landing abren respectivamente ra.html?categoria=granja, ra.html?categoria=cocina, ra.html?categoria=colores y ra.html?categoria=familia. Desde cualquier visor se puede volver a las categorías y elegir otra.

## Ejecutar y probar

1. Abrir la carpeta del proyecto en VS Code y utilizar **Open with Live Server** sobre index.html, o el botón **Go Live**. El puerto configurado es 5501.
2. Abrir http://127.0.0.1:5501/index.html. No abrir los archivos directamente desde el explorador: los módulos y recursos necesitan un servidor HTTP.
3. Para probar desde un celular, mantener Live Server abierto y ejecutar en otra terminal:

~~~powershell
cloudflared tunnel --url http://127.0.0.1:5501
~~~

Abrir en el celular la URL HTTPS que muestra cloudflared, elegir categoría y permitir el acceso a la cámara. Es el procedimiento de [Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) con la herramienta ya disponible. Mantener ambos procesos abiertos durante la demostración.

Presentar una carta de la categoría elegida, con buena iluminación. Activar audio para escucharla; al perder la carta se detiene la reproducción. El botón permite silenciar y volver a activar el sonido. El enlace superior regresa a la landing.

Cada entrada muestra un mensaje de preparación. La inicialización de la escena no certifica que todos los modelos hayan terminado de descargarse: la primera carga puede tardar. Ante un error, revisar permisos de cámara y conexión y volver a entrar desde la landing.

## Arquitectura

Proyecto estático, sin frameworks ni proceso de compilación requerido. index.html y landing/ contienen el diseño, las animaciones y los manuales existentes. ra.html y ra/ son el visor principal:

- categorias.json mantiene las 20 asociaciones verificadas y sus estados de habilitación, ahora todos activos.
- app.mjs valida la categoría y carga solamente sus cinco JSON de seguimiento.
- scene.mjs deriva de la escena de 63 entidades una escena de 13: cinco objetivos, cinco modelos, cámara y dos luces. Conserva las transformaciones y configuración originales.
- runtime.mjs registra los cinco objetivos antes de inicializar los runtimes locales XR8/ECS de external/.
- audio.mjs controla un único elemento de audio con las cinco rutas de la categoría.

La escena de referencia contiene las 20 cartas, pero al runtime se entregan únicamente las cinco elegidas. Los GLB, audios, objetivos y runtimes se conservan sin modificar. No hay dependencias del respaldo externo en la aplicación activa.

El inventario técnico permanece en docs/inventario-20-cartas.json. Se conservan las asociaciones e identificadores originales: Conejo → cuy.glb, Amarillo → amarrilo, Papá → papá y Mamá → mamá. Los nombres visibles usan las etiquetas en español.

## Comprobaciones y límites

Ejecutar desde la raíz:

~~~powershell
node --test tests/ra.test.mjs
git diff --check
~~~

Las pruebas verifican las 20 cartas, recursos existentes, navegación, aislamiento de las cuatro categorías, cinco modelos y objetivos por inicialización, audio y errores básicos. Incluyen un servidor HTTP local y simulaciones del visor; no sustituyen las pruebas físicas.

El usuario ha comprobado el funcionamiento de Kusi v1.0 y autorizado su publicación. Esta validación fue realizada por el usuario; las comprobaciones del agente son automatizadas y simuladas.

La carga inicial elevada sigue pendiente. La optimización de modelos, el diagnóstico avanzado y la carga bajo demanda son mejoras futuras; no se implementaron para esta entrega.

## Conservación del trabajo anterior

Se mantienen las reducciones de recursos de E y E.2. El visor histórico está fuera del repositorio, reutilizando el respaldo recursos-20-cartas-2026-12-11-821ebc0 y el servidor de separacion-legado-2026-12-11-821ebc0/visor-historico, dentro de la ubicación de respaldos acordada. Su README contiene las instrucciones de ejecución y restauración; no se recupera en el proyecto activo.

Versión funcional: Kusi v1.0. El desarrollo se conserva en feature/nueva-landing y se integra a main mediante Pull Request. Contexto.md permanece sin modificar y fuera del seguimiento de Git. No se incluyen respaldos ni credenciales en la aplicación.
