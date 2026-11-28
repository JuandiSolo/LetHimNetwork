/**
 * CageScene - Jaula/rack view for LAB phase.
 * Draws the rack with the pixel art sprites at a whole-number zoom.
 * Cable rules and click-to-connect live in BaseLabScene.
 */

import Phaser from 'phaser';
import { BaseLabScene, PLUM, TEXT_LIGHT } from './BaseLabScene';
import { addSprite } from './assets';
import { assetUrl, type AssetKey } from '../assets';
import {
  buildCageLayout,
  cageScrollStops,
  cageZooms,
  CAGE_JACK_SIZE,
  CAGE_WIDTH,
  type CageItem,
  type CageLayout,
} from './cageLayout';

// Colours from docs/art/palette.hex
const METAL = 0xb8b4bc;
const DARK_METAL = 0x4f4a5c;

const SCROLL_COOLDOWN_MS = 250;

export class CageScene extends BaseLabScene {
  private layout?: CageLayout;
  private overview = false;
  private zoomIcon?: HTMLImageElement;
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

    this.addHudButton('ui/icon_up', 'Subir (flecha arriba)', () => this.scrollRack(-1));
    this.addHudButton('ui/icon_down', 'Bajar (flecha abajo)', () => this.scrollRack(1));
    this.zoomIcon = this.addHudButton(
      this.zoomIconKey(), 'Vista general / acercar (Z)', () => this.setOverview(!this.overview));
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
    if (this.zoomIcon) this.zoomIcon.src = assetUrl(this.zoomIconKey());
    this.dirty = true; // Text is re-rendered for the new zoom
  }

  /** The icon shows what the button will do next. */
  private zoomIconKey(): AssetKey {
    return this.overview ? 'ui/icon_zoom_in' : 'ui/icon_zoom_out';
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
}
