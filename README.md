# Summit 8000

An online multiplayer mountain-climbing game in the browser. Climb the 8,000 m peaks with other players. Manage oxygen and stamina, rope up with a team, and race the weather to the summit.

> **Status:** Pre-production. This README is the plan for the first playable prototype. Nothing is built yet.

---

## The MVP in one sentence

**Up to 4 players open a link in their browser, meet at Camp 4 on one mountain, rope up, and try to reach the summit and get back down before their oxygen runs out or the storm arrives.**

Everything not needed for that sentence waits until after the MVP.

### The one mountain

**Everest via the South Col, from Camp 4 (7,950 m) to the summit (8,849 m) and back.** It is the most famous route, and its final push has clear landmarks: the Balcony, the South Summit, the Hillary Step and the summit. One climb takes about 15 to 25 minutes. The terrain is stylized and shortened, not a 1:1 copy.

### In scope

- One route on one mountain, made of connected climbing sections
- Climbing, walking and clipping into fixed ropes, in third person
- Stamina, oxygen (bottles plus flow rate) and body warmth
- One weather event: a storm front on a visible timer
- 1 to 4 players in a room, with a join link, a rope team and simple chat
- Falls, being stuck, and a basic rescue: a teammate can short-rope you down
- Run results: time, oxygen used, summit yes/no, plus a simple leaderboard

### Out of scope until after the MVP

Other peaks, gear shop and progression, acclimatization over days, base camp management, skill trees, accounts with passwords, asynchronous ghosts, mobile controls, voice chat, realistic avalanches.

---

## How it works

### What the player does, moment to moment

1. **Pick a line.** The route is fixed ropes plus a few optional shortcuts that are faster but risky to free-climb.
2. **Move and spend stamina.** Every step costs stamina. The cost goes up with slope and altitude, and it goes down with more oxygen flow. Stamina comes back while resting, and comes back faster when clipped in.
3. **Manage oxygen.** You carry 2 bottles and can set the flow from 0 to 4 L/min. A higher flow means more stamina and warmth, but the bottle runs out sooner. Above 8,500 m without oxygen, your vision blurs and your controls lag (hypoxia).
4. **Clip and unclip.** On fixed ropes, a fall is caught. Off the rope, a fall slides you down and costs health. Teammates who are roped to each other can catch each other's falls.
5. **Watch the weather.** The storm arrives at a set time, with some random variation. It brings wind gusts that push you, cold that drains warmth, and lower visibility. The turnaround time is the real decision: summit late, or turn back now.
6. **Get down.** The run counts only if you get back to Camp 4. The descent is where tired, low-oxygen climbers get into trouble.

### Multiplayer

- **Rooms:** The host creates a room and shares the link. Up to 4 players. A small lobby at Camp 4.
- **Rope team:** Players can link up to 2 others with a rope. A roped teammate can hold your fall, but a slow climber also slows the team (the rope goes tight).
- **Shared fixed ropes:** Only a few players fit on a rope section at once, which creates realistic queues, the Hillary Step bottleneck.
- **Rescue:** A climber who is down sends a distress call. A teammate can give them their spare bottle or short-rope them down.
- **Race mode** (stretch goal): Same room, no ropes between players, and the fastest summit-and-return wins.

### Architecture

```
 Browser (client)                         Hostinger VPS (server)
 ┌───────────────────────────┐   WSS    ┌──────────────────────────────┐
 │ Babylon.js + Havok physics│◄────────►│ Colyseus game server (Node)  │
 │ Input + client prediction │          │  - rooms (≤4 players)        │
 │ HUD (O2, stamina, storm)  │          │  - authoritative sim @ 20 Hz │
 │ Vite + TypeScript         │          │  - weather + oxygen + falls  │
 └───────────────────────────┘          ├──────────────────────────────┤
          ▲  static files (HTTPS)       │ Nginx: TLS, serves client,   │
          └─────────────────────────────│        proxies /ws to server │
                                        │ SQLite: runs + leaderboard   │
                                        └──────────────────────────────┘
```

- **Client:** TypeScript, [Babylon.js](https://www.babylonjs.com) for 3D, with its built-in Havok physics for ropes and falls, and Vite for building. It reads input, predicts the player's own movement locally, draws the other players from server snapshots, and shows the HUD.
- **Server:** Node.js with [Colyseus](https://colyseus.io) 0.18, which has built-in client prediction and lag compensation and handles rooms, matchmaking by link, and syncing state to every player. The server decides the result of anything that matters (oxygen, stamina, falls, rope tension, weather), so a player can't cheat by editing their own client.
- **Shared code:** One `shared/` package for the climbing rules and constants, used by both the client (for prediction) and the server (as the authority).
- **Data:** SQLite on the VPS for run results. A player is identified by a nickname and a browser token, with no accounts yet.

### Hosting on Hostinger

Real-time multiplayer needs the server to accept incoming WebSocket connections. Hostinger's Web and Cloud hosting plans only allow outgoing WebSocket connections, and their Node.js apps can't keep background processes or custom ports running. So the game server needs a **Hostinger VPS** (KVM 2 is recommended):

- Ubuntu, Node.js LTS, the game server run by PM2 so it restarts if it crashes
- Nginx serves the built client and proxies `/ws` to Colyseus
- A free HTTPS certificate from Let's Encrypt (browsers require `wss://` on HTTPS pages)
- Your domain points at the VPS. If you already have a Web plan, it can host the landing page, while the game itself runs on `play.yourdomain` on the VPS.

This stack follows the project's engine and networking recommendation: Babylon.js 9, Colyseus 0.18 and a KVM 2 VPS.

---

## Roadmap

Estimates assume one developer working part-time (about 15 to 20 hours a week). Each milestone ends with something you can play or test.

### M0: Project setup (week 1)
- Monorepo: `client/`, `server/`, `shared/` (npm workspaces, TypeScript)
- Vite dev server for the client, Colyseus dev server, ESLint and Prettier
- GitHub Actions that run type checks and tests on every push
- **Done when:** `npm run dev` opens an empty 3D scene that connects to the local server.

### M1: Single-player climber on a test slope (weeks 2 to 3)
- Third-person camera and a capsule-shaped climber
- Walking on slopes, and a "climb" state on steep faces, with a set of hand and foot holds that snap into place
- Basic collision with heightmap terrain
- **Done when:** You can walk up a 40° slope and climb a short wall, and it feels good.

### M2: Survival systems (weeks 4 to 5)
- Stamina, oxygen bottles with a flow-rate control, and warmth, all in `shared/` with unit tests
- Altitude affects the cost of each step, and hypoxia effects (blurry vision, input lag) start without oxygen
- HUD: oxygen gauge, stamina bar, altitude, clock
- **Done when:** A solo run can fail by running out of oxygen, and that failure is easy to understand.

### M3: Networking (weeks 6 to 7)
- Colyseus room, join by link, and a nickname screen
- The server runs the simulation at 20 Hz, and the client predicts its own movement, corrects itself from the server, and smooths other players' movement
- Test with simulated latency (150 ms) and packet loss
- **Done when:** 4 browser tabs climb together without rubber-banding at 150 ms latency.

### M4: Ropes (weeks 8 to 10), the hardest milestone
- Fixed ropes, built on Havok constraints: clip in and out, a caught fall, and a limit on how many players fit on one section
- Rope team: a rope between players, simulated on the server as a distance limit plus tension
- Falls: sliding, being held by a rope or a teammate, and losing health
- **Done when:** Two players roped together can catch each other's fall on the server, and both clients see the same thing.

### M5: The Everest route (weeks 11 to 13)
- Block out the terrain from Camp 4 to the summit, with the landmarks (Balcony, South Summit, Hillary Step, summit)
- Lay fixed ropes along the route, plus 2 risky shortcuts
- Simple low-poly art pass: snow shader, sky, fog for the altitude
- **Done when:** A full climb up and back down works in 15 to 25 minutes.

### M6: Weather and the turnaround decision (week 14)
- A storm front with a timer and random variation. Wind gusts push players, cold drains warmth, and visibility drops.
- Server-side turnaround alerts, and the storm timer on the HUD
- **Done when:** Playtesters argue about whether to turn back.

### M7: Rescue and results (weeks 15 to 16)
- "Down" state, a distress call, handing a bottle to a teammate, and short-roping someone down
- Results screen and a leaderboard saved in SQLite (fastest summit and return, least oxygen used)
- **Done when:** A run ends with a clear result, and a rescued player can still finish.

### M8: Deploy to Hostinger and playtest (weeks 17 to 18)
- Set up the VPS (Node, PM2, Nginx, Let's Encrypt) and a deploy script, or a GitHub Action that deploys over SSH
- Basic monitoring: a health endpoint, PM2 logs, a count of players in rooms
- Two rounds of playtesting with 4 to 8 outside players, then fix the top 10 issues
- **Done when:** Anyone with the link can play a full climb on `https://play.yourdomain`.

**Total: about 18 weeks part-time**, or about 9 weeks full-time.

### Risks and how to reduce them

| Risk | Mitigation |
|---|---|
| Rope physics feels bad or doesn't sync across players | Prototype ropes before the route is built (M4). Keep the server model simple: a distance limit plus tension, and the visible rope is only drawn on the client. |
| Climbing controls feel clumsy | M1 is only about how movement feels. Don't move on until it's fun on a test wall. |
| Latency on long rope pulls | Use the server as the authority with client prediction. Test at 150 ms latency from M3 onward. |
| Too much scope | Anything not in the one-sentence MVP goes on the after-MVP list. |
| Hosting limits | Use a VPS from the start. Don't try to run the server on Web or Cloud plans. |

---

## After the MVP

- More peaks: K2 and Annapurna, each with its own way of being dangerous (avalanches, technical sections)
- Progression: gear (suits, regulators, crampons), acclimatization rotations, and climber skills
- Asynchronous ghosts of the best runs, and seasonal leaderboards
- Accounts, friends, and rescue missions open to any player on the mountain
- Mobile and touch controls

## Local development (planned)

```bash
npm install
npm run dev      # client on :5173, server on :2567
npm test         # unit tests for shared climbing rules
```
