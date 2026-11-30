import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useCinematic } from './cinematicStore';
import { cameraDirector, directCamera, releaseCamera } from '../camera/cameraDirector';
import { useDialogue } from '../dialogue/dialogueStore';
import { npcRuntime } from '../npc/NPCLayer';
import { playerState } from '../player/playerState';

const pos = new THREE.Vector3();
const look = new THREE.Vector3();
const head = new THREE.Vector3();
const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * Drives the camera for cinematics (shot interpolation, timed calls) and
 * frames conversations over the shoulder, looking at whoever is speaking.
 */
export function StoryDirector() {
  const fired = useRef<{ id: string | null; startedAt: number; done: Set<number>; shot: number }>({ id: null, startedAt: 0, done: new Set(), shot: -1 });
  const dlgFrame = useRef(false);

  useFrame(() => {
    const cin = useCinematic.getState();
    const c = cin.current;
    if (c) {
      const f = fired.current;
      if (f.id !== c.id || f.startedAt !== cin.startedAt) {
        fired.current = { id: c.id, startedAt: cin.startedAt, done: new Set(), shot: -1 };
      }
      const t = (performance.now() - cin.startedAt) / 1000;
      (c.calls ?? []).forEach((call, i) => {
        if (call.at <= t && !fired.current.done.has(i)) {
          fired.current.done.add(i);
          call.fn();
        }
      });
      let acc = 0;
      let idx = c.shots.length - 1;
      for (let i = 0; i < c.shots.length; i++) {
        if (t < acc + c.shots[i].dur) {
          idx = i;
          break;
        }
        acc += c.shots[i].dur;
      }
      const total = c.shots.reduce((s, x) => s + x.dur, 0);
      if (t >= total) {
        releaseCamera();
        cameraDirector.rate = 3;
        cin.finish();
        return;
      }
      const shot = c.shots[idx];
      const k = ease(THREE.MathUtils.clamp((t - acc) / shot.dur, 0, 1));
      pos.lerpVectors(shot.from, shot.to, k);
      look.lerpVectors(shot.lookFrom, shot.lookTo, k);
      if (fired.current.shot !== idx) {
        // First shot blends in from the player's view; later shots cut or blend quickly.
        cameraDirector.rate = idx === 0 ? 2.5 : 6;
        if (idx > 0 && shot.cut) cameraDirector.cut = true;
        fired.current.shot = idx;
      }
      directCamera(pos, look, shot.fov ?? 55);
      return;
    }

    const dlg = useDialogue.getState();
    if (dlg.script) {
      const npc = npcRuntime.get(dlg.script.npc);
      if (npc) {
        npc.head(head);
        dir.copy(head).sub(playerState.eye).setY(0);
        const d = dir.length();
        if (d > 1e-3) dir.divideScalar(d);
        right.set(-dir.z, 0, dir.x);
        const line = dlg.script.nodes[dlg.nodeId]?.lines[dlg.line];
        const strangeTalking = line?.speaker === 'strange';
        // Over the shoulder; nudge toward the listener when Strange speaks.
        pos.copy(playerState.eye).addScaledVector(right, strangeTalking ? 0.55 : 0.4).addScaledVector(dir, strangeTalking ? -0.5 : -0.2);
        pos.y = Math.max(playerState.eye.y - 0.05, head.y - 0.04);
        // Aim a little below the face so it sits above the dialogue panel.
        look.copy(head).addScaledVector(right, strangeTalking ? 0.25 : 0).setY(head.y - 0.22);
        cameraDirector.rate = 4;
        directCamera(pos, look, strangeTalking ? 46 : 40);
        dlgFrame.current = true;
        return;
      }
    }
    if (dlgFrame.current || cameraDirector.active) {
      dlgFrame.current = false;
      cameraDirector.rate = 3;
      releaseCamera();
    }
  }, -6);

  return null;
}
