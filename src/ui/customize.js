import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import { photoFrames } from '../scene/foreground.js';
import { canvasTexture } from '../scene/canvas-textures.js';

export const stored = {};
let database;

export async function openStorage() {
  database = await new Promise((resolve, reject) => {
    const request = indexedDB.open('seaside2027', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keepsakes');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = reject;
  });
}

export function readStored(key) {
  if (!database) return Promise.resolve(stored[key]);
  return new Promise((resolve, reject) => {
    const request = database.transaction('keepsakes').objectStore('keepsakes').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = reject;
  });
}

export async function saveStored(key, value) {
  stored[key] = value;
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('keepsakes', 'readwrite');
      const store = transaction.objectStore('keepsakes');
      if (value == null) store.delete(key);
      else store.put(value, key);
      transaction.oncomplete = resolve;
      transaction.onerror = transaction.onabort = reject;
    });
    return true;
  } catch {
    return false;
  }
}

export function formatBytes(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('图片编码失败')), type, quality);
  });
}

async function resizeImage(file, maxEdge, quality) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  if (!bitmap.width || !bitmap.height) {
    bitmap.close?.();
    throw new Error('无法读取图片');
  }
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  if (blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg', quality + 0.04);
  return blob;
}

export async function compressPhoto(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('请选择图片文件');
  const blob = await resizeImage(file, 1280, 0.82);
  if (blob.size >= file.size * 1.02 && /^image\/(webp|jpeg|png)$/.test(file.type)) {
    return { file, original: file.size, size: file.size, compressed: false };
  }
  const name = (file.name || 'photo').replace(/\.[^.]+$/, '');
  const compressed = new File([blob], `${name}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, { type: blob.type });
  return {
    file: compressed,
    original: file.size,
    size: compressed.size,
    compressed: compressed.size < file.size,
  };
}

export const photoForShare = (file) => resizeImage(file, 960, 0.78);

export async function applyPhoto(id, file) {
  const frame = photoFrames[id];
  if (!file) {
    frame.show(null);
    return;
  }
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  if (!bitmap.width) throw new Error('图片为空');
  const height = 1280;
  const width = Math.round(frame.w / frame.h * height);
  const scale = Math.min(width / bitmap.width, height / bitmap.height);
  const drawWidth = bitmap.width * scale;
  const drawHeight = bitmap.height * scale;
  const texture = canvasTexture(width, height, (context) => {
    context.fillStyle = '#fff1dd';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  });
  bitmap.close();
  frame.show(texture);
}

const unchangedAudio = (file, reason = '') => ({
  file, original: file.size, size: file.size, compressed: false, reason,
});

// 大音频使用浏览器自带的 Opus 编码器压缩；不支持的浏览器直接保留原文件。
export async function compressAudio(file) {
  if (!file || !file.size) return unchangedAudio(file, 'empty');
  const needsCompression = file.size > 360 * 1024 || /wav|flac|aiff?|wave/i.test(file.type || '');
  if (!needsCompression || !('AudioEncoder' in window) || !('OfflineAudioContext' in window)) {
    return unchangedAudio(file, 'skipped');
  }

  let decoded;
  try {
    decoded = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
  } catch {
    return unchangedAudio(file, 'decode');
  }
  if (!decoded.duration || decoded.duration > 900) return unchangedAudio(file, 'too-long');

  const channels = decoded.numberOfChannels >= 2 ? 2 : 1;
  const sampleRate = 48000;
  let pcm = decoded;
  try {
    if (decoded.sampleRate !== sampleRate || decoded.numberOfChannels !== channels) {
      const context = new OfflineAudioContext(channels, Math.ceil(decoded.duration * sampleRate), sampleRate);
      const source = context.createBufferSource();
      source.buffer = decoded;
      source.connect(context.destination);
      source.start();
      pcm = await context.startRendering();
    }
  } catch {
    return unchangedAudio(file, 'resample');
  }

  const bitrate = decoded.duration > 300 ? 80000 : 96000;
  const config = { codec: 'opus', sampleRate, numberOfChannels: channels, bitrate };
  try {
    if (!(await AudioEncoder.isConfigSupported(config)).supported) return unchangedAudio(file, 'codec');
  } catch {
    return unchangedAudio(file, 'codec');
  }

  try {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      audio: { codec: 'A_OPUS', sampleRate, numberOfChannels: channels },
      firstTimestampBehavior: 'offset',
    });
    let encoderError;
    const encoder = new AudioEncoder({
      output: (chunk, metadata) => muxer.addAudioChunk(chunk, metadata),
      error: (error) => { encoderError = error; },
    });
    encoder.configure(config);
    for (let offset = 0; offset < pcm.length; offset += sampleRate) {
      if (encoderError) throw encoderError;
      const length = Math.min(sampleRate, pcm.length - offset);
      const data = new Float32Array(length * channels);
      for (let channel = 0; channel < channels; channel++) {
        data.set(pcm.getChannelData(channel).subarray(offset, offset + length), channel * length);
      }
      const chunk = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: length,
        numberOfChannels: channels,
        timestamp: Math.round(offset / sampleRate * 1e6),
        data,
      });
      encoder.encode(chunk);
      chunk.close();
      if (offset % (sampleRate * 8) === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    await encoder.flush();
    encoder.close();
    if (encoderError) throw encoderError;
    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'audio/webm' });
    if (!blob.size || blob.size >= file.size * 0.94) return unchangedAudio(file, 'no-gain');
    const name = (file.name || 'music').replace(/\.[^.]+$/, '');
    return {
      file: new File([blob], `${name}.webm`, { type: 'audio/webm' }),
      original: file.size,
      size: blob.size,
      compressed: true,
      codec: 'Opus',
      bitrate,
      duration: decoded.duration,
    };
  } catch {
    return unchangedAudio(file, 'encode');
  }
}
