# 构栈 / STRUCT.Z V1.0.1

一个用于设计和展示几何结构堆叠的轻量工具，不是游戏。界面分为三个连续工作区：

1. **基础构件**：选择矩形体、圆柱体或球体，输入名称、尺寸和颜色，实时生成单个构件，也可从 CSV / JSON 导入。颜色支持常用色板、`orange` / `lightblue` 等 HTML 颜色名，以及 `#RRGGBB`。
2. **组合结构**：把基础构件作为实例加入组合，可重命名组合，并逐个编辑实例名称、X / Y / Z 坐标和绕 Z 轴旋转角。
3. **堆叠场**：把组合结构或基础构件放入场景，可命名、显示/隐藏、镜像和按固定角度旋转每个实例；按 X / Y 投影自动计算 Z，并可用俯视、仰视、前视、后视、左视、右视拖动或直接输入坐标。

数据自动保存到本机 SQLite。顶栏可以在多个项目之间切换、新建空白项目和另存副本；跨项目复用的基础构件可放入共享库。当前项目可导出为完整 JSON，也可下载 SQLite 备份。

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

### 独立 Windows 版

发布包中的 `StructZ.exe` 已包含 Python、Web 服务和 PPTX 生成所需组件，不要求安装 Python、Node.js 或 Codex。适用于 64 位 Windows 10 / 11，浏览器使用系统默认浏览器即可。

1. 解压 `StructZ-V1.0.1-win64.zip`。
2. 双击 `StructZ.exe`。
3. 等待本地服务就绪，浏览器会自动打开；也可在启动窗口中点击“打开浏览器”。
4. 关闭启动窗口即可停止服务并释放端口。

打包版默认把数据库和日志保存在：

```text
%LOCALAPPDATA%\StructZ\data\
```

默认端口为 `8000`。若端口被占用，启动器会自动选择后续可用端口。可通过 `STACKFORM_DATA_DIR`、`STACKFORM_DB` 和 `STRUCTZ_PORT` 覆盖数据目录、数据库文件和端口。

### 源码运行

要求 Python 3.11 或更高版本。首次运行：

```powershell
cd D:\AI-Proj
python -m pip install -r requirements.txt
.\start.bat
```

浏览器打开 <http://127.0.0.1:8000>。

也可以直接双击 `start.bat`。如果系统允许执行 PowerShell 脚本，可改用 `.\start.ps1`；否则运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

源码运行时默认数据库为 `D:\AI-Proj\data\stackform.db`。如需使用其他数据库：

```powershell
$env:STACKFORM_DB = "D:\path\to\your.db"
.\start.bat
```

如需整体更换数据目录，可设置 `STACKFORM_DATA_DIR`；显式设置 `STACKFORM_DB` 时，数据库文件优先。

## 操作要点

- 顶栏“项目”下拉切换已保存项目；“新建”创建空白项目，“另存”将当前项目复制为新项目并切换到副本；“项目名称”输入框可直接重命名当前项目。
- 顶栏“示例”替换当前项目的内容；“清空”只清空当前项目，不影响其他项目和共享库。
- 左栏标题旁的形状下拉可选择矩形体、圆柱体或球体，点击 `+` 直接创建对应基础构件。
- 左栏“共享库”把基础构件存入本机全局共享库，也可把共享构件复制到当前项目。共享构件按名称更新；复制进项目后会生成新的构件 ID，不影响其他项目。
- 左、中、右面板之间的分隔条可拖动，列宽会记忆在浏览器中。
- 堆叠场支持 `透视 / 俯视 / 仰视 / 前视 / 后视 / 左视 / 右视` 七种视角。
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

### 堆叠六视图 PPTX

顶栏“视图 PPTX”会从当前堆叠场抓取六张图并生成六页 PowerPoint，每页一张图：

1. 俯视
2. 前视
3. 左视
4. 斜上 45° · 右前
5. 斜上 45° · 左前
6. 当前视图

若“XY 尺寸”已开启，按实例启用的尺寸标注及当前字号倍率也会进入这六张截图。前视只保留 X、左视只保留 Y。俯视截图会临时关闭阴影和阴影地面，导出后恢复原设置。导出完成后，工作区会恢复到导出前的视角与相机位置。固定六页导出仍保持原定义；后视、右视和仰视可通过“当前视图”页进入 PPTX。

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

导入与导出的自动验收覆盖：基础构件 CSV（含 UTF-8 BOM、中文表头、引号逗号和 HTML 颜色名）、基础构件 JSON、组合结构 JSON（ID 或名称引用基础构件）、完整项目 JSON 往返、项目切换/新建/另存及 ID 重映射、共享构件跨项目复用、SQLite 备份以及 PPTX 导出。

## 测试

```powershell
node --test tests\geometry.test.js tests\importers.test.js
python -m pytest -q tests\test_api.py
python tests\e2e_check.py
```

浏览器验收会使用独立临时 SQLite 和随机端口，不会修改当前项目数据库。首次运行前需要：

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

- SQLite 表：项目、基础结构、组合结构、组合实例、堆叠场、堆叠项、工作区状态、共享构件。
- `GET /api/projects`：列出项目与当前项目。
- `POST /api/projects`：新建空白项目。
- `POST /api/projects/duplicate`：将当前项目另存为副本。
- `POST /api/projects/{project_id}/activate`：切换当前项目。
- `GET /api/shared-components`：读取全局共享构件库。
- `POST /api/shared-components`：按名称新增或更新共享构件。
- `GET /api/project`：读取项目。
- `PUT /api/project`：保存项目。
- `POST /api/project/import`：导入项目。
- `GET /api/project/export`：导出项目 JSON。
- `POST /api/project/export/views.pptx`：上传六张堆叠视图并导出多图 PPTX。
- `GET /api/project/export/names.pptx`：兼容旧版的结构名称 PPTX。
- `POST /api/project/sample`：载入示例。
- `POST /api/project/reset`：清空项目。
- `GET /api/database`：下载 SQLite 备份。

服务端会校验 ID 唯一性、基础结构引用和堆叠来源引用，非法导入返回 422，不会写入数据库。

## 当前边界

- 尚未实现撤销/重做。
- 自动 Z 检测的是旋转后投影包围盒的重叠，允许悬挑和部分接触，不阻止碰撞。
- 共享库目前支持存入和加入项目，尚未提供共享条目的编辑或删除。
- 目前以桌面三栏工作流为主，未单独适配手机布局。
