import {
  ACESFilmicToneMapping, HalfFloatType, LinearMipmapLinearFilter,
  PCFSoftShadowMap, PerspectiveCamera, Scene, Vector2, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CAMERA, state } from '../config.js';

export function createRenderer() {
  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far);
  const renderer = new WebGLRenderer({
    canvas: document.querySelector('#world'),
    antialias: false,
    powerPreference: 'high-performance',
  });

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;

  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new Vector2(480, 320), 0.235, 0.39, 1.18);
  const smaa = new SMAAPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(smaa);
  composer.addPass(new OutputPass());

  // 海面反射使用的低分辨率目标，与主画面尺寸分开管理。
  const reflection = new WebGLRenderTarget(768, 384, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });

  function resize() {
    const width = innerWidth;
    const height = innerHeight;
    const aspect = width / height;
    const quality = state.quality;
    camera.aspect = aspect;
    camera.fov = aspect < 0.85 ? CAMERA.mobileFov : aspect < 1.25 ? CAMERA.tabletFov : CAMERA.fov;
    camera.updateProjectionMatrix();
    smaa.enabled = quality > 0;

    const pixelBudget = [860000, 2100000, 4100000][quality];
    const scale = Math.min(
      devicePixelRatio * (quality === 2 ? 1.25 : 1),
      Math.sqrt(pixelBudget / (width * height)),
    );
    const renderWidth = width * scale;
    const renderHeight = height * scale;
    renderer.setSize(renderWidth, renderHeight, false);
    composer.setSize(renderWidth, renderHeight);
    bloom.setSize(renderWidth * 0.58, renderHeight * 0.58);
    const reflectionScale = quality === 2 ? 1 : quality ? 0.83 : 0.57;
    reflection.setSize(
      Math.ceil(renderWidth * reflectionScale),
      Math.ceil(renderHeight * reflectionScale),
    );
  }

  return { scene, camera, renderer, composer, bloom, reflection, resize };
}
