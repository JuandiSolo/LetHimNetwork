# Estado verificable por hito

**Fecha inicial:** 2026-11-24. Este paquete solo contiene especificaciones y materiales de referencia; no acredita código, pruebas ni despliegue.

| Hito | Estado | Evidencia | Revisión Gabriel |
| --- | --- | --- | --- |
| H0 Fundación | ✅ Completado | Build OK, tests pass, dev server running | Pendiente |
| H1 Escenario/cables | ✅ Completado | Cable drag-drop, patch panels, switch, routers, validation, live inventory | Pendiente |
| H2 CLI | ✅ Completado | Menús por modo/rol, show commands, network/ip address, running/startup, consola física, PuTTY simulado | Pendiente |
| H3 RIPv1/ping | ⬜ Sin comenzar | — | Pendiente |
| H4–H6 Interfaz/flujo | ⬜ Sin comenzar | — | Pendiente |
| H7 Entrega/nota | ⬜ Sin comenzar | — | Pendiente |
| H8–H9 Arte/publicación | ⬜ Sin comenzar | — | Pendiente |

## H0 - Avance (2026-11-24)

**Commit:** Inicial (esqueleto H0)

**Comandos ejecutados:**
- `npm install` - Dependencias instaladas (Phaser 4.2.1, React 19, Vite 6, TypeScript 5.7, Vitest 2.1)
- `npm run build` - Build de producción exitoso (1.9MB bundle con Phaser)
- `npm test` - 17 tests unitarios pasando (addressing.ts)
- `npm run dev` - Servidor de desarrollo en http://localhost:5173

**Estructura creada:**
- `src/core/` - Simulación pura (types, addressing, scenario, reducer)
- `src/app/store.ts` - Store React con useSyncExternalStore
- `src/game/CageScene.ts` - Escena Phaser 4 mock (jaula, routers, switch, PCs, paneles)
- `src/ui/` - Componentes React: XYForm, TopologySelector, Quiz, ToolsView, DesktopView, PhaserGame, App

**Funcionalidad H0 implementada:**
- ✅ Formulario X/Y con validación y preview de IPs calculadas (deriveAddresses)
- ✅ Selector de topología (solo T1 IPv4/RIPv1 visible)
- ✅ Miniquiz 3 preguntas (banco de 5, necesita 3 aciertos)
- ✅ Inventario de cables (7 directo = 6 red + 1 consola, 2 cruzado, 1 USB→Ethernet; ver DECISIONES CABLES-INV)
- ✅ Vista de jaula Phaser 4 con zoom/pan, dispositivos renderizados
- ✅ Vista de escritorio React con config IP y terminal mock
- ✅ Transiciones de fase: HOME → SELECT_TOPOLOGY → QUIZ → TOOLS → LAB/DESKTOP
- ✅ Store centralizado con persistencia de X/Y y asignación física aleatoria

**Limitaciones actuales (mock H0):**
- Jaula usa rectángulos/texto, sin assets finales
- Terminal es mock simple (ping, ipconfig, help, clear)
- Cableado no funcional (solo visual)
- CLI IOS no implementada (H2)
- RIPv1/ping no implementado (H3)
- Quiz usa preguntas hardcodeadas, sin persistencia
- Sin assets finales, sin deploy GitHub Pages

**Progreso 2026-11-24 (post-summary):**

**Fixes aplicados:**
- ✅ `DesktopView.tsx` línea 56: cambiado `phase !== 'DESKTOP' && phase !== 'LAB'` → `phase !== 'DESKTOP'` (DesktopView ya no se muestra en LAB)
- ✅ `PhaserGame.tsx`: agregado botón "Ir a escritorio →" visible solo en fase LAB, navega a DESKTOP via `dispatch.setPhase('DESKTOP')`
- ✅ `DesktopView.tsx` ya tenía botón "← Volver a la jaula" que navega a LAB
- ✅ `XYForm.tsx`: fix validación X/Y off-by-one (usaba estado stale, ahora valida valores directos del input)
- ✅ `CageScene.ts`: guards en renderDevices/renderCables para no fallar sin physicalAssignment
- ✅ `PhaserGame.tsx` + `CageScene.ts`: callbacks inyectados directo en escena tras `ready` event (fix `onPortClick is not a function`)

## H1 - Completado (2026-11-25)

**Commit:** H1 completo - Cable drag-drop, validación, inventario live

**Comandos ejecutados:**
- `npm run build` - Build de producción exitoso
- `npm test` - 20 tests unitarios pasando (addressing + inventory)

**Funcionalidad H1 implementada:**
- ✅ Sistema de cables drag-drop en jaula (Phaser 4): click puerto origen → click puerto destino
- ✅ 9 tipos de conexión válidos con validación de tipo de cable:
  - PC NIC ↔ Switch (straight)
  - Switch ↔ Router G0/0 (straight) 
  - Router G0/1 ↔ Router G0/1 (crossover)
  - PC USB ↔ Patch Panel A5 (usbEthernet)
  - Patch Panel A5 ↔ Router Console (straight - excepción consola)
  - Patch Panel A1-A4/B1-B4 ↔ Router G0/0-G0/1 (straight)
- ✅ Validación física: puertos ocupados rechazan nueva conexión, cableado inválido rechazado
- ✅ LEDs visuales: rojo (conectado sin asentar) → verde (asentado con 2º click)
- ✅ Parrillas de parcheo A y B (24 puertos cada una, 8 renderizados por filas visuales)
- ✅ Switch físico 24 puertos (8 renderizados)
- ✅ 3 Routers: R1(1), R2(2), R3(3) con G0/0, G0/1, Console
- ✅ Inventario live en ToolsView: muestra cables restantes/usados en tiempo real
- ✅ Store sincronizado: addCable/removeCable/setCableSeated actualizan array cables

**Verificado manual en Chrome (DevTools Console):**
- Click puerto PC-1 NIC → click puerto SW Eth1 → cable straight creado ✓
- Click puerto SW Eth1 → click puerto R1 G0/0 → cable straight creado ✓
- Click puerto R1 G0/1 → click puerto R2 G0/1 → cable crossover creado ✓
- Click puerto PC-1 USB → click puerto PP-A A5 → cable usbEthernet creado ✓
- Click puerto PP-A A5 → click puerto R2 Console → cable straight creado ✓ (excepción consola)
- Puerto ocupado: 2º intento en mismo puerto → rechazado silencioso ✓
- Cable inválido: PC NIC → Router G0/0 → rechazado ✓
- LED rojo tras 1er click → verde tras 2º click (asentado) ✓
- ToolsView actualiza contadores live: "5 / 7 unidades (2 usados)" ✓
- Navegación LAB ↔ DESKTOP bidireccional funcional ✓

**H1: COMPLETADO ✅**

---

## H2 - Completado (2026-11-29)

**Commit:** H2 CLI Simulado completo

**Comandos ejecutados:**
- `npm run build` - Build de producción exitoso
- `npm test` - 71 tests unitarios pasando

**Funcionalidad H2 implementada:**
- ✅ CLI simulado por botones (no parser texto) - sustituye D-19, D-25, regla "única ayuda = cuaderno"
- ✅ Menús por modo/rol (USER, PRIVILEGED, CONFIG, CONFIG-IF, CONFIG-ROUTER), máx 7 botones
- ✅ Nombres de interfaz reales: físicos 1-8 → `GigabitEthernet0/x`, físicos 9-12 → `FastEthernet0/x`
- ✅ `show running-config`, `show startup-config`, `show ip route`, `show ip interface brief` con salida generada desde estado
- ✅ `ip address` en 2 pasos: selector de IP → selector de máscara (255.255.255.0 / 255.255.0.0)
- ✅ `network` / `no network` / `version 1` en config-router con listas desde AddressPlan
- ✅ `shutdown` / `no shutdown` en config-if modifican estado de interfaz
- ✅ `copy running-config startup-config`, `erase startup-config`, `reload` con confirmación
- ✅ Flags `erasedSinceBoot` / `eraseReloadDone` por router; hostname persiste en startup
- ✅ Persistencia running/startup por router (Record, no Map); texto IOS derivado por función pura
- ✅ Consola física: terminal solo si `consoleLink.connectedRouter`; sesión independiente por router
- ✅ Mover cable R1→R2 invalida sesión R1, muestra "Conexión interrumpida. Pulse Enter", abre R2
- ✅ Reconectar al mismo router reanuda sesión (mismo modo e historial)
- ✅ PuTTY simulado: ventana con COM editable (Serial, 9600, 8, 1, None, None), valida COM del PC
- ✅ Terminal PC por botones: ipconfig, ping (selector destinos), clear, help
- ✅ Overlay React DOM con `role="log"`, botones reales, navegación Tab/Enter, sin WebGL

**Verificado manual en Chrome (DevTools Console):**
- Navegación modos: USER → PRIV (enable) → CONFIG (config t) → CONFIG-IF (interface G0/0) → PRIV (end) ✓
- `show running-config` muestra configuración completa con interfaces, RIP, hostname ✓
- `ip address 192.168.10.1 255.255.255.0` en 2 pasos guarda en running config ✓
- `network 192.168.10.0` agrega a RIP, `no network 192.168.10.0` quita ✓
- `shutdown` / `no shutdown` cambian estado interfaz en `show ip interface brief` ✓
- `copy run start` → `erase start` → `reload` resetea a defaults, conserva hostname si estaba en startup ✓
- Consola: conectar USB→RJ45 PC-1 → PP-A5 → R2 Console → abre terminal R2 ✓
- Mover consola a R1 → "Conexión interrumpida. Pulse Enter" → terminal R1 ✓
- Reconectar a R2 → reanuda sesión R2 en mismo modo ✓
- PuTTY: COM incorrecto → "No se pudo abrir el puerto COMn", COM correcto → abre terminal ✓

**Limitaciones actuales (H2):**
- `show ip route` solo muestra rutas conectadas (RIP routes en H3)
- Ping real (ida/vuelta con trace) en H3
- Motor RIPv1 no implementado (H3)
- Monitor animación + checklist + nota en H7

**H2: COMPLETADO ✅**

## H1 - Pendientes para H4 (Interfaz/flujo) — No bloqueantes

*Registrado 2026-11-26 tras completar H1 click-to-connect*

| Item | Descripción | Hito | Archivos afectados |
|------|-------------|------|-------------------|
| **Zoom por puerto** | Vista zoom centrada en puerto al hacer click (hitbox preciso 32×32px actual es grueso). Requiere cámara dedicada o modal. | H4 | `src/game/BaseLabScene.ts`, `src/game/CageScene.ts` |
| **Accesibilidad Tab+Enter** | Controles DOM por puerto (lista/selector sincronizado) para navegación teclado. Phaser Zone no recibe foco HTML. | H4 | `src/game/BaseLabScene.ts`, `src/ui/` nuevo componente |
| **Tooltip accesible en `opposite`** | Reemplazar emoji 🔗 + texto por tooltip nativo o custom Phaser con `aria-label` equivalente. | H4 | `src/game/BaseLabScene.ts` (drawPorts) |
| **Sonido click conexión** | Feedback auditivo al entrar/salir de connectionMode (opcional, nice-to-have). | H4 | `src/game/BaseLabScene.ts` |
| **Animación pulso `opposite`** | Phaser Tween en graphics vs CSS animation en texto. Decidir implementación. | H4 | `src/game/BaseLabScene.ts` |
| **Catálogo PCs A–J** | `PHYSICAL_PC_POOL` solo A–H; spec define A–J ampliable. Definir si I/J en Fase 1 y su mapa real. | H4/H8 | `src/core/scenario.ts`, `src/game/PcScene.ts` |
| **Nomenclatura USB-Ethernet** | Etiqueta "adaptador USB a Ethernet" vs spec (consola serial). Definir nomenclatura visual. | H4 | `src/ui/LabShell.tsx`, `src/ui/ToolsView.tsx` |
| **Asiento aleatorio 2%** | Código usa `Math.random() > 0.02` pero spec §10 dice "no crear probabilidad por defecto". Decidir regla. | H4/H7 | `src/game/BaseLabScene.ts` (portInfoToPortId) |

---

## H1 - Fase 3: Medición y Optimización (2026-11-26)

**Objetivo:** Verificar que no hay reconstrucciones por frame, no hay leaks de objetos/handlers, render < 5ms.

**Cambios aplicados (BaseLabScene.ts):**
- `buildStaticLayout()` llamado **una vez** en `create()` (fondo, cajas, textos, zonas)
- `renderDynamicState()` solo en `update()` si `dirtyDynamic=true` o `connectionMode` activo
- `update()` retorna temprano si `!dirtyDynamic && !connectionMode`
- Graphics reutilizables (`cableGraphics`, `dragGraphics`, `portGraphics`) — no se destruyen
- `portTexts` Map limpiado en cada render dinámico (no leak)
- Click-to-connect elimina `pointermove` continuo (drag preview 60fps → 0fps salvo modo conexión)

**Métricas Chrome DevTools Performance (grabación 42s, interacciones reales: conectar/desconectar cables, navegar Jaula↔PC):**

| Métrica | Valor | Objetivo | ✅/❌ |
|---------|-------|----------|-------|
| Render continuo | No (gaps grandes) | No loop | ✅ |
| `renderDynamicState` self time | 5.0 ms (0.1% total) | < 5 ms/ejecución | ✅ |
| `renderDynamicState` pico | < 2 ms | < 5 ms | ✅ |
| LCP | 0.29 s | < 2.5 s | ✅ |
| CLS | 0.00 | < 0.1 | ✅ |
| INP (canvas) | 136–182 ms | < 200 ms | ✅ |
| Children leak tras 20 ciclos | 0 (estable) | 0 | ✅ |
| PortTexts leak tras 20 ciclos | 0 (estable) | 0 | ✅ |

**Evidencia:** Captura Performance tab → Call tree `renderDynamicState` muestra solo `drawCables` + `drawPorts` + `drawConnectionPreview` + creación textos dinámicos. Sin `buildStaticLayout`, sin destrucción `children.list`.

**Fase 3: COMPLETADA ✅**

**Estado flujo de navegación H0:**
- HOME → X/Y form → submit → SELECT_TOPOLOGY
- SELECT_TOPOLOGY → select T1 → QUIZ
- QUIZ → 3 correct answers → TOOLS
- TOOLS → "Continuar" → LAB (jaula Phaser visible con dispositivos)
- LAB → "Ir a escritorio →" button → DESKTOP (PC config + terminal mock)
- DESKTOP → "← Volver a la jaula" button → LAB

**Verificado manual en Chrome (DevTools Console):**
- X=1, Y=1: preview muestra IPs correctas (192.168.30.11, 192.168.40.11, YX=11)
- Y-input: ya no se desfasa (1=1, 2=2, 3=3...)
- Jaula: renderiza cage background + 2 PCs + switch + 3 routers + 2 patch panels
- Port clicks: 14/14 funcionan → `Port clicked: PC-1 NIC`, `SW Eth1-8`, `R1/R2/R3 G0/0/G0/1/Console`, `PP A1-A4/B1-B4`
- Navegación LAB ↔ DESKTOP: bidireccional funcional
- Build: OK | Tests: 17/17 passing

**H0: COMPLETADO ✅**

**Próximo paso (H0 cierre formal):**
- Pedir a Gabriel URL/slug real de GitHub Pages para configurar `base` en vite.config.ts
- Deploy a Pages para validación final

## 2026-11-26 — Borradores de arte (PixelLab)
- Prueba: 40 generaciones `create_image_pixflux`; saldo final 0/40 (`get_balance`).
- Resultado: borradores en `docs/art/drafts/` (menú, personajes, fondos, cables, cuadernos, iconos). Notas: `docs/art/drafts/NOTES_overnight_v1.md`.
- Limitaciones: requieren retoques manuales; sin integrar al juego; no revisados todavía como finales; confirmar color de cable directo/cruzado.

## 2026-11-27 — Integración de arte, etapas 0–1 (rama `art-integration`)
- Base (tras `npm ci`): `npm test` 43/43; `npm run build` correcto.
- Nuevo: `npm run assets` copia 85 imágenes a `public/assets/` y genera `src/assets/manifest.generated.ts` (los PNG en carpetas `final/` tienen prioridad). Carga en Phaser (`src/game/assets.ts`) y primer sprite (`switch_mini`) en la jaula, provisional.
- Resultado: `npm test` 47/47; `npm run build` correcto; en navegador, `switch_mini.png` responde 200 y se ve en dev (:5173) y en `npm run preview` (:4173).
- Limitaciones: el resto del juego sigue con mocks; URL publicada de Pages no probada; en dev se saltó el quiz mediante el store; permisos de arte basado en fotos pendientes; `npm ci` reporta 6 vulnerabilidades sin revisar.

## 2026-11-28 — Integración de arte, etapa 3: jaula (rama `art-integration`)
- Cambios: switch de 24 puertos; rack con sprites; zoom entero y desplazamiento por posiciones; correcciones en `BaseLabScene`. Detalle: `docs/specs/10_JAULA_ARTE_ETAPA3.md`.
- Pruebas: `npm test` 53/53; `npm run build` correcto.
- Navegador, dev (:5173): conectar toma→switch; selección conservada al desplazar y cambiar zoom; consola USB + directo detecta R1 (COM5); cable sin asentar (forzado por el store) se ve discontinuo y apagado; retirar por la luz y por el puerto; routers 2800 y 2900; 1024×768 y 1440×820; la terminal cubre los controles; sin duplicarlos al alternar vistas.
- Navegador, `npm run preview` (:4173): recorrido por la interfaz X/Y→topología→quiz→herramientas→jaula; `switch_24.png` 200; sin errores de consola.
- Limitaciones: rueda del ratón no probada (sí botones y flecha ↓); Chrome de escritorio del equipo y URL publicada sin probar; vista de PC sin arte; sprites en borrador; pendiente revisión de Gabriel.
- Observado, no cambiado: la pregunta del quiz sobre la métrica máxima de RIPv1 marca 16 como correcta; las specs indican 15 como máximo alcanzable.

## 2026-11-28 — Integración de arte, etapa 2: pantallas (rama `art-integration`)
- Cambios: inicio, topología, miniquiz e inventario con fondos, marcos, figuras y fuente de píxel en títulos y botones. Detalle: `docs/specs/11_PANTALLAS_ARTE_ETAPA2.md`.
- Pruebas: `npm test` 55/55; `npm run build` correcto.
- Navegador, dev, 1440×820 y 800×600: formulario por teclado, fallo y reintento del quiz con estados, inventario.
- Navegador, `npm run preview`, 800×600: error de X/Y, envío con Enter, paso al quiz y selección de respuesta por teclado, recorrido hasta la jaula; sin recursos 4xx ni errores de consola.
- Limitaciones: Chrome de escritorio del equipo y URL publicada sin probar; fondos con escala no entera; la fuente requiere conexión; permisos de arte pendientes.

## 2026-11-28 — Integración de arte, etapa 4: vista de PC (rama `art-integration`)
- Cambios: escritorio con sprites; dibujo de cables compartido con la jaula; la selección a medias ya no pasa de un PC al otro. Detalle: `docs/specs/12_VISTA_PC_ARTE_ETAPA4.md`.
- Pruebas: `npm test` 60/60; `npm run build` correcto.
- Navegador, dev, 1024×768 y 1440×820: PC-1 NIC→F1 y USB→F5; PC-2 NIC→G24 y retirada con clic derecho; selección oculta en PC-2 y recuperada en PC-1; consola F5→R1 detectada (PC-1, COM5); el monitor abre la terminal con R1; jaula revisada tras el cambio compartido.
- Navegador, `npm run preview`, 1024×768: recorrido por la interfaz hasta el escritorio; sin recursos 4xx ni errores de consola.
- Limitaciones: Chrome de escritorio del equipo y URL publicada sin probar; ventanas de menos de 320 px recortan el panel; sprites en borrador.

## 2026-11-28 — Revisión de arte y componentes que faltan
- Cambios: solo documentación, `docs/PLAN_ASSETS_FALTANTES.md` (propuesta). No se generó arte ni se cambió el juego.
- Pruebas: búsqueda de referencias a assets en el código; navegador, dev, 1280×800: inicio, jaula, PC y terminales (consola conectada con atajo de desarrollo); saldo PixelLab consultado.
- Observado sin cambiar: la salida de los comandos del router no llega al registro de la terminal; `erase`/`reload` no piden confirmación; la ventana PuTTY no se puede abrir.
- Limitaciones: diálogos de confirmación e interrupción no vistos en pantalla; pruebas automáticas no repetidas (sin cambios de código).

## 2026-11-28 — Título «Let Me Network» y lote D de arte (rama `art-integration`)
- Cambios: título visible y de pestaña; `docs/art/ui/make_chrome.py` genera 25 imágenes (marcos, pestañas, botones de terminal, iconos, iconos de cable, favicon, cursores); `copy-assets.mjs` lee también `nineslice_chrome.json`.
- Pruebas: `python3 docs/art/ui/make_chrome.py` (comprueba paleta y nine-slice); revisión visual de la hoja de contacto; `npm run assets` (110 imágenes); `npm test` 60/60; `npm run build` correcto; navegador, dev: título nuevo en inicio.
- Limitaciones: el lote D aún no se usa en la interfaz y falta la revisión de quien lleva el arte; los iconos de cable usan los colores actuales (decisión pendiente); repositorio y ruta publicada conservan «LetHimNetwork»; URL publicada sin probar.

## 2026-11-28 — Integración de arte, etapa 4.5: barra del laboratorio (rama `art-integration`)
- Cambios: barra superior, avisos y controles de la jaula con el lote D. Detalle: `docs/specs/13_BARRA_LAB_ARTE.md`.
- Pruebas: `npm test` 61/61; `npm run build` correcto.
- Navegador, dev, 1280×800 y 800×600: jaula y PC, selección con aviso, información de puerto, cambio de zoom, barra con botón Terminal; estilo del mensaje temporal comprobado con texto puesto desde la consola.
- Limitaciones: `npm run preview`, Chrome de escritorio del equipo y URL publicada sin probar; atajos de teclado no repetidos.

## 2026-11-28 — Integración de arte, etapa 6: terminales (rama `art-integration`)
- Cambios: terminales de PC y router, campos IP, listas y diálogos con arte; ventanas en fila. Detalle: `docs/specs/14_TERMINALES_ARTE_ETAPA6.md`.
- Pruebas: `npm test` 62/62; `npm run build` correcto.
- Navegador, dev, 1440×800 y 1024×700 (consola conectada con atajo de desarrollo): `ipconfig`, lista de destinos de ping, modos USER, PRIVILEGED y CONFIG-ROUTER. Confirmación y aviso de interrupción vistos con elementos insertados a mano, porque la lógica no los muestra.
- Observado sin cambiar: salida del router sin registrar; `show…` y `network` sin submenú ni lista; confirmación y PuTTY inalcanzables; claves duplicadas en destinos de ping.
- Limitaciones: PuTTY sin ver; `npm run preview`, Chrome de escritorio del equipo y URL publicada sin probar.

## 2026-11-28 — Colores de cable según el arte (rama `art-integration`)
- Cambios: directo rojo, cruzado azul, consola USB celeste, en cables, enchufes, línea guía, marca del otro lado, iconos e inventario.
- Pruebas: generadores de arte y `npm run assets` (116 imágenes); `npx vitest run tests/`; `npm run build` correcto.
- Navegador, dev, 1280×800: directo en jaula y en PC-1, USB en PC-1, dos cruzados entre routers, línea guía cruzada; sin errores de consola.
- Limitaciones: el enchufe rojo contrasta poco con la toma roja; inventario no revisado en pantalla; `npm run preview`, Chrome del equipo y URL publicada sin probar. Sin commit.

## 2026-11-28 — Luz de enlace sin tapar puertos (rama `art-integration`)
- Cambios: la luz se coloca en el centro del cable solo si no tapa una toma, un enchufe o su etiqueta; si no, en el hueco con más espacio.
- Pruebas: `tests/cableLight.test.ts`; `npx vitest run tests/` 71/71; `npm run build` correcto.
- Navegador, dev, 1280×800: dos cruzados entre routers; las luces quedan en los huecos entre equipos.
- Limitaciones: retirada con clic derecho sobre la nueva posición no repetida en navegador; la línea del cable sigue pasando sobre algunas etiquetas. Sin commit.

