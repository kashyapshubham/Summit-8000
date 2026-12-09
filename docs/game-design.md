# Summit 8000 — Game Design Document

> Working title: **Summit 8000**
> Platform: **Web browser** (desktop first, playable on laptop trackpads), hosted on **Hostinger**
> Genre: Online multiplayer survival-climbing
> Status: Draft v0.1

---

## 1. Pitch

Summit 8000 is a browser game where you climb the world's fourteen 8,000 m peaks with (or against) other players. Every climb is a long, tense expedition: you acclimatize, carry loads between camps, read the weather, clip into fixed ropes, and decide when to turn back. Other climbers are on the mountain with you in real time. You can rope up with them, share the ropes they fix, race them to the top, or go back down to drag them out of the Death Zone.

The core fantasy is **"good judgment beats strength."** The summit is optional; coming home is not.

### Design pillars

1. **The mountain is the enemy.** Altitude, cold, wind and time kill climbers, not other players. There is no PvP combat.
2. **Decisions over dexterity.** Movement should be readable and forgiving. Tension comes from resource and risk choices: turnaround time, oxygen, which route to take.
3. **Other people make it safer, and more complicated.** Teaming up is strictly better for survival, but it asks you to trust strangers.
4. **Respect the real peaks.** Real routes, real camp names, real hazards (Khumbu Icefall, the Bottleneck on K2, Annapurna's avalanche slopes), presented with care for the people who died on them.
5. **Short sessions, long expeditions.** A browser player may have 20 minutes. An expedition is split into stages that can be played in one sitting each.

---

## 2. How the game works (player's view)

```
Main menu ──► Expedition board ──► Base Camp (hub) ──► Climb a stage ──► Camp (save point)
                   ▲                     │                    │
                   │                     ▼                    ▼
                   └──── Rewards ◄── Summit / Retreat / Rescue ◄┘
```

1. **Expedition board.** Pick a mountain and a route, then choose a mode: Solo, Open Mountain (public shared instance), Rope Team (private party of 2 to 4), or Summit Race.
2. **Base Camp hub.** A social 3D space. Buy and repair gear, pack your load (weight matters), check the multi-day weather forecast, join teams, and read the mountain's live "route board" (which ropes are fixed, who is on the mountain, recent incidents).
3. **Climb a stage.** Each stage goes from one camp to the next (for example, Base Camp to Camp 1 through the Khumbu Icefall). This is the core gameplay, described in section 3.
4. **Camp.** Pitch a tent, melt snow, sleep, acclimatize. Camps are save points, so you can close the browser here and continue later.
5. **Summit push.** The final stage from the high camp to the summit and back. It has a hard turnaround time.
6. **Outcome.** Summit and return safely (full reward), retreat (partial reward, keep acclimatization), get rescued (small reward, gear lost), or die (expedition failed, gear lost, character survives as a "lesson learned" so there is no permadeath of the account).

---

## 3. Core gameplay loop

### 3.1 Moment-to-moment (seconds)

The player moves a climber in third person across a terrain mesh. Each surface has a type that sets how you move on it:

| Terrain | How you move | Main risk |
|---|---|---|
| Moraine / walking trail | Free walking | Slow fatigue |
| Snow slope | Walk with crampons, kick steps | Slips if fatigued; avalanche on loaded slopes |
| Steep ice / rock | **Must be clipped** to a fixed rope or own anchor. Click-and-hold to ascend (jumar) | Falls if unclipped |
| Crevasse field / icefall | Ladders and narrow paths; probe ahead | Hidden crevasses, collapsing seracs |
| Knife-edge ridge | Slow, balance meter | Wind gusts push you off |

**The climber's vital stats** (shown as a minimal HUD):

- **Stamina:** spent by moving, regained by resting. The maximum drops as altitude rises and fatigue builds.
- **Oxygen saturation (SpO₂):** falls with altitude, rises with acclimatization and bottled oxygen. Low SpO₂ blurs vision, slows input and causes "bad decisions" (the UI starts hiding information, like the clock or the route marker).
- **Warmth:** falls with wind chill, rises with good gear and moving. Low warmth leads to frostbite on hands/feet, which permanently reduces grip until treated.
- **Hydration / energy:** slow meters refilled at camp by melting snow and eating. Ignoring them shrinks stamina.
- **Bottled oxygen:** a consumable with a flow rate you set (0.5 to 4 L/min). Higher flow helps more but drains faster. Running out high on the mountain is a crisis.

**Core actions:**

- **Clip / unclip** a carabiner to a rope (one key). Being unclipped on steep ground is the main way to die.
- **Jumar up / rappel down** a fixed rope (hold to climb, timing taps for rhythm bonus).
- **Place an anchor** (ice screw, snow picket, rock piton) and **fix a rope** between two anchors. Costs time and gear, but the rope stays on the mountain for everyone (see section 4).
- **Rest** to recover stamina (costs time and warmth).
- **Adjust oxygen flow**.
- **Use the radio** to talk to team and Base Camp, and get weather updates.

### 3.2 Stage loop (minutes)

1. Check the forecast and plan the stage.
2. Climb, managing stats and clipping in where needed.
3. React to events: a gust front, whiteout, rockfall, a stranded player calling for help, a traffic jam at the Bottleneck.
4. Reach the next camp (or turn back).
5. At camp: pitch the tent, melt snow, sleep. Sleeping high builds acclimatization, but sleeping too high too soon risks altitude sickness.

### 3.3 Expedition loop (sessions)

Real climbers do "rotations": go up to a higher camp, then sleep low to adapt. The game rewards the same pattern.

- **Acclimatization** is a per-mountain stat (0 to 100%) that rises when you climb high and sleep lower, and decays slowly over real-world days if you don't play that mountain.
- **Load carrying**: high camps need tents, fuel and oxygen bottles carried up first. Teams can share the carrying, and players can hire NPC Sherpa support with in-game money (with respect: the Sherpas are named, skilled professionals, not "porters" as faceless mules).
- **Weather windows**: each mountain has a simulated weather system with a forecast. The summit push must hit a calm window. Weather is the same for everyone in that mountain instance, so windows become crowded, just like in reality.

### 3.4 Turnaround time

Every summit push has a **turnaround time** that the player sets before leaving the high camp (for example, 13:00). Past it, a warning grows louder. Summiting late is allowed but descent happens in darkness and cold, with much higher risk. This one rule creates most of the game's drama.

### 3.5 Hazards

| Hazard | Behaviour | Counter-play |
|---|---|---|
| Wind / jet stream | Pushes the climber, drains warmth fast | Climb in windows, stay low on ridges |
| Whiteout | Visibility near zero, route markers hidden | Follow fixed ropes, wands, GPS item |
| Avalanche | Triggered on loaded slopes after snowfall | Read slope warnings, cross early in the day |
| Serac / icefall collapse | Timed danger zones | Move through fast, don't rest there |
| Crevasse | Hidden until probed or someone falls in | Rope teams: partners can arrest and haul out |
| Rockfall | Random on rock sections, more in afternoon | Helmet, early starts |
| HAPE / HACE (altitude sickness) | Caused by ascending too fast; stats crash | Descend, medication item, oxygen |
| Frostbite | Low warmth over time | Good gloves/boots, keep moving |

---

## 4. Multiplayer mechanics

### 4.1 Modes

| Mode | Players | Description |
|---|---|---|
| **Solo** | 1 (+ ghosts) | Offline-style. Other players appear as ghosts and their fixed ropes are visible. |
| **Open Mountain** | Up to ~32 per mountain instance | The main mode. Everyone shares the mountain, weather and fixed ropes. |
| **Rope Team** | 2 to 4 friends | Private party inside an Open Mountain or its own instance. |
| **Summit Race** | 2 to 8 | Timed race from a set camp to the summit and back. Shorter, competitive, ranked. |

### 4.2 Rope teams (co-op)

Players in a party can **rope up** to each other with a physical rope (simple chain/spring physics).

- If one climber slips, the others get a quick-time "self-arrest" prompt. Success stops the fall; failure drags them too. Roping up is safer, but only if your partners pay attention.
- The leader breaks trail, which costs more stamina. Followers move cheaper in the leader's steps. Swapping the lead is a real choice.
- Shared load: team members can carry gear for each other.
- Shared voice/text on a team radio channel.

### 4.3 Shared fixed ropes (the "commons")

This is the multiplayer idea that makes the game distinct.

- Any player can place anchors and fix rope. **Ropes persist in the mountain instance for everyone** for the length of the season (see 4.6).
- Rope fixers get credited by name on the rope ("Fixed by Ana_K, 2 days ago") and earn **Reputation** whenever others clip into their rope.
- Ropes **wear out** with use and storms. Badly placed anchors can fail. Players can inspect and re-fix them. This gives the community a shared maintenance job.
- Early in a season, the high mountain has no ropes. The first teams up are fixing the route for everyone else, which is an important (and rewarded) role.

### 4.4 Rescue missions

- A climber in trouble (out of oxygen, frostbitten, injured, hit by HACE) can send an **SOS** over the radio.
- Nearby players get a rescue prompt with location and condition. Rescuers can give oxygen, medication, short-rope the victim (link to them and guide them down), or carry them on steep ground with a team.
- Rescuing costs the rescuer their summit chance and resources. It is rewarded with large Reputation, a unique "Rescuer" track in progression, and gear refunds. It should feel heroic but never free.
- If no players respond within a set time, an NPC rescue (Sherpa team or helicopter below ~6,500 m) can take over at a cost, so a lonely player is never stuck.
- Anti-griefing: SOS spamming has a cooldown and a reputation cost if the caller is fine.

### 4.5 Asynchronous play: ghosts and leaderboards

- Your best climbs are saved as compact **ghost recordings** (position every ~0.25 s plus key events). In Solo and Race you can climb against ghosts of friends or the leaderboard top 10.
- **Leaderboards** per mountain and route: fastest summit and return, fastest without bottled oxygen, most rope fixed, most rescues.
- **Summit registry**: a permanent log of every player who summited each peak, with date, time and whether they used oxygen.
- **Trail markers**: players can leave short preset messages on the route ("Crevasse ahead", "Good bivvy spot"), shown to later players.

### 4.6 Seasons and instances

- Each mountain runs in **seasons** (for example, two real-world weeks). A season resets fixed ropes and weather, and refreshes leaderboards, so early-season rope fixing stays meaningful.
- An Open Mountain instance holds up to ~32 climbers. When it fills, a new instance opens. Ropes are per instance.

### 4.7 Social rules

- No PvP damage. You cannot cut someone's rope or push them.
- Players can mute or block others. Reports go to a moderation queue.
- Text chat uses preset phrases by default, with free text opt-in, which keeps moderation light for a small team.

---

## 5. Progression system

### 5.1 The mountain ladder

Players unlock harder peaks by proving themselves on easier ones. Training peaks below 8,000 m come first so new players learn the systems safely.

| Tier | Mountain | Role in progression |
|---|---|---|
| 0 — Training | **Island Peak** (6,189 m) | Tutorial: clipping, ropes, crampons, first altitude effects |
| 1 — Training | **Ama Dablam** (6,812 m) | Technical climbing, first overnight camp |
| 2 — First 8000er | **Cho Oyu** (8,188 m) | Usually rated the most accessible 8000er. Introduces the Death Zone and oxygen |
| 2 | Manaslu (8,163 m) | Avalanche slopes, longer expedition |
| 3 | **Everest** (8,849 m) — South Col route | Icefall, crowds at the Hillary Step area, strong social focus |
| 3 | Lhotse, Makalu | Steeper, fewer fixed ropes |
| 4 — Deadly | **K2** (8,611 m) | Technical everywhere, the Bottleneck serac, unstable weather |
| 4 — Deadly | **Annapurna I** (8,091 m) | Extreme avalanche danger, historically the deadliest |
| 5 — Endgame | All 14 peaks, alternate routes, winter ascents, no-oxygen challenges | Prestige |

Unlocking a mountain needs two things: **Experience** (summits or high points on lower peaks) and a **Climbing Permit** bought with in-game money earned from expeditions. This mirrors real life and gives a money sink.

### 5.2 Climber stats (slow, earned)

These grow by playing, not by buying, so a veteran climber is noticeably better than a new one:

- **Altitude tolerance:** a base number that raises how fast you acclimatize on any mountain.
- **Endurance:** maximum stamina.
- **Technique:** ice / rock / mixed. Higher means less stamina per move on that terrain and safer anchors.
- **Mountain sense:** better at reading weather and avalanche signs (more forecast detail, earlier warnings).

### 5.3 Skill tree

Three branches. Players earn skill points from expeditions and choose where to put them. Each branch maps to a multiplayer role, so teams benefit from mixed builds.

- **Alpinist (speed / solo):** faster movement, better no-oxygen performance, lighter loads. Strong for races and alpine-style climbs.
- **Rope Fixer (route building):** faster anchor placement, more durable ropes, can carry more rope, earns more Reputation from shared ropes.
- **Guardian (rescue / support):** better self-arrest for the whole rope team, medic skills, short-roping, carrying an injured climber.

### 5.4 Gear

Gear has **weight**, **warmth** and **durability**, and must be maintained between expeditions.

- **Categories:** boots, down suit, gloves, crampons, ice axe, harness, helmet, tent, stove, oxygen system, anchors and rope.
- **Tiers:** Rental → Standard → Expedition → Pro. Higher tiers are warmer and lighter, but cost more to buy and repair.
- **Trade-offs:** you can't carry everything. More oxygen bottles mean less rope or fuel.
- **Monetization stance (suggestion):** cosmetic only (suit colours, tent designs, summit flags). Never sell stats or oxygen, since that would break the fairness the leaderboards depend on.

### 5.5 Reputation and titles

Reputation comes from fixing rope others use, rescues, team summits and good conduct. It unlocks titles ("Icefall Doctor", "Guardian of the Bottleneck"), invitations to elite team boards, and the ability to lead public expeditions.

---

## 6. Technical architecture (web + Hostinger)

This section explains how the game will run so the design stays buildable by a small team.

### 6.1 Recommended stack

| Layer | Choice | Why |
|---|---|---|
| Rendering (browser) | **Three.js** (via **React Three Fiber** for UI-heavy screens) or **Babylon.js** | Mature WebGL/WebGPU engines with no install. Babylon has more built-in game features; Three.js has the biggest community. |
| Physics | **Rapier** (WASM) | Fast, deterministic-enough rope/fall physics in the browser and on the server |
| Language | **TypeScript** on client and server | One language, shared types for network messages |
| Multiplayer server | **Node.js + Colyseus** | Authoritative rooms, state sync and matchmaking built for browser games. One Colyseus "room" = one mountain instance. |
| Database | **MySQL** (Hostinger includes it) or PostgreSQL on a VPS | Accounts, progression, gear, leaderboards, rope persistence |
| Terrain | Real elevation data (e.g. SRTM / Copernicus DEM, which are free) turned into heightmaps, then hand-tuned | Recognisable real mountains at low cost |
| Build tool | **Vite** | Fast dev and small production bundles |

### 6.2 How the pieces talk

```
 Browser (Three.js + Rapier)
     │  HTTPS: login, profile, shop, leaderboards (REST API)
     │  WebSocket: real-time climbing (Colyseus room)
     ▼
 Node.js game server (Colyseus)  ──►  MySQL / PostgreSQL
     │ authoritative: positions, ropes, weather, hazards
     ▼
 Static files (HTML/JS/3D assets) served by Hostinger web hosting or a CDN
```

- The **server is authoritative** for anything that matters: rope and anchor state, weather, hazards, oxygen, deaths and rewards. The client predicts movement locally for smoothness and the server corrects it. This prevents cheating on leaderboards.
- Network traffic stays small because climbing is slow: about 10 updates per second per player is enough, unlike a shooter.
- Ghosts are recorded on the server and stored as compressed blobs.

### 6.3 Hostinger hosting plan

- **Static site (the game client and assets):** any Hostinger web hosting plan works.
- **Game server:** real-time multiplayer needs a **long-running Node.js process with WebSockets**. Hostinger offers managed Node.js web apps on its Business and Cloud plans, but those are aimed at web apps; whether they keep persistent WebSocket connections open reliably needs testing. The safe choice is a **Hostinger KVM VPS** (the KVM 2 tier is a good start), where you run Node.js + Colyseus under PM2, behind Nginx with HTTPS.
- **Suggested setup:** one VPS runs the game server and database; the static client is served from the same VPS through Nginx or from Hostinger web hosting with a CDN. Scale later by adding a second VPS for more mountain rooms.

### 6.4 Browser constraints shaping the design

- **Download size:** keep the first load under ~30 MB. Stream each mountain's terrain and textures when the player selects it.
- **Performance:** target 60 fps on a mid-range laptop with integrated graphics. Use low-poly stylised art, fog, and level-of-detail terrain, which also fits whiteout and altitude effects.
- **Session length:** camps as save points (section 2) fit short browser sessions.
- **Input:** keyboard + mouse first, gamepad supported through the Gamepad API. Touch/mobile is a later stretch goal.

---

## 7. MVP scope (one mountain)

The first playable build proves the core loop and the shared-rope idea on one mountain.

**Mountain:** a simplified **Cho Oyu** (or a fictional training peak if real terrain slows things down), three stages: Base Camp → Camp 1 → Camp 2 → Summit.

**In scope:** stamina, SpO₂, warmth, bottled oxygen; clip/unclip, jumar, place anchor, fix rope; one weather system with a forecast; Open Mountain with up to 8 players; persistent shared ropes; rope teams of 2; SOS and basic rescue; accounts and a summit registry.

**Out of scope for MVP:** skill trees, gear tiers, other mountains, ghosts, races, seasons, cosmetics.

**Rough milestones:**

1. **Weeks 1–3:** single-player climber movement, terrain from heightmap, clip/jumar on hand-placed ropes.
2. **Weeks 4–6:** vital stats, oxygen, weather and one hazard (wind). Camps as save points.
3. **Weeks 7–10:** Colyseus server on the VPS, multiple climbers in one room, server-owned ropes that players can fix.
4. **Weeks 11–13:** rope teams, SOS and rescue, accounts and summit registry.
5. **Weeks 14–16:** playtesting, balance, deploy to Hostinger for a closed test.

(These estimates assume one or two developers working part time to full time; they will be firmed up in a separate tech/roadmap document.)

---

## 8. Open questions

1. Art direction: stylised low-poly (cheaper, faster in browsers) or more realistic?
2. Should death have any lasting cost beyond losing gear?
3. Voice chat in the MVP, or text and presets only?
4. Free-to-play with cosmetics, a one-time price, or fully free?
5. How much real history (memorials, real expedition stories) to include, and how to handle it respectfully?
