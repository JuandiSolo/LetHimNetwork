/**
 * RouterTerminal - React overlay for CLI simulation (H2).
 * DOM-based, accessible, no WebGL dependency.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useGameStore, dispatch } from '@app/store';
import type { RouterId, ExecMode, ValueListItem, TerminalSession } from '@core/types';
import { Sprite } from './ScreenArt';
import { getValueList } from '@core/cliMenu';

interface RouterTerminalProps {
  routerId: RouterId;
  onClose: () => void;
  embedded?: boolean; // When true, render inline without overlay
}

export const RouterTerminal: React.FC<RouterTerminalProps> = ({ routerId, onClose, embedded = false }) => {
  const state = useGameStore();
  const session = state.sessions[routerId];
  const routerState = state.routers[routerId];
  const consoleLink = state.consoleLink;
  const physicalAssignment = state.physicalAssignment;
  const addressPlan = state.addressPlan;
  const activePc = state.activePc;

  const [menuOptions, setMenuOptions] = useState<Array<{id: string; label: string; subMenu?: Array<{id: string; label: string; action: string; generatesCommand?: string; valueType?: string}>}>>([]);
  const [showSubMenu, setShowSubMenu] = useState<{parentId: string; items: Array<{id: string; label: string; action: string; generatesCommand?: string; valueType?: string}>} | null>(null);
  const [showSubMenuModal, setShowSubMenuModal] = useState<{parentId: string; items: Array<{id: string; label: string; action: string; generatesCommand?: string; valueType?: string}>; label: string} | null>(null);
  const [showValueSelector, setShowValueSelector] = useState<{
    valueType: string;
    items: ValueListItem[];
    commandTemplate: string;
    firstValue?: string;
  } | null>(null);
  const [showConfirm, setShowConfirm] = useState<'erase' | 'reload' | null>(null);
  const [awaitingEnter, setAwaitingEnter] = useState(false);
  const [puttyCom, setPuttyCom] = useState('');
  const [showPutty, setShowPutty] = useState(false);
  const outputRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLButtonElement>(null);

  // Ping animation: track which lines have been revealed
  const [revealedLines, setRevealedLines] = useState<Set<number>>(new Set());
  const animationTimeoutsRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const lastOutputLengthRef = useRef<number>(0);
  const prevOutputRef = useRef<string[]>([]);
  const isAnimatingRef = useRef<boolean>(false);

  // Animate ping reply lines with delay
  useEffect(() => {
    if (!session) return;

    const currentOutput = session.output;
    const currentLength = currentOutput.length;

    // Only run when NEW output is added (output length increases)
    if (currentLength <= lastOutputLengthRef.current) {
      // Output didn't grow, just clear revealedLines for lines that no longer exist
      if (currentLength < lastOutputLengthRef.current) {
        setRevealedLines(prev => {
          const next = new Set(prev);
          for (const idx of next) {
            if (idx >= currentLength) next.delete(idx);
          }
          return next;
        });
      }
      lastOutputLengthRef.current = currentLength;
      prevOutputRef.current = currentOutput;
      return;
    }
    lastOutputLengthRef.current = currentLength;

    // Find NEW ping reply lines that haven't been revealed yet
    // Compare with previous output to find only newly added lines
    const prevOutput = prevOutputRef.current;
    const startIdx = prevOutput.length; // Start from where previous output ended
    const pingReplyIndices: number[] = [];
    for (let i = startIdx; i < currentLength; i++) {
      const line = currentOutput[i];
      const isPingReply = line.startsWith('Reply from ') ||
                          line.startsWith('Request timed out.') ||
                          line.startsWith('Destination host unreachable.') ||
                          line.startsWith('Ping statistics for ') ||
                          line.startsWith('    Packets: Sent = ') ||
                          line.startsWith('Approximate round trip times') ||
                          line.startsWith('    Minimum = ') ||
                          line.startsWith('    Maximum = ') ||
                          line.startsWith('    Average = ');

      if (isPingReply && !revealedLines.has(i)) {
        pingReplyIndices.push(i);
      }
    }

    // Reveal ping reply lines with delay (100ms between each)
    if (pingReplyIndices.length > 0) {
      isAnimatingRef.current = true;
      pingReplyIndices.forEach((idx, order) => {
        const timeout = setTimeout(() => {
          setRevealedLines(prev => new Set([...prev, idx]));
          // Check if this was the last one
          if (order === pingReplyIndices.length - 1) {
            isAnimatingRef.current = false;
          }
        }, order * 100); // 100ms delay between each reply
        animationTimeoutsRef.current.set(idx, timeout);
      });
    }

    // Update prevOutputRef for next comparison
    prevOutputRef.current = currentOutput;

    // Cleanup timeouts on unmount or when session changes
    return () => {
      animationTimeoutsRef.current.forEach(timeout => clearTimeout(timeout));
      animationTimeoutsRef.current.clear();
    };
  }, [session?.output?.length]); // Only depend on output length, not revealedLines

  // Build menu options when session/mode changes
  useEffect(() => {
    if (!session || !physicalAssignment) {
      setMenuOptions([]);
      return;
    }

    // Import buildMenuOptions dynamically to avoid circular deps
    import('@core/cliMenu').then(({ buildMenuOptions }) => {
      const options = buildMenuOptions(session.mode, routerId, physicalAssignment);
      // Filter out help-mark (?) from main buttons, keep it as a separate key
      const mainButtons = options.filter(o => o.id !== 'help-mark');
      setMenuOptions(mainButtons.map(o => ({
        id: o.id,
        label: o.label,
        subMenu: o.subMenu?.map(s => ({ id: s.id, label: s.label, action: s.action, generatesCommand: s.generatesCommand, valueType: s.valueType }))
      })));
    });
  }, [session?.mode, routerId, physicalAssignment]);

  // Auto-scroll output
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [session?.output]);

  // Focus first button on mount/mode change
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, [menuOptions.length, session?.mode]);

  const handleOptionClick = useCallback((optionId: string) => {
    if (awaitingEnter) {
      setAwaitingEnter(false);
      setTimeout(() => handleOptionClick(optionId), 0);
      return;
    }

    if (showConfirm) {
      if (optionId === 'confirm') {
        dispatch.execCliOption(routerId, 'confirm');
        setShowConfirm(null);
      } else if (optionId === 'cancel') {
        dispatch.execCliOption(routerId, 'cancel');
        setShowConfirm(null);
      }
      return;
    }

    if (showValueSelector || showSubMenuModal) {
      return;
    }

    // Check if this option opens a submenu
    const option = menuOptions.find(o => o.id === optionId);
    if (option?.subMenu && option.subMenu.length > 0) {
      // For "show..." submenu, open as modal overlay like ValueSelector
      if (optionId === 'show') {
        setShowSubMenuModal({ parentId: optionId, items: option.subMenu, label: option.label });
      } else {
        setShowSubMenu({ parentId: optionId, items: option.subMenu });
      }
      return;
    }

    // If clicking a submenu item, close submenu and dispatch
    if (showSubMenu) {
      setShowSubMenu(null);
    }

    dispatch.execCliOption(routerId, optionId);
  }, [routerId, awaitingEnter, showConfirm, showValueSelector, showSubMenuModal, menuOptions, showSubMenu]);

  const handleValueSelect = useCallback((value: string) => {
    if (!showValueSelector) return;

    if (value === 'CANCEL') {
      // Always tell reducer to clear awaitingValueSelect (both steps)
      dispatch.execCliOption(routerId, 'value-select-cancel');
      setShowValueSelector(null);
      return;
    }

    if (showValueSelector.firstValue === undefined) {
      // First value (IP or network)
      if (showValueSelector.valueType === 'ip-address') {
        // Need mask second
        import('@core/cliMenu').then(({ getValueList }) => {
          const masks = getValueList('mask', addressPlan!);
          setShowValueSelector({
            ...showValueSelector,
            firstValue: value,
            items: [...masks, { value: 'CANCEL', label: 'Cancelar', description: 'Volver' }],
            valueType: 'mask',
          });
        });
      } else if (showValueSelector.valueType === 'network') {
        // network / no network - single value, use special optionId
        const isNoNetwork = showValueSelector.commandTemplate.startsWith('no network');
        dispatch.execCliOption(routerId, isNoNetwork ? 'no-network-set' : 'network-set', value);
        setShowValueSelector(null);
      } else if (showValueSelector.valueType === 'hostname') {
        // hostname - single value, use special optionId
        dispatch.execCliOption(routerId, 'hostname-set', value);
        setShowValueSelector(null);
      } else if (showValueSelector.valueType === 'ping-dest') {
        // ping-dest uses special optionId 'ping-set', not 'ping'
        dispatch.execCliOption(routerId, 'ping-set', value);
        setShowValueSelector(null);
      } else {
        // Other single-value selectors (fallback)
        dispatch.execCliOption(routerId, showValueSelector.commandTemplate.split(' ')[0], value);
        setShowValueSelector(null);
      }
    } else {
      // Second value (mask for ip address) - use special optionId
      dispatch.execCliOption(routerId, 'ip-address-set', showValueSelector.firstValue, value);
      setShowValueSelector(null);
    }
  }, [showValueSelector, addressPlan, routerId]);

  const handleSubmenuModalSelect = useCallback((itemId: string) => {
    setShowSubMenuModal(null);
    dispatch.execCliOption(routerId, itemId);
  }, [routerId]);

  const handleSubmenuModalCancel = useCallback(() => {
    setShowSubMenuModal(null);
  }, []);

  // Check for pending confirmations and value selections after dispatch
  useEffect(() => {
    if (!session) return;

    if (session.pendingConfirm) {
      setShowConfirm(session.pendingConfirm);
    } else {
      setShowConfirm(null);
    }

    if (session.awaitingEnter) {
      setAwaitingEnter(true);
    } else {
      setAwaitingEnter(false);
    }

    // Sync awaitingValueSelect from session to local state
    if (session.awaitingValueSelect && !showValueSelector) {
      const vs = session.awaitingValueSelect;
      const items = getValueList(vs.valueType as any, addressPlan!);
      setShowValueSelector({
        valueType: vs.valueType,
        items: [...items, { value: 'CANCEL', label: 'Cancelar', description: 'Volver' }],
        commandTemplate: vs.commandTemplate,
        firstValue: vs.firstValue,
      });
    } else if (!session.awaitingValueSelect && showValueSelector) {
      setShowValueSelector(null);
    }
  }, [session?.pendingConfirm, session?.awaitingEnter, session?.awaitingValueSelect, addressPlan, showValueSelector]);

  const handlePuttyOpen = () => {
    const pc = state.pcs.find((p: { id: string; comPort: number }) => p.id === activePc);
    if (pc && consoleLink?.connectedRouter) {
      setPuttyCom(String(pc.comPort));
      setShowPutty(true);
    }
  };

  const handlePuttyConnect = () => {
    const pc = state.pcs.find((p: { id: string; comPort: number }) => p.id === activePc);
    if (pc && consoleLink?.connectedRouter) {
      const comNum = parseInt(puttyCom, 10);
      if (comNum === pc.comPort) {
        setShowPutty(false);
        // Session already opened via CONNECT_CONSOLE
      } else {
        alert(`No se pudo abrir el puerto COM${comNum}`);
      }
    }
  };

  const handlePuttyClose = () => {
    setShowPutty(false);
    setPuttyCom('');
  };

  if (!session || !routerState) {
    const noSessionContent = (
      <div className="router-terminal">
        <div className="terminal-header">
          <span>Router {routerId}</span>
          {!embedded && <CloseButton onClose={onClose} />}
        </div>
        <div className="terminal-output" ref={outputRef} role="log" aria-live="polite">
          <p>Sin conexión de consola. Conecte el cable USB→RJ45 del PC al router.</p>
        </div>
      </div>
    );
    return embedded ? noSessionContent : (
      <div className="router-terminal-overlay" role="dialog" aria-modal="true" aria-label="Terminal del router">
        {noSessionContent}
      </div>
    );
  }

  const isConnected = consoleLink?.connectedRouter === routerId;
  const prompt = `${routerState.running.hostname}${getPromptChar(session.mode)}`;

  const terminalContent = (
    <div className="router-terminal">
      {/* Header */}
      <div className="terminal-header">
        <div className="header-left">
          <Sprite asset="props/icon_terminal" />
          <span className="router-badge">{routerId}</span>
          <span className="mode-badge">{session.mode}</span>
          {session.interfaceContext && <span className="iface-badge">{session.interfaceContext}</span>}
        </div>
        <div className="header-right">
          {!isConnected && !embedded && (
            <button className="term-btn" onClick={handlePuttyOpen} disabled={!consoleLink?.connectedRouter}>
              PuTTY
            </button>
          )}
          {!embedded && (
            <CloseButton onClose={onClose} />
          )}
        </div>
      </div>

      {/* Connection status */}
      {!isConnected && (
        <div className="connection-banner">
          <Sprite asset="ui/icon_warning" />
          Conexión interrumpida. {session.awaitingEnter ? 'Pulse Enter para continuar.' : 'Conecte el cable de consola.'}
        </div>
      )}

      {/* Output area */}
      <div className="terminal-output" ref={outputRef} role="log" aria-live="polite" aria-label="Salida del terminal">
        {/* Confirmation dialog at TOP of output area (before history lines) */}
        {showConfirm && (
          <div className="confirm-dialog-output" key="confirm-dialog">
            <ConfirmDialog
              action={showConfirm}
              onConfirm={() => handleOptionClick('confirm')}
              onCancel={() => handleOptionClick('cancel')}
            />
          </div>
        )}
        {session.output.map((line: string, i: number) => {
          const isPingReply = line.startsWith('Reply from ') ||
                            line.startsWith('Request timed out.') ||
                            line.startsWith('Destination host unreachable.') ||
                            (line.startsWith('Ping statistics for ') && i > 0 && session.output[i-1]?.startsWith('Reply from '));

          // Show immediately if not a ping reply, or if revealed
          if (!isPingReply || revealedLines.has(i)) {
            return <div key={i} className="output-line">{line}</div>;
          }
          // For ping replies not yet revealed, show empty line (placeholder)
          return <div key={i} className="output-line ping-reply-pending" />;
        })}
        {session.awaitingEnter && <div className="output-line awaiting-enter">▌</div>}
      </div>

      {/* Current prompt line */}
      <div className="prompt-line">
        <span className="prompt">{prompt}</span>
        {showValueSelector && (
          <ValueSelector
            items={showValueSelector.items}
            onSelect={handleValueSelect}
            onCancel={() => setShowValueSelector(null)}
            label={showValueSelector.valueType === 'mask' ? `Máscara para ${showValueSelector.firstValue}` : 'Seleccione un valor'}
          />
        )}
        {showSubMenuModal && (
          <SubmenuModal
            items={showSubMenuModal.items}
            onSelect={handleSubmenuModalSelect}
            onCancel={handleSubmenuModalCancel}
            label={showSubMenuModal.label}
          />
        )}
        {awaitingEnter && (
          <span className="press-enter">[Pulse Enter]</span>
        )}
      </div>

      {/* Menu buttons with inline submenu */}
      <div className="terminal-menu" role="menu" aria-label="Comandos disponibles">
        {menuOptions.map((opt, i) => {
          const isSubMenuOpen = showSubMenu !== null && showSubMenu.parentId === opt.id;
          // Disable buttons when modal is open or when another inline submenu is open
          const isDisabled = !isConnected || awaitingEnter || !!showConfirm || !!showValueSelector || !!showSubMenuModal || (showSubMenu !== null && !isSubMenuOpen);
          return (
            <div key={opt.id} className="menu-item-wrapper">
              <button
                ref={i === 0 && !showSubMenu && !showSubMenuModal ? inputRef : undefined}
                className="menu-btn"
                onClick={() => handleOptionClick(opt.id)}
                disabled={isDisabled}
                role="menuitem"
                tabIndex={0}
                aria-expanded={!!(opt.subMenu && isSubMenuOpen)}
                aria-haspopup={!!opt.subMenu}
              >
                {opt.label}{opt.subMenu && ' …'}
              </button>
              {isSubMenuOpen && opt.subMenu && opt.id !== 'show' && (
                <div className="submenu-inline" role="menu">
                  {opt.subMenu.map((item, idx) => (
                    <button
                      key={item.id}
                      className="menu-btn submenu-item"
                      onClick={() => handleOptionClick(item.id)}
                      disabled={!isConnected || awaitingEnter || !!showConfirm || !!showValueSelector || !!showSubMenuModal}
                      role="menuitem"
                      tabIndex={0}
                    >
                      {item.label}
                    </button>
                  ))}
                  <button className="menu-btn submenu-item submenu-cancel" onClick={() => setShowSubMenu(null)}>
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  if (embedded) {
    return <>{terminalContent}</>;
  }

  return (
    <div className="router-terminal-overlay" role="dialog" aria-modal="true" aria-label={`Terminal ${routerId} - ${session.mode}`}>
      {terminalContent}

      {/* PuTTY Dialog */}
      {showPutty && (
        <div className="putty-overlay" onClick={handlePuttyClose}>
          <div className="putty-dialog" onClick={e => e.stopPropagation()}>
            <h3>PuTTY Configuration</h3>
            <div className="putty-field">
              <label>Serial line: COM<input type="text" value={puttyCom} onChange={e => setPuttyCom(e.target.value)} maxLength={2} /></label>
            </div>
            <div className="putty-field">
              <label>Speed: <input type="text" value="9600" readOnly /></label>
            </div>
            <div className="putty-field">
              <label>Data bits: <input type="text" value="8" readOnly /></label>
            </div>
            <div className="putty-field">
              <label>Stop bits: <input type="text" value="1" readOnly /></label>
            </div>
            <div className="putty-field">
              <label>Parity: <input type="text" value="None" readOnly /></label>
            </div>
            <div className="putty-field">
              <label>Flow control: <input type="text" value="None" readOnly /></label>
            </div>
            <div className="putty-buttons">
              <button onClick={handlePuttyConnect}>Open</button>
              <button onClick={handlePuttyClose}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ==================== SUB-COMPONENTS ====================

const CloseButton: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <button className="term-btn term-close" onClick={onClose} aria-label="Cerrar terminal">
    <Sprite asset="ui/icon_close" scale={2} />
  </button>
);

function getPromptChar(mode: ExecMode): string {
  switch (mode) {
    case 'user': return '>';
    case 'privileged': return '#';
    case 'config': return '(config)#';
    case 'config-if': return '(config-if)#';
    case 'config-router': return '(config-router)#';
    default: return '#';
  }
}

interface ValueSelectorProps {
  items: ValueListItem[];
  onSelect: (value: string) => void;
  onCancel: () => void;
  label: string;
}

const ValueSelector: React.FC<ValueSelectorProps> = ({ items, onSelect, onCancel, label }) => (
  <div className="value-selector" role="dialog" aria-modal="true" aria-label={label}>
    <div className="selector-header">{label}</div>
    <div className="selector-list" role="listbox">
      {items.map((item, idx) => (
        <button
          key={`${item.value}-${idx}`}
          className="selector-item"
          onClick={() => onSelect(item.value)}
          role="option"
          aria-selected={false}
        >
          <span className="item-value">{item.label}</span>
          {item.description && <span className="item-desc">{item.description}</span>}
        </button>
      ))}
    </div>
  </div>
);

interface SubmenuModalProps {
  items: Array<{id: string; label: string; action: string; generatesCommand?: string; valueType?: string}>;
  onSelect: (itemId: string) => void;
  onCancel: () => void;
  label: string;
}

const SubmenuModal: React.FC<SubmenuModalProps> = ({ items, onSelect, onCancel, label }) => (
  <div className="value-selector submenu-modal" role="dialog" aria-modal="true" aria-label={label}>
    <div className="selector-header">{label}</div>
    <div className="selector-list" role="menu">
      {items.map((item, idx) => (
        <button
          key={`${item.id}-${idx}`}
          className="selector-item"
          onClick={() => onSelect(item.id)}
          role="menuitem"
        >
          <span className="item-value">{item.label}</span>
        </button>
      ))}
      <button className="selector-item selector-cancel" onClick={onCancel} role="menuitem">
        <span className="item-value">Cancelar</span>
      </button>
    </div>
  </div>
);

interface ConfirmDialogProps {
  action: 'erase' | 'reload';
  onConfirm: () => void;
  onCancel: () => void;
}

const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ action, onConfirm, onCancel }) => {
  const messages = {
    erase: '¿Borrar la configuración de inicio (NVRAM)? Esta acción no se puede deshacer.',
    reload: '¿Recargar el router? Se perderán los cambios no guardados.',
  };
  return (
    <div className="confirm-dialog" role="dialog" aria-modal="true" aria-label="Confirmar acción">
      <p>
        <Sprite asset="ui/icon_warning" />
        <span>{messages[action]}</span>
      </p>
      <div className="confirm-buttons">
        <button className="btn-confirm" onClick={onConfirm}>Confirmar</button>
        <button className="btn-cancel" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
};

export default RouterTerminal;