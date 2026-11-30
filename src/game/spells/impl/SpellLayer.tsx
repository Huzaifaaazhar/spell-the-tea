import { useFrame } from '@react-three/fiber';
import { SpellSystem } from '../SpellSystem';
import { SpellFeedback } from './SpellFeedback';
import { ShieldSpell } from './ShieldSpell';
import { BlastSpell } from './BlastSpell';
import { WhipSpell } from './WhipSpell';
import { BandsSpell } from './BandsSpell';
import { TelekinesisSpell } from './TelekinesisSpell';
import { PortalSpell } from './PortalSpell';
import { MandalaSpell } from './MandalaSpell';
import { AstralSpell } from './AstralSpell';
import { RiftSpell } from './RiftSpell';
import { TimeSpell } from './TimeSpell';

/** Mounts every spell implementation and advances the spell lifecycle. */
export function SpellLayer() {
  useFrame(() => SpellSystem.update());
  return (
    <>
      <SpellFeedback />
      <ShieldSpell />
      <BlastSpell />
      <WhipSpell />
      <BandsSpell />
      <TelekinesisSpell />
      <PortalSpell />
      <MandalaSpell />
      <AstralSpell />
      <RiftSpell />
      <TimeSpell />
    </>
  );
}
