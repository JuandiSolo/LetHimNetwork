# Let Him Network — Pantallas con arte (etapa 2)

**Estado:** implementado el 28 nov 2026 en la rama `art-integration`. Probado en local; **pendiente de revisión por Gabriel** y sin publicar.
**Autorización:** Ashlee (equipo, arte), 28 nov 2026: seguir con la etapa 2 usando los borradores actuales; correcciones de código permitidas si se documentan (decisión ART-JAULA).

## 1. Alcance

Inicio (X/Y), selector de topología, miniquiz e inventario de cables. **La jaula, la vista de PC y las terminales no cambian**; todas las reglas de estilo nuevas cuelgan de `.screen`.

No cambian textos, preguntas, validaciones ni flujo.

| Pantalla | Fondo | Figura (decorativa) |
| --- | --- | --- |
| Inicio | `backgrounds/menu` | `characters/menu_cook` |
| Topología | `backgrounds/entrance` | `characters/sofi` |
| Miniquiz | `backgrounds/whiteboard` | `characters/miguel` |
| Inventario | `backgrounds/table_top` | `characters/sebas` |

La asignación de figuras a pantallas es una **propuesta**: no hay guion, nombres ni diálogos. Sigue abierto «Samu» (specs) frente a «Sebas» (arte), y el permiso de las personas representadas y del dueño para arte basado en fotos.

## 2. Implementación

- `src/ui/theme.ts` publica fondos y marcos nine-slice como variables CSS desde el manifiesto (respeta la ruta base y los PNG de `final/`). Marcos a 3 px por píxel de arte (`UI_SCALE`).
- `src/ui/screens.css`: marcos de panel, título, botones (normal, sobre, pulsado, deshabilitado), campos (normal, foco, error) y respuestas (normal, elegida, correcta, incorrecta).
- `src/ui/ScreenArt.tsx`: imágenes decorativas con texto alternativo vacío.
- Los fondos se escalan para cubrir la ventana, por lo que **su escala puede no ser entera** (a diferencia de la jaula). Marcos y figuras usan escala entera.
- Figuras: 288×384; 192×256 en ventanas de hasta 1180 px de ancho o 600 px de alto; ocultas hasta 860 px de ancho.
- Las pantallas desplazan verticalmente cuando el contenido no cabe (antes se podía recortar la parte superior).

## 3. Tipografía

- Títulos y botones: **Pixelify Sans**, cargada desde Google Fonts en `index.html` (mismo mecanismo que las fuentes anteriores). Sin conexión se usa la monoespaciada.
- Direcciones, etiquetas, preguntas y texto corrido: fuentes anteriores. A tamaño pequeño los dígitos de Pixelify Sans se confunden (el 2 parece 8), inaceptable para direcciones IP.
- Propuesta reversible; confirmar licencia antes de publicar.

## 4. Estados y accesibilidad

- Foco de teclado visible en botones y respuestas; los campos usan el marco de foco.
- El marco de error aparece solo cuando X e Y están completos y no son válidos.
- Correcto/incorrecto y bloqueado se distinguen por forma e icono además del color.
- El inventario muestra el dibujo del cable y, debajo, una barra con **el color que tiene en el laboratorio** (verde, naranja, cian). Los dibujos usan rojo y azul: el color definitivo de directo/cruzado sigue pendiente de Gabriel.

## 5. Observado y no cambiado

- La pregunta sobre la métrica máxima de RIPv1 marca **16** como correcta; las specs indican 15 como máximo alcanzable y 16 como inalcanzable.
- Tras fallar el quiz se muestran las respuestas correctas y el botón queda en «Verificando...».
- Título: **«Let Me Network»** desde el 28 nov 2026 (decisión TITULO, pendiente de Gabriel). Las specs anteriores conservan el nombre antiguo.

## 6. Pruebas

`tests/theme.test.ts` (variables definidas y estilos acotados a `.screen`). Pruebas manuales en `docs/ESTADO.md`.
