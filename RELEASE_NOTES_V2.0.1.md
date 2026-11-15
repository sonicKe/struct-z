# Silicon Desk / STRUCT.Z V2.0.1 发布说明

发布日期：2026-11-15

## 本版新增

- 新增完整的 Linux 生产部署指南 `DEPLOY_LINUX.md`，可直接交给另一台机器上的部署人员或模型执行。
- 覆盖 Ubuntu 24.04 LTS / Debian 12、Python 3.11+、服务账号、虚拟环境、独立数据目录和环境变量配置。
- 提供 systemd 单 worker 服务配置，确保 SQLite 数据写入安全。
- 提供 Nginx 反向代理、Certbot HTTPS、UFW 防火墙和生产安全注意事项。
- 覆盖首次管理员创建、账号初始化、Windows 数据迁移、完整备份、版本升级、故障排查和部署验收清单。
- Linux 部署继续使用中央数据库加每账号独立 SQLite 文件的存储方式，不改变现有数据隔离规则。

## 版本变更

- 产品版本更新为 `2.0.1`，主页、3D堆叠页面、服务 API、启动器和文档版本号同步更新。
- README、Windows 使用说明和最终需求基线增加 Linux 部署入口与验收要求。

## 兼容性

- 无运行时行为变更。
- 无数据库结构变更，现有账号、项目、基础构件、组合结构、堆叠场景和共享库无需迁移。
- 升级时不要删除或覆盖 `/var/lib/silicon-desk`；部署指南中的备份与迁移步骤均采用停止服务后的完整目录备份。

## 部署入口

- 完整步骤：[DEPLOY_LINUX.md](DEPLOY_LINUX.md)
- 推荐目录：源码 `/opt/silicon-desk/app`，数据 `/var/lib/silicon-desk`，服务名 `silicon-desk`。
- 对外服务通过 Nginx + HTTPS 访问，应用仅监听 `127.0.0.1:8000`。

## 发布产物

- 本版仅发布源码，不构建或附带 EXE。
- GitHub Release 自动提供源码 ZIP/TAR 归档；部署时优先按标签 `v2.0.1` 拉取源码。

## 验证

- Python API 测试通过。
- 主页、3D堆叠页面及相关 JavaScript 语法检查通过。
- `git diff --check` 通过。
