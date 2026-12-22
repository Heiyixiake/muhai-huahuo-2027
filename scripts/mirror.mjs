// 把指定站点完整镜像到本地 site/ 目录。
// 用法: ASSET_ORIGIN=https://your-site.example node scripts/mirror.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ORIGIN = (process.env.ASSET_ORIGIN || '').replace(/\/$/, '');
if (!ORIGIN) {
  console.error('请先设置环境变量 ASSET_ORIGIN（例如 ASSET_ORIGIN=https://your-site.example）。');
  process.exit(1);
}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'site');

// 从线上实际网络请求抓到的完整资源清单。
// 模型名在打包代码里是拼接出来的（["merry","odin",...].map(n => `${n}.glb`)），
// 正则扫描扫不到，所以必须显式列出。
const MANIFEST = [
  'assets/index-BvtAYGGi.js',
  'assets/index-B9aTk-7c.css',

  // 3D 模型
  'merry.glb',
  'odin.glb',
  'goldcake.glb',
  'rocket.glb',
  'gull.glb',
  'palm.glb',
  'yacht.glb',
  'portrait.glb',
  'bungalow.glb',
  'tiki.glb',
  'lifeguard.glb',
  'umbrella.glb',
  'surf.glb',
  'lounger.glb',
  'letter.glb',
  'pier.glb',
  'monstera.glb',
  'fern.glb',
  'food_apple_01.glb',
  'modern_arm_chair_01.glb',
  'wooden_lantern_01.glb',
  'lambis_shell.glb',
  'bananas.glb',

  // 贴图
  'coastline.webp',
  'windows.webp',
  'ripples.webp',
  'sand.webp',
  'relief.webp',
  'height.webp',
  'noise.webp',
  'palm_bark.webp',
  'rough_linen.webp',
  'day.webp',
  'sunset.webp',

  // 环境光照与音频
  'light.hdr',
  'tide.mp3',
  'bang_02.mp3',
  'bang_06.mp3',
  'fw_01.mp3',
  'fw_02.mp3',
  'fw_03.mp3',
  'fw_04.mp3',
  'fw_05.mp3',
  'fw_06.mp3',
];

const BINARY_EXT = /\.(glb|gltf|hdr|exr|webp|png|jpe?g|avif|gif|svg|ico|mp3|ogg|wav|m4a|woff2?|ttf|otf|json|wasm|basis|ktx2|bin)$/i;

const queue = [...MANIFEST];
const seen = new Set(queue);

function enqueue(path) {
  const clean = path.replace(/^\.?\//, '').split('?')[0];
  if (!clean || clean.startsWith('http') || clean.startsWith('data:')) return;
  if (seen.has(clean)) return;
  seen.add(clean);
  queue.push(clean);
}

async function fetchText(path) {
  const res = await fetch(`${ORIGIN}/${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function fetchBinary(path) {
  const res = await fetch(`${ORIGIN}/${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// 额外补充扫描：JS / CSS 里出现的其他带扩展名资源
function collectRefs(text) {
  for (const m of text.matchAll(/["'`(]((?:\.?\/)?[\w@.\-/]+\.(?:glb|gltf|hdr|exr|webp|png|jpe?g|avif|gif|svg|ico|mp3|ogg|wav|m4a|woff2?|ttf|otf|json|wasm|basis|ktx2|bin))["'`)]/gi)) {
    const p = m[1];
    if (p.startsWith('data:') || /^https?:/i.test(p)) continue;
    enqueue(p);
  }
}

async function main() {
  console.log(`Source: ${ORIGIN}`);
  await mkdir(SITE, { recursive: true });

  let ok = 0;
  let failed = 0;
  const failures = [];

  // index.html 先落盘
  try {
    const html = await fetchText('index.html');
    await writeFile(join(SITE, 'index.html'), html);
    console.log('  ok index.html');
    ok += 1;
    collectRefs(html);
  } catch (err) {
    console.error(`  x index.html - ${err.message}`);
    process.exit(1);
  }

  const done = new Set(['index.html']);

  while (queue.length) {
    const path = queue.shift();
    if (done.has(path)) continue;
    done.add(path);

    const target = join(SITE, path);
    await mkdir(dirname(target), { recursive: true });

    try {
      if (BINARY_EXT.test(path)) {
        const buf = await fetchBinary(path);
        await writeFile(target, buf);
        console.log(`  ok ${path} (${(buf.length / 1024).toFixed(0)} KB)`);
        ok += 1;
      } else {
        const text = await fetchText(path);
        await writeFile(target, text);
        console.log(`  ok ${path} (${(text.length / 1024).toFixed(0)} KB)`);
        ok += 1;
        collectRefs(text);
      }
    } catch (err) {
      failed += 1;
      failures.push(`${path} - ${err.message}`);
      console.warn(`  x ${path} - ${err.message}`);
    }
  }

  console.log(`\nDone: ${ok} ok, ${failed} failed`);
  if (failures.length) {
    console.log('Failed list:');
    for (const f of failures) console.log(`  ${f}`);
  }
  console.log(`Output: ${SITE}`);
  console.log('Next: node scripts/serve.mjs');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
