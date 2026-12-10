import { TURNAROUND_HOUR, maxStamina, weatherKind, windChill, type Vitals } from '@summit/shared';
import { formatHour, type ExpeditionResult, type HudState } from '../game/Game';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const SURFACE_LABELS: Record<HudState['surface'], string> = {
  snow: 'Snow',
  steepSnow: 'Steep snow',
  ice: 'Steep ice',
  rock: 'Rock step',
  crevasse: 'IN A CREVASSE',
  ladder: 'Ladder over a crevasse',
};

/** Draws the in-climb HUD and screen effects from the game's state. */
export class Hud {
  private bars = new Map<
    string,
    { fill: HTMLDivElement; label: HTMLElement | null; row: HTMLElement }
  >();
  private canvas = $<HTMLCanvasElement>('game');
  private vignette = $<HTMLDivElement>('fx-vignette');

  constructor() {
    for (const el of document.querySelectorAll<HTMLElement>('#vitals .vital')) {
      this.bars.set(el.dataset.k!, {
        fill: el.querySelector('.bar > div') as HTMLDivElement,
        label: el.querySelector('b'),
        row: el,
      });
    }
    $('controls-toggle').addEventListener('click', () => {
      const ul = document.querySelector('#controls ul') as HTMLElement;
      ul.hidden = !ul.hidden;
      $('controls-toggle').textContent = ul.hidden ? 'show' : 'hide';
    });
  }

  show(visible: boolean): void {
    $('play').hidden = !visible;
    if (!visible) {
      this.canvas.style.filter = '';
      this.vignette.style.background = '';
    }
  }

  message(text: string, kind: 'info' | 'warn' | 'danger' | 'good' = 'info'): void {
    const log = $('log');
    const line = document.createElement('div');
    line.className = `msg ${kind}`;
    line.textContent = text;
    log.prepend(line);
    while (log.children.length > 5) log.lastElementChild?.remove();
    window.setTimeout(() => line.classList.add('fade'), 7000);
    window.setTimeout(() => line.remove(), 9000);
  }

  update(s: HudState): void {
    const v = s.vitals;
    const confused = v.spo2 < 56; // severe hypoxia: the brain stops tracking time
    $('st-clock').textContent = confused ? '??:??' : formatHour(s.hour);
    $('st-turn').textContent =
      s.hour >= TURNAROUND_HOUR
        ? s.summited
          ? ' descend!'
          : ' past turnaround'
        : ` turn back 13:00`;
    $('st-turn').className = s.hour >= TURNAROUND_HOUR ? 'late' : '';
    $('st-alt').textContent = Math.round(s.altitude).toLocaleString('en');
    const kind = weatherKind(s.weather);
    $('st-weather').textContent =
      `${kind === 'storm' ? '🌨 Storm' : kind === 'windy' ? '💨 Windy' : '☀ Clear'} · wind ${Math.round(s.windKmh)} km/h`;
    $('st-temp').textContent =
      `${Math.round(s.tempC)} °C · feels ${Math.round(windChill(s.tempC, s.windKmh))} °C`;
    const rope = s.clipped ? ` · clipped (${Math.round(s.ropeLeft)} m rope)` : '';
    $('st-ground').textContent = `${SURFACE_LABELS[s.surface]} ${Math.round(s.slope)}°${rope}`;
    $('st-ground').className = s.surface === 'crevasse' ? 'late' : '';

    this.bar('health', v.health, 100, v.health < 30);
    this.bar('stamina', v.stamina, 100, v.stamina < 20, maxStamina(v));
    this.bar('spo2', v.spo2 - 40, 60, v.spo2 < 62, undefined, `${Math.round(v.spo2)}%`);
    this.bar('warmth', v.warmth, 100, v.warmth < 40);
    this.bar('energy', v.energy, 100, v.energy < 20);
    this.bar('hydration', v.hydration, 100, v.hydration < 20);
    this.bar('frostbite', v.frostbite, 100, v.frostbite > 30);
    this.bars.get('frostbite')!.row.hidden = v.frostbite <= 0;

    const inv = s.inventory;
    $('o2-bottles').textContent = s.hasMask
      ? `${inv.bottles} bottle${inv.bottles === 1 ? '' : 's'} (${Math.round(v.o2Gas)} L)`
      : 'no mask';
    $('o2-flow').textContent = s.hasMask && v.o2Gas > 0 ? `${v.o2Flow} L/min` : '';
    $('inventory').textContent =
      `🍫 ${inv.food}  🥤 ${inv.drinks}  ⚓ ${inv.anchors}  ✚ ${inv.medkits}`;

    const hint = $('hint');
    hint.textContent = s.hint;
    hint.hidden = !s.hint;
    const busy = $('busy');
    busy.hidden = !s.busy && s.mode !== 'crevasse';
    if (s.busy) {
      busy.querySelector('span')!.textContent = s.busy.label;
      (busy.querySelector('.bar > div') as HTMLElement).style.width = `${s.busy.progress * 100}%`;
    } else if (s.mode === 'crevasse') {
      busy.querySelector('span')!.textContent = 'Climbing out';
      (busy.querySelector('.bar > div') as HTMLElement).style.width =
        `${s.crevasseProgress * 100}%`;
    }

    this.effects(v, s);
  }

  private bar(
    key: string,
    value: number,
    max: number,
    low: boolean,
    cap?: number,
    text?: string,
  ): void {
    const b = this.bars.get(key);
    if (!b) return;
    b.fill.style.width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
    b.fill.classList.toggle('low', low);
    if (cap !== undefined)
      b.fill.parentElement!.style.setProperty('--cap', `${(cap / max) * 100}%`);
    if (b.label && text) b.label.textContent = text;
  }

  /** Hypoxia blurs and darkens vision, cold frosts the edges, injuries pulse red. */
  private effects(v: Vitals, s: HudState): void {
    const hyp = Math.max(0, Math.min(1, (66 - v.spo2) / 14));
    const blur = hyp * 2.5 + (v.stamina < 8 ? 1 : 0);
    const sat = 1 - hyp * 0.5;
    this.canvas.style.filter =
      blur > 0.05 || sat < 0.99 ? `blur(${blur.toFixed(2)}px) saturate(${sat.toFixed(2)})` : '';
    const cold = Math.max(0, Math.min(1, (45 - v.warmth) / 30));
    const hurt = Math.max(0, Math.min(1, (35 - v.health) / 35));
    const dark = Math.max(hyp * 0.75, s.mode === 'dead' ? 0.95 : 0);
    const layers: string[] = [];
    if (dark > 0)
      layers.push(
        `radial-gradient(ellipse at center, transparent ${55 - dark * 40}%, rgba(0,0,0,${dark}) 100%)`,
      );
    if (cold > 0)
      layers.push(
        `radial-gradient(ellipse at center, transparent ${60 - cold * 25}%, rgba(190,225,255,${cold * 0.8}) 100%)`,
      );
    if (hurt > 0) {
      const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 250);
      layers.push(
        `radial-gradient(ellipse at center, transparent 50%, rgba(200,0,0,${hurt * 0.55 * pulse}) 100%)`,
      );
    }
    this.vignette.style.background = layers.join(',');
  }

  showOutcome(r: ExpeditionResult, onAgain: () => void): void {
    const titles = {
      summit: r.summited ? 'Summit, and back alive' : 'Back in camp',
      retreat: r.summited ? 'Summit, and back alive' : 'You turned back',
      rescued: 'Rescued',
      died: 'You died on the mountain',
      complete: 'Mission complete',
      failed: 'Mission failed',
    } as const;
    const texts = {
      summit: 'Summit is optional; getting down is mandatory. You managed both.',
      retreat: 'Turning back is what keeps climbers alive. The mountain will be there next season.',
      rescued: 'A rescue team brought you down. Your expedition is over, but you are alive.',
      died: causeText(r.cause),
      complete: '',
      failed: '',
    } as const;
    $('out-title').textContent = titles[r.outcome];
    $('out-text').textContent = texts[r.outcome];
    const stats: [string, string][] = [
      ['Summit', r.summited ? 'Yes' : 'No'],
      ['Highest point', `${r.maxAltitude.toLocaleString('en')} m`],
      ['Clock at the end', r.clock],
      ['Time played', `${Math.floor(r.realSeconds / 60)} min ${Math.round(r.realSeconds % 60)} s`],
      ['Falls', String(r.falls)],
      ['Anchors placed', String(r.anchorsPlaced)],
      ['Oxygen used', `${r.oxygenUsedL} L`],
    ];
    const dl = $('out-stats');
    dl.replaceChildren(
      ...stats.flatMap(([k, val]) => {
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.textContent = val;
        return [dt, dd];
      }),
    );
    const panel = $('outcome');
    panel.className = `panel outcome ${r.outcome}`;
    panel.hidden = false;
    const btn = $('out-again');
    btn.onclick = () => {
      panel.hidden = true;
      onAgain();
    };
  }
}

function causeText(cause: ExpeditionResult['cause']): string {
  switch (cause) {
    case 'hypoxia':
      return 'Cause: hypoxia (HACE). Carry more oxygen, use a higher flow on the hard parts, and turn back when your SpO₂ crashes.';
    case 'cold':
      return 'Cause: hypothermia. A down suit, eating, and keeping moving keep your core warm. Storms kill.';
    case 'fall':
      return 'Cause: a fall. Place anchors on steep ground, wear crampons, and hold Space to self-arrest.';
    case 'crevasse':
      return 'Cause: a crevasse fall. Probe with your axe (Q), use the ladder, and stay roped.';
    case 'rockfall':
      return 'Cause: rockfall. Wear a helmet and cross the rock step early, before the sun loosens it.';
    case 'starvation':
      return 'Cause: exhaustion from no food. Pack rations and eat before you are empty.';
    case 'dehydration':
      return 'Cause: dehydration. Thin, dry air steals water with every breath. Drink often.';
    case 'frostbite':
      return 'Cause: severe frostbite. Mittens and 8000 m boots, and stay out of the wind.';
    default:
      return 'The mountain does not forgive.';
  }
}
