# Doctor Strange: Masters of the Mystic Arts

A browser-based, first-person action-adventure where you cast spells with your
own hands. Webcam hand tracking (MediaPipe Hand Landmarker) recognises spell
gestures; keyboard and mouse handle movement, looking and interaction, and also
work as a complete fallback for casting.

> Fan project. All geometry, textures, sigils and audio are original and
> generated in code. No third-party game assets are used.

**Part 1** built the foundation: first-person controller, articulated sorcerer
hands, the Sanctum Sanctorum, webcam hand tracking, gesture engine, calibration,
menus and HUD.

**Part 2** turns it into a magical action game: ten spells with full
recognise → charge → world-effect lifecycles, combinations, a physics-based
world-interaction system, three enemy archetypes with boss support, portals to
a second region (the Proving Grounds) with puzzles, and a reusable VFX and
procedural audio system.

**Part 3** makes it a game with a story: a five-chapter campaign across five
connected worlds (the Sanctum, Greenwich Village, the Mystic Realm, the Dark
Dimension and the Fractured Dimension), a modular mission system, characters
you talk to, cinematics, a training hall, secrets that need particular spells,
spell mastery upgrades, the Cloak of Levitation, a procedural score, save
versioning with recovery, and a final multi-stage boss.

## Quick start

Requires Node.js 20.19+ or 22.12+.

```bash
npm install          # also copies the MediaPipe WASM runtime into public/
npm run dev          # http://localhost:5173
```

Production build:

```bash
npm run build
npm run preview      # http://localhost:4173
```

The camera only works on `https://` pages or `localhost`.

## Deploying to GitHub Pages

`.github/workflows/pages.yml` builds the game (with the unit tests) and publishes it to
`https://<owner>.github.io/<repo>/` on every push to `main` or the development branch,
or on demand from the Actions tab ("Deploy to GitHub Pages" → Run workflow).

One-time setup in the repository on GitHub:

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. If you deploy from a branch other than the default one, allow it under
   **Settings → Environments → github-pages → Deployment branches and tags**
   (by default only the default branch may deploy).

The site is served from `/<repo>/`, so the workflow builds with
`vite build --base=/<repo>/`. To try the same build locally:

```bash
npx vite build --base=/spell-the-tea/
npx vite preview --base=/spell-the-tea/   # http://localhost:4173/spell-the-tea/
```

Saves live in the browser's IndexedDB for the `<owner>.github.io` origin, so they are
separate from saves made on `localhost`.

## Controls

| Action | Input |
| --- | --- |
| Move | W A S D (or arrow keys) |
| Look | Mouse (click the game to capture the mouse) |
| Jump / sprint | Space / hold Shift |
| Interact | E |
| Pause / release mouse | Esc (or P) |
| Spells | 1–9, 0 (see table below). Shield, Telekinesis and Mandala last while the key is held |
| Mouse spells | Left click: Energy Blast. Hold right click: Eldritch Shield |
| Spell guide | Tab or G (the grimoire) |
| Journal / map / collection | J / M (the codex) |
| Talk, examine, take | E (look at a character or object) |
| Skip a cinematic | Hold E (or Esc); skip a conversation with Esc |
| Glide (after chapter one) | Hold Space while falling |
| Gesture preview | T (recognise gestures without casting) |
| Astral form | Space rises, C descends |

### Phones and tablets (touch)

The game switches to touch controls automatically on a touch screen. Nothing is
drawn for them: the screen itself is the controller, so the view stays clean.
Turn the phone sideways for the best view; on Android the game also goes
fullscreen in landscape (swiping back out of fullscreen pauses).

| Action | Touch |
| --- | --- |
| Move | Drag on the left side (an invisible stick wherever your thumb lands; a light push walks slowly) |
| Sprint | Push the left thumb further forward |
| Look | Drag on the right side |
| Jump | Tap the left side |
| Glide with the cloak / rise in astral form | Tap, then press and hold, on the left side |
| Descend in astral form | Long-press the left side |
| Interact / talk / take | Tap the right side when the prompt shows |
| Energy Blast | Tap the right side (when nothing is highlighted) |
| Eldritch Shield | Press and hold the right side |
| Any spell | Tap its slot in the spell row; hold the slot for Shield, Telekinesis and Mandala |
| Journal and map | Tap the objectives in the top left |
| Pause | Two-finger tap |
| Conversations | Tap to continue, hold to skip |
| Skip a cinematic | Hold the screen |

**Phone camera gestures.** The first time you get control, the game asks
*Cast with your hands?*; *Turn on camera* brings up the browser's camera
permission request (the answer is remembered; change it in Settings). On a phone the game starts in
one-hand mode, since the other hand usually holds the device, and every spell
has a one-hand gesture:

| Spell | One-hand gesture |
| --- | --- |
| Eldritch Shield | Hold one palm still toward the camera |
| Crimson Bands | Yank a fist back toward yourself |
| Mystic Mandala | Roll one open hand forwards (right hand clockwise, left anticlockwise); push it at the camera to launch |
| Astral Projection | Point one finger up and hold it still, then open your hand |
| Dimension Rift | Chop one open hand straight down, quickly |
| Others | Same as two-hand mode (they already use one hand) |

Prop the phone up and switch *Two-hand spells* on (Settings) to use both hands.
Upright phone cameras are handled too (gestures measure motion in the camera's
real proportions). First run on a phone also defaults to low graphics quality.

### Spells, gestures and keys

| # | Spell | Gesture (two-hand mode) | One-hand mode | Keyboard |
| --- | --- | --- | --- | --- |
| 1 | Eldritch Shield | Hold both palms toward the camera | Hold one palm still | Hold 1 / hold right mouse |
| 2 | Energy Blast | Pull an open hand back, thrust it toward the camera (or burst a fist open) | same | 2 / left mouse |
| 3 | Eldritch Whip | Close one hand into a fist and sweep it sideways | same | 3, aim with the mouse |
| 4 | Crimson Bands | Reach with both open hands, close both into fists together | Yank a fist back toward you | 4 |
| 5 | Telekinesis | Open palm, then curl the fingers (claw) to grab; open to throw | same | Hold 5, release to throw, scroll to push/pull |
| 6 | Sling Ring Portal | Point with the index finger and draw a full circle | same | 6 |
| 7 | Mystic Mandala | Rotate both open hands in opposite directions; throw them apart to launch | key only | Hold 7, release to launch |
| 8 | Astral Projection | Press palms together, hold, then slowly part them | key only | 8 (again to return) |
| 9 | Dimension Rift | Hands a little apart, then tear them apart quickly | key only | 9 |
| 0 | Time Manipulation | Rotate one open hand backwards a quarter turn (right hand anticlockwise, left clockwise) | same | 0 |

Similar-looking gestures are separated by **motion**, not forced
classification: the shield needs a still palm while the blast needs a thrust;
the whip is a swept fist while telekinesis grabs into a claw; astral starts
with palms pressed together and held while the rift starts apart and tears
fast; the mandala rotates both hands while time rotates one with the other
still.

### Combinations

| Combination | How | Effect |
| --- | --- | --- |
| Aegis Bolt | Energy Blast while (or just after) shielding | Bigger bolt, pierces a guardian's shield; absorbed hits add power |
| Hurl | Telekinesis, then throw | Thrown objects fly to what the crosshair is on (locking onto an enemy right under it) and deal damage by impact speed and mass; they smash fragile things |
| Shatter | Crimson Bands, then Energy Blast | ×2.5 damage and a burst that hits nearby enemies |
| Through the Looking Ring | Portal + Telekinesis | Objects carried or thrown through a portal arrive on the other side, still moving |
| Unbroken | Time Manipulation on something broken | Destroyed walls/crystals and the collapsed bridge restore themselves |

Combinations are discovered in play (with contextual hints the first times a
situation arises) and recorded in the grimoire.

### The Proving Grounds

Cast the Sling Ring in open space (e.g. the portal chamber) and walk through.
The destination is a floating-island arena with:

- **The Trial of Hands** (the stone by the arrival point): three waves of enemies.
- A **bridge** that collapses behind you — Time Manipulation restores it.
- A **cracked wall** (blast or throw things at it) hiding the Rune of Embers (hit it with a spell).
- A **platform sigil** that sets a floating platform moving to the Rune of the Far Ledge.
- A **light beam** — move the prism into it with telekinesis to bend light onto the Rune of Light.
- A **spirit veil** only your astral form can pass, guarding the astral seal.
- With all four seals broken, the **gate** opens and the **Warden** (boss) wakes.

Open **Gesture calibration** from the title screen or pause menu to turn on the
camera, see your tracked landmarks, record your own open-hand / fist / pinch
shapes, and practise each gesture (nothing is cast while calibrating). Turn on
**Use gestures to cast spells** there or in Settings.

## The campaign

An original fan story. Before dawn every clock in the Sanctum stops at 4:17,
and one ring of the Orrery of the Nine Spheres is cracked straight through.
The Orrery turns out to be the lock that keeps nine worlds apart, and Kaelen
Voss, a former student of Kamar-Taj, is weaving them together.

| Chapter | Where | Missions |
| --- | --- | --- |
| 1. The Disturbance | Sanctum, Bleecker Street | *A Tremor in the Sanctum* (movement, the Orrery, Wong, the Mirror of Hands, the Cloak), *First Wards* (Shield and Blast taught by Wong's drill), *Bleecker Street* (Theo, the first fracture and creature, the first shard) |
| 2. The Sanctum | Sanctum | *What the Orrery Remembers* (three accounts in the library, Maya), *The Apprentice's Trials* (training hall), *The Hidden Archive* (telekinesis opens a secret room; Voss's name), *Opening the Way* (the Gate of Many Worlds) |
| 3. The Fracture | New York | *Streets of Glass* (Detective Ruiz; three fractures: Laurel Street, Mercer Alley with trapped civilians, the rooftops; optional: protect the Night Owl Diner), *The Thing in Concord Square* (the Rift Behemoth) |
| 4. Beyond Reality | Mystic Realm, Dark Dimension | *The Proving Grounds* (the Archivist, four seals, the Warden, the true purpose of the Orrery), *The Loom in the Dark* (gravity wells, three anchors that each need a different technique, the Hollow Choir) |
| 5. The Final Convergence | Fractured Dimension | *The Fractured Dimension* (shifting paths, three ring puzzles: telekinesis, time, astral; hold the Orrery), *The Seamwright* (three-stage boss), the ending, and an epilogue |

Side missions: *Mastery of the Forms* (silver in all seven trials) and *The
Collector* (hidden artefacts). Chapters begin with a title-card cinematic;
first arrivals, boss entrances, discoveries and the ending have short,
skippable cinematics.

### Missions

Each mission (`src/game/campaign/missions.ts`) defines its id, chapter,
location, narrative intro, staged objectives (required and optional), the
spells it uses, encounters, interactables, rewards (XP, spells, regions,
flags, mastery), outcome text and unlock requirements. Objective types: reach
a location, investigate, talk, defeat (encounter or kills), protect, open a
portal, solve a puzzle, find a relic, survive, timed, cast, enter a region,
flag, training rank. The state machine (`missionLogic.ts`) is pure and unit
tested, including a full simulated playthrough of all five chapters.
Behaviour that the world needs (start an encounter when you walk into its
area, Wong's training bolts, the diner defence) lives in
`CampaignRuntime.tsx`, keyed by mission and objective.

### Worlds

| Region | Identity | Highlights |
| --- | --- | --- |
| Sanctum Sanctorum | Warm wine and gilt, candlelight | Hub, training hall with seven trials, hidden archive, Mirror of Hands, Gate of Many Worlds |
| Greenwich Village | Night city, sodium lamps, a crack across the sky | Bleecker Street, Concord Square, Mercer Alley and its fire escape, rooftops, the Night Owl Diner interior, a hidden garden |
| Mystic Realm | Violet sky, amber temples, floating islands | The Proving Grounds' seals, temples and the Warden |
| Dark Dimension | Magenta vortex, obsidian, low gravity | Gravity wells, floating ziggurats, the Loom |
| Fractured Dimension | Prismatic seams, pieces of every world | Shifting paths, the giant broken Orrery, the final battle |

Regions are code-split and mount only when needed (you are there, a portal
looks into them, or you are about to arrive), then unload. Each has its own
layout, lighting, sky, fog, music, ambience, interactables, encounters, story
locations and portal anchor.

### Portals and travel

- **The Gate of Many Worlds** (portal chamber): touch it to open a *stable*
  portal to an unlocked world; touch again to choose another.
- **The Sling Ring**: from the Sanctum it opens to the world the Gate is
  attuned to; anywhere else it leads home. Placement is validated, the far
  side loads while you trace the ring, and you cannot cross until it is ready.
  A live view of the destination is rendered at reduced resolution (Medium and
  High quality).
- **Doors**: the Sanctum's front doors lead onto Bleecker Street (and back),
  with a fade and the destination's name.

### Characters

Wong (the Sanctum's librarian), and original characters: Maya Okafor
(apprentice), Theo Marchetti (newsstand), Detective Lena Ruiz, the Archivist
(a spirit), the people of the Village, and Kaelen Voss. Characters are built
from stylised procedural parts (robes, coats, faces with blinking eyes and
talking mouths) and animate idle breathing, walking, looking at you,
gesturing, flinching from nearby magic and cowering from monsters. Talking
frames the speaker over your shoulder.

### Progression

- Sorcerer rank from XP (missions, enemies, secrets, trials).
- Spell mastery grows with use and trials; each level adds a modest upgrade
  (e.g. +10% shield duration, +1.2 m telekinetic reach, +4 s portal stability,
  +0.35 s bindings, +0.5 s time slow). Nothing removes the need for
  combinations: guardians still require them.
- **Training hall** (Maya's seven sigils): Aegis Discipline (shield),
  Moving Marks (blast accuracy), Weight of Will (telekinesis placement),
  Doorways (portal placement), The Binding Dance (bands on moving targets),
  Forms of the Hand (real gesture accuracy, camera), Converging Arts (timed
  combinations). Bronze/silver/gold, best scores and specific feedback.
- **Secrets**: artefacts and journal pages in every world. Some need spells:
  the whip pulls open a warded grate; Time mends the broken statue in Concord
  Square; astral form reveals a hidden door to a secret garden and a
  spirit-only feather; a rift frees an eye-stone; the cloak's glide reaches a
  rooftop.
- **The Cloak of Levitation** joins you in chapter one (a short cinematic):
  hold Space while falling to glide. Its edges appear in the corners of your
  view only while sprinting, falling or gliding.

### Bosses

- **Rift Behemoth** (chapter 3): armoured; charges in straight lines.
  Sidestep so it hits something solid and is stunned (double damage);
  thrown objects and Shatter always land.
- **Warden of the Threshold** (chapter 4): frontal shield; bind it, lash it,
  rift it or fire an Aegis Bolt.
- **Kaelen Voss, the Seamwright** (chapter 5): *Woven Aegis* (a barrier
  held by three pylons only thrown objects, the whip, rifts or the mandala
  can break) → *Unweaving* (he blinks and channels a pulse: bind him to
  interrupt and expose him, shield or mandala against the pulse) →
  *Convergence* (his ward reflects bolts: pierce it with an Aegis Bolt or
  hurl things at him). He summons ravagers and wraiths throughout.

## Architecture

```
src/
  data/                 sanctumLayout.ts (single source of truth for rooms, doorways,
                        stairs, props, colliders, lights), lore.ts, regions.ts
  game/
    engine/             GameCanvas (R3F canvas, physics, post-processing), debug probes
    player/             Rapier kinematic character controller + shared player state
    camera/             first-person camera, title-screen cinematic camera
    physics/            colliders generated from the layout
    world/              Sanctum region, procedural architecture, props, textures,
                        materials, lighting, atmosphere; objects/ = interactive physics
                        objects (registry, kinds, time history, destruction)
    hands/              articulated hand rig, pose library, animator, first-person view-model
    tracking/           WebcamManager, HandTrackingService, Web Worker running MediaPipe
    gestures/           features → pose classifier → per-gesture state machines → events
    spells/             commands, command bus, SpellSystem (lifecycle, validators, cooldowns,
                        mastery), keyboard input, combos; impl/ = one module per spell
    combat/             damage model, defenses (shields), projectiles, player health, enemy actions
    enemies/            archetypes, EnemyManager (health, statuses, shields, boss phases), AI,
                        procedural models, encounter director
    regions/            region registry, portals (validation, travel, live view), Proving Grounds
    vfx/                GPU particle system, emitters, shockwaves, energy ribbons, post effect
    interaction/        look-at interaction system
    input/              keyboard/mouse/pointer-lock input manager and bindings
    audio/              procedural Web Audio (ambience, footsteps, spells, UI)
    state/              Zustand stores (game, settings, tracking status, gesture status)
    save/               IndexedDB persistence (settings, calibration, save game)
    ui/                 title, pause, settings, controls, calibration, HUD, codex
                        (journal, map, collection), story UI (dialogue, cinematics, banners)
    campaign/           missions, chapters, mission state machine, store, effects,
                        runtime (event bridge + scripts), locations, collectibles
    npc/                character definitions, procedural character model, NPC layer
    dialogue/           conversations and dialogue store
    cinematics/         cinematic store, library (chapter/arrival/boss/ending), director
    training/           trial definitions/scoring and the training system
    progression/        mastery upgrades
    regions/            region registry, travel, portals, regionKit, and one module per
                        world: newyork/, proving/ (Mystic Realm), dark/, fractured/
```

Data flow for casting:

```
Webcam ─▶ HandTrackingService ─(ImageBitmap)─▶ Worker: MediaPipe ─▶ landmarks
      ─▶ One-Euro smoothing, loss grace ─▶ GestureRecognizer (pure)
      ─▶ GestureEngine ─▶ commandBus ◀─ keyboard / mouse input
      ─▶ SpellSystem (cooldowns, sustain) ─▶ hands animation, VFX, audio, HUD
```

Key decisions:

- **Tracking never runs in React.** Frames are pulled with
  `requestVideoFrameCallback`, duplicates skipped, only one frame in flight, and
  inference runs in a module Web Worker. If the GPU delegate is slow (software
  rendering), the service restarts the worker on the CPU delegate automatically.
  `?delegate=cpu` forces CPU. If workers are unavailable it falls back to the
  main thread at a reduced rate.
- **Gesture recognition is pure and unit-tested.** Features (joint angles,
  curls, pinch ratio, palm normal, trajectories) feed a hysteretic pose
  classifier and one state machine per gesture (idle → tracking → sustaining →
  cooldown) with a global lockout so one motion never casts twice.
- **Spells only see commands** (`CAST_SHIELD`, `CAST_ENERGY_BLAST`,
  `CAST_TELEKINESIS`, `OPEN_PORTAL`, `CAST_CRIMSON_BANDS`), never the webcam.
- **One layout file** drives rendering, collision and the layout tests, so
  walls, props and colliders cannot drift apart.
- **Hands render last with a depth clear**, so they never clip into walls.
- Static props are merged per material (few draw calls); books are instanced;
  rooms outside the current room's sight lines are hidden; regions are
  code-split for future dimensions.

## Tests

```bash
npm test             # unit tests: gestures (all ten + conflicts), spell lifecycle,
                     # combat/AI, time history, layout validation
npm run typecheck
npm run e2e          # all browser tests (Playwright); starts Vite if needed
npm run e2e:core     # Part 1 suite (movement, collision, UI, webcam tracking)
npm run e2e:spells   # Part 2 suite (every spell, enemies, puzzles, portals, combos)
npm run e2e:campaign # Part 3 suite (story, dialogue, travel, chapters, bosses, ending, UI)
```

The e2e suite needs `ffmpeg` and Playwright's Chromium (`npx playwright install
chromium` on a fresh machine). It builds a fake webcam feed from public
MediaPipe sample photos of hands to exercise real tracking headlessly.

## Settings worth knowing

- Graphics quality (Low / Medium / High) and **Reduce visual effects**.
- **Debug overlay** (Settings → Developer): frame time, draw calls, position,
  tracking rate and inference time.
- **Swap left and right hands** for cameras that mirror their output.

## Testing each spell by hand

The training hall (east of the great hall) has liftable stones, a heavy
boulder, breakable crates and dummies. For enemies, start **The Trial of
Hands** in the Proving Grounds (open a portal with 6 in the portal chamber and
walk through).

| Spell | Try this |
| --- | --- |
| Shield (hold 1) | Face a zealot's orbs: they splash on the shield and you take no damage; let go and it fades, then recharges |
| Energy Blast (2) | Shoot a ravager or a crate; shoot the crate twice to break it |
| Eldritch Whip (3) | Sweep the mouse while it lashes; it hits everything it crosses and yanks the old crate (hookable) |
| Crimson Bands (4) | Look toward an enemy: it is bound for a few seconds; blast it while bound for Shatter |
| Telekinesis (hold 5) | Aim at a training stone (it glows), hold to lift, move the mouse (or your hand), release to throw at a dummy or enemy |
| Sling Ring Portal (6) | In open space, a ring is traced then opens with a live view of the far side; walk or throw things through |
| Mystic Mandala (hold 7) | Hold to raise a barrier (orbs and enemies are stopped), release to launch it |
| Astral Projection (8) | Your body stays behind; float with Space/C; pass the spirit veil in the Proving Grounds; press 8 to return |
| Dimension Rift (9) | Cast near stones and enemies: they are dragged in, then thrown out by the collapse |
| Time Manipulation (0) | Knock a stone away, then cast: it rewinds its last ~4.5 s of motion (time it spent at rest afterwards is skipped). In the Proving Grounds it restores the fallen bridge and broken wall |

With the webcam on, open **Gesture calibration** and use the practice list:
each gesture shows live progress and a strictness slider; nothing is cast
there. In game, press **T** for gesture preview (recognised gestures are shown
but not cast).

## Never stuck

Movement uses Rapier's kinematic character controller, which can't move out of
something it already overlaps and occasionally refuses every direction where
several colliders meet. Two layers keep the player free:

- A grounded move that comes back blocked is retried horizontally (the cause
  of the old trap at the archive's secret panel).
- A safety net (`src/game/player/unstuck.ts`): if you try to move and get
  nowhere for about half a second, it checks whether you overlap something
  solid or no direction is open; if so you are moved to the nearest clear spot,
  or back to where you last stood freely. Pushing into an ordinary wall never
  triggers it.

`npm run e2e:stuck` walks through every doorway both ways, bumps into walls and
corners in eight directions from every room and every world's arrival point,
and checks you can always move away.

## Saving

Saves live in IndexedDB (`mystic-arts` database): campaign progress, current
chapter and region, position, unlocked spells and regions, mastery,
collected artefacts, training records, puzzle state and seen cinematics.
Settings and gesture calibration are stored separately and survive a new
game. Saves are versioned (v1 saves from Part 1/2 are migrated), validated on
load, and every write keeps the previous save as a backup that is used if the
latest one is damaged. **No webcam frames or landmarks are ever stored.**
The game autosaves every 30 seconds, at story milestones and when you pause.

## Known limitations (Part 2)

- Gesture recognition is verified with synthetic landmark sequences for all
  ten gestures and with real MediaPipe landmarks from still photos (two-palm
  shield and fist-burst blast are recognised end-to-end and cast in game).
  The motion gestures (thrust, whip sweep, circles, rotations, hand
  separation) have not been exercised with a live webcam in this environment;
  expect to tune strictness per player in calibration.
- Webcam depth is inferred from palm size, so the thrust form of Energy Blast
  is the least reliable; the fist-burst form is the dependable alternative.
- Mandala, Astral Projection and Dimension Rift need two hands; in one-hand
  mode they are keyboard-only.
- Enemies use steering, not path-finding: they can get stuck behind tall
  obstacles. The Proving Grounds arena is open by design.
- Enemy and hand models are procedural (stylised primitives), not sculpted
  meshes; there is no skeletal animation.
- Portal live views render the destination at reduced resolution and without
  oblique clipping; portals are limited to one pair at a time.
- The automated browser tests run with software rendering (often 6–10 fps),
  so they check behaviour and relative frame rate, not absolute performance.
  Gameplay timing that depends on frame rate (thrown-object impacts,
  rewinds) is written against real time and swept positions for this reason.

## Known limitations (Part 3)

- **Live gestures**: as in Part 2, gesture recognition is verified with
  synthetic landmark sequences and with real MediaPipe landmarks from still
  photos (shield and fist-burst blast). The motion gestures and the
  Forms of the Hand trial have not been exercised with a live webcam here.
- **Characters** are stylised procedural figures with procedural animation
  (no skeletal rigs, no lip-sync). Dialogue is text with a procedural voice
  murmur; there is no recorded voice acting.
- **Cinematics** are camera moves over the live scene with title cards and
  subtitles; apart from the cloak's flight and the Orrery, nothing is
  hand-animated.
- **New York** is a few blocks around the Sanctum, bounded by the fracture;
  the only interiors are the Sanctum and the Night Owl Diner. Civilians walk
  set routes. Enemies steer rather than path-find.
- **Music and ambience** are generated live from simple rules: atmospheric,
  but not a composed score.
- **Controls**: keyboard and mouse, or touch on phones and tablets (no gamepad). Small
  screens were checked for the menus, codex and HUD.
- **One save slot** (plus its automatic backup).
- **Performance** was measured only under software rendering in the test
  container (3–10 fps there), so absolute frame rates on real GPUs are not
  verified. The architecture keeps costs bounded: regions load and unload,
  static geometry is merged per material (a handful of draw calls per
  region), lights in unloaded or unseen regions are off, distant characters
  are not drawn, portal previews render one destination at reduced
  resolution, and quality settings scale resolution, bloom and shadows.
- The campaign browser tests drive the main path with real interactions
  (walking, looking, E, spell keys, telekinesis, the Gate, doors) but
  fast-forward some outcomes through test hooks (finishing fights, placing
  ward stones and shards) where the underlying mechanic is covered by its
  own test.

