import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { SPELL_INFO } from '../commands';
import { palm, SPELL_PITCH } from './common';
import { chargeSwirl, sparkBurst } from '../../vfx/emitters';
import { kickFov, addTrauma } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { getGame } from '../../state/gameStore';

const REJECT_TEXT: Record<string, string> = {
  cooldown: '',
  busy: '',
};

/**
 * Stage 2 of every spell — the charge — rendered uniformly: energy gathers
 * at the casting palm(s) in sync with the hand animation and a rising
 * tone, then a release kick. Also explains why a cast was refused.
 */
export function SpellFeedback() {
  const charging = useRef(new Map<number, SpellInstance>());
  useEffect(
    () =>
      SpellSystem.subscribe(({ kind, spell, reason }) => {
        const info = SPELL_INFO[spell.type];
        if (kind === 'charge') {
          charging.current.set(spell.id, spell);
          AudioManager.charge(SPELL_PITCH[spell.type], Math.max(0.15, info.chargeMs / 1000));
        } else if (kind === 'activate') {
          charging.current.delete(spell.id);
          const p = palm(spell.hand);
          sparkBurst(p, info.color, 18, 2.5, { view: true, size: 0.02, life: 0.35, gravity: 0 });
          AudioManager.release(SPELL_PITCH[spell.type]);
          kickFov(spell.type === 'CAST_ENERGY_BLAST' ? 2.5 : 1.2);
          addTrauma(spell.type === 'CAST_DIMENSION_RIFT' ? 0.2 : 0.05);
        } else if (kind === 'end') {
          charging.current.delete(spell.id);
        } else if (kind === 'rejected') {
          const text = reason && reason in REJECT_TEXT ? REJECT_TEXT[reason] : reason;
          if (text) {
            getGame().toast(text);
            AudioManager.fizzle();
          }
        }
      }),
    [],
  );
  const tmp = useRef(new THREE.Vector3());
  useFrame(() => {
    for (const s of charging.current.values()) {
      const info = SPELL_INFO[s.type];
      const k = Math.min(1, (performance.now() - s.createdAt) / Math.max(1, info.chargeMs));
      if (s.hand === 'both') {
        chargeSwirl(palm('left', tmp.current), info.color, 2 + k * 3, 0.22);
        chargeSwirl(palm('right', tmp.current), info.color, 2 + k * 3, 0.22);
      } else chargeSwirl(palm(s.hand, tmp.current), info.color, 3 + k * 5, 0.25);
    }
  });
  return null;
}
