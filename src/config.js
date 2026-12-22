import { Color, MathUtils, Vector3 } from 'three';

export const isCoarsePointer = matchMedia('(pointer: coarse)').matches;
export const clamp = MathUtils.clamp;

// 原版使用固定种子。保留它，棕榈、贝壳、岩石和烟花才会出现在原位置。
let randomSeed = 1986;
export function random() {
  randomSeed = (Math.imul(1664525, randomSeed) + 1013904223) >>> 0;
  return randomSeed / 4294967296;
}
export const randomRange = (min, max) => min + (max - min) * random();
export const pick = (items) => items[Math.floor(items.length * random())];

function loadPreferences() {
  try {
    return JSON.parse(localStorage.getItem('seaside2027:prefs') || '{}') || {};
  } catch {
    return {};
  }
}
const preferences = loadPreferences();
const numberPreference = (value, min, max, fallback) =>
  typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;

export function savePreferences() {
  try {
    localStorage.setItem('seaside2027:prefs', JSON.stringify({
      q: state.quality,
      phase: state.phase,
      auto: state.auto,
    }));
  } catch {
    // 隐私模式下仍可使用当前页面，只是不保存设置。
  }
}

export const TEXTURE_NAMES = [
  'coastline', 'windows', 'ripples', 'sand', 'relief', 'noise',
  'height', 'palm_bark', 'rough_linen', 'day', 'sunset',
];

export const MODEL_NAMES = [
  'merry', 'odin', 'goldcake', 'rocket', 'gull', 'palm', 'yacht',
  'portrait', 'bungalow', 'tiki', 'lifeguard', 'umbrella', 'surf',
  'lounger', 'letter', 'pier', 'monstera', 'fern', 'food_apple_01',
  'modern_arm_chair_01', 'wooden_lantern_01', 'lambis_shell', 'bananas',
];

export const SOUND_NAMES = [
  'bang_02', 'bang_06', 'fw_01', 'fw_02', 'fw_03', 'fw_04', 'fw_05', 'fw_06',
];

export const FIREWORK_PALETTES = [
  [16755795, 16768913], [16717647, 16747329], [768255, 16768905],
  [16067515, 5596671], [6422452, 16769941], [16725283, 16770477],
];

export const CAMERA = {
  fov: 49,
  mobileFov: 65,
  tabletFov: 57,
  near: 0.03,
  far: 1450,
  desktopPosition: new Vector3(0, 1.94, 5.52),
  mobilePosition: new Vector3(0.32, 1.94, 7.4),
  desktopPitch: -0.043,
  mobilePitch: 0.025,
};

// phase: 0 = 白天，1 = 傍晚，2 = 夜晚。原版默认从傍晚开始。
export const state = {
  phase: numberPreference(preferences.phase, 0, 2, 1),
  auto: preferences.auto !== false,
  quality: Math.round(numberPreference(preferences.q, 0, 2, 2)),
  time: 0,
  day: 0,
  evening: 1,
  night: 0,
  lights: 1,
  card: false,
};

export const timeUniform = { value: 0 };
export const phaseUniform = { value: new Vector3(0, 1, 0) };
export const noiseUniform = { value: null };
export const frameUpdates = [];

export function updatePhase(scene, sun, skyLight) {
  const phase = state.phase;
  const day = state.day = Math.max(0, 1 - phase);
  const night = state.night = Math.max(0, phase - 1);
  const evening = state.evening = 1 - night - day;
  state.lights = 1 - day * 0.94;
  phaseUniform.value.set(day, evening, night);

  sun.intensity = day * 2 + evening * 0.78 + night * 0.29;
  sun.color.set(16750683).lerp(dayColor(16773077), day).lerp(dayColor(10602239), night);
  skyLight.intensity = day * 1.38 + evening * 0.68 + night * 0.28;
  skyLight.color.set(16770297).lerp(dayColor(14085887), day).lerp(dayColor(9547775), night);
  scene.environmentIntensity = 0.39 * day + 0.205 * evening + 0.066 * night;
  scene.fog.color.set(15242649).lerp(dayColor(12247028), day).lerp(dayColor(1582929), night);
}

function dayColor(hex) {
  // 每次创建临时颜色，避免 lerp 修改共享常量。
  return new Color(hex);
}
