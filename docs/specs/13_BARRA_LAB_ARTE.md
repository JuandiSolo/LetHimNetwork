# Let Me Network — Barra del laboratorio y controles con arte (etapa 4.5)

**Estado:** implementado el 28 nov 2026 en la rama `art-integration`. Probado en local; **pendiente de revisión por Gabriel** y sin publicar.
**Autorización:** Ashlee (equipo, arte), 28 nov 2026: colocar el lote D en la barra del laboratorio y los controles de la jaula.

## 1. Qué cambia

Solo apariencia. No cambian acciones, atajos (`1`/`2`/`3`, `Z`, flechas, `Esc`) ni reglas.

| Elemento | Arte |
| --- | --- |
| Barra superior | `ui/toolbar_frame` |
| Cambiar de vista («Ir a PCs», «Jaula», «Terminal») | botón `ui/button_*` con icono y flecha |
| PC 1 / PC 2 y selector de cable | `ui/tab_normal`; el elegido usa `ui/tab_active` y es más alto |
| Icono por tipo de cable | `ui/cable_icon_*`, formas distintas además del color |
| Aviso de selección e información de puerto | `ui/tooltip_frame` |
| Mensaje temporal | `ui/toast_warning` |
| Subir, bajar y zoom de la jaula | botones `ui/key_*` con icono |

## 2. Detalles

- Marcos a 2 px por píxel de arte (`LAB_UI_SCALE` en `src/ui/theme.ts`); los menús siguen a 3.
- Estilos en `src/ui/lab.css`; se retiraron los anteriores de `src/styles.css`.
- El botón de zoom muestra lupa «+» o «−» según lo que hará. Los botones solo con icono conservan su nombre accesible y ayuda emergente.
- PC y cable elegidos se anuncian con `aria-pressed`.
- Hasta 900 px de ancho se ocultan los iconos de los botones de vista para que la barra quepa en una fila.
- Texto en la fuente monoespaciada (la fuente de píxel confunde dígitos).

## 3. Pendiente

Terminales y diálogos (etapa 6); favicon y cursores (etapa 7); aprobación de Gabriel de los colores de cable.
