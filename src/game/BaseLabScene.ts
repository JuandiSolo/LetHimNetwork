/**
 * BaseLabScene - Shared logic for CageScene and PcScene.
 * Cable interaction and cable/jack drawing live here, single source of truth.
 * Click-to-connect (two clicks) + per-face port state (DESK/RACK).
 */

import Phaser from 'phaser';
import { gameStore, dispatch } from '@app/store';
import {
  checkConnection,
  kindOf,
  canConnect,
  getJackStatus,
  viewOfPort,
  portKey,
  sameTermination
} from '@core/cables';
import type { Cable, CableType, PortId, PatchFace } from '@core/types';
import { addSprite, preloadAssets } from './assets';
import { CABLE_ART, CABLE_COLORS } from './cableColors';
import { lightSpot } from './cableLight';
import { assetUrl, type AssetKey } from '../assets';

// Phaser 4 type aliases - using any to avoid namespace issues
type PhaserPointer = any;

export interface PortInfo {
  deviceId: string;      // logical role: 'PC-1', 'PP-1', 'SW', 'R1', 'R2', 'R3'
  portName: string;      // 'NIC', 'USB', 'Console', 'G0/0', 'E1', '1'...
  portType: 'ethernet' | 'usb' | 'console' | 'patch';
  x: number;
  y: number;
  hit?: number;          // Side of the square click area, centred on the port
  /** State sprites drawn over the empty jack in the art. Network jack by default. */
  sprites?: { selected: AssetKey; occupied: AssetKey };
}

const DEFAULT_HIT = 32;
/** Size of a jack in art pixels. */
export const JACK_SIZE = 12;
const JACK_SPRITES = { selected: 'hardware/jack_selected', occupied: 'hardware/jack_occupied' } as const;
const LED_SCALE = 2;
const CABLE_HIT_RADIUS = 6;

// Colours from docs/art/palette.hex
export const PLUM = 0x3b2433;
const GREEN_LIGHT = 0xa8e0b8;
const BLUE_LIGHT = 0x8ccff0;
const YELLOW = 0xffd964;
export const TEXT_DARK = '#3b2433';
export const TEXT_LIGHT = '#fff8e7';
const toNumber = (colour: string) => parseInt(colour.replace('#', ''), 16);

const CABLE_NAMES: Record<CableType, string> = {
  straight: 'directo',
  crossover: 'cruzado',
  usbEthernet: 'USB-Eth',
};

export abstract class BaseLabScene extends Phaser.Scene {
  constructor(key: string) {
    super({ key });
  }

  protected dirty = true;
  protected dirtyDynamic = false; // Solo estado dinámico (cables, selección)
  protected ports = new Map<string, PortInfo>();    // key: 'PP-1:A2:RACK' -> PortInfo
  protected connectionMode: { start: PortInfo } | null = null;
  private unsub?: () => void;
  protected cableGraphics?: any;        // Reusable graphics for cables
  protected dragGraphics?: any;         // Reusable graphics for preview line (dashed during connectionMode)
  protected portGraphics?: any;         // Reusable graphics for port indicators
  protected portTexts = new Map<string, any>(); // Port labels + status texts
  protected staticLayoutBuilt = false;
  private hud?: HTMLDivElement;       // DOM overlay: unaffected by camera zoom
  private hudHint?: HTMLDivElement;
  private hudMessage?: HTMLDivElement;
  private hudInfo?: HTMLDivElement;
  private hudButtons?: HTMLDivElement;
  private messageTimer?: number;

  protected get state() { return gameStore.getState(); }

  protected abstract buildStaticLayout(): void;   // Called ONCE: devices, boxes, texts, zones
  protected abstract getCurrentView(): 'cage' | 'pc'; // 'cage' or 'pc'

  preload() {
    preloadAssets(this);
  }

  create() {
    this.unsub = gameStore.subscribe(() => { this.dirtyDynamic = true; });
    const onResize = () => { this.dirty = true; };
    this.scale.on('resize', onResize);
    const teardown = () => {
      this.unsub?.();
      this.scale.off('resize', onResize); // Only our listener, not other scenes'
      this.cancelConnectionMode(); // Clear any pending connection mode
      this.destroyHud();
      this.events.off('shutdown', teardown);
      this.events.off('destroy', teardown);
    };
    this.events.on('shutdown', teardown);
    this.events.on('destroy', teardown);
    this.createHud();
    this.setupInput();

    // Create reusable graphics objects ONCE
    this.cableGraphics = this.add.graphics();
    this.cableGraphics.setDepth(5); // Above devices
    this.dragGraphics = this.add.graphics();
    this.dragGraphics.setDepth(10); // Above cables
    this.portGraphics = this.add.graphics();
    this.portGraphics.setDepth(1); // Above device boxes

    // Build static layout once
    this.ports.clear();
    this.portTexts.clear();
    this.dirty = false;
    this.buildStaticLayout();
    this.staticLayoutBuilt = true;

    // Initial dynamic render
    this.renderDynamicState();
  }

  update() {
    // Rebuild static layout if needed (e.g., activePc changed in PcScene)
    if (this.dirty) {
      this.dirty = false;
      this.staticLayoutBuilt = false;
      this.ports.clear();
      this.portTexts.forEach(t => t.destroy());
      this.portTexts.clear();
      // Destroy all children except reusable graphics
      const toDestroy = this.children.list.filter((child: any) =>
        child !== this.cableGraphics && child !== this.dragGraphics && child !== this.portGraphics
      );
      toDestroy.forEach((child: any) => child.destroy());
      this.buildStaticLayout();
      this.staticLayoutBuilt = true;
      this.dirtyDynamic = true; // Also render dynamic state after rebuild
    }

    if (this.dirtyDynamic) {
      this.dirtyDynamic = false;
      this.renderDynamicState();
    } else if (this.connectionMode) {
      this.drawConnectionPreview(); // Only the preview line follows the cursor
    }
  }

  // ---- Static Layout (built once) ----

  protected addPort(p: PortInfo) {
    const key = this.portKeyFromPortInfo(p);
    this.ports.set(key, p);

    // Interactive zone for click
    const size = p.hit ?? DEFAULT_HIT;
    const zone = this.add.zone(p.x, p.y, size, size); // Zones are centred on x, y
    zone.setData('port', p);
    zone.setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => this.showInfo(this.describePort(p)));
    zone.on('pointerout', () => this.showInfo(''));
    zone.on('pointerdown', (pointer: PhaserPointer) => {
      if (pointer.leftButtonDown()) this.onPortClick(p, pointer);
    });
  }

  /** Text rendered at screen resolution so small labels stay sharp. */
  protected addLabel(x: number, y: number, text: string, size: number, onDark: boolean) {
    const zoom = this.cameras.main.zoom;
    return this.add.text(x, y, text, {
      fontFamily: 'monospace',
      fontSize: `${size * zoom}px`,
      fontStyle: 'bold',
      color: onDark ? TEXT_LIGHT : TEXT_DARK,
    }).setOrigin(0.5).setScale(1 / zoom).setDepth(2);
  }

  // ---- Dynamic Render (called on state changes) ----

  protected renderDynamicState() {
    if (!this.cableGraphics || !this.dragGraphics || !this.portGraphics) return;

    const renderStart = performance.now();

    const g = this.cableGraphics;
    const dg = this.dragGraphics;
    const pg = this.portGraphics;

    g.clear();
    dg.clear();
    pg.clear();

    // Clear old port texts (status labels)
    this.portTexts.forEach(t => t.destroy());
    this.portTexts.clear();

    this.showHint('');
    this.drawCables();
    this.drawPorts();
    this.drawConnectionPreview();

    // Performance measurement (exposed for console debugging)
    const renderTime = performance.now() - renderStart;
    (this as any).__lastRenderTime = renderTime;
    (this as any).__renderCount = ((this as any).__renderCount || 0) + 1;
  }

  protected drawCables() {
    if (!this.cableGraphics) return;
    const g = this.cableGraphics;

    for (const cable of this.state.cables) {
      const ends = this.cableEnds(cable);
      if (!ends) continue;
      const [start, end] = ends;
      const color = toNumber(cable.color);

      const points = this.cablePoints(start, end);
      // Unseated cables are drawn dashed, with the link light off
      for (let i = 0; i < points.length - 1; i++) {
        if (!cable.seated && i % 2 === 1) continue;
        g.lineStyle(3, PLUM, 1);
        g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
        g.lineStyle(1.5, color, 1);
        g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      }

      const spot = this.cableLightSpot(start, end);
      const key = cable.seated ? 'hardware/light_on' : 'hardware/light_off';
      const light = addSprite(this, key, spot.x, spot.y, LED_SCALE);
      if (light) this.portTexts.set(`light-${cable.id}`, light.setDepth(8));
    }
  }

  protected drawPorts() {
    if (!this.portGraphics) return;
    // Above the cables, so highlights are never hidden
    const g = this.portGraphics.setDepth(7);
    const view = this.getCurrentView();
    const origin = this.connectionMode?.start;

    for (const [key, port] of this.ports.entries()) {
      const status = getJackStatus(this.state.cables, this.portInfoToPortId(port), view);
      const left = port.x - JACK_SIZE / 2;
      const top = port.y - JACK_SIZE / 2;

      if (status.here) {
        const plug = addSprite(this, this.plugSprite(port, status.here.cableId), port.x, port.y);
        if (plug) this.portTexts.set(`plug-${key}`, plug.setDepth(6));
      }
      if (status.opposite) {
        // Same jack is cabled on the other side (desk or cage)
        g.fillStyle(PLUM, 1);
        g.fillRect(left + 2, top + 12, 8, 4);
        g.fillStyle(this.cableColor(status.opposite.cableId), 1);
        g.fillRect(left + 3, top + 13, 6, 2);
      }
      if (origin && this.isCompatibleTarget(origin, port)) {
        g.lineStyle(1, GREEN_LIGHT, 1);
        g.strokeRect(left + 0.5, top + 0.5, JACK_SIZE - 1, JACK_SIZE - 1);
      }
    }

    if (origin) {
      const marker = addSprite(this, (origin.sprites ?? JACK_SPRITES).selected, origin.x, origin.y);
      if (marker) {
        this.portTexts.set('selected', marker.setDepth(9));
      } else {
        g.lineStyle(2, YELLOW, 1);
        g.strokeRect(origin.x - 7, origin.y - 7, 14, 14);
      }
      this.showHint(`Selecciona el segundo extremo (desde ${origin.deviceId} ${origin.portName}) · Esc cancela`);
    }
  }

  protected drawConnectionPreview() {
    if (!this.dragGraphics || !this.cameras?.main) return;
    const g = this.dragGraphics;
    g.clear();
    if (!this.connectionMode) return;
    const cursor = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
    const points = this.cablePoints(this.connectionMode.start, cursor);
    g.lineStyle(1, toNumber(CABLE_COLORS[this.state.selectedCable]), 1);
    for (let i = 0; i < points.length - 1; i += 2) {
      g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
    }
  }

  private cableColor(cableId: string) {
    const cable = this.state.cables.find(c => c.id === cableId);
    return cable ? toNumber(cable.color) : BLUE_LIGHT;
  }

  /** The port's plug in the colour of its cable, or its plain plug if there is none. */
  private plugSprite(port: PortInfo, cableId: string): AssetKey {
    const base = (port.sprites ?? JACK_SPRITES).occupied;
    const cable = this.state.cables.find(c => c.id === cableId);
    const typed = cable ? `${base}_${CABLE_ART[cable.type]}` : base;
    return this.textures.exists(typed) ? (typed as AssetKey) : base;
  }

  /** Both ends of a cable drawn in this view, or null. */
  private cableEnds(cable: Cable): [PortInfo, PortInfo] | null {
    if (!cable.endA || !cable.endB || viewOfPort(cable.endA) !== this.getCurrentView()) return null;
    const start = this.ports.get(portKey(cable.endA));
    const end = this.ports.get(portKey(cable.endB));
    return start && end ? [start, end] : null;
  }

  /** Control point of a cable's curve. By default the cable hangs between its ends. */
  protected sagPoint(a: { x: number; y: number }, b: { x: number; y: number }) {
    const sag = Math.min(36, 10 + Math.hypot(b.x - a.x, b.y - a.y) * 0.12);
    return { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + sag };
  }

  private cablePoints(a: { x: number; y: number }, b: { x: number; y: number }) {
    const c = this.sagPoint(a, b);
    return Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const u = 1 - t;
      return {
        x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
      };
    });
  }

  // ---- Input Handling: Click-to-Connect ----

  private setupInput() {
    // Phaser removes these listeners itself when the scene shuts down
    this.input.mouse?.disableContextMenu();
    // ESC to cancel connection mode
    this.input.keyboard?.on('keydown-ESC', () => this.cancelConnectionMode());

    // Click on empty space to cancel
    this.input.on('pointerdown', (pointer: PhaserPointer) => {
      if (pointer.leftButtonDown() && this.connectionMode) {
        // Check if clicked on a port zone
        const hitPort = this.getPortAtPosition(pointer.x, pointer.y);
        if (!hitPort) {
          this.cancelConnectionMode();
        }
      }
    }, this);

    // Right-click on a cable's light or on a cabled port removes that cable
    this.input.on('pointerdown', (pointer: PhaserPointer) => {
      if (!pointer.rightButtonDown()) return;
      const port = this.getPortAtPosition(pointer.x, pointer.y);
      const here = port
        ? getJackStatus(this.state.cables, this.portInfoToPortId(port), this.getCurrentView()).here
        : null;
      const cableId = here?.cableId ?? this.findCableAt(pointer.x, pointer.y)?.id;
      if (cableId) {
        this.cancelConnectionMode(); // Ensure connection mode is cleared
        dispatch.removeCable(cableId);
        this.showMessage('Cable retirado: vuelve al inventario');
      }
    }, this);
  }

  protected onPortClick(port: PortInfo, _pointer: PhaserPointer) {
    const currentView = this.getCurrentView();
    const portId = this.portInfoToPortId(port);
    const status = getJackStatus(this.state.cables, portId, currentView);

    if (this.connectionMode) {
      // SECOND CLICK: try to connect
      if (sameTermination(portId, this.portInfoToPortId(this.connectionMode.start))) {
        this.cancelConnectionMode();
        return;
      }
      if (status.here) return this.showMessage('Puerto ocupado en esta vista');

      const res = canConnect(this.state.cables, {
        type: this.state.selectedCable,
        endA: this.portInfoToPortId(this.connectionMode.start),
        endB: portId,
      }, currentView);
      if (!res.ok) return this.showMessage(res.reason);

      // Build Cable object with correct face for PP
      const cable: Cable = {
        id: `cable-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: this.state.selectedCable,
        endA: this.portInfoToPortId(this.connectionMode.start),
        endB: portId,
        color: CABLE_COLORS[this.state.selectedCable],
        seated: Math.random() > 0.02, // 2% failure rate (TODO: resolve with spec §10)
      };
      dispatch.addCable(cable);
      this.cancelConnectionMode();
    } else {
      // FIRST CLICK: start connection mode
      if (status.here) return this.showMessage('Puerto ocupado en esta vista');
      this.connectionMode = { start: port };
      this.dirtyDynamic = true; // Trigger render for highlight
    }
  }

  protected cancelConnectionMode() {
    this.connectionMode = null;
    this.dirtyDynamic = true;
  }

  protected isCompatibleTarget(origin: PortInfo, target: PortInfo): boolean {
    if (sameTermination(this.portInfoToPortId(origin), this.portInfoToPortId(target))) return false;
    const currentView = this.getCurrentView();
    const res = canConnect(this.state.cables, {
      type: this.state.selectedCable,
      endA: this.portInfoToPortId(origin),
      endB: this.portInfoToPortId(target),
    }, currentView);
    return res.ok;
  }

  // ---- Port/PortId Conversion ----

  protected portInfoToPortId(p: PortInfo): PortId {
    const face = this.inferFace(p.deviceId);
    return {
      deviceId: {
        type: kindOf(p.deviceId) as any,
        logicalRole: p.deviceId,
        physicalLabel: this.getPhysicalLabel(p.deviceId),
      },
      portName: p.portName,
      face,
    };
  }

  /** Infers PatchFace from deviceId and current view */
  protected inferFace(deviceId: string): PatchFace | undefined {
    if (!deviceId.startsWith('PP-')) return undefined;
    return this.getCurrentView() === 'pc' ? 'DESK' : 'RACK';
  }

  protected getPhysicalLabel(deviceId: string): string {
    const pa = this.state.physicalAssignment;
    if (!pa) return deviceId;
    if (deviceId.startsWith('PC-')) return pa.pcRoles[deviceId as 'PC-1' | 'PC-2'];
    if (deviceId.startsWith('PP-')) return `PP-${deviceId.slice(3)}`;
    if (deviceId === 'SW') return pa.switchIds[0];
    if (deviceId.startsWith('R')) return pa.routerRoles[deviceId as 'R1' | 'R2' | 'R3'];
    return deviceId;
  }

  /** Where the link light sits, and where right-click removes the cable. */
  private cableLightSpot(a: { x: number; y: number }, b: { x: number; y: number }) {
    return lightSpot(this.cablePoints(a, b), [...this.ports.values()]);
  }

  protected findCableAt(screenX: number, screenY: number): Cable | null {
    if (!this.cameras?.main) return null;
    const cables = this.state.cables;

    // Convert screen coordinates to world coordinates (handles camera zoom/pan)
    const camera = this.cameras.main;
    const worldPoint = camera.getWorldPoint(screenX, screenY);
    const worldX = worldPoint.x;
    const worldY = worldPoint.y;

    for (const cable of cables) {
      const ends = this.cableEnds(cable);
      if (!ends) continue;
      const spot = this.cableLightSpot(...ends);
      if (Math.hypot(worldX - spot.x, worldY - spot.y) < CABLE_HIT_RADIUS) return cable;
    }
    return null;
  }

  protected getPortAtPosition(screenX: number, screenY: number): PortInfo | null {
    if (!this.cameras?.main) return null;
    // Convert screen coordinates to world coordinates (handles camera zoom/pan)
    const camera = this.cameras.main;
    const worldPoint = camera.getWorldPoint(screenX, screenY);
    const worldX = worldPoint.x;
    const worldY = worldPoint.y;

    for (const port of this.ports.values()) {
      const half = (port.hit ?? DEFAULT_HIT) / 2;
      if (Math.abs(worldX - port.x) <= half && Math.abs(worldY - port.y) <= half) return port;
    }
    return null;
  }

  // ---- HUD (DOM overlay over the canvas) ----

  private createHud() {
    const parent = this.game.canvas.parentElement;
    if (!parent) return;
    const make = (className: string, into: HTMLElement) => {
      const el = document.createElement('div');
      el.className = className;
      into.appendChild(el);
      return el;
    };
    this.hud = make('lab-hud', parent);
    this.hudHint = make('lab-hud-hint', this.hud);
    this.hudMessage = make('lab-hud-message', this.hud);
    this.hudMessage.setAttribute('role', 'status');
    this.hudInfo = make('lab-hud-info', this.hud);
    this.hudButtons = make('lab-hud-buttons', this.hud);
  }

  private destroyHud() {
    window.clearTimeout(this.messageTimer);
    this.hud?.remove();
    this.hud = undefined;
  }

  /** Icon-only control; the title is its accessible name. Returns the icon so it can change. */
  protected addHudButton(icon: AssetKey, title: string, onClick: () => void) {
    if (!this.hudButtons) return;
    const button = document.createElement('button');
    button.type = 'button';
    const image = button.appendChild(document.createElement('img'));
    image.src = assetUrl(icon);
    image.alt = '';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.addEventListener('click', () => { onClick(); button.blur(); });
    this.hudButtons.appendChild(button);
    return image;
  }

  protected showHint(msg: string) {
    if (this.hudHint) this.hudHint.textContent = msg;
  }

  protected showInfo(msg: string) {
    if (this.hudInfo) this.hudInfo.textContent = msg;
  }

  protected showMessage(msg: string) {
    if (!this.hudMessage) return;
    this.hudMessage.textContent = msg;
    window.clearTimeout(this.messageTimer);
    this.messageTimer = window.setTimeout(() => {
      if (this.hudMessage) this.hudMessage.textContent = '';
    }, 2000);
  }

  /** Text shown while the pointer is over a port. */
  protected describePort(p: PortInfo): string {
    const view = this.getCurrentView();
    const status = getJackStatus(this.state.cables, this.portInfoToPortId(p), view);
    const name = (id: PortId) => `${id.deviceId.logicalRole} ${id.portName}`;
    const parts = [`${p.deviceId} ${p.portName}`];
    if (status.here) {
      const seated = status.here.seated ? '' : ' (sin asentar)';
      const type = this.state.cables.find(c => c.id === status.here!.cableId)?.type;
      const cable = type ? `cable ${CABLE_NAMES[type]} ` : '';
      parts.push(`${cable}hacia ${name(status.here.otherEnd)}${seated} · clic derecho lo retira`);
    }
    if (status.opposite) {
      parts.push(`${view === 'cage' ? 'lado PC' : 'lado jaula'}: ${name(status.opposite.otherEnd)}`);
    }
    return parts.join(' · ');
  }

  /** Exposed for console debugging: prints render performance stats */
  public debugRenderStats(): void {
    const count = (this as any).__renderCount || 0;
    const last = (this as any).__lastRenderTime || 0;
    const children = this.children.list.length;
    const ports = this.ports.size;
    const portTexts = this.portTexts.size;
    console.log(`[${this.scene.key}] renders: ${count}, last: ${last.toFixed(2)}ms, children: ${children}, ports: ${ports}, portTexts: ${portTexts}`);
  }

  // Helper to create port key from PortInfo (includes face based on current view)
  protected portKeyFromPortInfo(p: PortInfo): string {
    let face = '';
    if (p.deviceId.startsWith('PP-')) {
      face = this.getCurrentView() === 'pc' ? ':DESK' : ':RACK';
    }
    return `${p.deviceId}:${p.portName}${face}`;
  }
}