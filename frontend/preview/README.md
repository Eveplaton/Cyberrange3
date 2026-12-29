# Cyberrange V4 本地设计预览

在 frontend 目录运行。需要 Node 24+、已安装的项目依赖与本机 Chrome。

```powershell
node preview/build.mjs
node preview/test.mjs
```

双击 preview/dist/Cyberrange-V4.html，无需服务或网络。点击头像切换身份。所有操作都使用内存数据，刷新后重置。答题使用题面显示的示例 Flag。后台仅开放赛事列表和赛事回收站。

生成同屏对比时，先确认 frontend/dist 中是旧版网站的本地构建。运行以下命令。脚本用 Playwright 拦截旧版请求，返回本地样例，旧版使用赛事管理权限以避免请求 Docker 监控服务。

```powershell
node preview/baseline.mjs
node preview/compare.mjs
```

所有脚本均接受一个可选参数作为输出目录。对比页与预览页放在同一目录即可互相跳转到预览。生产入口不加载上述代码，V4 功能对接等待设计定稿。
