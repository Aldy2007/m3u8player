# m3u8player

一个纯前端 m3u8 播放器，基于 Vue 3 + TypeScript + Vite + hls.js + Element Plus。

## 本地开发

1. 安装依赖

```bash
npm install
```

2. 启动开发服务

```bash
npm run dev
```

3. 构建生产版本

```bash
npm run build
```

## 部署到 Vercel

本项目已包含 Vercel 所需配置文件：

- vercel.json
- package.json（含 build 脚本）

### 方式一：Vercel 控制台导入（推荐）

1. 把代码推送到 GitHub 仓库。
2. 登录 Vercel，点击 Add New -> Project。
3. 选择本仓库并导入。
4. Build and Output Settings 使用以下值（通常会自动识别）：
	- Framework Preset: Vite
	- Build Command: npm run build
	- Output Directory: dist
5. 点击 Deploy。

### 方式二：Vercel CLI

```bash
npm i -g vercel
vercel
vercel --prod
```

## 说明

- 这是纯前端播放器，播放与预取依赖目标资源的 CORS 策略。
- 若目标 m3u8 或 ts 分片未允许跨域，浏览器会报错，界面会提示 CORS 或网络问题。
- 预取策略通过提前发起分片请求实现，命中缓存受浏览器策略影响，不保证 100%。