/**
 * Helper para generar el cableado REAL que produce la UI en Topología 1.
 * Los nombres de puerto son EXACTAMENTE los que usa BaseLabScene.portInfoToPortId.
 * Esto expone RC1: tests usan PC↔Router directo; la UI usa PC→PP(DESK)→PP(RACK)→SW→Router.
 */
import type { Cable, PortId, DeviceId, CableType } from '@core/types';

const deviceId = (type: DeviceId['type'], logicalRole: string, physicalLabel: string): DeviceId => ({
  type,
  logicalRole,
  physicalLabel,
});

const port = (
  type: DeviceId['type'],
  logicalRole: string,
  physicalLabel: string,
  portName: string,
  face?: 'DESK' | 'RACK'
): PortId => ({
  deviceId: deviceId(type, logicalRole, physicalLabel),
  portName,
  face,
});

let cableIdCounter = 0;
const cable = (
  type: CableType,
  endA: PortId,
  endB: PortId,
  seated = true
): Cable => ({
  id: `cable-${Date.now()}-${cableIdCounter++}`,
  type,
  endA,
  endB,
  color: '#ffffff',
  seated,
});

/**
 * Construye el cableado completo de Topología 1 tal como lo crea la UI:
 * - PC-1 NIC ↔ PP-1 DESK A5
 * - PP-1 RACK A5 ↔ SW Eth5
 * - SW Eth8 ↔ R2 G0/1
 * - PC-2 NIC ↔ PP-2 DESK B3
 * - PP-2 RACK B3 ↔ SW Eth6
 * - SW Eth9 ↔ R3 G0/1
 * - R2 G0/0 ↔ R1 G0/0 (crossover)
 * - R1 G0/1 ↔ R3 G0/0 (crossover)
 * - Consola PC-1 USB ↔ PP-1 DESK D2
 * - PP-1 RACK D2 ↔ R2 Console
 */
export function buildT1Cables(opts?: {
  seated?: boolean;
  consoleConnected?: boolean;
  consoleRouter?: 'R1' | 'R2' | 'R3';
}): Cable[] {
  const seated = opts?.seated ?? true;
  const cables: Cable[] = [];

  // PC-1 → Switch → R2 G0/1
  cables.push(
    cable('straight',
      port('pc', 'PC-1', 'PC 1', 'NIC'),
      port('patch-panel', 'PP-1', 'Patch Panel A', 'A5', 'DESK'),
      seated
    ),
    cable('straight',
      port('patch-panel', 'PP-1', 'Patch Panel A', 'A5', 'RACK'),
      port('switch', 'SW', 'Switch 1', 'Eth5'),
      seated
    ),
    cable('straight',
      port('switch', 'SW', 'Switch 1', 'Eth8'),
      port('router', 'R2', 'Router 2', 'G0/1'),
      seated
    )
  );

  // PC-2 → Switch → R3 G0/1
  cables.push(
    cable('straight',
      port('pc', 'PC-2', 'PC 2', 'NIC'),
      port('patch-panel', 'PP-2', 'Patch Panel B', 'B3', 'DESK'),
      seated
    ),
    cable('straight',
      port('patch-panel', 'PP-2', 'Patch Panel B', 'B3', 'RACK'),
      port('switch', 'SW', 'Switch 1', 'Eth6'),
      seated
    ),
    cable('straight',
      port('switch', 'SW', 'Switch 1', 'Eth9'),
      port('router', 'R3', 'Router 3', 'G0/1'),
      seated
    )
  );

  // Router-to-router (crossover)
  cables.push(
    cable('crossover',
      port('router', 'R2', 'Router 2', 'G0/0'),
      port('router', 'R1', 'Router 1', 'G0/0'),
      seated
    ),
    cable('crossover',
      port('router', 'R1', 'Router 1', 'G0/1'),
      port('router', 'R3', 'Router 3', 'G0/0'),
      seated
    )
  );

  // Consola (opcional)
  if (opts?.consoleConnected) {
    const targetRouter = opts.consoleRouter ?? 'R2';
    cables.push(
      cable('usbEthernet',
        port('pc', 'PC-1', 'PC 1', 'USB'),
        port('patch-panel', 'PP-1', 'Patch Panel A', 'D2', 'DESK'),
        seated
      ),
      cable('straight',
        port('patch-panel', 'PP-1', 'Patch Panel A', 'D2', 'RACK'),
        port('router', targetRouter, `Router ${targetRouter[1]}`, 'Console'),
        seated
      )
    );
  }

  return cables;
}

/**
 * PCs con IPs estándar T1 (X=1, Y=1 → YX=11)
 */
export const T1_PCS = [
  { id: 'PC-1' as const, ip: '192.168.30.11', mask: '255.255.255.0', gateway: '192.168.30.1', comPort: 3 },
  { id: 'PC-2' as const, ip: '192.168.40.11', mask: '255.255.255.0', gateway: '192.168.40.1', comPort: 4 },
];

/**
 * Configuración de routers T1 estándar
 */
export function buildT1RouterConfigs(overrides?: Partial<Record<'R1' | 'R2' | 'R3', {
  interfaces?: Record<string, { ip: string; mask: string; shutdown: boolean }>;
  rip?: { enabled: boolean; version: 1; networks: string[] };
}>>): Record<'R1' | 'R2' | 'R3', any> {
  const base: Record<'R1' | 'R2' | 'R3', any> = {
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

  if (overrides) {
    for (const [routerId, override] of Object.entries(overrides)) {
      if (base[routerId as 'R1' | 'R2' | 'R3'] && override) {
        base[routerId as 'R1' | 'R2' | 'R3'] = {
          ...base[routerId as 'R1' | 'R2' | 'R3'],
          ...override,
          interfaces: { ...base[routerId as 'R1' | 'R2' | 'R3'].interfaces, ...override.interfaces },
          rip: { ...base[routerId as 'R1' | 'R2' | 'R3'].rip, ...override.rip },
        };
      }
    }
  }

  return base;
}

/**
 * PhysicalAssignment mínimo para T1
 */
export function buildT1PhysicalAssignment() {
  return {
    pcRoles: { 'PC-1': 'PC 1', 'PC-2': 'PC 2' },
    routerRoles: { R1: 'Router 1', R2: 'Router 2', R3: 'Router 3' },
    switchIds: ['SW 1'],
    patchTerminations: [],
  };
}