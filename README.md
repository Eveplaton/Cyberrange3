<div align="center">

<img src="frontend/public/mark.svg" width="56" alt="Cyberrange">

# Cyberrange V5.1 · Wagner

**面向高校 CTF 竞赛与日常实训的网络安全靶场**

React · TypeScript · Vite　/　FastAPI · SQLite　/　Docker

[界面预览](#gallery) · [第一次部署](#start) · [动态环境](#labs) · [办一场比赛](#contest) · [备份与升级](#backup) · [常见问题](#faq)

</div>

![Cyberrange 深色访客首页，晶体与旗帜周围的方向按钮可直达题库](docs/screenshots/welcome.png)

Cyberrange 将日常训练和正式比赛放在同一套平台中。选手可以从首页继续比赛、返回正在运行的环境，或按方向刷题。教师可以维护公共题库，组织个人赛或团队赛，从报名审核一直管理到赛后 WriteUp 评审。

> **第一次试用**　想先看完整办赛流程，可直接[启动基础版](#compose)。需要每人独立或队伍共享的动态题，再[启用 Docker 调度服务](#labs)。只想修改前端或 API，请看[本地开发](#dev)。

<a id="gallery"></a>

## 界面预览

下面展示的是 V4.0 前端在演示数据下的实际页面。截图中的账号、赛事、题目及成绩仅用于展示，部署时不会导入这些数据。点击图片可查看原图。

**选手主页**　比赛倒计时、环境状态和练习进度同屏展示。山形网格上的悬浮按钮会直接打开对应分类的题库。

![浅色选手主页，继续比赛、我的环境及练习进度](docs/screenshots/dashboard.png)

| 题库 · 按方向、难度和状态筛选 | 比赛大厅 · 按赛程浏览赛事 |
| :--- | :--- |
| [![选手题库](docs/screenshots/practice.png)](docs/screenshots/practice.png) | [![比赛大厅](docs/screenshots/lobby.png)](docs/screenshots/lobby.png) |
| **比赛现场 · 分组题卡、积分和排名** | **管理工作台 · 赛事、题库与 Docker 资源** |
| [![比赛现场](docs/screenshots/arena.png)](docs/screenshots/arena.png) | [![管理工作台](docs/screenshots/admin.png)](docs/screenshots/admin.png) |

## V5.1 Wagner 学习助教

登录后点击屏幕下方的几何球唤醒 Wagner。球体平时半隐藏在屏幕边缘，悬停或键盘聚焦可完整显示，手机轻点直接打开。拖动松手后自动吸附至最近的左右边缘，方向键也可调整位置，本机记住停靠位置。再次点击球体可收起对话并保留草稿。进入已发布练习时会自动切换题目上下文。通过对话框的展开按钮或头像菜单进入完整工作区。已保存的对话可从两处继续。进入比赛中或封榜中的已审核选手不能使用助教或读取历史。

### Wagner 动态几何球

球面线条和光点由 Canvas 实时绘制，随鼠标、交互和语音变化。系统设置减少动态效果时停止旋转、跟随和声音脉动。点对话框的音符播放中文问候，已完成的回答可使用设备本地普通话语音朗读。进入 frontend 目录安装依赖后，执行 `node preview/pack-wagner.mjs` 可生成单文件离线预览 `preview/dist/Wagner.html`。

### 管理 Wagner 模型

使用内置 admin 进入「管理工作台 → 系统管理 → AI 模型」。点击「添加模型」，填写选手可见的名称、接入方式和服务端提供的模型 ID。保存后点击「测试连接」，通过后「设为默认」。测试会向模型发送一条固定短消息，云端可能计费。一次仅启用一个对话模型。保存、编辑、测试、切换、删除和读取本地列表均留痕。选手确认后才会将对话发送至新服务。

| 接入方式 | 填写方法 |
|---|---|
| Ollama | 先启动已安装的服务。默认选择 http://127.0.0.1:11434，点击「读取模型列表」或填写已安装模型 ID。使用原生 /api/chat 流式协议。 |
| 本地 · OpenAI 兼容 | 选择已批准的服务基础地址，默认有 1234、8001、8080 端口的 /v1 服务。可填写 API Key。发现接口需要认证时请手填模型 ID。 |
| DeepSeek | 基础地址固定，默认 deepseek-flash，填入 API Key。 |
| 云端 · OpenAI 兼容 | 输入供应商给出的 HTTPS 基础地址、模型 ID 和 API Key，使用标准 443 端口并支持流式 Chat Completions。系统追加 /chat/completions。 |

- 「本地」指运行 FastAPI 的机器或容器。内网或 Docker 服务需在后端设置 WAGNER_LOCAL_BASES，例如 `WAGNER_LOCAL_BASES=http://ollama:11434,http://llm:8000/v1`，用逗号分隔并重启后端。只授权可信的模型服务，确保后端能访问它。无需开放公网端口。后台不负责安装或下载模型。
- 「切换至离线」会停止发起新的模型对话，保留配置。修改使用中的配置前请先切换到其他模型或离线。更换服务地址需重新输入密钥。既有 DEEPSEEK_API_KEY 在列表中作为只读配置保留。模型管理适用于 Wagner 对话，原有本地分步提示按下文单独配置。
- 后台密钥用 Fernet 加密入库。建议在首次保存密钥前通过服务器机密配置提供 WAGNER_MASTER_KEY，使用 `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` 在受信环境生成并单独保管。否则服务首次保存密钥时在数据库旁创建 game.wagner.key。备份和迁移时需保留原密钥，避免与数据库一同对外分发。不要将密钥提交到仓库或粘贴到聊天中。
- 使用 `python -m backend.test_models` 运行隔离的模型注册与切换测试。

### 可选的环境变量配置

使用 [DeepSeek 开放平台](https://platform.deepseek.com/) 的 API Key。使用云端模型会产生供应商费用。不要把密钥发给他人、写到前端或提交到 Git。

本地开发时，先按下文安装依赖，在 PowerShell 7 中从项目根目录启动后端。密钥通过隐藏输入读取，仅在当前终端生效。

```powershell
$env:DEEPSEEK_API_KEY = Read-Host 'DeepSeek API Key' -MaskInput
try { python run.py } finally { Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue }
```

也可以将 DEEPSEEK_API_KEY 写入根目录已忽略的 .env 文件，每行使用无引号的 KEY=value 格式，重启后端生效。已有系统环境变量优先。

在另一个终端进入 frontend，执行 `npm.cmd ci` 和 `npm.cmd run dev`。如使用仓库 Compose，在根目录受保护的 .env 中增加 DEEPSEEK_API_KEY，仅 api 服务读入，保留已有密码和其他设置。重建前请先按下文备份。自定义部署需要单独将该变量传给 API 并更新前端和后端，反向代理应关闭 /api/wagner/chat 的响应缓冲，读取超时建议 120 秒。

- 默认不向云端发送消息。没有启用对话模型时仅显示离线学习建议，原有分步提示和可选 Ollama 仍可用。开启后需勾选同意再发送。使用 DeepSeek 时调用 [DeepSeek 的流式对话接口](https://api-docs.deepseek.com/zh-cn/)，模型为 deepseek-flash，可选择快速回答或深度思考。仅显示最终回答，支持停止生成。
- 请求包含用户输入、同一会话最近三轮、预设练习类型、难度、尝试阶段与预设提示。系统不自动发送题面、附件、账号、原始作答和标准答案。不要粘贴敏感数据。常见密钥和 Flag 格式会被拦截，无法识别所有敏感内容。用户文本与完成的回答保存在本站 SQLite，按账号隔离，每人最多 40 个会话，每会话 20 轮。删除记录仅针对在线数据库，已有备份和供应商处理的内容不在操作范围内。审计仅记录操作元数据。
- WAGNER_DAILY 默认为每人每天 20 次，WAGNER_TOTAL 默认为全站每天 200 次，取两者剩余额度的较小值。均按 UTC 日刷新，设为 0 停用。每个 API 进程最多 3 路并发，发起请求即扣次数，失败或停止也会计入。次数上限不代表金额上限。建议同时在供应商侧控制预算。
- 首次启用后用非参赛测试账号提问一个基础概念，检查流式回答、停止、历史恢复和删除。运行 `python -m backend.test_wagner` 可离线验证接口逻辑，不产生真实费用。

## V5.0 智能实训

### 个人推荐与练习助教

- 登录后在「个人中心 → 为你推荐」查看最多三道在架、当前版本尚未完成的题。先列出最近尝试过的题，再列出收藏，随后按方向已完成的最高难度推荐下一档。没有历史记录时优先从基础题开始。推荐依据可见，完成或下架后重新进入个人中心会更新。
- 在日常题库进入题目，选择「读懂题意」「梳理思路」或「检查结果」。日志分析、配置检查和时间线题提供对应方法，其余题使用通用学习提示。答对后切换到复盘提示。已通过报名的选手在比赛中及封榜中无法调用助教。助教不参与判题或计分。
- 「本地 AI 讲解」可选。未配置、模型繁忙或推理失败时保留分步提示。模型接收预设练习类型、难度、尝试阶段和预设提示，不读取账号、实际题面、附件、选手输入和标准答案。建议供学习参考。每个 API 进程同时只运行一次模型推理，缓存最近 128 组成功结果。
- 旧库首次启动时自动添加 workers、placements 两张表。升级前请备份。现有未分配节点的旧实例归主节点。没有扩展节点时继续单机运行。

### 在 Windows 本机启用可选模型

使用已安装的本地 Ollama 模型。先在单独终端启动 Ollama，已运行时跳过启动命令。确认本地有对应模型后，在仓库根目录的 PowerShell 设置变量并启动 API。前端按下文开发方式启动。

~~~powershell
# 终端 A
$env:OLLAMA_NO_CLOUD = "1"
ollama serve
~~~

~~~powershell
# 终端 B
ollama list
$env:CR_COACH_MODEL = "qwen2.5-coder:7b"
$env:LAB_LIMIT = "4"
python run.py
~~~

API 只连接自身网络空间的 127.0.0.1:11434。默认 Compose 未集成模型，容器内的回环地址指向该容器。小内存主机可直接保留分步提示模式。本地开发时在运行 Python 的终端设置变量，run.py 不会自动从 .env 读取 CR_COACH_MODEL。

### 多节点调度

仍使用一个主 Worker 和一个数据库。扩展节点是由运维预先接入的独立 Docker 引擎，主 Worker 通过本地 Unix Socket 访问。支持本机独立引擎或运维已建立的远端安全通道。平台不负责开通网络、建立通道或复制镜像。

1. 主机部署原有 Worker。对每个扩展节点，预先提供独立的 Docker Socket。以下例子假设主机上已有 /run/cyberrange-nodes/east.sock。只挂载可信节点的管理套接字到 Worker。API 和题目容器不需要这些挂载。
2. 在扩展引擎预装与主机镜像 ID 相同的 Linux 练习镜像。通过 Compose 覆盖文件补充以下配置。节点名由小写字母开头，可含小写字母、数字和短横线，最长 24 字符，local 为保留名。最多四个扩展节点。多个配置项用逗号分隔，例如 east:2,west:1。
3. API 与主 Worker 采用同样的 LAB_LIMIT。总上限仍由该值控制，单台扩展节点名额不能超过总上限。只有确认 Socket 就绪后再加载此配置。

~~~yaml
services:
  worker:
    environment:
      CR_NODES: "east:2"
    volumes:
      - type: bind
        source: /run/cyberrange-nodes/east.sock
        target: /run/cyberrange-nodes/east.sock
        bind:
          create_host_path: false
~~~

优先级仍是比赛优先、同级先申请先调度。对可用且有对应镜像的节点按已占名额比例择低分配，同等条件优先主节点。Web 环境通过本机 Socket 通信，固定在主节点。日志分析、配置检查和时间线题可以分配给扩展节点。主节点负责调度，主节点故障时不自动选举新主节点。

在「Docker 资源 → 资源概览」或「资源监控」查看节点。具有「管理环境」权限的用户可暂停或恢复扩展节点接单。维护前先暂停接单，等占用变为 0 后再断开。节点失联时保留已有实例和名额，避免重复启动。恢复相同节点名和原引擎的连接后再完成回收。不要把仍有实例的节点名改指其他引擎。CPU、内存、磁盘及网络拓扑仍来自主节点，实例历史按全局运行数统计。

## V4.3 数据可视化

### 赛事大屏

开赛后，裁判和审核通过的参赛者可通过比赛内的「赛事大屏」投屏。大屏展示最新公告、定时赛倒计时、排名、首解、赛题通过情况及前三名积分走势。点击图例可突出一条曲线。封榜后，曲线与首解、通过数均冻结在公开榜截止点。动态列表展示最近 50 条符合条件的得分。

赛后可拖动进度条回看，支持逐条 1×、2×、4× 和按时间压缩。时间压缩将两次得分间隔缩至原来的 1/60，每步最短 0.2 秒、最长 5 秒。使用结算名单和正式得分记录，排除答错和复现。点击「最终结果」回到结算状态。

### 教学分析

在管理工作台的「题库管理 → 教学分析」查看。管理员可通过「账号与权限」为教师授予独立的「查看教学分析」权限。

- **日常练习** 可选择近 7、30、90 个北京时间自然日（含今天），只分析当前在架版本。更换版本或下架后，统计范围会变化。
- **已结束赛事** 同时要求该赛事的管理权限。统计全场正式提交，排除复现。团队赛按队去重，个人赛按人去重。进行中和封榜中的比赛无法查询。
- **逐题分析** 按尝试后尚未通过的人数或队数降序排列。通过率以该时段尝试过该题的不同参赛单位为分母。方向和未通过筛选只作用于明细，顶部汇总保持全范围。接口仅返回聚合数据，不返回选手账号和答案。

### 资源监控

具有「查看资源监控」权限后，从「Docker 资源 → 资源监控」进入。可查看 CPU、内存、数据盘、实例数，切换近 1、6、24 小时，指向图表查看分钟值。以 Worker 采样为准，每分钟保留最近一次采样，均值不计缺失值。没有采样的时段留空。

页面在前台每 5 秒读取一次快照。Worker 离线、快照超过 40 秒、申请排队、任一主机指标达到 85% 会在页面内提示。阈值只用来提醒，不自动回收实例或发送外部消息。离线时仍可查看已有历史采样。启动方法见[动态环境](#labs)。

## V4.2 学习与成长

登录后从头像菜单或首页「练习进度」进入[个人中心](http://127.0.0.1:5173/#/growth)。在个人中心可以查看练习进度、连续练习天数、收藏和已通过审核的报名数。

- **练习热力图** 展示最近 112 天的个人练习提交，按北京时间分日。每格分别对应 0、1–2、3–5、6–9 和 10 次以上，点击可查看具体日期与次数。包含答错、重复提交和已下架练习的历史记录，不包含正式比赛。连续练习从今天向前计算。
- **能力雷达** 展示已完成题数占当前上架题数的比例，反映各方向练习覆盖度。按题量分组，每组最多六个方向，少于三个时以数字呈现。点击方向切换路线。
- **学习路线** 从入门、简单、中等到困难，未分级题目排在末尾。按方向或收藏筛选，点击下一题直达练习。返回个人中心时自动跳过已完成题目。所选方向按账号保存在当前浏览器，收藏和答题状态来自服务端。
- **数据范围** 登录后通过 GET /api/growth 读取本人的练习记录。新版题目单独计算完成度，旧版提交保留在热力图中。新用户不会显示模拟数据。

## V4.1 办赛功能

裁判可在赛事管理中检查开赛条件、预览题面、暂停和恢复比赛，或为定时赛加时。选手可接收公告和环境状态更新，封榜后仍能看到本队实时积分。管理员可在资源概览中为动态赛预留容器名额。

详见 [V4.1 使用说明和本地演练](V4.1.md)。本地版已做 50 人模拟演练，实际 Docker 负载还需在 Linux 测试机上验证。

## 平台功能

| 场景 | 功能 |
| --- | --- |
| 日常训练 | 练习发布、题目搜索与收藏、附件下载、提交记录、进度统计、个人环境与工具箱 |
| 组织比赛 | 多赛事并行、个人赛与团队赛、队伍人数限制、一次性限时邀请码、报名审核、手动或定时赛程 |
| 比赛与复盘 | 公告、分组赛题、提交记录、积分榜与积分曲线、封榜、成绩导出、赛后复现 |
| WriteUp | 按题提交 Markdown 或 PDF，团队每题一份，支持评语、退回补交与导出，评审独立于正式积分 |
| 教师出题 | 公共题库、版本管理、赛事选题、CSV / JSON / ZIP 预览导入、附件管理、题目与赛事回收站 |
| 资源管理 | 白名单镜像校验、容器排队与回收、资源监控、网络拓扑、独立解谜页面 |
| 平台管理 | 账号与角色、按赛事授权、注册策略、管理员动态码、会话管理、临时 IP 限制和审计日志 |

选手端支持深浅主题、单行顶栏和移动端底部导航。管理端使用独立侧栏，管理入口随授权范围变化。

<a id="start"></a>

## 选择部署方式

| 我想做什么 | 启动方式 | 浏览器入口 |
| --- | --- | --- |
| 在 Ubuntu 上组织静态题比赛 | [Compose 基础版](#compose) | http://127.0.0.1:8765 |
| 启动按需分配的动态题 | [基础版 + labs](#labs) | 同一入口，无需开放题目端口 |
| 在 Windows 上开发或调试 | [Python + Vite](#dev) | http://127.0.0.1:5173 |

下文命令默认从仓库根目录执行。先安装 Git。全新 Ubuntu 可执行 `sudo apt-get update && sudo apt-get install -y git`，再在目标主机获取代码。

~~~bash
git clone https://github.com/Eveplaton/Cyberrange3.git
cd Cyberrange3
~~~

<a id="compose"></a>

## 1. Ubuntu 上启动基础版

### 1.1 准备 Docker

安装 Git、curl、OpenSSL，并按 [Docker 官方 Ubuntu 安装指南](https://docs.docker.com/engine/install/ubuntu/) 安装 Docker Engine 和 Compose 插件。以下示例使用 Bash，假设当前运维账号有权限运行 Docker。

~~~bash
sudo apt-get update
sudo apt-get install -y git curl openssl
docker version
docker compose version
~~~

确认能看到 Docker 服务端版本和 Compose 版本，再继续。基础版使用 Nginx 提供前端，转发 `/api/` 到 FastAPI。SQLite 和附件保存在名为 `game` 的 Compose 数据卷中。

### 1.2 生成本机配置

在仓库根目录执行。脚本只在没有 `.env` 时生成随机初始密码，默认仅监听本机。4 GB 虚拟机先按 4 个活动实例配置，启用动态题后再根据实测调整。

~~~bash
if [ -e .env ]; then
  echo '保留已有 .env，请检查配置'
else
  (
    set -eu
    umask 077
    password=$(openssl rand -hex 24)
    printf 'ADMIN_PASSWORD=%s\nCYBERRANGE_BIND=127.0.0.1\nLAB_LIMIT=4\n' "$password" > .env
  )
fi
sudo install -d -m 755 /var/lib/cyberrange-labs
docker compose config --quiet
~~~

| 变量 | 作用 |
| --- | --- |
| `ADMIN_PASSWORD` | Compose 必填。首次创建 `admin` 时至少 10 个字符。已有用户的密码不会随配置文件更新 |
| `CYBERRANGE_BIND` | 宿主机的监听地址，默认 `127.0.0.1`，映射到宿主机端口 `8765` |
| `LAB_LIMIT` | 动态实例并发数，代码范围 1–8，未配置时默认 8。Compose 同时传给 API 和 Worker |

### 1.3 构建、启动和验收

~~~bash
docker compose up -d --build
docker compose ps
curl --retry 10 --retry-delay 2 --retry-connrefused -fsS http://127.0.0.1:8765/api/access
~~~

等待 `api` 显示 `healthy`，`frontend` 显示运行中。接口应返回 JSON。若启动较慢，稍后重试或查看日志。

~~~bash
docker compose logs --tail 80 api frontend
~~~

在服务器本机访问 [首页](http://127.0.0.1:8765)。如果 Ubuntu 在远端，保持默认监听地址，在自己电脑的终端建立 SSH 隧道，替换用户名和主机名。

~~~bash
ssh -N -L 18765:127.0.0.1:8765 user@server.example.com
~~~

保持该终端打开，访问 [http://127.0.0.1:18765](http://127.0.0.1:18765)。关闭隧道只会结束本机转发，服务器上的服务会继续运行。

### 1.4 第一次登录

1. 在受信任的终端用编辑器查看根目录 `.env` 中的 `ADMIN_PASSWORD`。使用账号 `admin` 登录。请勿把配置截图、终端录屏或完整 Compose 配置发到公开渠道。
2. 从头像菜单点击「退出登录」，在确认框中选择「修改密码」。保存后重新登录。
3. 打开「管理工作台 → 安全中心」，按需设置注册策略并绑定管理员动态码。平台的注册邀请码与队伍的一次性邀请码用途不同。
4. 进入「账号与权限」为教师、裁判分配所需权限。给裁判授予目标赛事的管理权限即可。可分配角色的账号应严格限制。

<a id="labs"></a>

## 2. 启用动态 Docker 题

在运行 Compose 的同一台 Linux 主机上执行。Worker 通过本机 Docker 套接字创建独立实例。API 与 Worker 共享数据卷，Web 解谜实例通过专用 Unix 套接字交换数据。

| 镜像标签 | 题型标识 | 练习内容 |
| --- | --- | --- |
| `cyberrange-lesson:v3` | `logs`、`config`、`timeline` | 日志分析、安全配置检查、事件时间线还原 |
| `cyberrange-cards:v1` | `cards` | 算式工坊 · 24 点 |
| `cyberrange-jugs:v1` | `jugs` | 精确一升 |
| `cyberrange-grid:v1` | `grid` | 九宫信标 |

镜像标签对应当前代码的白名单，版本号与平台版本独立。请保留表中的标签。

~~~bash
docker build --target lesson -t cyberrange-lesson:v3 .
for kind in cards jugs grid; do
  docker build -f Puzzle.Dockerfile --build-arg PUZZLE="$kind" -t "cyberrange-${kind}:v1" .
done
docker compose --profile labs up -d --build
docker compose --profile labs ps
docker compose --profile labs logs --tail 60 worker
~~~

**验证一次完整的环境生命周期**

1. 管理员进入「Docker 资源 → 镜像管理」，等待巡检，确认目标镜像可用。若镜像 ID 已变更，按页面提示重新校验并检查题型绑定。
2. 在公共题库创建一道动态练习，选择「算式工坊 · 24 点」，填写题面、分类和分值，保存为可用版本并发布练习。构建镜像不会自动上架题目。
3. 使用选手账号从题库打开该题，启动环境，等待状态从排队变为运行中。点击「打开独立页面」进入 `/#/room/实例编号`，完成解谜后回原题提交 Flag。
4. 通过「我的环境」检查状态，管理员可在容器管理和网络拓扑里核对实例及回收情况。

**资源与访问规则**

- 日常练习按个人分配，比赛按参赛单位分配，队员共享同一环境。每人同时最多一个日常练习环境，每个参赛单位在每场赛事中同时最多一个环境。
- 名额不足时正式比赛优先排队，同级按申请顺序处理。现有练习实例不会被抢占。并发上限指活动容器数，不能据此推算可承载的在线人数。
- 每个题目容器限制为 128 MiB、0.5 CPU 和 32 个进程。就绪后有效 30 分钟，选手可续期两次，每次 15 分钟。
- 题目容器使用只读根文件系统、非特权用户和 `--network=none`。拓扑中的虚线表示调度或本地通信关系。独立页面由平台检查登录、归属和有效期，无需为题目分配公网 IP。
- 只有 Worker 挂载 Docker 套接字。该权限可控制宿主机，详见 [Docker Engine 安全说明](https://docs.docker.com/engine/security/)。仅部署受信任、经过审查的兼容镜像。扩展白名单和资源权限见[管理员指南](ADMIN-34.md)。

<a id="contest"></a>

## 3. 办一场比赛

建议先用两个浏览器配置文件分别登录管理员和选手，完成一次个人赛演练。静态题即可验证报名、答题、结算和评审流程。

| 步骤 | 操作 | 验收点 |
| --- | --- | --- |
| ① 出题 | 教师在「公共题库」新建静态题，填写题面、答案和分值，保存为可用版本 | 该题尚未发布为公开练习 |
| ② 建赛 | 在「赛事列表」创建个人赛，选择手动赛程和人工审核，进入赛事选题加入该题 | 赛事有自己的题目版本，开赛前可更新 |
| ③ 报名 | 发布并开放报名，选手提交报名，裁判在「报名与审核」通过 | 选手可在「我的比赛」看到审核结果 |
| ④ 答题 | 管理员开赛，选手进入比赛、查看题面并提交答案 | 提交记录和积分榜更新，可按需发布公告、封榜 |
| ⑤ 结算 | 结束比赛并导出成绩，按需要开放复现 | 正式成绩保留，复现不影响比赛积分 |
| ⑥ 评审 | 选手为正式解出的题提交 WriteUp，裁判通过或退回补交 | 报告评审状态与原始积分分开保存 |

**改成团队赛时**，先配置队伍人数和邀请码有效期。队长按剩余名额生成一次性邀请码，成员加入后由队长提交全队名单。每队每题共用一份 WriteUp，队员可以编辑草稿，队长负责提交。

**批量导入时**，从「批量导入」下载 CSV、JSON 或 ZIP 模板，填写后先预览再确认。ZIP 根目录放一份 `questions.json` 或 `questions.csv`，附件放在 `attachments/` 下。导入后为草稿，需要审核后再使用。格式、文件限制和回收站恢复规则见[管理员指南](ADMIN-34.md)。

> 公开练习与正式赛题应分开维护。曾公开过的练习题不能直接用于正式比赛，关联未结束赛事的题目也不能发布为练习。系统根据题目来源识别冲突，出题人仍需检查内容是否重复。

<a id="dev"></a>

## 4. Windows 本地开发

建议使用 Python 3.13 或 3.14、Node.js 24 或 26 和 npm。以下两个 PowerShell 终端都从仓库根目录打开。

**终端 A · FastAPI**

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe run.py
~~~

**终端 B · React / Vite**

~~~powershell
cd frontend
npm ci
npm run dev
~~~

访问 [http://127.0.0.1:5173](http://127.0.0.1:5173)。Vite 将 `/api/` 代理到 `127.0.0.1:8000`。可访问 [账号状态接口](http://127.0.0.1:8000/api/access) 验证后端，当前版本关闭了 `/docs`。

首次执行 `run.py` 时，如果缺少 `ADMIN_PASSWORD`，程序会在根目录 `.env` 中生成随机初始密码。默认使用根目录 `game.db` 和 `storage/`，与 Compose 数据卷独立。仅启动这两个终端不会运行 Docker Worker。

### 回归测试

在仓库根目录的 PowerShell 中执行。后端测试使用临时数据，50 人演练使用实际调度代码和模拟容器引擎。浏览器测试需要本机 Chrome，并使用端口 `18188` 和 `15173`。

~~~powershell
$env:Path = "$PWD\.venv\Scripts;$env:Path"
foreach ($suite in 'game','suite','audit','invites','security','management','rooms','training','v41','v50','wagner','models') {
    python -m "backend.test_$suite"
    if ($LASTEXITCODE) { throw "Failed: $suite" }
}
python -m backend.test_rehearsal
if ($LASTEXITCODE) { throw "Failed: rehearsal" }
cd frontend
npm run build
node smoke.mjs
New-Item -ItemType Directory -Force preview/dist | Out-Null
node preview/layout.mjs preview/dist
~~~

布局测试读取前端构建产物，用模拟接口检查 9 种屏幕尺寸和深浅主题。独立设计预览见[预览说明](frontend/preview/README.md)。

需要验证真实容器时，在已构建四个题目镜像的**独立 Linux 测试机**运行以下命令。测试会通过 Docker 套接字创建临时实例，请避开正在办赛的主机。

~~~bash
docker compose --profile labs run --rm --no-deps worker python -m backend.test_rooms --docker
~~~

<a id="backup"></a>

## 5. 对外访问、备份与升级

### 对外访问前

仓库的 Compose 默认只提供本机 HTTP 入口。对外办赛前，在可信网关配置域名、HTTPS、访问策略和请求体大小，反向代理到 `127.0.0.1:8765`。保留站内 `/api/` 路径。不要公开 Docker API、SQLite 文件、附件存储目录或环境配置。

若 HTTPS 在外层网关终止，可在服务器本地的 Compose 覆盖文件中为 `api` 显式设置下列环境变量。**仅在 HTTPS 入口已可用时启用**，本地 HTTP 调试保持默认值。

~~~yaml
services:
  api:
    environment:
      CR_HTTPS: "1"
      CR_CAPTCHA: "1"
~~~

将片段保存为根目录的 `compose.override.yaml` 后，运行 `docker compose --profile labs up -d` 重新创建受影响的服务。只使用基础版时省略 `--profile labs`。`CR_HTTPS` 启用安全会话 Cookie，`CR_CAPTCHA` 开启注册验证码。仅将这两个变量写进 `.env` 不会让仓库的默认 Compose 自动传入 API。

默认 Uvicorn 启动参数为 `--no-proxy-headers`。在多层代理后，审计记录可能显示代理地址。启用来源 IP 限制前先核对实际日志，避免误封整个网关。审计主要覆盖 API 写请求与失败请求，普通成功浏览不会逐页记录。

### 停机备份与升级

先暂停新申请，在容器管理里回收实例，确认没有运行中或排队的任务。以下命令适用于 Ubuntu Compose 部署。在同一个 Bash 终端执行，并确认备份成功后再升级。

~~~bash
set -e
umask 077
backup="$HOME/cyberrange-backups/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup"
git rev-parse HEAD > "$backup/revision.txt"
cp .env "$backup/.env"
if [ -f compose.override.yaml ]; then cp compose.override.yaml "$backup/"; fi
docker compose --profile labs stop
docker compose run --rm --no-deps -T api tar -C /data -czf - . > "$backup/data.tar.gz"
tar -tzf "$backup/data.tar.gz" | grep -Fx './game.db'
~~~

只有归档成功且能看到 `./game.db` 时才继续。归档覆盖整个 `/data`，包含附件、报告和邀请码密钥等数据。备份目录含敏感信息，请限制访问并另存一份受保护的异机副本。开发模式需在停止进程后单独备份 `game.db*`、`storage/` 和 `.env`。

~~~bash
git pull --ff-only
docker compose --profile labs up -d --build
docker compose --profile labs ps
curl --retry 10 --retry-delay 2 --retry-connrefused -fsS http://127.0.0.1:8765/api/access
~~~

如果题目程序有更新，按[动态环境](#labs)重新构建对应镜像并复核绑定。基础版升级省略 `--profile labs`。日常暂停使用 `stop`，重新启动使用 `up -d`。请勿在保留数据时使用 [`docker compose down -v`](https://docs.docker.com/reference/cli/docker/compose/down/)，它会移除项目声明的命名卷。

**恢复演练**　用备份记录的提交在独立主机或隔离项目中准备同版本代码与配置。将可信归档恢复到全新的空卷，确保 UID 10001 可以读写数据，避免混用旧数据库及 WAL 文件。先检查 SQLite 完整性，再验证管理员登录、题库附件、赛事成绩和审计记录。确认无误后再切换流量，保留原卷以便回退。

<a id="faq"></a>

## 常见问题

| 现象 | 优先检查 |
| --- | --- |
| Windows 报 `WinError 10048` | 用 `Get-NetTCPConnection -LocalPort 8000,5173,8765 -State Listen` 查看占用进程。区分开发端口和 Compose 端口，避免重复启动 |
| 远程浏览器打不开 8765 | 默认仅绑定服务器回环地址。先在服务器执行 `curl`，再检查 SSH 隧道的本机端口 |
| 改了 `.env` 仍无法登录 | 确认连接的是开发库还是 Compose 卷。已有账号沿用数据库中的密码，不能靠重新生成配置重置 |
| 教师看不到导入或发布入口 | 除公共题库权限外，分别检查批量导入、发布练习权限以及题目归属 |
| 选手题库为空 | 检查题目是否为可用版本并已发布为练习。仅创建公共题库草稿不会公开 |
| 环境一直排队或提示离线 | 检查 `worker`、`LAB_LIMIT`、镜像标签与 ID、镜像启用状态、挂载路径和 Worker 日志 |
| 拓扑看不到容器 IP | 题目使用隔离网络，入口由平台统一鉴权。请从「我的环境」进入对应实例 |

## 解谜题资料来源

- [24 点数字组合](https://github.com/maitrix-org/llm-reasoners/blob/main/examples/ToT/game24/data/24.csv) 使用前 15 组数字。
- [分水问题](https://github.com/mety-solutions/milk) 使用 12、7、5 升量出 1 升的经典题设。
- [数独](https://github.com/grantm/sudoku-exchange-puzzle-bank) 使用公有领域 easy.txt 前六盘。
- 页面、交互、判题及容器服务独立编写，未打包第三方网页代码。
