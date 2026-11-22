# Silicon Desk / STRUCT.Z + FP-POWER 2D V2.0.2

> V2.0.2：Silicon Desk、STRUCT.Z 与 FP-POWER 2D 首次合并发布。两个工具共用账号、主页入口和联合启动器，新增二维 Floorplan、模块功耗建模、层级复用和功耗对比分析。

Silicon Desk 是一个“芯片开发的小工具”工作台。主页当前提供 4 个入口：3D 堆叠、Floorplan、功耗和性能。其中 3D 堆叠（STRUCT.Z）和 Floorplan（FP-POWER 2D）已经可用；功耗和性能模块仍标注为开发中。

一个用于设计和展示几何结构堆叠的轻量工具，不是游戏。界面分为三个连续工作区：

1. **基础构件**：选择矩形体、圆柱体或球体，输入名称、尺寸和颜色，实时生成单个构件，也可从 CSV / JSON 导入。颜色支持常用色板、`orange` / `lightblue` 等 HTML 颜色名，以及 `#RRGGBB`。
2. **组合结构**：把基础构件作为实例加入组合，可重命名组合，并逐个编辑实例名称、X / Y / Z 坐标和绕 Z 轴旋转角。
3. **堆叠场**：把组合结构或基础构件放入场景，可命名、显示/隐藏、镜像和按固定角度旋转每个实例；按 X / Y 投影自动计算 Z，并可用俯视、仰视、前视、后视、左视、右视拖动或直接输入坐标。

数据自动保存到服务端 SQLite。账号、登录会话和公共共享库保存在中央数据库；每个账号的项目、基础构件、组合结构和堆叠数据分别保存在独立的用户数据库文件中，账号之间不会互相看到项目。顶栏可以在多个项目之间切换、新建空白项目和另存副本；基础构件、组合结构和完整堆叠场都可以通过共享库上传、加入当前项目或下载为 JSON。当前项目可导出为完整 JSON，也可下载当前账号的 SQLite 备份。

## Floorplan / FP-POWER 2D

FP-POWER 2D 作为 Silicon Desk 的第二个工具，与 STRUCT.Z 一起发布：

- 三个页签：**配置**、**Floorplan**、**功耗展示**。
- 模块配置包含 X / Y 尺寸、颜色、电源域、PVT、Scenario、电流、功耗、日期、注释和可扩展 KEY-VALUE。
- Floorplan 支持新增模块实例、坐标输入、鼠标拖动、网格吸附、碰撞回弹、多选、组合大模块和整个 Chip 复用。
- 模块与 Chip 按项目隔离，自动保存；支持 JSON 导入导出、共享库和作者权限保护。
- 功耗展示支持 PVT / Scenario / 电源域 / 日期筛选、同名模块合并、跨项目与跨日期比较、图表和 Excel 导出。
- 实例标注分布在模块内部四边，支持字段选择、字号、颜色、长文本省略和悬停详情。
- 完整说明见 [`FP-POWER-2D/README.md`](FP-POWER-2D/README.md)，需求基线见 [`FP-POWER-2D/docs/REQUIREMENTS-v1.3.md`](FP-POWER-2D/docs/REQUIREMENTS-v1.3.md)。

## 主页与账号

- 主页地址为 <http://127.0.0.1:8000/>，STRUCT.Z 地址为 <http://127.0.0.1:8000/structz>。
- 主页采用亮色简洁布局；未登录时只显示登录区，登录成功后才显示 4 个工具入口。
- 账号格式固定为 **1 位字母 + 8 位数字**，例如 `A12345678` 或 `a12345678`；首字母支持小写，账号创建后保留输入的大小写，登录查询不区分大小写。
- 新账号的默认密码是账号后 6 位数字，例如 `B12345678` 的默认密码为 `345678`。
- 首次启动会自动创建管理员 `A00000000 / 000000`，并标记为“需要修改默认密码”。
- 管理员可以创建普通用户或管理员、重置密码、删除账号；不能删除当前登录账号。
- 所有用户都可以登录、退出和修改自己的密码。修改密码需要提供当前密码，新密码至少 6 位。
- 登录状态使用 HttpOnly Cookie `structz_session` 保存，有效期 7 天；退出时同时清除服务端会话和浏览器 Cookie。
- 未登录访问 `/structz` 会跳转到 `/?next=%2Fstructz`，登录成功后自动回到 STRUCT.Z。
- `/api/health` 保持公开；项目、共享库、导出和数据库下载接口都要求登录。管理员账号接口还要求 `admin` 角色。
- 可通过环境变量 `STRUCTZ_ADMIN_USERNAME` 和 `STRUCTZ_ADMIN_PASSWORD` 覆盖首次创建的管理员账号与密码。仅在数据库中还没有任何账号时生效。

每个账号拥有独立的 SQLite 数据库文件，默认位置为 `data/users/<账号>.db`，例如 `data/users/A12345678.db`。项目列表、当前项目、基础构件、组合结构和堆叠场景都只写入当前登录账号的用户库，其他账号无法通过项目 ID 访问。中央数据库只保存账号、登录会话和公共共享库。共享库条目按上传时的登录账号记录所有权：所有登录用户都可以查看、使用和下载，只有上传账号可以更新或删除自己的条目。删除账号会同时删除该账号的用户数据库文件。多用户部署时请妥善管理管理员账号，并在首次登录后修改默认密码。

## 坐标与自动堆叠

- `X`：长度方向。
- `Y`：宽度方向。
- `Z`：高度方向，向上为正。
- 自动堆叠只计算 Z，**不会修改 X / Y**。
- 计算依据是结构绕 Z 轴旋转后的 X / Y 投影包围盒。
- 矩形体使用长 X、宽 Y、高 Z；圆柱体使用底面直径 X、底面直径 Y 和高 Z；球体使用 X / Y / Z 三个直径，并可形成椭球。

自动 Z 的规则：

1. 按堆叠序列的 `stackOrder` 从上到下处理。
2. 将当前结构与已经放置的结构做 X / Y 投影重叠检测。
3. 如果没有任何重叠，落在“基准 Z”。
4. 如果与一个或多个结构重叠，落在这些结构中最高顶面的 Z 加“间距”。
5. 与某个结构仅在边界接触不算重叠。

验收示例：三个相同落点、高度分别为 `1 / 2 / 3`、间距为 `0.5` 的结构，Z 依次为 `0 / 1.5 / 4.0`。

关闭“Z 自动堆叠”后进入手动模式：可在前视、后视、左视、右视中拖动 Z，也可以在坐标框直接输入 Z。

隐藏的堆叠实例不会出现在三维视图中，但仍会按其 X / Y 投影参与自动 Z 与占位支撑计算。这样可以先隐藏展示对象，同时保持上层结构的堆叠高度不变。

## 安装与启动

### 发布方式

V2.0.2 仅发布源码，不提供新的独立 EXE。旧版 EXE 不包含联合主页、统一账号和 FP-POWER 2D。

### 源码运行

要求 Python 3.11 或更高版本。首次运行：

```powershell
cd D:\AI-Proj
python -m pip install -r requirements.txt
python -m pip install -r FP-POWER-2D\requirements.txt
.\start.bat
```

浏览器打开 <http://127.0.0.1:8000/>。`start.ps1` / `start.bat` 会同时启动 FP-3D（8000）与 FP-POWER 2D（8010）。登录后可从主页第二张卡片 **Floorplan** 进入功耗与二维布局工具；如需直接进入 STRUCT.Z，可使用 <http://127.0.0.1:8000/structz>。

也可以直接双击 `start.bat`。如果系统允许执行 PowerShell 脚本，可改用 `.\start.ps1`；否则运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

源码运行时，中央数据库默认为 `D:\AI-Proj\data\stackform.db`，用户数据库默认为 `D:\AI-Proj\data\users\`。如需使用其他中央数据库：

```powershell
$env:STACKFORM_DB = "D:\path\to\your.db"
.\start.bat
```

如需整体更换数据目录，可设置 `STACKFORM_DATA_DIR`；显式设置 `STACKFORM_DB` 时，中央数据库文件优先。用户数据库目录可用 `STACKFORM_USERS_DIR` 单独指定。

### Linux 服务器部署

建议把可写数据放在源码目录之外，并为服务运行账号授予独占读写权限：

完整生产部署（Ubuntu 24.04 / Debian 12、systemd、Nginx、HTTPS、数据迁移、备份与升级）请参阅 [DEPLOY_LINUX.md](DEPLOY_LINUX.md)。以下命令仅用于快速手工验证。

```bash
sudo mkdir -p /var/lib/silicon-desk/users
sudo chown -R silicon-desk:silicon-desk /var/lib/silicon-desk
sudo chmod 750 /var/lib/silicon-desk /var/lib/silicon-desk/users

export STACKFORM_DATA_DIR=/var/lib/silicon-desk
export STACKFORM_DB=/var/lib/silicon-desk/stackform.db
export STACKFORM_USERS_DIR=/var/lib/silicon-desk/users
python launch_all.py
```

Linux 生产部署还需要确保 FP-POWER 2D 的依赖已安装，并按目标网络环境配置 `FP3D_POWER2D_URL`、`POWER2D_PORT` 和反向代理；详见部署文档。

生产环境建议用 systemd 或容器托管进程，并由 Nginx/Caddy 提供 HTTPS 反向代理。不要把 `data/` 或 `/var/lib/silicon-desk/` 暴露为静态目录。中央数据库包含账号和共享库，`users/` 目录包含每个账号的独立项目数据；完整备份需要同时覆盖两者并保留 SQLite 的 `-wal` / `-shm` 一致性，或使用应用提供的备份接口分别备份当前账号数据。

联合启动器默认使用 `8000`（FP-3D）和 `8010`（Floorplan）。可分别通过 `FP3D_PORT` 和 `POWER2D_PORT` 覆盖；若端口已有对应服务，启动器会复用，若被其他程序占用则会明确报错。

## 操作要点

- 主页顶部提供登录、退出、修改密码和账号管理入口；4 个工具卡片中“3D 堆叠”和“Floorplan”当前可用。
- STRUCT.Z 顶栏左侧的“主页”可返回 Silicon Desk 主页。
- 顶栏“项目”下拉切换已保存项目；“新建”创建空白项目，“另存”将当前项目复制为新项目并切换到副本；“项目名称”输入框可直接重命名当前项目。
- 顶栏“帮助”打开常用操作指南；右侧堆叠视图上方也提供拖动、多选等快捷提示和帮助入口。
- 顶栏“示例”替换当前项目的内容；“清空”只清空当前项目，不影响其他项目和共享库。
- 左栏标题旁的形状下拉可选择矩形体、圆柱体或球体，点击 `+` 直接创建对应基础构件。
- 基础构件详情提供“等比缩放”。输入百分比并应用后，会按同一比例实际修改长、宽、高，而不是只改变预览显示。
- 基础构件、组合结构和堆叠场三个工作区各有一个醒目的绿色“共享”按钮。点击后先选择“上传当前对象”或“使用共享对象”，再打开公共共享库并自动定位到对应类型。
- 组合结构上传时会连同依赖基础构件一起保存；完整堆叠上传时会连同所有依赖基础构件和组合一起保存，并允许修改共享名称（默认“项目名 · 堆叠”）。加入共享堆叠采用追加方式，不会覆盖当前堆叠场。
- 共享条目都可以复制到当前项目或下载为 JSON；共享堆叠下载为 `structz-stack-bundle`。上传时自动使用当前登录账号作为上传者，不能自行填写署名；只有该账号可以更新和删除自己的条目，其他登录用户只能使用和下载。
- 左、中、右面板之间的分隔条可拖动，列宽会记忆在浏览器中。
- 堆叠场支持 `透视 / 俯视 / 仰视 / 前视 / 后视 / 左视 / 右视` 七种视角。
- 堆叠工具栏的“Z 比例”可在 5%–1000% 之间调整 Z 轴显示比例。它只影响三维视图中的高度表现，不改变真实 Z 坐标或自动堆叠结果，并按本机记忆。
- “XY 尺寸”总开关会在基础构件、组合结构或堆叠场景中用双箭头和数字标注投影尺寸。透视、俯视、仰视和斜视显示 X / Y；前后视只保留平行于屏幕的 X 尺寸；左右视只保留平行于屏幕的 Y 尺寸。右侧每个堆叠实例还可在详情中单独勾选“XY”，列表行也提供 `XY` 快捷按钮；隐藏的实例不会显示标注。
- 堆叠工具栏的“字号”可将 XY 尺寸标注设为 `75% / 100% / 125% / 150% / 200%`，三个工作区同步生效，字号与总开关都会记忆在浏览器中。
- 底部状态栏右侧的“界面字号”可整体调整界面文字为 `100% / 115% / 125% / 140% / 155% / 170%`，默认 125%，设置会记忆在本机。
- 中栏“组合名称”输入框可直接重命名当前组合，标签、预览、堆叠来源和导出内容会同步更新。
- 堆叠详情支持修改实例名、显示状态、`0° / 90° / 180° / 270°` 旋转，以及 X / Y 镜像。
- 新加入堆叠场的实例会按“组合名 0、组合名 1……”自动编号，编号从 0 开始并跳过已占用名称。
- 堆叠列表可勾选多个实例，再点“存为组合”。所选实例会摊平为新的组合结构，保留旋转、镜像、相对坐标和层间高度；原堆叠项不会被删除，新组合会自动切换为中栏当前组合，可直接重命名。
- “坐标”可选“中心点”或“0点”。中心点把 X / Y 视为结构投影中心；0点把 X / Y 视为投影左下角。该设置同时用于新增堆叠实例的默认落点和坐标输入显示，Z 始终表示结构底面高度。
- 俯视 / 仰视拖动调整 X / Y；前视 / 后视拖动调整 X，手动模式下同时可调 Z；左视 / 右视拖动调整 Y，手动模式下同时可调 Z。
- 仰视时自动隐藏地面网格和阴影平面，避免地面挡在相机与结构之间；切回其他视角会恢复。
- 拖动默认按“吸附”步长取整；按住 `Shift` 可临时关闭吸附。
- 堆叠列表的上下箭头改变处理顺序，也会改变自动 Z 结果。
- 滚轮缩放，透视视角可旋转观察。

## 导入与导出

### 完整项目

- “导出 JSON”下载当前项目完整快照。
- “导入项目”用 JSON 文件替换当前项目并立即写入 SQLite；为避免不同项目的 ID 冲突，导入时会重新生成构件、组合、实例和堆叠项 ID，并完整重映射引用。
- 项目下拉、新建、另存和自动保存都直接使用本机 SQLite。共享库独立于当前项目，不属于单个项目 JSON。
- 右上角数据库按钮下载当前 SQLite 的在线备份。

### 基础构件与组合结构文件

- 左栏“导入 CSV / JSON”追加基础构件；底部“导出”下载当前项目的全部基础构件 CSV，“模板”下载可直接修改再导入的 CSV 模板。
- 中栏右上角可导入组合结构 JSON、导出当前组合结构、下载组合结构 JSON 模板。导出的组合 bundle 会包含其依赖的基础构件，便于在其他项目中完整复现。
- 顶栏绿色“共享库”按钮始终可见，并显示公共条目总数；基础构件区、中栏组合结构区和右侧堆叠场各有独立共享按钮，打开时会自动筛选到对应类型。
- 共享库弹窗按“1 存入共享库、2 从共享库取用”组织。上方卡片直接显示当前基础构件、组合和堆叠，并给出“存入 / 更新共享条目”按钮；下方每个条目使用“加入当前项目（含依赖） / 加入当前堆叠 / 下载 / 删除”文字按钮，不再使用含义不明的箭头图标。
- 弹窗支持“全部 / 基础构件 / 组合结构 / 堆叠”筛选。共享堆叠会保存完整堆叠场景及依赖结构，加入项目时重新生成构件、组合、实例和堆叠项 ID，并把实例追加到当前场景。若同名条目属于其他账号或类型不同，界面会提示名称冲突并阻止覆盖。

### 堆叠六视图 PPTX

顶栏“视图 PPTX”会从当前堆叠场抓取六张图并生成六页 PowerPoint，每页一张图：

1. 俯视
2. 前视
3. 左视
4. 斜上 45° · 右前
5. 斜上 45° · 左前
6. 当前视图

若“XY 尺寸”已开启，按实例启用的尺寸标注及当前字号倍率也会进入这六张截图。前视只保留 X、左视只保留 Y。俯视截图会临时关闭阴影和阴影地面，导出后恢复原设置。导出完成后，工作区会恢复到导出前的视角与相机位置。固定六页导出仍保持原定义；后视、右视和仰视可通过“当前视图”页进入 PPTX。

两个斜上 45° 视图按最终截图固定的 16:9 画幅重新取景，不再沿用屏幕工作区的宽高比。相机会根据完整包围盒、尺寸标注和水平/垂直视场计算距离；截图若检测到内容触碰画布边缘，会自动扩大取景后重拍，确保宽而分散的堆叠结构也完整进入画面。

导出截图会自动隐藏地面网格，并按结构实际内容裁掉周围空白，只保留约 3.5% 的小内边距；PPTX 再按原图宽高比适配图片区，不会把图片拉伸或放入过大的空白框。

PPTX 由纯 Python 的 `python-pptx` 生成，不再依赖 Node.js、Codex 或外部转换程序。前端以 JPEG data URL 上传六张图，服务端在临时目录生成 PPTX，下载完成后自动清理。旧版结构名称索引接口仍保留，便于已有脚本兼容。

### 基础构件 CSV

表头支持 `name,shapeType,length,width,height,color,notes`，也支持 `名称,形状,长,宽,高,颜色,备注`。`shapeType` 可写 `box`、`cylinder`、`sphere`，也接受 `矩形`、`圆柱体`、`球体` 等中文别名；省略时默认为矩形体。`color` 可写 `#RRGGBB`、三位 HEX 或 HTML 颜色名（如 `orange`、`lightblue`），导入后统一规范化为大写 `#RRGGBB`。示例：

```csv
name,shapeType,length,width,height,color,notes
立柱,cylinder,1.2,1.2,3.0,#E15632,主柱
横梁,box,4.8,0.7,0.55,#2E5B4C,
球饰,sphere,1.0,1.0,1.0,#D9A441,装饰球
```

### 基础构件 JSON

可直接导入数组，也可导入含 `baseStructures` 的项目快照：

```json
[
  {
    "name": "立柱",
    "shapeType": "cylinder",
    "length": 1.2,
    "width": 1.2,
    "height": 3.0,
    "color": "#E15632",
    "notes": "主柱"
  }
]
```

### 组合结构 JSON

实例可通过 `baseStructureId` 引用已有基础结构，也可用 `baseStructureName` 按名称引用。导入时会生成新的实例 ID。

```json
[
  {
    "name": "门架",
    "description": "双柱与横梁",
    "instances": [
      { "name": "左柱", "baseStructureName": "立柱", "x": -1.5, "y": 0, "z": 0, "rotationZ": 0 },
      { "name": "右柱", "baseStructureName": "立柱", "x": 1.5, "y": 0, "z": 0, "rotationZ": 0 }
    ]
  }
]
```

基础构件和组合结构导入采用追加方式；项目导入采用替换方式。

组合结构导出使用 `structz-composite-bundle` 格式，同时包含依赖的基础构件；模板下载也使用同一格式。导入 bundle 时，缺失的依赖构件会先加入当前项目，再解析实例引用。

导入与导出的自动验收覆盖：基础构件 CSV（含 UTF-8 BOM、中文表头、引号逗号和 HTML 颜色名）、基础构件 JSON、组合结构 JSON（ID 或名称引用基础构件）、完整项目 JSON 往返、项目切换/新建/另存及 ID 重映射、共享构件与共享组合跨项目复用、共享堆叠上传/下载/追加及引用重映射、SQLite 备份以及 PPTX 导出。

## 测试

```powershell
node --test tests\geometry.test.js tests\importers.test.js tests\colors.test.js
python -m pytest -q tests\test_api.py
python tests\e2e_check.py
```

浏览器验收会使用独立临时中央数据库、独立用户数据库目录和随机端口，不会修改当前项目或账号数据。首次运行前需要：

```powershell
python -m pip install pytest playwright
python -m playwright install chromium
```

若本机已安装 Google Chrome，E2E 会直接使用它。

## 构建与发布

安装构建依赖并生成独立 EXE：

```powershell
python -m pip install -r requirements-build.txt
python -m PyInstaller --noconfirm --clean StructZ.spec
```

也可运行 `.\build_release.ps1`，一次完成 EXE 构建、源码归档和 Windows 发布 ZIP。产物写入 `dist` 与 `releases`；构建过程不会读取或打包 `data`、`artifacts` 中的本机项目内容。

## 数据与接口

- 中央 SQLite 表：共享构件、账号和登录会话。每个账号的用户库包含项目、基础结构、组合结构、组合实例、堆叠场、堆叠项和工作区状态。
- `POST /api/auth/login`：登录并写入会话 Cookie。
- `GET /api/auth/me`：读取当前登录状态。
- `POST /api/auth/logout`：退出并删除服务端会话。
- `POST /api/auth/change-password`：修改当前账号密码。
- `GET /api/admin/users`：管理员读取账号列表。
- `POST /api/admin/users`：管理员创建账号并返回默认密码。
- `POST /api/admin/users/{username}/reset-password`：管理员把账号重置为默认密码。
- `DELETE /api/admin/users/{username}`：管理员删除账号，禁止删除当前账号。
- `GET /api/projects`：列出项目与当前项目。
- `POST /api/projects`：新建空白项目。
- `POST /api/projects/duplicate`：将当前项目另存为副本。
- `POST /api/projects/{project_id}/activate`：切换当前项目。
- `GET /api/shared-components`：读取全局共享构件库；返回每个条目的上传账号和当前账号是否可编辑。
- `POST /api/shared-components`：按名称新增或更新基础构件、组合结构或堆叠共享条目。使用 `kind: "base" | "composite" | "stack"` 区分类型；组合条目通过 `baseStructures` 和 `compositeStructure` 携带依赖，堆叠条目通过 `baseStructures`、`compositeStructures` 和 `stackScene` 携带完整场景。上传者由登录会话自动确定，非上传账号更新返回 403。
- `DELETE /api/shared-components/{component_id}`：删除共享构件；仅上传者可以删除。
- `GET /api/project`：读取项目。
- `PUT /api/project`：保存项目。
- `POST /api/project/import`：导入项目。
- `GET /api/project/export`：导出项目 JSON。
- `POST /api/project/export/views.pptx`：上传六张堆叠视图并导出多图 PPTX。
- `GET /api/project/export/names.pptx`：兼容旧版的结构名称 PPTX。
- `POST /api/project/sample`：载入示例。
- `POST /api/project/reset`：清空项目。
- `GET /api/database`：下载当前登录账号的 SQLite 项目备份；不包含账号、会话和其他账号的数据。

服务端会校验 ID 唯一性、基础结构引用和堆叠来源引用，非法导入返回 422，不会写入数据库。

## 当前边界

- 尚未实现撤销/重做。
- 自动 Z 检测的是旋转后投影包围盒的重叠，允许悬挑和部分接触，不阻止碰撞。
- 每个账号的项目数据已按独立 SQLite 文件隔离；共享库仍是服务端公共资源，所有登录用户可见，但修改和删除受上传账号限制。共享库不提供跨设备云同步。
- 删除账号会永久删除该账号的用户数据库文件；中央数据库中的共享库条目不随账号删除。
- 功耗和性能模块目前只有主页入口和“开发中”状态，尚未实现功能。
- 目前以桌面三栏工作流为主，未单独适配手机布局。
