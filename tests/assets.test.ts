import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ASSETS, HARDWARE_PORTS, NINE_SLICE } from '../src/assets/manifest.generated';

const assets: Record<string, { file: string; w: number; h: number }> = ASSETS;

describe('asset manifest', () => {
  it('every listed file exists in public/', () => {
    const missing = Object.values(assets).filter(a => !existsSync(resolve(__dirname, '../public', a.file)));
    expect(missing).toEqual([]);
  });

  it('every hardware port lies inside its image', () => {
    for (const [name, { ports }] of Object.entries(HARDWARE_PORTS)) {
      const image = assets[`hardware/${name}`];
      expect(image, name).toBeDefined();
      for (const p of ports) {
        expect(p.x >= 0 && p.x < image.w && p.y >= 0 && p.y < image.h, `${name} ${p.id}`).toBe(true);
      }
    }
  });

  it('port ids are unique per image', () => {
    for (const [name, { ports }] of Object.entries(HARDWARE_PORTS)) {
      expect(new Set(ports.map(p => p.id)).size, name).toBe(ports.length);
    }
  });

  it('every nine-slice entry has a UI image larger than its insets', () => {
    for (const [name, inset] of Object.entries(NINE_SLICE)) {
      const image = assets[`ui/${name}`];
      expect(image, name).toBeDefined();
      expect(inset.left + inset.right).toBeLessThan(image.w);
      expect(inset.top + inset.bottom).toBeLessThan(image.h);
    }
  });
});
