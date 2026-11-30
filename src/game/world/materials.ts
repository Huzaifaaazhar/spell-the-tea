import * as THREE from 'three';
import type { Surface } from '../../data/sanctumLayout';
import {
  damaskTexture,
  mandalaTexture,
  marbleTexture,
  paintingTexture,
  panelTexture,
  parquetTexture,
  plankTexture,
  plasterTexture,
  rugTexture,
  skyTexture,
  stainedGlassTexture,
  stoneTexture,
} from './textures';

export type MaterialKey =
  | `surface:${Surface}`
  | 'gold'
  | 'brass'
  | 'giltPaint'
  | 'iron'
  | 'stone'
  | 'stoneLight'
  | 'darkWood'
  | 'wood'
  | 'lightWood'
  | 'wine'
  | 'navy'
  | 'leather'
  | 'parchment'
  | 'wax'
  | 'glass'
  | 'ember'
  | 'rune'
  | 'sky'
  | 'cushion'
  | 'straw'
  | 'trimDark'
  | `rug:${number}`
  | `painting:${number}`
  | `stained:${number}`
  | 'seal';

const cache = new Map<string, THREE.Material>();

function std(params: THREE.MeshStandardMaterialParameters) {
  return new THREE.MeshStandardMaterial(params);
}

function create(key: MaterialKey): THREE.Material {
  if (key.startsWith('surface:')) {
    const s = key.slice(8) as Surface;
    switch (s) {
      case 'marble':
        return std({ map: marbleTexture(), roughness: 0.22, metalness: 0.05 });
      case 'parquet':
        return std({ map: parquetTexture(), roughness: 0.55 });
      case 'wood':
        return std({ map: plankTexture(), roughness: 0.65 });
      case 'damask':
        return std({ map: damaskTexture(), roughness: 0.85 });
      case 'panel':
        return std({ map: panelTexture(), roughness: 0.6 });
      case 'plaster':
        return std({ map: plasterTexture(), roughness: 0.95 });
      case 'stone':
        return std({ map: stoneTexture(false), roughness: 0.8 });
      case 'darkStone':
        return std({ map: stoneTexture(true), roughness: 0.75 });
    }
  }
  if (key.startsWith('rug:')) {
    return std({ map: rugTexture(Number(key.slice(4))), roughness: 1 });
  }
  if (key.startsWith('painting:')) {
    return std({ map: paintingTexture(Number(key.slice(9))), roughness: 0.7 });
  }
  if (key.startsWith('stained:')) {
    const t = stainedGlassTexture(Number(key.slice(8)));
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, color: new THREE.Color(1.6, 1.4, 1.2), toneMapped: true });
  }
  switch (key) {
    case 'gold':
      return std({ color: '#d8b46a', metalness: 0.85, roughness: 0.32 });
    case 'giltPaint':
      return std({ color: '#b48a46', metalness: 0.35, roughness: 0.55 });
    case 'brass':
      return std({ color: '#a7793a', metalness: 0.8, roughness: 0.42 });
    case 'iron':
      return std({ color: '#2c2a33', metalness: 0.7, roughness: 0.5 });
    case 'stone':
      return std({ map: stoneTexture(false), color: '#c9bfd8', roughness: 0.75 });
    case 'stoneLight':
      return std({ color: '#cfc3ad', roughness: 0.55 });
    case 'darkWood':
      return std({ color: '#3b2216', roughness: 0.55 });
    case 'wood':
      return std({ color: '#6b4128', roughness: 0.6 });
    case 'lightWood':
      return std({ color: '#a3713f', roughness: 0.65 });
    case 'wine':
      return std({ color: '#6e1f2e', roughness: 0.8 });
    case 'navy':
      return std({ color: '#22305a', roughness: 0.8 });
    case 'leather':
      return std({ color: '#5a3520', roughness: 0.7 });
    case 'parchment':
      return std({ color: '#efdfbd', roughness: 0.9 });
    case 'wax':
      return std({ color: '#f1e4c8', roughness: 0.6, emissive: '#3a2410', emissiveIntensity: 0.4 });
    case 'glass':
      return new THREE.MeshPhysicalMaterial({
        color: '#bcd8ff',
        roughness: 0.05,
        metalness: 0,
        transmission: 0,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
      });
    case 'ember':
      return new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.6, 0.4), toneMapped: false });
    case 'rune':
      return new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.3, 0.3), toneMapped: false });
    case 'sky':
      return new THREE.MeshBasicMaterial({ map: skyTexture() });
    case 'cushion':
      return std({ color: '#8a2c3a', roughness: 0.9 });
    case 'straw':
      return std({ color: '#b38a4e', roughness: 1 });
    case 'trimDark':
      return std({ color: '#24140c', roughness: 0.5 });
    case 'seal':
      return new THREE.MeshBasicMaterial({
        map: mandalaTexture(0),
        color: new THREE.Color(1.6, 0.75, 0.25),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
  }
  return std({ color: '#ff00ff' });
}

export function getMaterial(key: MaterialKey): THREE.Material {
  let m = cache.get(key);
  if (!m) {
    m = create(key);
    cache.set(key, m);
  }
  return m;
}

export function disposeMaterials() {
  for (const m of cache.values()) m.dispose();
  cache.clear();
}
