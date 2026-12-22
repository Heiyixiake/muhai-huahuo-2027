import { MeshBasicMaterial, PlaneGeometry, Raycaster, Vector2, Vector3 } from 'three';
import { CAMERA, clamp, frameUpdates, isCoarsePointer, state } from '../config.js';
import { collisionBoxes, interactables, plane, terrainHeight } from '../scene/primitives.js';
import { canvasTexture } from '../scene/canvas-textures.js';
import { audio } from './audio.js';

const footprintTexture = canvasTexture(180, 368, (context) => {
  const shape = new Path2D('M 87 12 C 128 10 157 43 158 106 C 160 146 119 188 133 227 C 153 300 141 353 93 353 C 36 353 33 325 38 275 Q 43 199 23 151 C 2 77 29 20 87 12 Z');
  context.filter = 'blur(3.5px)';
  context.fillStyle = '#ffcf8c73';
  context.translate(2, 4);
  context.fill(shape);
  context.translate(-2, -4);
  context.fillStyle = '#30180e9e';
  context.fill(shape);
  context.save();
  context.clip(shape);
  context.filter = 'blur(1.15px)';
  context.lineWidth = 11;
  context.strokeStyle = '#2a1008b5';
  context.stroke(shape);
  for (let row = 0; row < 18; row++) {
    const y = 21 + row * 19;
    context.lineWidth = 11;
    context.lineJoin = 'round';
    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(92 + side * 7, y);
      context.lineTo(92 + side * 34, y + 9);
      context.lineTo(92 + side * 70, y - 6);
      context.strokeStyle = '#ffca7955';
      context.translate(1, 2);
      context.stroke();
      context.translate(-1, -2);
      context.strokeStyle = '#1a0b06ec';
      context.stroke();
    }
  }
  context.globalCompositeOperation = 'destination-out';
  context.lineWidth = 5;
  context.strokeStyle = '#0008';
  for (const x of [48, 124]) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x + 6, 185);
    context.lineTo(x, 368);
    context.stroke();
  }
  context.restore();
});

export function createControls({ camera, groundGroup, toast, onInteraction }) {
  const canvas = document.querySelector('#world');
  const walk = document.querySelector('#walk');
  const focus = document.querySelector('#focus');
  const panel = document.querySelector('#panel');
  const keys = new Set();
  const joystick = new Vector2();
  const raycaster = new Raycaster();
  const pointer = new Vector2(2, 2);
  const center = new Vector2();
  const footprints = [];

  let dragPointer = null;
  let joystickPointer = null;
  let jumpHeight = 0;
  let jumpVelocity = 0;
  let distanceSinceStep = 0;
  let stepSide = 1;
  let drag = null;
  let currentFocus = null;
  let bobPhase = 0;
  let fallbackLook = false;
  let hasEntered = false;
  let lastFocusUpdate = -1;

  const locked = () => document.pointerLockElement === canvas;

  function jump() {
    if (!panel.open && jumpHeight === 0 && jumpVelocity === 0) {
      jumpVelocity = 3.58;
      distanceSinceStep = 0;
    }
  }

  function clearInput() {
    keys.clear();
    dragPointer = joystickPointer = drag = null;
    joystick.set(0, 0);
    walk.firstElementChild.style.transform = '';
  }

  function rotateView(x, y) {
    camera.rotation.y -= x * 3.05 / innerHeight;
    camera.rotation.x = clamp(camera.rotation.x - y * 2.28 / innerHeight, -1.5, 1.44);
  }

  function eventPointer(event) {
    return new Vector2(2 * event.clientX / innerWidth - 1, 1 - 2 * event.clientY / innerHeight);
  }

  function hitTest(screenPosition) {
    raycaster.setFromCamera(screenPosition, camera);
    const hits = raycaster.intersectObjects(interactables, true);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      let object = hit.object;
      while (object && !object.userData.hit) object = object.parent;
      if (!object) continue;
      const data = object.userData.hit;
      if (data.id === 'big' && !hit.object.material.colorWrite && hits.some((other) => {
        let parent = other.object;
        while (parent && !parent.userData.hit) parent = parent.parent;
        return other.distance < 4.7 && parent?.userData.hit.id.startsWith('rack');
      })) continue;

      let occluded = false;
      for (let distance = 0.15; distance < hit.distance - 0.07; distance += 0.085) {
        const point = raycaster.ray.at(distance, new Vector3());
        if (point.y < 1.29 && point.y > 0.43 && Math.hypot(point.x - 2.025, point.z - 0.04) < 0.896) {
          occluded = true;
          break;
        }
        if (point.y < 1.37 && point.y > 0.54 && Math.hypot(point.x + 2.63, point.z - 0.37) < 0.37) {
          occluded = true;
          break;
        }
      }
      if (occluded) return undefined;
      return { ...data, running: object.userData.running, far: hit.distance > data.range };
    }
  }

  function requestLock() {
    if (!canvas.requestPointerLock) {
      fallbackLook = true;
      return;
    }
    try {
      canvas.requestPointerLock()?.catch(() => {
        if (!locked()) toast('点击空白沙地重新进入漫游');
      });
    } catch {
      fallbackLook = true;
    }
  }

  function activate(target) {
    if (!target) return;
    if (target.far) toast(`走近一点，再点击${target.title}`);
    else onInteraction(target);
  }

  function resetCamera() {
    clearInput();
    jumpHeight = jumpVelocity = distanceSinceStep = 0;
    camera.position.copy(camera.aspect < 0.85 ? CAMERA.mobilePosition : CAMERA.desktopPosition);
    camera.rotation.set(camera.aspect < 0.85 ? CAMERA.mobilePitch : CAMERA.desktopPitch, 0, 0, 'YXZ');
  }

  function canWalk(x, z) {
    if (x < -6.92 || x > 6.92 || z < -4.96 || z > 8.38) return false;
    for (const obstacle of collisionBoxes) {
      const dx = x - obstacle.x;
      const dz = z - obstacle.z;
      const cos = Math.cos(obstacle.angle);
      const sin = Math.sin(obstacle.angle);
      const xGap = Math.max(0, Math.abs(cos * dx - sin * dz) - obstacle.w);
      const zGap = Math.max(0, Math.abs(sin * dx + cos * dz) - obstacle.d);
      if (Math.hypot(xGap, zGap) < 0.215) return false;
    }
    return true;
  }

  function leaveFootprint(x, z, yaw) {
    stepSide = -stepSide;
    x += 0.108 * Math.cos(yaw) * stepSide;
    z -= 0.108 * Math.sin(yaw) * stepSide;
    const footprint = footprints.length < 42 ? plane(groundGroup, new MeshBasicMaterial({
      map: footprintTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }), 0.153, 0.317) : footprints.shift();
    footprint.position.set(x, terrainHeight(x, z) + 0.008, z);
    footprint.scale.x = -stepSide;
    if (!footprint.geometry.userData.conforming) {
      footprint.geometry.dispose();
      footprint.geometry = new PlaneGeometry(0.153, 0.317, 5, 10);
      footprint.geometry.userData.conforming = true;
    }
    const positions = footprint.geometry.attributes.position;
    footprint.rotation.set(-Math.PI / 2, 0, yaw - stepSide * 0.09, 'XYZ');
    for (let i = 0; i < positions.count; i++) {
      const offset = new Vector3(positions.getX(i) * footprint.scale.x, positions.getY(i), 0).applyEuler(footprint.rotation);
      positions.setZ(i, terrainHeight(x + offset.x, z + offset.z) - footprint.position.y + 0.008);
    }
    positions.needsUpdate = true;
    footprint.userData.born = state.time;
    footprints.push(footprint);
    audio.footstep();
  }

  document.addEventListener('pointerlockchange', () => {
    document.body.classList.toggle('locked', locked());
    pointer.set(2, 2);
    clearInput();
    if (locked()) {
      hasEntered = true;
      toast('移动鼠标环顾 · Esc 释放鼠标');
    }
  });
  document.addEventListener('mousemove', (event) => {
    if (locked() && !panel.open) rotateView(event.movementX, event.movementY);
  });
  document.addEventListener('pointerlockerror', () => {
    if (!hasEntered) {
      fallbackLook = true;
      toast('当前浏览器未允许锁定，可拖动环顾');
    }
  });
  document.querySelector('#jump').onpointerdown = (event) => {
    event.preventDefault();
    jump();
  };
  addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', clearInput);
  addEventListener('keydown', (event) => {
    if (panel.open) return;
    if (!locked() && event.target instanceof Element
      && event.target.closest('button,input,textarea,select,[contenteditable]')) return;
    if (event.code === 'Escape' && locked()) {
      document.exitPointerLock();
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) jump();
      return;
    }
    keys.add(event.code);
    if (event.code === 'KeyE' && !event.repeat) activate(hitTest(center));
  });
  addEventListener('keyup', (event) => keys.delete(event.code));

  canvas.onpointerdown = (event) => {
    if (dragPointer != null || event.button !== 0) return;
    if (event.pointerType === 'mouse' && !fallbackLook) {
      if (locked()) activate(hitTest(center));
      else {
        const target = hitTest(eventPointer(event));
        if (hasEntered && target && !target.far) activate(target);
        else requestLock();
      }
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    dragPointer = event.pointerId;
    drag = { x: event.clientX, y: event.clientY, move: 0 };
  };
  canvas.onpointerleave = () => pointer.set(2, 2);
  canvas.onpointermove = (event) => {
    if (locked()) return;
    pointer.copy(eventPointer(event));
    if (event.pointerId !== dragPointer) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.move += Math.abs(dx) + Math.abs(dy);
    if (drag.move > 3) rotateView(dx, dy);
  };
  canvas.onpointerup = (event) => {
    if (dragPointer !== event.pointerId) return;
    if (drag.move < 7) activate(hitTest(eventPointer(event)));
    dragPointer = null;
  };
  canvas.onlostpointercapture = canvas.onpointercancel = (event) => {
    if (dragPointer === event.pointerId) dragPointer = null;
  };

  walk.onpointerdown = (event) => {
    if (joystickPointer != null) return;
    joystickPointer = event.pointerId;
    walk.setPointerCapture(joystickPointer);
    walk.onpointermove(event);
  };
  walk.onpointermove = (event) => {
    if (joystickPointer !== event.pointerId) return;
    const bounds = walk.getBoundingClientRect();
    joystick.set(event.clientX - bounds.left - bounds.width / 2, event.clientY - bounds.top - bounds.height / 2)
      .divideScalar(36).clampLength(0, 1);
    walk.firstElementChild.style.transform = `translate(${joystick.x * 32}px,${joystick.y * 32}px)`;
  };
  walk.onpointerup = walk.onpointercancel = walk.onlostpointercapture = (event) => {
    if (joystickPointer !== event.pointerId) return;
    joystickPointer = null;
    joystick.set(0, 0);
    walk.firstElementChild.style.transform = '';
  };
  focus.onclick = () => activate(currentFocus);
  panel.addEventListener('close', () => {
    pointer.set(2, 2);
    focus.style.display = 'none';
  });

  const pressed = (primary, alternate) => Number(keys.has(primary) || keys.has(alternate));
  frameUpdates.push((time, delta) => {
    for (const footprint of footprints) {
      footprint.material.opacity = clamp((footprint.userData.born + 41 - time) / 7, 0, 0.64);
    }
    if (panel.open) {
      clearInput();
      return;
    }

    const position = camera.position;
    const rotation = camera.rotation;
    const movement = new Vector2(
      joystick.x + pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft'),
      joystick.y + pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp'),
    ).clampLength(0, 1);
    movement.rotateAround({ x: 0, y: 0 }, -rotation.y)
      .multiplyScalar(delta * (keys.has('ShiftLeft') ? 4 : 2.21));
    const steps = Math.ceil(movement.length() / 0.044);
    const previousX = position.x;
    const previousZ = position.z;
    for (let i = 0; i < steps; i++) {
      if (canWalk(position.x + movement.x / steps, position.z)) position.x += movement.x / steps;
      if (canWalk(position.x, position.z + movement.y / steps)) position.z += movement.y / steps;
    }
    const distance = Math.hypot(position.x - previousX, position.z - previousZ);
    if (jumpHeight === 0 && jumpVelocity === 0) distanceSinceStep += distance;
    bobPhase += distance * 10.2;
    if (distanceSinceStep > 0.565) {
      leaveFootprint(position.x, position.z, Math.atan2(previousX - position.x, previousZ - position.z));
      distanceSinceStep = 0;
    }
    if (jumpHeight || jumpVelocity) {
      jumpHeight += jumpVelocity * delta - 4.905 * delta * delta;
      jumpVelocity -= 9.81 * delta;
      if (jumpHeight <= 0) {
        jumpHeight = jumpVelocity = 0;
        leaveFootprint(position.x, position.z, rotation.y);
        leaveFootprint(position.x, position.z, rotation.y);
        distanceSinceStep = 0;
      }
    }
    position.y = terrainHeight(position.x, position.z) + 1.51 + jumpHeight
      + (distance && jumpHeight === 0 ? 0.014 * Math.sin(bobPhase) : 0);

    if (time - lastFocusUpdate > 0.113) {
      lastFocusUpdate = time;
      const hover = !locked() && hasEntered && !isCoarsePointer && dragPointer == null ? hitTest(pointer) : null;
      canvas.style.cursor = hover ? 'pointer' : dragPointer != null ? 'grabbing' : 'grab';
      currentFocus = hover || hitTest(center);
      const show = currentFocus && !currentFocus.far
        && (locked() || hover || keys.size || isCoarsePointer || dragPointer != null)
        && (!isCoarsePointer || Math.abs(position.z - 7.4) > 0.1 || currentFocus.id !== 'big');
      focus.style.display = show ? 'inline-flex' : 'none';
      if (show) {
        focus.textContent = (currentFocus.id.startsWith('rack') ? currentFocus.running ? '停止 · ' : '点亮 · ' : '') + currentFocus.title;
      }
    }
  });

  resetCamera();
  return { resetCamera, hitTest };
}
