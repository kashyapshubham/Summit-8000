import {
  BAG_SLOTS,
  COMFORT_CARRY_KG,
  GEAR,
  GEAR_ORDER,
  MAX_CARRY_KG,
  RECOMMENDED_LOADOUT,
  addItem,
  cannotAdd,
  count,
  forecast,
  loadoutWarnings,
  removeItem,
  sanitizeLoadout,
  totalWeight,
  usedSlots,
  type GearCategory,
  type GearId,
  type Loadout,
} from '@summit/shared';

const STORAGE_KEY = 'summit8000:loadout';

const CATEGORY_TITLES: Record<GearCategory, string> = {
  clothing: 'Clothing (worn)',
  technical: 'Technical gear',
  oxygen: 'Oxygen',
  supplies: 'Food, water and medicine',
  camp: 'Camp',
};

const ITEM_COLORS: Partial<Record<GearId, string>> = {
  oxygenMask: '#334155',
  oxygenBottle: '#ea580c',
  food: '#ca8a04',
  water: '#0891b2',
  medkit: '#dc2626',
  rope: '#2563eb',
  anchors: '#9ca3af',
  stove: '#525252',
  tent: '#f59e0b',
  sleepingBag: '#7c3aed',
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Mission rules shown on the packing screen. */
export interface PackRules {
  title: string;
  brief: string;
  objectives: string[];
  required: GearId[];
  forbidden: GearId[];
}

/** The packing screen: pick gear within the pack's weight and slot limits. */
export class GearScreen {
  private loadout: Loadout;
  private root = $<HTMLElement>('gear');
  private rules: PackRules | null = null;
  onStart: (loadout: Loadout) => void = () => {};

  constructor(private readonly weatherSeed: () => number) {
    let saved: unknown;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    } catch {
      saved = null;
    }
    this.loadout = saved ? sanitizeLoadout(saved) : { ...RECOMMENDED_LOADOUT };
    $('gear-recommended').addEventListener('click', () => this.set({ ...RECOMMENDED_LOADOUT }));
    $('gear-empty').addEventListener('click', () => this.set({}));
    $('gear-start').addEventListener('click', () => {
      if (this.missing().length) return;
      this.hide();
      this.onStart({ ...this.loadout });
    });
  }

  show(rules: PackRules | null = null): void {
    this.rules = rules;
    if (rules) {
      // Take out anything the mission forbids.
      let l = { ...this.loadout };
      for (const id of rules.forbidden) delete l[id];
      for (const id of rules.required) if (!count(l, id)) l = addItem(l, id);
      this.loadout = l;
    }
    const brief = $('gear-brief');
    brief.hidden = !rules;
    if (rules) {
      brief.innerHTML = `<h2></h2><p></p><ol></ol>`;
      brief.querySelector('h2')!.textContent = rules.title;
      brief.querySelector('p')!.textContent = rules.brief;
      brief.querySelector('ol')!.replaceChildren(
        ...rules.objectives.map((o) => {
          const li = document.createElement('li');
          li.textContent = o;
          return li;
        }),
      );
    }
    this.root.hidden = false;
    this.render();
  }

  private missing(): GearId[] {
    return (this.rules?.required ?? []).filter((id) => !count(this.loadout, id));
  }

  private forbidden(id: GearId): boolean {
    return this.rules?.forbidden.includes(id) ?? false;
  }

  hide(): void {
    this.root.hidden = true;
  }

  private set(next: Loadout): void {
    this.loadout = next;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    this.render();
  }

  private render(): void {
    const l = this.loadout;
    const list = $('gear-list');
    list.replaceChildren();
    for (const cat of Object.keys(CATEGORY_TITLES) as GearCategory[]) {
      const h = document.createElement('h3');
      h.textContent = CATEGORY_TITLES[cat];
      list.append(h);
      for (const id of GEAR_ORDER.filter((g) => GEAR[g].category === cat)) {
        list.append(this.row(id));
      }
    }

    const kg = totalWeight(l);
    $('gear-weight').textContent = `${kg.toFixed(1)} / ${MAX_CARRY_KG} kg`;
    const bar = $('gear-weight-bar');
    bar.style.width = `${Math.min(100, (kg / MAX_CARRY_KG) * 100)}%`;
    bar.className = kg > COMFORT_CARRY_KG ? 'heavy' : '';
    $('gear-comfort').style.left = `${(COMFORT_CARRY_KG / MAX_CARRY_KG) * 100}%`;
    $('gear-comfort').title = `Above ${COMFORT_CARRY_KG} kg every step costs extra stamina`;

    const used = usedSlots(l);
    $('gear-slots').textContent = `${used} / ${BAG_SLOTS}`;
    const grid = $('gear-slot-grid');
    grid.replaceChildren();
    for (const id of GEAR_ORDER) {
      const item = GEAR[id];
      for (let n = 0; n < count(l, id) * item.slots; n++) {
        const cell = document.createElement('div');
        cell.className = 'slot filled';
        cell.style.background = ITEM_COLORS[id] ?? '#64748b';
        cell.title = item.name;
        cell.textContent = item.name.slice(0, 2);
        grid.append(cell);
      }
    }
    for (let n = used; n < BAG_SLOTS; n++) {
      const cell = document.createElement('div');
      cell.className = 'slot';
      grid.append(cell);
    }

    const missing = this.missing();
    const start = $<HTMLButtonElement>('gear-start');
    start.disabled = missing.length > 0;
    start.textContent = this.rules ? 'Start mission' : 'Leave Camp 4 and climb';
    const warnings = $('gear-warnings');
    const notes = [
      ...missing.map((id) => `This mission needs: ${GEAR[id].name}.`),
      ...loadoutWarnings(l).filter((w) => !(this.rules?.forbidden.length && /oxygen/i.test(w))),
    ];
    warnings.replaceChildren(
      ...notes.map((w) => {
        const li = document.createElement('li');
        li.textContent = w;
        return li;
      }),
    );
    if (!warnings.children.length) {
      const li = document.createElement('li');
      li.className = 'ok';
      li.textContent = 'Well packed. Watch the weather and your turnaround time (13:00).';
      warnings.append(li);
    }

    const fc = $('gear-forecast');
    fc.replaceChildren(
      ...forecast(this.weatherSeed(), Date.now() / 1000, 6, 120).map((f, i) => {
        const d = document.createElement('div');
        d.className = `fc ${f.kind}`;
        const icon = f.kind === 'storm' ? '🌨' : f.kind === 'windy' ? '💨' : '☀';
        d.innerHTML = `<b>${i === 0 ? 'now' : `+${i * 2} min`}</b><span>${icon}</span><small>${Math.round(f.windKmh)} km/h</small>`;
        d.title = f.kind;
        return d;
      }),
    );
  }

  private row(id: GearId): HTMLElement {
    const item = GEAR[id];
    const n = count(this.loadout, id);
    const row = document.createElement('div');
    row.className = `gear-row${n ? ' packed' : ''}`;
    const reason = this.forbidden(id)
      ? 'Not allowed in this mission.'
      : cannotAdd(this.loadout, id);
    if (this.forbidden(id)) row.classList.add('forbidden');
    const slots = item.slots ? `${item.slots} slot${item.slots > 1 ? 's' : ''}` : 'worn';
    row.innerHTML = `
      <div class="gear-info">
        <div class="gear-name">${item.name}</div>
        <div class="gear-meta">${item.weight} kg · ${slots}${item.warmth ? ` · warmth +${item.warmth}` : ''}</div>
        <div class="gear-effect">${item.effect}</div>
      </div>
      <div class="gear-qty">
        <button type="button" class="minus" aria-label="Remove ${item.name}" ${n ? '' : 'disabled'}>−</button>
        <span>${item.max > 1 ? `${n}/${item.max}` : n ? '✓' : '–'}</span>
        <button type="button" class="plus" aria-label="Add ${item.name}" ${reason ? 'disabled' : ''} title="${reason ?? ''}">+</button>
      </div>`;
    row
      .querySelector('.minus')!
      .addEventListener('click', () => this.set(removeItem(this.loadout, id)));
    row
      .querySelector('.plus')!
      .addEventListener('click', () => this.set(addItem(this.loadout, id)));
    return row;
  }
}
