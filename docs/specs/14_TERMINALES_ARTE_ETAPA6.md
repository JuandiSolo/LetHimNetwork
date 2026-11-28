# Let Me Network — Terminales con arte (etapa 6)

**Estado:** implementado el 28 nov 2026 en la rama `art-integration`. Probado en local; **pendiente de revisión por Gabriel** y sin publicar.
**Autorización:** Ashlee (equipo, arte), 28 nov 2026: dar estilo a las terminales de PC y router.

## 1. Qué cambia

Apariencia y disposición. No cambian comandos, textos de salida ni la lógica del CLI. El texto sigue siendo HTML real.

| Elemento | Arte |
| --- | --- |
| Ventanas de configuración IP, terminal PC y router | `ui/window_frame` |
| Zona de salida | `ui/screen_frame`, texto crema monoespaciado |
| Campos IP (solo lectura) | `ui/input_normal` |
| Botones de comando | `ui/key_*` |
| Salir y cerrar | `ui/tab_active`, `ui/icon_close` |
| Lista de valores y confirmación | `ui/dialog_box`, `ui/icon_warning` |
| Conexión interrumpida | `ui/toast_warning`, `ui/icon_warning` |
| Ayuda «?» | `ui/icon_help` (nombre accesible «Ayuda contextual») |
| PuTTY | `ui/window_frame` |

## 2. Disposición

- Las ventanas van en fila: IP (280 px), terminal del PC y, con consola, router. Antes, sin consola, la IP quedaba arriba y dejaba un hueco vacío.
- Hasta 1100 px con tres ventanas, la IP ocupa una franja superior con cuatro campos y las terminales van debajo. Hasta 700 px todo se apila.
- La lista de destinos y la confirmación aparecen dentro de su ventana, no sobre toda la pantalla.
- Se sustituyen los emojis (enchufe, aviso) por los iconos.
- Estilos en `src/ui/terminal.css`; los anteriores se retiraron de `src/styles.css`.

## 3. Observado y no cambiado (lógica, para programación)

- La salida de los comandos del router no llega al registro.
- `erase`/`reload` no abren la confirmación; la ventana PuTTY no se puede abrir.
- `show…` y `network` no abrieron submenú ni lista de valores en la prueba.
- La lista de destinos de ping repite las puertas de enlace y React avisa de claves duplicadas.
