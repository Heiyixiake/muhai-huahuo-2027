import {
  CatmullRomCurve3, DoubleSide, LatheGeometry, Matrix4, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { frameUpdates, randomRange, state } from '../config.js';
import { textures } from '../core/assets.js';
import { audio } from '../core/audio.js';
import { canvasTexture } from './canvas-textures.js';
import {
  addCollision, addInteraction, box, cylinder, glow, group, materials, mergeStaticMeshes,
  mesh, placeModel, plane, rod, shadow, sphere, standard, terrainHeight, torus, warmLight,
} from './primitives.js';

export const DEFAULT_GREETING = '新年的第一束烟花，想和你一起看。\n\n愿你在 2027 年，常有拥抱，常有惊喜，去想去的地方，见想见的人。';

// 大小相框共用这个接口，UI 只负责选择文件，不负责操作 Three.js 细节。
export const photoFrames = {};
export const musicPosition = new Vector3();

export function paintCard(context, width, height, red = false) {
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, red ? '#681129' : '#332e60');
  gradient.addColorStop(0.68, red ? '#b73143' : '#fe916a');
  gradient.addColorStop(1, red ? '#681129' : '#343b5a');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  if (red) {
    const pixels = context.getImageData(0, 0, width, height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const noise = (Math.random() - 0.5) * 18;
      for (let channel = 0; channel < 3; channel++) pixels.data[i + channel] += noise;
    }
    context.putImageData(pixels, 0, 0);
  }
  context.strokeStyle = context.fillStyle = '#ffda95';
  context.lineWidth = width * 0.007;
  if (red) {
    context.strokeRect(width * 0.047, height * 0.034, width * 0.906, height * 0.932);
    context.lineWidth = 1.5;
    context.strokeRect(width * 0.065, height * 0.048, width * 0.87, height * 0.904);
  }
  for (const [x, y, radius] of [[0.36, 0.28, 0.24], [0.68, 0.37, 0.186], [0.69, 0.16, 0.11]]) {
    for (let i = 0; i < 36; i++) {
      const angle = i * Math.PI / 18;
      const length = radius * width * randomRange(0.64, 1);
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      context.lineWidth = width * 0.003;
      context.beginPath();
      context.moveTo(x * width + length * 0.19 * dx, y * height + length * 0.19 * dy);
      context.quadraticCurveTo(
        x * width + length * 0.88 * dx, y * height + length * 0.88 * dy,
        x * width + length * dx, y * height + length * dy + length * 0.14,
      );
      context.stroke();
      context.beginPath();
      context.arc(x * width + length * dx, y * height + length * dy + length * 0.14, 2, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.textAlign = 'center';
  context.font = `italic ${width * 0.246}px Georgia`;
  context.fillText('2027', width * 0.5, height * 0.71);
  context.font = `${width * 0.042}px Georgia`;
  context.fillText('H A P P Y   N E W   Y E A R', width * 0.5, height * 0.818);
}

function addFrameBorder(parent, width, height, thickness, radius, material, depth = 0.008) {
  for (const side of [-1, 1]) {
    box(parent, material, thickness, height, radius, side * (width - thickness) / 2, 0, 0, depth);
    box(parent, material, width - 2 * thickness + 0.001, thickness, radius, 0, side * (height - thickness) / 2, 0, depth);
  }
}

function createPhotoSurface(parent, width, height, id, title, range) {
  const image = plane(parent, new MeshBasicMaterial({ side: DoubleSide, color: 16777215 }), width, height, 0, 0, 0.006);
  image.visible = false;
  box(parent, new MeshBasicMaterial({
    colorWrite: false, depthWrite: false, transparent: true,
  }), width + 0.09, height + 0.09, 0.09);
  addInteraction(parent, id, title, range);
  return {
    image,
    w: width,
    h: height,
    show(texture) {
      const material = image.material;
      material.map?.dispose();
      material.map = texture;
      material.needsUpdate = true;
      image.visible = !!texture;
    },
  };
}

function createLargeFrame(parent) {
  const x = -0.42;
  const root = group(parent, x, terrainHeight(x, 0), 0);
  const frame = group(root, 0, 1.54, 0);
  frame.rotation.z = 0.156;
  const width = 2.19;
  const height = 2.87;
  const border = 0.185;
  box(root, materials.frame, 2.66, 0.074, 0.57, 0, 0.028, 0, 0.028);
  box(root, materials.gold, 2.61, 0.016, 0.55, 0, 0.072, 0, 0.005);
  shadow(root, 0, 0.032, 0, 3.8, 1.4);
  addFrameBorder(frame, width, height, border, 0.165, materials.frame, 0.023);
  for (const side of [1, -1]) {
    for (const inset of [0.023, border - 0.028]) {
      // 正反两面各有金色描边和细灯线，z 偏移与原版一致。
      const trimLayer = group(frame, 0, 0, side * 0.084);
      addFrameBorder(trimLayer, width - inset * 2, height - inset * 2, 0.028, 0.009, materials.paleGold);
      const glowLayer = group(frame, 0, 0, side * 0.092);
      addFrameBorder(glowLayer, width - inset * 2 - 0.01, height - inset * 2 - 0.01, 0.016, 0.012, materials.accentGlow, 0.004);
    }
  }
  for (const side of [-1, 1]) {
    rod(root, materials.paleGold, [side * 0.86, 0.06, -0.19], [side * 0.9, 0.32, -0.025], 0.039);
  }
  mergeStaticMeshes(frame);
  photoFrames.big = createPhotoSurface(frame, width - 2 * border + 0.02, height - 2 * border + 0.02, 'big', '海边相框', 8.5);
  addCollision(x, 0, 2.49, 0.45);
  warmLight(parent, x, 0.79, 0.33, 16722022, 2.47, 3.4);
  warmLight(parent, x, 1.67, 0.58, 16728695, 1.62, 3.2);
  frameUpdates.push(() => {
    materials.glow.color.set(16758364).multiplyScalar(0.58 + state.lights * 3.5);
    materials.accentGlow.color.set(16750008).multiplyScalar(1.3 + state.lights * 3.2);
    materials.frame.emissiveIntensity = 0.055 + 0.31 * state.lights;
  });
}

function createCandle(parent, x, z, radius) {
  const y = terrainHeight(x, z);
  const root = group(parent, x, y, z);
  sphere(root, materials.glow, radius, 0, radius * 0.92, 0, 28);
  const wax = standard(16762518, 0.56, 0, { emissive: 16747293, emissiveIntensity: 1.15 });
  for (let i = 0; i < 18; i++) {
    torus(root, wax, radius, 0.002, 0, radius * 0.92, 0).rotation.set(0, i * Math.PI / 18, 0);
  }
  mergeStaticMeshes(root);
  shadow(root, 0, 0.012, 0, radius * 3, radius * 3);
  glow(root, 0, radius, 0, 16745515, radius * 6, 0.32);
}

export function createLantern(parent, x, z, size) {
  const y = terrainHeight(x, z);
  placeModel(parent, 'wooden_lantern_01', size, x, y, z, 0.32).traverse((object) => {
    if (object.isMesh && /glass/i.test(object.material.name)) {
      object.material = new MeshStandardMaterial({
        transparent: true, opacity: 0.15, roughness: 0.1,
        depthWrite: false, color: 16764555,
      });
    }
  });
  const light = group(parent, x, y, z);
  light.scale.setScalar(size);
  cylinder(light, materials.ivory, 0.084, 0.084, 0.35, 0, 0.229, 0);
  sphere(light, materials.glow, 0.043, 0, 0.44, 0).scale.y = 2.25;
  glow(light, 0, 0.41, 0.12, 16748839, 1.29, 1);
  shadow(light, 0, 0.018, 0, 0.94, 0.94);
}

function createSeating(parent) {
  placeModel(parent, 'modern_arm_chair_01', 1.09, -2.63, 0.414, 0.37, 0.5).traverse((object) => {
    if (object.isMesh && /pillow/i.test(object.material.name)) {
      object.material = object.material.clone();
      object.material.map = null;
      object.material.color.set(15373721);
      object.material.roughness = 0.77;
      object.material.metalness = 0;
    }
  });
  shadow(parent, -2.63, 0.453, 0.37, 1.63, 1.67);
  addCollision(-2.63, 0.37, 0.85, 0.93, 0.5);
  createCandle(parent, -3.26, 1, 0.21);
  createCandle(parent, -1.306, 1.084, 0.109);
  createCandle(parent, 1.124, 1.064, 0.13);
  createCandle(parent, 3.24, 0.27, 0.17);
  warmLight(parent, -3.28, 0.79, 1.09, 16741942, 2.38, 2.8);
  warmLight(parent, 1.02, 0.72, 0.84, 16745781, 1.86, 2.2);
  createLantern(parent, -2.003, 1.028, 0.51);
  createLantern(parent, 2.86, 0.95, 0.64);
  createLantern(parent, 3.19, 1.02, 0.41);
  warmLight(parent, 2.84, 0.89, 1.13, 16746019, 2.6, 2.65);
}

function createTablecloth(parent) {
  const linen = textures.rough_linen;
  linen.repeat.set(7, 1.2);
  const clothMaterial = standard(16770252, 0.93, 0, {
    map: linen, bumpMap: linen, bumpScale: 0.004, side: DoubleSide,
  });
  const topLinen = linen.clone();
  topLinen.repeat.set(2, 2);
  topLinen.needsUpdate = true;
  cylinder(parent, standard(16770252, 0.89, 0, {
    map: topLinen, bumpMap: topLinen, bumpScale: 0.003,
  }), 0.891, 0.89, 0.04, 0, -0.02, 0, 96);

  const segments = 264;
  const geometry = new PlaneGeometry(1, 1, segments, 20);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const angle = Math.PI * 2 * (positions.getX(i) + 0.5);
    const drop = 0.5 - positions.getY(i);
    const radius = 0.887 + 0.048 * Math.sqrt(drop) + drop * (
      0.043 * Math.sin(24 * angle + 0.8 * Math.cos(9 * angle) + drop)
      + 0.018 * Math.sin(47 * angle) + 0.032 * Math.cos(12 * angle) + 0.021 * Math.sin(7 * angle)
    );
    const y = -0.71 * drop + drop ** 2 * (0.055 * Math.cos(8 * angle) + 0.026 * Math.cos(22 * angle)) - 0.002;
    positions.setXYZ(i, radius * Math.sin(angle), y, radius * Math.cos(angle));
  }
  geometry.computeVertexNormals();
  mesh(parent, geometry, clothMaterial);
  for (const row of [18, 19]) {
    const points = [];
    for (let i = 0; i <= segments; i++) {
      points.push(new Vector3().fromBufferAttribute(positions, row * (segments + 1) + i).multiplyScalar(1.002));
    }
    mesh(parent, new TubeGeometry(new CatmullRomCurve3(points), segments, row === 19 ? 0.006 : 0.002, 5), materials.gold);
  }
  cylinder(parent, materials.darkWood, 0.09, 0.19, 0.82, 0, -0.426, 0);
}

function createSmallFrame(parent) {
  const root = placeModel(parent, 'portrait', 0.689, 0.197, 0, -0.192, -Math.PI / 2 - 0.22);
  root.name = 'portrait';
  addInteraction(root, 'small', '桌上相框', 6.55);
  root.traverse((object) => {
    if (!object.isMesh) return;
    if (object.material.name.includes('glass')) {
      object.material = new MeshPhysicalMaterial({
        transparent: true, opacity: 0.083, color: 16775920,
        roughness: 0.135, metalness: 0.12, clearcoat: 0.9,
        depthWrite: false, side: DoubleSide,
      });
    }
    if (!object.material.name.includes('artwork')) return;
    const geometry = object.geometry;
    const uv = geometry.attributes.uv;
    const position = geometry.attributes.position;
    const point = new Vector3();
    root.updateWorldMatrix(true, true);
    const relative = new Matrix4().copy(root.matrixWorld).invert().multiply(object.matrixWorld);
    for (let i = 0; i < uv.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(relative);
      uv.setXY(i, Math.min(1, Math.max(0, (0.251 - point.z) / 0.507)), Math.min(1, Math.max(0, (point.y - 0.147) / 0.693)));
    }
    uv.needsUpdate = true;
    const defaultTexture = canvasTexture(768, 1048, paintCard);
    object.material = new MeshStandardMaterial({
      map: defaultTexture, roughness: 0.84,
      emissive: 16777215, emissiveMap: defaultTexture, emissiveIntensity: 0.22,
    });
    const image = { material: object.material, visible: false };
    photoFrames.small = {
      image,
      w: 0.507,
      h: 0.693,
      show(texture) {
        if (image.visible) image.material.map.dispose();
        image.visible = !!texture;
        image.material.map = image.material.emissiveMap = texture || defaultTexture;
        image.material.needsUpdate = true;
      },
    };
  });
  shadow(parent, 0.2, 0.003, -0.15, 0.76, 0.39);
}

function createCard(parent) {
  const root = group(parent, -0.136, 0.182, 0.347);
  root.rotation.set(-0.24, -0.26, 0, 'YXZ');
  box(root, materials.darkMetal, 0.29, 0.367, 0.003, 0, 0, 0.005, 0.001);
  const letter = placeModel(parent, 'letter', 0.354, -0.185, 0.012, 0.432, 0.21);
  letter.rotation.x = -Math.PI / 2;
  letter.position.z = 0.56;
  box(root, materials.ivory, 0.281, 0.36, 0.004, 0, 0, 0.008);
  const hinge = group(root, -0.145, 0, 0.013);
  box(hinge, materials.darkMetal, 0.29, 0.367, 0.005, 0.145, 0, 0);
  plane(hinge, new MeshStandardMaterial({
    map: canvasTexture(1024, 1360, (context, width, height) => paintCard(context, width, height, true)),
    bumpMap: textures.rough_linen,
    bumpScale: 0.0012,
    roughness: 0.81,
    metalness: 0.085,
  }), 0.29, 0.367, 0.145, 0, 0.003);
  plane(hinge, materials.ivory, 0.283, 0.36, 0.145, 0, -0.003).rotation.y = Math.PI;
  box(root, materials.ivory, 0.284, 0.36, 0.002, 0, 0, 0.002);
  for (let i = 0; i < 5; i++) {
    box(root, materials.trim, 0.284 - i * 0.0002, 0.362, 0.0005, 0, 0, 0.006 + i * 0.001);
  }
  const foil = standard(16767622, 0.29, 0.69);
  for (const x of [0.014, 0.276]) box(hinge, foil, 0.0014, 0.342, 0.0007, x, 0, 0.0036);
  for (const y of [-0.171, 0.171]) box(hinge, foil, 0.263, 0.0014, 0.0007, 0.145, y, 0.0036);
  for (let i = 0; i < 3; i++) {
    rod(root, materials.darkMetal, [-0.144 + i * 0.002, -0.182, 0], [-0.144 + i * 0.002, 0.182, 0], 0.0018);
  }
  addInteraction(root, 'card', '新年贺卡', 5.6);
  frameUpdates.push((time, delta) => {
    hinge.rotation.y += ((state.card ? -2.54 : 0) - hinge.rotation.y) * (1 - Math.exp(-delta * 6));
  });
  shadow(parent, -0.14, 0.003, 0.36, 0.44, 0.19);
}

function createMusicBox(parent) {
  const root = group(parent, 0.429, 0, 0.312);
  const carousel = placeModel(root, 'merry', 0.374, 0, 0.001, 0, 0.45);
  carousel.traverse((object) => {
    if (!object.isMesh) return;
    const material = object.material;
    material.roughness = Math.max(0.31, material.roughness * 0.79);
    material.metalness = Math.min(0.75, material.metalness + 0.11);
    if (['Material_47', 'Material_52', 'Material_44'].includes(material.name)) {
      material.color.set(material.name === 'Material_47' ? 10361146 : 5444388);
      material.metalness = 0.25;
      material.roughness = 0.31;
    } else if (['Material_48', 'Material_50', 'Material_53', 'Material_51'].includes(material.name)) {
      material.color.set(16761459);
      material.metalness = 0.67;
      material.roughness = 0.29;
      material.emissive.set(5449475);
      material.emissiveIntensity = 0.26;
    } else {
      material.metalness = 0.3;
      material.roughness = 0.42;
    }
    if (material.map) {
      material.map.anisotropy = 4;
      material.emissive.set(16767661);
      material.emissiveMap = material.map;
      material.emissiveIntensity = 0.12;
    }
  });
  carousel.scale.y *= 1.12;
  carousel.scale.x *= 0.91;
  carousel.scale.z *= 0.91;
  cylinder(root, new MeshBasicMaterial({
    transparent: true, depthWrite: false, colorWrite: false,
  }), 0.19, 0.218, 0.34, 0, 0.183, 0);
  root.name = 'music';
  addInteraction(root, 'music', '旋转木马音乐盒', 6.65);
  root.getWorldPosition(musicPosition);
  frameUpdates.push((time, delta) => {
    if (audio.playing) carousel.rotation.y += delta * 0.55;
  });
  shadow(parent, 0.429, 0.003, 0.312, 0.71, 0.71);
}

function createFruit(parent) {
  const root = group(parent, -0.416, 0.01, -0.117);
  cylinder(root, materials.gold, 0.102, 0.157, 0.062, 0, 0.031, 0);
  const profile = [[0, 0.067], [0.17, 0.067], [0.251, 0.119], [0.25, 0.125], [0.151, 0.08], [0, 0.08]]
    .map(([x, y]) => new Vector2(x, y));
  mesh(root, new LatheGeometry(profile, 48), materials.trim);
  torus(root, materials.gold, 0.25, 0.005, 0, 0.125, 0);
  placeModel(root, 'bananas', 0.245, -0.057, 0.079, -0.058, 1.27);
  for (let i = 0; i < 3; i++) {
    placeModel(root, 'food_apple_01', 0.115, 0.127 - i * 0.107, 0.082, i === 0 ? -0.043 : 0.104, randomRange(0, 6));
  }
  const grapes = standard(5837622, 0.29);
  for (let i = 0; i < 38; i++) {
    sphere(root, grapes, 0.025, 0.121 + randomRange(-0.05, 0.05), 0.153 + randomRange(-0.06, 0.049), 0.105 + randomRange(-0.065, 0.076), 9);
  }
  mergeStaticMeshes(root);
  shadow(parent, -0.41, 0.004, -0.1, 0.71, 0.61);
}

function createTable(parent) {
  const root = group(parent, 2.025, 1.29, 0.04);
  createTablecloth(root);
  createSmallFrame(root);
  createFruit(root);
  createCard(root);
  createMusicBox(root);
  for (let i = 0; i < 3; i++) {
    const x = -0.068 + i * 0.105;
    const z = -0.54 + i * 0.044;
    const height = 0.19 + i * 0.068;
    cylinder(root, materials.ivory, 0.046, 0.049, height, x, height / 2, z);
    sphere(root, materials.glow, 0.014, x, height + 0.024, z).scale.y = 2.2;
    glow(root, x, height + 0.02, z, 16750118, 0.32, 0.76);
  }
  warmLight(parent, 1.92, 1.9, 0.81, 16761733, 0.77, 2.32);
  warmLight(parent, 2, 1.69, -0.45, 16751154, 0.44, 1.53);
  shadow(parent, 2.025, 0.455, 0.04, 2.83, 2.55);
  addCollision(2.025, 0.04, 1.56, 1.57);
}

export function createForeground(parent) {
  createLargeFrame(parent);
  createSeating(parent);
  createTable(parent);
  return { photoFrames, musicPosition };
}
