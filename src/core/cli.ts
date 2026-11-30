/**
 * CLI Execution Engine - Pure functions for CLI simulation.
 * Takes state + routerId + selected option -> returns new state + output lines.
 */

import type {
  RouterId,
  ExecMode,
  RouterState,
  RouterConfig,
  TerminalSession,
  CliMenuOption,
  ValueListItem,
  GameState,
  PhysicalAssignment,
  LinkState,
  AddressPlan,
  Cable,
} from './types';
import { buildMenuOptions, getValueList, getConfiguredNetworks, getShowTypes, createEmptyRouterConfig, createInitialRouterState } from './cliMenu';
import { calculateRoutingTable, simulatePing, PingTrace } from './rip';
import { selectLinkStates, selectCabledInterfacesFromLinks, isLoopback, canonicalIfName } from './physical';

// ==================== CONFIG TEXT GENERATION ====================

/**
 * Generates IOS-like running-config text from RouterConfig.
 */
export function deriveConfigText(config: RouterConfig): string[] {
  const lines: string[] = [];
  lines.push(`Building configuration...`);
  lines.push(`Current configuration : ${JSON.stringify(config).length} bytes`);
  lines.push(`!`);
  lines.push(`version 15.2`);
  lines.push(`service timestamps debug datetime msec`);
  lines.push(`service timestamps log datetime msec`);
  lines.push(`!`);
  lines.push(`hostname ${config.hostname}`);
  lines.push(`!`);
  lines.push(`no ip domain lookup`);
  lines.push(`!`);

  // Interfaces
  for (const [name, iface] of Object.entries(config.interfaces)) {
    lines.push(`!`);
    lines.push(`interface ${name}`);
    if (iface.ip && iface.mask) {
      lines.push(` ip address ${iface.ip} ${iface.mask}`);
    }
    if (iface.shutdown) {
      lines.push(` shutdown`);
    } else {
      lines.push(` no shutdown`);
    }
  }

  // RIP
  if (config.rip.enabled && config.rip.networks.length > 0) {
    lines.push(`!`);
    lines.push(`router rip`);
    if (config.rip.version) {
      lines.push(` version ${config.rip.version}`);
    }
    for (const net of config.rip.networks) {
      lines.push(` network ${net}`);
    }
  }

  lines.push(`!`);
  lines.push(`line con 0`);
  lines.push(` logging synchronous`);
  lines.push(`line vty 0 4`);
  lines.push(` login`);
  lines.push(`!`);
  lines.push(`end`);

  return lines;
}

/**
 * Generates startup-config text (same format as running-config).
 */
export function deriveStartupConfigText(config: RouterConfig | null): string[] {
  if (!config) {
    return ['startup-config is not present'];
  }
  return deriveConfigText(config);
}

/**
 * Generates "show ip interface brief" output.
 * Shows operational status based on shutdown AND physical carrier.
 */
export function deriveIpInterfaceBrief(
  config: RouterConfig,
  routerRole: RouterId,
  linkStates?: LinkState[]
): string[] {
  const lines: string[] = [];
  lines.push('Interface                  IP-Address      OK? Method Status                Protocol');

  // Compute cabled interfaces if linkStates provided
  const cabledInterfaces = linkStates ? selectCabledInterfacesFromLinks(linkStates) : new Set<string>();

  for (const [name, iface] of Object.entries(config.interfaces)) {
    const ip = iface.ip ? `${iface.ip}/${cidrFromMask(iface.mask)}` : 'unassigned';
    const isLoopbackIface = isLoopback(name);
    const hasCarrier = cabledInterfaces.has(`${routerRole}|${canonicalIfName(name)}`) || isLoopbackIface;

    let status: string;
    let protocol: string;

    if (iface.shutdown) {
      status = 'administratively down';
      protocol = 'down';
    } else if (!hasCarrier && !isLoopbackIface) {
      // Interface is up but no physical carrier
      status = 'down';
      protocol = 'down';
    } else {
      status = 'up';
      protocol = 'up';
    }

    lines.push(`${padEnd(name, 24)} ${padEnd(ip, 15)} YES manual ${padEnd(status, 20)} ${protocol}`);
  }
  return lines;
}

/**
 * Generates "show ip route" output (connected + RIP routes).
 */
export function deriveIpRoute(
  config: RouterConfig,
  routerRole: RouterId,
  allRouterConfigs?: Record<RouterId, RouterConfig>,
  physicalAssignment?: PhysicalAssignment,
  addressPlan?: any,
  linkStates?: LinkState[]
): string[] {
  const lines: string[] = [];
  lines.push('Codes: L - local, C - connected, S - static, R - RIP');
  lines.push('       M - mobile, B - BGP, D - EIGRP, EX - EIGRP external');
  lines.push('       O - OSPF, IA - OSPF inter area, N1 - OSPF NSSA external');
  lines.push('       E1 - OSPF external type 1, E2 - OSPF external type 2');
  lines.push('');

  // If we have full topology info, calculate full routing table
  if (allRouterConfigs && physicalAssignment && linkStates) {
    const routes = calculateRoutingTable(routerRole, config, allRouterConfigs, physicalAssignment, addressPlan || {}, linkStates);

    // Sort: Connected first, then RIP, by network
    routes.sort((a, b) => {
      if (a.type !== b.type) {
        const typeOrder = { 'C': 0, 'L': 1, 'R': 2 };
        return (typeOrder[a.type as keyof typeof typeOrder] || 99) - (typeOrder[b.type as keyof typeof typeOrder] || 99);
      }
      return a.network.localeCompare(b.network);
    });

    for (const route of routes) {
      const prefixLen = cidrFromMask(route.mask);
      if (route.type === 'C' || route.type === 'L') {
        lines.push(`${route.type}    ${route.network}/${prefixLen} is directly connected, ${route.interface}`);
      } else if (route.type === 'R') {
        lines.push(`R    ${route.network}/${prefixLen} [120/${route.metric}] via ${route.nextHop}, ${route.interface}`);
      }
    }
  } else {
    // Fallback: only connected routes (H2 behavior)
    for (const [name, iface] of Object.entries(config.interfaces)) {
      if (iface.ip && iface.mask && !iface.shutdown) {
        const network = getNetworkAddress(iface.ip, iface.mask);
        lines.push(`C    ${network}/${cidrFromMask(iface.mask)} is directly connected, ${name}`);
        lines.push(`L    ${iface.ip}/32 is directly connected, ${name}`);
      }
    }

    if (config.rip.enabled && config.rip.networks.length > 0) {
      lines.push('');
      lines.push('RIP routes require full topology (H3)');
    }
  }

  return lines;
}

// ==================== HELPER FUNCTIONS ====================

function cidrFromMask(mask: string | null): number {
  if (!mask) return 0;
  const parts = mask.split('.').map(Number);
  return parts.reduce((sum, octet) => sum + octet.toString(2).split('1').length - 1, 0);
}

function getNetworkAddress(ip: string, mask: string): string {
  const ipParts = ip.split('.').map(Number);
  const maskParts = mask.split('.').map(Number);
  return ipParts.map((octet, i) => octet & maskParts[i]).join('.');
}

function padEnd(str: string, len: number): string {
  return str.padEnd(len, ' ');
}

export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

// ==================== CLI EXECUTION ====================

export interface CliExecutionResult {
  newRouterState: RouterState;
  newSession: TerminalSession;
  outputLines: string[];
  awaitingValueSelect?: { valueType: 'ip-address' | 'mask' | 'network' | 'ping-dest' | 'hostname'; firstValue?: string; commandTemplate: string };
  awaitingConfirm?: 'erase' | 'reload';
  sessionClosed?: boolean;
}

/**
 * Finds a menu option by ID, searching top-level and submenus recursively.
 */
function findMenuOption(menuOptions: CliMenuOption[], optionId: string): CliMenuOption | undefined {
  for (const opt of menuOptions) {
    if (opt.id === optionId) return opt;
    if (opt.subMenu) {
      const found = findMenuOption(opt.subMenu, optionId);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Main CLI execution function.
 * Pure: given current router state, session, and selected option ID, returns new state and output.
 */
export function executeCliOption(
  routerId: RouterId,
  routerState: RouterState,
  session: TerminalSession,
  optionId: string,
  physicalAssignment: PhysicalAssignment,
  addressPlan: AddressPlan,
  providedValue?: string, // For value selectors (ip, mask, network, ping)
  secondValue?: string,    // For ip address (mask)
  fullState?: GameState          // Full game state for ping and RIP
): CliExecutionResult {
  // Handle pending confirmations FIRST - before any other processing
  // This allows confirm/cancel to work even though they're not in the menu
  if (session.pendingConfirm) {
    const newRouterState = deepClone(routerState);
    const newSession = deepClone(session);
    const outputLines: string[] = [];

    // For 'reload', the confirmation is handled in handleExecute
    if (session.pendingConfirm === 'reload' && (optionId === 'confirm' || optionId === 'cancel')) {
      // Mark the session so handleExecute knows this is a confirm/cancel for reload
      newSession.__reloadConfirm = optionId;
      // Fall through to handleExecute by finding the reload menu option
      const mode = session.mode;
      const menuOptions = buildMenuOptions(mode, routerId, physicalAssignment);
      const reloadOption = findMenuOption(menuOptions, 'reload');
      if (reloadOption) {
        return handleExecute(reloadOption, routerId, newRouterState, newSession, outputLines, addressPlan, physicalAssignment, fullState);
      }
    } else if (optionId === 'confirm') {
      const result = handleConfirm(routerId, newRouterState, newSession, outputLines, physicalAssignment);
      result.newSession.output = [...newSession.output, ...result.outputLines];
      return result;
    } else if (optionId === 'cancel') {
      newSession.pendingConfirm = undefined;
      outputLines.push('Operación cancelada.');
      newSession.output = [...newSession.output, ...outputLines];
      return { newRouterState, newSession, outputLines: newSession.output };
    } else {
      newSession.output = [...newSession.output, ...outputLines, '% Confirme o cancele la operación pendiente'];
      return {
        newRouterState,
        newSession,
        outputLines: newSession.output,
        awaitingConfirm: session.pendingConfirm,
      };
    }
  }

  const mode = session.mode;
  const menuOptions = buildMenuOptions(mode, routerId, physicalAssignment);
  const option = findMenuOption(menuOptions, optionId);

  // Special optionIds for second-step value selections (not in menu)
  const isSpecialOption = optionId === 'ip-address-set' || optionId === 'network-set' || optionId === 'no-network-set' || optionId === 'value-select-cancel' || optionId === 'hostname-set' || optionId === 'ping-set' || optionId === 'pc-ping-set';

  if (!option && !isSpecialOption) {
    return {
      newRouterState: routerState,
      newSession: session,
      outputLines: [`% Comando no disponible en laboratorio`],
    };
  }

  const newRouterState = deepClone(routerState);
  const newSession = deepClone(session);
  const outputLines: string[] = [];

  // Prepend existing session output so history accumulates
  const fullOutput = [...newSession.output, ...outputLines];

  // Handle awaitingEnter (after "Conexión interrumpida" or "Sesión cerrada")
  if (session.awaitingEnter) {
    newSession.awaitingEnter = false;
    // Re-execute the same option after Enter
    return executeCliOption(routerId, newRouterState, newSession, optionId, physicalAssignment, addressPlan, providedValue, secondValue);
  }

  // Handle awaitingEnter (after "Conexión interrumpida" or "Sesión cerrada")
  if (session.awaitingEnter) {
    newSession.awaitingEnter = false;
    // Re-execute the same option after Enter
    return executeCliOption(routerId, newRouterState, newSession, optionId, physicalAssignment, addressPlan, providedValue, secondValue);
  }

  // Execute the option
  if (isSpecialOption) {
    const result = handleSpecialOption(optionId, routerId, newRouterState, newSession, outputLines, addressPlan, providedValue, secondValue, fullState);
    // result.newSession.output already contains full history from handler
    return result;
  }

  // For non-special options, option must exist (validated above)
  if (!option) {
    newSession.output = [...newSession.output, ...outputLines, '% Opción no encontrada'];
    return { newRouterState, newSession, outputLines: newSession.output };
  }

  switch (option.action) {
    case 'transition':
      return handleTransition(option, newRouterState, newSession, outputLines);

    case 'execute':
      return handleExecute(option, routerId, newRouterState, newSession, outputLines, addressPlan, physicalAssignment, fullState);

    case 'value-select':
      return handleValueSelect(option, newRouterState, newSession, outputLines, addressPlan);

    case 'show':
      // Handled by subMenu selection
      return { newRouterState, newSession, outputLines: ['% Seleccione un tipo de show'] };

    case 'help':
      return handleHelp(option, mode, newSession, outputLines);

    case 'exit-session':
      return handleExitSession(newRouterState, newSession, outputLines);

    default:
      return { newRouterState, newSession, outputLines: ['% Opción no implementada'] };
  }
}

function handleSpecialOption(
  optionId: string,
  routerId: RouterId,
  routerState: RouterState,
  session: TerminalSession,
  output: string[],
  addressPlan: any,
  providedValue?: string,
  secondValue?: string,
  fullState?: any
): CliExecutionResult {
  // Helper to add command echo with spacing
  const addCommandEcho = (cmd: string) => {
    const hasPriorContent = session.output.length > 2 || (session.output.length === 2 && session.output[1] !== '');
    if (hasPriorContent) {
      output.push('');
    }
    output.push(`${getPrompt(routerState.running.hostname, session.mode)}${cmd}`);
  };

  switch (optionId) {
    case 'ip-address-set': {
      // Second step of ip address: providedValue=IP, secondValue=mask
      if (providedValue && secondValue && session.interfaceContext) {
        const iface = routerState.running.interfaces[session.interfaceContext];
        if (iface) {
          iface.ip = providedValue;
          iface.mask = secondValue;
        }
        addCommandEcho(`ip address ${providedValue} ${secondValue}`);
      }
      // Don't clear interfaceContext - let it persist for subsequent commands (no-shutdown, etc.)
      // It will be cleared when leaving config-if mode via transition
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    case 'network-set': {
      // Add network to RIP config
      if (providedValue && !routerState.running.rip.networks.includes(providedValue)) {
        routerState.running.rip.networks.push(providedValue);
        routerState.running.rip.enabled = true;
      }
      addCommandEcho(`network ${providedValue}`);
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    case 'no-network-set': {
      // Remove network from RIP config
      if (providedValue) {
        routerState.running.rip.networks = routerState.running.rip.networks.filter(n => n !== providedValue);
        if (routerState.running.rip.networks.length === 0) {
          routerState.running.rip.enabled = false;
        }
      }
      addCommandEcho(`no network ${providedValue}`);
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    case 'value-select-cancel': {
      // User cancelled value selection
      // NEVER clear interfaceContext here - it should persist until user exits config-if mode via transition
      // This allows user to cancel IP/mask selection and still do other interface commands (no shutdown, etc.)
      output.push('% Selección cancelada');
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    case 'hostname-set': {
      // Set hostname from providedValue
      if (providedValue) {
        routerState.running.hostname = providedValue;
        addCommandEcho(`hostname ${providedValue}`);
      }
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    case 'ping-set': {
      // Execute ping with selected destination (router-initiated)
      if (providedValue && fullState) {
        const sourceRouterConfig = routerState.running;
        // Find source IP - use first non-shutdown interface with IP
        let sourceIp = '';
        for (const [, iface] of Object.entries(sourceRouterConfig.interfaces)) {
          if (iface.ip && iface.mask && !iface.shutdown) {
            sourceIp = iface.ip;
            break;
          }
        }
        // Fallback to loopback if available
        if (!sourceIp) {
          for (const [name, iface] of Object.entries(sourceRouterConfig.interfaces)) {
            if (name.startsWith('loopback') && iface.ip && iface.mask && !iface.shutdown) {
              sourceIp = iface.ip;
              break;
            }
          }
        }

        if (sourceIp) {
          addCommandEcho(`ping ${providedValue}`);
          output.push(''); // Space after command

          const trace = simulatePing(
            sourceIp,
            providedValue,
            // Extract running configs from router states
            Object.fromEntries(
              Object.entries(fullState.routers as Record<RouterId, RouterState>).map(([id, state]) => [id, state.running])
            ) as Record<RouterId, RouterConfig>,
            fullState.physicalAssignment,
            fullState.addressPlan,
            selectLinkStates(fullState.cables as Cable[]),
            fullState.pcs
          );

          // Output ping results
          if (trace.success && trace.replyReceived) {
            output.push(`Reply from ${providedValue}: bytes=32 time<1ms TTL=255`);
            output.push(`Reply from ${providedValue}: bytes=32 time<1ms TTL=255`);
            output.push(`Reply from ${providedValue}: bytes=32 time<1ms TTL=255`);
            output.push(`Reply from ${providedValue}: bytes=32 time<1ms TTL=255`);
            output.push(''); // Space before statistics
            output.push(`Ping statistics for ${providedValue}:`);
            output.push(`    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),`);
            output.push(`Approximate round trip times in milli-seconds:`);
            output.push(`    Minimum = 0ms, Maximum = 0ms, Average = 0ms`);
          } else if (trace.success && !trace.replyReceived) {
            output.push(`Request timed out.`);
            output.push(`Request timed out.`);
            output.push(`Request timed out.`);
            output.push(`Request timed out.`);
            output.push(''); // Space before statistics
            output.push(`Ping statistics for ${providedValue}:`);
            output.push(`    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),`);
          } else {
            output.push(`Destination host unreachable.`);
            output.push(`Destination host unreachable.`);
            output.push(`Destination host unreachable.`);
            output.push(`Destination host unreachable.`);
            output.push(''); // Space before statistics
            output.push(`Ping statistics for ${providedValue}:`);
            output.push(`    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),`);
          }
        } else {
          output.push('% No source interface with IP configured');
        }
      }
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    case 'pc-ping-set': {
      // Execute ping initiated from PC (providedValue = PC IP, secondValue = destination)
      // This is called from PC Terminal when console is connected
      if (providedValue && secondValue && fullState) {
        const sourceIp = providedValue; // PC's IP
        const destinationIp = secondValue;
        // Determine which router the PC is connected to via console
        const connectedRouterId = session.routerId;
        const routerHostname = routerState.running.hostname;
        addCommandEcho(`ping ${destinationIp} (from PC ${sourceIp})`);

        const trace = simulatePing(
          sourceIp,
          destinationIp,
          // Extract running configs from router states
          Object.fromEntries(
            Object.entries(fullState.routers as Record<RouterId, RouterState>).map(([id, state]) => [id, state.running])
          ) as Record<RouterId, RouterConfig>,
          fullState.physicalAssignment,
          fullState.addressPlan,
          selectLinkStates(fullState.cables as Cable[]),
          fullState.pcs
        );

        // Output ping results
        output.push(''); // Space after command
        if (trace.success && trace.replyReceived) {
          output.push(`Reply from ${destinationIp}: bytes=32 time<1ms TTL=255`);
          output.push(`Reply from ${destinationIp}: bytes=32 time<1ms TTL=255`);
          output.push(`Reply from ${destinationIp}: bytes=32 time<1ms TTL=255`);
          output.push(`Reply from ${destinationIp}: bytes=32 time<1ms TTL=255`);
          output.push(''); // Space before statistics
          output.push(`Ping statistics for ${destinationIp}:`);
          output.push(`    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),`);
          output.push(`Approximate round trip times in milli-seconds:`);
          output.push(`    Minimum = 0ms, Maximum = 0ms, Average = 0ms`);
        } else if (trace.success && !trace.replyReceived) {
          output.push(`Request timed out.`);
          output.push(`Request timed out.`);
          output.push(`Request timed out.`);
          output.push(`Request timed out.`);
          output.push(''); // Space before statistics
          output.push(`Ping statistics for ${destinationIp}:`);
          output.push(`    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),`);
        } else {
          output.push(`Destination host unreachable.`);
          output.push(`Destination host unreachable.`);
          output.push(`Destination host unreachable.`);
          output.push(`Destination host unreachable.`);
          output.push(''); // Space before statistics
          output.push(`Ping statistics for ${destinationIp}:`);
          output.push(`    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),`);
        }
      }
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
    }

    default:
      output.push('% Opción especial no implementada');
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output };
  }
}

function handleTransition(
  option: CliMenuOption,
  routerState: RouterState,
  session: TerminalSession,
  output: string[]
): CliExecutionResult {
  // Capture old mode for prompt BEFORE changing
  const oldMode = session.mode;
  if (option.targetMode) {
    session.mode = option.targetMode;
    // Clear interface context when leaving config-if
    if (session.mode !== 'config-if') {
      session.interfaceContext = undefined;
    } else if (option.interfaceContext) {
      // Set interface context when entering config-if
      session.interfaceContext = option.interfaceContext;
    }
  }
  if (option.generatesCommand) {
    // Add blank line before command for visual separation if there's prior content
    // (not just the initial prompt)
    const hasPriorContent = session.output.length > 2 || (session.output.length === 2 && session.output[1] !== '');
    if (hasPriorContent) {
      output.push('');
    }
    output.push(`${getPrompt(routerState.running.hostname, oldMode)}${option.generatesCommand}`);
  }
  session.output = [...session.output, ...output];
  return { newRouterState: routerState, newSession: session, outputLines: session.output };
}

function handleExecute(
  option: CliMenuOption,
  routerId: RouterId,
  routerState: RouterState,
  session: TerminalSession,
  output: string[],
  addressPlan: AddressPlan,
  physicalAssignment: PhysicalAssignment,
  fullState?: GameState
): CliExecutionResult {
  // Skip command echo for reload confirm/cancel (already echoed on first call)
  const isReloadConfirm = option.id === 'reload' && session.__reloadConfirm;
  if (!isReloadConfirm) {
    const cmd = option.generatesCommand || '';
    // Add blank line before command for visual separation if there's prior content
    const hasPriorContent = session.output.length > 2 || (session.output.length === 2 && session.output[1] !== '');
    if (hasPriorContent) {
      output.push('');
    }
    output.push(`${getPrompt(routerState.running.hostname, session.mode)}${cmd}`);
  }

  switch (option.id) {
    case 'copy-run-start':
      routerState.startup = deepClone(routerState.running);
      output.push('Destination filename [startup-config]?');
      output.push('Building configuration...');
      output.push('[OK]');
      break;

    case 'erase-start':
      routerState.startup = null;
      routerState.erasedSinceBoot = true;
      session.pendingConfirm = 'erase';
      output.push('Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]');
      session.output = [...session.output, ...output];
      return { newRouterState: routerState, newSession: session, outputLines: session.output, awaitingConfirm: 'erase' };

    case 'reload':
      // First confirmation prompt
      if (!session.pendingConfirm) {
        session.pendingConfirm = 'reload';
        output.push('Proceed with reload? [confirm]');
        session.output = [...session.output, ...output];
        return { newRouterState: routerState, newSession: session, outputLines: session.output, awaitingConfirm: 'reload' };
      }
      // If we get here with pendingConfirm, it means user clicked confirm
      if (session.__reloadConfirm === 'confirm') {
        session.pendingConfirm = undefined;
        session.__reloadConfirm = undefined;
      } else if (session.__reloadConfirm === 'cancel') {
        session.pendingConfirm = undefined;
        session.__reloadConfirm = undefined;
        output.push('Operación cancelada.');
        session.output = [...session.output, ...output];
        return { newRouterState: routerState, newSession: session, outputLines: session.output };
      } else {
        // No confirm/cancel - show prompt again
        output.push('Proceed with reload? [confirm]');
        session.output = [...session.output, ...output];
        return { newRouterState: routerState, newSession: session, outputLines: session.output, awaitingConfirm: 'reload' };
      }

      if (routerState.startup) {
        routerState.running = deepClone(routerState.startup);
      } else {
        // Empty config - reset to defaults
        const { wan, lan } = getInterfaceNamesForRole(routerId, physicalAssignment);
        const hasLoopback = routerId === 'R2' || routerId === 'R3';
        const loopbackNum = routerId === 'R2' ? '2' : '3';

        const interfaces: Record<string, any> = {
          [wan]: { ip: null, mask: null, shutdown: true },
          [lan]: { ip: null, mask: null, shutdown: true },
        };
        if (hasLoopback) {
          interfaces[`loopback ${loopbackNum}`] = { ip: null, mask: null, shutdown: false };
        }

        routerState.running = {
          hostname: routerState.running.hostname,
          interfaces,
          rip: { enabled: false, version: null, networks: [] },
        };
      }
      routerState.eraseReloadDone = routerState.erasedSinceBoot;
      routerState.erasedSinceBoot = false;
      session.mode = 'user';
      session.interfaceContext = undefined;

      // Boot messages
      output.push('System Bootstrap, Version 15.2, RELEASE SOFTWARE');
      output.push('Copyright (c) 1999-2020 by Cisco Systems, Inc.');
      output.push('Compiled Wed 15-Apr-20 12:34 by prod_rel_team');
      output.push('');
      output.push('Restricted Rights Legend');
      output.push('Use, duplication, or disclosure by the Government is');
      output.push('subject to restrictions as set forth in subparagraph');
      output.push('(c) of the Commercial Computer Software - Restricted');
      output.push('Rights clause at FAR sec. 52.227-19 and subparagraph');
      output.push('(c) (1) (ii) of the Rights in Technical Data and Computer');
      output.push('Software clause at DFARS sec. 252.227-7013.');
      output.push('');
      output.push(`${routerState.running.hostname} uptime is 0 minutes`);
      output.push('System returned to ROM by reload');
      output.push('System restarted at 00:00:00 UTC Mon Jan 1 2024');
      output.push('');
      output.push('Press RETURN to get started!');
      break;

    case 'shutdown':
      if (session.interfaceContext && routerState.running.interfaces[session.interfaceContext]) {
        routerState.running.interfaces[session.interfaceContext].shutdown = true;
      }
      break;

    case 'no-shutdown':
      if (session.interfaceContext && routerState.running.interfaces[session.interfaceContext]) {
        routerState.running.interfaces[session.interfaceContext].shutdown = false;
      }
      break;

    case 'version-1':
      routerState.running.rip.version = 1;
      routerState.running.rip.enabled = true;
      // Command echo already added at line 481, don't duplicate
      break;

    // Show commands - generate output from current state
    case 'show-running-config':
      output.push(...deriveConfigText(routerState.running));
      break;

    case 'show-startup-config':
      output.push(...deriveStartupConfigText(routerState.startup));
      break;

    case 'show-ip-route':
      if (fullState) {
        // Extract running configs from router states
        const allRunningConfigs = Object.fromEntries(
          Object.entries(fullState.routers as Record<RouterId, RouterState>).map(([id, state]) => [id, state.running])
        ) as Record<RouterId, RouterConfig>;
        output.push(...deriveIpRoute(
          routerState.running,
          routerId,
          allRunningConfigs,
          physicalAssignment,
          addressPlan,
          selectLinkStates(fullState.cables as Cable[])
        ));
      } else {
        output.push(...deriveIpRoute(routerState.running, routerId));
      }
      break;

    case 'show-ip-interface-brief':
      if (fullState) {
        output.push(...deriveIpInterfaceBrief(routerState.running, routerId, selectLinkStates(fullState.cables as Cable[])));
      } else {
        output.push(...deriveIpInterfaceBrief(routerState.running, routerId));
      }
      break;

    case 'ping':
      // Ping is handled via value-select, not execute
      // This case shouldn't be reached normally
      break;

    default:
      output.push('% Comando ejecutado (simulado)');
  }

  session.output = [...session.output, ...output];
  return { newRouterState: routerState, newSession: session, outputLines: session.output };
}

function handleValueSelect(
  option: CliMenuOption,
  routerState: RouterState,
  session: TerminalSession,
  output: string[],
  addressPlan: any
): CliExecutionResult {
  if (!option.valueType || option.valueType === 'show-type') {
    output.push('% Seleccione un tipo de show');
    session.output = [...session.output, ...output];
    return { newRouterState: routerState, newSession: session, outputLines: session.output };
  }

  let items: any[] = [];
  switch (option.valueType) {
    case 'ip-address':
      items = getValueList('ip-address', addressPlan);
      break;
    case 'network':
      items = getValueList('network', addressPlan);
      break;
    case 'ping-dest':
      items = getValueList('ping-dest', addressPlan);
      break;
    case 'mask':
      items = getValueList('mask', addressPlan);
      break;
    case 'hostname':
      items = getValueList('hostname', addressPlan);
      break;
  }

  if (option.id === 'no-network' && session.mode === 'config-router') {
    items = getConfiguredNetworks(routerState.running);
  }

  // Add Cancel option
  items = [...items, { value: 'CANCEL', label: 'Cancelar', description: 'Volver al menú' }];

  // For ip-address, store the interface context for the second step
  if (option.valueType === 'ip-address') {
    session.interfaceContext = session.interfaceContext; // Already set by transition to config-if
  }

  session.output = [...session.output, ...output];
  return {
    newRouterState: routerState,
    newSession: session,
    outputLines: session.output,
    awaitingValueSelect: {
      valueType: option.valueType,
      commandTemplate: option.generatesCommand || '',
    } as TerminalSession['awaitingValueSelect'],
  };
}

function handleHelp(option: CliMenuOption, mode: ExecMode, session: TerminalSession, output: string[]): CliExecutionResult {
  if (option.id === 'help') {
    output.push('CLI Simulado - Guía rápida:');
    output.push('  - Use los botones para navegar por los modos');
    output.push('  - Cada botón ejecuta el comando IOS equivalente');
    output.push('  - No se requiere tipear; los errores son solo semánticos');
    output.push('  - "enable" entra a modo privilegiado');
    output.push('  - "configure terminal" entra a configuración global');
    output.push('  - "interface X" configura una interfaz');
    output.push('  - "router rip" configura RIPv1');
    output.push('  - "copy running-config startup-config" guarda la config');
    output.push('  - "erase startup-config" + "reload" resetea el router');
    output.push('  - "end" vuelve a privilegiado desde cualquier config');
    output.push('  - "exit" baja un nivel o cierra sesión en USER');
  } else { // '?'
    output.push('Comandos disponibles en este modo:');
    const genericOptions: Record<ExecMode, string[]> = {
      user: ['enable', 'show ip route', 'show ip interface brief', 'help', 'exit'],
      privileged: ['configure terminal', 'show...', 'ping', 'copy running-config startup-config', 'erase startup-config', 'reload'],
      config: ['interface G0/0', 'interface G0/1', 'interface loopback', 'router rip', 'exit', 'end'],
      'config-if': ['ip address', 'shutdown', 'no shutdown', 'exit', 'end'],
      'config-router': ['network', 'no network', 'version 1', 'exit', 'end'],
    };
    for (const opt of genericOptions[mode] || []) {
      output.push(`  ${opt}`);
    }
  }
  session.output = [...session.output, ...output];
  return { newRouterState: {} as any, newSession: session, outputLines: session.output };
}

function handleExitSession(
  routerState: RouterState,
  session: TerminalSession,
  output: string[]
): CliExecutionResult {
  if (session.mode === 'user') {
    output.push('Sesión cerrada. Pulse Enter para continuar.');
    session.awaitingEnter = true;
    session.output = [...session.output, ...output];
    return { newRouterState: routerState, newSession: session, outputLines: session.output, sessionClosed: true };
  } else {
    // Exit from privileged/config modes goes down one level
    const modeOrder: ExecMode[] = ['user', 'privileged', 'config', 'config-if', 'config-router'];
    const currentIndex = modeOrder.indexOf(session.mode);
    if (currentIndex > 0) {
      session.mode = modeOrder[currentIndex - 1];
      if (session.mode !== 'config-if') {
        session.interfaceContext = undefined;
      }
    }
    output.push(`${getPrompt(routerState.running.hostname, session.mode)}exit`);
    session.output = [...session.output, ...output];
    return { newRouterState: routerState, newSession: session, outputLines: session.output };
  }
}

function handleConfirm(
  routerId: RouterId,
  routerState: RouterState,
  session: TerminalSession,
  output: string[],
  physicalAssignment: PhysicalAssignment
): CliExecutionResult {
  const confirmType = session.pendingConfirm!;
  session.pendingConfirm = undefined;

  if (confirmType === 'erase') {
    routerState.startup = null;
    routerState.erasedSinceBoot = true;
    output.push('[OK] Configuración de inicio borrada.');
  } else if (confirmType === 'reload') {
    // Reload is now handled in handleExecute with two-step confirmation
    // This shouldn't be reached normally, but handle gracefully
    if (routerState.startup) {
      routerState.running = deepClone(routerState.startup);
    } else {
      const { wan, lan } = getInterfaceNamesForRole(routerId, physicalAssignment);
      const hasLoopback = routerId === 'R2' || routerId === 'R3';
      const loopbackNum = routerId === 'R2' ? '2' : '3';

      const interfaces: Record<string, any> = {
        [wan]: { ip: null, mask: null, shutdown: true },
        [lan]: { ip: null, mask: null, shutdown: true },
      };
      if (hasLoopback) {
        interfaces[`loopback ${loopbackNum}`] = { ip: null, mask: null, shutdown: false };
      }

      routerState.running = {
        hostname: routerState.running.hostname,
        interfaces,
        rip: { enabled: false, version: null, networks: [] },
      };
    }
    routerState.eraseReloadDone = routerState.erasedSinceBoot;
    routerState.erasedSinceBoot = false;
    session.mode = 'user';
    session.interfaceContext = undefined;

    output.push('');
    output.push('System Bootstrap, Version 15.2, RELEASE SOFTWARE');
    output.push('Copyright (c) 1999-2020 by Cisco Systems, Inc.');
    output.push('Compiled Wed 15-Apr-20 12:34 by prod_rel_team');
    output.push('');
    output.push('Restricted Rights Legend');
    output.push('Use, duplication, or disclosure by the Government is');
    output.push('subject to restrictions as set forth in subparagraph');
    output.push('(c) of the Commercial Computer Software - Restricted');
    output.push('Rights clause at FAR sec. 52.227-19 and subparagraph');
    output.push('(c) (1) (ii) of the Rights in Technical Data and Computer');
    output.push('Software clause at DFARS sec. 252.227-7013.');
    output.push('');
    output.push(`${routerState.running.hostname} uptime is 0 minutes`);
    output.push('System returned to ROM by reload');
    output.push('System restarted at 00:00:00 UTC Mon Jan 1 2024');
    output.push('');
    output.push('Press RETURN to get started!');
  }

  session.output = [...session.output, ...output];
  return { newRouterState: routerState, newSession: session, outputLines: session.output };
}

function getPrompt(hostname: string, mode: ExecMode): string {
  switch (mode) {
    case 'user': return `${hostname}>`;
    case 'privileged': return `${hostname}#`;
    case 'config': return `${hostname}(config)#`;
    case 'config-if': return `${hostname}(config-if)#`;
    case 'config-router': return `${hostname}(config-router)#`;
    default: return `${hostname}#`;
  }
}

function getInterfaceNamesForRole(routerId: RouterId, physicalAssignment: PhysicalAssignment): { wan: string; lan: string } {
  const physicalLabel = physicalAssignment.routerRoles[routerId];
  return getInterfaceNames(physicalLabel);
}

// Need to import getInterfaceNames from cliMenu
import { getInterfaceNames } from './cliMenu';

// ==================== SESSION MANAGEMENT ====================

/**
 * Creates a new terminal session for a router.
 */
export function createTerminalSession(routerId: RouterId, routerState: RouterState): TerminalSession {
  return {
    routerId,
    mode: 'user',
    output: [`${routerState.running.hostname}>`, ''],
    awaitingEnter: false,
  };
}

/**
 * Invalidates a session (when console cable is moved/disconnected).
 */
export function invalidateSession(session: TerminalSession | null): TerminalSession | null {
  if (!session) return null;
  return {
    ...session,
    output: [...session.output, '', 'Conexión interrumpida. Pulse Enter para continuar.'],
    awaitingEnter: true,
  };
}