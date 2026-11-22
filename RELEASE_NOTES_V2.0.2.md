# Silicon Desk / STRUCT.Z + FP-POWER 2D V2.0.2 发布说明

发布日期：2026-11-22

## 版本定位

V2.0.2 是 Silicon Desk、STRUCT.Z 与 FP-POWER 2D 的首次联合发布。两个工具现在位于同一个仓库、共用同一套账号与主页入口，并由统一启动器一起运行。

此前已有 `v2.0.0` 和 `v2.0.1` 标签，本版沿用 2.0 系列并递增为 `v2.0.2`，不覆盖历史标签。

## FP-3D / STRUCT.Z

- 保留 STRUCT.Z 的 3D 堆叠、组合结构、共享库、项目隔离、JSON 导入导出和 PPTX 导出能力。
- Silicon Desk 主页第二张工具卡由“开发中”更新为可用的 **Floorplan** 入口。
- 新增受登录保护的 `/floorplan` 路由；未登录时回到主页登录，登录后跳转到 FP-POWER 2D。
- `start.bat` / `start.ps1` 改为联合启动器：默认同时启动 FP-3D（8000）和 FP-POWER 2D（8010）。
- 联合启动器会复用健康检查通过的服务，并在端口被其他程序占用时给出明确错误。
- FP-POWER 2D 直接校验 FP-3D 的 `structz_session`，不保存独立密码。

## FP-POWER 2D

- 三个页签：**配置**、**Floorplan**、**功耗展示**。
- 全局配置统一维护电源域及固定电压、PVT、Scenario 和扩展字段 KEY；管理员可编辑，所有用户共享读取。
- 模块支持 X / Y 尺寸、颜色、描述、电源域、PVT、Scenario、电流、功耗、日期和注释；电压跟随配置中的电源域。
- 电流与功耗可任填一侧，按 `P(mW) = V(V) × I(mA)` 自动联动。
- Floorplan 支持新增实例、坐标输入、鼠标拖动、网格吸附、碰撞检测、最近边界回弹、多选和框选。
- 相同模块可多次放入 Chip；多选实例可保存为组合大模块，整个 Chip 也可保存为更高层模块。
- 模块与 Chip 按项目隔离，同一项目禁止模块重名，不同项目可保留同名模块。
- 模块是原子数据源；尺寸、名称、颜色和功耗信息修改后会同步到所有 Chip 实例和多层组合模块。
- 模块与 Chip 均支持自动保存、JSON 导入导出、共享库和作者权限保护。
- 功耗展示支持 PVT、Scenario、电源域和日期筛选；同名模块合并为一行并保留数量、单实例峰值和汇总功耗。
- 支持跨项目、跨日期比较、多维度图表和带格式的 Excel 报告。
- 单项目模式提供只读功耗 Floorplan，可按功耗或功耗密度热力着色。
- Floorplan 标注分布在实例内部四边：顶部名称、左侧尺寸、右侧功耗、底部环境和扩展字段；支持完整、紧凑、仅名称三级降级。
- 实例标注支持字段开关、字号、颜色、长文本省略、悬停详情，以及同模块只在最大实例显示尺寸。
- Floorplan 页面新增“返回主页”按钮，可回到 Silicon Desk 主页。

## 兼容性与数据

- 不删除、不覆盖现有 FP-3D 中央数据库、用户数据库和 FP-POWER 2D 数据库。
- FP-3D 中央数据库继续默认位于 `data/stackform.db`，用户数据库位于 `data/users/`。
- FP-POWER 2D 数据库继续默认位于 `FP-POWER-2D/data/power2d.db`。
- 已有 FP-3D 账号按用户名同步到 FP-POWER 2D 的 owner 记录，同名旧数据继续可用。
- 联合发布不改变 FP-3D 的账号表、会话表或共享库结构。

## 安装与启动

```powershell
cd D:\AI-Proj
python -m pip install -r requirements.txt
python -m pip install -r FP-POWER-2D\requirements.txt
.\start.bat
```

- Silicon Desk 主页：<http://127.0.0.1:8000/>
- STRUCT.Z：<http://127.0.0.1:8000/structz>
- FP-POWER 2D：<http://127.0.0.1:8010/>
- 登录后也可以从主页第二张 Floorplan 卡片进入 FP-POWER 2D。

## 验证

- FP-3D Python API 测试通过。
- FP-POWER 2D Python 测试通过。
- 前端 JavaScript 语法检查通过。
- 已验证联合启动、共享登录、主页 Floorplan 入口、Floorplan 四边标注、功耗页 Floorplan 和返回主页按钮。

## 发布产物

- 本版仅发布源码，不构建或附带 EXE。
- GitHub Release 自动提供源码 ZIP/TAR 归档；部署时优先按标签 `v2.0.2` 拉取源码。
