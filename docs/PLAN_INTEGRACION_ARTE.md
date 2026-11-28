# Art integration plan (proposal, 2026-11-27)

Based on `main` after the 10-commit pull (H1 click-to-connect, H2 button CLI) and the art in `docs/art/`.
Written from the code only. **Progress (2026-11-28):** stages 0–4 are done locally on `art-integration`
(see `docs/ESTADO.md`); issues 1–5 and 7 are resolved. Details: `docs/specs/10_JAULA_ARTE_ETAPA3.md` and
`docs/specs/11_PANTALLAS_ARTE_ETAPA2.md` and
`docs/specs/12_VISTA_PC_ARTE_ETAPA4.md`.
The table below describes the code before that work.

## What exists

| Area | Today |
| --- | --- |
| Logic (`src/core`) | Addresses, cable rules, desk/rack jack faces, console detection, button CLI. No ping/RIP, notebook or grading screen yet |
| Screens (`src/ui`) | X/Y form, topology, quiz, cable inventory, lab bar, PC and router terminals. All CSS, no images |
| Cage / PC (`src/game`) | Rectangles, circles and text. Cage is a 1600×1000 world with free zoom; PC view stretches to the window |
| Assets in the game | None. No `public/` folder, no loader |

## Where art and code disagree

| # | Issue | Proposal |
| --- | --- | --- |
| 1 | Art is 320×180 pixel art; scenes use `Scale.RESIZE` and zoom in 1.1 steps | Whole-number camera zoom only |
| 2 | Full-size rack (2 panels, switch, 3 routers) is taller than 180 px | One 320 px wide world, about 360 tall, with 2–3 snapping scroll positions. Cables stay continuous and a pending connection survives scrolling |
| 3 | Jacks are 12 px apart; click zones are 32 px (`BaseLabScene.addPort`, `getPortAtPosition`) | Per-port hit box from `ports.json`. The zone also looks offset by 16 px (Phaser zones are centred): check in the browser |
| 4 | Switch art has 48 ports; code draws 24, and the switch pool has both sizes | Generate a 24-port variant and pick by `PHYSICAL_SWITCH_POOL.ports`, or decide on one size |
| 5 | Patch art ids are 1–24; code uses `A1`… | Manifest adds the letter |
| 6 | Cable colour is set by type, which gives the answer away; specs ask for a distinct colour per cable and inspection of the connectors | Change colouring, add the 568A/568B inspector. Behaviour change: confirm with Gabriel |
| 7 | `vite.config.ts` uses base `/LetHimNetwork/` | Load through `import.meta.env.BASE_URL` |
| 8 | A push to `main` deploys to Pages | One branch per stage; merge only after it works locally |

## Stages

Each stage leaves the game playable. Keep the current drawing as fallback when an image is missing.

| Stage | Work | Main files | Done when |
| --- | --- | --- | --- |
| 0. Baseline | `npm ci`, tests, build, play through once. Commit art on a branch, without the real-life photos until checked for people | — | Known starting state, art backed up |
| 1. Pipeline | Script copies chosen art to `public/assets/` (`final/` wins over `out/`); manifest with sizes, ports, nine-slice insets; Phaser preload; `image-rendering: pixelated` | `scripts/`, `src/assets/manifest.ts`, `PhaserGame.tsx` | One sprite shows locally and in a production build |
| 2. Screens | Menu background, cook, characters; button/panel/input/answer frames via CSS `border-image`; pixel font with ñ and accents | `XYForm`, `TopologySelector`, `Quiz`, `ToolsView`, `styles.css` | Home to lab entry looks themed; forms still work by keyboard |
| 3. Cage | Rack, panels, switch, routers (2900/2800), jack states, lights, labels; scroll and hit boxes (issues 1–5) | `CageScene`, `BaseLabScene` | All network and console cables can be connected and removed |
| 4. PC view | Desk background, desk panel, NIC/USB strip, screen opens terminal | `PcScene` | PC-1 and PC-2 cabling and console path work |
| 5. Cables | Plug sprites tinted per cable, wire-order inspector (issue 6) | `BaseLabScene`, small React overlay | Player can tell straight from crossover |
| 6. Terminal | Style PC, router and PuTTY windows; desktop icons. Keep real text and buttons | `PcTerminalView`, `RouterTerminal`, `styles.css` | CLI flow unchanged |
| 7. Polish | Title, cursor, remaining icons, deployed URL check | — | Full run on the published page |

Ping packets, route marks and score art wait for the ping and grading logic (H3, H7).

Audit of missing art and UI components, with the plan for step 4.5 and stages 6–7:
`docs/PLAN_ASSETS_FALTANTES.md`.

## If time runs short

0 → 1 → 3 → 2 → 4. The cage is the core of the demo; stages 5–7 can follow.

## Working with the programmer

`BaseLabScene`, `CageScene` and `styles.css` changed heavily in the last pull. Agree who edits them before stage 3.
Art integration should not change `src/core`, except where issue 4 or 6 is approved.

## Open decisions

~~Switch size~~ (24, 2026-11-28) · Router 7 series · straight/crossover colours · ~~game title~~ (Let Me Network, 2026-11-28) · cable colouring (issue 6) ·
owner permission for art based on lab photos.
