
适用版本：Silicon Desk / STRUCT.Z V2.1.1（源码同时包含 FP-POWER 2D）

本文档面向在另一台机器上执行部署的人员或模型。按顺序执行即可完成源码部署、账号初始化、HTTPS 反向代理、数据持久化、备份和升级。除非特别说明，以下命令均在 Ubuntu 24.04 LTS 或 Debian 12 上以具备 `sudo` 权限的普通用户执行。

## 1. 部署目标

推荐结构：

- 源码目录：`/opt/silicon-desk/app`
- Python 虚拟环境：`/opt/silicon-desk/venv`
- 可写数据目录：`/var/lib/silicon-desk`
- 中央数据库：`/var/lib/silicon-desk/stackform.db`
- 每账号数据库目录：`/var/lib/silicon-desk/users`
- 环境变量文件：`/etc/silicon-desk.env`
- systemd 服务：`silicon-desk.service`
- 对外入口：Nginx + HTTPS，反向代理到 `127.0.0.1:8000`
- Floorplan 组件：同仓库 `FP-POWER-2D/`，本机联合启动时使用 `8010`

不要把 SQLite 数据库放进源码目录，也不要直接暴露 `8000`、`8010`、`/var/lib/silicon-desk` 或源码目录。本文的 systemd 与 Nginx 示例以 FP-3D 主站为基线；FP-POWER 2D 的远程访问还要求 `8000` 与 `8010` 使用同一主机名并共享 `structz_session` Cookie，建议在本机使用统一启动器，或另行配置同域反向代理后再开放。

## 2. 服务器前置条件

- Ubuntu 24.04 LTS、Debian 12 或同等级 Linux 发行版。
- Python 3.11 或更高版本。
- 至少 2 GB 可用内存；慢速 GIF 最高会合成 216 帧 1200 × 1200 图片，建议保留 2 GB 以上并避免多人同时导出。
- 一个可解析到服务器公网 IP 的域名，例如 `desk.example.com`。
- 云服务器安全组或本机防火墙放行 `80` 和 `443`；SSH 端口保持可用。

检查 Python：

```bash
python3 --version
```

如果版本低于 3.11，请先升级系统 Python，或安装 Python 3.11 后再继续。不要用 Python 3.10 直接运行本项目。

## 3. 安装系统依赖

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip git nginx sqlite3 curl
```

如果系统有最小化安装，可能还需要安装 `ca-certificates`：

```bash
sudo apt install -y ca-certificates
```

## 4. 创建服务账号和目录

创建不可登录的系统账号：

```bash
sudo useradd --system --user-group --create-home --home-dir /opt/silicon-desk --shell /usr/sbin/nologin silicon-desk
```

如果提示账号已存在，可跳过。创建数据目录：

```bash
sudo install -d -o silicon-desk -g silicon-desk -m 750 /var/lib/silicon-desk
sudo install -d -o silicon-desk -g silicon-desk -m 750 /var/lib/silicon-desk/users
sudo install -d -o silicon-desk -g silicon-desk -m 750 /opt/silicon-desk
```

## 5. 获取源码

从 GitHub 拉取 V2.1.1 标签：

```bash
sudo -u silicon-desk git clone --branch v2.1.1 https://github.com/sonicKe/struct-z.git /opt/silicon-desk/app
```

如果服务器无法访问 GitHub，可先在另一台机器下载源码包，再通过 `scp` 或内部文件传输上传。最终要保证服务器上存在：

```text
/opt/silicon-desk/app/server/main.py
/opt/silicon-desk/app/public/index.html
/opt/silicon-desk/app/requirements.txt
/opt/silicon-desk/app/launch_all.py
/opt/silicon-desk/app/FP-POWER-2D/requirements.txt
```

确认目录所有者：

```bash
sudo chown -R silicon-desk:silicon-desk /opt/silicon-desk/app
```

## 6. 创建 Python 虚拟环境

```bash
sudo -u silicon-desk python3 -m venv /opt/silicon-desk/venv
sudo -u silicon-desk /opt/silicon-desk/venv/bin/pip install --upgrade pip
sudo -u silicon-desk /opt/silicon-desk/venv/bin/pip install -r /opt/silicon-desk/app/requirements.txt
sudo -u silicon-desk /opt/silicon-desk/venv/bin/pip install -r /opt/silicon-desk/app/FP-POWER-2D/requirements.txt
```

验证关键依赖：

```bash
/opt/silicon-desk/venv/bin/python -c "import fastapi, uvicorn, pptx; print('dependencies ok')"
```

## 7. 配置环境变量

创建仅 root 可读的环境文件：

```bash
sudo install -o root -g root -m 600 /dev/null /etc/silicon-desk.env
sudo nano /etc/silicon-desk.env
```

写入以下内容：

```bash
STACKFORM_DATA_DIR=/var/lib/silicon-desk
STACKFORM_DB=/var/lib/silicon-desk/stackform.db
STACKFORM_USERS_DIR=/var/lib/silicon-desk/users
STRUCTZ_ADMIN_USERNAME=A00000000
STRUCTZ_ADMIN_PASSWORD=请替换为首次登录使用的强密码
PYTHONDONTWRITEBYTECODE=1
```

说明：

- `STRUCTZ_ADMIN_USERNAME` 和 `STRUCTZ_ADMIN_PASSWORD` 只在中央数据库还没有任何账号时用于创建首个管理员。
- 如果希望使用默认管理员 `A00000000 / 000000`，可以删除 `STRUCTZ_ADMIN_PASSWORD`；首次登录后必须立即修改密码。
- 管理员创建完成后，后续修改环境文件中的密码不会修改数据库中的现有密码。
- 生产环境不要保留示例密码。

## 8. 创建 systemd 服务

创建服务文件：

```bash
sudo nano /etc/systemd/system/silicon-desk.service
```

写入：

```ini
[Unit]
Description=Silicon Desk / 3D Stack
After=network.target

[Service]
Type=simple
User=silicon-desk
Group=silicon-desk
WorkingDirectory=/opt/silicon-desk/app
EnvironmentFile=/etc/silicon-desk.env
Environment=PYTHONDONTWRITEBYTECODE=1
ExecStart=/opt/silicon-desk/venv/bin/python -m uvicorn server.main:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips=127.0.0.1
Restart=on-failure
RestartSec=3
TimeoutStopSec=30
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/silicon-desk

[Install]
WantedBy=multi-user.target
```

重新加载并启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now silicon-desk
sudo systemctl status silicon-desk --no-pager
```

本应用使用 SQLite，部署时保持 **单个 Uvicorn worker**，不要额外添加 `--workers` 参数。

## 9. 本机健康检查

```bash
curl -fsS http://127.0.0.1:8000/api/health
curl -I http://127.0.0.1:8000/
```

健康检查应返回 `status: ok`，并显示中央数据库和用户数据库目录。查看服务日志：

```bash
sudo journalctl -u silicon-desk -n 100 --no-pager
```

## 10. 配置 Nginx 反向代理

创建站点配置：

```bash
sudo nano /etc/nginx/sites-available/silicon-desk
```

把 `desk.example.com` 替换为实际域名：

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name desk.example.com;

    client_max_body_size 256m;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
```

启用站点并检查配置：

```bash
sudo ln -s /etc/nginx/sites-available/silicon-desk /etc/nginx/sites-enabled/silicon-desk
sudo nginx -t
sudo systemctl reload nginx
```

如果同名软链接已存在，删除旧链接后重新创建即可。

## 11. 启用 HTTPS

先确认域名已解析到服务器，且公网可以访问 `80` 端口：

```bash
curl -I http://desk.example.com/
```

安装 Certbot 并申请证书：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d desk.example.com
```

证书续期由 Certbot 的 systemd timer 自动处理。检查：

```bash
sudo systemctl status certbot.timer --no-pager
sudo certbot renew --dry-run
```

## 12. 防火墙

如果使用 UFW，先放行 SSH，再放行 HTTP/HTTPS：

```bash
sudo ufw allow OpenSSH
sudo ufw allow "Nginx Full"
sudo ufw enable
sudo ufw status
```

云服务器还需要在安全组中放行 `80` 和 `443`。不要放行内部的 `8000` 端口，除非确实需要临时调试。

## 13. 首次登录和账号初始化

浏览器打开：

```text
https://desk.example.com/
```

3D 堆叠入口：

```text
https://desk.example.com/structz
```

如果未在环境文件中设置管理员密码，首次登录使用：

```text
账号：A00000000
密码：000000
```

登录后立即修改管理员密码，再按需创建其他账号。每个账号第一次登录后都会拥有自己的独立用户数据库文件。

## 14. 从 Windows 迁移已有数据（可选）

先在 Windows 上停止本地服务，再传输整个数据目录。不要在服务运行时只复制单个 `.db` 文件，否则可能遗漏 SQLite 的 WAL 数据。

在 Windows 机器上执行：

```powershell
scp -r D:\AI-Proj\data deploy-user@server.example.com:/tmp/silicon-desk-data
```

在 Linux 服务器上停止服务并迁移：

```bash
sudo systemctl stop silicon-desk
sudo cp -a /var/lib/silicon-desk /var/lib/silicon-desk.before-import
sudo rsync -a --delete /tmp/silicon-desk-data/ /var/lib/silicon-desk/
sudo chown -R silicon-desk:silicon-desk /var/lib/silicon-desk
sudo chmod 750 /var/lib/silicon-desk /var/lib/silicon-desk/users
sudo systemctl start silicon-desk
curl -fsS http://127.0.0.1:8000/api/health
```

迁移后确认原有账号、项目和共享库仍然存在。若迁移失败，可停止服务并把 `.before-import` 备份目录恢复回去。

## 15. 备份

最简单的完整备份方式是短暂停止服务后打包数据目录：

```bash
sudo install -d -o root -g root -m 700 /var/backups/silicon-desk
sudo systemctl stop silicon-desk
sudo tar -C /var/lib -czf /var/backups/silicon-desk-$(date +%F-%H%M%S).tar.gz silicon-desk
sudo systemctl start silicon-desk
```

备份必须同时包含：

- `/var/lib/silicon-desk/stackform.db`
- `/var/lib/silicon-desk/users/`
- SQLite 的 `-wal` 和 `-shm` 文件（如果存在）

建议把备份复制到另一台机器或对象存储，不要只留在同一块磁盘。

## 16. 升级到新版本

升级前先备份。以后发布新标签时，把 `v2.1.1` 替换成目标标签：

```bash
sudo systemctl stop silicon-desk
sudo -u silicon-desk git -C /opt/silicon-desk/app fetch --all --tags
sudo -u silicon-desk git -C /opt/silicon-desk/app checkout v2.1.1
sudo -u silicon-desk /opt/silicon-desk/venv/bin/pip install -r /opt/silicon-desk/app/requirements.txt
sudo -u silicon-desk /opt/silicon-desk/venv/bin/pip install -r /opt/silicon-desk/app/FP-POWER-2D/requirements.txt
sudo systemctl start silicon-desk
sudo systemctl status silicon-desk --no-pager
curl -fsS http://127.0.0.1:8000/api/health
```

升级时不要删除 `/var/lib/silicon-desk`。数据库字段迁移会在应用启动时自动执行。

## 17. 常见问题

### 502 Bad Gateway

检查应用是否运行，以及 systemd 是否绑定正确地址：

```bash
sudo systemctl status silicon-desk --no-pager
sudo journalctl -u silicon-desk -n 100 --no-pager
curl -v http://127.0.0.1:8000/api/health
```

### Permission denied

检查数据目录所有者和权限：

```bash
sudo chown -R silicon-desk:silicon-desk /var/lib/silicon-desk
sudo chmod 750 /var/lib/silicon-desk /var/lib/silicon-desk/users
```

### Python 版本过低

应用使用了 Python 3.11 及以上版本的运行时能力。升级 Python 后必须重新创建虚拟环境，并重新安装依赖。

### 端口 8000 被占用

```bash
sudo ss -ltnp '( sport = :8000 )'
```

确认占用进程后再停止或修改服务端口。若修改端口，Nginx 的 `proxy_pass` 必须同步更新。

### Nginx 上传 PPTX / GIF 图片时报 413

确认 Nginx 配置中有 `client_max_body_size 256m;`。慢速 GIF（0.25× 为 216 帧）的上传体积明显大于普通截图，建议直接保留 256m。修改后执行：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

## 18. 部署验收清单

- `systemctl status silicon-desk` 显示 `active (running)`。
- `curl -fsS http://127.0.0.1:8000/api/health` 返回 `status: ok`。
- `nginx -t` 通过，HTTP 自动跳转到 HTTPS。
- 浏览器可以打开主页和 3D 堆叠登录页。
- 管理员可以登录，并能创建普通账号。
- 项目、基础构件、组合结构和堆叠数据在刷新页面后仍然存在。
- 重启服务器后服务自动启动。
- `/var/lib/silicon-desk` 仅服务账号可读写。
- 已生成一份可在另一台机器恢复的完整数据备份。

## 19. 交给另一台机器的部署模型

可直接把下面这段任务说明和本文档一起交给执行部署的模型：

```text
请在 Linux 服务器上按 DEPLOY_LINUX.md 部署 Silicon Desk V2.1.1。
系统：Ubuntu 24.04 LTS。
域名：desk.example.com。
源码目录：/opt/silicon-desk/app。
数据目录：/var/lib/silicon-desk。
服务名：silicon-desk。
使用 systemd 和 Nginx，启用 HTTPS，不要修改或删除已有数据库。
安装完成后回传：systemctl status silicon-desk、nginx -t、/api/health 结果和浏览器访问地址。
```

执行模型不得自行填写真实密码、域名或服务器 IP；这些值必须由部署人员提供。
