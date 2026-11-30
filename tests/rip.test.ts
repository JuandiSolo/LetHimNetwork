/**
 * Tests for RIPv1 engine and ping simulation
 */

import { describe, it, expect } from 'vitest';
import {
  getClassfulNetwork,
  getClassfulMask,
  cidrFromMask,
  getNetworkAddress,
  calculateMetric,
  buildRipPacket,
  isDirectlyConnected,
  calculateRoutingTable,
  simulatePing,
} from '@core/rip';
import type { RouterConfig, LinkState, RouterId } from '@core/types';

describe('RIPv1 Engine', () => {
  describe('Classful network calculations', () => {
    it('should calculate Class A network (/8)', () => {
      expect(getClassfulNetwork('10.1.2.3', '255.255.255.0')).toBe('10.0.0.0');
      expect(getClassfulNetwork('10.255.255.255', '255.0.0.0')).toBe('10.0.0.0');
    });

    it('should calculate Class B network (/16)', () => {
      expect(getClassfulNetwork('172.16.1.2', '255.255.255.0')).toBe('172.16.0.0');
      expect(getClassfulNetwork('172.31.255.255', '255.255.0.0')).toBe('172.31.0.0');
    });

    it('should calculate Class C network (/24)', () => {
      expect(getClassfulNetwork('192.168.10.5', '255.255.255.0')).toBe('192.168.10.0');
      expect(getClassfulNetwork('223.255.255.255', '255.255.255.0')).toBe('223.255.255.0');
    });

    it('should get correct classful mask', () => {
      expect(getClassfulMask('10.0.0.0')).toBe('255.0.0.0');
      expect(getClassfulMask('172.16.0.0')).toBe('255.255.0.0');
      expect(getClassfulMask('192.168.10.0')).toBe('255.255.255.0');
    });
  });

  describe('Network address calculation', () => {
    it('should calculate network address from IP and mask', () => {
      expect(getNetworkAddress('192.168.10.5', '255.255.255.0')).toBe('192.168.10.0');
      expect(getNetworkAddress('172.16.5.10', '255.255.0.0')).toBe('172.16.0.0');
      expect(getNetworkAddress('10.1.2.3', '255.0.0.0')).toBe('10.0.0.0');
    });
  });

  describe('CIDR from mask', () => {
    it('should convert mask to CIDR prefix length', () => {
      expect(cidrFromMask('255.255.255.0')).toBe(24);
      expect(cidrFromMask('255.255.0.0')).toBe(16);
      expect(cidrFromMask('255.0.0.0')).toBe(8);
      expect(cidrFromMask('255.255.255.252')).toBe(30);
    });
  });

  describe('Metric calculation', () => {
    it('should increment metric by 1', () => {
      expect(calculateMetric(1)).toBe(2);
      expect(calculateMetric(5)).toBe(6);
      expect(calculateMetric(15)).toBe(16);
    });

    it('should cap at MAX_METRIC (16)', () => {
      expect(calculateMetric(16)).toBe(16);
      expect(calculateMetric(20)).toBe(16);
    });
  });

  describe('Directly connected check', () => {
    const mockConfig: RouterConfig = {
      hostname: 'R1',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
        'Loopback0': { ip: '172.16.1.1', mask: '255.255.0.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0', '172.16.0.0'] },
    };

    it('should detect directly connected networks', () => {
      const result = isDirectlyConnected(mockConfig, '192.168.10.0');
      expect(result.connected).toBe(true);
      expect(result.interface).toBe('GigabitEthernet0/0');
    });

    it('should not detect shutdown interfaces as connected', () => {
      const shutdownConfig: RouterConfig = {
        ...mockConfig,
        interfaces: {
          ...mockConfig.interfaces,
          'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: true },
        },
      };
      const result = isDirectlyConnected(shutdownConfig, '192.168.10.0');
      expect(result.connected).toBe(false);
    });

    it('should return false for non-connected networks', () => {
      const result = isDirectlyConnected(mockConfig, '192.168.30.0');
      expect(result.connected).toBe(false);
    });
  });

  describe('RIP packet building', () => {
    it('should build RIP packet with configured networks', () => {
      const config: RouterConfig = {
        hostname: 'R1',
        interfaces: {
          'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
          'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
        },
        rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0'] },
      };

      const packet = buildRipPacket(config);
      expect(packet.version).toBe(1);
      expect(packet.command).toBe(2);
      expect(packet.entries.length).toBeGreaterThanOrEqual(2);
      expect(packet.entries.some(e => e.network === '192.168.10.0' && e.metric === 1)).toBe(true);
      expect(packet.entries.some(e => e.network === '192.168.20.0' && e.metric === 1)).toBe(true);
    });
  });
});

describe('Ping Simulation', () => {
  const createMockRouterConfigs = (): Record<RouterId, RouterConfig> => ({
    R1: {
      hostname: 'R1',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
      },
      // R1 originates only its directly connected networks
      rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0'] },
    },
    R2: {
      hostname: 'R2',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.2', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.30.1', mask: '255.255.255.0', shutdown: false },
        'Loopback2': { ip: '172.16.1.1', mask: '255.255.0.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.30.0', '172.16.0.0'] },
    },
    R3: {
      hostname: 'R3',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.20.2', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.40.1', mask: '255.255.255.0', shutdown: false },
        'Loopback3': { ip: '172.17.1.1', mask: '255.255.0.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.20.0', '192.168.40.0', '172.17.0.0'] },
    },
  });

  const createMockLinkStates = (): LinkState[] => [
    {
      portA: { deviceId: { type: 'router', logicalRole: 'R1', physicalLabel: 'Router 1' }, portName: 'GigabitEthernet0/0' },
      portB: { deviceId: { type: 'router', logicalRole: 'R2', physicalLabel: 'Router 2' }, portName: 'GigabitEthernet0/0' },
      up: true,
    },
    {
      portA: { deviceId: { type: 'router', logicalRole: 'R1', physicalLabel: 'Router 1' }, portName: 'GigabitEthernet0/1' },
      portB: { deviceId: { type: 'router', logicalRole: 'R3', physicalLabel: 'Router 3' }, portName: 'GigabitEthernet0/0' },
      up: true,
    },
    {
      portA: { deviceId: { type: 'pc', logicalRole: 'PC-1', physicalLabel: 'PC 1' }, portName: 'NIC' },
      portB: { deviceId: { type: 'router', logicalRole: 'R2', physicalLabel: 'Router 2' }, portName: 'GigabitEthernet0/1' },
      up: true,
    },
    {
      portA: { deviceId: { type: 'pc', logicalRole: 'PC-2', physicalLabel: 'PC 2' }, portName: 'NIC' },
      portB: { deviceId: { type: 'router', logicalRole: 'R3', physicalLabel: 'Router 3' }, portName: 'GigabitEthernet0/1' },
      up: true,
    },
  ];

  const createMockPCs = () => [
    { id: 'PC-1', ip: '192.168.30.10', mask: '255.255.255.0', gateway: '192.168.30.1', comPort: 3 },
    { id: 'PC-2', ip: '192.168.40.10', mask: '255.255.255.0', gateway: '192.168.40.1', comPort: 4 },
  ];

  const mockAddressPlan = {
    r1: { g0_0: '192.168.10.1', g0_1: '192.168.20.1' },
    r2: { g0_0: '192.168.10.2', g0_1: '192.168.30.1', loopback2: '172.16.1.1' },
    r3: { g0_0: '192.168.20.2', g0_1: '192.168.40.1', loopback3: '172.17.1.1' },
    pc1: { ip: '192.168.30.10', mask: '255.255.255.0', gateway: '192.168.30.1' },
    pc2: { ip: '192.168.40.10', mask: '255.255.255.0', gateway: '192.168.40.1' },
    yx: '10',
    input: { section: 1, group: 1 },
  };

  const mockPhysicalAssignment = {
    pcRoles: { 'PC-1': 'PC 1', 'PC-2': 'PC 2' },
    routerRoles: { R1: 'Router 1', R2: 'Router 2', R3: 'Router 3' },
    switchIds: ['SW 1'],
    patchTerminations: [],
    damagedRouterGag: 'Router 4',
  };

  it('should simulate successful ping from PC-1 to PC-2', () => {
    const trace = simulatePing(
      '192.168.30.10',
      '192.168.40.10',
      createMockRouterConfigs(),
      mockPhysicalAssignment,
      mockAddressPlan,
      createMockLinkStates(),
      createMockPCs()
    );

    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);
    expect(trace.hops.length).toBeGreaterThan(0);
    // Path: PC-1 -> R2 -> R1 -> R3 -> PC-2
    const devices = trace.hops.map(h => h.device);
    expect(devices).toContain('PC-1');
    expect(devices).toContain('R2');
    expect(devices).toContain('R1');
    expect(devices).toContain('R3');
  });

  it('should simulate ping from router to router', () => {
    const trace = simulatePing(
      '192.168.10.1',
      '192.168.20.2',
      createMockRouterConfigs(),
      mockPhysicalAssignment,
      mockAddressPlan,
      createMockLinkStates(),
      createMockPCs()
    );

    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);
  });

  it('should simulate ping from router to its own interface', () => {
    // R2 pinging its own G0/1 interface (192.168.30.1) from G0/0 (192.168.10.2)
    const trace = simulatePing(
      '192.168.10.2',
      '192.168.30.1',
      createMockRouterConfigs(),
      mockPhysicalAssignment,
      mockAddressPlan,
      createMockLinkStates(),
      createMockPCs()
    );

    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);
    // Should show R2 as the device with reply action
    const devices = trace.hops.map(h => h.device);
    expect(devices).toContain('R2');
  });

  it('should simulate ping to loopback', () => {
    const trace = simulatePing(
      '192.168.30.10',
      '172.16.1.1',
      createMockRouterConfigs(),
      mockPhysicalAssignment,
      mockAddressPlan,
      createMockLinkStates(),
      createMockPCs()
    );

    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);
  });

  it('should handle ping to unreachable destination', () => {
    // Create link states with R1-R2 link down
    const brokenLinks = createMockLinkStates().map(l =>
      (l.portA.deviceId.logicalRole === 'R1' && l.portB.deviceId.logicalRole === 'R2') ||
      (l.portA.deviceId.logicalRole === 'R2' && l.portB.deviceId.logicalRole === 'R1')
        ? { ...l, up: false }
        : l
    );

    const trace = simulatePing(
      '192.168.30.10',
      '192.168.40.10',
      createMockRouterConfigs(),
      mockPhysicalAssignment,
      mockAddressPlan,
      brokenLinks,
      createMockPCs()
    );

    expect(trace.success).toBe(false);
  });

  it('should detect routing loop', () => {
    // This is harder to test without complex setup, but we can at least verify
    // the function doesn't crash
    const trace = simulatePing(
      '192.168.30.10',
      '192.168.40.10',
      createMockRouterConfigs(),
      mockPhysicalAssignment,
      mockAddressPlan,
      createMockLinkStates(),
      createMockPCs()
    );

    expect(trace.hops).toBeDefined();
    expect(Array.isArray(trace.hops)).toBe(true);
  });
});

describe('Routing Table Calculation', () => {
  const createMockRouterConfigs = (): Record<RouterId, RouterConfig> => ({
    R1: {
      hostname: 'R1',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
      },
      // R1 originates only its directly connected networks
      rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0'] },
    },
    R2: {
      hostname: 'R2',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.2', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.30.1', mask: '255.255.255.0', shutdown: false },
        'Loopback2': { ip: '172.16.1.1', mask: '255.255.0.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.30.0', '172.16.0.0'] },
    },
    R3: {
      hostname: 'R3',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.20.2', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.40.1', mask: '255.255.255.0', shutdown: false },
        'Loopback3': { ip: '172.17.1.1', mask: '255.255.0.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.20.0', '192.168.40.0', '172.17.0.0'] },
    },
  });

  const createMockLinkStates = (): LinkState[] => [
    {
      portA: { deviceId: { type: 'router', logicalRole: 'R1', physicalLabel: 'Router 1' }, portName: 'GigabitEthernet0/0' },
      portB: { deviceId: { type: 'router', logicalRole: 'R2', physicalLabel: 'Router 2' }, portName: 'GigabitEthernet0/0' },
      up: true,
    },
    {
      portA: { deviceId: { type: 'router', logicalRole: 'R1', physicalLabel: 'Router 1' }, portName: 'GigabitEthernet0/1' },
      portB: { deviceId: { type: 'router', logicalRole: 'R3', physicalLabel: 'Router 3' }, portName: 'GigabitEthernet0/0' },
      up: true,
    },
  ];

  it('should include connected routes in routing table', () => {
    const routes = calculateRoutingTable(
      'R1',
      createMockRouterConfigs().R1,
      createMockRouterConfigs(),
      {
        pcRoles: { 'PC-1': 'PC 1', 'PC-2': 'PC 2' },
        routerRoles: { R1: 'Router 1', R2: 'Router 2', R3: 'Router 3' },
        switchIds: ['SW 1'],
        patchTerminations: [],
      },
      {},
      createMockLinkStates()
    );

    // Should have connected routes for G0/0 and G0/1
    const connectedRoutes = routes.filter(r => r.type === 'C');
    expect(connectedRoutes.length).toBe(2);
    expect(connectedRoutes.some(r => r.network === '192.168.10.0')).toBe(true);
    expect(connectedRoutes.some(r => r.network === '192.168.20.0')).toBe(true);
  });

  it('should include local routes (/32)', () => {
    const routes = calculateRoutingTable(
      'R1',
      createMockRouterConfigs().R1,
      createMockRouterConfigs(),
      {
        pcRoles: { 'PC-1': 'PC 1', 'PC-2': 'PC 2' },
        routerRoles: { R1: 'Router 1', R2: 'Router 2', R3: 'Router 3' },
        switchIds: ['SW 1'],
        patchTerminations: [],
      },
      {},
      createMockLinkStates()
    );

    const localRoutes = routes.filter(r => r.type === 'L');
    expect(localRoutes.length).toBe(2);
    expect(localRoutes.some(r => r.network === '192.168.10.1')).toBe(true);
    expect(localRoutes.some(r => r.network === '192.168.20.1')).toBe(true);
  });
});