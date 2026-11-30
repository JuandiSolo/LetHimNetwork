/** Grade only the submitted snapshot. No UI, clock, or previous attempts involved. */
import type { GameState, GradeResult, GradeItem, RouterId, RouterConfig } from './types';
import { selectLinkStates, canonicalIfName } from './physical';
import { getRouterPortNames } from './scenario';
import { calculateRoutingTable, simulatePing } from './rip';

const ids: RouterId[] = ['R1', 'R2', 'R3'];
const expectedNetworks: Record<RouterId, string[]> = {
  R1: ['192.168.10.0', '192.168.20.0'],
  R2: ['192.168.10.0', '192.168.30.0', '172.16.0.0'],
  R3: ['192.168.20.0', '192.168.40.0', '172.17.0.0'],
};

export function gradeLab(state: GameState): GradeResult {
  const plan = state.addressPlan;
  const pa = state.physicalAssignment;
  if (!plan || !pa) throw new Error('No hay laboratorio activo');
  const links = selectLinkStates(state.cables);
  const configs = Object.fromEntries(ids.map(id => [id, state.routers[id].running])) as Record<RouterId, RouterConfig>;
  const items: GradeItem[] = [];
  const add = (category: GradeItem['category'], earned: number, max: number, description: string, evidence: string[]) =>
    items.push({ category, earned, max, description, evidence });
  const ifaceName = (id: RouterId, port: 'wan' | 'lan') => canonicalIfName(getRouterPortNames(pa.routerRoles[id])[port]);
  const up = (id: RouterId, port: 'wan' | 'lan') => {
    const name = ifaceName(id, port);
    return !!configs[id].interfaces[name]?.ip && !configs[id].interfaces[name]?.shutdown;
  };
  const link = (a: string, ap: string, b: string, bp: string) => links.some(l => l.up &&
    ((l.portA.deviceId.logicalRole === a && l.portA.portName === ap && l.portB.deviceId.logicalRole === b && l.portB.portName === bp) ||
     (l.portB.deviceId.logicalRole === a && l.portB.portName === ap && l.portA.deviceId.logicalRole === b && l.portA.portName === bp)));
  const checks = [
    ['R2 G0/0 ↔ R1 G0/0', link('R2', ifaceName('R2', 'wan'), 'R1', ifaceName('R1', 'wan')) && up('R2', 'wan') && up('R1', 'wan')],
    ['R1 G0/1 ↔ R3 G0/0', link('R1', ifaceName('R1', 'lan'), 'R3', ifaceName('R3', 'wan')) && up('R1', 'lan') && up('R3', 'wan')],
    ['PC-1 → parrilla → switch → R2 G0/1', link('PC-1', 'NIC', 'R2', ifaceName('R2', 'lan')) && up('R2', 'lan')],
    ['PC-2 → parrilla → switch → R3 G0/1', link('PC-2', 'NIC', 'R3', ifaceName('R3', 'lan')) && up('R3', 'lan')],
  ] as const;
  // The UnionFind resolver gives logical links even across a patch panel and switch;
  // require the actual panel/switch chain for the two PC LANs, not just a direct wire.
  const lanChain = (pc: 'PC-1' | 'PC-2', router: RouterId) => {
    const panel = pc === 'PC-1' ? 'PP-1' : 'PP-2';
    const cables = state.cables.filter(c => c.seated && c.endA && c.endB);
    const pair = (a: string, b: string) => cables.some(c => {
      const x = c.endA!.deviceId.logicalRole, y = c.endB!.deviceId.logicalRole;
      return (x === a && y === b) || (x === b && y === a);
    });
    const desk = cables.find(c => (c.endA?.deviceId.logicalRole === pc && c.endB?.deviceId.logicalRole === panel && c.endB.face === 'DESK') ||
      (c.endB?.deviceId.logicalRole === pc && c.endA?.deviceId.logicalRole === panel && c.endA.face === 'DESK'));
    const jack = desk?.endA?.deviceId.logicalRole === panel ? desk.endA.portName : desk?.endB?.portName;
    const rack = cables.some(c => [c.endA, c.endB].some(p => p?.deviceId.logicalRole === panel && p.face === 'RACK' && p.portName === jack) &&
      [c.endA, c.endB].some(p => p?.deviceId.logicalRole === 'SW'));
    return !!desk && !!jack && rack && pair('SW', router);
  };
  checks.forEach(([label, ok], index) => {
    const valid = index === 2 ? ok && lanChain('PC-1', 'R2') : index === 3 ? ok && lanChain('PC-2', 'R3') : ok;
    add('physical', valid ? 5 : 0, 5, label, valid ? ['Enlace activo y puertos correctos'] : ['Falta cable, toma emparejada, switch o interfaz activa']);
  });

  // Penalize direct PC-Router connections (must go through switch)
  const directPcRouter = (pc: 'PC-1' | 'PC-2', router: RouterId) => {
    const cables = state.cables.filter(c => c.seated && c.endA && c.endB);
    return cables.some(c => {
      const a = c.endA!.deviceId.logicalRole;
      const b = c.endB!.deviceId.logicalRole;
      return (a === pc && b === router) || (a === router && b === pc);
    });
  };
  if (directPcRouter('PC-1', 'R2')) {
    add('physical', -5, 5, 'PC-1 conectado directo a R2 (debe ir por switch)', ['Penalización: cable PC-R2 sin switch intermedio']);
  }
  if (directPcRouter('PC-2', 'R3')) {
    add('physical', -5, 5, 'PC-2 conectado directo a R3 (debe ir por switch)', ['Penalización: cable PC-R3 sin switch intermedio']);
  }

  const expected: Record<RouterId, Array<[string, string, string]>> = {
    R1: [[ifaceName('R1','wan'), plan.r1.g0_0, '255.255.255.0'], [ifaceName('R1','lan'), plan.r1.g0_1, '255.255.255.0']],
    R2: [[ifaceName('R2','wan'), plan.r2.g0_0, '255.255.255.0'], [ifaceName('R2','lan'), plan.r2.g0_1, '255.255.255.0'], ['Loopback2', plan.r2.loopback2, '255.255.0.0']],
    R3: [[ifaceName('R3','wan'), plan.r3.g0_0, '255.255.255.0'], [ifaceName('R3','lan'), plan.r3.g0_1, '255.255.255.0'], ['Loopback3', plan.r3.loopback3, '255.255.0.0']],
  };
  ids.forEach(id => expected[id].forEach(([name, ip, mask]) => {
    const entry = Object.entries(configs[id].interfaces).find(([n]) => canonicalIfName(n) === name)?.[1];
    const ok = entry?.ip === ip && entry?.mask === mask && !entry.shutdown;
    add('ip', ok ? 1 : 0, 1, `${id} ${name}`, ok ? [`${ip}/${mask}`] : [`Esperado ${ip} máscara ${mask}, interfaz habilitada`]);
  }));
  for (const [id, expectedPc] of [['PC-1', plan.pc1], ['PC-2', plan.pc2]] as const) {
    const pc = state.pcs.find(p => p.id === id);
    for (const field of ['ip', 'mask', 'gateway'] as const) {
      const ok = pc?.[field] === expectedPc[field];
      add('ip', ok ? 2 : 0, 2, `${id} ${field}`, ok ? [String(expectedPc[field])] : [`Esperado ${expectedPc[field]}`]);
    }
  }
  // 8 router interfaces at 1 each + 6 PC fields at 2 each = 20.
  ids.forEach(id => {
    const rip = configs[id].rip;
    const ok = rip?.enabled && rip.version === 1 && expectedNetworks[id].every(n => rip.networks.includes(n));
    const points = id === 'R3' ? 4 : 3;
    add('rip', ok ? points : 0, points, `RIPv1 ${id}`, ok ? ['Redes requeridas presentes'] : ['Falta RIP v1 o alguna red network']);
  });
  const learned = [
    ['R2', '192.168.20.0'], ['R2', '192.168.40.0'],
    ['R1', '192.168.30.0'], ['R1', '192.168.40.0'],
    ['R3', '192.168.10.0'], ['R3', '192.168.30.0'],
  ] as const;
  const routePoints = [2,2,2,2,1,1];
  learned.forEach(([id, network], i) => {
    const routes = calculateRoutingTable(id, configs[id], configs, pa, plan, links);
    const ok = routes.some(r => r.type === 'R' && r.network === network);
    add('rip', ok ? routePoints[i] : 0, routePoints[i], `${id} aprende ${network}`, ok ? ['Ruta RIP instalada'] : ['Ruta RIP ausente']);
  });

  const connectivity = ([['PC-1','PC-2'],['PC-2','PC-1']] as const).map(([from,to]) => {
    const src = state.pcs.find(p => p.id === from)!;
    const dst = state.pcs.find(p => p.id === to)!;
    const trace = simulatePing(src.ip, dst.ip, configs, pa, plan, links, state.pcs);
    const success = trace.success && trace.replyReceived;
    const failureReason = success ? undefined : trace.hops.find(h => h.action === 'drop')?.reason ?? 'Sin respuesta';
    add('ping', success ? 20 : 0, 20, `${from} → ${to}`, success ? ['Solicitud y respuesta recibidas'] : [failureReason ?? 'Sin respuesta']);
    return { from, to, success, trace, failureReason };
  });
  return { score: items.reduce((n, item) => n + item.earned, 0), maxScore: 100, items, connectivity, traceIds: [], caveats: [] };
}