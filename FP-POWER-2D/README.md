# FP POWER 2D

一个用于模块功耗建模、2D Chip Floorplan 和层级复用的轻量 Web 工作台。

当前发布版本：`2.1.0`（随 Silicon Desk / STRUCT.Z V2.3.0 联合发布）

当前需求基线：[`docs/REQUIREMENTS-FP-POWER-2D.md`](docs/REQUIREMENTS-FP-POWER-2D.md)（2026-12-07 增补版；实现版本 `2.1.0`）

## 快速启动

推荐从 Silicon Desk 根目录统一启动 FP-3D 与 FP-POWER 2D：

```powershell
cd ..
python -m pip install -r requirements.txt
python -m pip install -r FP-POWER-2D\requirements.txt
.\start.ps1
```

主页为 <http://127.0.0.1:8000/>，从第二张工具卡 **Floorplan** 进入本工具；FP-POWER 2D 直连地址为 <http://127.0.0.1:8010/>。两者共用 FP-3D 的 `structz_session`，本工具不重复保存密码。

单独开发或测试时仍可在当前目录运行：

```powershell
python -m uvicorn server.main:app --host 127.0.0.1 --port 8010
```

单独启动默认使用本地账号模式。首次启动会创建 `A00000000 / 000000`，仅用于离线开发和自动化测试。

## 功能

- **三页签工作台**：顶部拆分为「配置」「Floorplan」「功耗展示」；Floorplan 页左侧维护模块库与模块数据，右侧编辑当前 Chip 和实例属性。
- **自动保存**：模块编辑和 Chip 布局均采用防抖自动保存，界面显示“自动保存中 / 已自动保存”，无需手动点击保存。
- **可调分栏**：左右工作区之间的分隔线可以拖动，双击恢复默认宽度；键盘聚焦后也可用左右方向键调整。
- **项目管理**：模块和 Chip 都归属于当前项目，可在顶栏新建、切换、重命名和深拷贝整个项目。同一项目不允许模块重名，不同项目可以保留同名模块；复制项目时会重建项目、模块、Chip 和内部实例 ID，复制后的数据彼此独立。
- **全局配置**：在「配置」页统一维护电源域及其固定电压、PVT、Scenario 和扩展字段 KEY。配置由管理员维护、所有用户共享；普通用户只读。首次使用时默认只有 `VDD / 0.80 V`、`TT_NV_85C` 和 `READ / WRITE / IDLE`。
- **模块配置**：维护模块名称、X / Y 尺寸、颜色、描述、电源域和功耗条目；电源域、PVT、Scenario 均从基础配置中选择，电源电压只读继承。
- **颜色输入**：颜色支持 `#2563EB`、`blue`、`orange`、`lightblue` 等形式，并实时提示解析结果；标准色按蓝、青、绿、黄、橙、红、紫、粉、棕、灰分组，点击基础色可展开同色系深浅。
- **功耗联动**：每条功耗条目支持 `P / V / T / Scenario / PVT / Date / Comment`；电压由电源域固定，电流和功耗可任填一侧，按 `P(mW) = V(V) × I(mA)` 自动计算另一侧。
- **批量导入**：在模块编辑器内可从 Excel 直接粘贴 TSV、或粘贴 CSV，一次导入多条 `X / Y / power domain / Scenario / PVT / current / power` 数据。
- **扩展字段**：KEY 只在「配置 → 扩展字段」中维护，模块编辑器中只能填写对应的 VALUE。支持文本、数字、日期三种值类型。
- **Chip 设计**：可通过左侧 `＋`、Chip 顶部「＋ 添加模块」或空画布大号 `＋` 打开模块选择器；新增实例自动命名为 `模块名_0`、`模块名_1` 形式，已有实例名保持不变。支持坐标输入、鼠标拖动、网格吸附、Ctrl / Shift 多选和空白区域框选。
- **可选标注**：Floorplan 可独立选择显示实例名、模块名、尺寸、坐标、面积、功耗、功耗密度、PVT、Scenario、日期和扩展字段；字号与颜色可调。「逐实例标注」开关默认开启，每个实例都标注尺寸与坐标；关闭后相同模块只显示一次尺寸，避免重复。
- **功耗展示**：独立页面支持按 PVT、Scenario、电源域和日期筛选；相同模块合并为一行并显示数量、尺寸、坐标、单实例峰值和汇总功耗，可切换电源域明细、选择扩展字段，并默认使用最新日期。
- **多项目对比**：可跨项目、跨日期按同名模块对齐比较，目标日期优先使用之前最近的数据，缺少历史数据时向后回退并显示 `↩` 提示；支持分组柱状图、电源域堆叠图、趋势折线图和单快照占比图。
- **功耗 Floorplan**：单项目模式提供只读 Floorplan，可按单实例功耗或功耗密度热力着色，并标注功耗、密度、PVT、Scenario、日期及扩展字段。
- **Excel 报告**：当前筛选结果可导出为带标题、筛选说明、隔行底色、合计行和自动筛选的 `.xlsx` 文件；表中含 X / Y 尺寸与坐标列，便于共享。
- **Power Map 导出**：与 Excel 报告相互独立的入口。可一次导出 PNG 热力图（1920 px、2 倍栅格，含实例名 / 尺寸 / 坐标 / 密度标注、色阶图例与比例尺）和 Power Map Excel：`Power Map` 表是 50×50 / 100×100 / 200×200 的功耗密度网格（按面积加权分摊、带色阶条件格式），`Modules` 表是逐实例几何与功耗明细。
- **碰撞检测**：新增自动寻找空位；拖动或输入坐标时，如果会与已有实例重叠，实例会停在距离目标最近的可用边界，不会穿过障碍。已有重叠的旧实例会以虚线标出，可以拖到空位修正。
- **无 Chip 直接添加**：尚未创建 Chip 时点击模块左侧 `＋`，会自动创建一个尺寸适配该模块的 `Untitled Chip` 并放入模块。
- **层级复用**：多选实例后保存为组合模块；也可以把整个 Chip 保存为组合模块，继续放入更高层级 Chip。
- **原子同步**：模块是原子数据源；修改名称、尺寸、颜色、电源域、功耗条目或扩展字段后，作者拥有的 Chip 实例和多层组合模块会递归更新。实例名、坐标和手动覆盖的实例颜色保持不变。
- **导入导出**：模块和 Chip 均支持 JSON 导入/导出；功耗表格支持从 Excel/CSV 粘贴导入，功耗展示页支持 `.xlsx` 报告导出。
- **共享**：模块和 Chip 都可以发布到共享库，所有登录用户可见；只有作者可以修改、删除或取消共享。其他用户可以复制一份到自己的库后继续编辑。
- **数据隔离**：普通用户只能看到自己的私有数据和所有已共享数据，接口层同时校验 owner 权限。
- **统一账号**：通过 FP-3D 的 `structz_session` 校验身份，自动同步用户名和角色；FP-3D 管理员同时拥有本工具的全局配置权限，普通用户仍只能看到自己的数据。
- **主页挂载**：FP-3D 主页第二张卡片 Floorplan 通过受登录保护的 `/floorplan` 入口跳转到本工具。

## 页面说明

### 页面结构

- **配置**：维护全局电源域、PVT、Scenario 和扩展字段 KEY；管理员可编辑，所有用户共享读取。
- **Floorplan**：左右双栏布局，左侧是模块库和模块编辑器，右侧是当前 Chip 的 Floorplan、实例 Inspector 和实例列表。没有数据时可以载入示例，示例会生成 CPU / GPU / SRAM / NoC 和一个 `Demo SoC`。
- **功耗展示**：单项目模式展示多维筛选、汇总统计、明细表和只读功耗 Floorplan；多项目模式按同名模块对齐项目和日期，并提供图表与 Excel 导出。

### 模块编辑

- 模块可以新建、复制、删除、共享，也可以导入/导出 JSON。
- 编辑模块名称、尺寸、电源域或功耗条目后会自动保存，无需手动保存。
- X / Y 尺寸使用 µm，面积显示为 mm²。
- 电源域从「配置 → 电源域」中选择，电压随电源域自动继承；工作台不提供电压输入框，服务端保存时也会按配置校准。
- Scenario 与 PVT 从基础配置中选择，并随每条功耗条目保存；PVT 名称中可解析温度，例如 `TT_NV_85C`。
- 功耗单位：电压 V、温度 °C、电流 mA、功耗 mW。
- 点击模块左侧的 `＋`，可以直接把它加入右侧当前 Chip；没有 Chip 时会自动创建。
- Chip 顶部「＋ 添加模块」和空画布中央的 `＋` 都可直接打开模块选择器；当前 Chip 只读时会先复制一份到自己的账户再添加。
- 组合模块由 Chip 反向生成，显示冻结的子实例快照和递归功耗；共享模块只读，可以复制到自己的模块库。

### 批量导入功耗

模块编辑器中的「批量导入」支持从 Excel 直接粘贴 TSV，或粘贴 CSV。首行表头可使用：

```text
x  y  domain  scenario  pvt  current  power  temperature  date  comment
```

- `x` / `y` 会更新当前模块尺寸，其余每行生成一条功耗条目。
- `domain` 必须是当前模块已选择的电源域；`scenario` 和 `pvt` 必须已在配置页定义。
- 电压由 `domain` 对应的配置决定；即使粘贴内容带 `voltage` 列也会被忽略。
- 电流或功耗可只填一列，另一列按 `P(mW) = V(V) × I(mA)` 自动换算。
- 可留空 `date`，系统会使用当天日期；`comment` 可选。

### Chip 编辑

- 左侧模块库或模块编辑器都可以把模块加入当前 Chip。
- 在画布或实例列表中点击实例，可在 Inspector 编辑实例名、X / Y 坐标和实例颜色。
- Chip 标题显示整体尺寸；模块实例可按需显示名称、尺寸、面积、功耗和扩展信息，相同模块默认只显示一次尺寸。工具栏可切换字段、字号和文字颜色。
- 拖动时默认吸附网格，按住 `Alt` 临时关闭吸附；支持 Ctrl / Shift 多选和空白区域框选。
- 多选实例后可以反向保存为组合模块；整个 Chip 也可以保存为组合模块，供更高层级复用。
- 共享 Chip 只读，可以复制到自己的 Chip 后编辑。

### 功耗展示

- 可按 PVT、Scenario、电源域和日期筛选；日期默认选择数据中的最新值。
- 同一模块实例合并为一行，数量列显示实例数，单实例峰值取筛选范围内跨场景的最大值，汇总功耗为单实例峰值 × 数量。
- 勾选「显示电源域明细」可查看各域单实例功耗，取消后只显示总功耗。
- 单项目模式的只读 Floorplan 可按单实例功耗或功耗密度着色，并可选择显示功耗、密度、尺寸、坐标、PVT、Scenario、日期和扩展字段；「逐实例标注」控制是否每个实例都标注。
- 多项目对比可同时选择多个项目与目标日期；同名模块按名称对齐，每个项目/日期形成一列。目标日期优先取之前最近的数据，没有历史数据时向后退回并显示 `↩`。
- 对比图表支持分组柱状图、电源域堆叠图、趋势折线图和单项目单日期占比图；折线趋势建议至少选择 3 个日期。
- 扩展字段可按需勾选为附加列；点击「导出 Excel」会按当前筛选和列设置生成 `.xlsx` 报告，包含尺寸与坐标列。
- 「导出 Power Map」是独立入口：可勾选 PNG 热力图与 Power Map Excel，并选择网格精度与是否显示标注；文件名带 Chip 名与目标日期。

### 配置

- 电源域：维护可选电源域与固定电压，默认只有 `VDD / 0.80 V`；模块工作台不能修改这里的电压值。
- PVT：维护工艺角、电压和温度组合，默认只有 `TT_NV_85C`。
- Scenario：维护工作负载场景，默认 `READ / WRITE / IDLE`。
- 扩展字段：维护 KEY、显示名、值类型和说明；模块编辑器只能填写 VALUE。
- 配置是全局共享数据，只有管理员可以新增、编辑和删除；普通用户只读。数据库迁移时会把原管理员的配置复制为全局基线。
- 账号管理和 FP-3D 集成区域当前暂不显示，电源域、PVT、Scenario 与扩展字段仍正常维护。

## 数据与层级模型

模块分为两类：

- `leaf`：基础模块，拥有独立的电源域和功耗条目。
- `composite`：组合模块，拥有子实例快照。组合模块保存时冻结快照，因此其他用户不需要拥有原始子模块也能使用它。

模块和 Chip 都绑定 `projectId`。同一项目内模块名必须唯一，不同项目允许同名；原子同步只在被编辑模块所属项目内传播，不会修改其他项目中恰好同名的模块。复制项目会重新生成项目、模块、Chip 和所有内部实例 ID，复制后的数据与源项目完全独立。

Chip 实例同时保存 `moduleId` 和模块快照，因此共享或导出后仍可独立显示。作者修改模块时，服务端会把完整模块快照原子同步到该作者拥有的 Chip 实例和多层组合模块，并同步实例宽高、扩展子模块边界；实例名、坐标和手动覆盖的实例颜色不会被覆盖。其他用户把共享模块加入自己的 Chip 后，可在 Inspector 中点击「同步模块」获取作者的最新版本。

模块颜色也遵循同一套原子同步规则：仍跟随模块颜色的 Chip 实例和组合子实例会立即更新，手动覆盖颜色的实例保留自定义颜色。

组合模块中的功耗会递归汇总叶子模块条目。场景功耗按「同一实例 / 同一电源域在场景内取峰值，再求和」计算，避免同一域的多条 PVT 数据被重复相加。

功耗展示页按顶层实例的 `moduleId` 分组：同一模块只出现一行，数量为实例数；单实例功耗取筛选范围内递归功耗条目的峰值，汇总功耗为单实例峰值 × 数量。打开电源域明细时，各域列同样显示单实例功耗，底部合计按数量累加。

## JSON 格式

单模块导出：

```json
{
  "format": "fp-power-2d/module",
  "version": 1,
  "modules": [
    {
      "name": "CPU Cluster",
      "kind": "leaf",
      "width": 4200,
      "height": 3200,
      "color": "#4F7CFF",
      "domains": [{ "id": "dom-1", "name": "VDD_CPU", "description": "", "voltage": 0.8 }],
      "conditions": [
        {
          "id": "cond-1",
          "domainId": "dom-1",
          "scenario": "READ",
          "pvt": "TT_0.80V_25C",
          "voltage": 0.8,
          "temperature": 25,
          "current": 1000,
          "power": 800,
          "basis": "current",
          "date": "2026-11-21",
          "comment": "",
          "custom": { "clock": "1.8 GHz" }
        }
      ]
    }
  ]
}
```

批量模块导出使用 `modules` 数组；Chip 导出使用：

```json
{
  "format": "fp-power-2d/chip",
  "version": 1,
  "chip": {
    "name": "Demo SoC",
    "width": 12000,
    "height": 8000,
    "grid": 100,
    "instances": []
  }
}
```

导入时都会创建新的本地记录，不会覆盖已有模块或 Chip。组合模块内的 `module` 快照会原样保留。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `POWER2D_HOST` | `127.0.0.1` | 服务监听地址 |
| `POWER2D_PORT` | `8010` | 服务端口 |
| `POWER2D_DATA_DIR` | `./data` | 数据目录 |
| `POWER2D_DB` | `./data/power2d.db` | SQLite 文件 |
| `POWER2D_ADMIN_USERNAME` | `A00000000` | 首次启动管理员账号 |
| `POWER2D_ADMIN_PASSWORD` | 账号后 6 位 | 首次启动管理员密码 |
| `POWER2D_AUTH_MODE` | `local` | `local`、`fp3d` 或 `proxy`；统一启动器使用 `fp3d` |
| `POWER2D_FP3D_DB` | `../data/stackform.db` | FP-3D 中央账号数据库 |
| `POWER2D_FP3D_SESSION_COOKIE` | `structz_session` | FP-3D 登录 Cookie 名称 |
| `POWER2D_FP3D_HOME_URL` | `http://127.0.0.1:8000/` | 未登录或被退出时返回的 FP-3D 主页 |

## 挂载到 FP-3D 账户系统

认证适配层位于 `server/auth.py`。统一启动器会让本工具直接读取 FP-3D 中央数据库中的 `user_sessions`，并验证同主机共享的 `structz_session` Cookie：

```powershell
$env:POWER2D_AUTH_MODE = "fp3d"
$env:POWER2D_FP3D_DB = "D:\AI-Proj\data\stackform.db"
$env:POWER2D_FP3D_HOME_URL = "http://127.0.0.1:8000/"
```

行为说明：

1. 未登录访问 FP-POWER 2D 时，自动跳回 Silicon Desk 登录页。
2. 登录用户首次进入时，按用户名同步到本工具的 `user_accounts`，并复用既有 owner 数据。
3. 角色每次请求从 FP-3D 同步，管理员变更无需手工维护。
4. 在本工具点击退出会同时注销 FP-3D 会话并返回 Silicon Desk。
5. 账号创建、改密、删除继续只在 FP-3D 中完成。

`proxy` 模式仍保留，供未来由受信任网关注入身份时使用。owner 数据隔离和共享权限逻辑在所有模式下保持一致。

## 数据存储

默认 SQLite 文件位于 `data/power2d.db`，包含：

- `user_accounts`、`user_sessions`
- `projects`
- `modules`
- `chips`
- `global_property_keys`、`global_config_options`（全局共享配置）
- `property_keys`、`config_options`（迁移前的用户级配置，保留兼容）
- `config_seeded`（用户默认配置初始化标记）

私有数据通过 owner 过滤；共享数据通过 `is_shared` 暴露给所有登录用户。所有写接口都会再次校验 owner，不能只靠前端隐藏按钮。

备份时停止服务后复制整个 `data/` 目录即可。

## 开发与测试

```powershell
python -m pip install -r requirements-dev.txt
python -m pytest -q
```

API 文档由 FastAPI 自动生成：<http://127.0.0.1:8010/docs>

可选浏览器冒烟测试：

```powershell
python -m playwright install chromium
python tests/ui_smoke.py
python tests/ui_basic.py
python tests/ui_share.py
python tests/ui_atomic_summary.py
python tests/ui_v12.py
```

UI 脚本默认连接 `http://127.0.0.1:8010`，截图输出到 `artifacts/ui/`。建议使用独立的 `POWER2D_DATA_DIR` 运行，避免测试账号和示例数据写入正式库。

## 当前边界

- 层级、快照和扩展字段使用 JSON 导入/导出；功耗表格支持从 Excel/CSV 粘贴导入，展示页支持 `.xlsx` 报告导出，但暂未提供 `.xlsx` 工厂文件反向导入。
- 作者编辑模块时，自己的 Chip 和多层组合模块会原子同步；其他用户拥有的 Chip 使用共享快照，可在 Chip Inspector 中手动同步。
- 尚未实现撤销 / 重做、版本历史和细粒度只读分享链接。
- 当前面向桌面浏览器；窄屏会变成单列布局，但复杂 Floorplan 编辑建议使用 1280px 以上宽度。
