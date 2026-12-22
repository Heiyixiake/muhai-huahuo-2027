import { clamp, frameUpdates, SOUND_NAMES } from '../config.js';

// 音乐盒与海浪共用一个音频上下文。首次指针或键盘操作时才启动，符合浏览器自动播放规则。
class SeasideAudio {
  constructor() {
    this.context = null;
    this.master = null;
    this.musicGain = null;
    this.windGain = null;
    this.noiseBuffer = null;
    this.buffers = {};
    this.objectUrl = null;
    this.userPaused = false;
    this.muted = false;

    this.music = new Audio();
    this.music.loop = true;
    this.music.preload = 'none';
    this.music.src = './tide.mp3';

    document.addEventListener('visibilitychange', () => {
      if (!this.context) return;
      const action = document.hidden ? 'suspend' : 'resume';
      this.context[action]().catch(() => {});
    });
  }

  get playing() {
    return !this.music.paused && !this.muted;
  }

  get paused() {
    return this.userPaused;
  }

  async start() {
    if (!this.context) this.initialize();
    if (this.context.state === 'suspended') await this.context.resume();
    if (!this.userPaused && this.music.paused && !this.muted) {
      await this.music.play().catch(() => {});
    }
  }

  initialize() {
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0.67;
    const compressor = this.context.createDynamicsCompressor();
    this.master.connect(compressor).connect(this.context.destination);

    this.musicGain = this.context.createGain();
    this.musicGain.gain.value = 0.28;
    this.context.createMediaElementSource(this.music).connect(this.musicGain).connect(this.master);

    this.noiseBuffer = this.context.createBuffer(1, this.context.sampleRate * 5, this.context.sampleRate);
    const noise = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = 1100;
    this.windGain = this.context.createGain();
    this.windGain.gain.value = 0.02;
    source.connect(filter).connect(this.windGain).connect(this.master);
    source.start();

    Promise.all(SOUND_NAMES.map(async (name) => {
      const response = await fetch(`./${name}.mp3`);
      if (!response.ok) throw new Error(`${name}.mp3: HTTP ${response.status}`);
      this.buffers[name] = await this.context.decodeAudioData(await response.arrayBuffer());
    })).catch((error) => console.warn('部分烟花音效未能载入', error));
  }

  toggle() {
    this.muted = !this.muted;
    if (this.context) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.67, this.context.currentTime, 0.045);
    }
    if (!this.muted) this.start().catch(() => {});
  }

  pause() {
    this.userPaused = !this.userPaused;
    if (this.userPaused) this.music.pause();
    else this.start().catch(() => {});
  }

  async replace(file) {
    const url = file ? URL.createObjectURL(file) : './tide.mp3';
    if (file) {
      try {
        await new Promise((resolve, reject) => {
          const test = new Audio();
          test.oncanplay = resolve;
          test.onerror = reject;
          test.src = url;
          test.load();
        });
      } catch {
        URL.revokeObjectURL(url);
        throw new Error('无法播放此文件，请换一首音乐');
      }
    }
    this.music.src = url;
    this.music.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = file ? url : null;
    this.userPaused = false;
    if (this.context) await this.start();
  }

  playBuffer(name, position, volume, delay = 0, camera) {
    if (!this.context || this.muted || !this.buffers[name]) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    const panner = this.context.createStereoPanner();
    source.buffer = this.buffers[name];
    const relative = position.clone().sub(camera.position)
      .applyQuaternion(camera.quaternion.clone().invert()).normalize();
    panner.pan.value = clamp(relative.x, -0.85, 0.85);
    gain.gain.value = volume;
    source.connect(gain).connect(panner).connect(this.master);
    source.start(this.context.currentTime + delay);
  }

  launch(position, camera) {
    const near = camera.position.distanceTo(position) < 25;
    this.playBuffer('fw_05', position, near ? 0.65 : 0.047, near ? 0 : 0.58, camera);
  }

  boom(position, camera) {
    const distance = camera.position.distanceTo(position);
    const volume = distance < 75 ? 0.88 : 0.165;
    const delay = distance / 343;
    const first = ['fw_01', 'fw_06', 'bang_02', 'bang_06'][Math.floor(Math.random() * 4)];
    const second = ['fw_02', 'fw_03', 'fw_04'][Math.floor(Math.random() * 3)];
    this.playBuffer(first, position, volume, delay, camera);
    this.playBuffer(second, position, volume * 0.56, delay + 0.08 + Math.random() * 0.22, camera);
  }

  footstep() {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    filter.type = 'lowpass';
    filter.Q.value = 0.73;
    filter.frequency.setValueAtTime(1070, now);
    filter.frequency.exponentialRampToValueAtTime(236, now + 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.097, now + 0.047);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now, Math.random() * 2);
    source.stop(now + 0.29);
  }

  bindMusicPosition(position, camera) {
    frameUpdates.push((time) => {
      if (!this.context) return;
      const distance = camera.position.distanceTo(position);
      this.musicGain.gain.setTargetAtTime(
        0.98 / (1 + 0.086 * distance * distance), this.context.currentTime, 0.15,
      );
      this.windGain.gain.setTargetAtTime(
        (0.043 + 0.021 * Math.sin(time * 1.65))
          * (1.07 - clamp((camera.position.z + 5) / 19, 0, 0.71)),
        this.context.currentTime, 0.21,
      );
    });
  }
}

export const audio = new SeasideAudio();
