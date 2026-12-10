# Missions, scoring and ads

## Flow

Title screen → **Missions** (solo) or **Climb with friends** (the shared room) → mission list → mission brief and packing → play → result (stars, score, coins) → retry or next mission.

## Missions (`client/src/game/Missions.ts`)

| #   | Mission          | Goal                                                                          | Third star                 |
| --- | ---------------- | ----------------------------------------------------------------------------- | -------------------------- |
| 1   | First Steps      | Walk to the crevasse field, cross the ladder, back to camp                    | No falls                   |
| 2   | Oxygen Cache     | Recover 3 oxygen bottles among hidden crevasses, back to camp                 | Never fall into a crevasse |
| 3   | The Ice Face     | Climb the 60° ice face                                                        | No falls                   |
| 4   | Fix the Ropes    | Place an anchor at each of 3 markers                                          | Health above 70%           |
| 5   | Stranded Climber | Reach Pemba, share oxygen (hold H), lead him to the rescue team (5 min limit) | Health above 70%           |
| 6   | Storm Warning    | Grab the camera on the ridge and get below the ice face before the storm      | No falls                   |
| 7   | Summit Push      | Summit and back to Camp 4 before 19:00                                        | Back before 15:00          |
| 8   | Without Oxygen   | Summit with no bottled oxygen, escape the death zone                          | No falls                   |

Each mission: 1 star for finishing, 1 for beating the par time, 1 for the bonus. Score = 1000 + time bonus + health × 5 − falls × 150 (+500 bonus). Coins = score / 20. Stars unlock the next mission and raise your rank (Trekker → Eight-Thousander). Progress is saved in the browser.

Missions can require or forbid gear, set the clock, the start point, calm or scripted weather (a storm that arrives on cue), and time or clock limits. Adding one is a new entry in `MISSIONS`.

## Sound

Synthesized with Web Audio (no files): wind that follows the weather, footsteps, anchor clinks, falls, rockfall hits, pickups, objective and summit fanfares. Mute on the title screen.

## Ads (`client/src/ads.ts`)

Ad slots exist only on the title screen, the mission list and the result screens, never during play (AdSense does not allow ads that interrupt or sit on top of gameplay). Nothing loads until these build variables are set:

```
VITE_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX
VITE_ADSENSE_SLOT_MENU=<ad unit id>
VITE_ADSENSE_SLOT_RESULTS=<ad unit id>
```

Add `?ads=preview` to the URL to see where ads will appear.
