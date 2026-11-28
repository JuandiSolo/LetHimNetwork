/**
 * LabShell - Main LAB phase UI shell.
 * Handles navigation (CAGE/PC/TERMINAL), cable selector, and terminal overlay.
 */

import { useEffect, useState } from 'react';
import { useGameStore, useCables, dispatch } from '@app/store';
import { remainingCables } from '@core/cables';
import type { CableType, PcId, RouterId } from '@core/types';
import { PhaserGame } from './PhaserGame';
import { PcTerminalView } from './PcTerminalView';
import { Sprite } from './ScreenArt';
import type { AssetKey } from '../assets';

const CABLES: { type: CableType; label: string; key: string; icon: AssetKey }[] = [
  { type: 'straight', label: 'Directo', key: '1', icon: 'ui/cable_icon_straight' },
  { type: 'crossover', label: 'Cruzado', key: '2', icon: 'ui/cable_icon_crossover' },
  { type: 'usbEthernet', label: 'USB-Eth', key: '3', icon: 'ui/cable_icon_usb' },
];

export function LabShell() {
  const phase = useGameStore(s => s.phase);
  const view = useGameStore(s => s.labView);
  const activePc = useGameStore(s => s.activePc);
  const selected = useGameStore(s => s.selectedCable);
  const cables = useCables();
  const consoleLink = useGameStore(s => s.consoleLink);
  const sessions = useGameStore(s => s.sessions);
  const [lines, setLines] = useState<Record<PcId, string[]>>({ 'PC-1': [], 'PC-2': [] });

  // Keyboard shortcuts 1/2/3 for cable selection (only in CAGE/PC views)
  useEffect(() => {
    if (phase !== 'LAB' || view === 'TERMINAL') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const c = CABLES.find(c => c.key === e.key);
      if (c) dispatch.selectCable(c.type);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, view]);

  if (phase !== 'LAB') return null;
  const left = remainingCables(cables);

  // Find connected router for terminal button
  const connectedRouter = consoleLink?.connectedRouter as RouterId | undefined;
  const hasActiveSession = connectedRouter && sessions[connectedRouter];

  return (
    <div className='lab-shell'>
      {view !== 'TERMINAL' && (
        <div className='lab-bar'>
          {/* Navigation */}
          {view === 'CAGE' ? (
            <button className='lab-nav' onClick={() => dispatch.openPc(activePc)}>
              <Sprite asset='ui/icon_pc' scale={2} />
              <span>Ir a PCs ({activePc})</span>
              <Sprite asset='ui/arrow_next' />
            </button>
          ) : (
            <>
              <button className='lab-nav' onClick={dispatch.openCage}>
                <Sprite asset='ui/arrow_back' />
                <Sprite asset='ui/icon_cage' scale={2} />
                <span>Jaula</span>
              </button>
              {(['PC-1', 'PC-2'] as PcId[]).map(id => (
                <button
                  key={id}
                  className='lab-tab'
                  aria-pressed={id === activePc}
                  onClick={() => dispatch.openPc(id)}
                >
                  <Sprite asset='ui/icon_pc' scale={2} />
                  <span>{id.replace('-', ' ')}</span>
                </button>
              ))}
            </>
          )}
          {connectedRouter && (
            <button className='lab-nav' onClick={dispatch.openTerminal}>
              <Sprite asset='props/icon_terminal' />
              <span>Terminal ({connectedRouter})</span>
              <Sprite asset='ui/arrow_next' />
            </button>
          )}
          <span className='lab-spacer' />
          {/* Cable selector: SAME in cage and PC views */}
          {CABLES.map(c => (
            <button
              key={c.type}
              className='lab-tab'
              aria-pressed={selected === c.type}
              disabled={left[c.type] <= 0}
              onClick={() => dispatch.selectCable(c.type)}
            >
              <Sprite asset={c.icon} scale={2} />
              <span>{c.label} ({c.key}) {left[c.type]}</span>
            </button>
          ))}
        </div>
      )}
      <div className='lab-canvas'><PhaserGame /></div>

      {/* Terminal view - always shows PC terminal (which includes router panel when console connected) */}
      {view === 'TERMINAL' && (
        <PcTerminalView lines={lines} setLines={setLines} />
      )}
    </div>
  );
}