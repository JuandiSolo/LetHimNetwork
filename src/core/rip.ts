/**
 * RIPv1 Engine - Pure TypeScript implementation.
 * Periodic updates, route calculation, split horizon, poison reverse.
 * No side effects, deterministic from router state + topology.
 */

import type {
  RouterId,
  RouterConfig,
  RouterState,
  RouteEntry,
  LinkState,
  PhysicalAssignment,
  AddressPlan,
} from './types';
import { getInterfaceNames } from './cliMenu';
import { selectCabledInterfaces, selectCabledInterfacesFromLinks, isLoopback, canonicalIfName } from './physical';

// ==================== TYPES ====================

export interface RipPacket {
  version: 1;
  command: 1 | 2; // 1=request, 2=response
  entries: RipEntry[];
}

export interface RipEntry {
  network: string;    // Major network (classful), e.g., "192.168.10.0"
  metric: number;     // 1-16 (16 = unreachable)
}

export interface RipUpdateResult {
  routeChanges: RouteChange[];
  newRoutes: RouteEntry[];
  removedRoutes: RouteEntry[];
  updatedRoutes: RouteEntry[];
}

export interface RouteChange {
  type: 'added' | 'removed' | 'updated' | 'metric-changed';
  network: string;
  oldMetric?: number;
  newMetric?: number;
  nextHop?: string;
  interface?: string;
}

/**
 * RIPv1 timers (simplified for simulation)
 */
export const RIP_TIMERS = {
  UPDATE_INTERVAL: 30,      // seconds between periodic updates
  INVALID_TIMER: 180,       // seconds before route marked invalid
  HOLD_DOWN: 180,           // seconds in hold-down
  FLUSH_TIMER: 240,         // seconds before route flushed
  MAX_METRIC: 16,           // unreachable
};

// ==================== HELPER FUNCTIONS ====================

/**
 * Get classful network from IP/mask (RIPv1 is classful)
 */
export function getClassfulNetwork(ip: string, mask: string): string {
  const ipParts = ip.split('.').map(Number);
  const firstOctet = ipParts[0];

  if (firstOctet < 128) {
    // Class A: /8
    return `${ipParts[0]}.0.0.0`;
  } else if (firstOctet < 192) {
    // Class B: /16
    return `${ipParts[0]}.${ipParts[1]}.0.0`;
  } else {
    // Class C: /24
    return `${ipParts[0]}.${ipParts[1]}.${ipParts[2]}.0`;
  }
}

/**
 * Get the major network for a directly connected interface
 */
export function getConnectedMajorNetwork(config: RouterConfig, interfaceName: string): string | null {
  const iface = config.interfaces[interfaceName];
  if (!iface || !iface.ip || !iface.mask || iface.shutdown) return null;
  return getClassfulNetwork(iface.ip, iface.mask);
}

/**
 * Check if a network is directly connected
 */
export function isDirectlyConnected(config: RouterConfig, network: string): { connected: boolean; interface?: string; nextHop?: string } {
  for (const [name, iface] of Object.entries(config.interfaces)) {
    if (iface.ip && iface.mask && !iface.shutdown) {
      const net = getClassfulNetwork(iface.ip, iface.mask);
      if (net === network) {
        return { connected: true, interface: name, nextHop: iface.ip };
      }
    }
  }
  return { connected: false };
}

/**
 * Calculate metric to a network (hop count)
 * Directly connected = 1, each hop adds 1
 */
export function calculateMetric(currentMetric: number): number {
  return Math.min(currentMetric + 1, RIP_TIMERS.MAX_METRIC);
}

/**
 * Find the owner of an IP address in the topology
 * Returns { kind: 'router', routerId, interfaceName } | { kind: 'pc', pcId } | null
 */
export function ownerOf(
  ip: string,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  pcs: { id: string; ip: string; mask: string; gateway: string }[]
): { kind: 'router'; routerId: RouterId; interfaceName: string } | { kind: 'pc'; pcId: string } | null {
  // Check router interfaces
  for (const [routerId, config] of Object.entries(allRouterConfigs)) {
    for (const [ifName, iface] of Object.entries(config.interfaces)) {
      if (iface.ip === ip) {
        return { kind: 'router', routerId: routerId as RouterId, interfaceName: ifName };
      }
    }
  }
  // Check PCs
  const pc = pcs.find(p => p.ip === ip);
  if (pc) {
    return { kind: 'pc', pcId: pc.id };
  }
  return null;
}

/**
 * Get the outgoing interface IP for a router to reach a destination
 * Uses the router's routing table to pick the correct source IP
 */
export function getSourceIpForDestination(
  routerId: RouterId,
  destinationIp: string,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  physicalAssignment: PhysicalAssignment,
  addressPlan: AddressPlan,
  linkStates: LinkState[]
): string | null {
  const routerConfig = allRouterConfigs[routerId];
  if (!routerConfig) return null;

  // Check if destination is on a directly connected interface
  for (const [ifName, iface] of Object.entries(routerConfig.interfaces)) {
    if (iface.ip && iface.mask && !iface.shutdown) {
      const destNum = ipToNumber(destinationIp);
      const netNum = ipToNumber(getNetworkAddress(iface.ip, iface.mask));
      const maskNum = ipToNumber(iface.mask);
      if ((destNum & maskNum) === (netNum & maskNum)) {
        return iface.ip; // Use this interface's IP
      }
    }
  }

  // Use routing table to find best path
  const routes = calculateRoutingTable(routerId, routerConfig, allRouterConfigs, physicalAssignment, addressPlan, linkStates);

  let matchedRoute: RouteEntry | null = null;
  for (const route of routes) {
    const destNum = ipToNumber(destinationIp);
    const netNum = ipToNumber(route.network);
    const maskNum = ipToNumber(route.mask);
    if ((destNum & maskNum) === (netNum & maskNum)) {
      if (!matchedRoute) {
        matchedRoute = route;
      } else {
        // Longest prefix match (P1 - §3.4)
        const currentPrefixLen = cidrFromMask(matchedRoute.mask);
        const newPrefixLen = cidrFromMask(route.mask);
        if (newPrefixLen > currentPrefixLen) {
          matchedRoute = route;
        }
      }
    }
  }

  if (matchedRoute) {
    // Return the IP of the outgoing interface
    const outIface = routerConfig.interfaces[matchedRoute.interface];
    if (outIface && outIface.ip) {
      return outIface.ip;
    }
  }

  // Fallback: first up interface
  for (const [, iface] of Object.entries(routerConfig.interfaces)) {
    if (iface.ip && !iface.shutdown) return iface.ip;
  }
  return null;
}

// ==================== RIP ENGINE ====================

/**
 * Build RIP packet from router's configured networks (what this router advertises)
 */
export function buildRipPacket(config: RouterConfig): RipPacket {
  const entries: RipEntry[] = [];

  // Advertise configured RIP networks
  for (const network of config.rip.networks) {
    // Metric for directly connected = 1
    const directlyConnected = isDirectlyConnected(config, network);
    entries.push({
      network,
      metric: directlyConnected.connected ? 1 : RIP_TIMERS.MAX_METRIC,
    });
  }

  // Also advertise directly connected networks that aren't explicitly configured
  // (RIPv1 auto-summarizes at classful boundaries)
  for (const [name, iface] of Object.entries(config.interfaces)) {
    if (iface.ip && iface.mask && !iface.shutdown) {
      const majorNet = getClassfulNetwork(iface.ip, iface.mask);
      if (!config.rip.networks.includes(majorNet)) {
        // Check if already added
        if (!entries.some(e => e.network === majorNet)) {
          entries.push({ network: majorNet, metric: 1 });
        }
      }
    }
  }

  return {
    version: 1,
    command: 2, // response
    entries,
  };
}

/**
 * Process incoming RIP packet from neighbor
 * Applies split horizon and poison reverse
 */
export function processRipPacket(
  routerConfig: RouterConfig,
  neighborIp: string,
  neighborInterface: string,
  packet: RipPacket
): RipUpdateResult {
  const result: RipUpdateResult = {
    routeChanges: [],
    newRoutes: [],
    removedRoutes: [],
    updatedRoutes: [],
  };

  // For each entry in the packet
  for (const entry of packet.entries) {
    const network = entry.network;
    const receivedMetric = entry.metric;
    const calculatedMetric = calculateMetric(receivedMetric);

    // Skip if metric is unreachable
    if (calculatedMetric >= RIP_TIMERS.MAX_METRIC) {
      // Poison reverse: if we learned this route from this neighbor, poison it back
      // (handled by split horizon logic below)
      continue;
    }

    // Check if directly connected
    const directInfo = isDirectlyConnected(routerConfig, network);
    if (directInfo.connected) {
      // Don't learn routes to directly connected networks from neighbors
      continue;
    }

    // Check if this network is in our RIP config (we originate it)
    const weOriginate = routerConfig.rip.networks.includes(network);
    if (weOriginate) {
      // We originate this network, don't learn from others
      continue;
    }

    // SPLIT HORIZON: Don't advertise a route back to the neighbor we learned it from
    // This is handled in buildRipPacketForNeighbor

    // For now, we'll add/update the route
    // In a full implementation, we'd track next-hop and interface
    // Here we just track that the route exists
    result.routeChanges.push({
      type: 'added',
      network,
      newMetric: calculatedMetric,
      nextHop: neighborIp,
      interface: neighborInterface,
    });
  }

  return result;
}

/**
 * Build RIP packet for a specific neighbor (apply split horizon)
 * Split horizon: don't advertise routes learned from this neighbor back to them
 * Poison reverse: advertise with metric 16 routes learned from this neighbor
 */
export function buildRipPacketForNeighbor(
  config: RouterConfig,
  neighborInterface: string,
  neighborIp: string,
  learnedRoutes: Map<string, { metric: number; nextHop: string; interface: string }>
): RipPacket {
  const entries: RipEntry[] = [];

  // Advertise configured networks
  for (const network of config.rip.networks) {
    const directlyConnected = isDirectlyConnected(config, network);
    const learned = learnedRoutes.get(network);

    if (learned && learned.interface === neighborInterface && learned.nextHop === neighborIp) {
      // SPLIT HORIZON with POISON REVERSE: advertise with metric 16
      entries.push({ network, metric: RIP_TIMERS.MAX_METRIC });
    } else {
      entries.push({ network, metric: directlyConnected.connected ? 1 : RIP_TIMERS.MAX_METRIC });
    }
  }

  // Advertise directly connected networks not in RIP config
  for (const [name, iface] of Object.entries(config.interfaces)) {
    if (iface.ip && iface.mask && !iface.shutdown) {
      const majorNet = getClassfulNetwork(iface.ip, iface.mask);
      if (!config.rip.networks.includes(majorNet)) {
        if (!entries.some(e => e.network === majorNet)) {
          const learned = learnedRoutes.get(majorNet);
          if (learned && learned.interface === neighborInterface && learned.nextHop === neighborIp) {
            entries.push({ network: majorNet, metric: RIP_TIMERS.MAX_METRIC });
          } else {
            entries.push({ network: majorNet, metric: 1 });
          }
        }
      }
    }
  }

  return { version: 1, command: 2, entries };
}

/**
 * Calculate full routing table for a router (connected + RIP)
 * This is called when generating "show ip route" output
 * Connected/Local routes only appear for interfaces with physical carrier (up/up)
 */
export function calculateRoutingTable(
  routerId: RouterId,
  routerConfig: RouterConfig,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  physicalAssignment: PhysicalAssignment,
  addressPlan: AddressPlan,
  linkStates: LinkState[]
): RouteEntry[] {
  const routes: RouteEntry[] = [];

  // Compute cabled interfaces (interfaces with physical carrier)
  const cabledInterfaces = selectCabledInterfacesFromLinks(linkStates);

  // 1. Connected and Local routes (only if interface has carrier - up/up)
  for (const [name, iface] of Object.entries(routerConfig.interfaces)) {
    if (iface.ip && iface.mask && !iface.shutdown) {
      const ifaceKey = `${routerId}|${canonicalIfName(name)}`;
      const hasCarrier = cabledInterfaces.has(ifaceKey) || isLoopback(name);

      if (!hasCarrier) continue; // Interface down/down - no connected route

      const network = getNetworkAddress(iface.ip, iface.mask);
      const prefixLen = cidrFromMask(iface.mask);

      // Connected route
      routes.push({
        network,
        mask: iface.mask,
        nextHop: '0.0.0.0',
        interface: name,
        metric: 0,
        type: 'C',
      });

      // Local route (/32)
      routes.push({
        network: iface.ip,
        mask: '255.255.255.255',
        nextHop: '0.0.0.0',
        interface: name,
        metric: 0,
        type: 'L',
      });
    }
  }

  // 2. RIP routes (if RIP enabled)
  if (routerConfig.rip.enabled && routerConfig.rip.networks.length > 0) {
    const ripRoutes = calculateRipRoutes(
      routerId,
      routerConfig,
      allRouterConfigs,
      physicalAssignment,
      addressPlan,
      linkStates
    );
    routes.push(...ripRoutes);
  }

  return routes;
}

/**
 * Calculate RIP routes by simulating RIP convergence using Bellman-Ford
 */
export function calculateRipRoutes(
  routerId: RouterId,
  routerConfig: RouterConfig,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  physicalAssignment: PhysicalAssignment,
  addressPlan: AddressPlan,
  linkStates: LinkState[]
): RouteEntry[] {
  // Build adjacency from linkStates
  const adjacency = buildAdjacency(routerId, linkStates, physicalAssignment, allRouterConfigs);

  // Get all routers in the topology
  const allRouterIds = Object.keys(allRouterConfigs) as RouterId[];
  const routerCount = allRouterIds.length;

  // Get all major networks in the topology
  const allNetworks = getAllMajorNetworks(allRouterConfigs);

  // Compute cabled interfaces for all routers (for checking carrier)
  const cabledInterfaces = selectCabledInterfacesFromLinks(linkStates);

  // Distance vector table: routerId -> network -> { metric, nextHop, interface }
  const distanceTable: Partial<Record<RouterId, Record<string, { metric: number; nextHop: string; interface: string }>>> = {};

  // Initialize distance table for all routers
  for (const rid of allRouterIds) {
    distanceTable[rid] = {};
    const rConfig = allRouterConfigs[rid];

    // Only networks in rip.networks are advertised (RIPv1)
    // A connected network is only in the distance vector if its classful network is in rip.networks
    // AND the interface has physical carrier (up/up)
    if (rConfig.rip && rConfig.rip.enabled && rConfig.rip.networks && rConfig.interfaces) {
      for (const network of rConfig.rip.networks) {
        // Find which interface connects to this network
        let outInterface = '';
        for (const [ifaceName, iface] of Object.entries(rConfig.interfaces)) {
          if (iface.ip && iface.mask && !iface.shutdown) {
            const majorNet = getClassfulNetwork(iface.ip, iface.mask);
            if (majorNet === network) {
              // Check if this interface has carrier
              const ifaceKey = `${rid}|${canonicalIfName(ifaceName)}`;
              const hasCarrier = cabledInterfaces.has(ifaceKey) || isLoopback(ifaceName);
              if (!hasCarrier) {
                outInterface = ''; // No carrier, don't advertise
              } else {
                outInterface = ifaceName;
              }
              break;
            }
          }
        }
        if (outInterface && (!distanceTable[rid]![network] || distanceTable[rid]![network].metric > 1)) {
          distanceTable[rid]![network] = { metric: 1, nextHop: '0.0.0.0', interface: outInterface };
        }
      }
    }
  }

  // Build adjacency for all routers
  const allAdjacency: Partial<Record<RouterId, NeighborInfo[]>> = {};
  for (const rid of allRouterIds) {
    allAdjacency[rid] = buildAdjacency(rid, linkStates, physicalAssignment, allRouterConfigs);
  }

  // Bellman-Ford: iterate up to routerCount-1 times
  for (let iter = 0; iter < routerCount - 1; iter++) {
    let changed = false;

    for (const rid of allRouterIds) {
      const adj = allAdjacency[rid];
      if (!adj) continue;

      for (const neighbor of adj) {
        const neighborDist = distanceTable[neighbor.routerId];
        if (!neighborDist) continue;

        // For each network the neighbor knows about
        for (const [network, route] of Object.entries(neighborDist)) {
          // Don't learn routes to networks we originate or are directly connected to
          if (isDirectlyConnected(allRouterConfigs[rid], network).connected) continue;
          if (allRouterConfigs[rid].rip.networks.includes(network)) continue;

          // Split horizon: don't learn from neighbor if we would send back to them
          // (Simplified: skip if neighbor's nextHop is us)
          if (route.nextHop !== '0.0.0.0') {
            // Check if route's nextHop is our IP on the connecting interface
            const ourIface = allRouterConfigs[rid].interfaces[neighbor.ourInterface];
            if (ourIface?.ip === route.nextHop) continue;
          }

          const newMetric = Math.min(route.metric + 1, RIP_TIMERS.MAX_METRIC);

          if (newMetric < RIP_TIMERS.MAX_METRIC) {
            const current = distanceTable[rid]?.[network];
            if (!current || newMetric < current.metric) {
              if (!distanceTable[rid]) distanceTable[rid] = {};
              distanceTable[rid]![network] = {
                metric: newMetric,
                nextHop: neighbor.nextHopIp,
                interface: neighbor.ourInterface,
              };
              changed = true;
            }
          }
        }
      }
    }

    if (!changed) break; // Converged
  }

  // Build result routes for the requesting router
  const routes: RouteEntry[] = [];
  const myDistances = distanceTable[routerId];
  if (!myDistances) return routes;

  for (const [network, route] of Object.entries(myDistances)) {
    // Skip directly connected (handled by calculateRoutingTable)
    if (isDirectlyConnected(routerConfig, network).connected) continue;
    // Skip originated networks
    if (routerConfig.rip.networks.includes(network)) continue;
    // Skip unreachable
    if (route.metric >= RIP_TIMERS.MAX_METRIC) continue;

    const mask = getClassfulMask(network);
    routes.push({
      network,
      mask,
      nextHop: route.nextHop,
      interface: route.interface,
      metric: route.metric,
      type: 'R',
    });
  }

  return routes;
}

interface NeighborInfo {
  routerId: RouterId;
  ourInterface: string;
  theirInterface: string;
  nextHopIp: string;
}

/**
 * Build adjacency list from link states
 * RIPv1 solo habla con vecinos en la MISMA subred, con RIP activo y con `network` que cubra la interfaz,
 * en ambos extremos. (Un switch compartido NO convierte a R2 y R3 en vecinos.)
 * ADDED: Both interfaces must have physical carrier (up/up) to form adjacency.
 */
function buildAdjacency(
  routerId: RouterId,
  linkStates: LinkState[],
  _physicalAssignment: PhysicalAssignment,
  allRouterConfigs: Record<RouterId, RouterConfig>
): NeighborInfo[] {
  const neighbors: NeighborInfo[] = [];
  const mine = allRouterConfigs[routerId];

  // Compute cabled interfaces for this router (interfaces with physical carrier)
  const cabledInterfaces = selectCabledInterfacesFromLinks(linkStates);

  // RIPv1 solo habla con vecinos en la MISMA subred, con RIP activo y con `network` que cubra la interfaz,
  // en ambos extremos. (Un switch compartido NO convierte a R2 y R3 en vecinos.)
  const ripOnIface = (cfg: RouterConfig | undefined, ifName: string): { ip: string; net: string } | null => {
    const i = cfg?.interfaces[ifName];
    if (!cfg || !i || !i.ip || !i.mask || i.shutdown || !cfg.rip.enabled) return null;
    if (!cfg.rip.networks.includes(getClassfulNetwork(i.ip, i.mask))) return null;
    // We'll check carrier after finding the link
    return { ip: i.ip, net: getNetworkAddress(i.ip, i.mask) };
  };

  for (const link of linkStates) {
    if (!link.up) continue;
    const aIsMe = link.portA.deviceId.logicalRole === routerId;
    const bIsMe = link.portB.deviceId.logicalRole === routerId;
    if (!aIsMe && !bIsMe) continue;
    const our = aIsMe ? link.portA : link.portB;
    const their = aIsMe ? link.portB : link.portA;
    const theirRole = their.deviceId.logicalRole as RouterId;
    if (!['R1', 'R2', 'R3'].includes(theirRole) || theirRole === routerId) continue;

    const o = ripOnIface(mine, our.portName);
    const t = ripOnIface(allRouterConfigs[theirRole], their.portName);
    if (!o || !t || o.net !== t.net) continue;

    // Check both interfaces have physical carrier (up/up)
    const ourIfaceKey = `${routerId}|${canonicalIfName(our.portName)}`;
    const theirIfaceKey = `${theirRole}|${canonicalIfName(their.portName)}`;
    const ourHasCarrier = cabledInterfaces.has(ourIfaceKey) || isLoopback(our.portName);
    const theirHasCarrier = cabledInterfaces.has(theirIfaceKey) || isLoopback(their.portName);
    if (!ourHasCarrier || !theirHasCarrier) continue;

    // Also check neighbor interface is not shutdown
    const theirIface = allRouterConfigs[theirRole]?.interfaces[their.portName];
    if (theirIface?.shutdown) continue;

    neighbors.push({ routerId: theirRole, ourInterface: our.portName, theirInterface: their.portName, nextHopIp: t.ip });
  }
  return neighbors;
}

function getAllMajorNetworks(configs: Record<RouterId, RouterConfig>): string[] {
  const networks = new Set<string>();

  for (const config of Object.values(configs)) {
    // Guard: config.rip might be undefined
    if (config.rip && config.rip.networks) {
      for (const network of config.rip.networks) {
        networks.add(network);
      }
    }
    // Guard: config.interfaces might be undefined
    if (config.interfaces) {
      for (const [, iface] of Object.entries(config.interfaces)) {
        if (iface.ip && iface.mask && !iface.shutdown) {
          networks.add(getClassfulNetwork(iface.ip, iface.mask));
        }
      }
    }
  }

  return Array.from(networks);
}

// ==================== PING SIMULATION ====================

export interface PingTrace {
  source: string;
  destination: string;
  hops: PingHop[];
  success: boolean;
  replyReceived: boolean;
}

export interface PingHop {
  device: string;
  interface: string;
  action: 'forward' | 'drop' | 'reply';
  reason?: string;
}

/**
 * Simulate a ping from source to destination through the network
 * Returns trace of hops for H7 monitor animation
 *
 * NEW: Uses owner-based return path - forward goes to destination owner,
 * reply comes back from destination owner using ITS routing table.
 */
export function simulatePing(
  sourceIp: string,
  destinationIp: string,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  physicalAssignment: PhysicalAssignment,
  addressPlan: AddressPlan,
  linkStates: LinkState[],
  pcs: { id: string; ip: string; mask: string; gateway: string }[]
): PingTrace {
  const hops: PingHop[] = [];
  let success = false;
  let replyReceived = false;

  // Ping to self - always succeeds
  if (sourceIp === destinationIp) {
    hops.push({ device: 'self', interface: 'self', action: 'reply', reason: 'Ping to self' });
    return { source: sourceIp, destination: destinationIp, hops, success: true, replyReceived: true };
  }

  // Find destination owner
  const destOwner = ownerOf(destinationIp, allRouterConfigs, pcs);
  if (!destOwner) {
    // No one owns this IP - timeout (not unreachable)
    hops.push({ device: 'unknown', interface: 'unknown', action: 'drop', reason: 'Destination host timed out' });
    return { source: sourceIp, destination: destinationIp, hops, success: false, replyReceived: false };
  }

  // Helper: check if two logical devices have a physical link path through seated cables
  function hasPhysicalLink(deviceA: string, deviceB: string): boolean {
    // Direct link
    for (const link of linkStates) {
      if (!link.up) continue;
      const roleA = link.portA.deviceId.logicalRole;
      const roleB = link.portB.deviceId.logicalRole;
      if ((roleA === deviceA && roleB === deviceB) || (roleA === deviceB && roleB === deviceA)) {
        return true;
      }
    }
    // Indirect via switch (PC -> Switch -> Router)
    let aConnectsToSW = false;
    let bConnectsToSW = false;
    for (const link of linkStates) {
      if (!link.up) continue;
      const roleA = link.portA.deviceId.logicalRole;
      const roleB = link.portB.deviceId.logicalRole;
      if ((roleA === deviceA && roleB === 'SW') || (roleA === 'SW' && roleB === deviceA)) {
        aConnectsToSW = true;
      }
      if ((roleA === deviceB && roleB === 'SW') || (roleA === 'SW' && roleB === deviceB)) {
        bConnectsToSW = true;
      }
    }
    return aConnectsToSW && bConnectsToSW;
  }

  // Helper: check if IP is in same subnet as PC
  function isGatewayInSameSubnet(pcIp: string, pcMask: string, gatewayIp: string): boolean {
    const pcNet = getNetworkAddress(pcIp, pcMask);
    const gwNet = getNetworkAddress(gatewayIp, pcMask);
    return pcNet === gwNet;
  }

  // ========== FORWARD PATH (source -> destination owner) ==========
  let forwardHops: PingHop[] = [];
  let forwardSuccess = false;
  let forwardLastDevice = '';
  let forwardLastInterface = '';

  // Determine source device
  const pcSource = pcs.find(p => p.ip === sourceIp);
  let forwardCurrentIp = sourceIp;
  let forwardCurrentDevice = '';
  let forwardCurrentInterface = '';

  if (pcSource) {
    // Source is a PC
    forwardCurrentDevice = pcSource.id;
    forwardCurrentInterface = 'NIC';
    forwardHops.push({ device: pcSource.id, interface: 'NIC', action: 'forward', reason: 'Origin' });

    // PC sends to gateway
    const gateway = pcSource.gateway;

    // Validate gateway is in same subnet as PC
    if (!isGatewayInSameSubnet(pcSource.ip, pcSource.mask, gateway)) {
      forwardHops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'Gateway not in same subnet' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }

    const gatewayRouter = findRouterByInterfaceIp(gateway, allRouterConfigs);
    if (!gatewayRouter) {
      forwardHops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'Gateway not found' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }

    // Check physical connectivity to gateway router
    if (!hasPhysicalLink(pcSource.id, gatewayRouter.routerId)) {
      forwardHops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'No physical link to gateway' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    // Check gateway interface not shutdown
    const routerConfig = allRouterConfigs[gatewayRouter.routerId as RouterId];
    if (routerConfig?.interfaces[gatewayRouter.interfaceName]?.shutdown) {
      forwardHops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'Gateway interface shutdown' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }

    forwardCurrentIp = gateway;
    forwardCurrentDevice = gatewayRouter.routerId;
    forwardCurrentInterface = gatewayRouter.interfaceName;
    forwardHops.push({ device: forwardCurrentDevice, interface: forwardCurrentInterface, action: 'forward', reason: 'Gateway' });
  } else {
    // Source is a router interface - pick correct source IP by outgoing interface
    const routerSource = findRouterByInterfaceIp(sourceIp, allRouterConfigs);
    if (!routerSource) {
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    forwardCurrentDevice = routerSource.routerId;
    forwardCurrentInterface = routerSource.interfaceName;
    forwardHops.push({ device: forwardCurrentDevice, interface: forwardCurrentInterface, action: 'forward', reason: 'Origin' });
  }

  // Trace forward path to destination owner
  const forwardTrace = tracePath(
    forwardCurrentIp,
    destinationIp,
    allRouterConfigs,
    linkStates,
    physicalAssignment,
    forwardHops,
    pcs
  );

  forwardHops = forwardTrace.hops;
  forwardSuccess = forwardTrace.success;
  forwardLastDevice = forwardTrace.lastDevice;
  forwardLastInterface = forwardTrace.lastInterface;

  if (!forwardSuccess) {
    return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
  }

  // ========== REPLY PATH (destination owner -> source) ==========
  // Determine reply source IP (owner's interface IP toward source)
  let replySourceIp: string;
  let replyOriginDevice: string;
  let replyOriginInterface: string;
  let replyStartFromRouter = false; // true if we need to start tracePath from router interface
  let replyStartRouterIp = '';
  let replyStartRouterId = '';
  let replyStartRouterIface = '';

  if (destOwner.kind === 'router') {
    const ownerConfig = allRouterConfigs[destOwner.routerId];
    const ownerIface = ownerConfig.interfaces[destOwner.interfaceName];
    if (!ownerIface || !ownerIface.ip) {
      forwardHops.push({ device: destOwner.routerId, interface: destOwner.interfaceName, action: 'drop', reason: 'Destination interface has no IP' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    // Check if owner interface is shutdown
    if (ownerIface.shutdown) {
      forwardHops.push({ device: destOwner.routerId, interface: destOwner.interfaceName, action: 'drop', reason: 'Destination interface shutdown' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    replySourceIp = ownerIface.ip;
    replyOriginDevice = destOwner.routerId;
    replyOriginInterface = destOwner.interfaceName;
  } else if (destOwner.kind === 'pc') {
    // Destination is a PC
    const pc = pcs.find(p => p.id === destOwner.pcId);
    if (!pc) {
      forwardHops.push({ device: 'unknown', interface: 'unknown', action: 'drop', reason: 'Destination PC not found' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    // Validate PC gateway in same subnet
    if (!isGatewayInSameSubnet(pc.ip, pc.mask, pc.gateway)) {
      forwardHops.push({ device: pc.id, interface: 'NIC', action: 'drop', reason: 'Gateway not in same subnet' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    // Check physical link from PC to its gateway
    const pcGatewayRouter = findRouterByInterfaceIp(pc.gateway, allRouterConfigs);
    if (!pcGatewayRouter || !hasPhysicalLink(pc.id, pcGatewayRouter.routerId)) {
      forwardHops.push({ device: pc.id, interface: 'NIC', action: 'drop', reason: 'No physical link to gateway' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    if (allRouterConfigs[pcGatewayRouter.routerId as RouterId]?.interfaces[pcGatewayRouter.interfaceName]?.shutdown) {
      forwardHops.push({ device: pc.id, interface: 'NIC', action: 'drop', reason: 'Gateway interface shutdown' });
      return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
    }
    replySourceIp = pc.ip;
    replyOriginDevice = pc.id;
    replyOriginInterface = 'NIC';
    // For PC reply, we need to trace from the gateway router, not from PC IP
    replyStartFromRouter = true;
    replyStartRouterIp = pc.gateway;
    replyStartRouterId = pcGatewayRouter.routerId;
    replyStartRouterIface = pcGatewayRouter.interfaceName;
  } else {
    // Exhaustive check - should never happen (destOwner is router|pc|null, null handled above)
    const _exhaustive: never = destOwner;
    return { source: sourceIp, destination: destinationIp, hops: forwardHops, success: false, replyReceived: false };
  }

  // Add the reply origin hop
  forwardHops.push({ device: replyOriginDevice, interface: replyOriginInterface, action: 'reply', reason: 'Reply from destination' });

  // If reply originates from PC, add the PC->gateway hop and start tracePath from gateway
  let replyTraceHops: PingHop[] = [];
  let replyTraceSuccess = false;

  if (replyStartFromRouter) {
    // PC sends reply to its gateway
    const pc = pcs.find(p => p.id === (destOwner as { kind: 'pc'; pcId: string }).pcId)!;
    forwardHops.push({ device: replyStartRouterId, interface: replyStartRouterIface, action: 'reply', reason: 'Reply via gateway' });
    // Trace from gateway router back to source
    const replyTrace = tracePath(
      replyStartRouterIp,
      sourceIp,
      allRouterConfigs,
      linkStates,
      physicalAssignment,
      [],
      pcs
    );
    replyTraceHops = replyTrace.hops;
    replyTraceSuccess = replyTrace.success;
  } else {
    // Reply originates from router - tracePath from router interface
    const replyTrace = tracePath(
      replySourceIp,
      sourceIp,
      allRouterConfigs,
      linkStates,
      physicalAssignment,
      [],
      pcs
    );
    replyTraceHops = replyTrace.hops;
    replyTraceSuccess = replyTrace.success;
  }

  if (replyTraceSuccess) {
    replyReceived = true;
    success = true;
    // Add reply hops
    for (const hop of replyTraceHops) {
      forwardHops.push({ ...hop, action: 'reply' });
    }
  } else {
    // Reply failed - add drop hops as reply
    for (const hop of replyTraceHops) {
      forwardHops.push({ ...hop, action: 'reply' });
    }
  }

  return {
    source: sourceIp,
    destination: destinationIp,
    hops: forwardHops,
    success,
    replyReceived,
  };
}

interface TraceResult {
  hops: PingHop[];
  success: boolean;
  lastDevice: string;
  lastInterface: string;
}

// Helper: check if a PC is physically connected to a router interface
// Supports both direct PC-to-router and PC->SW->router topologies
function isPcPhysicallyConnectedToRouterInterface(
  pcIp: string,
  routerId: RouterId,
  interfaceName: string,
  linkStates: LinkState[],
  pcs: { id: string; ip: string; mask: string; gateway: string }[]
): boolean {
  const pc = pcs.find(p => p.ip === pcIp);
  if (!pc) return false;

  // Check for direct PC-to-router link OR PC->SW->router path
  for (const link of linkStates) {
    if (!link.up) continue;
    const roleA = link.portA.deviceId.logicalRole;
    const roleB = link.portB.deviceId.logicalRole;
    const portA = link.portA.portName;
    const portB = link.portB.portName;

    // Direct PC-to-router link
    if ((roleA === pc.id && roleB === routerId && portB === interfaceName) ||
        (roleB === pc.id && roleA === routerId && portA === interfaceName)) {
      return true;
    }

    // PC -> SW link
    if ((roleA === pc.id && roleB === 'SW') || (roleA === 'SW' && roleB === pc.id)) {
      // Now check if this SW connects to the router interface
      for (const link2 of linkStates) {
        if (!link2.up) continue;
        const roleA2 = link2.portA.deviceId.logicalRole;
        const roleB2 = link2.portB.deviceId.logicalRole;
        const portA2 = link2.portA.portName;
        const portB2 = link2.portB.portName;

        if ((roleA2 === 'SW' && roleB2 === routerId && portB2 === interfaceName) ||
            (roleB2 === 'SW' && roleA2 === routerId && portA2 === interfaceName)) {
          return true;
        }
      }
    }
  }

  return false;
}

function tracePath(
  fromIp: string,
  toIp: string,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  linkStates: LinkState[],
  physicalAssignment: PhysicalAssignment,
  hops: PingHop[],
  pcs: { id: string; ip: string; mask: string; gateway: string }[] = []
): TraceResult {
  let currentIp = fromIp;
  let currentDevice = '';
  let currentInterface = '';
  let visited = new Set<string>();

  // Compute cabled interfaces from linkStates (interfaces with carrier)
  const cabledInterfaces = selectCabledInterfacesFromLinks(linkStates);

  // Find starting router
  let routerInfo = findRouterByInterfaceIp(currentIp, allRouterConfigs);
  if (!routerInfo) {
    return { hops: [{ device: 'unknown', interface: 'unknown', action: 'drop', reason: 'Source router not found' }], success: false, lastDevice: '', lastInterface: '' };
  }

  currentDevice = routerInfo.routerId;
  currentInterface = routerInfo.interfaceName;

  // Check if destination is directly connected (same router)
  const destRouterInfo = findRouterByInterfaceIp(toIp, allRouterConfigs);
  const isDirectlyConnected = destRouterInfo && destRouterInfo.routerId === currentDevice;

  if (isDirectlyConnected) {
    // Destination is on same router
    return {
      hops: [{ device: currentDevice, interface: destRouterInfo!.interfaceName, action: 'reply', reason: 'Directly connected' }],
      success: true,
      lastDevice: currentDevice,
      lastInterface: destRouterInfo!.interfaceName,
    };
  }

  // Route through network
  const maxHops = 10;
  for (let i = 0; i < maxHops; i++) {
    const loopKey = `${currentDevice}:${currentIp}:${toIp}`;
    if (visited.has(loopKey)) {
      hops.push({ device: currentDevice, interface: currentInterface, action: 'drop', reason: 'Routing loop detected' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
    }
    visited.add(loopKey);

    const routerConfig = allRouterConfigs[currentDevice as RouterId];
    if (!routerConfig) {
      hops.push({ device: currentDevice, interface: currentInterface, action: 'drop', reason: 'Router config not found' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
    }

    // CHECK: Does this router own the destination IP? (Local interface on THIS router)
    // This must be checked at EVERY hop, not just the first router
    const isLocalIp = Object.values(routerConfig.interfaces).some(i => i.ip === toIp);
    if (isLocalIp) {
      // Destination is a local interface on this router - check if interface has carrier
      const localIface = Object.entries(routerConfig.interfaces).find(([, i]) => i.ip === toIp);
      if (localIface) {
        const ifaceName = localIface[0];
        const ifaceKey = `${currentDevice}|${canonicalIfName(ifaceName)}`;
        const hasCarrier = cabledInterfaces.has(ifaceKey) || isLoopback(ifaceName);

        if (!hasCarrier) {
          // Interface has no carrier - drop packet (destination unreachable)
          hops.push({ device: currentDevice, interface: ifaceName, action: 'drop', reason: 'Local interface down (no carrier)' });
          return { hops, success: false, lastDevice: currentDevice, lastInterface: ifaceName };
        }

        // Interface has carrier - reply directly
        hops.push({ device: currentDevice, interface: ifaceName, action: 'reply', reason: 'Local interface' });
        return { hops, success: true, lastDevice: currentDevice, lastInterface: ifaceName };
      }
    }

    // Calculate routing table for this router
    const routes = calculateRoutingTable(currentDevice as RouterId, routerConfig, allRouterConfigs, physicalAssignment, {} as any, linkStates);

    // Find matching route - longest prefix match when metrics equal
    let matchedRoute: RouteEntry | null = null;
    for (const route of routes) {
      const destNum = ipToNumber(toIp);
      const netNum = ipToNumber(route.network);
      const maskNum = ipToNumber(route.mask);

      if ((destNum & maskNum) === (netNum & maskNum)) {
        if (!matchedRoute ||
            route.metric < matchedRoute.metric ||
            (route.metric === matchedRoute.metric &&
             cidrFromMask(route.mask) > cidrFromMask(matchedRoute.mask))) {
          matchedRoute = route;
        }
      }
    }

    // Also check connected interfaces (directly connected) - with longest prefix match
    for (const [name, iface] of Object.entries(routerConfig.interfaces)) {
      if (iface.ip && iface.mask && !iface.shutdown) {
        const destNum = ipToNumber(toIp);
        const netNum = ipToNumber(getNetworkAddress(iface.ip, iface.mask));
        const maskNum = ipToNumber(iface.mask);
        if ((destNum & maskNum) === (netNum & maskNum)) {
          const candidateRoute = {
            network: getNetworkAddress(iface.ip, iface.mask),
            mask: iface.mask,
            nextHop: '0.0.0.0',
            interface: name,
            metric: 0,
            type: 'C' as const,
          };
          // Longest prefix match: prefer more specific mask when metric is equal or better
          if (!matchedRoute ||
              candidateRoute.metric < matchedRoute.metric ||
              (candidateRoute.metric === matchedRoute.metric &&
               cidrFromMask(candidateRoute.mask) > cidrFromMask(matchedRoute.mask))) {
            matchedRoute = candidateRoute;
          }
        }
      }
    }

    if (!matchedRoute) {
      hops.push({ device: currentDevice, interface: currentInterface, action: 'drop', reason: 'No route to destination' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
    }

    // Check if OUTGOING interface has carrier (physical link)
    const outIfaceKey = `${currentDevice}|${matchedRoute.interface}`;
    if (!cabledInterfaces.has(outIfaceKey)) {
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'Output interface down (no carrier)' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
    }

    if (matchedRoute.nextHop === '0.0.0.0') {
      // Directly connected - check if destination is on this network
      const iface = routerConfig.interfaces[matchedRoute.interface];
      if (iface && iface.ip && iface.mask) {
        const destNum = ipToNumber(toIp);
        const netNum = ipToNumber(getNetworkAddress(iface.ip, iface.mask));
        const maskNum = ipToNumber(iface.mask);
        if ((destNum & maskNum) === (netNum & maskNum)) {
          // Destination is on this interface - check if it's a PC and validate physical link
          const isPcDestination = pcs.some(p => p.ip === toIp);
          if (isPcDestination) {
            // Validate physical connectivity: PC must be connected to this router interface
            if (!isPcPhysicallyConnectedToRouterInterface(toIp, currentDevice as RouterId, matchedRoute.interface, linkStates, pcs)) {
              hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'No physical link to destination PC' });
              return { hops, success: false, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
            }
            // Add PC hop for forward path
            const pc = pcs.find(p => p.ip === toIp);
            if (pc) {
              hops.push({ device: pc.id, interface: 'NIC', action: 'reply', reason: 'Destination PC reached' });
            }
            return { hops, success: true, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
          }
          // Check if destination is a local router interface IP (on this router)
          const isLocalRouterIp = Object.values(routerConfig.interfaces).some(i => i.ip === toIp);
          if (isLocalRouterIp) {
            hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'reply', reason: 'Local interface' });
            return { hops, success: true, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
          }
          // Check if destination is another router's interface IP on THIS same network
          // (e.g., R1's G0/1 connected to R3's G0/0 on 192.168.20.0/24)
          let neighborRouterIpInfo: { routerId: string; interfaceName: string; shutdown: boolean } | null = null;
          for (const [rid, cfg] of Object.entries(allRouterConfigs)) {
            if (rid === currentDevice) continue;
            for (const [ifName, iface] of Object.entries(cfg.interfaces)) {
              if (iface.ip === toIp) {
                neighborRouterIpInfo = { routerId: rid, interfaceName: ifName, shutdown: !!iface.shutdown };
                break;
              }
            }
            if (neighborRouterIpInfo) break;
          }
          if (neighborRouterIpInfo) {
            // Check if neighbor interface is shutdown
            if (neighborRouterIpInfo.shutdown) {
              hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'Neighbor router interface shutdown' });
              return { hops, success: false, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
            }
            // Directly reachable on this network - forward and reply
            hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'forward', reason: 'Forward to neighbor router on connected network' });
            // The neighbor router will reply
            hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'reply', reason: 'Neighbor router replied' });
            return { hops, success: true, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
          }
          // Destination is on this interface but not a known PC or router - non-existent host (case I)
          // In a real network, this would ARP and timeout. We simulate timeout.
          hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'Destination host unreachable (timeout)' });
          return { hops, success: false, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
        }
      }
      // Otherwise, we're at the last router before destination
      // Need to find which interface connects to destination
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'forward', reason: 'Forward to connected network' });
      return { hops, success: true, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
    }

    // Forward to next hop - check if next hop interface has carrier
    const nextHopRouterInfo = findRouterByInterfaceIp(matchedRoute.nextHop, allRouterConfigs);
    if (!nextHopRouterInfo) {
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: `Next hop ${matchedRoute.nextHop} not found` });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
    }
    // Check neighbor interface is not shutdown
    const nextHopRouterConfig = allRouterConfigs[nextHopRouterInfo.routerId];
    const nextHopIfaceConfig = nextHopRouterConfig?.interfaces[nextHopRouterInfo.interfaceName];
    if (nextHopIfaceConfig?.shutdown) {
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'Next hop interface shutdown' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
    }
    const nextHopIfaceKey = `${nextHopRouterInfo.routerId}|${nextHopRouterInfo.interfaceName}`;
    if (!cabledInterfaces.has(nextHopIfaceKey)) {
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'Next hop interface down (no carrier)' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
    }

    hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'forward', reason: `Forward to ${matchedRoute.nextHop}` });

    currentDevice = nextHopRouterInfo.routerId;
    currentInterface = nextHopRouterInfo.interfaceName;
    currentIp = matchedRoute.nextHop;
  }

  hops.push({ device: currentDevice, interface: currentInterface, action: 'drop', reason: 'Max hops exceeded' });
  return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
}

function findRouterByInterfaceIp(ip: string, configs: Record<RouterId, RouterConfig>): { routerId: RouterId; interfaceName: string } | null {
  for (const [routerId, config] of Object.entries(configs)) {
    for (const [name, iface] of Object.entries(config.interfaces)) {
      if (iface.ip === ip) {
        return { routerId: routerId as RouterId, interfaceName: name };
      }
    }
  }
  return null;
}

export function ipToNumber(ip: string): number {
  const octets = ip.split('.').map(o => parseInt(o, 10));
  return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
}

export function cidrFromMask(mask: string): number {
  const parts = mask.split('.').map(Number);
  return parts.reduce((sum, octet) => sum + octet.toString(2).split('1').length - 1, 0);
}

export function getNetworkAddress(ip: string, mask: string): string {
  const ipParts = ip.split('.').map(Number);
  const maskParts = mask.split('.').map(Number);
  return ipParts.map((octet, i) => octet & maskParts[i]).join('.');
}

export function getClassfulMask(network: string): string {
  const parts = network.split('.').map(Number);
  const firstOctet = parts[0];

  if (firstOctet < 128) return '255.0.0.0';
  if (firstOctet < 192) return '255.255.0.0';
  return '255.255.255.0';
}

// ==================== EXPORTS ====================

export type { RouteEntry, LinkState };