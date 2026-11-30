/**
 * PC Terminal View - Button-based terminal for PC (H2).
 * Per spec: ipconfig, ping (with destination selector), clear, help.
 * When console cable connected: shows 3 panels - IP Config, PC Terminal, Router Terminal.
 */

import { useState, useEffect, useRef } from 'react';
import { usePCs, useGameStore, dispatch, gameStore } from '@app/store';
import { RouterTerminal } from './RouterTerminal';
import { Sprite } from './ScreenArt';
import type { PcId, ValueListItem, AddressPlan, PhysicalAssignment, Cable, PCState, RouterConfig, RouterId, LinkState } from '@core/types';
import { simulatePing } from '@core/rip';

interface PcTerminalViewProps {
  lines: Record<PcId, string[]>;
  setLines: React.Dispatch<React.SetStateAction<Record<PcId, string[]>>>;
}

const PC_COMMANDS = [
  { id: 'ipconfig', label: 'ipconfig', action: 'execute' },
  { id: 'ping', label: 'ping', action: 'value-select', valueType: 'ping-dest' },
  { id: 'clear', label: 'clear', action: 'execute' },
  { id: 'help', label: 'help', action: 'execute' },
];

export function PcTerminalView({ lines, setLines }: PcTerminalViewProps) {
  const activePc = useGameStore(s => s.activePc);
  const pcs = usePCs();
  const addressPlan = useGameStore(s => s.addressPlan);
  const consoleLink = useGameStore(s => s.consoleLink);
  const sessions = useGameStore(s => s.sessions);

  const [terminalOutput, setTerminalOutput] = useState<string[]>(() => lines[activePc] || []);
  const [showValueSelector, setShowValueSelector] = useState<{
    items: ValueListItem[];
  } | null>(null);

  // Check if console is connected to a router FOR THIS PC
  const connectedRouter = (consoleLink?.pcId === activePc && consoleLink?.connectedRouter) ? consoleLink.connectedRouter : null;
  const hasRouterSession = connectedRouter && sessions[connectedRouter];

  // Track last synced output to avoid circular sync loop
  const lastSyncedRef = useRef<string>('');

  // Save history when output changes (only push to parent, don't pull from parent)
  useEffect(() => {
    const outputKey = terminalOutput.join('|');
    if (outputKey && outputKey !== lastSyncedRef.current) {
      lastSyncedRef.current = outputKey;
      setLines(prev => ({ ...prev, [activePc]: terminalOutput }));
    }
  }, [terminalOutput, activePc, setLines]);

  const pcState = pcs.find(p => p.id === activePc);

  const addOutput = (newLines: string[]) => {
    setTerminalOutput(prev => [...prev, ...newLines]);
  };

  const handleCommand = (cmdId: string) => {
    addOutput([`${activePc}> ${cmdId}`]);

    switch (cmdId) {
      case 'ipconfig': {
        if (pcState) {
          addOutput([
            `Configuración IP de Windows`,
            ``,
            `Adaptador Ethernet:`,
            `   Dirección IPv4. . . . . . . . . . . : ${pcState.ip}`,
            `   Máscara de subred . . . . . . . . . : ${pcState.mask}`,
            `   Puerta de enlace predeterminada . . . : ${pcState.gateway}`,
          ]);
        }
        break;
      }
      case 'clear': {
        setTerminalOutput([]);
        break;
      }
      case 'help': {
        addOutput([
          'Comandos disponibles:',
          '  ipconfig     - Muestra configuración IP',
          '  ping <dest>  - Envía eco ICMP a destino (H3: simulación real)',
          '  clear        - Limpia la pantalla',
          '  help         - Muestra esta ayuda',
          '',
          'Nota: ping real disponible en H3. Por ahora muestra destinos disponibles.',
        ]);
        break;
      }
      case 'ping': {
        // Handled via value selector
        break;
      }
    }
  };

  const handleValueSelect = (value: string) => {
    if (!showValueSelector) return;
    if (value === 'CANCEL') {
      setShowValueSelector(null);
      return;
    }
    // Execute ping with selected destination using the real simulation
    // PC ping: use pc-ping-set which takes (PC IP, destination) and simulates from PC
    addOutput([`${activePc}> ping ${value}`]);
    if (connectedRouter && sessions[connectedRouter] && pcState && addressPlan) {
      // Run ping simulation locally for immediate PC terminal feedback
      const fullState = gameStore.getState();
      const trace = simulatePing(
        pcState.ip,                    // Source: PC IP
        value,                         // Destination
        Object.fromEntries(
          Object.entries(fullState.routers).map(([id, state]) => [id, state.running])
        ) as Record<'R1' | 'R2' | 'R3', RouterConfig>,
        fullState.physicalAssignment!,
        fullState.addressPlan!,
        fullState.cables.filter((c: any) => c.seated).map((c: any) => ({
          portA: c.endA!,
          portB: c.endB!,
          up: c.seated,
        })) as LinkState[],
        fullState.pcs
      );

      // Output ping results to PC terminal with animation
      if (trace.success && trace.replyReceived) {
        // Add replies with staggered animation
        const replies = [
          `Reply from ${value}: bytes=32 time<1ms TTL=255`,
          `Reply from ${value}: bytes=32 time<1ms TTL=255`,
          `Reply from ${value}: bytes=32 time<1ms TTL=255`,
          `Reply from ${value}: bytes=32 time<1ms TTL=255`,
        ];
        // Add each reply with 100ms delay
        replies.forEach((reply, idx) => {
          setTimeout(() => addOutput([reply]), idx * 100);
        });
        // Statistics after all replies
        setTimeout(() => {
          addOutput([
            '',
            `Ping statistics for ${value}:`,
            `    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),`,
            `Approximate round trip times in milli-seconds:`,
            `    Minimum = 0ms, Maximum = 0ms, Average = 0ms`,
          ]);
        }, replies.length * 100);
      } else if (trace.success && !trace.replyReceived) {
        const timeouts = [
          `Request timed out.`,
          `Request timed out.`,
          `Request timed out.`,
          `Request timed out.`,
        ];
        timeouts.forEach((line, idx) => {
          setTimeout(() => addOutput([line]), idx * 100);
        });
        setTimeout(() => {
          addOutput([
            '',
            `Ping statistics for ${value}:`,
            `    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),`,
          ]);
        }, timeouts.length * 100);
      } else {
        const unreachable = [
          `Destination host unreachable.`,
          `Destination host unreachable.`,
          `Destination host unreachable.`,
          `Destination host unreachable.`,
        ];
        unreachable.forEach((line, idx) => {
          setTimeout(() => addOutput([line]), idx * 100);
        });
        setTimeout(() => {
          addOutput([
            '',
            `Ping statistics for ${value}:`,
            `    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),`,
          ]);
        }, unreachable.length * 100);
      }

      // NOTE: Removed dispatch to router terminal - PC ping results only show in PC terminal
    } else {
      // No console connection - show message
      addOutput(['Ping requiere conexión de consola al router para simulación real.']);
    }
    setShowValueSelector(null);
  };

  const handleButtonClick = (cmdId: string) => {
    if (cmdId === 'ping' && addressPlan) {
      // Open value selector for ping destinations
      import('@core/cliMenu').then(({ getPingDestinations }) => {
        const items = getPingDestinations(addressPlan);
        setShowValueSelector({ items: [...items, { value: 'CANCEL', label: 'Cancelar', description: 'Volver' }] });
      });
    } else {
      handleCommand(cmdId);
    }
  };

  const handleExit = () => {
    dispatch.openPc(activePc); // Back to PC view, keeps activePc
  };

  return (
    <div className='terminal-overlay'>
      {/* Exit button at top right of entire computer view */}
      <button className='terminal-overlay-exit' onClick={handleExit} aria-label="Salir del terminal">
        <Sprite asset='ui/icon_close' scale={2} />
      </button>

      <div className={`terminal-container ${hasRouterSession ? 'three-panels' : ''}`}>
        {/* Left panel: IP Config */}
        <div className='terminal-ip-panel'>
          <div className='terminal-header'>
            <div className='terminal-title'>
              <Sprite asset='props/icon_network' />
              <h3>Configuración IP - {activePc}</h3>
            </div>
          </div>
          <div className='config-grid'>
            <label>
              <span>Dirección IP</span>
              <input type='text' value={pcState?.ip || ''} readOnly />
            </label>
            <label>
              <span>Máscara</span>
              <input type='text' value={pcState?.mask || ''} readOnly />
            </label>
            <label>
              <span>Puerta de enlace</span>
              <input type='text' value={pcState?.gateway || ''} readOnly />
            </label>
            <label>
              <span>Puerto COM</span>
              <input type='text' value={`COM${pcState?.comPort || ''}`} readOnly />
            </label>
          </div>
        </div>

        {/* Middle panel: PC Terminal */}
        <div className='terminal-main'>
          <div className='terminal-header'>
            <div className='terminal-title'>
              <Sprite asset='props/icon_terminal' />
              <h3>{activePc} - Terminal</h3>
            </div>
          </div>
          <div className='terminal'>
            <div className='terminal-output'>
              {terminalOutput.map((line, i) => (
                <div key={i} className='terminal-line'>{line}</div>
              ))}
            </div>

            {/* Command buttons */}
            <div className='terminal-menu pc-menu' role="menu" aria-label="Comandos PC">
              {PC_COMMANDS.map(cmd => (
                <button
                  key={cmd.id}
                  className="menu-btn"
                  onClick={() => handleButtonClick(cmd.id)}
                  role="menuitem"
                  tabIndex={0}
                >
                  {cmd.label}
                </button>
              ))}
            </div>

            {/* Value selector overlay */}
            {showValueSelector && (
              <div className="value-selector" role="dialog" aria-modal="true" aria-label="Seleccione destino ping">
                <div className="selector-header">Destino para ping</div>
                <div className="selector-list" role="listbox">
                  {showValueSelector.items.map(item => (
                    <button
                      key={item.value}
                      className="selector-item"
                      onClick={() => handleValueSelect(item.value)}
                      role="option"
                    >
                      <span className="item-value">{item.label}</span>
                      {item.description && <span className="item-desc">{item.description}</span>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right panel: Router Terminal (when console connected) */}
        {hasRouterSession && connectedRouter && (
          <div className='terminal-router-panel'>
            <RouterTerminal routerId={connectedRouter} onClose={handleExit} embedded={true} />
          </div>
        )}
      </div>
    </div>
  );
}