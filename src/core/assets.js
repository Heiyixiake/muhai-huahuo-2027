import {
  ClampToEdgeWrapping, EquirectangularReflectionMapping, RepeatWrapping,
  SRGBColorSpace, TextureLoader,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MODEL_NAMES, TEXTURE_NAMES, noiseUniform } from '../config.js';

export const textures = {};
export const models = {};

export async function loadAssets(scene, onProgress) {
  const total = TEXTURE_NAMES.length + MODEL_NAMES.length + 1;
  let loaded = 0;
  const progress = (message) => onProgress?.(++loaded / total, message);

  const textureLoader = new TextureLoader();
  const modelLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  await Promise.all([
    ...TEXTURE_NAMES.map(async (name) => {
      const texture = textures[name] = await textureLoader.loadAsync(`./${name}.webp`);
      texture.wrapS = texture.wrapT = RepeatWrapping;
      if (name === 'day' || name === 'sunset') {
        texture.flipY = false;
        texture.wrapT = ClampToEdgeWrapping;
      }
      if (name === 'coastline' || name === 'windows') {
        texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
        texture.anisotropy = 8;
      }
      if (name === 'sand') {
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 8;
      }
      if (name === 'relief') texture.anisotropy = 4;
      progress('正在铺开暮色海岸');
    }),
    ...MODEL_NAMES.map(async (name) => {
      const gltf = await modelLoader.loadAsync(`./${name}.glb`);
      models[name] = gltf.scene;
      if (name === 'gull') models.gull.animations = gltf.animations;
      progress('正在摆放海滩与礼物');
    }),
    new RGBELoader().loadAsync('./light.hdr').then((environment) => {
      environment.mapping = EquirectangularReflectionMapping;
      scene.environment = environment;
      progress('正在点亮最后一束光');
    }),
  ]);

  noiseUniform.value = textures.noise;
}
