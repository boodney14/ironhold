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

## Phase 3 (ih7)
- Active abilities: Cavalry Charge (level 2+, 40 s, riders sweep back along the road, 60 physical + knockback)
  and Bell Toll (level 5+, 30 s, 1.8-tile ring: 2.5 s stun, +20% damage taken for 4 s). Early wave call
  shortens both cooldowns by the seconds left.
- Encyclopedia (towers, enemies locked until met, abilities) and an upgrade tree (3 branches x 5 nodes,
  75 points; 1 point per star and per challenge medal; free reset) on the world map.
- Challenge modes after 3 stars: Hard Mode (HP x1.5, start Gold -20%), One Life, Siege (all waves as one
  assault, start Gold x1.25); each win is a medal.
- Painted backgrounds art/bg{N}.jpg per level (procedural fallback), browser back button support, save v2.
- Balance: tools/sim/final7.txt (node tools/sim/final7.js <id>).

## Phase 4 (ih8)
- Six new foes: Mercenary (60% armor), Battering Ram (slow, 560 HP, 3 lives at the gate, half-immune to slows),
  Plague-bearer (4-6 rats on death), Rat, Cultist (75% magic resist, periodic ward on nearby allies),
  Warlord boss (screen HP bar, war cry; weaker finale on levels 4/8/12, full on 20, stronger on 25, two at once on 30). One new type per teaching wave.
- Three new towers: Oil Cauldron (level 3, burning ground, ignores 30% armor, no flyers), Palisade (level 6,
  only on road plots, holds ground foes, thorns, repair for Gold), Bell Tower (level 9, aura: tower attack speed
  and enemy slow, strongest bell counts, no stacking).
- Tier 4: two branches per tower (BRANCHES in game.js), bought after level 3, badge on the tower.
- Hero: Captain Szilard Vasvari (level 3+), tap him then the road; holds one ground foe, levels 1-5 in a battle,
  respawns in 15 s; Rally Banner ability (+25% tower damage for 6 s, 30 s cooldown).
- Upgrade tree: 4th branch "Hero & Defenses" (5 nodes). Save v3 (migrates v2). levels.js: road, boss, siegeGold.
- Balance: tools/sim/final8.out (node tools/sim/p4.js <id>, strategies mix/mixUp use the new towers and the hero).
- Phase ih13: levels 21-30 in two 5-level regions after Castle Ruins: Cliff Coast / Sziklapart (21-25) and
  Dark Realm / Sötét birodalom (26-30), unlocked in order after level 20. Crossing and self-looping roads, up to
  three entrances, 11-15 waves. World map: one column/band per region, scrolls on small screens. Painted
  backgrounds bg21-bg30 (precached by the service worker). Balance table: tools/sim/p13.js, final13.out.
- Content pack (2026-12-24): region 8 Scorched Sands / Perzselő homok (levels 31-35) after the Dark Realm: the southern
  desert host; packed-earth roads on golden sand, up to three entrances, 12-15 waves, finale with two warlords (boss 1.45).
  Painted backgrounds bg31-bg35 (same img2img pipeline, desert base in bgbase.py). Balance: tools/sim/p13.js 31,32,33,34,35.
- Content pack foes: Shieldbearer (s; a bronze shield pool, 150 x wave HP, soaks all physical damage before HP, magic
  passes; bronze bar over the HP bar) and Sand Golem (d; heavy, armored, splits into two Sandlings l that reuse its art).
  Taught on 31 / 32, mixed into all desert waves. Art: art/shield.png, golem.png + walk sheets (rig.py configs).
  Balance: tools/sim/final_cp2.out (p4.js rows).
- Endless mode (map header button, opens after level 10): the Throne of the Sandstorm roads, waves generated without
  end (levels.js endlessWaveSrc: HP and size grow every wave, 2nd entrance from wave 4, 3rd from 7, a warlord every
  10th wave), no stars; the best wave reached is kept in localStorage ih_endless {best}, shown as a badge on the button.
  Sim: node tools/sim/endless.js (mix build reaches about wave 45, upgrade-first about 31).
- Region 9 Frozen North / Fagyos észak (levels 36-40, 2026-12-25) after the desert: frozen dark-earth roads over
  blue-white snow and turquoise glacier ice, 2-3 entrances, 12-15 waves. New foe Frost Wraith (f; armored, half-slowable,
  chills every tower within 1.6 tiles: they reload at 55% speed; fire = burning oil, Pitch Fire and Fire Pots, not the
  tar, burns it x2 and puts the chill out for 2.5 s; a dashed icy ring shows the reach, chilled towers get a snowflake).
  Finale boss Ice Jarl (j; the warlord's frost form, a frost-tinted copy of the warlord art made at runtime, chill 2.3
  tiles at 60%, fire x1.25, own banner and boss-bar name), level 40 boss 2.4. Wraiths join Endless from wave 13.
  Art: bg36-bg40 (bgbase.py glacier + bgjobs.py, picks in bgfinal_r9.py), art/wraith.png + wraith_walk.png (rig.py sway).
  Balance: tools/sim/r9.txt (r9robust.js = robust.js with level overrides; r9check.js = layout check).
- Region 10 Barrow Moors / Sírhalmok földje (levels 41-45, 2026-12-25) after the Frozen North: the Night King's own undead
  host rises from the burial mounds. Dark-earth roads over olive moor grass with faded heather, grassy barrows and rings of
  standing stones, 2-3 entrances, 12-15 waves. New foe Revenant (v; armored skeleton warrior): when it falls it rises once
  more where it fell, after 1.6 s, with 50% of its max HP (it pays its bounty both times), unless it falls inside a Bell
  Tower's ring or while the Bell Toll marks it (then it is laid to rest: a golden ring). Counter = the bells.
  Finale boss the Night King (n; the warlord art remapped onto a grave ramp at runtime, dark violet shroud, ghost lights,
  grave-green boss bar): war-cry, raises 2 revenants (that do not rise again) every 9 s, and rises once at 40% HP after
  2.6 s unless beaten inside a bell ring or under the Bell Toll; level 45 boss 2.4. Revenants join Endless from wave 14.
  Achievement "Dawn over the Barrows" (defeat the Night King; 3 stars on 45 for old saves); 45 counts as a boss level.
  Art: bg41-bg45 (bgbase.py barrow + bgjobs.py, picks in bgfinal_r10.py), art/revenant.png + revenant_walk.png (revfix.py,
  walk/rig_r10.py). Balance: tools/sim/r10.txt (r10robust.js; r10check.js = layout check).
- Heroes (2026-12-28): three to choose from, one on the field (HEROES in game.js; numbers all heroes share in HERO). The choice is on the
  level panel (every mode and Endless) from level 3, kept in the save as PROG.hero; missing = the captain, whose numbers did not change.
  All are held to the same rules: levels 1-5 in a battle, regeneration out of combat, back from the keep after 15 s, the upgrade
  branch counts for each. Names live in i18n.js only (hero_name_*, hero_short_*).
  - Captain Szilard Vasvari / Vasvári Szilárd (captain): rides at a foe near him and holds it in melee; Rally Banner.
  - Huntress Boroka Solymos / Sólymos Boróka (archer): stands and shoots quick arrows (physical), flyers too; holds the ground foe that
    reaches her, fragile; Arrow Rain (aimed ring, physical).
  - Stormcaller Ambrus Dervari / Dérvári Ambrus, the garabonciás of Hungarian folklore (mage): slow bolts that burst (magic, flyers too);
    Hailstorm (aimed ring, magic, slows).
  Numbers (level 1 -> 5): captain 240-460 HP, 15-35 damage every 0.85 s; huntress 110-206 HP, 7-15 every 0.6 s, range 2.7 tiles, Arrow
  Rain 5 x 9, radius 1.5, 42 s; stormcaller 120-224 HP, 8-18 every 2.2 s, burst 0.5, range 2.4, Hailstorm 8 x 4, 15% slow, radius 1.6, 45 s.
  Tuned so that the sim wins as often with each of them (levels 3-45, 27 builds each: 79.2, 78.6, 80.2%). In the hard and siege sample
  the two new ones are ahead (36, 41, 44%): see heroes.txt.
  Art: art/archer_hero.png, mage_hero.png + walk sheets (SDXL picks, repaint, cut and leg rig: E:\zoe\ironhold-art\heroes, rigs.json + walk.py).
  Balance: tools/sim/heroes.js (run / table / diff), results in tools/sim/heroes.txt. QA: tools/heroes-qa.js (own headless Chrome).
- Voices (2026-12-28): short spoken lines in HU and EN (the game's language) for the three heroes (chosen or battle start, move order, ability,
  level up, fall) and the three bosses (arrival, death), half serious, half dry; HU and EN are written separately. 75 lines per language in
  tools/voice/lines.txt, generator and mastering in tools/voice/voice.py, files in sfx/hu, sfx/en (mono mp3 48 kbit/s, 2.3 MB in all).
  Ogre, golem, ram and wraith have a sound when they enter and fall (sfx/fx). Bow and lightning of the heroes are synthesized like every
  other effect. Rules (VO in game.js): a shuffle bag per character and event for the whole session (every line once, never twice in a row),
  a cooldown per event, but the hero answers every order of the player (move, ability; owner, 2026-12-28): it cuts off his own line and waits
  for a boss to finish; otherwise a more important line cuts a lesser one off, effects duck under
  a voice, creature sounds are rationed. Files load only with the sound on, ahead of a battle for its hero and foes; a missing file is silent.
  Made with ElevenLabs (paid Starter plan), model eleven_v3, premade voices only: captain Adam pNInz6obpgDQGcFmaJgB, huntress Laura
  FGY2WhTYpPnrIDTdsKH5, stormcaller Bill pqHfZKP75CvOlQylNhV4, Warlord Harry SOYHLrjzK2X1ezoPC6cr, Ice Jarl Callum N2lVS1w4EtoT3dr4eOWO, Night King
  Brian nPczCjzI2devNBz1zQrb (the bosses pitched down 16-28%, echo on the last two); creature sounds from its sound-generation endpoint.
  The Android staging script must copy sfx/ as well.
