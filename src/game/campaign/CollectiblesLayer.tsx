import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { COLLECTIBLES, isReachable, type CollectibleDef } from './collectibles';
import { campaign, useCampaign } from './campaignStore';
import { useRegion } from '../regions/regions';
import { Interactables } from '../interaction/interactables';
import { playerState } from '../player/playerState';
import { getGame } from '../state/gameStore';
import { useBanners } from '../ui/storyBanners';
import { AudioManager } from '../audio/AudioManager';
import { motes, sparkBurst } from '../vfx/emitters';

const COLORS = { artefact: '#ffc95a', journal: '#f3e7cf', shard: '#ff9a2e' } as const;

const geo = {
  shard: new THREE.OctahedronGeometry(0.22, 0),
  book: new THREE.BoxGeometry(0.34, 0.06, 0.26),
  page: new THREE.PlaneGeometry(0.26, 0.2),
  orb: new THREE.IcosahedronGeometry(0.16, 1),
  ring: new THREE.TorusGeometry(0.34, 0.012, 6, 40),
};

/** Pick up a collectible: progress, XP, a banner, and (journals) the page itself. */
export function takeCollectible(c: CollectibleDef) {
  if (useCampaign.getState().data.collected.includes(c.id)) return;
  campaign.emit({ type: 'relic', id: c.id });
  if (c.xp) useCampaign.getState().xp(c.xp);
  AudioManager.stinger('relic');
  sparkBurst(new THREE.Vector3(...c.position), COLORS[c.kind], 40, 4);
  if (c.kind === 'journal') getGame().setInspect({ id: `collect-${c.id}`, title: c.name, body: c.text, kicker: 'Found a journal page' });
  else useBanners.getState().push({ kind: 'relic', kicker: c.kind === 'shard' ? 'Concord shard' : 'Artefact found', title: c.name, body: c.text });
}

function Collectible({ def }: { def: CollectibleDef }) {
  const group = useRef<THREE.Group>(null!);
  const pos = useMemo(() => new THREE.Vector3(...def.position), [def]);
  const color = COLORS[def.kind];
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: def.kind === 'journal' ? 0.5 : 1.6, roughness: 0.35, metalness: def.kind === 'artefact' ? 0.6 : 0 }), [color, def.kind]);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), [color]);
  useEffect(() => () => (mat.dispose(), glow.dispose()), [mat, glow]);

  useEffect(
    () =>
      Interactables.add({
        id: `collect-${def.id}`,
        region: def.region,
        position: pos,
        verb: def.kind === 'journal' ? 'Read' : 'Take',
        label: def.name,
        reach: 0.4,
        astralOnly: def.gate.kind === 'astral',
        physicalOnly: def.gate.kind !== 'astral',
        enabled: () => isReachable(def, useCampaign.getState().data) && !useCampaign.getState().data.collected.includes(def.id),
        onInteract: () => takeCollectible(def),
      }),
    [def, pos],
  );

  useFrame((s, dt) => {
    const g = group.current;
    if (!g) return;
    const d = useCampaign.getState().data;
    const astralOnly = def.gate.kind === 'astral';
    const show = !d.collected.includes(def.id) && (def.gate.kind !== 'objective' || isReachable(def, d)) && (!astralOnly || playerState.mode === 'astral') && pos.distanceTo(playerState.position) < 45;
    g.visible = show;
    if (!show) return;
    const t = s.clock.elapsedTime;
    g.position.set(pos.x, pos.y + Math.sin(t * 1.6 + pos.x) * 0.06, pos.z);
    g.rotation.y += dt * (def.kind === 'shard' ? 1.4 : 0.6);
    const locked = !isReachable(def, d);
    glow.opacity = locked ? 0.15 : 0.45 + Math.sin(t * 3) * 0.15;
    if (!locked && Math.random() < 0.08 && pos.distanceTo(playerState.position) < 25) motes(pos, color, 0.4, 1);
  });

  return (
    <group ref={group} position={pos}>
      {def.kind === 'shard' && <mesh geometry={geo.shard} material={mat} scale={[0.7, 1.4, 0.7]} />}
      {def.kind === 'journal' && (
        <>
          <mesh geometry={geo.book} material={mat} rotation={[0.25, 0, 0]} />
          <mesh geometry={geo.page} material={glow} position={[0, 0.08, 0]} rotation={[-Math.PI / 2 + 0.25, 0, 0]} />
        </>
      )}
      {def.kind === 'artefact' && <mesh geometry={geo.orb} material={mat} />}
      <mesh geometry={geo.ring} material={glow} rotation={[Math.PI / 2, 0, 0]} />
    </group>
  );
}

/** Every collectible in the regions that are currently loaded. */
export function CollectiblesLayer() {
  const loaded = useRegion((s) => s.loaded);
  const list = useMemo(() => COLLECTIBLES.filter((c) => loaded.includes(c.region)), [loaded]);
  return (
    <>
      {list.map((c) => (
        <Collectible key={c.id} def={c} />
      ))}
    </>
  );
}
