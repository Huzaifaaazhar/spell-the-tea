import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AudioManager } from './AudioManager';
import { SpellSystem } from '../spells/SpellSystem';
import { playerState } from '../player/playerState';
import { worldEvents } from '../world/worldEvents';
import { isGameplayActive } from '../state/gameStore';

const SPELL_SOUND = {
  CAST_SHIELD: 'shield',
  CAST_ENERGY_BLAST: 'blast',
  CAST_TELEKINESIS: 'telekinesis',
  OPEN_PORTAL: 'portal',
  CAST_CRIMSON_BANDS: 'bands',
} as const;

/** Bridges gameplay events to the audio manager. */
export function GameAudio() {
  const lastStep = useRef(0);
  useEffect(() => {
    AudioManager.startAmbience();
    const off1 = SpellSystem.subscribe(({ kind, spell }) => {
      if (kind === 'cast') AudioManager.spell(SPELL_SOUND[spell.type]);
      if (kind === 'release') AudioManager.spell('release');
    });
    const off2 = worldEvents.on((e) => {
      if (e.type === 'interact' && e.propId === 'train-gong') AudioManager.gong();
    });
    return () => {
      off1();
      off2();
    };
  }, []);
  useFrame(() => {
    if (!isGameplayActive() || !playerState.grounded) return;
    const stepLen = playerState.sprinting ? 1.05 : 0.8;
    if (playerState.stride - lastStep.current > stepLen) {
      lastStep.current = playerState.stride;
      AudioManager.footstep(playerState.sprinting ? 1.2 : 0.8);
    }
  });
  return null;
}
