/**
 * CageScene - Jaula/rack view for LAB phase.
 * Draws the rack with the pixel art sprites at a whole-number zoom.
 * Cable rules and click-to-connect live in BaseLabScene.
 */

import Phaser from 'phaser';
import { BaseLabScene, type PortInfo } from './BaseLabScene';
import { addSprite } from './assets';
import {
  buildCageLayout,
  cageScrollStops,
  cageZooms,
  CAGE_JACK_SIZE,
  CAGE_WIDTH,
  type CageItem,
  type CageLayout,
} from './cageLayout';
import { getJackStatus, portKey, viewOfPort } from '@core/cables';
import type { Cable } from '@core/types';

// Colours from docs/art/palette.hex
const PLUM = 0x3b2433;
const METAL = 0xb8b4bc;
const DARK_METAL = 0x4f4a5c;
const GREEN_LIGHT = 0xa8e0b8;
const BLUE_LIGHT = 0x8ccff0;
const YELLOW = 0xffd964;
const TEXT_DARK = '#3b2433';
const TEXT_LIGHT = '#fff8e7';

const LED_SCALE = 2;
const SCROLL_COOLDOWN_MS = 250;

export class CageScene extends BaseLabScene {
  private layout?: CageLayout;
  private overview = false;
  private stop = 0;
  private lastScrollAt = 0;

  constructor() {
    super('CageScene');
  }

  create() {
    super.create();

    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      if (Math.abs(dy) < 4 || this.time.now - this.lastScrollAt < SCROLL_COOLDOWN_MS) return;
      this.lastScrollAt = this.time.now;
      this.scrollRack(Math.sign(dy));
    });

    const keys = this.input.keyboard;
    keys?.on('keydown-UP', () => this.scrollRack(-1));
    keys?.on('keydown-DOWN', () => this.scrollRack(1));
    keys?.on('keydown-Z', () => this.setOverview(!this.overview));
    keys?.on('keydown-PLUS', () => this.setOverview(false));
    keys?.on('keydown-MINUS', () => this.setOverview(true));

    this.addHudButton('▲', 'Subir (flecha arriba)', () => this.scrollRack(-1));
    this.addHudButton('▼', 'Bajar (flecha abajo)', () => this.scrollRack(1));
    this.addHudButton('Zoom', 'Vista general / acercar (Z)', () => this.setOverview(!this.overview));
  }

  protected getCurrentView(): 'cage' | 'pc' {
    return 'cage';
  }

  // ---- Camera ----

  private scrollRack(direction: number) {
    this.stop += direction;
    this.placeCamera();
  }

  private setOverview(overview: boolean) {
    if (overview === this.overview) return;
    this.overview = overview;
    this.dirty = true; // Text is re-rendered for the new zoom
  }

  private applyZoom() {
    if (!this.layout) return;
    const zooms = cageZooms(this.scale.width, this.scale.height, this.layout.height);
    this.cameras.main.setZoom(this.overview ? zooms.overview : zooms.closeUp);
    this.cameras.main.setRoundPixels(true);
    this.placeCamera();
  }

  private placeCamera() {
    if (!this.layout) return;
    const camera = this.cameras.main;
    const stops = cageScrollStops(this.scale.height / camera.zoom, this.layout.height);
    this.stop = Phaser.Math.Clamp(this.stop, 0, stops.length - 1);
    camera.centerOn(CAGE_WIDTH / 2, stops[this.stop]);
  }

  // ---- Static layout ----

  protected buildStaticLayout() {
    const pa = this.state.physicalAssignment;
    if (!pa) return;

    this.layout = buildCageLayout(pa);
    this.applyZoom();
    this.drawRackFrame(this.layout.height);

    for (const item of this.layout.items) {
      this.drawItem(item);
      for (const port of item.ports) {
        this.addPort({
          deviceId: port.deviceId,
          portName: port.portName,
          portType: port.portType,
          x: port.x,
          y: port.y,
          hit: CAGE_JACK_SIZE,
        });
        const tag = this.addLabel(port.label.x, port.label.y, port.label.text, 4, port.label.onDark);
        if (port.label.plate) tag.setBackgroundColor(TEXT_LIGHT);
      }
      if (item.name) this.addLabel(item.name.x, item.name.y, item.name.text, 5, item.name.onDark);
    }
  }

  private drawRackFrame(height: number) {
    for (let y = 0; y < height; y += 180) {
      addSprite(this, 'hardware/rack_frame', 0, y)?.setOrigin(0, 0).setDepth(-5);
    }
    const back = this.add.graphics().setDepth(-6);
    back.fillStyle(PLUM, 1);
    back.fillRect(0, 0, CAGE_WIDTH, height);
  }

  private drawItem(item: CageItem) {
    const sprite = addSprite(this, `hardware/${item.image}`, item.x, item.y);
    if (sprite) {
      sprite.setOrigin(0, 0).setDepth(0);
      return;
    }
    // Fallback when the image is missing: plain chassis and jacks
    const g = this.add.graphics();
    g.fillStyle(item.image.startsWith('router_2800') || item.image === 'switch_24' ? DARK_METAL : METAL, 1);
    g.fillRect(item.x, item.y, item.w, item.h);
    g.fillStyle(PLUM, 1);
    for (const p of item.ports) g.fillRect(p.x - 5, p.y - 5, 10, 10);
  }

  /** Text rendered at screen resolution so small labels stay sharp. */
  private addLabel(x: number, y: number, text: string, size: number, onDark: boolean) {
    const zoom = this.cameras.main.zoom;
    return this.add.text(x, y, text, {
      fontFamily: 'monospace',
      fontSize: `${size * zoom}px`,
      fontStyle: 'bold',
      color: onDark ? TEXT_LIGHT : TEXT_DARK,
    }).setOrigin(0.5).setScale(1 / zoom).setDepth(2);
  }

  // ---- Dynamic state ----

  protected drawCables() {
    if (!this.cableGraphics) return;
    const g = this.cableGraphics;

    for (const cable of this.state.cables) {
      const ends = this.cableEnds(cable);
      if (!ends) continue;
      const [start, end] = ends;
      const color = parseInt(cable.color.replace('#', ''), 16);

      const points = this.cablePoints(start, end);
      // Unseated cables are drawn dashed, with the link light off
      for (let i = 0; i < points.length - 1; i++) {
        if (!cable.seated && i % 2 === 1) continue;
        g.lineStyle(3, PLUM, 1);
        g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
        g.lineStyle(1.5, color, 1);
        g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      }

      const mid = this.cableMidpoint(start, end);
      const key = cable.seated ? 'hardware/light_on' : 'hardware/light_off';
      const light = addSprite(this, key, mid.x, mid.y, LED_SCALE);
      if (light) this.portTexts.set(`light-${cable.id}`, light.setDepth(8));
    }
  }

  protected drawPorts() {
    if (!this.portGraphics) return;
    // Above the cables, so highlights are never hidden
    const g = this.portGraphics.setDepth(7);
    const origin = this.connectionMode?.start;

    for (const [key, port] of this.ports.entries()) {
      const status = getJackStatus(this.state.cables, this.portInfoToPortId(port), 'cage');
      const left = port.x - CAGE_JACK_SIZE / 2;
      const top = port.y - CAGE_JACK_SIZE / 2;

      if (status.here) {
        const plug = addSprite(this, 'hardware/jack_occupied', port.x, port.y);
        if (plug) this.portTexts.set(`plug-${key}`, plug.setDepth(6));
      }
      if (status.opposite) {
        // Same jack is cabled on the desk side
        g.fillStyle(PLUM, 1);
        g.fillRect(left + 2, top + 12, 8, 4);
        g.fillStyle(BLUE_LIGHT, 1);
        g.fillRect(left + 3, top + 13, 6, 2);
      }
      if (origin && this.isCompatibleTarget(origin, port)) {
        g.lineStyle(1, GREEN_LIGHT, 1);
        g.strokeRect(left + 0.5, top + 0.5, CAGE_JACK_SIZE - 1, CAGE_JACK_SIZE - 1);
      }
    }

    if (origin) {
      const marker = addSprite(this, 'hardware/jack_selected', origin.x, origin.y);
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
    if (!this.dragGraphics) return;
    const g = this.dragGraphics;
    g.clear();
    if (!this.connectionMode) return;
    const cursor = this.cameras.main.getWorldPoint(this.input.activePointer.x, this.input.activePointer.y);
    const points = this.cablePoints(this.connectionMode.start, cursor);
    g.lineStyle(1, BLUE_LIGHT, 1);
    for (let i = 0; i < points.length - 1; i += 2) {
      g.lineBetween(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
    }
  }

  /** Both ends of a cable drawn in this view, or null. */
  private cableEnds(cable: Cable): [PortInfo, PortInfo] | null {
    if (!cable.endA || !cable.endB || viewOfPort(cable.endA) !== 'cage') return null;
    const start = this.ports.get(portKey(cable.endA));
    const end = this.ports.get(portKey(cable.endB));
    return start && end ? [start, end] : null;
  }

  /** Control point of the hanging curve between two jacks. */
  private sagPoint(a: { x: number; y: number }, b: { x: number; y: number }) {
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

  /** Where the link light sits, and where right-click removes the cable. */
  protected cableMidpoint(a: { x: number; y: number }, b: { x: number; y: number }) {
    const c = this.sagPoint(a, b);
    return { x: (a.x + 2 * c.x + b.x) / 4, y: (a.y + 2 * c.y + b.y) / 4 };
  }

  protected cableHitRadius() {
    return 6;
  }
}
