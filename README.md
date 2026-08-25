# ORACLE

全球信息采集与智能摘要系统（V0.1）

## 开发原则

Local First：先在本地跑通，再部署 Cloudflare。

## 当前阶段

Phase 5 — Dashboard（Vue 3 + Element Plus）

```bash
npm install
npm run db:migrate
npm run collector:run
npm run ai:process
npm run dev
```

`npm run dev` 会先构建 `web/`，再启动 Wrangler（Assets 目录为 `web/dist`）。

默认端口：**18803**（被占用则自动后延到 18804、18805…）。  
临时指定：`PORT=18810 npm run dev`

打开：http://127.0.0.1:18803/（或终端提示的实际端口）

前端热更新开发（需另开终端已有 API）：

```bash
npm run web:dev
```

默认代理 `/api` → `http://127.0.0.1:18803`。

API：`/api/health`、`/api/articles`、`/api/stats`、`/api/sources`、`/api/queue`
