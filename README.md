# 💧 照片水印工具

一款**纯前端在线照片水印工具**，所有图片处理在浏览器本地完成，不会上传到任何服务器，完全保护您的隐私。

## ✨ 功能特性

- 📝 **文字水印** - 自定义水印文字、字体、字号、颜色、字重
- 🖼️ **Logo 水印** - 支持上传透明 PNG Logo，可调整大小比例
- 📍 **9 点定位** - 左上/上中/右上、左中/正中/右中、左下/下中/右下
- 🔄 **平铺模式** - 水印铺满整张图片，可调节间距
- 🎚️ **水印显示** - 透明度、旋转角度、内边距自由调节
- 📦 **批量处理** - 一键批量导出 ZIP 压缩包
- 🎨 **实时预览** - 所有设置变更立即在 Canvas 上预览
- 🔒 **隐私安全** - 纯本地处理，图片不上传
- 📱 **响应式设计** - 适配桌面、平板、手机端

## 🖥️ 界面预览

**主界面（Material 3 三栏布局）**

<img src="assets/screenshots/main-ui.png" alt="主界面" width="100%" />

**文字水印设置 Tab**

<img src="assets/screenshots/text-watermark.png" alt="文字水印" width="100%" />

**位置/显示设置 Tab**

<img src="assets/screenshots/position-tiled.png" alt="位置与平铺" width="100%" />

**导出设置 Tab**

<img src="assets/screenshots/out.png" alt="导出设置" width="100%" />

## 🚀 快速开始

### 方式一：直接打开

最简单的方式，**双击 `index.html`** 即可在浏览器中运行。

### 方式二：本地服务器（推荐）

某些浏览器对 `file://` 协议有限制，建议启动本地 HTTP 服务器：

```bash
# Python 3
python3 -m http.server 8080

# Node.js
npx serve .
```

然后在浏览器打开 <http://localhost:8080>

### 方式三：部署到静态托管

项目是纯静态的，可以直接部署到 GitHub Pages、Vercel、Netlify 等。

## 📖 使用指南

### 1. 上传图片

- 点击左侧「+」按钮选择图片
- 或直接拖拽图片到中间预览区
- 支持 PNG、JPG、WebP、GIF、BMP 格式

### 2. 设置水印

切换右侧面板的 4 个 Tab：

| Tab | 说明 |
|-----|------|
| **文字水印** | 设置水印文字、字体、字号、颜色、字重 |
| **Logo 水印** | 上传 Logo 图片，调整显示比例 |
| **位置/显示** | 单张位置 / 平铺模式、透明度、旋转角度 |
| **导出设置** | 输出格式（PNG/JPEG/WebP）、压缩质量 |

### 3. 导出下载

- **下载当前图** - 导出当前选中的单张图片
- **批量下载 ZIP** - 将所有图片打包为 ZIP 压缩包下载

## 🛠️ 技术栈

| 类别 | 技术 |
|------|------|
| 框架 | 纯原生 HTML + CSS + JavaScript（零依赖） |
| 渲染 | Canvas 2D API |
| 打包 | [JSZip](https://stuk.github.io/jszip/) (CDN 加载) |
| 设计 | Material Design 3 |
| 构建 | 无需构建工具 |

## 📁 项目结构

```
photowatermark/
├── index.html          # 主页面（结构）
├── css/
│   └── style.css       # Material 3 样式表
├── js/
│   ├── watermark.js    # 水印绘制核心模块（Canvas 渲染）
│   ├── export.js       # 导出下载模块（单图 + 批量 ZIP）
│   └── main.js         # 主逻辑入口（图片管理、UI 交互）
├── assets/
│   ├── favicon.svg     # 网站图标
│   └── screenshots/    # 截图目录（请手动放入项目截图）
└── .gitignore
```

## 🔐 隐私声明

**本项目不收集任何用户数据。** 所有图片处理均在您的浏览器本地完成：

- 图片文件通过 `FileReader` API 读取为内存中的 `HTMLImageElement`
- 水印渲染在 `Canvas` 对象上进行
- 导出下载通过 `Blob` + `URL.createObjectURL` 触发浏览器下载

全程不发起任何网络请求，不会访问任何后端服务。

## 📄 License

MIT License - 详见 [LICENSE](LICENSE) 文件

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## ⭐ 支持

如果这个项目对你有帮助，请给个 Star ⭐
