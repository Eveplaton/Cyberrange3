# Cyberrange V3.2 运维记录

## 登录与访问

生产站点使用 HTTPS。80 端口只提供证书验证及重定向。SSH 保留 22 端口，crmaint 与 root 目前接受原有公钥，禁止密码和键盘交互认证。crmaint 可免密码使用 sudo，需按 root 同级保护。轮换或撤销密钥要同步两个账号。变更 SSH 时保留当前连接，先从第二个终端验证新密钥和 sudo，再切换。

管理员进入管理工作台的安全中心即可管理注册策略、有效会话和临时 IP 限制。邀请制使用共享邀请码，重新生成会使旧码失效。验证码是三分钟有效的基础算式，不能替代邀请码。IP 限制仅作用于应用 API。反向代理必须覆盖转发来源，并只信任实际网关。前台点账号可改密码。管理动态码采用 30 秒 TOTP，输入密钥前确认验证器时间同步。绑定后请保留验证器的安全备份。密钥保存在数据库，备份必须和生产数据库同等保护。

## 运行配置

生产 API 使用 CR_CAPTCHA=1 和 CR_HTTPS=1，本地 HTTP 调试请勿开启 CR_HTTPS。生产 compose 的只读状态目录 /run/cr-status 用于显示 verified-backup 的修改时间。数据库升级增加独立表及索引。Worker 与题目镜像继续使用已有版本。源码仓库的开发环境 compose 不替代服务器的生产配置。

## 数据备份

服务器 /etc/cron.d/cr-backup 每天 03:15 按服务器本地时间执行 /usr/local/sbin/cr-backup。归档在 /var/backups/cyberrange，保留最近 14 份。归档内含 SQLite 在线快照和 storage 目录，无服务器配置或 TLS 密钥。校验包括读取归档、恢复数据库到临时文件、完整性检查和用户表查询。附件与数据库并非同一时刻的原子快照。备份仍在同一台主机。

恢复时先在独立环境解包可信归档，核对数据库完整性和附件，再安排维护窗口。保留当前数据卷的完整副本，停止 API 和 worker 后将已核验的数据恢复到空卷，保留目录权限并核对 UID 10001，避免复用旧 WAL 文件。恢复后使旧会话失效，复核管理员权限、双因素状态和实例记录，确认登录、附件、题库及审计正常后再开放。不要在正式库上做恢复演练。

## 回归测试

独立运行 python -m backend.test_security、python -m backend.test_audit、python -m backend.test_suite、python -m backend.test_training 和 python -m backend.test_rooms。测试使用临时库，保持开发环境 CR_CAPTCHA 与 CR_HTTPS 未设置。