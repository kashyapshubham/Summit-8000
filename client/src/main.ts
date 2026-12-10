import {
  randomId,
  sanitizeName,
  sanitizeRoomId,
  type Loadout,
  type PlayerInfo,
} from '@summit/shared';
import { showAds } from './ads';
import { Sound } from './audio/Sound';
import { Game, type GameEvent } from './game/Game';
import {
  MISSIONS,
  MissionRunner,
  formatSeconds,
  isUnlocked,
  loadProgress,
  rankFor,
  totalStars,
  type MissionDef,
  type MissionResult,
} from './game/Missions';
import { LocalTransport } from './net/LocalTransport';
import { createTransport, resolveTransportConfig } from './net/createTransport';
import { GearScreen } from './ui/GearScreen';
import { Hud } from './ui/Hud';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const titleScreen = $('title');
const missionsPanel = $('missions');
const howto = $('howto');
const lobby = $<HTMLFormElement>('lobby');
const nameInput = $<HTMLInputElement>('name');
const roomInput = $<HTMLInputElement>('room');
const lobbyError = $<HTMLParagraphElement>('lobby-error');
const roomPanel = $<HTMLDivElement>('hud');
const tracker = $('tracker');
const pausePanel = $('pause');
const mresult = $('mresult');

const sound = new Sound();
const hud = new Hud();
let game: Game | null = null;
let gear: GearScreen | null = null;
let mode: 'missions' | 'free' = 'missions';
let runner: MissionRunner | null = null;
let currentMission: MissionDef | null = null;
let lastLoadout: Loadout | null = null;

const params = new URLSearchParams(location.search);
roomInput.value = sanitizeRoomId(params.get('room') ?? '') || `camp4-${randomId(4)}`;
nameInput.value = localStorage.getItem('summit8000:name') ?? '';

// ── Menus ────────────────────────────────────────────────────────────────────

function showOnly(el: HTMLElement | null): void {
  for (const panel of [titleScreen, missionsPanel, howto, lobby, mresult, pausePanel]) {
    panel.hidden = panel !== el;
  }
  if (el) showAds(el);
}

function renderTitle(): void {
  const p = loadProgress();
  const stars = totalStars(p);
  const rank = rankFor(stars);
  $('title-rank').innerHTML = `<b></b><span></span>`;
  $('title-rank').querySelector('b')!.textContent = rank.name;
  $('title-rank').querySelector('span')!.textContent =
    `★ ${stars} / ${MISSIONS.length * 3} · 🪙 ${p.coins}${rank.next ? ` · next rank at ★ ${rank.next}` : ''}`;
  $('btn-mute').textContent = sound.muted ? '🔇' : '🔊';
}

function renderMissions(): void {
  const p = loadProgress();
  const stars = totalStars(p);
  $('missions-stats').textContent = `${rankFor(stars).name} · ★ ${stars} · 🪙 ${p.coins}`;
  const list = $('mission-list');
  list.replaceChildren(
    ...MISSIONS.map((m, i) => {
      const unlocked = isUnlocked(p, i);
      const got = p.stars[m.id] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mission-card${unlocked ? '' : ' locked'}${got ? ' done' : ''}`;
      card.disabled = !unlocked;
      card.innerHTML = `<div class="mc-title"></div><div class="mc-tag"></div><div class="mc-foot"><span class="mc-stars"></span><span class="mc-best"></span></div>`;
      card.querySelector('.mc-title')!.textContent = unlocked ? m.title : `🔒 ${m.title}`;
      card.querySelector('.mc-tag')!.textContent = unlocked
        ? m.tagline
        : 'Finish the previous mission to unlock.';
      card.querySelector('.mc-stars')!.textContent = '★'.repeat(got) + '☆'.repeat(3 - got);
      card.querySelector('.mc-best')!.textContent = p.best[m.id] ? `Best ${p.best[m.id]}` : '';
      card.addEventListener('click', () => {
        sound.click();
        startMission(m);
      });
      return card;
    }),
  );
}

document.addEventListener('pointerdown', () => sound.unlock(), { once: true });
document.addEventListener('keydown', () => sound.unlock(), { once: true });

$('btn-missions').addEventListener('click', () => {
  sound.click();
  renderMissions();
  showOnly(missionsPanel);
});
$('btn-free').addEventListener('click', () => {
  sound.click();
  if (game && mode === 'missions') {
    // The solo game can't join a shared room: reload into the lobby.
    location.href = `${location.pathname}?play=friends`;
    return;
  }
  showOnly(lobby);
  (nameInput.value ? roomInput : nameInput).focus();
});
$('btn-howto').addEventListener('click', () => showOnly(howto));
$('howto-back').addEventListener('click', () => backToTitle());
$('missions-back').addEventListener('click', () => backToTitle());
$('lobby-back').addEventListener('click', () => backToTitle());
$('btn-mute').addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  renderTitle();
});

function backToTitle(): void {
  renderTitle();
  showOnly(titleScreen);
}

// ── Starting the game ────────────────────────────────────────────────────────

function wireGame(g: Game): void {
  g.onMessage = (text, kind) => {
    hud.message(text, kind);
    if (kind === 'danger') sound.warning();
  };
  g.onEvent = (e: GameEvent) => {
    switch (e.type) {
      case 'step':
        sound.step();
        break;
      case 'anchor':
        sound.clink();
        break;
      case 'fall':
      case 'crevasse':
        sound.fall();
        break;
      case 'hit':
        sound.thud();
        break;
      case 'pickup':
        sound.pickup();
        break;
      case 'objective':
        sound.objective();
        break;
      case 'summit':
        sound.fanfare();
        break;
    }
    runner?.handleEvent(e);
  };
  g.onFrame = (dt) => runner?.update(dt);
  g.onEnd = (result) => {
    hud.show(false);
    tracker.hidden = true;
    g.input.enabled = false;
    if (mode === 'free') {
      hud.showOutcome(result, toPacking);
      showAds($('outcome'));
    } else if (runner && (result.outcome === 'died' || result.outcome === 'rescued')) {
      runner.fail(
        result.outcome === 'died' ? 'You died on the mountain.' : 'You called for a rescue.',
      );
    }
  };

  $('btn-retreat').onclick = () => {
    if (mode === 'missions') {
      hud.message(
        'Missions end when you finish the objectives. Esc to pause, restart or quit.',
        'info',
      );
    } else if (g.inCamp) g.endByChoice('retreat');
    else
      hud.message(
        'You can only end the expedition back in Camp 4. Go down, or call for rescue.',
        'warn',
      );
  };
  $('btn-rescue').onclick = () => {
    if (g.inExpedition) g.endByChoice('rescued');
  };

  window.setInterval(() => {
    if (!g.inExpedition) return;
    const s = g.hudState();
    hud.update(s);
    sound.wind(s.windKmh, s.mode === 'tent' || s.mode === 'crevasse');
    if (runner) updateTracker(runner);
  }, 100);

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || !g.inExpedition) return;
    setPaused(!g.paused);
  });
  (window as unknown as { summit: Game }).summit = g;
}

function setPaused(paused: boolean): void {
  if (!game) return;
  game.paused = paused;
  game.input.enabled = !paused;
  game.input.clear();
  pausePanel.hidden = !paused;
  $('pause-restart').hidden = mode !== 'missions';
}

$('pause-resume').addEventListener('click', () => setPaused(false));
$('pause-restart').addEventListener('click', () => {
  setPaused(false);
  restartMission();
});
$('pause-quit').addEventListener('click', () => {
  location.href = location.pathname;
});

function updateTracker(r: MissionRunner): void {
  const t = r.tracker();
  $('tr-title').textContent = `${t.title} · ${t.step}/${t.steps}`;
  $('tr-time').textContent =
    t.timeLeft !== null ? `⏱ ${formatSeconds(t.timeLeft)}` : formatSeconds(t.elapsed);
  $('tr-time').className = t.timeLeft !== null && t.timeLeft < 30 ? 'late' : '';
  $('tr-objective').textContent = t.objective;
  $('tr-progress').textContent = t.progress;
  const arrow = $('tr-arrow');
  arrow.hidden = t.bearing === null;
  if (t.bearing !== null) arrow.style.transform = `rotate(${t.bearing}rad)`;
  $('tr-dist').textContent = t.distance !== null ? `${Math.round(t.distance)} m` : '';
}

/** Solo game for missions: no network, no shared room. */
function ensureSoloGame(): Game {
  if (game) return game;
  mode = 'missions';
  const name = sanitizeName(localStorage.getItem('summit8000:name') ?? 'Climber');
  const self = { id: randomId(10), name };
  const room = `solo-${randomId(8)}`;
  const transport = new LocalTransport();
  const g = new Game($<HTMLCanvasElement>('game'), self, transport, room);
  void transport.join(room, self);
  game = g;
  gear = new GearScreen(() => g.weatherSeed);
  gear.onStart = (loadout) => beginMission(loadout);
  wireGame(g);
  g.start();
  return g;
}

function startMission(m: MissionDef): void {
  ensureSoloGame();
  currentMission = m;
  showOnly(null);
  gear!.show({
    title: m.title,
    brief: m.brief,
    objectives: m.objectives.map((o) => o.label),
    required: m.required ?? [],
    forbidden: m.forbidden ?? [],
  });
}

function beginMission(loadout: Loadout): void {
  const g = game!;
  const m = currentMission!;
  lastLoadout = loadout;
  runner?.dispose();
  const r = new MissionRunner(g, m);
  runner = r;
  r.onMessage = (text, kind) => hud.message(text, kind);
  r.onEnd = (result) => window.setTimeout(() => showMissionResult(result), 900);
  hud.show(true);
  roomPanel.hidden = true;
  tracker.hidden = false;
  g.input.enabled = true;
  g.beginExpedition(loadout, r.options());
  r.start();
  updateTracker(r);
  $<HTMLCanvasElement>('game').focus();
}

function restartMission(): void {
  if (!game || !currentMission || !lastLoadout) return;
  const loadout = lastLoadout;
  const old = runner;
  runner = null;
  old?.dispose();
  game.endMission('failed');
  window.setTimeout(() => beginMission(loadout), 700);
}

function showMissionResult(r: MissionResult): void {
  if (runner?.mission !== r.mission) return; // a restart replaced this run
  hud.show(false);
  tracker.hidden = true;
  if (r.success) sound.fanfare();
  else sound.fail();
  $('mr-title').textContent = r.success
    ? `${r.mission.title}: complete!`
    : `${r.mission.title}: failed`;
  $('mr-stars').textContent = r.success ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : '';
  $('mr-reason').textContent = r.success ? '' : r.reason;
  $('mr-lines').replaceChildren(
    ...r.starLines.map((l) => {
      const li = document.createElement('li');
      li.textContent = `${l.got ? '★' : '☆'} ${l.label}`;
      li.className = l.got ? 'got' : '';
      return li;
    }),
  );
  $('mr-score').innerHTML = r.success
    ? `Score <b>${r.score}</b>${r.best ? ' · new best!' : ''} · +${r.coins} 🪙 · time ${formatSeconds(r.stats.seconds)} · falls ${r.stats.falls}`
    : `Time ${formatSeconds(r.stats.seconds)} · falls ${r.stats.falls}`;
  const idx = MISSIONS.indexOf(r.mission);
  const next = MISSIONS[idx + 1];
  const nextBtn = $<HTMLButtonElement>('mr-next');
  nextBtn.hidden = !next || !isUnlocked(loadProgress(), idx + 1);
  nextBtn.onclick = () => next && startMission(next);
  $('mr-retry').onclick = () => startMission(r.mission);
  $('mr-menu').onclick = () => {
    renderMissions();
    showOnly(missionsPanel);
  };
  showOnly(mresult);
}

// ── Free climb with friends (the multiplayer room) ────────────────────────────

lobby.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = sanitizeName(nameInput.value);
  const roomId = sanitizeRoomId(roomInput.value);
  if (!roomId) return showError('Room names can use letters, numbers and dashes.');
  localStorage.setItem('summit8000:name', name);

  const button = lobby.querySelector<HTMLButtonElement>('button[type=submit]')!;
  button.disabled = true;
  button.textContent = 'Joining…';
  try {
    await startFreeClimb(roomId, { id: randomId(10), name });
  } catch (err) {
    console.error(err);
    showError(err instanceof Error ? err.message : String(err));
    button.disabled = false;
    button.textContent = 'Go to Camp 4';
  }
});

function showError(message: string): void {
  lobbyError.textContent = message;
  lobbyError.hidden = false;
}

function toPacking(): void {
  hud.show(false);
  roomPanel.hidden = true;
  game!.input.enabled = false;
  gear!.show(null);
}

async function startFreeClimb(roomId: string, self: PlayerInfo): Promise<void> {
  mode = 'free';
  const transport = createTransport(resolveTransportConfig(import.meta.env));
  const g = new Game($<HTMLCanvasElement>('game'), self, transport, roomId);
  game = g;
  gear = new GearScreen(() => g.weatherSeed);

  transport.onPlayersChanged((players) => {
    const list = $<HTMLUListElement>('hud-players');
    list.replaceChildren(
      ...players.map((p) => {
        const li = document.createElement('li');
        li.textContent = p.id === self.id ? `${p.name} (you)` : p.name;
        return li;
      }),
    );
  });

  try {
    await transport.join(roomId, self);
  } catch (err) {
    g.dispose();
    game = null;
    throw err;
  }

  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('play', 'friends');
  url.searchParams.set('room', roomId);
  history.replaceState(null, '', url);

  $('hud-room').textContent = roomId;
  $('hud-net').textContent = transport.label;
  $('copy-link').addEventListener(
    'click',
    () => void navigator.clipboard?.writeText(url.toString()),
  );
  window.addEventListener('pagehide', () => void transport.leave());

  wireGame(g);
  gear.onStart = (loadout) => {
    hud.show(true);
    roomPanel.hidden = false;
    g.input.enabled = true;
    g.beginExpedition(loadout);
    $<HTMLCanvasElement>('game').focus();
  };

  showOnly(null);
  g.start();
  toPacking();
}

// ── First screen ─────────────────────────────────────────────────────────────

renderTitle();
if (params.get('play') === 'friends') {
  showOnly(lobby);
  (nameInput.value ? roomInput : nameInput).focus();
} else {
  showOnly(titleScreen);
}
