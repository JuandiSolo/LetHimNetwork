/**
 * PcScene - PC desk view for LAB phase: monitor, the PC's NIC and USB, and its patch panel.
 * Clicking the monitor opens the terminal. Cable rules and drawing live in BaseLabScene.
 */

import { BaseLabScene, JACK_SIZE, PLUM } from './BaseLabScene';
import { addSprite } from './assets';
import {
  buildDeskPorts,
  pcZoom,
  PC_BOTTOM_ROOM,
  PC_HEIGHT,
  PC_PANEL,
  PC_SCREEN,
  PC_STRIP,
  PC_WIDTH,
  type DeskPort,
} from './pcLayout';
import { dispatch } from '@app/store';
import { panelLetterOf } from '@core/scenario';
import type { PcId } from '@core/types';

// Phaser 4 type aliases - using any to avoid namespace issues
type PhaserPointer = any;

// Colours from docs/art/palette.hex
const WALL = 0xfff8e7;
const WALL_LOW = 0xf2e3c9;
const DESK = 0xe8bd86;
const SCREEN_BLUE = 0x2c5599;
const METAL = 0xb8b4bc;

/** Where the wall changes colour and the desk starts in the background art. */
const WALL_LOW_Y = 71;
const DESK_Y = 112;
const MARGIN = 2000;

export class PcScene extends BaseLabScene {
  private shownPc: PcId | null = null;
  /** A half-made connection stays on the desk where it was started. */
  private pendingByPc: Partial<Record<PcId, BaseLabScene['connectionMode']>> = {};

  constructor() {
    super('PcScene');
  }

  update() {
    if (this.state.activePc !== this.shownPc) this.dirty = true;
    super.update();
  }

  protected getCurrentView(): 'cage' | 'pc' {
    return 'pc';
  }

  /**
   * Cables run above the panel and drop straight into the lower jack, so they do not
   * cover the neighbouring jacks.
   */
  protected sagPoint(a: { x: number; y: number }, b: { x: number; y: number }) {
    if (Math.abs(a.y - b.y) < JACK_SIZE) return super.sagPoint(a, b);
    return { x: a.y > b.y ? a.x : b.x, y: (a.y + b.y) / 2 - 6 };
  }

  protected buildStaticLayout() {
    const pa = this.state.physicalAssignment;
    if (!pa) return;
    const pc = this.state.activePc;

    if (this.shownPc && this.shownPc !== pc) {
      this.pendingByPc[this.shownPc] = this.connectionMode;
      this.connectionMode = this.pendingByPc[pc] ?? null;
    }
    this.shownPc = pc;

    const camera = this.cameras.main;
    const zoom = pcZoom(this.scale.width, this.scale.height);
    camera.setZoom(zoom);
    camera.setRoundPixels(true);
    camera.centerOn(PC_WIDTH / 2, PC_HEIGHT / 2 + PC_BOTTOM_ROOM / 2 / zoom);

    this.drawDesk();
    const letter = panelLetterOf(pc, pa);
    this.addLabel(PC_WIDTH / 2, 15, `${pc} · PARRILLA ${letter}`, 8, false);
    this.drawScreen(pc);

    for (const port of buildDeskPorts(pc, letter)) this.drawPort(port);
  }

  private drawDesk() {
    // Wall and desk colours continue past the art on wider or taller windows
    const back = this.add.graphics().setDepth(-6);
    for (const [color, from, to] of [
      [WALL, -MARGIN, WALL_LOW_Y],
      [WALL_LOW, WALL_LOW_Y, DESK_Y],
      [DESK, DESK_Y, MARGIN],
    ]) {
      back.fillStyle(color, 1);
      back.fillRect(-MARGIN, from, PC_WIDTH + 2 * MARGIN, to - from);
    }
    addSprite(this, 'backgrounds/pc_desk', 0, 0)?.setOrigin(0, 0).setDepth(-5);

    for (const [key, area] of [
      ['hardware/pc_port_strip', PC_STRIP],
      ['hardware/patch_panel_desk', PC_PANEL],
    ] as const) {
      const sprite = addSprite(this, key, area.x, area.y);
      if (sprite) {
        sprite.setOrigin(0, 0).setDepth(0);
      } else {
        // Fallback when the image is missing
        const g = this.add.graphics();
        g.fillStyle(METAL, 1);
        g.fillRect(area.x, area.y, area.w, area.h);
      }
    }
  }

  private drawScreen(pc: PcId) {
    const { x, y, w, h } = PC_SCREEN;
    if (!this.textures.exists('backgrounds/pc_desk')) {
      this.add.graphics().fillStyle(SCREEN_BLUE, 1).fillRect(x, y, w, h);
    }
    this.addLabel(x + w / 2, y + h / 2 - 8, pc, 10, true);
    this.addLabel(x + w / 2, y + h / 2 + 8, 'Clic para abrir terminal', 6, true);

    const zone = this.add.zone(x + w / 2, y + h / 2, w, h);
    zone.setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (pointer: PhaserPointer) => {
      if (pointer.leftButtonDown()) dispatch.openTerminal();
    });
  }

  private drawPort(port: DeskPort) {
    const kind = port.portType === 'usb' ? 'usb' : port.portType === 'ethernet' ? 'nic' : null;
    this.addPort({
      deviceId: port.deviceId,
      portName: port.portName,
      portType: port.portType,
      x: port.x,
      y: port.y,
      hit: 12,
      sprites: kind
        ? { selected: `hardware/pc_${kind}_selected`, occupied: `hardware/pc_${kind}_occupied` }
        : undefined,
    });
    if (!this.textures.exists('hardware/patch_panel_desk')) {
      this.add.graphics().fillStyle(PLUM, 1).fillRect(port.x - 5, port.y - 5, 10, 10);
    }
    // Tags stay readable above the cables
    this.addLabel(port.label.x, port.label.y, port.label.text, 4, false).setDepth(5.5);
  }
}
