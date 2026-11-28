import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { themeVariables } from '../src/ui/theme';

const css = readFileSync(resolve(__dirname, '../src/ui/screens.css'), 'utf8');

describe('screen theme', () => {
  it('defines every image variable the screen styles use', () => {
    const vars = themeVariables();
    const used = [...css.matchAll(/var\((--(?:ns|bg)-[\w-]+)\)/g)].map(m => m[1]);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter(name => !(name in vars))).toEqual([]);
  });

  it('keeps every screen rule scoped away from the lab', () => {
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@media[^{]*\{/g, '')
      .split('{')
      .slice(0, -1)
      .map(chunk => chunk.split('}').pop()!.trim());
    const unscoped = selectors.flatMap(s => s.split(',\n')).filter(s => !s.trim().startsWith('.screen'));
    expect(unscoped).toEqual([]);
  });
});
