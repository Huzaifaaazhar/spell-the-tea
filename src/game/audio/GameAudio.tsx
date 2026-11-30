import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AudioManager } from './AudioManager';
import { playerState } from '../player/playerState';
import { worldEvents } from '../world/worldEvents';
import { isGameplayActive } from '../state/gameStore';

/** Ambience and footsteps (spell, enemy and world sounds are triggered by their systems). */
export function GameAudio() {
  const lastStep = useRef(0);
  useEffect(() => {
    AudioManager.startAmbience();
    return worldEvents.on((e) => {
      if (e.type === 'interact' && e.propId === 'train-gong') AudioManager.gong();
    });
  }, []);
  useFrame(() => {
    if (!isGameplayActive() || !playerState.grounded || playerState.mode === 'astral') return;
    const stepLen = playerState.sprinting ? 1.05 : 0.8;
    if (playerState.stride - lastStep.current > stepLen) {
      lastStep.current = playerState.stride;
      AudioManager.footstep(playerState.sprinting ? 1.2 : 0.8);
    }
  });
  return null;
}
