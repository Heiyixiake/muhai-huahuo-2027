import {
  AdditiveBlending, Color, Float32BufferAttribute, BufferGeometry, Mesh, PlaneGeometry,
  Points, PointLight, ShaderMaterial, Sphere, Vector3,
} from 'three';
import {
  FIREWORK_PALETTES, frameUpdates, pick, random, randomRange, state,
} from '../config.js';
import { textures } from '../core/assets.js';
import { audio } from '../core/audio.js';
import {
  addCollision, addInteraction, glow, group, placeModel, shadow, terrainHeight,
} from './primitives.js';

const particleVertex = /* glsl */ `
attribute vec4 info;attribute vec3 tint;uniform float age,mode,sz,screenH;
varying vec3 color;
void main(){
 float trail=info.x,seed=info.y,life=info.z;
 float time=max(0.,age-trail*info.w);
 float flicker=fract(seed*125.71);
 float drop=fract(seed*137.44);
 float lag=mode==7.?0.:.047*drop;
 time=max(0.,time-lag);
 float f=1.-exp(-time*(1.28+flicker*.88));
 vec3 p=position*f;
 if(mode==9.){
  float branch=max(.0,time-.63-.14*drop);
  float theta=seed*2983.;
  p+=vec3(sin(theta),cos(17.*theta),cos(theta))*(1.-exp(-branch*3.2))*.196;
  p.y-=.13*branch*branch;
 }
 if(mode==8.){
  float scatter=max(0.,time-.71);
  p+=vec3(cos(seed*520.),sin(seed*520.),sin(seed*33.))*.29*(1.-exp(-3.*scatter));
  p.y-=scatter*scatter*.21;
 }
 float tail=pow(1.-trail,1.14)*(.47+.53*fract(seed*1731.+trail*251.));
 float fade=1.-smoothstep(.34,1.,time/life);
 if(mode==7.){
  p=position*(1.-pow(1.-min(1.,time),1.68));
  fade=1.-smoothstep(.85,1.,age);
 }else if(mode==6.){
  p=position*(1.-exp(-time*5.));p.y-=.012*time*time;
 }else{
  p.y-=time*time*(mode==1.?.197:.105)*(.73+.54*drop);
  p.x+=.021*time*time*(1.+flicker);
  p.xz+=vec2(sin(seed*48.+time*4.),cos(seed*164.+time*3.))*time*time*.006;
  p+=vec3(sin(seed*560.+time*17.),cos(seed*920.+time*21.),0.)*.004*trail;
 }
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;
 float bright=mix(.52,1.35,fract(seed*45.36))*fade*(.65+.35*cos(time*(14.+drop*22.)+seed*77.));
 if(mode==8.)bright*=smoothstep(.68,.81,time)*(.72+.66*sin(time*53.+seed*440.));
 if(mode==4. && time>.52)bright*=step(.0,cos(30.*time+seed*48.))*1.8;
 if(mode==6.)bright*=1.7;
 if(mode==9.)bright*=smoothstep(.63+.14*drop,.73+.14*drop,time)*(.38+.46*sin(66.*time+seed*852.));
 float pixels=screenH*sz/max(.1,-mv.z);
 float point=clamp(pixels*(.021-.009*trail)*(.72+flicker*.68),1.52,6.2);
 if(mode==7.)point=clamp(pixels*.018,1.7,5.2);
 gl_PointSize=point*(1.+.45*(1.-smoothstep(0.,.7,age)));
 vec3 hot=mix(vec3(1.,.69,.39),pow(tint,vec3(1.32)),smoothstep(.025,.22,time));
 hot=mix(hot,vec3(1.,.34,.055),smoothstep(.52,.94,time/life)*.66);
 color=hot*bright*tail*(trail==0.?9.:1.62);
 if(sz<15.&&mode!=7.)color*=.78*smoothstep(0.,.25,time);
 if(mode==1.)color*=vec3(1.24,.98,.68);
 if(mode==2.)color*=.67;
 if(mode==7.)color=vec3(1.,.46,.12)*bright*tail*1.8;
 if(mode==6.) color=tint*bright*tail*5.;
 if(time<=0.||fade<.002){color*=0.;gl_PointSize=0.;}
}`;

const particleFragment = /* glsl */ `varying vec3 color;void main(){
 vec2 v=gl_PointCoord*2.-1.;float r=dot(v,v);
 gl_FragColor=vec4(color*(exp(-r*6.)+.14*max(0.,1.-r)),1.);
}`;

function createTextParticles() {
  const canvas = document.createElement('canvas');
  canvas.width = 230;
  canvas.height = 84;
  const context = canvas.getContext('2d');
  context.textAlign = 'center';
  context.font = 'bold 86px Georgia,serif';
  context.fillText('2027', 115, 69);
  const pixels = context.getImageData(0, 0, 230, 84).data;
  const result = [];
  for (let x = 0; x < 230; x += 2) {
    for (let y = 0; y < 84; y += 2) {
      if (pixels[(y * 230 + x) * 4 + 3] > 99) {
        result.push([(x - 115) / 87, (42 - y) / 87, randomRange(-0.015, 0.015)]);
      }
    }
  }
  return result;
}

export function createFireworks({ skyGroup, groundGroup, camera, renderer }) {
  const active = [];
  const scheduled = [];
  const smoke = [];
  const racks = [];
  const textParticles = createTextParticles();
  const screenHeight = { value: 800 };

  function addSmoke(position, size, color) {
    if (!state.quality && size > 10) return;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        n: { value: textures.noise },
        t: { value: 0 },
        tint: { value: new Color(color) },
      },
      vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: /* glsl */ `varying vec2 st;uniform sampler2D n;uniform float t;uniform vec3 tint;
void main(){
 vec2 p=st-.5;
 float f=texture2D(n,st*.49+vec2(.012*t,0.)).g*.73+texture2D(n,st*1.22+vec2(.0,-t*.02)).b*.24;
 float d=length(p)+.23*f;
 float mask=(1.-smoothstep(.24,.56,d))*smoothstep(.25,.76,f);
 gl_FragColor=vec4(mix(tint,vec3(.39,.37,.49),.26*t)*mask,(.27*exp(-t*1.6)+.065)*(1.-smoothstep(2.,4.8,t)));
}`,
    });
    const puff = new Mesh(new PlaneGeometry(size * 2.8, size * 2.8), material);
    puff.position.copy(position);
    skyGroup.add(puff);
    smoke.push(puff);
  }

  function spawnBurst(position, size, mode, palette, age = 0, destination) {
    const positions = [];
    const info = [];
    const colors = [];
    const count = mode === 9 ? 918 : mode === 8 ? 585 : mode === 7 ? 1
      : mode === 6 ? textParticles.length : state.quality ? mode === 1 ? 298 : 384 : 184;
    const trails = mode === 9 ? 7 : mode === 8 ? 9 : mode === 7 ? 390
      : mode === 6 ? 2 : state.quality ? 69 : 35;

    for (let i = 0; i < count; i++) {
      let angle = i * 2.39996 + randomRange(-0.13, 0.13);
      let vertical = i / count * 2 - 1;
      let horizontal = Math.sqrt(1 - vertical * vertical);
      let spread = random() < 0.17 ? randomRange(0.36, 0.72) : randomRange(0.84, 1.072);
      let baseColor = palette[i % 2];
      let life = randomRange(1.44, 2.34);
      let trailLength = randomRange(0.42, 0.66);
      if (mode === 1) {
        life += 0.63;
        trailLength = randomRange(0.95, 1.48);
        spread *= 0.93;
      }
      if (mode === 1 && i % 7 === 0) {
        life += 0.53;
        trailLength *= 1.28;
        spread *= 1.13;
      }
      if (mode === 2) {
        angle = Math.PI * 2 * i / count;
        horizontal = 1;
        vertical = Math.sin(angle);
        spread = (i % 2 ? 0.98 : 0.62) + randomRange(-0.015, 0.015);
      }
      if (mode === 3) {
        spread *= i % 3 ? 0.99 : 0.47;
        baseColor = palette[i % 3 ? 0 : 1];
      }
      if (mode === 5) {
        angle = Math.PI * 2 * Math.floor(i / 14) / Math.ceil(count / 14) + randomRange(-0.024, 0.024);
        horizontal = 1;
        vertical = Math.sin(angle) + randomRange(-0.024, 0.024);
      }
      let vector = [Math.cos(angle) * horizontal * spread, vertical * spread, Math.sin(angle) * horizontal * spread * (mode === 2 || mode === 5 ? 0.14 : 1)];
      if (mode === 6) {
        vector = textParticles[i];
        life = randomRange(3, 4.3);
        trailLength = 0.11;
      }
      if (mode === 8) {
        const branch = Math.floor(i / 45) * Math.PI * 2 / 13;
        vector = [Math.sin(branch) * 0.89, Math.cos(branch) * 0.89, Math.cos(branch * 4) * 0.42];
        life = randomRange(1.73, 2.49);
        trailLength = 0.34;
      }
      if (mode === 9) {
        const branch = Math.floor(i / 54);
        const theta = branch * 2.399;
        const y = branch / 8 - 1;
        const radius = 0.85 * Math.sqrt(1 - y * y);
        vector = [Math.cos(theta) * radius, y * 0.83, Math.sin(theta) * radius];
        life = randomRange(1.35, 2.91);
        trailLength = randomRange(0.04, 0.31);
      }
      if (mode === 7) {
        vector = destination.clone().sub(position).divideScalar(size).toArray();
        life = 2;
        trailLength = 0.38;
      }
      if (size < 15 && mode !== 7) {
        const [x, y, z] = vector;
        vector = [x, z, -y];
      }
      const color = new Color(baseColor);
      const seed = random();
      for (let trail = 0; trail < trails; trail++) {
        positions.push(...vector);
        info.push(trail / trails, seed, life, trailLength);
        colors.push(color.r, color.g, color.b);
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('info', new Float32BufferAttribute(info, 4));
    geometry.setAttribute('tint', new Float32BufferAttribute(colors, 3));
    const material = new ShaderMaterial({
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      uniforms: {
        age: { value: age }, mode: { value: mode }, sz: { value: size }, screenH: screenHeight,
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const points = new Points(geometry, material);
    points.position.copy(position);
    points.scale.setScalar(size);
    skyGroup.add(points);
    if (mode === 7) points.frustumCulled = false;
    else geometry.boundingSphere = new Sphere(new Vector3(0, -0.55, 0), 2.95);
    points.renderOrder = 3;
    points.name = `pyro-${mode}`;
    if (mode === 7) points.userData.destination = destination.toArray();
    const light = glow(skyGroup, ...position.toArray(), palette[0], size * (size < 15 ? 1.6 : 2.45), 0);
    active.push({ points, light, age, mode, destination, origin: position, palette, size });
  }

  function scheduleRocket(x, z, height, size, mode, palette, start = new Vector3(x, 1.1, z), delay = 0, rack = null) {
    scheduled.push({
      rack,
      at: state.time + delay,
      start,
      end: new Vector3(x, height, z),
      size,
      mode,
      palette,
    });
  }

  function launchSequence(index) {
    const rack = racks[index];
    const position = rack.position;
    rack.userData.next = state.time + 6.65;
    const sequence = index === 0 ? [
      [0, 19, 5.5, 5, 0], [0.57, 23, 6, 3, 1], [1.64, 24, 7, 1, 0],
      [2.86, 19, 4.5, 4, 4], [3.13, 22, 6, 0, 3], [4.69, 25, 8.9, 1, 0],
    ] : [
      [0, 18, 5, 2, 2], [0.74, 21, 6.5, 0, 4], [1.61, 25, 7.8, 3, 3],
      [2.9, 20, 5, 5, 1], [3.47, 23, 6, 4, 2], [4.58, 26, 9.25, 3, 0],
    ];
    for (const [delay, height, size, mode, palette] of sequence) {
      scheduleRocket(
        position.x, position.z, height, size * 1.38, mode, FIREWORK_PALETTES[palette],
        position.clone().add(new Vector3(0, rack.userData.h, 0)), delay + 0.16, index,
      );
    }
    return true;
  }

  function toggleRack(index) {
    const rack = racks[index];
    rack.userData.running = !rack.userData.running;
    if (!rack.userData.running) {
      for (let i = scheduled.length - 1; i >= 0; i--) {
        if (scheduled[i].rack === index) scheduled.splice(i, 1);
      }
      return false;
    }
    return launchSequence(index);
  }

  for (let i = 0; i < 2; i++) {
    const x = i ? 2.69 : -2.72;
    const z = i ? -3.91 : -4.17;
    const root = group(groundGroup, x, terrainHeight(x, z) - 0.012, z);
    const height = i ? 0.493 : 0.322;
    racks.push(root);
    root.userData.running = false;
    root.userData.h = height;
    root.name = `rack${i}`;
    placeModel(root, i ? 'odin' : 'goldcake', height, 0, 0, 0, i ? -0.15 : 0.13);
    if (!i) {
      for (let rocket = 0; rocket < 3; rocket++) {
        placeModel(root, 'rocket', 0.78 + rocket * 0.044, -0.239 + rocket * 0.168, -0.035, -0.207);
      }
    }
    shadow(root, 0, 0.043, 0, 1.18, 1);
    addInteraction(root, `rack${i}`, i ? '奥丁之怒' : '鎏金礼花', 4.7);
    addCollision(x, z, 0.81, 0.65);
    const indicator = glow(root, 0, height + 0.018, 0, 16759639, 0.34);
    frameUpdates.push((time) => {
      indicator.material.opacity = root.userData.running ? 0.84 : 0.39 + 0.29 * Math.sin(time * 4);
    });
  }

  const flash = new PointLight(16749971, 0, 20, 1.6);
  flash.position.set(0, 5, -3);
  groundGroup.add(flash);
  if (camera.aspect < 0.85) {
    spawnBurst(new Vector3(-18, 95, -209), 37, 1, FIREWORK_PALETTES[0], 0.48);
    spawnBurst(new Vector3(36, 73, -223), 26, 3, FIREWORK_PALETTES[1], 0.28);
  }
  spawnBurst(new Vector3(-114, 53, -216), 32, 1, FIREWORK_PALETTES[0], 0.62);
  spawnBurst(new Vector3(-78, 42, -202), 20, 0, FIREWORK_PALETTES[1], 0.34);
  spawnBurst(new Vector3(96, 56, -246), 30, 3, FIREWORK_PALETTES[3], 0.26);

  let nextAutomatic = 0.55;
  let automaticIndex = 0;
  frameUpdates.push((time, delta) => {
    screenHeight.value = renderer.domElement.height;
    racks.forEach((rack, index) => {
      if (rack.userData.running && time >= rack.userData.next) launchSequence(index);
    });
    flash.intensity *= Math.exp(-delta * 6);

    for (let i = smoke.length - 1; i >= 0; i--) {
      const puff = smoke[i];
      const age = puff.material.uniforms.t.value += delta;
      puff.quaternion.copy(camera.quaternion);
      puff.position.x += delta * puff.geometry.parameters.width * 0.025;
      puff.scale.setScalar(0.4 + age * 0.28);
      if (age > 4.8) {
        smoke.splice(i, 1);
        puff.removeFromParent();
        puff.geometry.dispose();
        puff.material.dispose();
      }
    }

    if (time > nextAutomatic) {
      const isText = automaticIndex % 7 === 2;
      const side = automaticIndex % 2 ? -1 : 1;
      const x = camera.aspect < 0.85 ? isText ? 0 : side * randomRange(12, 52)
        : isText ? 80 : side * randomRange(70, 155);
      const height = camera.aspect < 0.85 ? randomRange(81, 118) : isText ? 61 : randomRange(36, 78);
      scheduleRocket(x, -226, height, isText ? 30 : randomRange(17, 34), isText ? 6 : automaticIndex % 6, isText ? FIREWORK_PALETTES[0] : pick(FIREWORK_PALETTES));
      if (!isText && automaticIndex % 3 === 1) {
        scheduleRocket(x + randomRange(-27, 33), -226, height + randomRange(-22, 8), randomRange(15, 24), 1, FIREWORK_PALETTES[0], undefined, 0.37);
      }
      automaticIndex++;
      nextAutomatic = time + (isText ? 3.5 : randomRange(1.4, 2.38));
    }

    for (let i = scheduled.length - 1; i >= 0; i--) {
      const rocket = scheduled[i];
      if (rocket.at > time) continue;
      rocket.end.burst = rocket.mode;
      spawnBurst(rocket.start, rocket.size, 7, rocket.palette, 0, rocket.end);
      audio.launch(rocket.start, camera);
      scheduled.splice(i, 1);
    }

    for (let i = active.length - 1; i >= 0; i--) {
      const burst = active[i];
      burst.age += delta * (burst.mode === 7 && burst.size < 15 ? 0.71 : 1);
      burst.points.material.uniforms.age.value = burst.age;
      const isRocket = burst.mode === 7;
      if (isRocket) {
        burst.light.position.lerpVectors(burst.origin, burst.destination, 1 - (1 - Math.min(1, burst.age)) ** 1.68);
        burst.light.scale.setScalar(burst.size * 0.13);
        burst.light.material.opacity = 0.46;
      } else {
        burst.light.material.opacity = burst.age < 0 || [8, 9].includes(burst.mode) ? 0
          : 0.18 * Math.exp(-burst.age * 1.64) + 0.84 * Math.exp(-burst.age * 14);
      }
      if (burst.age <= (isRocket ? 1 : burst.mode === 6 ? 4.48 : 4.1)) continue;

      if (isRocket) {
        const mode = burst.destination.burst;
        spawnBurst(burst.destination, burst.size, mode, burst.palette);
        if (mode === 3 || mode === 5 || mode === 2) {
          spawnBurst(burst.destination, burst.size, 8, FIREWORK_PALETTES[0]);
        }
        addSmoke(burst.destination, burst.size, burst.palette[0]);
        if (mode !== 6 && mode !== 8) {
          if (mode === 3 || mode === 0 || mode === 4) {
            spawnBurst(burst.destination, burst.size, 9, [16750906, 16773835]);
          }
          if (mode === 5 || mode === 1 || burst.size > 7.7 && burst.size < 15) {
            spawnBurst(burst.destination, burst.size * 0.43, 0, [burst.palette[1], 16771249], -0.19);
          }
        }
        audio.boom(burst.destination, camera);
        flash.color.set(burst.palette[0]);
        flash.position.set(burst.size < 15 ? burst.destination.x : 0, 5, -3);
        flash.intensity = burst.size < 15 ? 65 : 5.6;
      }
      skyGroup.remove(burst.points, burst.light);
      burst.points.geometry.dispose();
      burst.points.material.dispose();
      burst.light.material.dispose();
      active.splice(i, 1);
    }
  });

  return { toggleRack, racks };
}
