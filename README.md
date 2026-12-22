# 暮海花火 · 2027

一个 3D 海边跨年互动场景的本地镜像：进入暮色海岸漫游、点亮烟花、写祝福、换照片与音乐，并生成分享链接。

线上版本：https://muhai-huahuo-2027.pages.dev/

## 项目结构

```
muhai-huahuo-2027/
├── site/                 # 镜像输出目录（运行 mirror 后生成，由静态服务器托管）
│   ├── index.html
│   ├── assets/           # 打包后的 JS / CSS
│   ├── *.glb             # 3D 模型
│   ├── *.webp            # 贴图
│   └── light.hdr         # 环境光照
├── scripts/
│   ├── mirror.mjs        # 从线上站点拉取完整静态资源
│   └── serve.mjs         # 零依赖静态服务器
├── package.json
├── LICENSE
└── README.md
```

## 本地运行

需要 Node.js 18 或以上（内置 `fetch`）。

```bash
# 1. 拉取线上站点到 site/
npm run mirror

# 2. 启动本地预览
npm run dev
```

打开 http://localhost:4173 即可。

`mirror.mjs` 会先抓取 `index.html`，再从 HTML / CSS / JS 文本中自动解析出所有被引用的模型、贴图、音频、字体等资源路径，逐个下载到本地，因此后续版本新增素材也能被自动覆盖到。

## 说明

- 页面为单入口 3D 场景，`index.html` 只挂载一个 `#world` canvas，全部渲染与交互逻辑都在 `assets/index-*.js` 中。
- 场景内的模型、贴图、光照资源均以站点根路径引用，所以本地预览必须**从 `site/` 目录作为网站根目录启动**，不能直接双击 `index.html`。
- 若部署到 GitHub Pages，请把站点放在仓库根路径（即 `用户名.github.io` 仓库），或使用自定义域名 / Cloudflare Pages 等以 `/` 为根的平台；项目子路径（`用户名.github.io/仓库名/`）会导致根路径资源 404。

## 开源到 GitHub

```bash
git init
git add .
git commit -m "chore: 初始化暮海花火 2027 本地镜像"
git branch -M main
git remote add origin https://github.com/<你的用户名>/muhai-huahuo-2027.git
git push -u origin main
```

也可使用 GitHub CLI：

```bash
gh repo create muhai-huahuo-2027 --public --source=. --remote=origin --push
```

## 许可

本项目及素材由作者本人拥有，按 [MIT](./LICENSE) 许可开源。第三方模型、贴图与字体若来自外部资源库，请按各自许可在发布前补充署名。
