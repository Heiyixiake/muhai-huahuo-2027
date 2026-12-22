import { frameUpdates, isCoarsePointer, savePreferences, state } from '../config.js';
import { audio } from '../core/audio.js';
import {
  DEFAULT_GREETING, musicPosition, paintCard, photoFrames,
} from '../scene/foreground.js';
import { canvasTexture } from '../scene/canvas-textures.js';
import {
  applyPhoto, compressAudio, compressPhoto, formatBytes, openStorage,
  photoForShare, readStored, saveStored, stored,
} from './customize.js';
import {
  base64ToBlob, createShareLink, fileToBase64, readSharePayload,
} from './share.js';

const $ = (selector) => document.querySelector(selector);
const panel = $('#panel');
const section = panel.querySelector('section');
const phaseNames = ['白天', '傍晚', '夜晚'];
let toastTimer;
let closeTimer;
let audioStarted = false;

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

export function toast(message, duration = 2500) {
  const element = $('#toast');
  element.textContent = message;
  element.style.opacity = 1;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.style.opacity = 0; }, duration);
}

function show(html, className = '') {
  clearTimeout(closeTimer);
  panel.className = className;
  section.innerHTML = html;
  if (document.pointerLockElement) document.exitPointerLock();
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}

function closePanel() {
  if (state.card) {
    const book = $('.book');
    if (book?.classList.contains('closed')) return;
    book?.classList.add('closed');
    closeTimer = setTimeout(() => {
      state.card = false;
      panel.close();
    }, 620);
  } else {
    panel.close();
  }
}

function updateAudioButton() {
  const off = audio.muted || !audioStarted;
  $('#audio').classList.toggle('off', off);
  $('#audio').setAttribute('aria-label', off ? '开启声音' : '静音');
}

function startAudio() {
  if (!audioStarted) {
    audioStarted = true;
    audio.start().catch(() => {
      audioStarted = false;
      updateAudioButton();
    });
    updateAudioButton();
  }
  $('#hint').style.opacity = '0';
}

async function save(key, value) {
  const success = await saveStored(key, value);
  if (!success) toast('存储空间不足或不可用，本次修改仅在当前页面有效');
  return success;
}

function greeting() {
  return typeof stored.message === 'string' && stored.message.trim() ? stored.message : DEFAULT_GREETING;
}

function openPhoto(id) {
  const title = id === 'big' ? '海边相框' : '桌上相框';
  show(`<h2>${title}</h2><div class="preview">选择一张喜欢的照片</div><p>支持 JPG、PNG、WebP。上传时会先在浏览器内把照片压缩为最长边 1280px 的 WebP 再保存，保留原比例，空白处用暖白相纸衬底。照片只保存在这个浏览器中。</p>
<div class="buttons"><label class="button primary" tabindex="0">选择照片<input id="photo" type="file" accept="image/*"></label><button id="reset">恢复默认</button></div>`);
  const preview = panel.querySelector('.preview');
  const frame = photoFrames[id];
  if (frame.image.visible) {
    const image = new Image();
    image.src = frame.image.material.map.image.toDataURL();
    preview.replaceChildren(image);
  }
  let busy = false;
  const change = async (file) => {
    if (busy) return;
    busy = true;
    try {
      if (file) {
        preview.textContent = '正在压缩照片…';
        await new Promise((resolve) => setTimeout(resolve, 0));
        const result = await compressPhoto(file);
        await applyPhoto(id, result.file);
        if (await save(id, result.file)) {
          toast(result.compressed
            ? `照片已压缩 ${formatBytes(result.original)} → ${formatBytes(result.size)}`
            : '照片已放入相框');
        }
      } else {
        await applyPhoto(id, null);
        if (await save(id, null)) toast('已恢复默认画面');
      }
      closePanel();
    } catch {
      preview.textContent = '无法读取，请换一张 JPG、PNG 或 WebP 照片';
    } finally {
      busy = false;
    }
  };
  panel.querySelector('#photo').onchange = (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) change(file);
  };
  panel.querySelector('#reset').onclick = () => change(null);
  panel.querySelector('.button').onkeydown = (event) => {
    if (event.key === 'Enter') panel.querySelector('#photo').click();
  };
}

function openCard() {
  state.card = true;
  const cover = canvasTexture(512, 680, (context, width, height) => paintCard(context, width, height, true));
  show(`<div class="book closed"><div class="page"><textarea readonly aria-label="祝福" maxlength="180"></textarea></div><div class="fold"><div class="page"><em>2027</em><small>HAPPY NEW YEAR</small></div><div class="cover"><img alt="2027" src="${cover.image.toDataURL()}"></div></div></div>
<div class="buttons"><button id="write" class="primary">写祝福</button><button id="shut">合上贺卡</button></div>`, 'letter');
  cover.dispose();
  const textarea = panel.querySelector('textarea');
  const book = panel.querySelector('.book');
  const write = panel.querySelector('#write');
  textarea.value = stored.message ?? DEFAULT_GREETING;
  requestAnimationFrame(() => requestAnimationFrame(() => book.classList.remove('closed')));
  panel.querySelector('#shut').onclick = closePanel;
  write.onclick = async () => {
    if (textarea.readOnly) {
      textarea.readOnly = false;
      textarea.focus();
      textarea.select();
      write.textContent = '保存祝福';
    } else {
      textarea.readOnly = true;
      write.textContent = '编辑祝福';
      textarea.scrollTop = 0;
      if (await save('message', textarea.value)) write.textContent = '已保存 · 再编辑';
    }
  };
}

function openMusic() {
  show('<h2>旋转木马音乐盒</h2><p id="song"></p><p>走近听得更清楚，走远会慢慢淡出。支持 MP3、WAV、M4A 等浏览器可播放的音频；较大的文件会先在本机压缩为 Opus（约 96 kbps）再保存，更换的音乐只保存在这个浏览器中。</p><div class="buttons"><button class="primary" id="play"></button><label tabindex="0" class="button">更换音乐<input type="file" id="track" accept="audio/*"></label><button id="default">恢复默认</button></div>');
  let busy = false;
  const update = () => {
    panel.querySelector('#song').textContent = `♫　${stored.track?.name || '《潮汐序曲》 · 原创轻音乐'}`;
    panel.querySelector('#play').textContent = audio.paused || audio.muted ? '播放' : '暂停';
  };
  update();
  panel.querySelector('#play').onclick = () => {
    if (audio.muted) {
      audio.toggle();
      updateAudioButton();
      if (audio.paused) audio.pause();
    } else audio.pause();
    update();
  };
  const change = async (file) => {
    if (busy) return;
    busy = true;
    const song = panel.querySelector('#song');
    try {
      let result = null;
      let selected = file;
      if (file) {
        song.textContent = '正在读取并压缩音频…';
        await new Promise((resolve) => setTimeout(resolve, 0));
        result = await compressAudio(file);
        selected = result.file;
      }
      await audio.replace(selected);
      if (audio.muted) audio.toggle();
      updateAudioButton();
      const success = await save('track', selected);
      if (success && result?.compressed) {
        toast(`音乐已压缩 ${formatBytes(result.original)} → ${formatBytes(result.size)}（${result.codec}）`, 3400);
      } else if (success && file) toast('音乐已更换');
      update();
    } catch {
      song.textContent = '无法播放，请换一首浏览器支持的音乐';
    } finally {
      busy = false;
    }
  };
  panel.querySelector('#track').onchange = (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) change(file);
  };
  panel.querySelector('.button').onkeydown = (event) => {
    if (event.key === 'Enter') panel.querySelector('#track').click();
  };
  panel.querySelector('#default').onclick = () => change(null);
}

function openHelp() {
  show(`<h2>操作说明</h2>
<p>电脑用 WASD 或方向键行走，按住 Shift 加速，空格跳跃，点击画面进入漫游，移动鼠标环顾，Esc 释放鼠标。手机用左下摇杆走动，滑动画面转向，右下角箭头跳跃。</p>
<p>点击物品，或对准它按 E。大相框和桌上相框可分别换照片，红色贺卡可以写祝福，旋转木马可以换音乐。上传的照片和较大的音乐会在浏览器内自动压缩后再保存。</p>
<p>绕过相框，走到水边点亮烟花，再次点击同一盒即可停止。对岸还会定时绽放「2027」。按 Esc 关闭面板。</p>
<p>右上角的分享按钮可以把贺卡祝福、相框照片、音乐盒和当前时段打包成一条链接，朋友打开就能看到同样的跨年海边。链接 30 天内有效，请只分享给信任的人。</p>
<p>首次操作开启声音。照片、文字和音乐只存放在当前浏览器，清除网站数据后会丢失；时段与画质会自动记住。</p><div class="buttons"><button class="primary" id="ok">回到海边</button></div>`);
}

function openSettings(resize, resetCamera) {
  show(`<h2>场景设置</h2><h4>时光</h4><div class="tabs" id="time"><button>白天</button><button>傍晚</button><button>夜晚</button></div>
<label class="toggle">时间自动流动<input type="checkbox" id="auto"></label>
<h4>画质</h4><div class="tabs" id="quality"><button>流畅</button><button>均衡</button><button>精细</button></div>
<div class="buttons"><button id="home">回到起点</button><button class="primary" id="ok">完成</button></div>`);
  const auto = panel.querySelector('#auto');
  auto.checked = state.auto;
  auto.onchange = () => {
    state.auto = auto.checked;
    phasePause = 0;
    savePreferences();
  };
  const tabs = (selector, active, callback) => {
    const buttons = [...panel.querySelector(selector).children];
    const highlight = (index) => buttons.forEach((button, i) => button.classList.toggle('on', i === index));
    highlight(active);
    buttons.forEach((button, index) => {
      button.onclick = () => {
        highlight(index);
        callback(index);
      };
    });
  };
  tabs('#time', Math.round(state.phase), (value) => {
    state.phase = value;
    auto.checked = state.auto = false;
    phaseDirection = value === 2 ? -1 : 1;
    savePreferences();
  });
  tabs('#quality', state.quality, (value) => {
    state.quality = value;
    resize();
    savePreferences();
  });
  panel.querySelector('#home').onclick = () => {
    resetCamera();
    closePanel();
  };
}

let phasePause = 65;
let phaseDirection = 1;

function openShare() {
  const hasBig = !!stored.big;
  const hasSmall = !!stored.small;
  const hasTrack = !!stored.track;
  const message = greeting();
  const phase = Math.round(state.phase);
  const excerpt = message.trim().replace(/\s+/g, ' ').slice(0, 22);
  const option = (id, title, detail, enabled = true) => `<label class="share-opt${enabled ? '' : ' off'}"><span><b>${title}</b><small>${detail}</small></span><input type="checkbox" id="${id}" ${enabled ? 'checked' : ''} ${enabled ? '' : 'disabled'}></label>`;
  show(`<h2>分享这片海</h2>
<p>把此刻的贺卡祝福、相框照片和音乐盒打包成一条链接，朋友点开就能走进同一片跨年海滩。</p>
<div class="share-list">
${option('sh-msg', '贺卡祝福', excerpt ? `“${escapeHtml(excerpt)}${message.trim().length > 22 ? '…' : ''}”` : '默认祝福')}
${option('sh-big', '海边相框', hasBig ? '已放入照片 · 分享前会重新压缩' : '还没有换过照片，将使用默认画面', hasBig)}
${option('sh-small', '桌上相框', hasSmall ? '已放入照片 · 分享前会重新压缩' : '还没有换过照片，将使用默认画面', hasSmall)}
${option('sh-track', '音乐盒音乐', hasTrack ? `${escapeHtml(stored.track.name || '自定义音乐')} · ${formatBytes(stored.track.size || 0)}` : '还没有更换音乐，朋友会听到默认曲目', hasTrack)}
${option('sh-time', '当前时段', phaseNames[phase] || '傍晚')}
</div>
<p class="note">照片、音频都会先在浏览器内压缩再上传。链接 30 天内有效，任何拿到链接的人都能打开，请只分享给信任的人。</p>
<div class="buttons"><button class="primary" id="sh-go">生成分享链接</button></div>
<div id="sh-out" hidden><div class="share-box"><input id="sh-link" readonly aria-label="分享链接"><button class="primary" id="sh-copy">复制</button></div><p class="note" id="sh-info"></p><div class="buttons"><button id="sh-sys" hidden>系统分享</button><button id="sh-new">调整内容再生成</button></div></div>`);
  const get = (selector) => panel.querySelector(selector);
  const generate = get('#sh-go');
  const output = get('#sh-out');
  const link = get('#sh-link');
  const info = get('#sh-info');
  const copy = get('#sh-copy');
  const system = get('#sh-sys');
  let currentLink = '';
  let copyTimer;
  if (navigator.share) system.hidden = false;

  generate.onclick = async () => {
    if (generate.disabled) return;
    generate.disabled = true;
    generate.textContent = '正在压缩整理…';
    try {
      const payload = { v: 1, t: Date.now() };
      const included = [];
      if (get('#sh-msg').checked) {
        payload.message = message;
        included.push('祝福');
      }
      if (get('#sh-time').checked) {
        payload.phase = state.phase;
        included.push(`${phaseNames[phase] || '傍晚'}时段`);
      }
      for (const [id, key, title] of [['#sh-big', 'big', '海边相框'], ['#sh-small', 'small', '桌上相框']]) {
        if (get(id).checked && stored[key]) {
          const image = await photoForShare(stored[key]);
          payload[key] = { type: image.type, data: await fileToBase64(image) };
          included.push(title);
        }
      }
      if (get('#sh-track').checked && hasTrack) {
        if (stored.track.size > 9 * 1024 * 1024) throw new Error('音乐文件超过 9 MB，不适合随链接分享');
        payload.track = {
          name: stored.track.name || 'music.webm',
          type: stored.track.type || 'audio/webm',
          data: await fileToBase64(stored.track),
        };
        included.push('音乐盒');
      }
      const result = await createShareLink(payload);
      currentLink = result.url;
      link.value = currentLink;
      copy.textContent = '复制';
      info.textContent = (result.kind === 'cloud'
        ? `已上传 ${formatBytes(result.size)} 压缩数据，链接 30 天内有效。`
        : `离线链接：内容全部编码在链接里（${formatBytes(result.size)}），没有服务器也能打开，但链接较长。`)
        + (included.length ? `包含：${included.join('、')}。` : '');
      output.hidden = false;
      generate.textContent = '已生成 · 再生成一条';
      output.scrollIntoView({ block: 'nearest' });
      toast('分享链接已生成');
    } catch (error) {
      generate.textContent = '重新生成分享链接';
      toast(error?.message || '生成失败，请稍后重试');
    } finally {
      generate.disabled = false;
    }
  };
  copy.onclick = async () => {
    if (!currentLink) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(currentLink);
      copied = true;
    } catch {
      // 下面的选中复制适用于非安全上下文。
    }
    if (!copied) {
      link.focus();
      link.select();
      try { copied = document.execCommand('copy'); } catch { /* 用户可手动复制 */ }
    }
    if (copied) {
      copy.textContent = '已复制 ✓';
      toast('分享链接已复制，发给朋友吧');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { copy.textContent = '复制'; }, 2000);
    } else toast('复制失败，请长按链接手动复制');
  };
  system.onclick = () => navigator.share({
    title: '暮海花火 · 2027',
    text: '来这片跨年海滩看看我的祝福',
    url: currentLink,
  }).catch(() => {});
  get('#sh-new').onclick = () => {
    output.hidden = true;
    panel.scrollTop = 0;
  };
}

function activate(target, fireworks) {
  if (panel.open) return;
  const { id } = target;
  if (id === 'big' || id === 'small') openPhoto(id);
  if (id === 'card') openCard();
  if (id === 'music') openMusic();
  if (id.startsWith('rack')) {
    const running = fireworks.toggleRack(Number(id.slice(-1)));
    toast(running ? '已点燃 · 抬头观赏，再次点击烟花盒停止' : '已停止发射');
  }
}

async function loadKeepsakes() {
  try {
    await openStorage();
  } catch {
    // 无 IndexedDB 时仍读取分享内容，并保留在当前页面的内存中。
  }
  const imported = [];
  try {
    const payload = await readSharePayload();
    if (payload) {
      if (typeof payload.message === 'string' && payload.message.length <= 400) {
        if (await save('message', payload.message)) imported.push('贺卡祝福');
      }
      for (const [key, title] of [['big', '海边相框'], ['small', '桌上相框']]) {
        const image = payload[key];
        if (!image || typeof image.data !== 'string' || image.data.length > 4 * 1024 * 1024) continue;
        const type = /^image\/(webp|jpeg|png)$/.test(image.type) ? image.type : 'image/webp';
        if (await save(key, base64ToBlob(image.data, type))) imported.push(title);
      }
      const track = payload.track;
      if (track && typeof track.data === 'string' && track.data.length <= 12 * 1024 * 1024) {
        const type = typeof track.type === 'string' && /^audio\/[\w.+-]+$/.test(track.type) ? track.type : 'audio/webm';
        const name = (typeof track.name === 'string' ? track.name : 'shared-music.webm').slice(0, 80);
        const file = new File([base64ToBlob(track.data, type)], name, { type });
        if (await save('track', file)) imported.push('音乐盒');
      }
      if (typeof payload.phase === 'number' && payload.phase >= 0 && payload.phase <= 2) {
        state.phase = payload.phase;
        state.auto = false;
        savePreferences();
        imported.push(`${phaseNames[Math.round(payload.phase)] || '傍晚'}时段`);
      }
    }
  } catch (error) {
    toast(error.message || '分享内容读取失败', 3800);
  }

  for (const key of ['message', 'big', 'small', 'track']) {
    try {
      const value = stored[key] = await readStored(key);
      if (!value || key === 'message') continue;
      if (key === 'track') await audio.replace(value);
      else await applyPhoto(key, value);
    } catch {
      // 单个损坏文件不影响其他内容载入。
    }
  }
  if (imported.length) toast(`已载入好友分享：${imported.join('、')}`, 4500);
}

export function createUI({ camera, fireworks, resize, resetCamera }) {
  frameUpdates.push((time, delta) => {
    if (!state.auto) return;
    if (phasePause > 0) {
      phasePause -= delta;
      return;
    }
    state.phase = Math.min(2, Math.max(0, state.phase + phaseDirection * delta / 95));
    if (state.phase === 0 || state.phase === 2) {
      phaseDirection *= -1;
      phasePause = 42;
      savePreferences();
    }
  });
  audio.bindMusicPosition(musicPosition, camera);
  panel.oncancel = (event) => {
    event.preventDefault();
    closePanel();
  };
  panel.querySelector('.close').onclick = closePanel;
  panel.onclick = (event) => {
    if (event.target !== panel) return;
    const bounds = panel.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closePanel();
  };
  panel.addEventListener('click', (event) => {
    if (event.target.id === 'ok') closePanel();
  });
  updateAudioButton();
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('#audio')) startAudio();
  }, { capture: true });
  document.addEventListener('keydown', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('#audio')) startAudio();
  });
  $('#audio').onclick = () => {
    if (audioStarted) audio.toggle();
    else startAudio();
    updateAudioButton();
  };
  $('#share').onclick = openShare;
  $('#help').onclick = openHelp;
  $('#settings').onclick = () => openSettings(resize, resetCamera);
  if (isCoarsePointer) $('#hint').innerHTML = '<span>摇杆移动</span><span>滑动环顾</span><span>轻触互动</span>';
  addEventListener('pagehide', savePreferences);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) savePreferences();
  });

  return {
    toast,
    activate: (target) => activate(target, fireworks),
    close: closePanel,
    async initialize() {
      try {
        await loadKeepsakes();
      } catch {
        toast('部分本地内容无法读取，可以重新选择文件');
      }
    },
  };
}
