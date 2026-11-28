# Brief de arte — borradores PixelLab (propuesta, pendiente de visto bueno)

## Vibe
Cocina acogedora tipo Cooking Mama dentro del laboratorio de redes: cálido, redondeado, alegre.
Pixel art 32-bit: contorno 1 px ciruela oscuro, 3 tonos por material, luz arriba-izquierda,
blancos crema (no grises fríos), cables en azul y rojo saturados. Sin texto ni logos en la imagen.

## Paleta
35 colores: `palette.hex`, `palette.png` (entrada de paleta forzada), `palette_preview.png`.

## Tamaños
| Pieza | Tamaño | Entrada |
| --- | --- | --- |
| Lienzo del menú | 320×180 (x4 = 1280×720, x6 = 1920×1080) | `inputs/menu_bg_full_320x180.png` (referencia) |
| Fondo izquierdo | 184×180 | `inputs/menu_bg_left_184x180.png` |
| Fondo derecho (jaula) | 136×180 | `inputs/menu_bg_right_136x180.png` |
| Cocinera del menú | 96×128, fondo transparente | `inputs/menu_cook_96x128.png` |
| Miguel / Sofi / Sebas (busto) | 96×128, fondo transparente | `inputs/<nombre>_96x128.png` |
| Bol con cables | 64×64, fondo transparente | solo texto |

Fondo en dos mitades porque el plan gratis limita a 200×200. La unión (x=184) queda en el pilar de la jaula.
Actualización 2026-11-26: `create_image_pixflux` aceptó 320×180 en el plan de prueba (1 generación);
ver `drafts/menu_bg_full_v1.png`. Las mitades ya no son obligatorias.
Título, emociones y retoques: a mano.

## Prompts
Sufijo común (SUF): `cozy cooking game style, 32-bit pixel art, dark plum 1px outline, soft 3-tone shading,
light from top left, warm cheerful colors, no text, no logo`

- Miguel: `waist-up portrait of a young man, curly honey brown hair, puffer jacket, cream frilled cooking apron with pocket over it, friendly open smile, front view, SUF`
- Sofi: `waist-up portrait of a young woman, long very dark brown hair with bangs, simple t-shirt, frilled cooking apron with pocket, friendly open smile, front view, SUF`
- Sebas: `waist-up portrait of a young man, medium wavy dark brown hair, maroon sweatshirt with grey collar trim, frilled cooking apron with pocket, big smile, front view, SUF`
- Cocinera: `waist-up cheerful cook, star patterned headscarf, big eyes, frilled apron, holding a mixing bowl full of coiled blue and red network cables, stirring, SUF`
- Fondo izquierdo: `network lab interior, wooden desk with computer monitors and keyboards, white wall, whiteboard, cable trays on ceiling, empty of people, SUF`
- Fondo derecho: `server cage seen from the front, black racks with patch panels and routers, blue and red cables, concrete beam with yellow electric hazard sign, glass panel, empty of people, SUF`
- Bol: `mixing bowl filled with coiled blue and red ethernet cables like noodles, SUF`

## Presupuesto (herramienta básica, 1 generación por imagen; verificar con get_balance)
| Ronda 1 | Variantes | Generaciones |
| --- | --- | --- |
| 3 personajes | 3 c/u | 9 |
| Cocinera | 3 | 3 |
| 2 mitades de fondo | 3 c/u | 6 |
| Bol | 2 | 2 |
| **Total** | | **20** de 40 rápidas iniciales; 20 quedan para repetir |

## Cómo generar
1. `get_balance` primero. No usar herramientas "pro" sin permiso (5–25 generaciones).
2. Probar UNA imagen (Sofi) con `create_image_pixflux`: `init_image` = boceto, `color_image` = palette.png.
   Ajustar la fuerza del boceto antes de seguir (boceto en blanco y negro: fuerza baja para que coloree).
3. Primer personaje aprobado por la usuaria = referencia de estilo para el resto.
4. Guardar todo en `drafts/` como `<pieza>_v<N>.png`. No sobrescribir.
5. Subir solo bocetos de `inputs/`; ninguna foto de personas.

## Por confirmar
- Pelo de Sebas: confirmado por la usuaria el 2026-11-26: castaño oscuro.
- Las specs nombran "Samu", no "Sebas".
- Título: "Let Me Network" (usuaria, 2026-11-28); sustituye "Cooking Cables" y "Let Him Network".
