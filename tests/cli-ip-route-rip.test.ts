/**
 * Test show ip route with RIP routes using full topology
 */
import { describe, it, expect } from 'vitest';
import { executeCliOption, createTerminalSession } from '@core/cli';
import { createInitialRouterState } from '@core/cliMenu';
import { createPhysicalAssignment } from '@core/scenario';
import type { AddressPlan, RouterConfig, RouterState, RouterId } from '@core/types';

describe('CLI Show IP Route with RIP', () => {
  const seed = 12345;
  const physicalAssignment = createPhysicalAssignment(seed);

  const mockAddressPlan: AddressPlan = {
    r1: { g0_0: '192.168.10.1', g0_1: '192.168.20.1' },
    r2: { g0_0: '192.168.10.2', g0_1: '192.168.30.1', loopback2: '172.16.1.1' },
    r3: { g0_0: '192.168.20.2', g0_1: '192.168.40.1', loopback3: '172.17.1.1' },
    pc1: { ip: '192.168.30.10', mask: '255.255.255.0', gateway: '192.168.30.1' },
    pc2: { ip: '192.168.40.10', mask: '255.255.255.0', gateway: '192.168.40.1' },
    yx: '10',
    input: { section: 1, group: 1 },
  };

  const mockPCs = [
    { id: 'PC-1', ip: '192.168.30.10', mask: '255.255.255.0', gateway: '192.168.30.1', comPort: 3 },
    { id: 'PC-2', ip: '192.168.40.10', mask: '255.255.255.0', gateway: '192.168.40.1', comPort: 4 },
  ];

  const mockLinkStates = [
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

  const createFullState = (routerConfigs: Record<string, RouterConfig>) => ({
    routers: Object.fromEntries(
      Object.entries(routerConfigs).map(([id, config]) => [id, { running: config, startup: null, eraseReloadDone: false, erasedSinceBoot: false }])
    ) as Record<RouterId, RouterState>,
    physicalAssignment,
    addressPlan: mockAddressPlan,
    cables: mockLinkStates.map(l => ({ endA: l.portA, endB: l.portB, seated: l.up, type: 'straight' })),
    pcs: mockPCs,
  });

  it('should show RIP routes in show ip route with full topology', () => {
    // Create router configs with RIP enabled and networks configured
    const routerConfigs: Record<string, RouterConfig> = {
      R1: {
        hostname: 'R1',
        interfaces: {
          'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
          'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
        },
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
    };

    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running = routerConfigs.R1;

    const session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    const fullState = createFullState(routerConfigs);

    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'show-ip-route',
      physicalAssignment,
      mockAddressPlan,
      undefined,
      undefined,
      fullState
    );

    console.log('Output lines:');
    result.newSession.output.forEach((line, i) => console.log(`${i}: ${line}`));

    // Should contain the command echo
    expect(result.newSession.output.some(l => l.includes('show ip route'))).toBe(true);

    // Should contain connected routes
    expect(result.newSession.output.some(l => l.includes('C    192.168.10.0/24'))).toBe(true);
    expect(result.newSession.output.some(l => l.includes('C    192.168.20.0/24'))).toBe(true);

    // Should contain local routes
    expect(result.newSession.output.some(l => l.includes('L    192.168.10.1/32'))).toBe(true);
    expect(result.newSession.output.some(l => l.includes('L    192.168.20.1/32'))).toBe(true);

    // Should contain RIP routes (R) with metrics and next-hops
    const ripRoutes = result.newSession.output.filter(l => l.startsWith('R    '));
    expect(ripRoutes.length).toBeGreaterThan(0);

    // R1 should learn 192.168.30.0/24 via R2 (192.168.10.2)
    expect(result.newSession.output.some(l => l.includes('R    192.168.30.0/24 [120/2] via 192.168.10.2'))).toBe(true);

    // R1 should learn 192.168.40.0/24 via R3 (192.168.20.2)
    expect(result.newSession.output.some(l => l.includes('R    192.168.40.0/24 [120/2] via 192.168.20.2'))).toBe(true);

    // R1 should learn 172.16.0.0/16 via R2
    expect(result.newSession.output.some(l => l.includes('R    172.16.0.0/16 [120/2] via 192.168.10.2'))).toBe(true);

    // R1 should learn 172.17.0.0/16 via R3
    expect(result.newSession.output.some(l => l.includes('R    172.17.0.0/16 [120/2] via 192.168.20.2'))).toBe(true);
  });

  it('should not crash when router configs have undefined rip', () => {
    const routerConfigs: Record<string, RouterConfig> = {
      R1: {
        hostname: 'R1',
        interfaces: {
          'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
          'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
        },
        rip: { enabled: false, version: null, networks: [] },
      },
      R2: {
        hostname: 'R2',
        interfaces: {
          'GigabitEthernet0/0': { ip: '192.168.10.2', mask: '255.255.255.0', shutdown: false },
        },
        // rip is undefined - should not crash
      },
    };

    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running = routerConfigs.R1;

    const session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    const fullState = createFullState(routerConfigs);

    // This should not throw
    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'show-ip-route',
      physicalAssignment,
      mockAddressPlan,
      undefined,
      undefined,
      fullState
    );

    expect(result.newSession.output.some(l => l.includes('show ip route'))).toBe(true);
    expect(result.newSession.output.some(l => l.includes('C    192.168.10.0/24'))).toBe(true);
  });
});