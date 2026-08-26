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





## 开机自动启动

已完成的配置
启动脚本 scripts/windows/autostart.bat

固定 PORT=18908、STRICT_PORT=1（端口被占且不是 ORACLE 时会报错，不会自动换端口）
若已在运行则跳过
首次缺少前端构建时会自动执行 web:build
日志：logs/autostart.log
后台静默启动 scripts/windows/autostart-hidden.vbs（无黑窗口）

开机自启已安装

已在 Windows 启动文件夹 创建快捷方式 ORACLE.lnk
你登录后会自动启动 ORACLE
访问地址：http://127.0.0.1:18908/

使用说明
操作	命令
重新安装自启
双击 scripts\windows\install-autostart.bat
取消自启
双击 scripts\windows\uninstall-autostart.bat
手动启动（同自启逻辑）
双击 scripts\windows\autostart.bat

注意事项
首次使用前请确保已执行过 npm install 和 npm run db:migrate
若要用真实 AI，请配置 .dev.vars 里的 AI_API_KEY
计划任务（可延迟 45 秒启动）需要管理员权限，当前环境未装上；启动文件夹方式已生效，一般够用
若要计划任务，可右键以管理员身份运行 install-autostart.bat
下次登录 Windows 后，ORACLE 会在后台自动起来，浏览器打开 http://127.0.0.1:18908/ 即可。