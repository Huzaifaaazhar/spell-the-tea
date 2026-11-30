import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { LIGHTS, PROPS, ROOMS, type RoomId } from '../../data/sanctumLayout';
import { buildArchitecture } from './architecture';
import { mergeParts, PartBuilder, type MergedBatch } from './batching';
import { getMaterial } from './materials';
import { buildStaticProp } from './props/staticProps';
import { Flames } from './props/Flames';
import { Books } from './props/Books';
import { Cloak, FloatingBooks, FloorSeal, Orrery, PortalRing, RelicItem, TrainingDummy } from './props/AnimatedProps';
import { RoomLights } from './Lighting';
import { Atmosphere } from './Atmosphere';
import { useGame } from '../state/gameStore';
import { useRegion } from '../regions/regions';
import { useRegionLifecycle } from '../regions/useRegionLifecycle';
import { SanctumExtras } from './SanctumExtras';

interface RoomBatch {
  id: RoomId;
  batches: MergedBatch[];
  flames: THREE.Vector3[];
}

function useSanctumGeometry(): RoomBatch[] {
  const rooms = useMemo(() => {
    const arch = buildArchitecture();
    return ROOMS.map((room) => {
      const a = arch.rooms.find((r) => r.room === room.id)!;
      const builder = new PartBuilder();
      builder.parts.push(...a.parts);
      builder.flames.push(...a.flames);
      for (const p of PROPS.filter((p) => p.room === room.id)) buildStaticProp(p, builder);
      return { id: room.id, batches: mergeParts(builder.parts), flames: builder.flames };
    });
  }, []);
  useEffect(
    () => () => {
      for (const r of rooms) for (const b of r.batches) b.geometry.dispose();
    },
    [rooms],
  );
  return rooms;
}

function RoomMeshes({ room }: { room: RoomBatch }) {
  return (
    <>
      {room.batches.map((b) => (
        <mesh
          key={b.mat + b.castShadow}
          geometry={b.geometry}
          material={getMaterial(b.mat)}
          castShadow={b.castShadow}
          receiveShadow
          renderOrder={b.mat === 'glass' ? 3 : 0}
        />
      ))}
      <Flames positions={room.flames} />
    </>
  );
}

/** Which rooms are drawn given the player's current room (simple portal culling). */
function useVisibleRooms(): Set<RoomId> {
  const current = useGame((s) => s.currentRoom) as RoomId;
  const screen = useGame((s) => s.screen);
  const region = useRegion((s) => s.current);
  return useMemo(() => {
    if (screen === 'menu' || screen === 'loading') return new Set(ROOMS.map((r) => r.id));
    // Elsewhere: keep only what a portal back into the Sanctum can show.
    if (region !== 'sanctum') return new Set<RoomId>(['portal', 'corridor']);
    const room = ROOMS.find((r) => r.id === current);
    const set = new Set<RoomId>([current]);
    room?.visibleFrom.forEach((id) => set.add(id));
    return set;
  }, [current, screen, region]);
}

/** The complete Sanctum Sanctorum region: geometry, props, lights, atmosphere. */
export default function Sanctum() {
  const rooms = useSanctumGeometry();
  const visible = useVisibleRooms();
  const shelves = useMemo(() => PROPS.filter((p) => p.type === 'bookshelf'), []);
  const region = useRegion((s) => s.current);
  const screen = useGame((s) => s.screen);
  useRegionLifecycle('sanctum');

  return (
    <group name="region-sanctum" visible={region === 'sanctum' || screen === 'menu' || screen === 'loading'}>
      {rooms.map((r) => (
        <group key={r.id} visible={visible.has(r.id)}>
          <RoomMeshes room={r} />
          <RoomLights lights={LIGHTS.filter((l) => l.room === r.id)} active={visible.has(r.id)} />
        </group>
      ))}
      <group visible={visible.has('library')}>
        <Books shelves={shelves} />
      </group>
      {PROPS.map((p) => {
        const show = visible.has(p.room);
        switch (p.type) {
          case 'orrery':
            return <group key={p.id} visible={show}><Orrery prop={p} /></group>;
          case 'floatingBooks':
            return <group key={p.id} visible={show}><FloatingBooks prop={p} /></group>;
          case 'portalRing':
            return <group key={p.id} visible={show}><PortalRing prop={p} /></group>;
          case 'trainingDummy':
            return <group key={p.id} visible={show}><TrainingDummy prop={p} /></group>;
          case 'relicCase':
            return <group key={p.id} visible={show}><RelicItem prop={p} /></group>;
          case 'cloakStand':
            return <group key={p.id} visible={show}><Cloak prop={p} /></group>;
          default:
            return null;
        }
      })}
      <FloorSeal position={[0, 0.02, 6]} radius={4.2} speed={0.03} opacity={0.35} />
      <FloorSeal position={[0, 0.32, -31]} radius={3.8} speed={-0.08} opacity={0.6} variant={1} />
      <FloorSeal position={[21, 0.045, 9]} radius={3.0} speed={0.05} opacity={0.4} />
      <Atmosphere visible={visible} />
      <SanctumExtras />
    </group>
  );
}
