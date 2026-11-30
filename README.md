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
| Gesture preview | T (recognise gestures without casting) |
| Astral form | Space rises, C descends |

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
    ui/                 title, pause, settings, controls, calibration, HUD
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
