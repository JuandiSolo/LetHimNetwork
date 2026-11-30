/**
 * Test de reproducción con cableado REAL de la UI (RC1).
 * Este test DEBE FALLAR antes de aplicar los fixes de §3.
 * Ver MEJORAS_PARA_CLAUDE_CODE.md §2 y §6.
 */
import { describe, it, expect } from 'vitest';
import { simulatePing, calculateRoutingTable } from '@core/rip';
import { selectLinkStates } from '@core/physical';
import {
  buildT1Cables,
  buildT1RouterConfigs,
  buildT1PhysicalAssignment,
  T1_PCS,
} from './helpers/buildT1Cables';
import type { Cable, AddressPlan, PhysicalAssignment, LinkState } from '@core/types';

describe('Reproducción: Cableado real de la UI (debe fallar antes de §3)', () => {
  const cables = buildT1Cables({ seated: true, consoleConnected: true });
  const routerConfigs = buildT1RouterConfigs();
  const physicalAssignment = buildT1PhysicalAssignment();
  const pcs = T1_PCS;

  // Mocks mínimos requeridos por simulatePing
  const mockAddressPlan: AddressPlan = {
    r1: { g0_0: '192.168.10.1', g0_1: '192.168.20.1' },
    r2: { g0_0: '192.168.10.2', g0_1: '192.168.30.1', loopback2: '172.16.1.1' },
    r3: { g0_0: '192.168.20.2', g0_1: '192.168.40.1', loopback3: '172.17.1.1' },
    pc1: { ip: '192.168.30.11', mask: '255.255.255.0', gateway: '192.168.30.1' },
    pc2: { ip: '192.168.40.11', mask: '255.255.255.0', gateway: '192.168.40.1' },
    yx: '11',
    input: { section: 1, group: 1 },
  };

  const mockPhysicalAssignment: PhysicalAssignment = physicalAssignment;

  const linkStates = selectLinkStates(cables);

  it('PC-1 → gateway R2 (192.168.30.1) debe funcionar con cables reales', () => {
    const trace = simulatePing(
      '192.168.30.11',
      '192.168.30.1',
      routerConfigs,
      mockPhysicalAssignment,
      mockAddressPlan,
      linkStates,
      pcs
    );

    console.log('PC-1 → gateway:', {
      success: trace.success,
      replyReceived: trace.replyReceived,
      drops: trace.hops.filter(h => h.action === 'drop').map(h => h.reason),
      path: trace.hops.map(h => `${h.device}/${h.interface}:${h.action}`),
    });

    // Antes de §3: falla con "No physical link to gateway" (RC2)
    // Después de §3: debe pasar
    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);
  });

  it('PC-1 → PC-2 (192.168.40.11) debe atravesar R2→R1→R3 (no por switch)', () => {
    const trace = simulatePing(
      '192.168.30.11',
      '192.168.40.11',
      routerConfigs,
      mockPhysicalAssignment,
      mockAddressPlan,
      linkStates,
      pcs
    );

    console.log('PC-1 → PC-2:', {
      success: trace.success,
      replyReceived: trace.replyReceived,
      drops: trace.hops.filter(h => h.action === 'drop').map(h => h.reason),
      path: trace.hops.map(h => `${h.device}/${h.interface}:${h.action}`),
    });

    // Antes de §3: falla o ruta incorrecta (RC4)
    // Después de §3: success=true, path = PC-1 > R2 > R1 > R3 > PC-2
    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);

    const devices = trace.hops.map(h => h.device);
    expect(devices).toContain('PC-1');
    expect(devices).toContain('R2');
    expect(devices).toContain('R1');
    expect(devices).toContain('R3');
    expect(devices).toContain('PC-2');

    // No debe pasar por switch directo R2→R3 (RC4)
    const r2ToR3Direct = trace.hops.some(h =>
      h.device === 'R2' && h.reason?.includes('192.168.40')
    );
    expect(r2ToR3Direct).toBe(false);
  });

  it('R2 → R3 (192.168.20.2) debe tener ruta RIP aprendida', () => {
    const trace = simulatePing(
      '192.168.10.2',
      '192.168.20.2',
      routerConfigs,
      mockPhysicalAssignment,
      mockAddressPlan,
      linkStates,
      pcs
    );

    console.log('R2 → R3:', {
      success: trace.success,
      replyReceived: trace.replyReceived,
      drops: trace.hops.filter(h => h.action === 'drop').map(h => h.reason),
    });

    // Antes de §3: falla "No route to destination" (RC3 - RIP no aprende por nombres de interfaz)
    // Después de §3: success=true
    expect(trace.success).toBe(true);
    expect(trace.replyReceived).toBe(true);
  });

  it('show ip route en R2 debe mostrar rutas RIP (R)', () => {
    const routes = calculateRoutingTable(
      'R2',
      routerConfigs.R2,
      routerConfigs,
      mockPhysicalAssignment,
      mockAddressPlan,
      linkStates
    );

    const ripRoutes = routes.filter(r => r.type === 'R');
    console.log('R2 rutas RIP:', ripRoutes.map(r => `${r.network}/${r.mask} via ${r.nextHop} ${r.interface} [${r.metric}]`));

    // Antes de §3: ripRoutes vacío (RC3)
    // Después de §3: debe tener 192.168.20.0, 192.168.40.0, 172.17.0.0
    expect(ripRoutes.length).toBeGreaterThan(0);
    const ripNetworks = ripRoutes.map(r => r.network).sort();
    expect(ripNetworks).toEqual(expect.arrayContaining([
      '192.168.20.0',
      '192.168.40.0',
      '172.17.0.0',
    ]));
  });

  // Casos negativos (§4) - validar que fallan correctamente
  describe('Casos negativos (deben fallar apropiadamente)', () => {
    it('A: R2→192.168.10.1 SIN cables debe fallar (línea caída)', () => {
      const trace = simulatePing(
        '192.168.10.2',
        '192.168.10.1',
        routerConfigs,
        mockPhysicalAssignment,
        mockAddressPlan,
        [], // sin cables
        pcs
      );
      expect(trace.success).toBe(false);
      expect(trace.hops.some(h => h.action === 'drop')).toBe(true);
    });

    it('B: R2→192.168.10.1 con R1 G0/0 en shutdown debe fallar', () => {
      const r1Shutdown = buildT1RouterConfigs({
        R1: { interfaces: { 'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: true } } }
      });
      const trace = simulatePing(
        '192.168.10.2',
        '192.168.10.1',
        r1Shutdown,
        mockPhysicalAssignment,
        mockAddressPlan,
        linkStates,
        pcs
      );
      expect(trace.success).toBe(false);
    });

    it('C: Cable R2-R1 sin asentar debe fallar', () => {
      const looseCables = cables.map((c, i) =>
        i === 6 ? { ...c, seated: false } : c // cable R2-R1 es índice 6
      );
      const looseLinkStates = selectLinkStates(looseCables);
      const trace = simulatePing(
        '192.168.10.2',
        '192.168.10.1',
        routerConfigs,
        mockPhysicalAssignment,
        mockAddressPlan,
        looseLinkStates,
        pcs
      );
      expect(trace.success).toBe(false);
    });

    it('D: PC-1 sin cable NIC debe fallar', () => {
      const noPcCable = cables.slice(1); // quita PC-1 NIC → PP-1
      const noPcLinkStates = selectLinkStates(noPcCable);
      const trace = simulatePing(
        '192.168.30.11',
        '192.168.30.1',
        routerConfigs,
        mockPhysicalAssignment,
        mockAddressPlan,
        noPcLinkStates,
        pcs
      );
      expect(trace.success).toBe(false);
    });

    it('E: PC-1 jack DESK A5 vs RACK A6 (distintas tomas) debe fallar', () => {
      const wrongJack = cables.map((c, i) =>
        i === 1 ? { ...c, endA: { ...c.endA!, portName: 'A6' } } : c // PP-1 RACK A6 en vez de A5
      );
      const wrongLinkStates = selectLinkStates(wrongJack);
      const trace = simulatePing(
        '192.168.30.11',
        '192.168.30.1',
        routerConfigs,
        mockPhysicalAssignment,
        mockAddressPlan,
        wrongLinkStates,
        pcs
      );
      expect(trace.success).toBe(false);
    });

    it('F: PC-1 con gateway equivocado (192.168.40.1) debe fallar localmente', () => {
      const badGatewayPcs = [
        { ...pcs[0], gateway: '192.168.40.1' },
        pcs[1],
      ];
      const trace = simulatePing(
        '192.168.30.11',
        '192.168.40.1',
        routerConfigs,
        mockPhysicalAssignment,
        mockAddressPlan,
        linkStates,
        badGatewayPcs
      );
      expect(trace.success).toBe(false);
    });

    it('G: R2 sin "network 192.168.30.0" → R3 NO debe aprender 192.168.30.0', () => {
      const r2NoNetwork = buildT1RouterConfigs({
        R2: { rip: { enabled: true, version: 1, networks: ['192.168.10.0', '172.16.0.0'] } }
      });
      const routes = calculateRoutingTable(
        'R3',
        r2NoNetwork.R3,
        r2NoNetwork,
        mockPhysicalAssignment,
        mockAddressPlan,
        linkStates
      );
      const r3Learns30 = routes.some(r => r.type === 'R' && r.network === '192.168.30.0');
      expect(r3Learns30).toBe(false);
    });

    it('H: R2 sin router rip → R3 solo aprende 192.168.10.0', () => {
      const r2NoRip = buildT1RouterConfigs({
        R2: { rip: { enabled: false, version: null, networks: [] } }
      });
      const routes = calculateRoutingTable(
        'R3',
        r2NoRip.R3,
        r2NoRip,
        mockPhysicalAssignment,
        mockAddressPlan,
        linkStates
      );
      const ripNetworks = routes.filter(r => r.type === 'R').map(r => r.network).sort();
      expect(ripNetworks).toEqual(['192.168.10.0']);
    });

    it('I: PC-1 → IP inexistente 192.168.30.99 debe fallar (timeout, no unreachable)', () => {
      const trace = simulatePing(
        '192.168.30.11',
        '192.168.30.99',
        routerConfigs,
        mockPhysicalAssignment,
        mockAddressPlan,
        linkStates,
        pcs
      );
      expect(trace.success).toBe(false);
      // Debe ser timeout (host existe en red pero no responde), no unreachable
      const hasTimeout = trace.hops.some(h => h.reason?.includes('timed out') || h.action === 'drop');
      expect(hasTimeout).toBe(true);
    });
  });
});