# Missing art and UI components: audit and plan (proposal, 2026-11-28)

**Progress (2026-11-28):** step A is done (batch D scripted, 25 images, awaiting the asset owner's review).
The title is now **Let Me Network**. Step B (4.5) is done: lab bar and cage controls use the new art
(`docs/specs/13_BARRA_LAB_ARTE.md`); step C (6), the terminals, is done too
(`docs/specs/14_TERMINALES_ARTE_ETAPA6.md`). Favicon and cursors are not placed yet.

Checked on `art-integration` with the stage 4 changes: code read, asset references searched, lab views
and terminal opened in the dev server at 1280×800. Nothing was generated or changed in the game.

## 1. Where each screen stands

| Screen | Look today | Missing |
| --- | --- | --- |
| Home, topology, quiz, inventory | Themed (stage 2) | Title logo (by hand), favicon placement |
| Cage and PC canvas | Pixel art (stages 3–4) | — |
| Lab top bar (views, cables) | Flat navy and green web buttons | Bar, tabs, cable buttons, icons |
| Cage hints, port info, zoom/scroll buttons | Plain boxes and text arrows | Tooltip frames, arrow and zoom icons |
| PC terminal (IP panel, commands) | Flat navy | Window frames, command buttons, icons |
| Router terminal | Flat navy | Same, plus mode badges |
| Ping destination list | Covers the whole width, flat | Dialog frame, list rows |
| Confirm dialog, "connection interrupted" | CSS only (not seen on screen) | Dialog frame, warning icon |
| PuTTY window | CSS only; cannot be reached (see §6) | Window frame |
| Notebook, deliver, score screen, ping animation | Not built (H3, H7) | See batch E |

## 2. Art that already exists but is not placed (no generation needed)

| Asset | Where it goes |
| --- | --- |
| `ui/button_*`, `ui/panel`, `ui/input_*` | Lab bar, terminal panels, IP fields |
| `ui/dialog_box` | Ping list, confirm and interrupted dialogs, cage hints |
| `ui/arrow_back`, `ui/arrow_next` | "← Jaula", "Ir a PCs →" |
| `ui/icon_close`, `icon_check`, `icon_cross` | Close and Salir buttons, state banners |
| `props/icon_terminal`, `icon_network`, `icon_device_manager` | Terminal button, PC desktop and window titles |
| `props/notebook_closed`, `backgrounds/notebook_open` | Notebook (H7) |
| `ui/topology_*`, `ui/slot_*` | Topology diagram and notebook (H4–H7) |
| `ui/ping_*`, `ui/route_passed`, `route_failed` | Ping animation and result (H3) |
| `hardware/wires_t568a/b`, `rj45_*` | Cable inspector (stage 5, colours undecided) |
| `props/cable_box`, `cable_bowl` | Optional decoration (inventory, loading) |
| `backgrounds/cage_room` | Optional: loaded but never drawn |

## 3. New art to make

All of batches D and E-1 can be **scripted** with the 35-colour palette, like `docs/art/ui/make_ui.py`.
This keeps them consistent and costs no PixelLab generations. Refine in `docs/art/ui/final/`.

### Batch D: lab and terminal chrome (needed now)

| Asset | Size (art px) | Notes |
| --- | --- | --- |
| `toolbar_frame` | 24×24 nine-slice | Dark wood or plum bar |
| `tab_normal`, `tab_active` | 24×16 nine-slice | PC 1 / PC 2 and selected cable |
| `key_normal`, `key_hover`, `key_pressed`, `key_disabled` | 24×16 nine-slice | Quiet buttons for dark terminal areas |
| `window_frame` | 32×32 nine-slice | Title bar included |
| `screen_frame` | 24×24 nine-slice | Dark inset for terminal output; text stays real text |
| `tooltip_frame`, `toast_warning` | 24×24 nine-slice | Hints, port info, errors |
| `icon_up`, `icon_down`, `icon_zoom_in`, `icon_zoom_out` | 16×16 | Cage controls |
| `icon_cage`, `icon_pc`, `icon_help`, `icon_warning` | 16×16 | Navigation, help, banners |
| `cable_icon_straight`, `_crossover`, `_usb` | 16×16 | Current lab colours; re-run if colours change |
| `favicon` | 32×32 | Router or cook's pot |
| `cursor_arrow`, `cursor_hand` | 16×16, exported ×2 | Optional |

About 24 small PNGs.

### Batch E: features not built yet (can wait)

| Asset | Size | How |
| --- | --- | --- |
| E-1 `stamp_passed`, `stamp_failed` | 48×48 | Script; no words in the image |
| E-1 `star_full`, `star_empty` | 24×24 | Script; only if the score screen uses stars (design decision) |
| E-1 `notebook_tab`, `notebook_tab_active` | 24×16 nine-slice | Script |
| E-2 `backgrounds/pc_wallpaper` | 320×180 | PixelLab draft, 1–2 generations; only if the PC gets a desktop view |
| E-2 `backgrounds/score_monitor` | 320×180 | PixelLab draft or reuse `screen_frame` |

Topology links and route lines: draw in code (SVG), no art.

### By hand (asset owner)

Title logo for "Let Me Network", character emotions, final touches on drafts.

## 4. PixelLab budget

`get_balance` on 2026-11-28: trial plan 0 of 40 left, $0 credits, daily bonus 10 (refills +5 a night, up to 20).
Batch D needs none. E-2 fits in the daily bonus.

## 5. Order of work

| Step | Work | Files | Done when |
| --- | --- | --- | --- |
| A | Script batch D (`docs/art/ui/make_chrome.py`), review contact sheet | `docs/art/ui/` | Approved by asset owner |
| B (4.5) | Lab bar and cage HUD use the frames and icons | `LabShell.tsx`, `BaseLabScene.ts`, `CageScene.ts`, new `src/ui/lab.css` | Same controls and shortcuts, no flat buttons |
| C (6) | Terminal windows, dialogs, ping list | `PcTerminalView.tsx`, `RouterTerminal.tsx`, new `src/ui/terminal.css` | CLI flow unchanged, text readable |
| D (7) | Favicon, cursor, optional decoration | `index.html`, `theme.ts` | Checked on the production preview |
| E | With H3/H7 logic | — | Placed when the screens exist |

Rules for B and C:

- Frames at 2 px per art pixel in the lab and terminal (menus use 3), so a button is 32 px high. Pass the
  scale per area in `theme.ts`.
- Terminal output and addresses keep the monospace font.
- Text, labels and keyboard focus stay in HTML; images carry no information on their own.

## 6. Code observations (not art, not changed)

- Router command output never reaches the log: `executeCliOption` returns `outputLines`, but the
  `EXEC_CLI_OPTION` case in `reducer.ts` does not append them to `session.output`. For the programmer.
- `erase startup-config` and `reload` are marked `requiresConfirm` in `cliMenu.ts`, but nothing found sets
  `pendingConfirm`, so by the code they run at once and the confirm dialog never appears. Seen in the
  browser: no dialog after erase (console link set by a developer shortcut).
- `PcTerminalView` always embeds the router terminal, so the PuTTY button and window are never rendered.
  The specs ask for PuTTY.
- The ping destination list spans the whole window and covers all panels.

## 7. Open decisions

~~Cable colours~~ (red, blue, light blue, 2026-11-28; pending Gabriel) · score presentation (stars or only the number) ·
whether the PC gets a desktop view before the terminal.
