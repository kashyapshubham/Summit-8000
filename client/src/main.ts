import { randomId, sanitizeName, sanitizeRoomId, type PlayerInfo } from '@summit/shared';
import { Game } from './game/Game';
import { createTransport, resolveTransportConfig } from './net/createTransport';
import { GearScreen } from './ui/GearScreen';
import { Hud } from './ui/Hud';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const lobby = $<HTMLFormElement>('lobby');
const nameInput = $<HTMLInputElement>('name');
const roomInput = $<HTMLInputElement>('room');
const lobbyError = $<HTMLParagraphElement>('lobby-error');
const hudPanel = $<HTMLDivElement>('hud');

const params = new URLSearchParams(location.search);
roomInput.value = sanitizeRoomId(params.get('room') ?? '') || `camp4-${randomId(4)}`;
nameInput.value = localStorage.getItem('summit8000:name') ?? '';
(nameInput.value ? roomInput : nameInput).focus();

lobby.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = sanitizeName(nameInput.value);
  const roomId = sanitizeRoomId(roomInput.value);
  if (!roomId) return showError('Room names can use letters, numbers and dashes.');
  localStorage.setItem('summit8000:name', name);

  const button = lobby.querySelector('button')!;
  button.disabled = true;
  button.textContent = 'Joining…';
  try {
    await startGame(roomId, { id: randomId(10), name });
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

async function startGame(roomId: string, self: PlayerInfo): Promise<void> {
  const transport = createTransport(resolveTransportConfig(import.meta.env));
  const game = new Game($<HTMLCanvasElement>('game'), self, transport, roomId);
  const hud = new Hud();
  const gear = new GearScreen(() => game.weatherSeed);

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
    game.dispose();
    throw err;
  }

  const url = new URL(location.href);
  url.searchParams.set('room', roomId);
  history.replaceState(null, '', url);

  $('hud-room').textContent = roomId;
  $('hud-net').textContent = transport.label;
  $('copy-link').addEventListener(
    'click',
    () => void navigator.clipboard?.writeText(url.toString()),
  );
  window.addEventListener('pagehide', () => void transport.leave());

  const toPacking = () => {
    hud.show(false);
    hudPanel.hidden = true;
    game.input.enabled = false;
    gear.show();
  };

  game.onMessage = (text, kind) => hud.message(text, kind);
  game.onEnd = (result) => {
    hud.show(false);
    game.input.enabled = false;
    hud.showOutcome(result, toPacking);
  };
  gear.onStart = (loadout) => {
    hud.show(true);
    hudPanel.hidden = false;
    game.input.enabled = true;
    game.beginExpedition(loadout);
    $<HTMLCanvasElement>('game').focus();
  };

  $('btn-retreat').addEventListener('click', () => {
    if (game.inCamp) game.endByChoice('retreat');
    else
      hud.message(
        'You can only end the expedition back in Camp 4. Go down, or call for rescue.',
        'warn',
      );
  });
  $('btn-rescue').addEventListener('click', () => {
    if (game.inExpedition) game.endByChoice('rescued');
  });

  window.setInterval(() => {
    if (game.inExpedition) hud.update(game.hudState());
  }, 100);

  // Handy for playtesting from the browser console.
  (window as unknown as { summit: Game }).summit = game;

  lobby.hidden = true;
  game.start();
  toPacking();
}
