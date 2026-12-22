import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DirectionalLight,
  DoubleSide, FogExp2, HemisphereLight, Matrix4, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, Points, ShaderMaterial, SphereGeometry, Vector2,
} from 'three';
import {
  frameUpdates, isCoarsePointer, phaseUniform, random, state, timeUniform, updatePhase,
} from '../config.js';
import { textures } from '../core/assets.js';
import { mesh, terrainHeight } from './primitives.js';

const skyFragment = /* glsl */ `
uniform sampler2D sunset,day;
uniform vec3 period;
varying vec3 dir;
vec3 unpackSky(sampler2D tex,vec2 uv){return (exp2(texture2D(tex,uv).rgb*8.)-1.)*.1;}
void main(){
 vec3 d=normalize(dir);
 float u=atan(d.x,-d.z)/6.2831853;
 float y=asin(clamp(d.y,0.,1.))/1.570796;
 if(period.z>.9999){
  vec3 sky=mix(vec3(.004,.009,.031),vec3(.039,.057,.104),exp(-y*9.));
  float shift=mix(.087,.226,smoothstep(.072,.23,abs(fract(u+.5113)-.5)));
  gl_FragColor=vec4(sky+min(unpackSky(sunset,vec2(u+.678,(1.-y)*(1.-shift))),vec3(1.8))*.004,1.);return;
 }
 float r=acos(clamp(dot(d,normalize(vec3(-.071,.048,-1.))),-1.,1.));
 float a=abs(fract(u+.0113+.5)-.5);
 float h=mix(.087,.226,smoothstep(.072,.23,a));
 vec3 s=unpackSky(sunset,vec2(u+.678,(1.-y)*(1.-h)));
 vec3 dusk=pow(s*.265,vec3(1.55,1.95,1.84))*vec3(.88,.62,1.1);
 dusk=mix(dusk,vec3(.14,.085,.145),.8*smoothstep(.1,.29,a)*(1.-smoothstep(0.,.21,y)));
 dusk=mix(dusk,vec3(.067,.089,.166),.68*smoothstep(.05,.33,y)+.22*smoothstep(.051,.15,a));
 dusk=mix(dusk,vec3(.14,.083,.135)+vec3(.46,.04,.002)*exp(-r*8.),.73*(1.-smoothstep(0.,.032,y)));
 float peak=max(dusk.r,max(dusk.g,dusk.b));
 dusk*=mix(1.,.71/(.71+peak),smoothstep(.11,.54,r));
 dusk=mix(dusk,vec3(.026,.034,.079)+min(s*.032,vec3(.076)),smoothstep(.29,.87,y)*.76);
 dusk=mix(dusk,vec3(.073,.083,.148),smoothstep(.22,.45,a)*.39);
 dusk+=vec3(.8,.091,.009)*exp(-r*12.)+vec3(2.,.63,.075)*exp(-r*54.)+vec3(6.,3.9,1.8)*(1.-smoothstep(.011,.013,r));
 vec3 morning=unpackSky(day,vec2(u+.79,1.-y));
 vec3 midnight=mix(vec3(.004,.009,.031),vec3(.039,.057,.104),exp(-y*9.));
 midnight+=min(s,vec3(1.8))*.004;
 vec3 color=period.y*dusk+period.x*min(vec3(9.),morning*vec3(.35,.78,1.42)+vec3(.036,.081,.13))+period.z*midnight;
 gl_FragColor=vec4(color,1.);
}`;

const swell = /* glsl */ `
uniform float t;
float swell(vec2 p){
 float z=p.y+.18*sin(.9*p.x+t*.35)+.076*sin(2.2*p.x-t*.65)+.36*sin(p.x*.35+t*.28);
 float a=z*1.99-t*1.49+.38*sin(.51*p.x-.91*t);
 return (.057*sin(a)+.013*sin(2.*a-.58)+.029*sin(p.y*1.14+p.x*.44-t*1.31)
 +.014*sin(3.7*p.y-.96*p.x-t*2.38)+.009*sin(5.2*p.y+.61*p.x-2.96*t))*(1.-smoothstep(27.,80.,-p.y));
}`;

const waterVertex = swell + /* glsl */ `
uniform mat4 project;
varying vec3 wp;varying vec4 mirrorUv;
void main(){
 vec3 p=position;p.y=swell(p.xz);
 wp=p;mirrorUv=project*vec4(p.x,0.,p.z,1.);
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const waterFragment = swell + /* glsl */ `
uniform sampler2D sea,n,sandColor;
uniform vec3 phase;
varying vec3 wp;varying vec4 mirrorUv;
vec2 flow(vec2 p){return texture2D(n,p).gb-.5;}
void main(){
 vec2 p=wp.xz;vec3 v=normalize(cameraPosition-wp);
 float distanceToEye=length(cameraPosition-wp);
 float bed=.43+(p.y+1.)*.081+.009*sin(p.x*.83+p.y)+.006*sin(p.y*2.3-p.x*.7);
 float depth=max(.0,wp.y-bed);
 float closeUp=1.-smoothstep(8.,88.,distanceToEye);
 vec2 q=flow(p*vec2(.034,.085)+vec2(.012,-.041)*t)+.45*flow(p*vec2(.15,.31)+vec2(-.026,-.076)*t)+.19*flow(p*vec2(.34,.84)+t*.039);
 float f=swell(p);
 vec2 slope=vec2(f-swell(p+vec2(.047,0.)),f-swell(p+vec2(.0,.047)))/.047;
 vec2 tilt=q*vec2(.15,.19)+slope*.49;
 vec3 normal=normalize(vec3(tilt.x,1.,tilt.y));
 vec2 base=mirrorUv.xy/mirrorUv.w*.5+.5;
 vec2 uv=base+tilt*vec2(.096,.52)*(.16+.84*closeUp);
 uv=clamp(uv,.004,.996);
 float stretch=.0013+closeUp*.004;
 float lod=.63+closeUp*.56;
 vec3 refl=textureLod(sea,uv,lod).rgb*.38;
 for(int i=1;i<=2;i++){
  vec2 delta=vec2(.00061,stretch)*float(i);
  refl+=(textureLod(sea,uv-delta,lod).rgb+textureLod(sea,uv+delta,lod).rgb)*(i==1?.195:.115);
 }
 vec3 tint=phase.x*vec3(.05,.46,.41)+phase.y*vec3(.057,.088,.12)+phase.z*vec3(.008,.028,.053);
 vec3 deep=phase.x*vec3(.012,.145,.215)+phase.y*vec3(.015,.023,.051)+phase.z*vec3(.002,.006,.015);
 vec3 ground=texture2D(sandColor,(p+q*.13)*vec2(.42,-.42)).rgb;
 vec3 bedLight=ground*(phase.x*vec3(.87,1.47,1.4)+phase.y*vec3(.47,.3,.36)+phase.z*vec3(.05,.09,.19));
 vec3 body=mix(mix(bedLight,tint,smoothstep(.0,.3,depth)),deep,smoothstep(.13,1.25,depth));
 float fresnel=pow(1.-clamp(dot(v,normal),.0,1.),4.);
 vec3 col=mix(body,refl,.12+.52*fresnel);
 float glint=exp(-abs(v.x-.071+tilt.x*1.35)*110.)*smoothstep(.0,.113,tilt.y+.053)*smoothstep(.25,.85,v.z);
 col+=vec3(3.1,.98,.21)*glint*phase.y;
 if(depth<.96){
  vec2 fuv=vec2(p.x,p.y-.35*t)+.14*q;
  float cells=texture2D(n,fuv*.91+q*.14).b*.68+texture2D(n,fuv*2.67).g*.32;
  float lace=texture2D(n,fuv*.14+q*.04).g+.23*texture2D(n,fuv*5.1).b;
  float edge=1.-smoothstep(.01,.134,depth+.068*q.x);
  float crest=smoothstep(.025,.086,f+q.y*.055)*(1.-smoothstep(.22,.91,depth));
  float veil=clamp(.6*edge+.43*crest+.21*(1.-smoothstep(.0,.25,depth)),0.,1.);
  float foam=smoothstep(.84,1.21,lace+.59*veil+cells*.21)*min(1.,veil*2.23);
  vec3 white=phase.x*vec3(1.4)+phase.y*vec3(.415,.31,.33)+phase.z*vec3(.081,.128,.216);
  col=mix(col,white*(.37+.96*cells),foam);
 }
 gl_FragColor=vec4(col,1.);
}`;

function createSky(parent) {
  const sky = mesh(parent, new SphereGeometry(1050, 48, 30), new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      period: phaseUniform,
      day: { value: textures.day },
      sunset: { value: textures.sunset },
    },
    vertexShader: 'varying vec3 dir;void main(){dir=position-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: skyFragment,
  }));
  sky.renderOrder = -100;

  const positions = [];
  const magnitudes = [];
  for (let i = 0; i < 9600; i++) {
    const y = random();
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(1 - y * y);
    positions.push(810 * radius * Math.cos(angle), 810 * y, 810 * radius * Math.sin(angle));
    magnitudes.push(random() ** 5);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('magnitude', new BufferAttribute(new Float32Array(magnitudes), 1));
  const stars = new Points(geometry, new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { period: phaseUniform, t: timeUniform },
    vertexShader: /* glsl */ `uniform vec3 period;uniform float t;attribute float magnitude;varying vec3 radiance;
void main(){
 float h=position.y/810.;
 float fade=period.y*.14*smoothstep(.12,.42,h)+period.z*smoothstep(.012,.12,h);
 float twinkle=.85+.15*sin(position.x+t*(1.+magnitude));
 radiance=mix(vec3(.59,.77,1.),vec3(1.,.8,.62),fract(position.z))*fade*twinkle*(.38+3.*magnitude);
 gl_PointSize=1.55+2.7*magnitude;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
    fragmentShader: 'varying vec3 radiance;void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(radiance*exp(-dot(q,q)*21.),1.);}',
  }));
  stars.renderOrder = -30;
  parent.add(stars);
  frameUpdates.push(() => { stars.visible = state.day < 1; });
}

function createLighting(scene) {
  const sun = new DirectionalLight(16755831, 1);
  sun.position.set(-3, 5, -9);
  scene.add(sun);
  const skyLight = new HemisphereLight(16768493, 16760217, 1);
  scene.add(skyLight);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -10, right: 10, top: 10, bottom: -10, near: 0.3, far: 34,
  });
  sun.shadow.mapSize.setScalar(state.quality ? 2048 : 1024);
  sun.shadow.normalBias = 0.009;
  sun.shadow.bias = -0.00024;
  scene.fog = new FogExp2(16030863, 0.0013);
  frameUpdates.push(() => updatePhase(scene, sun, skyLight));
}

function createWater(parent, reflection, mirrorMatrix) {
  const geometry = new PlaneGeometry(1, 1, isCoarsePointer ? 170 : 310, isCoarsePointer ? 144 : 235);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) * 2;
    const depth = 0.5 - positions.getY(i);
    positions.setXYZ(i, x * 19 + x ** 7 * 570, 0, -3.8 - depth * 14 - depth ** 8 * 615);
  }
  const water = mesh(parent, geometry, new ShaderMaterial({
    side: DoubleSide,
    vertexShader: waterVertex,
    fragmentShader: waterFragment,
    uniforms: {
      n: { value: textures.noise },
      sandColor: { value: textures.sand },
      t: timeUniform,
      sea: { value: reflection.texture },
      phase: phaseUniform,
      project: mirrorMatrix,
    },
  }));
  water.frustumCulled = false;
}

function createSand(parent) {
  const geometry = new PlaneGeometry(1, 1, isCoarsePointer ? 231 : 400, isCoarsePointer ? 203 : 326);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) * 2;
    const depth = 0.5 - positions.getY(i);
    const worldX = x * 15 + x ** 5 * 132;
    const worldZ = depth * 26 + depth ** 8 * 110 - 9;
    positions.setXYZ(i, worldX, terrainHeight(worldX, worldZ), worldZ);
    geometry.attributes.uv.setXY(i, worldX / 2.25, -worldZ / 2.25);
  }
  geometry.computeVertexNormals();
  const material = new MeshStandardMaterial({
    color: 16771788,
    roughness: 0.9,
    map: textures.sand,
    normalMap: textures.relief,
    normalScale: new Vector2(1.32, 1.32),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      ph: phaseUniform,
      tide: timeUniform,
      dunes: { value: textures.height },
      fine: { value: textures.ripples },
    });
    shader.vertexShader = `varying vec3 loc;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nloc=position;');
    shader.fragmentShader = `varying vec3 loc;uniform vec3 ph;uniform float tide;uniform sampler2D dunes,fine;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
 float wet=1.-smoothstep(-5.16,-3.45,loc.z+sin(loc.x*1.4+tide*.4)*.16);
 float sandHill=texture2D(dunes,vMapUv*.46).r;
 diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(map,vMapUv*1.67+.41).rgb,.35)*(.55+.62*sandHill+.41*texture2D(map,vMapUv*.31).r);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.46,.42,.47),wet);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
 vec2 ripple=texture2D(fine,vMapUv*.72).rg-.5;
 normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,-ripple.y)*1.36*(1.-wet*.81));`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
 roughnessFactor=mix(.89,.263,wet);`)
      .replace('#include <opaque_fragment>', /* glsl */ `
 vec3 viewD=normalize(cameraPosition-loc);
 outgoingLight+=wet*(ph.y*vec3(.95,.24,.073)+ph.x*vec3(.42,.65,.81)+ph.z*vec3(.032,.071,.14))*(.18+exp(-abs(viewD.x-.071+.13*normal.x)*18.)*max(-viewD.z,0.));
 #include <opaque_fragment>`);
  };
  mesh(parent, geometry, material).receiveShadow = true;
}

export function createTerrain({ scene, camera, renderer, reflection, skyGroup, groundGroup }) {
  createSky(skyGroup);
  createLighting(scene);

  const mirrorCamera = new PerspectiveCamera();
  const mirrorMatrix = { value: new Matrix4() };
  createWater(groundGroup, reflection, mirrorMatrix);
  createSand(groundGroup);

  function renderReflection() {
    mirrorCamera.copy(camera);
    mirrorCamera.position.y *= -1;
    mirrorCamera.rotation.set(-camera.rotation.x, camera.rotation.y, 0, 'YXZ');
    mirrorCamera.fov = Math.min(130, camera.fov * 1.24);
    mirrorCamera.updateProjectionMatrix();
    mirrorCamera.updateMatrixWorld();
    mirrorMatrix.value.multiplyMatrices(mirrorCamera.projectionMatrix, mirrorCamera.matrixWorldInverse);
    groundGroup.visible = false;
    renderer.setRenderTarget(reflection);
    renderer.render(scene, mirrorCamera);
    groundGroup.visible = true;
  }

  return { renderReflection };
}
