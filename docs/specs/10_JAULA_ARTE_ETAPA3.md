# Let Him Network — Jaula con arte (etapa 3)

**Estado:** implementado el 28 nov 2026 en la rama `art-integration`. Probado en local; **pendiente de revisión por Gabriel** y sin publicar.
**Autorización:** Ashlee (equipo, arte), 28 nov 2026: hacer la jaula con solo 24 puertos, usar los borradores actuales de assets y aplicar las correcciones de código necesarias siempre que queden documentadas en las specs.
**Prevalece** sobre menciones anteriores a switches de 48 puertos en lo que respecta a la simulación (spec maestra G-19, spec 04 §entregas).

## 1. Switch de 24 puertos

- Los switches `SW 1`–`SW 4` muestran **24 puertos** (`SWITCH_PORT_COUNT` en `src/core/scenario.ts`). Antes el catálogo decía 48 para SW 1 y SW 2, aunque la jaula ya dibujaba 24.
- Es una regla de la simulación, no una afirmación sobre el equipo real fotografiado.
- Arte: `switch_24.png` (puertos impares arriba, pares abajo). Se retiró el borrador `switch_48.png`.

## 2. Disposición

- Mundo de 320 px de ancho, en píxeles de arte, calculado en `src/game/cageLayout.ts` (datos puros). De arriba abajo: parrilla de PC-1, parrilla de PC-2, organizador (decorativo), switch, R1, R2, R3.
- Cada router usa el sprite de su serie: físicos 1–8 `router_2900` (G0/0, G0/1), 9–12 `router_2800` (F0/0, F0/1).
- Los textos (parrilla, número de toma, puerto, equipo) se dibujan en Phaser sobre las zonas en blanco del arte; ninguna imagen contiene texto.
- Las coordenadas de puertos salen de `docs/art/hardware/out/ports.json` mediante `npm run assets`. Los IDs de puerto no cambian.
- Si falta una imagen, el chasis y las tomas se dibujan con rectángulos.

## 3. Cámara y controles

| Acción | Control |
| --- | --- |
| Subir / bajar por el rack | Rueda, flechas ↑ ↓ o botones ▲ ▼ (salta entre posiciones fijas) |
| Vista general / acercamiento | Botón «Zoom» o tecla `Z`; `-` general, `+` acercar |
| Cancelar selección | `Esc` o clic en espacio vacío |
| Retirar un cable | Clic derecho sobre su luz **o sobre un puerto cableado** |
| Información de un puerto | Pasar el cursor: equipo, puerto, tipo de cable, otro extremo, asiento |

- El zoom es siempre un **múltiplo entero** del arte. En ventanas pequeñas ambas vistas pueden coincidir y «Zoom» no cambia nada.
- Un cable con un extremo seleccionado se conserva al desplazarse o cambiar el zoom.
- **Reemplaza:** zoom libre 0.5–2, arrastre con botón derecho o central, desplazamiento libre y tecla `0`.

## 4. Estado visual

| Estado | Señal |
| --- | --- |
| Toma libre | Toma vacía del sprite |
| Origen seleccionado | Sprite `jack_selected` y aviso en pantalla |
| Destino compatible con el cable elegido | Recuadro verde claro |
| Toma cableada en la jaula | Sprite `jack_occupied` |
| Misma toma cableada del lado PC | Barra azul bajo la toma; detalle al pasar el cursor |
| Cable asentado | Línea continua y luz `light_on` en el centro del cable, o en el hueco libre más cercano si el centro tapa una toma, un enchufe o una etiqueta (`src/game/cableLight.ts`). El clic derecho sobre la luz sigue retirando el cable |
| Cable sin asentar | Línea discontinua y luz `light_off` |

La insignia con la inicial del tipo de cable (S/C/U) se quitó de la jaula; el tipo se lee al pasar el cursor. Los colores por tipo son desde el 28 nov 2026 los del arte: directo rojo, cruzado azul, consola celeste (decisión CABLE-COLOR).

## 5. Correcciones en el código compartido (`BaseLabScene`)

Afectan también a la vista de PC.

1. **Área de clic descentrada:** las zonas se creaban en `(x-16, y-16)` aunque Phaser las centra. Ahora se centran en el puerto (12 px en la jaula, 32 px en la vista de PC).
2. **Evento `resize`:** al cerrar una escena se quitaban todos los oyentes de `resize`; ahora solo el propio.
3. **Avisos y mensajes** pasan a una capa HTML sobre el canvas (`.lab-hud`) para que el zoom no los mueva ni agrande.
4. **Clic derecho:** el menú del navegador queda desactivado en ambas escenas.
5. **Redibujado:** durante una selección solo se redibuja la línea guía, y la escena ya no se construye dos veces al abrirse.
6. **Canvas sin tamaño:** el cálculo de desplazamiento tolera altura 0 (provocaba `RangeError` durante el desarrollo).

Otros: la línea discontinua de un cable sin asentar ahora se dibuja por segmentos en la jaula (los parámetros de guiones anteriores no tenían efecto). `npm run assets` vacía `public/assets/` antes de copiar.

## 6. Sin cambios y pendientes

- Reglas de cableado, inventario, 2 % de no asiento y detección de consola: sin cambios.
- Vista de PC: resuelta en la etapa 4 (`12_VISTA_PC_ARTE_ETAPA4.md`).
- Enchufes por color de cable: hechos (`jack_occupied_*`, `pc_nic_occupied_*`). El inspector 568A/568B (etapa 5) y la aprobación de Gabriel siguen pendientes.
- Los sprites son borradores; se retocan en `docs/art/hardware/final/` y se aplican con `npm run assets`. Si se mueve una toma, actualizar `ports.json`.
- Permiso del dueño para arte basado en fotos del laboratorio: pendiente.

## 7. Pruebas

- Automáticas: `tests/cageLayout.test.ts` (24 puertos, nombres F/G, áreas de clic sin solaparse, equipos sin solaparse, zoom entero, recorrido completo) y `tests/assets.test.ts`.
- Manuales: ver `docs/ESTADO.md`, entrada del 28 nov 2026.
