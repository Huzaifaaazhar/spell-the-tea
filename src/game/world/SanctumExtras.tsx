import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { Interactables } from '../interaction/interactables';
import { getGame, useGame } from '../state/gameStore';
import { campaign, useCampaign } from '../campaign/campaignStore';
import { worldObjects } from './objects/registry';
import { getMaterial } from './materials';
import { mandalaTexture } from './textures';
import { COLLISION } from '../physics/groups';
import { AudioManager } from '../audio/AudioManager';
import { sparkBurst, motes } from '../vfx/emitters';
import { playerState } from '../player/playerState';

/** The three accounts of the Orrery (chapter two). */
const JOURNALS = [
  { id: 'journal-orrery-1', pos: [-22, 0.86, 6.5] as const, title: 'Ledger of Agamotto’s Students', body: 'The first entry, in a hand older than the house: “The Orrery came to us from the Proving Grounds. It is not to be studied. It is to be kept.” Every keeper since has signed beneath it.' },
  { id: 'journal-orrery-2', pos: [-22, 0.86, 13.5] as const, title: 'The Kamar-Taj Survey, vol. IX', body: 'A dry inventory, except for a margin note: “Nine rings, nine spheres. When the rings are true, the spheres keep their distance. Never align them.” Someone has underlined “never” four times.' },
  { id: 'journal-orrery-3', pos: [-17.2, 1.25, 16.4] as const, title: 'The Bleecker Street Deed', body: 'The deed to the Sanctum lists one condition of sale: “The Orrery stays in the great hall, where the house can watch it.” The house, apparently, signed.' },
];

const ARCHIVE_LEDGER = {
  title: 'The Archive’s Ledger',
  body: 'Names, dates, titles borrowed and returned. The last line is eleven years old: “Kaelen Voss — On the Weaving of Seams (key to the Orrery’s rings). Not returned.” Beneath it, in a different hand: “He will come back for the rest.”',
};

function OpenBook({ position, glow }: { position: readonly [number, number, number]; glow: () => boolean }) {
  const group = useRef<THREE.Group>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd08a').multiplyScalar(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => {
    mat.opacity = glow() ? 0.35 + Math.sin(s.clock.elapsedTime * 3) * 0.15 : 0;
  });
  return (
    <group ref={group} position={position as unknown as [number, number, number]}>
      {[-1, 1].map((side) => (
        <mesh key={side} material={getMaterial('parchment')} position={[side * 0.16, 0.02, 0]} rotation={[-Math.PI / 2, side * 0.12, 0]}>
          <planeGeometry args={[0.3, 0.4]} />
        </mesh>
      ))}
      <mesh material={getMaterial('leather')} position={[0, -0.01, 0]}>
        <boxGeometry args={[0.66, 0.02, 0.44]} />
      </mesh>
      <mesh material={mat} position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.45, 24]} />
      </mesh>
    </group>
  );
}

/** Mirror of Hands: gesture calibration as an object in the world. */
function MirrorOfHands() {
  const pos = useMemo(() => new THREE.Vector3(-4.72, 1.65, 27.6), []);
  const surface = useMemo(() => new THREE.MeshStandardMaterial({ color: '#9fb4d8', metalness: 1, roughness: 0.08, emissive: new THREE.Color('#3a2a6a'), emissiveIntensity: 0.4 }), []);
  const rune = useMemo(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(0), color: new THREE.Color('#57c7b4').multiplyScalar(1.5), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), []);
  const disc = useRef<THREE.Mesh>(null);
  const opened = useRef(false);
  useEffect(() => () => (surface.dispose(), rune.dispose()), [surface, rune]);
  useEffect(() => {
    const off = Interactables.add({
      id: 'mirror-of-hands',
      region: 'sanctum',
      position: pos,
      verb: 'Attune your hands at',
      label: 'the Mirror of Hands',
      physicalOnly: true,
      onInteract: () => {
        opened.current = true;
        getGame().setOverlay('calibration');
      },
    });
    // Closing calibration that was opened from the mirror counts as attuning.
    const unsub = useGame.subscribe((s, prev) => {
      if (prev.overlay === 'calibration' && s.overlay !== 'calibration' && opened.current) {
        opened.current = false;
        campaign.flag('calibrated');
      }
    });
    return () => {
      off();
      unsub();
    };
  }, [pos]);
  useFrame((s, dt) => {
    if (disc.current) disc.current.rotation.z += dt * 0.3;
    rune.opacity = 0.35 + Math.sin(s.clock.elapsedTime * 1.5) * 0.15;
  });
  return (
    <group position={pos} rotation={[0, Math.PI / 2, 0]}>
      <mesh material={getMaterial('gold')} castShadow>
        <boxGeometry args={[1.15, 1.95, 0.08]} />
      </mesh>
      <mesh material={surface} position={[0, 0, 0.045]}>
        <planeGeometry args={[0.95, 1.75]} />
      </mesh>
      <mesh ref={disc} material={rune} position={[0, 0.1, 0.06]}>
        <planeGeometry args={[0.85, 0.85]} />
      </mesh>
      <mesh material={getMaterial('gold')} position={[0, 1.07, 0.02]}>
        <torusGeometry args={[0.16, 0.03, 6, 20]} />
      </mesh>
    </group>
  );
}

/** The panel in the north corridor that hides the archive. */
function SecretPanel() {
  const body = useRef<RapierRigidBody>(null);
  const open = useCampaign((s) => s.data.flags.includes('archive-open'));
  const y = useRef(open ? -2.7 : 0);
  const mesh = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const target = open ? -2.75 : 0;
    const before = y.current;
    y.current += (target - y.current) * Math.min(1, dt * 0.9);
    if (Math.abs(before - y.current) > 0.002 && Math.random() < 0.25) sparkBurst(new THREE.Vector3(-2.2, 0.1, -14), '#ffb070', 4, 1.5);
    body.current?.setNextKinematicTranslation({ x: -2.2, y: 1.3 + y.current, z: -14 });
    if (mesh.current) mesh.current.position.y = 1.3 + y.current;
  });
  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[-2.2, 1.3, -14]}>
        {/* Inside the wall's thickness, sunk below the floor and overlapping the jambs, so
            there are no flush seams for the player to catch on. */}
        <CuboidCollider args={[0.11, 1.4, 1.03]} position={[0, -0.1, 0]} collisionGroups={COLLISION.world} />
      </RigidBody>
      <group ref={mesh} position={[-2.2, 1.3, -14]}>
        <mesh material={getMaterial('surface:darkStone')} castShadow>
          <boxGeometry args={[0.26, 2.6, 2.0]} />
        </mesh>
        <mesh material={getMaterial('rune')} position={[0.14, 0.4, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.3, 0.015, 6, 28]} />
        </mesh>
      </group>
    </>
  );
}

/** Watches the sealed codex: lifting it off its shelf opens the archive. */
function CodexLever() {
  useFrame(() => {
    if (campaign.hasFlag('archive-open')) return;
    const o = worldObjects.get('archive-codex');
    if (!o) return;
    const p = o.getPosition(new THREE.Vector3());
    if (p.distanceTo(new THREE.Vector3(-29.4, 4.27, 11.05)) > 0.9) {
      AudioManager.mechanism('gate', new THREE.Vector3(-2.2, 1.3, -14));
      campaign.emit({ type: 'puzzle', id: 'archive-open' });
      campaign.flag('archive-open');
    }
  });
  return null;
}

/** A warded grate on the mezzanine guarding the Bell of Quiet Hours; a lash pulls it open. */
function BellGrate() {
  const open = useCampaign((s) => s.data.flags.includes('grate-open'));
  const door = useRef<THREE.Group>(null);
  const pos = useMemo(() => new THREE.Vector3(-10.6, 5.0, -6.1), []);
  useEffect(
    () =>
      worldObjects.register({
        id: 'mezz-grate',
        label: 'Warded grate',
        region: 'sanctum',
        kinds: new Set(['mechanism', 'hookable']),
        radius: 0.6,
        mass: 0,
        body: null,
        highlight: 0,
        held: false,
        reversing: false,
        getPosition: (o) => o.copy(pos).setY(pos.y + 0.6),
        onHit: (hit) => {
          if (campaign.hasFlag('grate-open')) return;
          if (hit.source === 'whip') {
            campaign.flag('grate-open');
            AudioManager.mechanism('rune', pos);
            sparkBurst(pos.clone().setY(pos.y + 0.6), '#ff9a2e', 30, 4);
          } else getGame().toast('The grate’s ward shrugs that off. It looks like it could be pulled open.');
        },
      }),
    [pos],
  );
  useFrame((_, dt) => {
    if (door.current) door.current.rotation.y += ((open ? -1.9 : 0) - door.current.rotation.y) * Math.min(1, dt * 3);
  });
  return (
    <group position={pos}>
      <mesh material={getMaterial('surface:darkStone')} position={[0, 0.3, -0.5]}>
        <boxGeometry args={[0.9, 0.6, 0.7]} />
      </mesh>
      <group ref={door} position={[-0.45, 0.6, 0]}>
        {Array.from({ length: 5 }, (_, i) => (
          <mesh key={i} material={getMaterial('iron')} position={[0.09 + i * 0.18, 0, 0]}>
            <boxGeometry args={[0.03, 0.62, 0.03]} />
          </mesh>
        ))}
        <mesh material={getMaterial('rune')} position={[0.45, 0, 0.02]}>
          <torusGeometry args={[0.12, 0.012, 6, 20]} />
        </mesh>
      </group>
    </group>
  );
}

/** Extra Sanctum content for the campaign (lives inside the Sanctum region group). */
export function SanctumExtras() {
  const data = useCampaign((s) => s.data);
  useEffect(() => {
    const offs = JOURNALS.map((j) =>
      Interactables.add({
        id: j.id,
        region: 'sanctum',
        position: new THREE.Vector3(j.pos[0], j.pos[1] + 0.25, j.pos[2]),
        verb: 'Read',
        label: j.title,
        physicalOnly: true,
        onInteract: () => getGame().setInspect({ id: j.id, title: j.title, body: j.body, kicker: 'An account of the Orrery' }),
      }),
    );
    offs.push(
      Interactables.add({
        id: 'archive-ledger',
        region: 'sanctum',
        position: new THREE.Vector3(-5.2, 1.15, -16.4),
        verb: 'Read',
        label: 'the archive’s ledger',
        physicalOnly: true,
        onInteract: () => getGame().setInspect({ id: 'archive-ledger', title: ARCHIVE_LEDGER.title, body: ARCHIVE_LEDGER.body, kicker: 'The hidden archive' }),
      }),
    );
    return () => offs.forEach((f) => f());
  }, []);
  const readingActive = data.missions['m2-library']?.status === 'active';

  useFrame(() => {
    // The archive breathes a little dust while it is still undiscovered.
    if (!data.flags.includes('archive-open') && Math.random() < 0.04 && playerState.position.z < -8) motes(new THREE.Vector3(-2.0, 1.2 + Math.random(), -14), '#ffd08a', 0.6, 1);
  });

  // Like the Sanctum's rooms, these are only drawn where they can be seen from.
  const room = useGame((s) => s.currentRoom);
  const inRoom = (...rooms: string[]) => rooms.includes(room);
  return (
    <>
      <group visible={inRoom('foyer', 'hall')}>
        <MirrorOfHands />
      </group>
      <group visible={inRoom('library', 'hall')}>
        {JOURNALS.map((j) => (
          <OpenBook key={j.id} position={j.pos} glow={() => readingActive && !useCampaign.getState().data.missions['m2-library']?.objectives.read.seen.includes(j.id)} />
        ))}
      </group>
      <group visible={inRoom('corridor', 'archive', 'hall', 'portal')}>
        <SecretPanel />
      </group>
      <CodexLever />
      <group visible={inRoom('hall', 'relics')}>
        <BellGrate />
      </group>
      <group visible={inRoom('archive', 'corridor')}>
        <OpenBook position={[-5.2, 0.9, -16.4]} glow={() => useCampaign.getState().data.missions['m2-archive']?.status === 'active'} />
        {/* Pedestal for the stitched sigil */}
        <mesh material={getMaterial('surface:darkStone')} position={[-6.8, 0.45, -11.2]} castShadow>
          <cylinderGeometry args={[0.22, 0.28, 0.9, 10]} />
        </mesh>
      </group>
    </>
  );
}
