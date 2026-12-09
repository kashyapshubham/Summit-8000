# M0 setup: run, connect Supabase, deploy to Hostinger

M0 is the project skeleton: a snowy test slope where everyone in the same room sees each other's climber move. There is no game server yet. Player sync goes through **Supabase Realtime**, so the whole game can be hosted as static files on **Hostinger Cloud Startup** (or any Web plan) without a VPS.

```
 Browser A ──┐                                   ┌── Browser B
             │  WebSocket (wss://…supabase.co)   │
             └──────► Supabase Realtime ◄────────┘
                      channel "room:<id>"
                      - broadcast: climber positions
                      - presence: who is in the room

 Hostinger Cloud Startup: serves index.html + JS (static files only)
```

## 1. Run it on your computer

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the link Vite prints (usually http://localhost:5173), pick a nickname and join. Without Supabase keys the game uses **local mode**: tabs in the same browser see each other, which is enough to try the controls and the sync. Open a second tab with the same room link to see two climbers.

Controls: WASD or arrow keys to move, Shift to hurry, drag the mouse to look around, scroll to zoom.

Other commands:

| Command                                                 | What it does                                     |
| ------------------------------------------------------- | ------------------------------------------------ |
| `npm run build`                                         | Builds the static site into `client/dist/`       |
| `npm run preview`                                       | Serves the built site locally to check it        |
| `npm test`                                              | Unit tests (shared rules and the network config) |
| `npm run typecheck` / `npm run lint` / `npm run format` | Code checks; CI runs these on every push         |

## 2. Create a Supabase project (free)

1. Sign up at [supabase.com](https://supabase.com) and create a new project. Any region close to your players works; the database password is not needed for M0.
2. Open **Project Settings > API** and copy:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **publishable / anon** key
3. In **Realtime > Settings**, leave "Allow public access to channels" turned on (the default), so the game can join channels without logins. M0 has no accounts yet.

Then create `client/.env.local` (it is git-ignored, so it never gets committed):

```bash
cp client/.env.example client/.env.local
```

and fill in:

```
VITE_SUPABASE_URL=https://abcd1234.supabase.co
VITE_SUPABASE_ANON_KEY=<your publishable / anon key>
```

Restart `npm run dev`. The HUD should now say **Network: Supabase Realtime**, and two different browsers or computers that open the same room link will see each other.

**Keys and safety.** The publishable/anon key is designed to be public: it ends up in the browser's JavaScript, like Supabase's own examples. **Never** put the `service_role` or secret key in the client or in this repo. Because anyone with the site can join any room, treat M0 rooms as public playtest rooms. Private channels with Supabase Auth can come later, together with accounts.

### Free-tier limits that matter

From Supabase's [Realtime limits](https://supabase.com/docs/guides/realtime/limits) and [message billing](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages):

- 200 concurrent connections and 100 messages per second per project.
- 2 million messages per month. A broadcast counts once when sent plus once for each player who receives it.

A moving climber sends 10 updates per second (1 per second when standing still). Two players moving the whole time use about 40 messages per second, so roughly 14 hours of two-player play per month on the free plan; four players use about 6 times that per hour. That is plenty for prototyping. If it gets tight, lower `SEND_RATE_HZ` in `shared/src/protocol.ts`, upgrade Supabase, or move to the VPS server described below.

## 3. Deploy to Hostinger Cloud Startup

The keys are baked into the JavaScript at build time, so build on your computer with `client/.env.local` filled in:

```bash
npm run build
```

Upload **the contents of** `client/dist/` (not the folder itself) to your site:

- **hPanel > Websites > your site > File Manager**, open `public_html` (or a subfolder such as `public_html/play/`), and upload `index.html` and the `assets/` folder. Or use FTP with the details from hPanel.
- The build uses relative paths, so it works in the root or in any subfolder.
- Make sure the site has HTTPS turned on (hPanel > Security > SSL). Browsers need it for secure WebSockets.

Open `https://yourdomain.com/?room=test`, and send the same link to a friend.

When you push a new version, rebuild and upload again. A GitHub Action that builds and uploads automatically can come in a later milestone.

## 4. Swapping to a VPS server later

All networking goes through one small interface, `RoomTransport` in `client/src/net/RoomTransport.ts`:

- `SupabaseTransport` is today's implementation (broadcast plus presence).
- `LocalTransport` uses the browser's BroadcastChannel for offline testing.
- `createTransport.ts` picks one from `VITE_REALTIME_PROVIDER` (`supabase` or `local`; empty means Supabase when keys are set, otherwise local).

The game (`client/src/game/Game.ts`) only calls `join`, `sendState`, `onState`, `onPlayersChanged`, `onPlayerLeft` and `leave`. When the game needs an authoritative server (anti-cheat, server-side ropes and weather, from milestone M3/M4 on), add a `ColyseusTransport` that implements the same interface, add `colyseus` to the provider switch, and point it at the VPS. The message shapes in `shared/src/protocol.ts` are already transport-agnostic, and the rules in `shared/` can run on the server unchanged.

## Project layout

```
client/            Babylon.js + Vite browser game
  src/game/        scene, climber, keyboard input
  src/net/         RoomTransport + Supabase and local implementations
shared/            code with no browser dependencies: protocol, terrain, interpolation (+ tests)
.github/workflows/ CI: typecheck, lint, format, tests, build
```
