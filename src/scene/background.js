import {
  AnimationMixer, DoubleSide, IcosahedronGeometry, PlaneGeometry, ShaderMaterial, Vector3,
} from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { frameUpdates, isCoarsePointer, phaseUniform, randomRange, pick, state } from '../config.js';
import { models, textures } from '../core/assets.js';
import { createLantern } from './foreground.js';
import {
  addCollision, glow, group, materials, mergeStaticMeshes, mesh, placeModel,
  rod, shadow, sphere, standard, cylinder, terrainHeight, warmLight,
} from './primitives.js';

function addPalm(parent, x, y, z, scale) {
  const palm = placeModel(parent, 'palm', 6.8 * scale, x, y - 0.19, z, randomRange(-Math.PI, Math.PI));
  palm.rotation.z = randomRange(-0.155, 0.155);
}

function addUmbrella(parent, ground, x, z) {
  placeModel(parent, 'umbrella', 2.39, x, terrainHeight(x, z) - 0.035, z, 0.33);
  for (const side of [-1, 1]) {
    const chairX = x + side * 0.78;
    const chairZ = z - 0.41;
    placeModel(parent, 'lounger', 0.96, chairX, terrainHeight(chairX, chairZ) - 0.03, chairZ, Math.PI + side * 0.21);
    shadow(ground, chairX, terrainHeight(chairX, chairZ) + 0.036, chairZ, 1.12, 2.44);
    addCollision(chairX, chairZ, 0.77, 1.94, side * 0.21);
  }
}

function createCoastline(parent) {
  const geometry = new PlaneGeometry(1, 1, 192, 1);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const angle = positions.getX(i) * 3.42;
    positions.setXYZ(i, 364 * Math.sin(angle), (positions.getY(i) + 0.5) * 103 - 0.18, -364 * Math.cos(angle));
  }
  const coastline = mesh(parent, geometry, new ShaderMaterial({
    uniforms: {
      walls: { value: textures.coastline },
      light: { value: textures.windows },
      phase: phaseUniform,
    },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */ `
uniform sampler2D walls,light;uniform vec3 phase;varying vec2 st;
void main(){
 vec4 wall=texture2D(walls,st);
 if(wall.a<.01)discard;
 vec3 face=wall.rgb*wall.rgb;
 vec3 lit=texture2D(light,st).rgb;lit*=mix(vec3(.70,.38,.18),vec3(.4,.57,.8),smoothstep(.07,.37,lit.b-lit.r));
 float haze=1.-smoothstep(.0,.5,st.y);
 vec3 day=face*.84+vec3(.049,.088,.13)*(.65+haze*.44);
 vec3 dusk=face*vec3(.28,.16,.20)+vec3(.073,.029,.043)*haze+lit*.93;
 vec3 night=face*.044+vec3(.004,.007,.018)+lit*1.21;
 gl_FragColor=vec4(day*phase.x+dusk*phase.y+night*phase.z,wall.a);
}`,
  }));
  coastline.renderOrder = -8;
}

function createYacht(parent, x, z, scale, direction) {
  const root = group(parent);
  placeModel(root, 'yacht', scale * 6.95, 0, -scale * 0.81, 0, (direction > 0 ? 1 : -1) * 1.31);
  frameUpdates.push((time) => {
    root.position.set((x + direction * time + 115 + 23000) % 230 - 115, 0.054 * Math.sin(time * 1.6 + x), z);
    root.rotation.z = 0.042 * Math.sin(time * 1.2 + x);
    root.rotation.y = 0.13 * Math.sin(time * 0.36 + x);
  });
}

function createGull(parent, index) {
  const root = group(parent);
  const model = cloneSkeleton(models.gull);
  root.add(model);
  model.traverse((object) => {
    if (object.isMesh && !object.isSkinnedMesh && object.geometry.attributes.position.count < 500) object.visible = false;
  });
  const mixer = new AnimationMixer(model);
  mixer.clipAction(models.gull.animations[0]).play();
  mixer.setTime(index * 0.39);
  model.updateMatrixWorld(true);
  let head;
  let tail;
  model.traverse((object) => {
    if (object.name.includes('Head')) head = object;
    if (object.name.includes('Tail')) tail = object;
  });
  const direction = head.getWorldPosition(new Vector3()).sub(tail.getWorldPosition(new Vector3()));
  const orientation = group(root);
  orientation.add(model);
  const modelYaw = Math.atan2(direction.z, direction.x);
  const path = (angle, target) => target.set(
    (31 + index * 2) * Math.sin(angle) - 9,
    7 + index * 1.27 + 1.06 * Math.sin(angle * 2 + index),
    -33 - (19 + index * 1.3) * Math.cos(angle) - index * 3,
  );
  const next = new Vector3();
  const delta = new Vector3();
  let angle = index * 0.21 - 0.31;
  let animationTime = index * 0.35;
  root.name = 'gull-flight';
  frameUpdates.push((time, step) => {
    path(angle, root.position);
    delta.copy(path(angle + 0.002, next)).sub(root.position);
    angle += step * (4.9 + index * 0.32) * 0.002 / delta.length();
    const yaw = -Math.atan2(delta.z, delta.x);
    const pitch = Math.atan2(delta.y, Math.hypot(delta.x, delta.z));
    root.rotation.set(0.13 + 0.055 * Math.sin(2 * angle), yaw, pitch, 'YZX');
    orientation.rotation.y = modelYaw;
    animationTime += step * (0.13 + 0.94 * (0.53 + 0.46 * Math.cos(time * 1.13 + index)));
    mixer.setTime(animationTime);
  });
}

function createDistantBackground(parent) {
  createCoastline(parent);
  createYacht(parent, -27, -45, 0.74, 0.66);
  createYacht(parent, 26, -76, 0.92, -0.62);
  createYacht(parent, -20, -119, 0.85, 0.43);
  createYacht(parent, 52, -51, 0.75, -0.27);
  for (let i = 0; i < 5; i++) createGull(parent, i);
}

function createNearBackground(parent) {
  textures.palm_bark.repeat.set(4, 1);
  models.palm.traverse((object) => {
    if (object.isMesh && object.material.name.includes('Leaf')) {
      object.material.alphaTest = 0.31;
      object.material.transparent = false;
      object.material.side = DoubleSide;
    }
  });

  for (const [x, z, scale] of [[-1.521, 0.78, 0.91], [0.72, 0.78, 0.91], [-3.6, -0.46, 1.14]]) {
    const plant = placeModel(parent, 'monstera', scale * 1.12, x, terrainHeight(x, z) - 0.009, z);
    plant.name = 'planter';
    plant.traverse((object) => {
      if (!object.isMesh) return;
      object.material.side = DoubleSide;
      if (object.name.includes('Stand')) {
        object.material = object.material.clone();
        object.material.color.set(14397308);
        object.material.metalness = 0.56;
        object.material.roughness = 0.31;
      }
    });
    addCollision(x, z, 0.42, 0.42);
    shadow(parent, x, terrainHeight(x, z) + 0.02, z, 0.61, 0.57);
  }

  const palms = group(parent);
  const fences = group(parent);
  const buildings = group(parent);
  for (let i = 0; i < 37; i++) {
    let x = randomRange(-42, 42);
    let z = randomRange(21, 37);
    if (i < 14) {
      x = (i % 2 ? 1 : -1) * randomRange(9, 22);
      z = randomRange(1, 15);
    }
    if (Math.abs(x) > 2.1 && !(z < 23 && Math.abs(x) < 9.6) && !(z < 9 && Math.abs(x) < 16)) {
      addPalm(palms, x, terrainHeight(x, z), z, randomRange(0.74, 1.65));
    }
  }

  for (const side of [-1, 1]) {
    placeModel(buildings, 'bungalow', 4.56, 5.97 * side, terrainHeight(5.97 * side, 18) - 0.26, 18, Math.PI + 0.17 * side);
    placeModel(buildings, 'tiki', 6.3, 14.3 * side, terrainHeight(14.3 * side, 20) - 0.14, 20, Math.PI + 0.2 * side);
    placeModel(buildings, 'bungalow', 4.46, 24 * side, terrainHeight(24 * side, 17) - 0.33, 17, Math.PI);
    placeModel(buildings, 'surf', 1.87, side * 5.92, terrainHeight(side * 5.92, 7.13) - 0.28, 7.13, Math.PI + side * 0.45).rotation.z = side * 0.19;
    addCollision(side * 5.92, 7.13, 0.57, 0.27);
  }
  placeModel(buildings, 'lifeguard', 3.88, -10.62, terrainHeight(-10.62, -0.21) - 0.17, -0.21, 1.9);
  for (const [x, z] of [[-4.8, 10.72], [4.9, 10.72], [-10.37, 5.86], [9.61, 3.87], [14.3, 0.12], [-16, 1.67]]) {
    addUmbrella(buildings, parent, x, z);
  }

  models.bungalow.traverse((object) => {
    if (object.isMesh && /glass/i.test(object.material.name)) {
      object.material.emissive.set(16756059);
      frameUpdates.push(() => { object.material.emissiveIntensity = state.lights * 1.24; });
    }
  });

  for (let i = -2; i < 2; i++) {
    const x = 6.4 * i + 2.79;
    const z = 9.34;
    if (i >= -1) addCollision(x, z, 0.16, 0.16);
    cylinder(fences, materials.darkWood, 0.053, 0.078, 3.85, x, 2.31, z);
    for (let segment = 0; segment < 15; segment++) {
      const start = segment / 15;
      const point = (t) => [x + t * 6.4, 4.14 - 0.88 * Math.sin(t * Math.PI), z];
      rod(fences, materials.darkWood, point(start), point(start + 1 / 15), 0.009);
      const [bulbX, bulbY, bulbZ] = point(start);
      rod(fences, materials.darkWood, [bulbX, bulbY, bulbZ], [bulbX, bulbY - 0.126, bulbZ], 0.014);
      sphere(fences, materials.glow, 0.055, bulbX, bulbY - 0.154, bulbZ, 8);
      if (i === 0 || i === -1) glow(parent, bulbX, bulbY - 0.154, bulbZ, 16757824, 0.64, 0.54);
    }
  }
  cylinder(fences, materials.darkWood, 0.053, 0.078, 3.85, 15.59, 2.31, 9.34);

  const shellCount = isCoarsePointer ? 6 : 12;
  for (let i = 0; i < shellCount; i++) {
    const x = randomRange(-7, 7);
    const z = randomRange(-3.7, 8);
    placeModel(parent, 'lambis_shell', randomRange(0.036, 0.07), x, terrainHeight(x, z) - 0.008, z, randomRange(0, 6));
  }

  const ropeMaterial = standard(15250550);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const x = side * (7.32 + Math.cos(i) * 0.15);
      const z = -3.5 + i * 2;
      cylinder(fences, materials.darkWood, 0.076, 0.11, 0.74, x, terrainHeight(x, z) + 0.29, z);
      if (i < 6) {
        for (let segment = 0; segment < 8; segment++) {
          const point = (t) => [
            side * (7.32 + 0.15 * Math.cos(i + t)),
            terrainHeight(x, z + t * 2) + 0.54 - 0.24 * Math.sin(Math.PI * t),
            z + t * 2,
          ];
          rod(fences, ropeMaterial, point(segment / 8), point((segment + 1) / 8), 0.026);
        }
      }
      if (i % 2 === 0) sphere(fences, materials.glow, 0.076, x, terrainHeight(x, z) + 0.71, z, 9);
    }
    createLantern(parent, side * 2.04, 8.32, 0.69);
    warmLight(parent, side * 2.04, 0.94, 8.27, 16749610, 2.71, 3.8);
  }

  const rocks = group(parent);
  const rockMaterials = [2115127, 2970679, 3561005, 1588794].map((color) => standard(color, 0.95));
  for (let i = 0; i < 230; i++) {
    const x = randomRange(-89, 89);
    const z = randomRange(33, 72);
    const radius = randomRange(2.3, 6.5);
    const y = terrainHeight(x, z) + radius * 0.24 + Math.cos(x * 0.09) * 1.4;
    const rock = mesh(rocks, new IcosahedronGeometry(radius, 2), pick(rockMaterials), x, y - 1.9, z + 8);
    rock.scale.set(1.48, randomRange(0.6, 1.34), 1.3);
    const positions = rock.geometry.attributes.position;
    const point = new Vector3();
    for (let j = 0; j < positions.count; j++) {
      point.fromBufferAttribute(positions, j);
      point.multiplyScalar(1 + 0.105 * Math.sin(point.x * 13) * Math.cos(point.y * 12));
      positions.setXYZ(j, point.x, point.y, point.z);
    }
    rock.geometry.computeVertexNormals();
  }
  mergeStaticMeshes(rocks);

  for (let i = 0; i < 20; i++) {
    const x = randomRange(-26, 26);
    const z = randomRange(31, 41);
    addPalm(palms, x, terrainHeight(x, z) - 0.22, z, randomRange(1.2, 2.4));
  }
  models.fern.traverse((object) => {
    if (object.isMesh) {
      object.material.side = DoubleSide;
      object.material.alphaTest = 0.31;
      object.material.transparent = false;
    }
  });
  for (let i = 0; i < 24; i++) {
    const x = (i % 2 ? 1 : -1) * (i < 12 ? randomRange(1.45, 2.62) : randomRange(8.1, 11));
    const z = i < 12 ? randomRange(12, 22) : randomRange(8.5, 16);
    placeModel(buildings, 'fern', randomRange(0.36, 0.62), x, terrainHeight(x, z) - 0.07, z, randomRange(0, 6));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      addPalm(palms, side * (i < 2 ? 2.86 : 8.99), terrainHeight(0, 15 + i * 2), 15 + i * 2, randomRange(1.05, 1.44));
    }
  }
  models.umbrella.traverse((object) => {
    if (object.isMesh && object.material.name === 'lambert3') {
      object.material.color.set(10895671);
      object.material.roughness = 0.89;
    }
  });
  for (let i = 0; i < 5; i++) {
    const z = 10.48 + 2.76 * i;
    placeModel(buildings, 'pier', 3.55, 0, terrainHeight(0, z) - 2.555, z);
  }
  for (let i = 0; i < 10; i++) {
    const x = randomRange(-26, 26);
    if (Math.abs(x) >= 8.9) addPalm(palms, x, terrainHeight(x, 13) - 0.16, 13, randomRange(0.99, 1.77));
  }
  mergeStaticMeshes(fences);
}

export function createBackground({ skyGroup, groundGroup }) {
  createNearBackground(groundGroup);
  createDistantBackground(skyGroup);
}
