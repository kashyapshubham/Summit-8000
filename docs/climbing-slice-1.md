# Climbing slice 1: gear, survival and real climbing

This slice turns the M0 test slope into a summit push you can win or lose.

## Flow

Lobby (name and room) → **pack your gear** at Camp 4 → climb to the summit → **come back down** to Camp 4 → results.

## Packing

- 20 items in five groups: clothing, technical gear, oxygen, food/water/medicine, camp.
- **Limits:** 26 kg total (worn gear counts) and 12 pack slots (worn gear doesn't take slots). Above 16 kg each step costs more stamina.
- Some items exclude each other (down suit or softshell). Warnings explain what a missing item will cost you.
- A six-block weather forecast for the room, so you can time your start.
- The last loadout is remembered in the browser.

## The mountain

A compressed summit push from Camp 4 (7,950 m) to 8,849 m: camp plateau, a snow slope with a crevasse field (one open crevasse with a ladder and hidden ones under snow bridges), a ~60° ice face, an exposed snow ridge, a rock step with afternoon rockfall, and the summit ridge with prayer flags. Route wands mark the way.

## The body (`shared/src/survival.ts`, unit tested)

| Stat         | Goes down when                                                                            | Comes back with                                                    |
| ------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Stamina      | Moving: walking < steep snow < climbing; heavy packs, thin air and cold multiply the cost | Standing, sitting (C), the tent                                    |
| SpO₂         | Altitude and effort                                                                       | Bottled oxygen (flow 0 to 4 L/min with [ and ])                    |
| Warmth       | Wind chill (real formula), standing still, storms, night                                  | Down suit, boots, mittens, moving, food, the tent and sleeping bag |
| Food / Water | Constantly, faster when climbing                                                          | F to eat, G to drink, G in a tent with a stove melts snow          |
| Frostbite    | Cold core, bare hands or feet in a bitter wind                                            | Doesn't heal on the mountain; slows climbing and tasks             |
| Health       | Falls, crevasses, rockfall, hypoxia (HACE), hypothermia, starvation                       | Slowly in a warm tent; R for the medical kit                       |

Effects: low SpO₂ blurs and darkens vision, lags the controls and finally hides the clock; cold frosts the screen edges; low health pulses red. Stamina's ceiling drops when hungry, thirsty, injured or frostbitten.

## Climbing and hazards

- Slopes over 42° are technical: you need an ice axe to go up, crampons to not slip on ice, and you face the wall.
- **Anchors (E):** with a harness, rope and anchors, a fall is caught on the rope (30 m reach). Otherwise you slide down the fall line; **hold Space** with an ice axe to self-arrest.
- Slips come from ice without crampons, exhaustion, hypoxia, cold and violent gusts on exposed ground.
- **Crevasses:** hidden ones open under you. Probe ahead with Q. Inside, hold W with an ice axe to climb out; a teammate standing at the lip makes it much faster, and without an axe you need a teammate or a rescue.
- **Weather** is the same for everyone in a room (seeded by the room name and the real clock): wind, gusts, storms, blowing snow and whiteouts.
- **Day and night:** you start at 04:00 by headlamp. Turnaround time is 13:00; night falls around 18:30.
- **Tent (T):** pitch on gentle ground to rest out of the wind.

## Multiplayer

Climber state now also carries the action (walk, climb, fall, hanging, crevasse, tent, summit...), visible gear, and the anchor you're clipped to, so other players see your animation, kit and rope. Older clients still parse fine; the fields are optional.
