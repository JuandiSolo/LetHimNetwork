# Let Him Network — Vista de PC con arte (etapa 4)

**Estado:** implementado el 28 nov 2026 en la rama `art-integration`. Probado en local; **pendiente de revisión por Gabriel** y sin publicar.
**Autorización:** Ashlee (equipo, arte), 28 nov 2026: seguir con la etapa 4 usando los borradores actuales; correcciones de código permitidas si se documentan (decisión ART-JAULA).

## 1. Disposición

Escritorio de 320×180 píxeles de arte, en `src/game/pcLayout.ts` (datos puros):

| Elemento | Arte | Posición |
| --- | --- | --- |
| Fondo | `backgrounds/pc_desk` | 0, 0 |
| Monitor (abre la terminal) | zona del fondo | 77, 29 · 113×63 |
| NIC y USB | `hardware/pc_port_strip` | 200, 82 |
| Parrilla del puesto, 24 tomas (cara DESK) | `hardware/patch_panel_desk` | 8, 130 |

- Zoom entero, el mayor que cabe dejando espacio bajo el escritorio para la información del puerto. Pared y escritorio se prolongan con color liso fuera del arte.
- Las coordenadas de puertos salen del manifiesto. Los IDs no cambian.
- Pensado para ventanas de al menos 320 px de ancho; por debajo, el panel se recorta.

## 2. Estados y controles

Los mismos de la jaula (`10_JAULA_ARTE_ETAPA3.md` §3–4), salvo desplazamiento y zoom, que aquí no hacen falta. NIC y USB usan sus propios sprites `pc_nic_*` y `pc_usb_*`. La barra azul bajo una toma indica que esa toma está cableada del lado jaula.

## 3. Cambios de comportamiento y código

1. **Selección a medias entre PCs (corrección):** al cambiar de PC, la selección quedaba activa en el otro escritorio y permitía unir un puerto de un PC con la parrilla del otro. El cable se descontaba del inventario sin verse en ninguna vista. Ahora cada escritorio conserva su propia selección: se oculta al cambiar de PC y reaparece al volver.
2. El dibujo de cables, tomas, luces, línea guía y textos pasa a `BaseLabScene`, compartido por jaula y PC. Se eliminan las figuras provisionales anteriores. Con esto el cable sin asentar también se ve discontinuo en el PC.
3. En el escritorio los cables pasan por encima de la parrilla y bajan en vertical a su toma, para no tapar las vecinas. Las etiquetas se dibujan sobre los cables.
4. La insignia con la inicial del tipo de cable desaparece también del PC; el tipo se lee al pasar el cursor.

## 4. Sin cambios y pendientes

- Reglas de cableado, consola, 2 % de no asiento, terminales y configuración IP: sin cambios.
- La terminal desde el escritorio se abre con clic en el monitor; no hay control de teclado dentro del canvas (igual que antes). El botón «Terminal» de la barra aparece cuando hay consola conectada.
- Sprites en borrador. El borde del escritorio del fondo se ve como un marco cuando la ventana es más ancha que el arte.
- Enchufes por color y el inspector 568A/568B (etapa 5) siguen pendientes de Gabriel.

## 5. Pruebas

`tests/pcLayout.test.ts` (zonas sin solaparse, puertos de cada PC, cables permitidos, zoom entero). Pruebas manuales en `docs/ESTADO.md`.
