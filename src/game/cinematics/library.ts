import * as THREE from 'three';
import type { Cinematic, Shot } from './cinematicStore';
import { REGION_INFO, type RegionId } from '../regions/regions';
import { CHAPTERS } from '../campaign/missions';
import { playerState } from '../player/playerState';
import { cloakState } from '../world/props/cloakState';
import { AudioManager } from '../audio/AudioManager';
import { flash } from '../vfx/screenFx';

/**
 * The game's cinematics: short (8–16 s), always skippable, built from a
 * few camera moves plus title cards and subtitles. Positions are computed
 * when they play, relative to region origins or the player.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const R = (r: RegionId, x: number, y: number, z: number) => REGION_INFO[r].origin.clone().add(V(x, y, z));
const shot = (from: THREE.Vector3, to: THREE.Vector3, lookFrom: THREE.Vector3, lookTo: THREE.Vector3, dur: number, fov = 55, cut = false): Shot => ({ from, to, lookFrom, lookTo, dur, fov, cut });

const NUMERALS = ['', 'One', 'Two', 'Three', 'Four', 'Five'];

function chapterCard(n: number) {
  const c = CHAPTERS[n - 1];
  return { at: 1.0, dur: 5.2, style: 'chapter' as const, kicker: `Chapter ${NUMERALS[n]}`, title: c.title, sub: c.location };
}

export function chapterIntro(n: number): Cinematic {
  const c = CHAPTERS[n - 1];
  const lines = [{ at: 6.4, dur: 4.4, speaker: 'strange', text: c.epigraph }];
  const call = [{ at: 0.2, fn: () => AudioManager.stinger('chapter') }];
  switch (n) {
    case 1:
      return {
        id: 'chapter-1',
        fadeIn: true,
        shots: [shot(V(0, 4.6, 28.5), V(0, 3.4, 16.5), V(0, 3.2, 18), V(0, 2.3, 6), 6.5, 62), shot(V(-5, 3.2, 10), V(-2.6, 2.6, 8.2), V(0, 2.4, 6), V(0, 2.2, 6), 5.2, 48, true)],
        cards: [chapterCard(1)],
        lines,
        calls: call,
      };
    case 2:
      return {
        id: 'chapter-2',
        shots: [shot(V(3.4, 2.6, 9.4), V(-3.4, 2.9, 9.2), V(0, 2.2, 6), V(0, 2.2, 6), 6, 45), shot(V(0, 7.6, 12), V(0, 6.4, 16), V(0, 2, 4), V(0, 2.4, 2), 5.2, 60, true)],
        cards: [chapterCard(2)],
        lines,
        calls: call,
      };
    case 3:
      return {
        id: 'chapter-3',
        shots: [shot(R('newyork', -16, 9, 46), R('newyork', 14, 15, 48), R('newyork', 0, 3, 70), R('newyork', 0, 8, 80), 6.5, 62), shot(R('newyork', 30, 26, 2), R('newyork', 10, 22, -6), R('newyork', 0, 4, 40), R('newyork', 0, 8, 60), 5, 58, true)],
        cards: [chapterCard(3)],
        lines,
        calls: call,
      };
    case 4: {
      const p = playerState.position.clone();
      return {
        id: 'chapter-4',
        shots: [shot(p.clone().add(V(0, 1.6, 0)), p.clone().add(V(0, 2.6, -1)), p.clone().add(V(0, 3, -10)), p.clone().add(V(0, 40, -40)), 6, 58), shot(R('mystic', 18, 10, 46), R('mystic', -12, 12, 40), R('mystic', 0, 3, 0), R('mystic', 0, 6, -20), 5.5, 60, true)],
        cards: [chapterCard(4)],
        lines,
        calls: call,
      };
    }
    default: {
      return {
        id: 'chapter-5',
        shots: [shot(R('dark', 14, 24, -12), R('dark', -10, 22, -16), R('dark', 0, 24, -40), R('dark', 0, 24, -40), 6, 60), shot(R('fractured', 0, 14, 48), R('fractured', 0, 8, 30), R('fractured', 0, 6, -8), R('fractured', 0, 4, -8), 5.5, 60, true)],
        cards: [chapterCard(5)],
        lines,
        calls: call,
      };
    }
  }
}

/** Establishing shot the first time you arrive somewhere new. */
export function regionArrival(r: RegionId): Cinematic | null {
  const info = REGION_INFO[r];
  const card = { at: 0.6, dur: 4.4, style: 'region' as const, kicker: 'You arrive in', title: info.name, sub: info.tagline };
  switch (r) {
    case 'newyork':
      return { id: 'arrive-newyork', shots: [shot(R('newyork', 6, 2.2, 18), R('newyork', -4, 4.5, 24), R('newyork', 0, 5, 6), R('newyork', 0, 8, 0), 6, 60)], cards: [card] };
    case 'mystic':
      return { id: 'arrive-mystic', shots: [shot(R('mystic', 0, 6, 40), R('mystic', 0, 12, 24), R('mystic', 0, 3, 10), R('mystic', 0, 3, -20), 6, 62)], cards: [card] };
    case 'dark':
      return { id: 'arrive-dark', shots: [shot(R('dark', 10, 6, 34), R('dark', -8, 14, 22), R('dark', 0, 12, -10), R('dark', 0, 24, -40), 6.5, 62)], cards: [card] };
    case 'fractured':
      return { id: 'arrive-fractured', shots: [shot(R('fractured', 4, 5, 46), R('fractured', -4, 9, 34), R('fractured', 0, 4, 10), R('fractured', 0, 6, -8), 6.5, 62)], cards: [card] };
    default:
      return null;
  }
}

/** The cloak chooses Strange (chapter one). */
export function cloakCinematic(onDone: () => void): Cinematic {
  cloakState.flying = true;
  cloakState.launched = false;
  return {
    id: 'cloak',
    shots: [shot(V(2.6, 6.8, -15.2), V(1.2, 6.5, -16.6), V(0, 6.6, -19), V(0, 6.8, -19), 3.2, 50), shot(V(-1.8, 6.6, -14.6), V(-0.4, 6.7, -15.6), V(0, 6.5, -18), playerState.eye.clone(), 3.4, 55, true)],
    cards: [{ at: 3.6, dur: 3.2, style: 'discovery', kicker: 'An old friend', title: 'The Cloak of Levitation', sub: 'Hold Space while falling to glide' }],
    lines: [{ at: 0.4, dur: 3, speaker: 'strange', text: 'Easy. I know. Something is wrong out there.' }],
    calls: [
      {
        at: 3.2,
        fn: () => {
          cloakState.launched = true;
          cloakState.flight = 0;
          AudioManager.portalTravel(playerState.eye);
        },
      },
      { at: 6.4, fn: () => flash(0.5) },
    ],
    onEnd: () => {
      cloakState.flying = false;
      cloakState.launched = false;
      cloakState.flight = 0;
      onDone();
    },
  };
}

export function archiveReveal(): Cinematic {
  return {
    id: 'archive-reveal',
    shots: [shot(V(1.4, 1.8, -10.6), V(1.0, 1.6, -12.4), V(-2.2, 1.6, -13.4), V(-2.2, 1.3, -14), 3.6, 50)],
    cards: [{ at: 0.8, dur: 2.6, style: 'discovery', kicker: 'Discovered', title: 'The Hidden Archive' }],
  };
}

export function bossIntro(id: string, name: string, epithet: string, pos: THREE.Vector3, height: number): Cinematic {
  const eye = playerState.eye.clone();
  const dir = pos.clone().sub(eye).setY(0).normalize();
  const side = V(-dir.z, 0, dir.x);
  const head = pos.clone().setY(pos.y + height * 0.8);
  return {
    id: `boss-${id}`,
    shots: [shot(head.clone().addScaledVector(dir, -8).addScaledVector(side, 3).setY(head.y - 0.6), head.clone().addScaledVector(dir, -5.5).addScaledVector(side, 1.2).setY(head.y - 0.9), head, head.clone().setY(head.y + 0.3), 4.2, 46)],
    cards: [{ at: 0.9, dur: 3.1, style: 'boss', kicker: epithet, title: name }],
    calls: [{ at: 0.1, fn: () => AudioManager.stinger('boss') }],
  };
}

/** Voss steps out of a seam. */
export function vossAppears(center: THREE.Vector3): Cinematic {
  return {
    id: 'voss-appears',
    // From inside the Orrery's inner ring, so its rings frame him instead of hiding him.
    shots: [shot(center.clone().add(V(2.6, 0.6, 3.2)), center.clone().add(V(1.5, 0.9, 2.4)), center.clone().add(V(0, 1.6, 0)), center.clone().add(V(0, 1.9, 0)), 5, 52)],
    lines: [
      { at: 0.5, dur: 4.2, speaker: 'voss', text: '“You think the walls between worlds are mercy. They are a cage.”' },
      { at: 4.8, dur: 3.6, speaker: 'voss', text: '“I am going to open it, Stephen. With or without you.”' },
    ],
    cards: [{ at: 1.2, dur: 3.4, style: 'boss', kicker: 'The Seamwright', title: 'Kaelen Voss' }],
    calls: [{ at: 0.2, fn: () => AudioManager.stinger('boss') }],
  };
}

/** The campaign's conclusion. `toSanctum` moves the player home during the white-out. */
export function endingCinematic(toSanctum: () => void): Cinematic {
  const F = (x: number, y: number, z: number) => R('fractured', x, y, z);
  return {
    id: 'ending',
    essential: true,
    shots: [
      shot(F(10, 4, 4), F(6, 7, 0), F(0, 3, -8), F(0, 6, -8), 5.5, 55),
      shot(F(0, 16, 18), F(0, 26, 30), F(0, 2, -8), F(0, 0, -8), 4.5, 60, true),
      shot(V(4.5, 3, 12), V(2.4, 2.6, 9.6), V(0, 2.2, 6), V(0, 2.4, 6), 6, 48, true),
      shot(V(0, 3.8, 18), V(0, 4.6, 26), V(0, 3, 6), V(0, 3.4, 4), 9, 60, true),
    ],
    lines: [
      { at: 0.6, dur: 4.6, speaker: 'strange', text: 'Nine rings. Nine worlds. Each one back where it belongs.' },
      { at: 5.8, dur: 3.8, speaker: 'strange', text: 'And Voss, folded into a single moment that never ends.' },
      { at: 10.6, dur: 5, speaker: 'strange', text: 'At 4:17 this morning, every clock in the Sanctum started again.' },
    ],
    cards: [
      { at: 16.4, dur: 4.4, style: 'ending', kicker: 'The dimensional crisis is over', title: 'Masters of the Mystic Arts', sub: 'Thank you for playing' },
      { at: 21.2, dur: 3.6, style: 'credits', kicker: 'A fan-made game', title: 'All characters but Doctor Strange and Wong are original', sub: 'Geometry, music and sound generated in code' },
    ],
    calls: [
      { at: 0.1, fn: () => AudioManager.setMusic('ending') },
      { at: 9.6, fn: () => flash(1) },
      { at: 9.9, fn: toSanctum },
    ],
    fadeOut: true,
  };
}
