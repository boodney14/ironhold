# Ironhold (working title)

Original tower-defense game, medieval theme. Kingdom Rush genre and mechanics, original world,
name and art. Built on the Glimmer pipeline: HTML5/PWA first (offline-capable, no framework),
then Capacitor Android. Art later via local image gen (ComfyUI SDXL); prototype uses canvas vector.

## World
The realm's last fortress, **Ironhold**, stands on the old road. Warbands (goblins, then worse)
march the road toward the castle gate. You are the castellan: raise **towers** along the road to
hold the gate. Classic medieval defense; original names, world and art (only genre from the KR family).

## Core loop (one level)
- Enemies spawn at the road's mouth (their camp) and walk a fixed path toward the Keep gate.
- You spend **Gold** to build towers on buildable grass tiles beside the road.
- Towers auto-target enemies in range and attack.
- A killed enemy drops Gold. An enemy that reaches the gate costs you a **Life**.
- Clear all waves to win; lose if Lives hit 0. Build/upgrade between waves; "Next wave" sends the next.

## Towers (ship with 3; prototype = Archer only)
1. **Archer tower** - cheap, single-target arrows, steady fire. The backbone.
2. **Cannon / Catapult** - area splash, slow fire; good vs. clusters.
3. **Frost mage tower** - low damage, **slows** enemies in range.
Each: 2 upgrade tiers (range/damage/rate). Sell for partial refund.

## Enemies (ship with 3; prototype = Goblin only)
1. **Goblin** - baseline hp/speed.
2. **Wolf / scout** - fast, low hp.
3. **Ogre / troll** - slow, high hp.
Later: a boss per world (warlord).

## Progression
- A world = ~10 hand-authored levels (path + buildable tiles), rising difficulty.
- Stars per level (1-3) by Lives remaining. Stars unlock upgrades / later levels.

## Tech
- Canvas 2D engine, fixed timestep, entity lists (foes, towers, shots). Grid map, path as waypoints.
- No framework. PWA (manifest + service worker, network-first) like Glimmer. i18n hu/en later.
- Android via the capacitor-android-build-windows pipeline when the web game is solid.

## Prototype status (first playable)
Grid map with one path; Goblin wave spawns; place Archer towers on grass tiles; towers auto-fire
arrows at the furthest-progress enemy in range; Gold economy; Lives; win on waves cleared, lose at
0 Lives; start/next-wave control. Canvas render, placeholder medieval art.
Was briefly themed "Lanternkeep" (dusk/lanterns); re-themed to medieval 2026-12-23 at owner's request.
