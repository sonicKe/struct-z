# Silicon Desk / STRUCT.Z + FP-POWER 2D V2.2.0 发布说明

发布日期：2026-12-06

V2.2.0 聚焦 STRUCT.Z 的受力表现和三维观察能力，保留 V2.1.1 的主页、账号、共享库、键合线、PPTX / GIF 导出及 FP-POWER 2D 能力。本次同时纳入 FP-POWER 2D 的最新独立需求汇总，但 FP-POWER 2D 的实现版本仍为 2.0.2，源代码行为没有变化。

## 新增功能

- 堆叠场新增“力场点”：按当前堆叠场的 X / Y 坐标添加，可设置名称、向上 / 向下方向、强度（0%–300%）、作用半径和显示 / 隐藏。
- 支持同时添加多个力场点并叠加效果；力场点随堆叠场保存，重新打开项目后恢复。
- 受力结构改为高细分网格，按到力场落点的径向距离平滑衰减，真实弯成连续弧面，而不是整体平移。
- 所有层采用相同弧面位移，最底层不会被跳过；颜色仍保留上强下弱的渐变层次。
- 受力结构使用橙蓝渐变显示力场，橙色表示向上、蓝色表示向下；增强核心饱和度并加快外围衰减，使受力方向更清晰。
- 力场详情提供“灰度显示”，可移除结构原色并使用灰度底材；提供 10%–100% 不透明度调节。
- 力场、灰度开关和不透明度均属于当前堆叠场样式，随项目保存；未显示力场时不作用于正常结构外观。
- 透视视图允许相机绕到 Z=0 以下观察结构底部；相机低于地面时自动隐藏网格和阴影平面，返回上方后恢复。
- 同步纳入 [`FP-POWER-2D/docs/REQUIREMENTS-FP-POWER-2D.md`](FP-POWER-2D/docs/REQUIREMENTS-FP-POWER-2D.md)，作为 FP POWER 2D 截至 2026-12-06 的需求汇总，并更新 FP-POWER 2D README 的需求基线链接。

## 修复与修正

- 修正力场弯曲只影响结构上部、最底层看不到弯曲的问题；现在所有层均参与弧面形变。
- 修正透视视图被 Z=0 地面平面限制、无法从结构下方仰视的问题。
- 力场仅改变三维显示，不改变真实 X / Y / Z 坐标、自动 Z 计算结果、实例顺序或导入导出数据。
- 灰度与透明度只在力场可见时生效，避免影响普通堆叠视图。

## 数据与兼容

- `StackScene` 新增 `forcePoints`，保存力场点数组。
- `StackScene` 新增场景级 `forceGrayscale` 与 `forceOpacity`。
- SQLite 自动迁移新增 `force_points_json`、`force_grayscale`、`force_opacity` 列，不清空已有项目或共享库。
- 旧项目读取时力场列表为空、灰度关闭、不透明度为 100%，外观与升级前一致。
- 现有项目 JSON、基础构件 CSV / JSON、组合结构 bundle、共享库和 SQLite 备份格式保持兼容。

## 验证

- `node --test tests/geometry.test.js tests/importers.test.js tests/colors.test.js`：29 passed。
- `python -X utf8 -m pytest -q tests/test_api.py`：34 passed。
- `python -X utf8 tests/e2e_check.py`：浏览器端完整验收通过，并覆盖力场弧面、灰度 / 透明度、底层弯曲和 Z=0 以下仰视。
- `node --check`、`py_compile`、`git diff --check`：通过。

## 发布形式

V2.2.0 仅发布源码，不要求构建 EXE。GitHub Release 由源码标签提供 ZIP / TAR 归档。
