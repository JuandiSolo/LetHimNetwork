import { describe, it, expect, beforeEach } from 'vitest';
import { gradeLab } from '@core/grading';
import { selectLinkStates } from '@core/physical';
import type { GameState, AddressPlan, PhysicalAssignment, Cable, RouterState, RouterConfig, PCState } from '@core/types';
import { initialState } from '@core/reducer';

// Helper to create a valid base state
function createBaseState(overrides: Partial<GameState> = {}): GameState {
  const plan: AddressPlan = {
    r1: { g0_0: '192.168.10.1', g0_1: '192.168.20.1' },
    r2: { g0_0: '192.168.10.2', g0_1: '192.168.30.1', loopback2: '172.16.1.1' },
    r3: { g0_0: '192.168.20.2', g0_1: '192.168.40.1', loopback3: '172.17.1.1' },
    pc1: { ip: '192.168.30.11', mask: '255.255.255.0', gateway: '192.168.30.1' },
    pc2: { ip: '192.168.40.11', mask: '255.255.255.0', gateway: '192.168.40.1' },
    yx: '11',
    input: { section: 1, group: 1 },
  };

  const pa: PhysicalAssignment = {
    pcRoles: { 'PC-1': 'PC 1', 'PC-2': 'PC 2' },
    routerRoles: { R1: 'Router 1', R2: 'Router 2', R3: 'Router 3' },
    switchIds: ['SW 1'],
    patchTerminations: [],
  };

  const baseRouterConfig: RouterConfig = {
    hostname: '',
    interfaces: {
      GigabitEthernet0_0: { ip: null, mask: null, shutdown: true },
      GigabitEthernet0_1: { ip: null, mask: null, shutdown: true },
      'loopback 2': { ip: null, mask: null, shutdown: true },
      'loopback 3': { ip: null, mask: null, shutdown: true },
    },
    rip: { enabled: false, version: 1, networks: [] },
  };

  // The actual router config uses canonical names with slash (GigabitEthernet0/0, GigabitEthernet0/1)
  // Fix the base config to match
  const canonicalRouterConfig: RouterConfig = {
    hostname: '',
    interfaces: {
      'GigabitEthernet0/0': { ip: null, mask: null, shutdown: true },
      'GigabitEthernet0/1': { ip: null, mask: null, shutdown: true },
      'loopback 2': { ip: null, mask: null, shutdown: true },
      'loopback 3': { ip: null, mask: null, shutdown: true },
    },
    rip: { enabled: false, version: 1, networks: [] },
  };

  const baseRouterState: RouterState = {
    running: { ...canonicalRouterConfig },
    startup: null,
    eraseReloadDone: false,
    erasedSinceBoot: false,
  };

  const cables: Cable[] = [
    // R2 G0/0 <-> R1 G0/0
    { id: 'c1', type: 'crossover', endA: { deviceId: { type: 'router', logicalRole: 'R2', physicalLabel: 'Router 2' }, portName: 'GigabitEthernet0/0' }, endB: { deviceId: { type: 'router', logicalRole: 'R1', physicalLabel: 'Router 1' }, portName: 'GigabitEthernet0/0' }, color: '#ff0000', seated: true },
    // R1 G0/1 <-> R3 G0/0
    { id: 'c2', type: 'crossover', endA: { deviceId: { type: 'router', logicalRole: 'R1', physicalLabel: 'Router 1' }, portName: 'GigabitEthernet0/1' }, endB: { deviceId: { type: 'router', logicalRole: 'R3', physicalLabel: 'Router 3' }, portName: 'GigabitEthernet0/0' }, color: '#ff0000', seated: true },
    // PC-1 -> PP-1 DESK
    { id: 'c3', type: 'straight', endA: { deviceId: { type: 'pc', logicalRole: 'PC-1', physicalLabel: 'PC 1' }, portName: 'NIC' }, endB: { deviceId: { type: 'patch-panel', logicalRole: 'PP-1', physicalLabel: 'Patch Panel 1' }, portName: 'A01', face: 'DESK' }, color: '#00ff00', seated: true },
    // PP-1 RACK -> SW
    { id: 'c4', type: 'straight', endA: { deviceId: { type: 'patch-panel', logicalRole: 'PP-1', physicalLabel: 'Patch Panel 1' }, portName: 'A01', face: 'RACK' }, endB: { deviceId: { type: 'switch', logicalRole: 'SW', physicalLabel: 'SW 1' }, portName: '1' }, color: '#00ff00', seated: true },
    // SW -> R2 G0/1
    { id: 'c5', type: 'straight', endA: { deviceId: { type: 'switch', logicalRole: 'SW', physicalLabel: 'SW 1' }, portName: '2' }, endB: { deviceId: { type: 'router', logicalRole: 'R2', physicalLabel: 'Router 2' }, portName: 'GigabitEthernet0/1' }, color: '#00ff00', seated: true },
    // PC-2 -> PP-2 DESK
    { id: 'c6', type: 'straight', endA: { deviceId: { type: 'pc', logicalRole: 'PC-2', physicalLabel: 'PC 2' }, portName: 'NIC' }, endB: { deviceId: { type: 'patch-panel', logicalRole: 'PP-2', physicalLabel: 'Patch Panel 2' }, portName: 'A01', face: 'DESK' }, color: '#00ff00', seated: true },
    // PP-2 RACK -> SW
    { id: 'c7', type: 'straight', endA: { deviceId: { type: 'patch-panel', logicalRole: 'PP-2', physicalLabel: 'Patch Panel 2' }, portName: 'A01', face: 'RACK' }, endB: { deviceId: { type: 'switch', logicalRole: 'SW', physicalLabel: 'SW 1' }, portName: '3' }, color: '#00ff00', seated: true },
    // SW -> R3 G0/1
    { id: 'c8', type: 'straight', endA: { deviceId: { type: 'switch', logicalRole: 'SW', physicalLabel: 'SW 1' }, portName: '4' }, endB: { deviceId: { type: 'router', logicalRole: 'R3', physicalLabel: 'Router 3' }, portName: 'GigabitEthernet0/1' }, color: '#00ff00', seated: true },
  ];

  const pcs: PCState[] = [
    { id: 'PC-1', ip: '192.168.30.11', mask: '255.255.255.0', gateway: '192.168.30.1', comPort: 1 },
    { id: 'PC-2', ip: '192.168.40.11', mask: '255.255.255.0', gateway: '192.168.40.1', comPort: 2 },
  ];

  const routers: Record<string, RouterState> = {
    R1: { ...baseRouterState, running: { ...canonicalRouterConfig, hostname: 'R1', interfaces: { ...canonicalRouterConfig.interfaces, 'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false }, 'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false } }, rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0'] } } },
    R2: { ...baseRouterState, running: { ...canonicalRouterConfig, hostname: 'R2', interfaces: { ...canonicalRouterConfig.interfaces, 'GigabitEthernet0/0': { ip: '192.168.10.2', mask: '255.255.255.0', shutdown: false }, 'GigabitEthernet0/1': { ip: '192.168.30.1', mask: '255.255.255.0', shutdown: false }, 'loopback 2': { ip: '172.16.1.1', mask: '255.255.0.0', shutdown: false } }, rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.30.0', '172.16.0.0'] } } },
    R3: { ...baseRouterState, running: { ...canonicalRouterConfig, hostname: 'R3', interfaces: { ...canonicalRouterConfig.interfaces, 'GigabitEthernet0/0': { ip: '192.168.20.2', mask: '255.255.255.0', shutdown: false }, 'GigabitEthernet0/1': { ip: '192.168.40.1', mask: '255.255.255.0', shutdown: false }, 'loopback 3': { ip: '172.17.1.1', mask: '255.255.0.0', shutdown: false } }, rip: { enabled: true, version: 1, networks: ['192.168.20.0', '192.168.40.0', '172.17.0.0'] } } },
  };

  return {
    ...initialState,
    schemaVersion: 1,
    seed: 12345,
    phase: 'LAB',
    addressPlan: plan,
    physicalAssignment: pa,
    cables,
    pcs,
    routers,
    labView: 'CAGE',
    activePc: 'PC-1',
    selectedCable: 'straight',
    notes: '',
    grade: null,
    ...overrides,
  };
}

describe('gradeLab', () => {
  it('should give 100/100 for perfect configuration', () => {
    const state = createBaseState();
    const result = gradeLab(state);
    expect(result.score).toBe(100);
    expect(result.maxScore).toBe(100);
  });

  it('should deduct physical points for missing R2-R1 link', () => {
    const state = createBaseState({
      cables: createBaseState().cables.filter(c => c.id !== 'c1'),
    });
    const result = gradeLab(state);
    expect(result.score).toBeLessThan(100);
    const physical = result.items.filter(i => i.category === 'physical');
    const r2r1 = physical.find(i => i.description.includes('R2 G0/0'));
    expect(r2r1?.earned).toBe(0);
  });

  it('should deduct physical points for missing R1-R3 link', () => {
    const state = createBaseState({
      cables: createBaseState().cables.filter(c => c.id !== 'c2'),
    });
    const result = gradeLab(state);
    const physical = result.items.filter(i => i.category === 'physical');
    const r1r3 = physical.find(i => i.description.includes('R1 G0/1'));
    expect(r1r3?.earned).toBe(0);
  });

  it('should deduct physical points for PC-1 direct to router (no switch)', () => {
    const base = createBaseState();
    // Replace PC-1 chain with direct PC-1 -> R2 cable
    const cables = base.cables.filter(c => !['c3', 'c4', 'c5'].includes(c.id));
    cables.push({
      id: 'c-direct', type: 'straight',
      endA: { deviceId: { type: 'pc', logicalRole: 'PC-1', physicalLabel: 'PC 1' }, portName: 'NIC' },
      endB: { deviceId: { type: 'router', logicalRole: 'R2', physicalLabel: 'Router 2' }, portName: 'GigabitEthernet0/1' },
      color: '#00ff00', seated: true
    });
    const state = createBaseState({ cables });
    const result = gradeLab(state);
    const physical = result.items.filter(i => i.category === 'physical');
    const penalty = physical.find(i => i.description.includes('conectado directo a R2'));
    expect(penalty).toBeDefined();
    expect(penalty?.earned).toBe(-5);
  });

  it('should deduct physical points for PC-2 direct to router (no switch)', () => {
    const base = createBaseState();
    const cables = base.cables.filter(c => !['c6', 'c7', 'c8'].includes(c.id));
    cables.push({
      id: 'c-direct2', type: 'straight',
      endA: { deviceId: { type: 'pc', logicalRole: 'PC-2', physicalLabel: 'PC 2' }, portName: 'NIC' },
      endB: { deviceId: { type: 'router', logicalRole: 'R3', physicalLabel: 'Router 3' }, portName: 'GigabitEthernet0/1' },
      color: '#00ff00', seated: true
    });
    const state = createBaseState({ cables });
    const result = gradeLab(state);
    const physical = result.items.filter(i => i.category === 'physical');
    const penalty = physical.find(i => i.description.includes('conectado directo a R3'));
    expect(penalty).toBeDefined();
    expect(penalty?.earned).toBe(-5);
  });

  it('should deduct IP points for wrong router interface IP', () => {
    const state = createBaseState({
      routers: {
        ...createBaseState().routers,
        R1: {
          ...createBaseState().routers.R1,
          running: {
            ...createBaseState().routers.R1.running,
            interfaces: {
              ...createBaseState().routers.R1.running.interfaces,
              'GigabitEthernet0/0': { ip: '10.0.0.1', mask: '255.255.255.0', shutdown: false },
            },
          },
        },
      },
    });
    const result = gradeLab(state);
    const ipItems = result.items.filter(i => i.category === 'ip');
    const r1g00 = ipItems.find(i => i.description === 'R1 GigabitEthernet0/0');
    expect(r1g00?.earned).toBe(0);
  });

  it('should deduct IP points for wrong PC IP', () => {
    const state = createBaseState({
      pcs: [
        { id: 'PC-1', ip: '10.0.0.1', mask: '255.255.255.0', gateway: '192.168.30.1', comPort: 1 },
        { id: 'PC-2', ip: '192.168.40.11', mask: '255.255.255.0', gateway: '192.168.40.1', comPort: 2 },
      ],
    });
    const result = gradeLab(state);
    const ipItems = result.items.filter(i => i.category === 'ip');
    const pc1ip = ipItems.find(i => i.description === 'PC-1 ip');
    expect(pc1ip?.earned).toBe(0);
  });

  it('should deduct RIP points for missing RIP config', () => {
    const state = createBaseState({
      routers: {
        ...createBaseState().routers,
        R2: {
          ...createBaseState().routers.R2,
          running: {
            ...createBaseState().routers.R2.running,
            rip: { enabled: false, version: 1, networks: [] },
          },
        },
      },
    });
    const result = gradeLab(state);
    const ripItems = result.items.filter(i => i.category === 'rip');
    const r2rip = ripItems.find(i => i.description === 'RIPv1 R2');
    expect(r2rip?.earned).toBe(0);
  });

  it('should deduct RIP points for missing learned route when link is down', () => {
    // Remove R1-R3 link so R2 can't learn 192.168.40.0
    const state = createBaseState({
      cables: createBaseState().cables.filter(c => c.id !== 'c2'),
    });
    const result = gradeLab(state);
    const ripItems = result.items.filter(i => i.category === 'rip');
    const r2learn = ripItems.find(i => i.description === 'R2 aprende 192.168.40.0');
    expect(r2learn?.earned).toBe(0);
  });

  it('should give 0 ping points when ping fails', () => {
    const state = createBaseState({
      routers: {
        ...createBaseState().routers,
        R2: {
          ...createBaseState().routers.R2,
          running: {
            ...createBaseState().routers.R2.running,
            rip: { enabled: false, version: 1, networks: [] },
          },
        },
      },
    });
    const result = gradeLab(state);
    const pingItems = result.items.filter(i => i.category === 'ping');
    expect(pingItems.every(i => i.earned === 0)).toBe(true);
  });

  it('should include connectivity trace in result', () => {
    const state = createBaseState();
    const result = gradeLab(state);
    expect(result.connectivity).toHaveLength(2);
    expect(result.connectivity[0].from).toBe('PC-1');
    expect(result.connectivity[0].to).toBe('PC-2');
    expect(result.connectivity[1].from).toBe('PC-2');
    expect(result.connectivity[1].to).toBe('PC-1');
  });

  it('should not crash when addressPlan is missing', () => {
    const state = createBaseState({ addressPlan: null as any });
    expect(() => gradeLab(state)).toThrow('No hay laboratorio activo');
  });

  it('should not crash when physicalAssignment is missing', () => {
    const state = createBaseState({ physicalAssignment: null as any });
    expect(() => gradeLab(state)).toThrow('No hay laboratorio activo');
  });
});