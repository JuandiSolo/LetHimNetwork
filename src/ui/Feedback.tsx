import { assetUrl, type AssetKey } from '../assets';
import { useGameStore, dispatch } from '@app/store';
import type { GradeItem } from '@core/types';
import { Sprite } from './ScreenArt';
import './feedback.css';

const categories: { id: GradeItem['category']; title: string; icon: AssetKey; max: number }[] = [
  { id: 'physical', title: 'Cableado', icon: 'ui/cable_icon_straight', max: 20 },
  { id: 'ip', title: 'Direcciones', icon: 'ui/icon_pc', max: 20 },
  { id: 'rip', title: 'RIPv1', icon: 'ui/topology_router', max: 20 },
  { id: 'ping', title: 'Pings', icon: 'ui/ping_request_1', max: 40 },
];
const nodes: { label: string; sprite: AssetKey }[] = [
  { label: 'PC-1', sprite: 'ui/topology_pc' },
  { label: 'SW', sprite: 'ui/topology_switch' },
  { label: 'R2', sprite: 'ui/topology_router' },
  { label: 'R1', sprite: 'ui/topology_router' },
  { label: 'R3', sprite: 'ui/topology_router' },
  { label: 'SW', sprite: 'ui/topology_switch' },
  { label: 'PC-2', sprite: 'ui/topology_pc' },
];
// Each PC LAN criterion covers the whole PC → parrilla → switch → router path.
const edgeCheck = [2, 2, 0, 1, 3, 3];

function StatusIcon({ ok }: { ok: boolean }) {
  return <Sprite asset={ok ? 'ui/icon_check' : 'ui/icon_cross'} className='feedback-status-icon' />;
}

export function Feedback() {
  const phase = useGameStore(s => s.phase);
  const grade = useGameStore(s => s.grade);
  const plan = useGameStore(s => s.addressPlan);
  if (phase !== 'FEEDBACK' || !grade) return null;
  const failures = grade.items.filter(i => i.earned < i.max);
  const physical = grade.items.filter(i => i.category === 'physical');
  return <main className='feedback-screen'>
    <section className='feedback-card' style={{ borderImageSource: `url("${assetUrl('ui/window_frame')}")` }} aria-labelledby='feedback-title'>
      <header className='feedback-heading'>
        <h1 id='feedback-title'>Resultado de la red</h1>
        <strong aria-label={`Nota ${grade.score} de 100`}>{grade.score}/100</strong>
      </header>
      <div className='feedback-topology' style={{ borderImageSource: `url("${assetUrl('ui/screen_frame')}")` }} aria-label='Topología y resultados de ping'>
        <div className='feedback-path' role='list' aria-label='Estado de los enlaces'>
          {nodes.map((node, index) => {
            const ok = physical[edgeCheck[index - 1]]?.earned === 5;
            return <div className='feedback-step' key={`${node.label}-${index}`} role='listitem'>
              {index > 0 && <div className={`feedback-link ${ok ? 'route-ok' : 'route-fail'}`}
                aria-label={`Enlace ${nodes[index - 1].label} a ${node.label}: ${ok ? 'correcto' : 'por revisar'}`}>
                <span className='feedback-link-line' aria-hidden='true' />
                <Sprite asset={ok ? 'ui/route_passed' : 'ui/route_failed'} />
              </div>}
              <div className='feedback-node'><Sprite asset={node.sprite} scale={1.5} /><span>{node.label}</span></div>
            </div>;
          })}
        </div>
        <div className='feedback-directions'>
          {grade.connectivity.map(check => <div key={check.from} className={`feedback-direction ${check.success ? 'route-ok' : 'route-fail'}`}>
            <StatusIcon ok={check.success} />
            <span>{check.from} → {check.to}: {check.success ? 'respuesta recibida' : check.failureReason}</span>
          </div>)}
        </div>
      </div>
      <p className='feedback-summary'>{failures.length ? `Problema principal: ${failures[0].description}. ${failures[0].evidence.join('. ')}` : '¡Red completa! Ambos PC se comunican en los dos sentidos.'}</p>
      <div className='feedback-categories'>
        {categories.map(category => {
          const entries = grade.items.filter(i => i.category === category.id);
          const earned = entries.reduce((sum, i) => sum + i.earned, 0);
          return <section className='feedback-category' key={category.id}>
            <div className='feedback-category-heading'><Sprite asset={category.icon} scale={1.5} /><h2>{category.title}</h2><strong>{earned}/{category.max}</strong></div>
            <ul>{entries.map(item => <li key={item.description} className={item.earned === item.max ? 'route-ok' : 'route-fail'}>
              <StatusIcon ok={item.earned === item.max} />
              <span>{item.description}{item.earned < item.max ? `: ${item.evidence.join('. ')}` : ''}</span>
            </li>)}</ul>
          </section>;
        })}
      </div>
      <div className='feedback-actions'>
        <button className='feedback-retry' type='button' onClick={() => dispatch.resetGame(Math.floor(Math.random() * 1000000) + 1)}>
          <Sprite asset='ui/arrow_back' scale={1.5} /> Intentar de nuevo
        </button>
        <p>El reintento conserva X/Y{plan ? ` (${plan.input.section}/${plan.input.group})` : ''} y reinicia cables y configuraciones.</p>
      </div>
    </section>
  </main>;
}