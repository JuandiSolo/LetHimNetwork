import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CABLE_ART, CABLE_COLORS } from '../src/game/cableColors';
import { ASSETS } from '../src/assets/manifest.generated';

const css = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8');

describe('cable colours', () => {
  it('gives every cable type its own colour', () => {
    expect(new Set(Object.values(CABLE_COLORS)).size).toBe(3);
  });

  it('shows the same colour in the inventory', () => {
    const swatches = { straight: 'straight', crossover: 'crossover', usbEthernet: 'usb' } as const;
    for (const [type, name] of Object.entries(swatches)) {
      const rule = css.split(`.cable-preview.${name} {`)[1].split('}')[0];
      expect(rule, type).toContain(CABLE_COLORS[type as keyof typeof CABLE_COLORS]);
    }
  });

  it('has a plug and an icon for every cable type', () => {
    for (const suffix of Object.values(CABLE_ART)) {
      for (const key of [`hardware/jack_occupied_${suffix}`, `hardware/pc_nic_occupied_${suffix}`, `ui/cable_icon_${suffix}`]) {
        expect(Object.keys(ASSETS), key).toContain(key);
      }
    }
  });
});
