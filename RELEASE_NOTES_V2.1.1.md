# Silicon Desk / STRUCT.Z V2.1.1 发布说明

发布日期：2026-11-25

V2.1.1 是 V2.1.0 的补丁版本，修正键合线在两端 Z 高差较大时的线弧表现，保留 V2.1.0 的全部功能、数据格式和部署方式。

## 修复

- 键合线弧高改为以较高一端为基准向上计算；两端高差较大时，弧顶会明显高于高端，不再贴着两端斜线形成不明显的轻微隆起。
- 键合线中心线改为三次贝塞尔拱形，并增加采样点，使大高差场景下的上拱更平滑、更容易辨认。
- 示例端点 `Z=3 → 0`、弧高 `0.5` 时，弧顶约从 `Z=2.04` 提升到 `Z=3.70`。
- 现有键合线会自动按新几何显示，无需数据迁移；包络高度、尺寸标注和自动 Z 会按新弧顶同步更新。
- 两端等高和旧版无端点键合线保持原有高度语义。
- 新增浏览器对比截图和大高差键合线回归测试。

## 验证

- `python -m pytest -q tests/test_api.py`：33 passed。
- `node --test tests/geometry.test.js tests/importers.test.js tests/colors.test.js`：27 passed。
- `python -X utf8 tests/e2e_check.py`：完整浏览器验收通过。
- `git diff --check`：通过。

## 发布形式

V2.1.1 仅发布源码，不要求构建 EXE。GitHub Release 由源码标签提供 ZIP/TAR 归档。
