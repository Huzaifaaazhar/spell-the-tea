import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Procedurally modelled, fully articulated sorcerer hand + forearm.
 *
 * Local frame (right hand): wrist at origin, fingers along -Z, palm faces -Y,
 * thumb on the -X side, forearm extends toward +Z (the elbow). The left hand
 * is the same rig mirrored with a negative X scale on its parent.
 */

export interface FingerRig {
  joints: [THREE.Group, THREE.Group, THREE.Group];
  /** Spread pivot (MCP yaw). */
  base: THREE.Group;
}

export interface HandRig {
  /** Root placed in view space by the animator. */
  root: THREE.Group;
  wrist: THREE.Group;
  fingers: FingerRig[]; // 0 thumb, 1 index, 2 middle, 3 ring, 4 pinky
  thumbBase: THREE.Group;
  /** Anchor in the palm for spell effects. */
  palmAnchor: THREE.Object3D;
  /** Fingertip anchors (index, for portals/pointing). */
  indexTip: THREE.Object3D;
  materials: THREE.Material[];
  geometries: THREE.BufferGeometry[];
}

export interface HandMaterials {
  skin: THREE.MeshPhysicalMaterial;
  nail: THREE.MeshStandardMaterial;
  leather: THREE.MeshStandardMaterial;
  leatherDark: THREE.MeshStandardMaterial;
  sleeve: THREE.MeshStandardMaterial;
  sleeveInner: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  rune: THREE.MeshBasicMaterial;
}

/** Hand materials render in the transparent pass at the very end (see FirstPersonHands). */
export function createHandMaterials(): HandMaterials {
  const viewmodel = { transparent: true, opacity: 1, depthWrite: true } as const;
  return {
    skin: new THREE.MeshPhysicalMaterial({
      color: '#e2a989',
      roughness: 0.52,
      metalness: 0,
      sheen: 0.6,
      sheenColor: new THREE.Color('#ff9a7a'),
      sheenRoughness: 0.6,
      clearcoat: 0.08,
      ...viewmodel,
    }),
    nail: new THREE.MeshStandardMaterial({ color: '#f2c9b8', roughness: 0.3, ...viewmodel }),
    leather: new THREE.MeshStandardMaterial({ color: '#7a4a2a', roughness: 0.62, ...viewmodel }),
    leatherDark: new THREE.MeshStandardMaterial({ color: '#4a2a18', roughness: 0.7, ...viewmodel }),
    sleeve: new THREE.MeshStandardMaterial({ color: '#2b3f86', roughness: 0.78, ...viewmodel }),
    sleeveInner: new THREE.MeshStandardMaterial({ color: '#1a2450', roughness: 0.85, ...viewmodel }),
    gold: new THREE.MeshStandardMaterial({ color: '#e0b860', metalness: 0.9, roughness: 0.28, ...viewmodel }),
    rune: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.3, 0.3), toneMapped: false, ...viewmodel }),
  };
}

const RENDER_ORDER = 1000;

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, rig: { geometries: THREE.BufferGeometry[] }) {
  rig.geometries.push(geo);
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = RENDER_ORDER;
  m.frustumCulled = false;
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/** Capsule segment lying along -Z from the joint origin. */
function segment(radius: number, length: number, mat: THREE.Material, rig: { geometries: THREE.BufferGeometry[] }, flatten = 0.88) {
  const geo = new THREE.CapsuleGeometry(radius, Math.max(0.001, length - radius * 1.2), 5, 12);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -length / 2);
  const m = mesh(geo, mat, rig);
  m.scale.set(1, flatten, 1);
  return m;
}

interface FingerSpec {
  base: [number, number, number];
  lengths: [number, number, number];
  radii: [number, number, number];
  baseYaw: number;
}

const FINGERS: FingerSpec[] = [
  // index, middle, ring, pinky  (thumb built separately)
  { base: [-0.029, 0.0, -0.088], lengths: [0.046, 0.027, 0.022], radii: [0.0098, 0.0089, 0.0081], baseYaw: 0.06 },
  { base: [-0.0095, 0.002, -0.092], lengths: [0.05, 0.031, 0.024], radii: [0.0102, 0.0092, 0.0083], baseYaw: 0.0 },
  { base: [0.0105, 0.001, -0.089], lengths: [0.047, 0.029, 0.023], radii: [0.0097, 0.0087, 0.008], baseYaw: -0.05 },
  { base: [0.0285, -0.002, -0.08], lengths: [0.037, 0.022, 0.02], radii: [0.0088, 0.008, 0.0074], baseYaw: -0.12 },
];

export function buildHandRig(mats: HandMaterials, options: { slingRing?: boolean } = {}): HandRig {
  const rig = { geometries: [] as THREE.BufferGeometry[] };
  const root = new THREE.Group();
  root.name = 'hand-root';

  // ---------------------------------------------------------------- forearm & sleeve
  const forearmGeo = new THREE.LatheGeometry(
    [
      [0.0, -0.01], [0.024, 0.0], [0.027, 0.04], [0.031, 0.12], [0.037, 0.22], [0.041, 0.3], [0.0, 0.31],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    20,
  );
  forearmGeo.rotateX(Math.PI / 2); // axis now +Z
  const forearm = mesh(forearmGeo, mats.skin, rig);
  forearm.scale.set(1.18, 0.86, 1);
  root.add(forearm);

  // Leather bracer wrapped around the wrist
  const bracerGeo = new THREE.CylinderGeometry(0.0335, 0.0295, 0.11, 20, 1, true);
  bracerGeo.rotateX(Math.PI / 2);
  const bracer = mesh(bracerGeo, mats.leather, rig);
  bracer.position.z = 0.085;
  bracer.scale.set(1.18, 0.9, 1);
  root.add(bracer);
  for (let i = 0; i < 4; i++) {
    const strapGeo = new THREE.TorusGeometry(0.0322 + i * 0.0012, 0.0038, 6, 24);
    const strap = mesh(strapGeo, mats.leatherDark, rig);
    strap.position.z = 0.04 + i * 0.026;
    strap.rotation.set(0.18 * (i % 2 ? 1 : -1), 0, 0);
    strap.scale.set(1.18, 0.9, 1);
    root.add(strap);
  }
  const bracerRim = mesh(new THREE.TorusGeometry(0.031, 0.0035, 6, 28), mats.gold, rig);
  bracerRim.position.z = 0.03;
  bracerRim.scale.set(1.18, 0.9, 1);
  root.add(bracerRim);
  // Small rune stud on the back of the bracer
  const stud = mesh(new THREE.TorusGeometry(0.008, 0.0018, 6, 18), mats.rune, rig);
  stud.position.set(0, 0.029, 0.09);
  stud.rotation.x = Math.PI / 2;
  root.add(stud);

  // Sleeve: layered tunic cuff
  const sleeveGeo = new THREE.CylinderGeometry(0.058, 0.046, 0.3, 22, 1, true);
  sleeveGeo.rotateX(Math.PI / 2);
  const sleeve = mesh(sleeveGeo, mats.sleeve, rig);
  sleeve.position.z = 0.29;
  sleeve.scale.set(1.12, 0.92, 1);
  root.add(sleeve);
  const innerGeo = new THREE.CylinderGeometry(0.047, 0.044, 0.05, 22, 1, true);
  innerGeo.rotateX(Math.PI / 2);
  const inner = mesh(innerGeo, mats.sleeveInner, rig);
  inner.position.z = 0.15;
  inner.scale.set(1.12, 0.92, 1);
  root.add(inner);
  const cuff = mesh(new THREE.TorusGeometry(0.047, 0.005, 8, 30), mats.gold, rig);
  cuff.position.z = 0.142;
  cuff.scale.set(1.12, 0.92, 1);
  root.add(cuff);
  // Outer overlay panel (the sorcerer's layered tunic)
  const overlayGeo = new THREE.CylinderGeometry(0.064, 0.056, 0.22, 22, 1, true, -Math.PI * 0.35, Math.PI * 0.7);
  overlayGeo.rotateX(Math.PI / 2);
  const overlay = mesh(overlayGeo, mats.leatherDark, rig);
  overlay.position.z = 0.36;
  overlay.scale.set(1.12, 0.94, 1);
  root.add(overlay);

  // ---------------------------------------------------------------- wrist & palm
  const wrist = new THREE.Group();
  wrist.name = 'wrist';
  root.add(wrist);

  const palmGeo = new RoundedBoxGeometry(0.084, 0.029, 0.094, 4, 0.013);
  palmGeo.translate(0, 0, -0.047);
  const palm = mesh(palmGeo, mats.skin, rig);
  wrist.add(palm);
  // Wrist joint blend
  const wristBall = mesh(new THREE.SphereGeometry(0.026, 16, 12), mats.skin, rig);
  wristBall.scale.set(1.25, 0.72, 0.9);
  wristBall.position.set(0, 0, -0.002);
  wrist.add(wristBall);
  // Palm pad and thenar (thumb muscle)
  const pad = mesh(new THREE.SphereGeometry(0.035, 16, 12), mats.skin, rig);
  pad.scale.set(1.15, 0.34, 1.15);
  pad.position.set(0.004, -0.008, -0.055);
  wrist.add(pad);
  const thenar = mesh(new THREE.SphereGeometry(0.024, 14, 10), mats.skin, rig);
  thenar.scale.set(0.9, 0.62, 1.4);
  thenar.position.set(-0.024, -0.008, -0.03);
  wrist.add(thenar);
  // Knuckle ridge on the back
  const ridge = mesh(new THREE.CapsuleGeometry(0.011, 0.055, 4, 10), mats.skin, rig);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.set(0, 0.004, -0.086);
  ridge.scale.set(1, 1, 0.8);
  wrist.add(ridge);

  const palmAnchor = new THREE.Object3D();
  palmAnchor.position.set(0, -0.04, -0.06);
  wrist.add(palmAnchor);

  // ---------------------------------------------------------------- fingers
  const fingers: FingerRig[] = [];
  let indexTip = new THREE.Object3D();
  FINGERS.forEach((spec, fi) => {
    const base = new THREE.Group();
    base.position.set(...spec.base);
    base.rotation.y = spec.baseYaw;
    wrist.add(base);
    const joints: THREE.Group[] = [];
    let parent: THREE.Object3D = base;
    for (let j = 0; j < 3; j++) {
      const joint = new THREE.Group();
      if (j > 0) joint.position.z = -spec.lengths[j - 1];
      parent.add(joint);
      joint.add(segment(spec.radii[j], spec.lengths[j] + spec.radii[j] * 0.6, mats.skin, rig));
      // Knuckle bulge
      const knuckle = mesh(new THREE.SphereGeometry(spec.radii[j] * 1.08, 12, 8), mats.skin, rig);
      knuckle.scale.set(1, 0.9, 1);
      joint.add(knuckle);
      joints.push(joint);
      parent = joint;
    }
    // Fingernail on the distal segment
    const nail = mesh(new RoundedBoxGeometry(spec.radii[2] * 1.5, 0.002, spec.lengths[2] * 0.55, 2, 0.001), mats.nail, rig);
    nail.position.set(0, spec.radii[2] * 0.78, -spec.lengths[2] * 0.62);
    joints[2].add(nail);
    if (fi === 0) {
      indexTip = new THREE.Object3D();
      indexTip.position.z = -spec.lengths[2] - 0.006;
      joints[2].add(indexTip);
    }
    fingers.push({ base, joints: joints as [THREE.Group, THREE.Group, THREE.Group] });
  });

  // ---------------------------------------------------------------- thumb
  const thumbBase = new THREE.Group();
  thumbBase.position.set(-0.03, -0.006, -0.018);
  thumbBase.rotation.order = 'YXZ';
  wrist.add(thumbBase);
  const thumbLengths = [0.042, 0.032, 0.026];
  const thumbRadii = [0.0135, 0.0108, 0.0095];
  const tJoints: THREE.Group[] = [];
  let tParent: THREE.Object3D = thumbBase;
  for (let j = 0; j < 3; j++) {
    const joint = new THREE.Group();
    if (j > 0) joint.position.z = -thumbLengths[j - 1];
    tParent.add(joint);
    joint.add(segment(thumbRadii[j], thumbLengths[j] + thumbRadii[j] * 0.5, mats.skin, rig, j === 0 ? 0.8 : 0.9));
    const k = mesh(new THREE.SphereGeometry(thumbRadii[j] * 1.05, 12, 8), mats.skin, rig);
    joint.add(k);
    tJoints.push(joint);
    tParent = joint;
  }
  const tNail = mesh(new RoundedBoxGeometry(thumbRadii[2] * 1.5, 0.002, 0.014, 2, 0.001), mats.nail, rig);
  tNail.position.set(0, thumbRadii[2] * 0.78, -0.016);
  tJoints[2].add(tNail);
  fingers.unshift({ base: thumbBase, joints: tJoints as [THREE.Group, THREE.Group, THREE.Group] });

  // ---------------------------------------------------------------- sling ring (two linked rings)
  if (options.slingRing) {
    const ring1 = mesh(new THREE.TorusGeometry(0.0118, 0.0028, 8, 24), mats.gold, rig);
    ring1.position.z = -0.018;
    fingers[1].joints[0].add(ring1);
    const ring2 = mesh(new THREE.TorusGeometry(0.0122, 0.0028, 8, 24), mats.gold, rig);
    ring2.position.z = -0.018;
    fingers[2].joints[0].add(ring2);
    const plate = mesh(new RoundedBoxGeometry(0.03, 0.004, 0.012, 2, 0.0015), mats.gold, rig);
    plate.position.set(0.0, 0.0125, -0.018);
    fingers[1].joints[0].add(plate);
    const gem = mesh(new THREE.SphereGeometry(0.0032, 10, 8), mats.rune, rig);
    gem.position.set(0.0, 0.0155, -0.018);
    fingers[1].joints[0].add(gem);
  }

  return {
    root,
    wrist,
    fingers,
    thumbBase,
    palmAnchor,
    indexTip,
    materials: Object.values(mats),
    geometries: rig.geometries,
  };
}

export function disposeHandRig(rig: HandRig) {
  for (const g of rig.geometries) g.dispose();
}
