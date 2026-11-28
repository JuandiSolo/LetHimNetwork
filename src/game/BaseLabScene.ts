/**
 * BaseLabScene - Shared logic for CageScene and PcScene.
 * All cable interaction logic lives here, single source of truth.
 * Click-to-connect (two clicks) + per-face port state (DESK/RACK).
 */

import Phaser from 'phaser';
import { gameStore, dispatch } from '@app/store';
import {
  checkConnection,
  remainingCables,
  kindOf,
  canConnect,
  getJackStatus,
  viewOfPort,
  portKey,
  sameTermination
} from '@core/cables';
import { panelLetterOf } from '@core/scenario';
import type { Cable, CableType, PhysicalAssignment, PortId, JackStatus, PatchFace } from '@core/types';
import { preloadAssets } from './assets';

// Phaser 4 type aliases - using any to avoid namespace issues
type PhaserPointer = any;

export interface PortInfo {
  deviceId: string;      // logical role: 'PC-1', 'PP-1', 'SW', 'R1', 'R2', 'R3'
  portName: string;      // 'NIC', 'USB', 'Console', 'G0/0', 'E1', '1'...
  portType: 'ethernet' | 'usb' | 'console' | 'patch';
  x: number;
  y: number;
  hit?: number;          // Side of the square click area, centred on the port
}

const DEFAULT_HIT = 32;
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

  protected addDeviceBox(x: number, y: number, w: number, h: number, label: string, color = 0x2a2a4a) {
    const g = this.add.graphics();
    g.fillStyle(color, 1);
    g.fillRoundedRect(x, y, w, h, 8);
    g.lineStyle(2, 0x3a3a5a, 1);
    g.strokeRoundedRect(x, y, w, h, 8);

    this.add.text(x + w / 2, y + 16, label, {
      fontFamily: 'monospace',
      fontSize: '14px',
      fontWeight: 'bold',
      color: '#eaeaea',
    }).setOrigin(0.5);
  }

  protected addStaticText(x: number, y: number, text: string, style: any = {}, depth = 1) {
    return this.add.text(x, y, text, {
      fontFamily: 'monospace',
      fontSize: '10px',
      color: '#888',
      ...style,
    }).setOrigin(0.5).setDepth(depth);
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
    const currentView = this.getCurrentView();

    const cables = this.state.cables;
    for (const cable of cables) {
      if (!cable.endA || !cable.endB) continue;

      // Only draw cables visible in THIS view
      const cableView = viewOfPort(cable.endA); // both ends same view
      if (cableView !== currentView) continue;

      const startKey = portKey(cable.endA);
      const endKey = portKey(cable.endB);
      const start = this.ports.get(startKey);
      const end = this.ports.get(endKey);
      if (!start || !end) continue;

      const color = parseInt(cable.color.replace('#', ''), 16);
      if (cable.seated) {
        g.lineStyle(3, color, 1);
      } else {
        g.lineStyle(2, color, 0.5, 1, [5, 5]); // dashed line for unseated
      }

      this.drawBezier(g, start.x, start.y, end.x, end.y);

      // LED indicator at midpoint
      const cx = (start.x + end.x) / 2;
      const cy = Math.min(start.y, end.y) - 40;
      g.fillStyle(cable.seated ? 0x00ff00 : 0xff0000, 1);
      g.fillCircle(cx, cy, 6);

      // Cable label at midpoint
      const labelX = (start.x + end.x) / 2;
      const labelY = cy - 8;
      const txt = this.add.text(labelX, labelY, cable.type.charAt(0).toUpperCase(), {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#fff',
        backgroundColor: cable.color + 'AA',
        padding: { x: 4, y: 1 },
      }).setOrigin(0.5).setDepth(6);
      this.portTexts.set(`cable-label-${cable.id}`, txt);
    }
  }

  protected drawPorts() {
    if (!this.portGraphics) return;
    const pg = this.portGraphics;
    const currentView = this.getCurrentView();

    for (const [key, port] of this.ports.entries()) {
      const status = getJackStatus(this.state.cables, this.portInfoToPortId(port), currentView);
      const baseColor = this.getPortColor(port);

      // Determine visual state
      let lineColor: number;
      let fillColor: number;
      let fillAlpha: number;
      let lineWidth = 2;
      let radius = 10;

      if (status.here) {
        // Connected in THIS view - solid green, filled
        lineColor = 0x00ff00;
        fillColor = 0x00ff00;
        fillAlpha = 0.3;
        lineWidth = 3;
      } else if (status.opposite) {
        // Connected in OTHER view - cyan border, pulse hint
        lineColor = 0x00ffff;
        fillColor = 0x00ffff;
        fillAlpha = 0.15;
        lineWidth = 3;
      } else {
        // Free
        lineColor = baseColor;
        fillColor = baseColor;
        fillAlpha = 0.1;
      }

      pg.lineStyle(lineWidth, lineColor, 1);
      pg.fillStyle(fillColor, fillAlpha);
      pg.strokeCircle(port.x, port.y, radius);
      pg.fillCircle(port.x, port.y, radius - 4);

      // Status text for opposite-side connection
      if (status.opposite) {
        const other = status.opposite.otherEnd;
        const otherLabel = `${other.deviceId.logicalRole}:${other.portName}`;
        const viewLabel = currentView === 'cage' ? 'JAULA' : 'PC';
        const txt = this.add.text(port.x, port.y + 22, `🔗 ${viewLabel}: ${otherLabel}`, {
          fontFamily: 'monospace',
          fontSize: '9px',
          color: '#00ffff',
          backgroundColor: '#000000AA',
          padding: { x: 4, y: 1 },
        }).setOrigin(0.5).setDepth(3);
        this.portTexts.set(`opposite-${key}`, txt);
      }

      // Port name label (always)
      const nameTxt = this.add.text(port.x, port.y - 18, port.portName, {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#888',
      }).setOrigin(0.5).setDepth(2);
      this.portTexts.set(`name-${key}`, nameTxt);

      // Highlight compatible targets during connection mode
      if (this.connectionMode && this.isCompatibleTarget(this.connectionMode.start, port)) {
        pg.lineStyle(2, 0x00ffff, 0.8);
        pg.strokeCircle(port.x, port.y, radius + 4);
      }
    }

    // Highlight selected origin port
    if (this.connectionMode) {
      const start = this.connectionMode.start;
      pg.lineStyle(3, 0x00ffff, 1);
      pg.strokeCircle(start.x, start.y, 16);

      this.showHint('Selecciona el segundo extremo · Esc cancela');
    }
  }

  protected drawConnectionPreview() {
    if (!this.connectionMode || !this.dragGraphics || !this.cameras?.main) return;
    const g = this.dragGraphics;
    g.clear();
    // Convert cursor to world coordinates for preview line
    const camera = this.cameras.main;
    const worldPoint = camera.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
    // Dashed line from origin to cursor
    g.lineStyle(2, 0x00ffff, 0.5, 1, [8, 8]);
    this.drawBezier(g, this.connectionMode.start.x, this.connectionMode.start.y,
                    worldPoint.x, worldPoint.y);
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
        color: this.getCableColor(this.state.selectedCable),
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

  protected getCableColor(type: CableType): string {
    switch (type) {
      case 'straight': return '#00d9a5';
      case 'crossover': return '#ffaa00';
      case 'usbEthernet': return '#00ffff';
      default: return '#ffffff';
    }
  }

  protected getPortColor(p: PortInfo): number {
    switch (p.portType) {
      case 'ethernet': return 0x00d9a5;
      case 'usb': return 0x00ffff;
      case 'console': return 0xffaa00;
      case 'patch': return 0x8888ff;
      default: return 0xffffff;
    }
  }

  protected drawBezier(g: any, x1: number, y1: number, x2: number, y2: number) {
    const cx = (x1 + x2) / 2;
    const cy = Math.min(y1, y2) - 40;
    g.beginPath();
    g.moveTo(x1, y1);
    const segments = 20;
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      const x = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2;
      const y = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
      g.lineTo(x, y);
    }
    g.strokePath();
  }

  /** Point where the link light is drawn and right-click removes the cable. */
  protected cableMidpoint(a: { x: number; y: number }, b: { x: number; y: number }) {
    return { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 40 };
  }

  protected cableHitRadius() {
    return 15;
  }

  protected findCableAt(screenX: number, screenY: number): Cable | null {
    if (!this.cameras?.main) return null;
    const cables = this.state.cables;
    const currentView = this.getCurrentView();

    // Convert screen coordinates to world coordinates (handles camera zoom/pan)
    const camera = this.cameras.main;
    const worldPoint = camera.getWorldPoint(screenX, screenY);
    const worldX = worldPoint.x;
    const worldY = worldPoint.y;

    for (const cable of cables) {
      if (!cable.endA || !cable.endB) continue;
      // Only check cables visible in this view
      if (viewOfPort(cable.endA) !== currentView) continue;

      const startKey = portKey(cable.endA);
      const endKey = portKey(cable.endB);
      const start = this.ports.get(startKey);
      const end = this.ports.get(endKey);
      if (!start || !end) continue;

      const mid = this.cableMidpoint(start, end);
      if (Math.hypot(worldX - mid.x, worldY - mid.y) < this.cableHitRadius()) return cable;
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

  protected addHudButton(label: string, title: string, onClick: () => void) {
    if (!this.hudButtons) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.addEventListener('click', () => { onClick(); button.blur(); });
    this.hudButtons.appendChild(button);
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