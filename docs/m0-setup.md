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

If you only deploy through GitHub Actions, put these two values in GitHub secrets instead (section 3) and skip the rest of this section.

To use them on your computer, create `client/.env.local` (it is git-ignored, so it never gets committed):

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

You don't need to build anything on your computer: GitHub Actions builds the game for you (`.github/workflows/deploy.yml`). The Supabase keys are baked into the JavaScript at build time, so they go into GitHub secrets.

### Add the secrets (once)

In GitHub, open the repository's **Settings > Secrets and variables > Actions**, and on the **Secrets** tab click **New repository secret** for each of these:

| Secret                   | Where to find it                                            |
| ------------------------ | ----------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | Supabase: Project Settings > API > Project URL              |
| `VITE_SUPABASE_ANON_KEY` | Supabase: Project Settings > API > publishable / anon key   |
| `FTP_SERVER`             | hPanel: Files > FTP Accounts, the FTP IP or hostname        |
| `FTP_USERNAME`           | same page, the FTP username                                 |
| `FTP_PASSWORD`           | same page; use **Change FTP password** if you don't know it |

The FTP secrets are optional: without them, use option B below.

Optional **Variables** (same page, Variables tab): `FTP_SERVER_DIR` if the game should go somewhere other than `public_html/` (for example `public_html/play/`, always ending in `/`), and `FTP_PROTOCOL` set to `ftp` if the upload fails with a TLS error.

### Option A: automatic upload over FTP

Every push to `main` builds the game and uploads it to your site. To deploy without a new commit, open **Actions > Build and deploy to Hostinger > Run workflow** on `main`.

### Option B: upload the zip yourself

Every push (on any branch) saves the built site as an artifact.

1. Open **Actions**, click the latest **Build and deploy to Hostinger** run, and download **summit-8000-site** under Artifacts. It's a zip containing `index.html` and an `assets/` folder.
2. In **hPanel > Websites > your site > File Manager**, open `public_html` (or a subfolder), upload the zip, right-click it and choose **Extract**, then delete the zip.

If you added the secrets after a run, click **Re-run all jobs** so the new build includes them.

### After uploading

- Make sure the site has HTTPS turned on (hPanel > Security > SSL). Browsers need it for secure WebSockets.
- The build uses relative paths, so it works in the root or in any subfolder.
- Open `https://yourdomain.com/?room=test`, and send the same link to a friend. The HUD should say **Network: Supabase Realtime**. If it says **Local**, the Supabase secrets were missing when the site was built.

### Building on your own computer instead

If you have the space, `npm run build` with `client/.env.local` filled in produces the same files in `client/dist/`.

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
