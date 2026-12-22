export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function base64ToBlob(base64, type) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function compress(bytes) {
  if (!('CompressionStream' in window)) {
    throw new Error('当前浏览器不支持压缩，请升级浏览器后再分享');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decompress(bytes) {
  if (!('DecompressionStream' in window)) throw new Error('当前浏览器无法读取分享内容');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function createShareLink(payload) {
  const packed = await compress(new TextEncoder().encode(JSON.stringify(payload)));
  const base = location.href.split(/[?#]/)[0];
  try {
    const response = await fetch('./api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: packed,
    });
    if (response.ok) {
      const result = await response.json();
      if (result && typeof result.id === 'string') {
        return { url: `${base}?s=${result.id}`, kind: 'cloud', size: packed.byteLength };
      }
    }
  } catch {
    // 静态托管没有分享 API 时，自动改用离线链接。
  }
  const suffix = `#s=${bytesToBase64Url(packed)}`;
  if (suffix.length > 300000) {
    throw new Error('云端分享服务暂不可用，且内容过大无法生成离线链接');
  }
  return { url: base + suffix, kind: 'offline', size: suffix.length };
}

export async function readSharePayload() {
  const id = new URLSearchParams(location.search).get('s');
  const offline = location.hash.startsWith('#s=') && location.hash.length > 4 ? location.hash.slice(3) : '';
  if (!id && !offline) return null;
  const clearUrl = () => {
    try {
      history.replaceState(null, '', location.pathname);
    } catch {
      // 某些内嵌浏览器不允许修改地址，不影响本次读取。
    }
  };
  if (id && !/^[A-Za-z0-9_-]{6,48}$/.test(id)) {
    clearUrl();
    throw new Error('分享链接格式不完整');
  }

  let packed = null;
  if (id) {
    try {
      const response = await fetch(`./api/share/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (response.ok) packed = new Uint8Array(await response.arrayBuffer());
      else if (response.status === 404) {
        clearUrl();
        throw new Error('这条分享链接已过期或不存在');
      }
    } catch (error) {
      if (error.message.includes('过期')) throw error;
    }
  } else {
    try {
      packed = base64UrlToBytes(offline);
    } catch {
      clearUrl();
      throw new Error('分享内容无法解析，链接可能不完整');
    }
  }
  if (!packed) {
    clearUrl();
    throw new Error('分享服务暂时不可用，请稍后再试');
  }

  try {
    const unpacked = await decompress(packed);
    if (unpacked.length > 16 * 1024 * 1024) throw new Error('size');
    const payload = JSON.parse(new TextDecoder().decode(unpacked));
    if (!payload || payload.v !== 1) throw new Error('version');
    clearUrl();
    return payload;
  } catch {
    clearUrl();
    throw new Error('分享内容无法解析，链接可能不完整');
  }
}
