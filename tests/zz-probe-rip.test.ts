import { describe, it } from 'vitest';
import { simulatePing } from '@core/rip';
import { selectLinkStates } from '@core/physical';
import { buildT1Cables, buildT1RouterConfigs, T1_PCS, buildT1PhysicalAssignment } from './helpers/buildT1Cables';

const off = { enabled: false, version: null as any, networks: [] as string[] };
const on = (n: string[]) => ({ enabled: true, version: 1 as const, networks: n });
const R1n = ['192.168.10.0', '192.168.20.0'], R2n = ['192.168.10.0', '192.168.30.0', '172.16.0.0'], R3n = ['192.168.20.0', '192.168.40.0', '172.17.0.0'];

const dests: [string, string][] = [
  ['192.168.30.1', 'R2 G0/1 (LAN PC-1)'], ['192.168.10.2', 'R2 G0/0'], ['172.16.1.1', 'R2 Loopback2'],
  ['192.168.10.1', 'R1 G0/0'], ['192.168.20.1', 'R1 G0/1'],
  ['192.168.20.2', 'R3 G0/0'], ['192.168.40.1', 'R3 G0/1'], ['172.17.1.1', 'R3 Loopback3'], ['192.168.40.11', 'PC-2'],
];

function run(label: string, cfgs: any) {
  const links = selectLinkStates(buildT1Cables());
  const pa = buildT1PhysicalAssignment() as any;
  console.log(`\n== ${label}`);
  for (const [ip, name] of dests) {
    const t = simulatePing('192.168.30.11', ip, cfgs, pa, {} as any, links, T1_PCS as any);
    const ok = t.success && t.replyReceived;
    const drops = t.hops.filter(h => h.action === 'drop').map(h => `${h.device}:${h.reason}`).join('; ');
    console.log(`  PC-1 -> ${ip.padEnd(14)} ${name.padEnd(20)} ${ok ? 'OK  ' : 'FAIL'} success=${t.success} reply=${t.replyReceived} ${drops}`);
  }
}
describe('probe', () => { it('matrix', () => {
  run('S0 SIN RIP en ningun router', buildT1RouterConfigs({ R1: { rip: off as any }, R2: { rip: off as any }, R3: { rip: off as any } }));
  run('S1 RIP solo en R2', buildT1RouterConfigs({ R1: { rip: off as any }, R2: { rip: on(R2n) }, R3: { rip: off as any } }));
  run('S2 RIP en R1 y R2 (sin R3)', buildT1RouterConfigs({ R1: { rip: on(R1n) }, R2: { rip: on(R2n) }, R3: { rip: off as any } }));
  run('S3 RIP completo', buildT1RouterConfigs());
  run('S4 RIP completo pero R2 sin network 192.168.30.0', buildT1RouterConfigs({ R2: { rip: on(['192.168.10.0', '172.16.0.0']) } }));
}); });