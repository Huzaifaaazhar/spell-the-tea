# Doctor Strange: Masters of the Mystic Arts

A browser-based, first-person action-adventure where you cast spells with your
own hands. Webcam hand tracking (MediaPipe Hand Landmarker) recognises spell
gestures; keyboard and mouse handle movement, looking and interaction, and also
work as a complete fallback for casting.

> Fan project. All geometry, textures, sigils and audio are original and
> generated in code. No third-party game assets are used.

This is **Part 1**: the technical foundation, first-person controller,
articulated sorcerer hands, the explorable Sanctum Sanctorum, real webcam hand
tracking, the gesture-recognition engine, calibration, menus and HUD.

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
| Spells | 1 Shield, 2 Eldritch bolt, 3 Telekinesis, 4 Sling portal, 5 Crimson bands |
| Mouse spells | Left click: bolt. Hold right click: shield |

### Spell gestures (webcam)

| Spell | Gesture |
| --- | --- |
| Shield | Hold an open palm toward the camera |
| Eldritch bolt | Make a fist, then burst your hand open |
| Telekinesis | Pinch thumb and index finger and hold |
| Sling portal | Point with your index finger and draw a circle |
| Crimson bands | Hold two fists together, then pull them apart |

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
                        materials, lighting, atmosphere
    hands/              articulated hand rig, pose library, animator, first-person view-model
    tracking/           WebcamManager, HandTrackingService, Web Worker running MediaPipe
    gestures/           features → pose classifier → per-gesture state machines → events
    spells/             standard spell commands, command bus, SpellSystem, keyboard input
    effects/            spell visual effects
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
npm test             # unit tests: gesture recognition + layout validation
npm run typecheck
npm run e2e          # browser tests (Playwright); starts Vite if needed
```

The e2e suite needs `ffmpeg` and Playwright's Chromium (`npx playwright install
chromium` on a fresh machine). It builds a fake webcam feed from public
MediaPipe sample photos of hands to exercise real tracking headlessly.

## Settings worth knowing

- Graphics quality (Low / Medium / High) and **Reduce visual effects**.
- **Debug overlay** (Settings → Developer): frame time, draw calls, position,
  tracking rate and inference time.
- **Swap left and right hands** for cameras that mirror their output.
