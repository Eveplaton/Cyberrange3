# Cyberrange

单场团队赛原型，使用 Vite、React、TypeScript、FastAPI 与 SQLite。用于本地演示。支持个人账号和多角色授权，队伍码用于加入队伍。

## 本地运行

安装 Node 24+ 与 Python 3.13+ 后在项目目录执行

    npm ci
    npm run build
    python -m pip install -r requirements.txt
    python test_game.py
    python run.py

打开 http://127.0.0.1:8765 。首次启动在 .env 生成 ADMIN_PASSWORD，等号右侧为 admin 首次初始化密码，修改文件不会更改已有账号密码，请勿分享该文件。

## Ubuntu 单机部署

在项目目录生成独立的 .env（已有该文件时请先确认密钥），再启动平台容器。

    test -f .env || (umask 077 && echo "ADMIN_PASSWORD=$(openssl rand -hex 24)" > .env)
    docker compose up -d --build

默认仅在虚拟机内访问 http://127.0.0.1:8765 。本机版数据在 game.db，Compose 数据保存在 game 卷，二者相互独立。

## 试赛

创建队伍，保存队伍码。第二个浏览器用队伍码加入。裁判席选择比赛中并确认。第一题填写 00:12。随后封榜，第二题填写 3，公开榜仍为 100 分。结束后榜单更新为 250 分，开放复现后继续练习不会影响榜单。状态单向变化。按总分降序、最后一次有效得分先后、队名排序。每 5 秒同步。测试脚本使用临时数据库。

尚未实现多赛事、报名审核、自动定时、报告导出、动态容器调度。未进行并发容量验证。

## 授权

使用 admin 登录，进入权限后台，新建账号或让选手自行注册。新建角色时可组合账号管理、角色授权和本场赛事管理。分配角色时可多选，取消勾选并保存可撤销。角色授权允许授予所有权限，仅分配给受信任的管理员。原 ADMIN_KEY 不再用于裁判操作。旧队伍可用原队伍码加入。
