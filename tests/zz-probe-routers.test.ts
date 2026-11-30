import { describe, it } from 'vitest';
import { simulatePing } from '@core/rip';
import { selectLinkStates } from '@core/physical';
import { buildT1Cables, buildT1RouterConfigs, T1_PCS, buildT1PhysicalAssignment } from './helpers/buildT1Cables';

const off = { enabled: false, version: null as any, networks: [] as string[] };
const srcs: Record<string,string> = { R1: '192.168.10.1', R2: '192.168.10.2', R3: '192.168.20.2' };
const dests = ['192.168.10.1','192.168.10.2','192.168.20.1','192.168.20.2','192.168.30.1','192.168.40.1','172.16.1.1','172.17.1.1','192.168.30.11','192.168.40.11'];

function run(label: string, cfgs: any) {
  const links = selectLinkStates(buildT1Cables()); const pa = buildT1PhysicalAssignment() as any;
  console.log(`\n== ${label}`);
  for (const [r, src] of Object.entries(srcs)) {
    const row = dests.filter(d => d !== src).map(d => { const t = simulatePing(src, d, cfgs, pa, {} as any, links, T1_PCS as any); return `${d}:${t.success && t.replyReceived ? 'OK' : 'no'}`; });
    console.log(`  ${r} (src ${src}) -> ${row.join('  ')}`);
  }
}
describe('p', () => { it('m', () => {
  run('S0 sin RIP', buildT1RouterConfigs({ R1: { rip: off as any }, R2: { rip: off as any }, R3: { rip: off as any } }));
  run('S3 RIP completo', buildT1RouterConfigs());
}); });