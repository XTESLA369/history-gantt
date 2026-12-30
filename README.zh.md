# History Gantt

![History Gantt](cover.png)

[English](README.md) | **简体中文**

一个 **Obsidian Bases 视图**（和 Mermaid Base Views 平级的自定义视图类型），专门用来画
「人物 / 事件」类历史时间线。它不生成 mermaid 文本，而是直接自绘 SVG 级别的 DOM，
因此解决了 mermaid gantt 一直做不到的几件事：

| 痛点 | Mermaid Base Views 的 gantt | History Gantt |
| --- | --- | --- |
| 条上的文字 | 只能是 `文件名 + 可见列`，改不成单独的 frontmatter 属性 | 任意 frontmatter 属性，或 `{creatorname} · {publishdate}` 模板 |
| 事件竖线标签 | 全部挤在一行，密了就糊成一片 | 自动分层错开（可设层数）、可竖排 / 斜排，放不下的折叠成 `+N` 并提示 |
| 人物头像 | 只能塞进条内的小图标 | 左侧缩略图列，取 `image` 属性里的 `[[xxx.png]]`，可调大小 |
| 配色 | mermaid 的 `active / done / crit` 三个 class，实际全是一个颜色 | 按属性值（如 `creationtype`）分配调色板颜色，带图例，可逐个覆盖 |
| 点击 | 依赖 mermaid 的链接补丁 | 条 / 头像 / 竖线 / 标签都可点击跳转，支持 Ctrl/⌘ 新标签页、悬停预览 |

## 效果

默认样式：头像在条形最左端，事件竖排在下方分层错开，颜色按属性取值分配。

![默认样式](preview/shotA.png)

悬停聚焦：鼠标停在某个条目上，其余全部灰显，同一篇笔记的条形、头像和事件竖线一起高亮。

![悬停聚焦](preview/shotI.png)

每行一个颜色 + 左侧列显示 frontmatter 属性（这里是 `formula.creatorage` 享年）。

![每行一个颜色](preview/shotJ.png)

更多排版（`#A`–`#L`，共 12 种）见下面的「预览页」一节。

## 安装

**手动安装（最稳）**：下载 release 里的 `main.js`、`manifest.json`、`styles.css`，
放进 `<你的库>/.obsidian/plugins/history-gantt/`，然后在 设置 → 第三方插件 里启用。

**或者用脚本**（会自己 `npm run build` 再复制）：

```bash
git clone https://github.com/XTESLA369/history-gantt.git
cd history-gantt
bash install.sh "/path/to/Your Vault"
```

脚本会把三个文件复制到 `<你的库>/.obsidian/plugins/history-gantt/`，
并把这个插件加进 `community-plugins.json` 的启用列表。
之后在 Obsidian 里执行命令面板 → *Reload app without saving*（或重启）即可。

需要 Obsidian **1.10.0+**（自定义 Bases 视图 API）。

## 使用

1. 打开任意 `.base` 文件。
2. 右上角视图切换按钮 → **History Gantt**。
3. 打开视图设置（工具栏的配置按钮）填写属性。
4. 如果 Base 里没填，插件会用「插件设置 → 兜底属性」里的值。

### 视图选项

| 分组 | 选项 | 说明 |
| --- | --- | --- |
| 时间轴 | 开始日期属性 | 条形起点，例如 `note.creatorborn` |
| | 结束日期属性 | 条形终点，例如 `note.creatordeath`；留空则画一个圆点 |
| | 事件竖线属性 | 每个日期画一条竖线，例如 `note.publishdate` |
| 文字 | 条上的文字（属性） | **取代文件名的那个选项**，例如 `note.creatorname` |
| | 条上的文字（模板） | `{creatorname} · {publishdate}`，支持 `{note.x}` `{file.basename}` `{formula.x}`，优先级高于上面的属性 |
| | 文字位置 | 条内（默认，放不下自动移到条外）/ 条外右侧 / 左侧固定列 |
| | 事件标签（属性 / 模板） | 竖线下方的事件名，默认 `file.basename`（笔记标题） |
| | 悬停提示附加属性 | 例如 `note.introduction` |
| 配色 | 配色属性 | 按取值配色，例如 `note.creationtype` |
| | 配色方式 | 按属性值 / 每行一个颜色 / 全部单色 |
| 缩略图 | 人物缩略图属性 | 例如 `note.image`，值可以是 `[[xxx.png]]` 或 `xxx.png` |
| | **缩略图位置** | **条形最左端**（默认，头像跟着条形走）/ 左侧固定列 / 不显示头像 |
| | 缩略图大小 | 18 / 24 / 32 px |
| | **左侧列文字属性** | 左侧列显示任意 frontmatter 属性，例如 `note.creatorname`、`note.publishdate`；留空则该列不出现 |
| | 左侧列文字模板 | `{creatorname} · {publishdate}`，优先级高于上面的属性；占位符没值时连分隔符一起去掉 |
| 事件标签防重叠 | 标签层数 | 0–8，`0` 表示只留圆点（标签靠悬停看）。标签按「二维紧凑装填」排布：只有真正横向重叠的标签才会互相往下让，短标签不会被同一层里的长标签顶下去 |
| | 标签方向 | 水平 / 斜向上 30° / 45° / 60° / 竖排（向下读） |
| | 显示事件竖线 | 开 / 关 |
| 交互 | **悬停聚焦** | 开（默认）/ 关。鼠标悬浮到条形、头像或事件竖线上时，其他条目淡出成灰色，只留当前这一条（以及属于同一篇笔记的竖线和标签）保持原色，条叠在一起时也能一眼看清对应关系 |
| 版式 | **横向缩放** | 0.5–8 倍，`1` = 适应宽度。时间线挤在一起、事件标签叠得很深时，把它调大：时间轴横向铺开（可以左右滚动），事件之间拉开距离，标签只需要更少的层 |
| | 标题、行排序、行高、配色图例 | |

### 推荐的 `.base` 片段

把下面这段直接粘进 `.base` 的 `views:` 列表里（**注意 `type: history-gantt`**）：

```yaml
views:
  - type: history-gantt
    name: 历史甘特
    startDateProperty: note.creatorborn
    endDateProperty: note.creatordeath
    markerProperty: note.publishdate
    labelProperty: note.creatorname
    markerLabelProperty: file.basename
    colorProperty: note.creationtype
    colorMode: property
    imageProperty: note.image
    thumbPlacement: bar
    thumbSize: 24
    labelPosition: inside
    markerLanes: 3
    markerRotation: 90
    focusOnHover: true
    showMarkerLines: true
    sortOrder: start
    rowHeight: 28
    title: 电学人物时间线
    order:
      - note.creatorname
      - note.creatorborn
      - note.creatordeath
      - note.publishdate
      - note.creationtype
      - note.image
```

`sortOrder` 可选 `base`（跟随 Base 排序）/ `start` / `end` / `label`。

### 横向缩放

缩放的是**横向（时间轴方向）**：纵向的行高、字号、缩略图大小都不变。
时间线很紧凑时把缩放调大，事件就会横向摊开，事件标签不必一层层往下排，
底部标签区自然变矮，不用再往下滚。缩放值会写进 `.base` 的 `zoom` 字段里保存。

四种操作方式，随你用哪个：

| 方式 | 操作 |
| --- | --- |
| **滚轮**（推荐） | **`⌘/Ctrl + Shift + 滚轮`** 或 **`Alt + Shift + 滚轮`** —— 以鼠标指针所在的那个年份为中心缩放，指针底下的时间点不会跑位 |
| **按钮** | 图表右上角 `−` / `100%` / `＋`，放大后多出「适应宽度」；每次 ×1.25 / ÷1.25，以视口中心为准 |
| **命令面板** | `History Gantt: 放大时间轴（横向）` / `缩小时间轴（横向）` / `时间轴适应宽度（100%）`，可以在 **设置 → 快捷键** 里给它们绑任意组合键（比如 `⌥⌘=`） |
| **视图设置** | 版式 → 「横向缩放」滑块，0.5–8 倍，`1` = 适应宽度 |

不冲突：**`⌘/Ctrl + 滚轮`**（不带 Shift）仍然是 Obsidian 的整体缩放，
**`Shift + 滚轮`** 仍然是左右滚动，**`Alt + 滚轮`** 仍然是上下滚动，插件不会拦它们。
只有同时按下 Shift +（⌘/Ctrl 或 Alt）时才触发横向缩放。

想把头像放回左侧列：把 `thumbPlacement` 改成 `gutter`。
想自己决定左侧列显示什么：加 `leftColumnProperty: note.publishdate`
或 `leftColumnTemplate: '{creatorborn} → {creatordeath}'`（模板优先）。
两者都不设、且 `thumbPlacement` 不是 `gutter` 时，左侧列会整列消失，时间轴占满宽度。

## 插件设置

设置 → History Gantt：

- **使用兜底字段**：Base 里没填属性时使用下面的默认值（默认开启）。
- **兜底属性**：开始 / 结束 / 事件竖线 / 条上文字 / 事件标签 / 配色 / 缩略图 / 悬停提示。
  默认值就是 `creatorborn`、`creatordeath`、`publishdate`、`creatorname`、`creationtype`、`image` 这一套。
- **调色板**：逗号或换行分隔的颜色，默认 12 色，按属性值排序后依次分配（同一取值颜色固定）。
- **颜色覆盖**：每行 `key=#rrggbb`，例如：

  ```
  已完成=#4f8df5
  进行中=#f2994a
  ```

  优先级高于调色板：想让某个取值固定成某个颜色，就在这里写死一行。

> 说明：颜色按「出现过的取值排序后取模」分配，筛选变化导致取值集合变化时颜色可能位移；
> 想彻底固定就写「颜色覆盖」。

## 日期写法

`开始 / 结束 / 事件` 三个属性接受：

- `1785`（年份，落在 1 月 1 日）
- `1736-06-14`、`1736/6/14`、`1736.06.14`
- `1736年6月14日`、`1785年`
- ISO 时间戳 `1736-06-14T00:00:00`
- `500 BC`、`公元前500`（会显示成「公元前500」）

跨度很短（不到 6 年）时坐标轴会自动换成月份 / 日期刻度；跨度几十年到几百年则用年份刻度。

## 预览页（不用装插件也能看效果）

```bash
node preview/build.mjs "/path/to/Your Vault"
# 用浏览器打开 preview/index.html
```

它会**自动扫描库里带 `creatorborn` / `creatorname` frontmatter 的笔记**（不依赖固定目录，
改了文件夹名也不会失效），一次画出 12 种排版：

| 锚点 | 方案 |
| --- | --- |
| `#A` | 头像在条形最左端 + 竖排事件标签（默认） |
| `#B` | 头像在左侧列 |
| `#C` | 头像在条形内 + 左侧列显示 frontmatter 属性 |
| `#D` | 左侧列显示生卒年（无头像） |
| `#E` | 水平事件标签（3 层，放不下的折叠） |
| `#F` | 斜向上 45° 事件标签 |
| `#G` | 大号缩略图塞进条形（32px / 行高 40） |
| `#H` | 不显示头像 |
| `#I` | 悬停聚焦效果（脚本模拟悬浮在「安培」上） |
| `#J` | 每行一个颜色 + 左侧列显示 `formula.creatorage` |
| `#K` | 横向缩放 300%（时间轴摊开、可横向滚动，右上角可见缩放按钮） |
| `#L` | 缩放 300% + 水平事件标签 |

`index.html#B` 这样的锚点可以只渲染单个方案。

## 开发

```bash
npm install
npm run build     # tsc --noEmit + esbuild
npm test          # node --test test/*.test.ts（59 个用例）
npm run lint      # eslint + eslint-plugin-obsidianmd（Obsidian 官方审核用的那套规则）
npm run dev       # 监听模式
```

代码结构：

| 文件 | 作用 |
| --- | --- |
| `src/dates.ts` | 小数年份换算、日期解析、坐标轴刻度 |
| `src/colors.ts` | 调色板、颜色覆盖、对比色 |
| `src/layout.ts` | 坐标缩放、文字宽度估算、**事件标签分层防重叠**、排序 |
| `src/extract.ts` | Bases 条目 → 行 / 事件（属性取值、模板、配色、缩略图链接） |
| `src/render.ts` | DOM 渲染（纯前端，不依赖 Obsidian API，因此可测） |
| `src/options.ts` | 视图选项定义 + 读取 Bases 视图配置 |
| `src/view.ts` | `BasesView` 实现：数据管线、点击、悬停预览、resize |
| `src/main.ts` | 插件入口、`registerBasesView`、设置页 |

需要 Obsidian **1.10.0+**（自定义 Bases 视图 API）。

## License

MIT
