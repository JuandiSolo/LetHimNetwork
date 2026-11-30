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

  // 1. Connected and Local routes (always present if interface up)
  for (const [name, iface] of Object.entries(routerConfig.interfaces)) {
    if (iface.ip && iface.mask && !iface.shutdown) {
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

  // Distance vector table: routerId -> network -> { metric, nextHop, interface }
  const distanceTable: Partial<Record<RouterId, Record<string, { metric: number; nextHop: string; interface: string }>>> = {};

  // Initialize distance table for all routers
  for (const rid of allRouterIds) {
    distanceTable[rid] = {};
    const rConfig = allRouterConfigs[rid];

    // Directly connected networks (metric 1)
    if (rConfig.interfaces) {
      for (const [ifaceName, iface] of Object.entries(rConfig.interfaces)) {
        if (iface.ip && iface.mask && !iface.shutdown) {
          const majorNet = getClassfulNetwork(iface.ip, iface.mask);
          if (!distanceTable[rid]![majorNet] || distanceTable[rid]![majorNet].metric > 1) {
            distanceTable[rid]![majorNet] = { metric: 1, nextHop: '0.0.0.0', interface: ifaceName };
          }
        }
      }
    }

    // Originated networks (metric 1)
    if (rConfig.rip && rConfig.rip.networks) {
      for (const network of rConfig.rip.networks) {
        if (!distanceTable[rid]![network] || distanceTable[rid]![network].metric > 1) {
          // Find which interface connects to this network
          let outInterface = '';
          if (rConfig.interfaces) {
            for (const [ifaceName, iface] of Object.entries(rConfig.interfaces)) {
              if (iface.ip && iface.mask && !iface.shutdown) {
                const majorNet = getClassfulNetwork(iface.ip, iface.mask);
                if (majorNet === network) {
                  outInterface = ifaceName;
                  break;
                }
              }
            }
          }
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
 */
function buildAdjacency(
  routerId: RouterId,
  linkStates: LinkState[],
  physicalAssignment: PhysicalAssignment,
  allRouterConfigs: Record<RouterId, RouterConfig>
): NeighborInfo[] {
  const neighbors: NeighborInfo[] = [];

  for (const link of linkStates) {
    if (!link.up) continue;

    const isOurPortA = link.portA.deviceId.logicalRole === routerId;
    const isOurPortB = link.portB.deviceId.logicalRole === routerId;

    if (isOurPortA) {
      const theirRole = link.portB.deviceId.logicalRole as RouterId;
      if (['R1', 'R2', 'R3'].includes(theirRole)) {
        const theirConfig = allRouterConfigs[theirRole];
        // Get their IP on the connecting interface
        const theirIface = theirConfig?.interfaces[link.portB.portName];
        if (theirIface?.ip) {
          neighbors.push({
            routerId: theirRole,
            ourInterface: link.portA.portName,
            theirInterface: link.portB.portName,
            nextHopIp: theirIface.ip,
          });
        }
      }
    } else if (isOurPortB) {
      const theirRole = link.portA.deviceId.logicalRole as RouterId;
      if (['R1', 'R2', 'R3'].includes(theirRole)) {
        const theirConfig = allRouterConfigs[theirRole];
        const theirIface = theirConfig?.interfaces[link.portA.portName];
        if (theirIface?.ip) {
          neighbors.push({
            routerId: theirRole,
            ourInterface: link.portB.portName,
            theirInterface: link.portA.portName,
            nextHopIp: theirIface.ip,
          });
        }
      }
    }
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
 */
export function simulatePing(
  sourceIp: string,
  destinationIp: string,
  allRouterConfigs: Record<RouterId, RouterConfig>,
  physicalAssignment: PhysicalAssignment,
  addressPlan: AddressPlan,
  linkStates: LinkState[],
  pcs: { id: string; ip: string; gateway: string }[]
): PingTrace {
  const hops: PingHop[] = [];
  let currentIp = sourceIp;
  let currentDevice: string;
  let currentInterface: string;
  let success = false;
  let replyReceived = false;

  // Ping to self - always succeeds
  if (sourceIp === destinationIp) {
    hops.push({ device: 'self', interface: 'self', action: 'reply', reason: 'Ping to self' });
    return { source: sourceIp, destination: destinationIp, hops, success: true, replyReceived: true };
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
    // Check if both connect to SW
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

  // Determine source device
  let sourceDevice = '';
  let sourceInterface = '';

  // Check if source is a PC
  const pcSource = pcs.find(p => p.ip === sourceIp);
  if (pcSource) {
    sourceDevice = pcSource.id;
    sourceInterface = 'NIC';
    currentDevice = pcSource.id;
    currentInterface = 'NIC';
    hops.push({ device: pcSource.id, interface: 'NIC', action: 'forward', reason: 'Origin' });

    // PC sends to gateway - check physical link first
    const gateway = pcSource.gateway;
    const gatewayRouter = findRouterByInterfaceIp(gateway, allRouterConfigs);
    if (gatewayRouter) {
      // Check physical connectivity: PC must be linked to gateway router via switch
      const pcRole = pcSource.id; // 'PC-1' or 'PC-2'
      const routerRole = gatewayRouter.routerId; // 'R1', 'R2', 'R3'
      if (!hasPhysicalLink(pcRole, routerRole)) {
        hops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'No physical link to gateway' });
        return { source: sourceIp, destination: destinationIp, hops, success: false, replyReceived: false };
      }
      // Also check router interface is not shutdown
      const routerConfig = allRouterConfigs[routerRole as RouterId];
      const ifaceConfig = routerConfig?.interfaces[gatewayRouter.interfaceName];
      if (ifaceConfig?.shutdown) {
        hops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'Gateway interface shutdown' });
        return { source: sourceIp, destination: destinationIp, hops, success: false, replyReceived: false };
      }
      currentIp = gateway;
      currentDevice = gatewayRouter.routerId;
      currentInterface = gatewayRouter.interfaceName;
      hops.push({ device: currentDevice, interface: currentInterface, action: 'forward', reason: 'Gateway' });
    } else {
      hops.push({ device: pcSource.id, interface: 'NIC', action: 'drop', reason: 'Gateway not found' });
      return { source: sourceIp, destination: destinationIp, hops, success: false, replyReceived: false };
    }
  } else {
    // Source is a router interface
    const routerSource = findRouterByInterfaceIp(sourceIp, allRouterConfigs);
    if (routerSource) {
      currentDevice = routerSource.routerId;
      currentInterface = routerSource.interfaceName;
      hops.push({ device: currentDevice, interface: currentInterface, action: 'forward', reason: 'Origin' });
    } else {
      return { source: sourceIp, destination: destinationIp, hops, success: false, replyReceived: false };
    }
  }

  // Trace path through routers
  const traceResult = tracePath(
    currentIp,
    destinationIp,
    allRouterConfigs,
    linkStates,
    physicalAssignment,
    hops,
    pcs
  );

  hops.push(...traceResult.hops);
  success = traceResult.success;
  const lastDevice = traceResult.lastDevice;
  const lastInterface = traceResult.lastInterface;

  // If reached destination, simulate reply (reverse path)
  if (success) {
    // For reply, start from the router interface that reached the destination
    // Find the router interface IP for the last hop
    const lastRouterConfig = allRouterConfigs[lastDevice as RouterId];
    let replySourceIp = '';
    if (lastRouterConfig && lastRouterConfig.interfaces[lastInterface]) {
      replySourceIp = lastRouterConfig.interfaces[lastInterface].ip || '';
    }

    if (replySourceIp) {
      const replyResult = tracePath(
        replySourceIp,
        sourceIp,
        allRouterConfigs,
        linkStates,
        physicalAssignment,
        [],
        pcs
      );

      if (replyResult.success) {
        replyReceived = true;
        // Add reply hops (simplified - just mark as reply)
        for (const hop of replyResult.hops) {
          hops.push({ ...hop, action: 'reply' });
        }
      }
    }
  }

  return {
    source: sourceIp,
    destination: destinationIp,
    hops,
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
  pcs: { id: string; ip: string; gateway: string }[]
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
  pcs: { id: string; ip: string; gateway: string }[] = []
): TraceResult {
  let currentIp = fromIp;
  let currentDevice = '';
  let currentInterface = '';
  let visited = new Set<string>();

  // Find starting router
  let routerInfo = findRouterByInterfaceIp(currentIp, allRouterConfigs);
  if (!routerInfo) {
    return { hops: [{ device: 'unknown', interface: 'unknown', action: 'drop', reason: 'Source router not found' }], success: false, lastDevice: '', lastInterface: '' };
  }

  currentDevice = routerInfo.routerId;
  currentInterface = routerInfo.interfaceName;

  // Check if destination is directly connected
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

  // Check if destination is a PC
  // (simplified - assume we know PC gateways from addressPlan)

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

    // Calculate routing table for this router
    const routes = calculateRoutingTable(currentDevice as RouterId, routerConfig, allRouterConfigs, physicalAssignment, {} as any, linkStates);

    // Find matching route
    let matchedRoute: RouteEntry | null = null;
    for (const route of routes) {
      const destNum = ipToNumber(toIp);
      const netNum = ipToNumber(route.network);
      const maskNum = ipToNumber(route.mask);

      if ((destNum & maskNum) === (netNum & maskNum)) {
        if (!matchedRoute || route.metric < matchedRoute.metric) {
          matchedRoute = route;
        }
      }
    }

    // Also check default route (not in RIPv1 but for completeness)
    if (!matchedRoute) {
      // Check connected interfaces
      for (const [name, iface] of Object.entries(routerConfig.interfaces)) {
        if (iface.ip && iface.mask && !iface.shutdown) {
          const destNum = ipToNumber(toIp);
          const netNum = ipToNumber(getNetworkAddress(iface.ip, iface.mask));
          const maskNum = ipToNumber(iface.mask);
          if ((destNum & maskNum) === (netNum & maskNum)) {
            matchedRoute = {
              network: getNetworkAddress(iface.ip, iface.mask),
              mask: iface.mask,
              nextHop: '0.0.0.0',
              interface: name,
              metric: 0,
              type: 'C',
            };
            break;
          }
        }
      }
    }

    if (!matchedRoute) {
      hops.push({ device: currentDevice, interface: currentInterface, action: 'drop', reason: 'No route to destination' });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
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
            // Validate physical connectivity: PC must be connected to this router interface via switch
            if (!isPcPhysicallyConnectedToRouterInterface(toIp, currentDevice as RouterId, matchedRoute.interface, linkStates, pcs)) {
              hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: 'No physical link to destination PC' });
              return { hops, success: false, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
            }
          }
          // Destination is on this interface
          hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'reply', reason: 'Destination on connected network' });
          return { hops, success: true, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
        }
      }
      // Otherwise, we're at the last router before destination
      // Need to find which interface connects to destination
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'forward', reason: 'Forward to connected network' });
      return { hops, success: true, lastDevice: currentDevice, lastInterface: matchedRoute.interface };
    }

    // Forward to next hop
    hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'forward', reason: `Forward to ${matchedRoute.nextHop}` });

    // Find next router
    const nextRouterInfo = findRouterByInterfaceIp(matchedRoute.nextHop, allRouterConfigs);
    if (!nextRouterInfo) {
      hops.push({ device: currentDevice, interface: matchedRoute.interface, action: 'drop', reason: `Next hop ${matchedRoute.nextHop} not found` });
      return { hops, success: false, lastDevice: currentDevice, lastInterface: currentInterface };
    }

    currentDevice = nextRouterInfo.routerId;
    currentInterface = nextRouterInfo.interfaceName;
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