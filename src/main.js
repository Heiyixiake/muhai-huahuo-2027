import { Group } from 'three';
import { frameUpdates, isCoarsePointer, state, timeUniform } from './config.js';
import { loadAssets } from './core/assets.js';
import { createRenderer } from './core/renderer.js';
import { createControls } from './core/controls.js';
import { createTerrain } from './scene/terrain.js';
import { createForeground } from './scene/foreground.js';
import { createBackground } from './scene/background.js';
import { createFireworks } from './scene/fireworks.js';
import { createUI } from './ui/panels.js';

function updateLoading(progress, message) {
  const percent = Math.min(100, Math.round(progress * 100));
  document.querySelector('#loadfill').style.width = `${percent}%`;
  document.querySelector('#loadpct').textContent = `${percent}%`;
  if (message) document.querySelector('#loadmsg').textContent = message;
}

async function start() {
  const { scene, camera, renderer, composer, reflection, resize } = createRenderer();
  const skyGroup = new Group();
  const groundGroup = new Group();
  scene.add(skyGroup, groundGroup);
  await loadAssets(scene, updateLoading);
  resize();
  const terrain = createTerrain({ scene, camera, renderer, reflection, skyGroup, groundGroup });
  createForeground(groundGroup);
  createBackground({ skyGroup, groundGroup });
  const fireworks = createFireworks({ skyGroup, groundGroup, camera, renderer });

  groundGroup.traverse((object) => {
    if (object.isMesh && object.material.isMeshStandardMaterial
      && !object.material.transparent && object.geometry.type !== 'PlaneGeometry') {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  resize();
  addEventListener('resize', resize);

  let ui;
  const controls = createControls({
    camera,
    groundGroup,
    toast: (...args) => ui?.toast(...args),
    onInteraction: (target) => ui?.activate(target),
  });
  ui = createUI({
    camera,
    fireworks,
    resize,
    resetCamera: controls.resetCamera,
  });
  await ui.initialize();

  if (location.search === '?bench') {
    window.testScene = { state, cam: camera, r: renderer, scene };
  }
  renderer.info.autoReset = false;
  let previous = performance.now();
  let frames = 0;
  let nextFrame = 0;

  renderer.setAnimationLoop((now) => {
    if (document.hidden || now + 0.35 < nextFrame) return;
    const frameInterval = 1000 / (document.querySelector('dialog[open]') ? 30 : 60);
    nextFrame = (now - nextFrame > frameInterval ? now : nextFrame) + frameInterval;
    if (isCoarsePointer && !state.quality && now - previous < 29) return;

    renderer.info.reset();
    const delta = Math.max(0, Math.min((now - previous) / 1000, 0.085));
    previous = now;
    state.time += delta;
    timeUniform.value = state.time;
    for (const update of frameUpdates) update(state.time, delta);

    const wrappedYaw = Math.atan2(Math.sin(camera.rotation.y), Math.cos(camera.rotation.y));
    if (camera.rotation.x < camera.fov * Math.PI / 360 + 0.03 && Math.abs(wrappedYaw) < 2.91) {
      terrain.renderReflection();
    }
    if (!frames) renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(null);
    composer.render();
    if (++frames === 2) document.body.classList.add('ready');
  });
}

start().catch((error) => {
  document.querySelector('#loading').textContent = '加载失败，请刷新重试';
  console.error(error);
});
