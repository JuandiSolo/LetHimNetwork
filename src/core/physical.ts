/**
 * Capa física → enlaces lógicos. Fuente única de verdad para ping, RIP, show y luces.
 * Pure TypeScript. Recibe los cables TAL COMO los crea la UI
 * (PC NIC ↔ PP:DESK ... PP:RACK ↔ SW:EthN ↔ Router G0/1) y devuelve
 * enlaces entre extremos reales (PC NIC / interfaz de router) con nombres canónicos.
 */
import type { Cable, LinkState, PortId } from './types';

/** 'G0/1' | 'Gi0/1' | 'GigabitEthernet0/1' → 'GigabitEthernet0/1'; 'F0/1' → 'FastEthernet0/1'.
 *  'loopback 2' | 'lo2' | 'lo 2' | 'Loopback2' → 'Loopback2'.
 *  Otros nombres no cambian. */
export function canonicalIfName(name: string): string {
  const n = name.trim().toLowerCase();
  // Loopback variants: "loopback 2", "lo 2", "lo2", "loopback2" → "Loopback2"
  const lb = n.match(/^(?:loopback|lo)\s*(\d+)$/);
  if (lb) return `Loopback${lb[1]}`;
  const m = name.match(/^(g|gi|gig|gigabitethernet|f|fa|fast|fastethernet)\s*(\d+\/\d+)$/i);
  if (!m) return name;
  return (m[1][0].toLowerCase() === 'g' ? 'GigabitEthernet' : 'FastEthernet') + m[2];
}

/** True if interface is a loopback (always up/up, no cable needed) */
export function isLoopback(ifName: string): boolean {
  return /^loopback/i.test(canonicalIfName(ifName));
}

const isRouterRole = (r: string) => /^R\d+$/.test(r);
const isEndpoint = (p: PortId) => {
  const r = p.deviceId.logicalRole;
  if (r.startsWith('PC-')) return p.portName === 'NIC';
  if (isRouterRole(r)) return p.portName !== 'Console';
  return false;
};
const keyOf = (p: PortId) => `${p.deviceId.logicalRole}|${p.portName}|${p.face ?? ''}`;

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let r = x;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    this.parent.set(x, r);
    return r;
  }
  union(a: string, b: string) { this.parent.set(this.find(a), this.find(b)); }
}

export interface PhysicalResolution {
  /** Enlaces lógicos entre extremos (PC NIC / interfaz de router), puertos con nombre canónico. */
  links: LinkState[];
  /** Extremos con cable que llega a algo que da portadora (switch, PC u otro router). Clave: `R2|GigabitEthernet0/1` */
  cabled: Set<string>;
}

export function resolvePhysical(cables: Cable[]): PhysicalResolution {
  const uf = new UnionFind();
  const ports = new Map<string, PortId>();
  const seen = (p: PortId) => { ports.set(keyOf(p), p); return keyOf(p); };

  for (const c of cables) {
    if (!c.seated || !c.endA || !c.endB) continue;        // cable suelto = no conduce
    uf.union(seen(c.endA), seen(c.endB));
  }
  for (const [k, p] of ports) {
    const role = p.deviceId.logicalRole;
    if (role.startsWith('PP-') && p.face) {                // pasacables: misma toma DESK↔RACK
      const other = p.face === 'DESK' ? 'RACK' : 'DESK';
      uf.union(k, `${role}|${p.portName}|${other}`);
    }
    if (role === 'SW') uf.union(k, 'SW|*|');               // switch = un solo dominio L2
  }

  const byComp = new Map<string, PortId[]>();
  for (const p of ports.values()) {
    if (!isEndpoint(p)) continue;
    const root = uf.find(keyOf(p));
    byComp.set(root, [...(byComp.get(root) ?? []), p]);
  }

  const canon = (p: PortId): PortId => ({ ...p, portName: canonicalIfName(p.portName) });
  const links: LinkState[] = [];
  for (const members of byComp.values()) {
    for (let i = 0; i < members.length; i++)
      for (let j = i + 1; j < members.length; j++) {
        if (members[i].deviceId.logicalRole === members[j].deviceId.logicalRole) continue;
        links.push({ portA: canon(members[i]), portB: canon(members[j]), up: true });
      }
  }

  // Portadora: el cable llega a un switch (aunque no haya nadie más) o a otro extremo.
  const cabled = new Set<string>();
  const swRoot = uf.find('SW|*|');
  for (const p of ports.values()) {
    if (!isEndpoint(p)) continue;
    const root = uf.find(keyOf(p));
    const comp = byComp.get(root) ?? [];
    if (root === swRoot || comp.length > 1) cabled.add(`${p.deviceId.logicalRole}|${canonicalIfName(p.portName)}`);
  }
  return { links, cabled };
}

/** Sustituye los cuatro `cables.filter(c=>c.seated).map(...)` duplicados en cli.ts y PcTerminalView.tsx */
export function selectLinkStates(cables: Cable[]): LinkState[] {
  return resolvePhysical(cables).links;
}

/** Devuelve Set de interfaces con portadora (para show ip interface brief, RIP, etc.) */
export function selectCabledInterfaces(cables: Cable[]): Set<string> {
  const { cabled } = resolvePhysical(cables);
  // Add loopbacks as always up (they don't need cables)
  for (const c of cables) {
    if (!c.seated || !c.endA || !c.endB) continue;
    for (const end of [c.endA, c.endB]) {
      if (end.deviceId.logicalRole.match(/^R\d+$/) && isLoopback(end.portName)) {
        cabled.add(`${end.deviceId.logicalRole}|${canonicalIfName(end.portName)}`);
      }
    }
  }
  return cabled;
}

/** Devuelve Set de interfaces con portadora a partir de LinkState (para tracePath que solo tiene linkStates) */
export function selectCabledInterfacesFromLinks(linkStates: LinkState[]): Set<string> {
  const cabled = new Set<string>();
  for (const link of linkStates) {
    if (!link.up) continue;
    const roleA = link.portA.deviceId.logicalRole;
    const roleB = link.portB.deviceId.logicalRole;
    const portA = canonicalIfName(link.portA.portName);
    const portB = canonicalIfName(link.portB.portName);
    cabled.add(`${roleA}|${portA}`);
    cabled.add(`${roleB}|${portB}`);
  }
  // Loopbacks are always up (add from all known router interfaces in linkStates)
  for (const link of linkStates) {
    for (const port of [link.portA, link.portB]) {
      if (port.deviceId.logicalRole.match(/^R\d+$/) && isLoopback(port.portName)) {
        cabled.add(`${port.deviceId.logicalRole}|${canonicalIfName(port.portName)}`);
      }
    }
  }
  return cabled;
}