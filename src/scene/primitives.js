import {
  AdditiveBlending, Box3, BoxGeometry, Color, CylinderGeometry,
  Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  PointLight, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { models } from '../core/assets.js';
import { frameUpdates, state } from '../config.js';
import { glowTexture, shadowTexture } from './canvas-textures.js';

export const collisionBoxes = [];
export const interactables = [];

export function add(parent, object, x = 0, y = 0, z = 0) {
  parent.add(object);
  object.position.set(x, y, z);
  return object;
}

export const group = (parent, ...position) => add(parent, new Group(), ...position);
export const standard = (color, roughness = 0.55, metalness = 0, extra = {}) =>
  new MeshStandardMaterial({ color, roughness, metalness, ...extra });
export const basic = (color, intensity = 1) =>
  new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity) });
export const mesh = (parent, geometry, material, ...position) =>
  add(parent, new Mesh(geometry, material), ...position);

export function box(parent, material, width, height, depth, x = 0, y = 0, z = 0, radius = 0) {
  const geometry = radius
    ? new RoundedBoxGeometry(width, height, depth, 2, radius)
    : new BoxGeometry(width, height, depth);
  return mesh(parent, geometry, material, x, y, z);
}

export function sphere(parent, material, radius, x, y, z, segments = 16) {
  return mesh(parent, new SphereGeometry(radius, segments, Math.ceil(segments * 0.7)), material, x, y, z);
}

export function cylinder(parent, material, top, bottom, height, x, y, z, segments = 24) {
  return mesh(parent, new CylinderGeometry(top, bottom, height, segments), material, x, y, z);
}

export function rod(parent, material, from, to, radius, endRadius = radius, segments = 8) {
  const start = new Vector3(...from);
  const end = new Vector3(...to);
  const result = cylinder(
    parent, material, radius, endRadius, end.distanceTo(start),
    ...start.clone().lerp(end, 0.5).toArray(), segments,
  );
  result.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), end.sub(start).normalize());
  return result;
}

export function torus(parent, material, radius, tube, x, y, z) {
  const result = mesh(parent, new TorusGeometry(radius, tube, 7, 48), material, x, y, z);
  result.rotation.x = Math.PI / 2;
  return result;
}

export function plane(parent, material, width, height, ...position) {
  return mesh(parent, new PlaneGeometry(width, height), material, ...position);
}

export function shadow(parent, x, y, z, width, depth, opacity = 0.9) {
  const result = plane(parent, new MeshBasicMaterial({
    map: shadowTexture,
    opacity,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }), width, depth, x, y, z);
  result.rotation.x = -Math.PI / 2;
  return result;
}

export function glow(parent, x, y, z, color, scale, opacity = 0.6) {
  const result = add(parent, new Sprite(new SpriteMaterial({
    map: glowTexture,
    color,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
  })), x, y, z);
  result.scale.setScalar(scale);
  return result;
}

export function warmLight(parent, x, y, z, color, intensity, distance) {
  const light = add(parent, new PointLight(color, intensity, distance, 1.68), x, y, z);
  frameUpdates.push((time) => {
    light.intensity = intensity * state.lights * (1 + 0.043 * Math.sin(time * 4 + x * 8));
  });
  return light;
}

// 原模型尺寸差异很大。统一按目标高度缩放，并把底部中心放到目标坐标。
export function placeModel(parent, name, height, x, y, z, yaw = 0) {
  const anchor = group(parent, x, y, z);
  const model = models[name].clone();
  const bounds = new Box3().setFromObject(model);
  const center = bounds.getCenter(new Vector3());
  model.position.set(-center.x, -bounds.min.y, -center.z);
  anchor.add(model);
  anchor.scale.setScalar(height / (bounds.max.y - bounds.min.y));
  anchor.rotation.y = yaw;
  return anchor;
}

// 合并同材质的静态网格，降低棕榈树、石子等重复物体的 draw call。
export function mergeStaticMeshes(root) {
  root.updateWorldMatrix(true, true);
  const inverseRoot = root.matrixWorld.clone().invert();
  const byMaterial = new Map();
  root.traverse((object) => {
    if (!object.isMesh || Array.isArray(object.material)) return;
    if (!byMaterial.has(object.material)) byMaterial.set(object.material, []);
    byMaterial.get(object.material).push(object);
  });

  for (const [material, objects] of byMaterial) {
    if (objects.length < 2) continue;
    const geometries = objects.map((object) => {
      const geometry = object.geometry.index
        ? object.geometry.toNonIndexed()
        : object.geometry.clone();
      geometry.applyMatrix4(object.matrixWorld.clone().premultiply(inverseRoot));
      object.removeFromParent();
      return geometry;
    });
    mesh(root, mergeGeometries(geometries), material);
  }
}

// 与原版一致的地形高度函数。单位是米，z 越小越靠近海面。
export function terrainHeight(x, z) {
  return 0.43
    + Math.min(1, Math.max(0, (z + 4) * 0.48)) * Math.min(1, Math.abs(z) * 1.4)
      * (0.013 * Math.sin(z * 6 + x * 1.2 + Math.sin(x * 3))
        + 0.006 * Math.cos(x * 8 - z * 3)
        + 0.004 * Math.sin(z * 15 + x * 7))
    + Math.min(0, z + 1) * 0.081
    + Math.sin(x * 0.83 + z) * 0.009
    + Math.sin(z * 2.3 - x * 0.7) * 0.006
    + Math.max(z - 10, 0) * (0.043 + 0.016 * Math.sin(x * 0.35) + 0.009 * Math.sin(z * 0.47));
}

export function addCollision(x, z, width, depth, angle = 0) {
  collisionBoxes.push({ x, z, w: width / 2, d: depth / 2, angle });
}

export function addInteraction(object, id, title, range = 3) {
  object.userData.hit = { id, title, range };
  interactables.push(object);
}

export const materials = {
  gold: standard(16235618, 0.26, 0.79),
  paleGold: standard(16621741, 0.32, 0.22),
  darkWood: standard(5580597, 0.32),
  ivory: standard(16770755),
  glow: basic(16759662, 5),
  darkMetal: standard(9311796, 0.37),
  trim: standard(16771004, 0.25, 0.14),
  frame: standard(15618427, 0.31, 0.31, {
    emissive: 16724588,
    emissiveIntensity: 0.34,
  }),
  accentGlow: basic(16755151, 6),
};
