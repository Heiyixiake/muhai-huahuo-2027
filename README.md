# 暮海花火 · 2027

一个 3D 海边跨年互动场景：进入暮色海岸漫游、点亮烟花、写祝福、换照片与音乐，并生成分享链接。

## 两个入口

项目同时保留两个版本，互不影响：

| 版本 | 用途 | 启动方式 | 地址 |
| --- | --- | --- | --- |
| 稳定版 | 已验证的线上镜像，用于随时回看和还原 | 双击 `start.cmd`，或运行 `npm run stable` | http://localhost:4173 |
| 源码版 | Vite + Three.js 模块化工程，用于阅读、修改和继续开发 | 双击 `dev.cmd`，或按下文命令运行 | http://localhost:5173 |

终端窗口只是本地服务器。使用时保持窗口打开，关闭窗口就会停止本地网站。

## 运行源码版

需要 Node.js 18 或更高版本。首次运行：

```bash
npm install
npm run mirror
npm run dev
```

- `npm install`：安装 Three.js、Vite 和音频封装依赖。
- `npm run mirror`：可选，使用 `ASSET_ORIGIN` 指定的站点补齐 `site/` 中的模型、贴图、环境光和音效；仓库已自带完整素材，通常无需执行。
- `npm run dev`：启动源码开发服务器，修改 `src/` 后浏览器会自动更新。

以后只需运行 `npm run dev`。`dev.cmd` 会自动检查依赖和缺失音效，无需每次重复下载。

## 构建

```bash
npm run build
npm run preview
```

构建结果位于 `dist/`。入口是源码版；原稳定版入口同时保留为 `dist/stable.html`，原始打包文件与素材也一并保留，便于对照和回退。

## 源码结构

```text
muhai-huahuo-2027/
├── index.html                 # 源码版页面与 HUD
├── src/
│   ├── main.js                # 初始化顺序与渲染主循环
│   ├── config.js              # 相机、素材清单、时段和固定随机种子
│   ├── core/
│   │   ├── assets.js          # 模型、贴图与环境光加载
│   │   ├── renderer.js        # 渲染器、Bloom、SMAA 与尺寸管理
│   │   ├── controls.js        # 键鼠/触屏漫游、碰撞、脚印和互动检测
│   │   └── audio.js           # 海浪、脚步、音乐盒和空间烟花音效
│   ├── scene/
│   │   ├── terrain.js         # 天空、光照、海面反射、沙滩 shader
│   │   ├── foreground.js      # 大相框、桌椅、贺卡、音乐盒和摆件
│   │   ├── background.js      # 棕榈、小屋、岸线、海鸥与帆船
│   │   ├── fireworks.js       # 礼花盒、粒子烟花、2027 字样和烟雾
│   │   ├── primitives.js      # 通用几何、模型放置和场景注册
│   │   └── canvas-textures.js # Canvas 贴图
│   └── ui/
│       ├── panels.js          # 设置、帮助、贺卡、相框、音乐和分享面板
│       ├── customize.js       # 图片/音频压缩与 IndexedDB 保存
│       └── share.js           # 云端与离线分享链接
├── site/                      # 原稳定版及全部原始素材，请勿作为源码修改
├── scripts/
│   ├── mirror.mjs             # 补齐原始静态资源
│   └── serve.mjs              # 零依赖稳定版服务器
├── start.cmd                  # 稳定版入口
└── dev.cmd                    # 源码版入口
```

视觉参数、模型摆放、固定随机种子和 shader 均按稳定版还原。调整画面时优先修改 `src/config.js` 或对应的场景模块，不要改动 `site/` 中的压缩产物。

## 互动

- 电脑：WASD / 方向键移动，Shift 加速，空格跳跃，点击画面锁定鼠标，Esc 释放。
- 手机：左下摇杆移动，滑动画面环顾，右下按钮跳跃。
- 点击物品或对准后按 E：更换两张相框照片、编辑贺卡、替换音乐盒音乐。
- 走到水边点击烟花盒可开始或停止发射；对岸会自动燃放烟花和「2027」字样。
- 设置中可切换白天、傍晚、夜晚和画质；照片、祝福与音乐保存在当前浏览器。

## 许可

本项目按 [MIT](./LICENSE) 许可开源。第三方模型、贴图、字体和音频若来自外部资源库，请按各自许可在发布前补充署名。
