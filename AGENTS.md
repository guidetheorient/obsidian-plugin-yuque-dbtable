# AGENTS.md — 语雀数据表插件（Obsidian）工程约束

> 本文件只管这个插件工程。上层工作区的 `AGENTS.md`（会话/恢复规则）同样有效，两者互不覆盖。
> 与用户口头指令冲突时，以用户当场指令为准；本文件是「默认值」。

## 1. 作用域

- **只改本工程**：`src/`、`styles.css`、`manifest.json`、`esbuild.config.mjs`、`deploy.js`、`scripts/`、`tests/`。
- **只写测试仓** `../yuque-db-vault-dsh/.obsidian/plugins/yuque-database/`（本工程 `npm run deploy` 的目标）。
- **禁止**写入用户的正式 vault、`D:\obsidian\` 下的其它目录、以及 `D:\workbuddy\` 下的原始工程（那是 WorkBuddy 侧副本，只读参照）。
- `.dbtable` 数据文件是用户资产：测试可以读、可以临时改，但**必须还原**，并在报告里写明「还原 + 条数核对」。

## 2. 交付前的闭环（缺一步就不算完成）

1. `node scripts/build-all.mjs`（`check:css` → 测试 → esbuild → `deploy.js`，免提权）
2. Obsidian 跑在 9333 上（见 2.1），
3. **双端对齐测试**（用户 m08981 明确要求，见 2.2）
4. CDP 断言 + 截图
5. 才向用户报告，报告里必须贴对齐表

**禁止**用 `dev/preview.html` 或任何脱离真实 Obsidian 的截图当验收。
**禁止**只量自己一侧就宣称「对齐了」——「我这边是 24×24」不算证据，「语雀 24×24 / 我 24×24」才算。

### 2.2 双端对齐测试（**每一个功能**都要跑，不只 UI）

- 每次功能、页面开发，bugfix，都要严格参考语雀本身样式，不仅是静态页面，元素，组件颜色，大小，间距等所有样式的对齐，交互样式，功能也要逐个查看，hover，click，active，blur 等等的变化都要严格参考。禁止猜测，禁止自己发挥。禁止没有拿到语雀的页面，比如一些菜单，没点开或者点开失败了，就说自己测过了。
- 用户 m09027 明确：**不是只有颜色面板要对齐，每开发一个功能，做完必须和原页面做一次对照**。
  批次计划（`docs/数据表功能规格.md` 第五章）里的每一条，交付时都要带一张自己的对齐表。
- 脚本放在 `_harness/align-<功能>.mjs`：**一个进程内同时连 9222（语雀真页面）与 9333（Obsidian）**，
  两侧各自沿真实点击/按键路径触发同一行为，用 `getComputedStyle` / `getBoundingClientRect` / DOM 状态
  量同一组结果，打印 `PASS/FAIL + 语雀值 + 我方值` 表。
- 已有：`align-color.mjs`（取色浮层 10 项）、`align-d03.mjs`（选中态直接打字 4 项）。
- **行为类功能**（键盘、选区、粘贴、填充）同样适用：两侧做同一串操作，比较**结果状态**
  （进入编辑？初值是什么？选中哪一格？行数变没变？），不是比较像素。
- 新功能就新写一个 `align-*.mjs`，不要临时手敲测量脚本。
- 有意偏离原页面时（例如语雀那颗对勾本身被 viewBox 裁掉、我们做成居中；
  或语雀 web 版方向键不移动选区而我们实现），**必须在报告里点名「有意偏离 + 原因」**，不能默默放过。
- 语雀某一行为**测不出来**时（例如 Tab/方向键在 web 版没有任何反应），
  不许按「通常应该这样」自己实现，先问用户；问了才做，并在报告里记「语雀无此行为，按用户要求实现」。

### 2.1 两条常设授权（用户 m04019）

- **构建部署不再逐次确认**：
  - 一条命令搞定，**不需要提权**：`node scripts/build-all.mjs`（= `check:css` → 测试 → esbuild → `deploy.js`）。
  - 为什么以前要提权：esbuild 的 JS API 会 spawn 服务进程并用 stdio 管道通信，沙箱下 `EPERM: spawn`；`npm run xxx` 也一样（npm 自己 spawn+管道）。现在改成 `spawnSync(esbuild.exe, ..., { stdio: "inherit" })`（允许），所以全程免提权、不再出现确认弹窗。测试的 `node --test` 也要 `--test-isolation=none`，否则 runner 会再 spawn。
  - 单独步骤：`node scripts/check-css-spec.mjs` / `node scripts/run-tests.mjs` / `node scripts/build-raw.mjs` / `node deploy.js`。
- **每次启动 Obsidian 都最大化窗口**：启动统一用
  `powershell -NoProfile -ExecutionPolicy Bypass -File ..\_harness\start-obsidian.ps1`
  （提权跑一次即可：脚本自己判断 9333 是否在监听 → 不在就优雅关闭旧实例 → 带
  `--remote-debugging-port=9333` 启动 → 等端口 → `win-max.mjs` 最大化，视口 1536x912 / DPR 2）。
  **根因（2026-11-25 查清）**：Obsidian 是单实例应用，若已有一个**不带调试端口**的实例在跑，
  新进程把参数转交给它后立刻退出（`%APPDATA%\obsidian\obsidian.log` 只留一行 `Loaded updated app`，
  事件日志 0 条错误）。所以不是崩溃、不是权限问题 —— 是端口压根没起来。
  另：user32 的 `ShowWindow/SetWindowPlacement` 对本进程无效，最大化只能走 Electron API。

### 2.3 语雀副本可以写，但必须还原（用户 m09272）

- https://www.yuque.com/guidetheorient/levenl/rohtkik3gzuh5uwf（「泛读书单 副本」）是用户专门用于对照的副本，**允许**为了测量而改写内容（打字符、改值、造数据都可以）。
- 但每次测试结束必须：① 把被改的单元格写回原值；② 重新读一遍完整文本核对；③ 在报告里列出「改了什么 / 还原成什么」。
- 优先用**草稿空格**（空行 + 空单元格）做会写入的探针，测完清空，这样连还原都不用。
- 语雀的进编辑必须是「选中后真的敲字」，合成双击进不去编辑；还原时用「单击 → 敲一个字符 → 全选 → Input.insertText → Enter」。
- **写数据前必须先确认目标文件（2026-11-26 事故）**：CDP 脚本里 document.querySelector(".yq-table") 会命中**任意一个**已经打开的数据表页；
  曾因此在 \_fixture 上测试却写进了用户的 泛读书单.dbtable，破坏 6 条记录的书名/作者。
  规矩：写之前先 const p = app.workspace.activeLeaf?.view?.getState?.()?.file 打印并断言等于目标文件名，
  所有查询都从 pp.workspace.activeLeaf.view.containerEl 往下找；.workspace-leaf.mod-active 不可靠（多面板时命中的不是数据表页）。
  还原数据时优先读语雀实时页面（\_harness/yq-live-rows.mjs → out/yuque-live-rows.json），
  **不要用 out/yuque-rows.json——它只是一行 12 个单元格，不是 12 行数据**。

### 2.4 语雀的单元格交互（2026-11-26 实测，均已实现）

- **有值的文本格**：单击只进 selected，不进编辑；选中后直接打字才进编辑（内容被该字符替换）。
- **空的文本格**：单击**直接进编辑**，同时保持 selected（所以编辑态是 selected editing 两个类并存）。
- 下拉类（单选/状态/多选）：单击即进编辑并弹出浮层。
- **有意偏离**：语雀空单元格按 Esc 不退编辑，我们在 Esc 一律退出（更符合直觉），已在 lign-d03.mjs 里标注为 intentional。

## 3. 本环境已知的坑（别再踩）

| 坑                                                                                                                                                                               | 应对                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.ps1` 被执行策略拦                                                                                                                                                           | 用 `& "D:\Program Files\nodejs\npm.cmd" run xxx`                                                                                                                                                                                                                                       |
| esbuild 的 JS API 要 spawn 子进程 → 沙箱下 EPERM；npm 自己也要 spawn                                                                                                             | 只有 `npm run build` 需要提权；部署用 `node deploy.js`，不要用 `npm run deploy`                                                                                                                                                                                                        |
| Obsidian 的 `button:not(.clickable-icon)` 权重 0,1,1 会吃掉组件尺寸                                                                                                              | 所有 `<button>` 组件的尺寸必须写成 `.yq-db .x` / `.yq-float .x`（0,2,0），`check:css` 会拦                                                                                                                                                                                             |
| `.yq-table th/td { padding:0 }`（0,1,1）压过 `.yq-cell`                                                                                                                          | 用 `.yq-table td.yq-cell`                                                                                                                                                                                                                                                              |
| 编辑器直接返回裸 `<textarea>` 会让 `.yq-cell-editing` 定位失效                                                                                                                   | 必须包一层定位容器                                                                                                                                                                                                                                                                     |
| 在 workspace-write 沙箱里启动 Obsidian 会**立刻退出**（`exitCode = -2147483645` = `0x80000003`），连 `Start-Process explorer.exe '<exe>'` 都拉不起来                             | 启动 Obsidian 必须提权（`danger-full-access`），并把 `--remote-debugging-port=9333` 一起传给它；`explorer.exe` 方式**不会**带上参数，只能拉起无调试端口的实例                                                                                                                          |
| **Obsidian 自带的全局样式会命中插件内部，甚至 antd 组件内部节点**（`table/th/td`、`a`、`button`、`input`、`svg`、`strong` 等；`button:not(.clickable-icon)` 甚至压过单类选择器） | 结构性规则一律限定直接子元素（`.yq-table > thead > tr > th`、`.yq-table > tbody > tr > td`）；覆盖 antd 内部时带完整前缀（`.yq-table td.yq-cell.is-editing .ant-picker-dropdown .ant-picker-cell`）；只有 antd 写的**内联**定位才用 `!important`。改完必须读计算样式核对，不能只看截图 |

## 3.1 Obsidian 自身样式冲突清单（每次 UI 改动先过一遍）

Obsidian 的全局样式会直接命中插件内部、甚至 antd 组件内部节点。以下都是真踩过的：

| 现象                                   | 根因                                                                        | 处理                                                                                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 按钮比设计大/高、文字被挤              | `button:not(.clickable-icon)`（0,1,1）压过单类选择器                        | 组件尺寸规则一律 `.yq-db .x` / `.yq-float .x`（0,2,0），`check:css` 会拦                                                                                                                                                          |
| 单元格 padding 不生效                  | `.yq-table th, .yq-table td{padding:0}`（0,1,1）                            | 写 `.yq-table td.yq-cell`                                                                                                                                                                                                         |
| 确认框按钮外面多一圈灰边               | Obsidian 给 `button` 加了 `box-shadow: var(--input-shadow)`                 | 显式 `box-shadow: none !important`（含 hover/focus）                                                                                                                                                                              |
| 弹层里的「删除」整块变红、文案居中     | Obsidian `button{justify-content:center}` + 继承的 hover 底色               | `.yq-db .x` 前缀 + 只给淡红底，不覆盖整块                                                                                                                                                                                         |
| checkbox 显示紫色、`accent-color` 无效 | Obsidian 的 checkbox 是 `appearance:none` + 主题色                          | 自己画：`appearance:none` + 绿底 + SVG 白勾                                                                                                                                                                                       |
| 日期面板出现网格线、周行被撑高         | `.yq-table th/td` 规则命中了 antd 日历内部的 `td.ant-picker-cell` / `thead` | 结构规则限定直接子元素（`> thead > tr > th` / `> tbody > tr > td`），antd 内部再单独清零                                                                                                                                          |
| 冻结列上的选区底色看不见               | 冻结列为了挡内容必须有实底 `background`                                     | 底色改成叠 `background-image: linear-gradient(...)`；**凡是新增「行级/列级底色」（hover、勾选行、行选区、列选区、高亮重复值）都必须同时给冻结列叠同色一层，并在当次改动后实测冻结列与非冻结列的计算样式**（用户 m11227 反复指出） |
| `a` 元素带下划线                       | Obsidian 的 `a` 默认样式                                                    | 需要时显式 `text-decoration: none`                                                                                                                                                                                                |
| portal 到 body 的浮层样式全失效        | 不在 `.yq-db` 子树里，`.yq-db .x` 选择器不匹配                              | 浮层自己的根类（`.yq-confirm .x`）自带权重                                                                                                                                                                                        |
| 右下角填充手柄的白描边在蓝环上切缺口   | 环形画在 td 的 `box-shadow` 上会被子元素盖住                                | 环改成覆盖层 `.yq-ring`（`z-index:36`）盖在手柄之上；语雀同样是环 100 > autofill 99                                                                                                                                               |
| 点击单元格后 Ctrl+Z 无反应             | 快捷键绑在 `.workspace-leaf-content`，焦点在 `body` 时收不到                | 绑 `document` 捕获阶段，或 `registerDomEvent(document, ...)`                                                                                                                                                                      |

**规则**：任何 UI 改动后必须同时看「计算样式」和「Obsidian 原生的同标签规则」，不能只看截图。

## 3.2 图标规则（用户 m10987）

- **一律用现成图标库**：优先 `@ant-design/icons`（已在依赖里），次选 iconfont.cn 或其他开源库。
- **按名单个引入**：`import { EditOutlined } from "@ant-design/icons"`；禁止 `import * as Icons`、禁止全量引入（体积会爆）。
- **禁止手绘 SVG 充业务图标**（只允许绘制边角、小方块这种纯几何装饰）。
- 已用映射（`src/ui/Grid.tsx`）：编辑列 `EditOutlined`、复制列 `CopyOutlined`、左/右插入列 `ArrowLeft/ArrowRightOutlined`、按本列分组 `ClusterOutlined`、按本列筛选 `FilterOutlined`、文本颜色 `FontColorsOutlined`、删除列 `DeleteOutlined`。
- 语雀本身没图标的项（升序 / 降序 / 复制 / 粘贴）**不要加图标**。
- 开关类菜单项：语雀用「点了之后改文案」（如「取消高亮重复值」），**不用打勾**。

## 4. 对齐语雀的方法（顺序不能反）

1. **先在真页面读 DOM 结构**（CDP `dom_cua_get_visible_dom` / `obs-inspect.mjs`），拿到真实节点、aria-label、placeholder
2. 再决定用 antd 还是自研：**结构本来就匹配**才用 antd（如日期 = antd DatePicker，语雀就是它）；结构不匹配就自研（如单元格单选 = div 套 span + 浮层）
3. 改完用计算样式核对（颜色、圆角、阴影、行高），不靠肉眼

禁止「先挑组件再往界面上套」。

### 4.2 数值只认实测，不认推断（2026-11-26 立的规矩）

- **色值、尺寸、数量、文案**必须来自真页面的 `getComputedStyle` / `getBoundingClientRect` / DOM 文本。
  设计 token 表、JS 源码里的数组、用户截图，都只能用来**交叉验证**，不能当数据源。
- 截图里的颜色会被压缩和缩放污染，也量不出「命中区 24 / 色块 18 / 对勾 12」这种差别 ——
  **截图只能人眼比对，不能取数**。
- 任何一条标了「推断 / 大概看截图是这个顺序」的结论，**不许当成交付依据**；报告里必须注明是推断。
- 打不开语雀的某个面板时，先把「点到哪个元素 → 弹出什么」这条路走通（用 `elementFromPoint` 校验命中），
  再取数。走不通就说走不通，不许用别的来源凑。

### 4.1 严格照原页面，不许自行发挥（用户 m07876 明确要求）

- **功能集合、选项数量、文案、格式清单，一律以语雀真实页面为准**，不许按「通常应该还有」自己加。
  - 反例（已发生）：数字格式曾自创 5 种（数字/整数/千分位/货币/百分比）＋「小数位数」；语雀只有 **3 种**：
    「数字」「带千分分隔符的数字」「百分比」，分组标题「通用格式」，没有小数位数。
  - 反例（已发生）：行高文案自创「紧凑/中等/宽松」；语雀是 **低 / 中 / 高**。
- 开工前必须先去真页面把该控件的**选项清单、分组、文案、尺寸**读出来（CDP），再用它写代码；
  读不到就不许猜，先问用户。
- 同理：**有 antd/项目内组件的地方不许用原生控件**（原生 `<select>` 已明确被否）。
- 已知的正确清单记在 `docs/数据表功能规格.md` 与本文 §6，改动时同步更新。

## 4.5 版本号规则（用户 m12779 / m12853，硬约束）

- **主版本段锁死在 `0.0.x`**：只递增最后一位 —— `0.0.1`、`0.0.2` … `0.0.11`、`0.0.12`…
  **不是十进制**：满 10 不进位，数字可以一直加（`0.0.99` → `0.0.100` 也合法）。
- `package.json`、`manifest.json`、`versions.json` 三处版本号必须同步改，且 `manifest.json` 的 `version`
  与 `versions.json` 的 key 保持一致（用 `node -e` 校验 JSON 与一致性，不要用 PowerShell 读 UTF-8 JSON）。
- **禁止发布 / 提交 1.0 及以上版本**。升到 `1.0.0` 必须**由用户明确确认之后**才能做，我不能自作主张。
- 当前不发 Release / 不打 tag：等功能开发到可用、用户同意后再发第一版。

## 4.6 提交规则（用户 m12853，硬约束）

- **一个功能 = 一次 commit**，但 **commit 前必须经用户同意**：
  功能确实开发完成、并且**用户实际测试没有问题**之后，才能 commit。不是我开发完就提交。
- 因此标准流程是：改完 → 构建 → 我自己先自测 → 报告「已完成待你测试」→ 用户确认 → 才 `git commit`
  （顺带升版本号）→ 推两个远端（`origin` GitHub / `gitee` Gitee）。
- 用户没确认之前，改动只留在工作区（可以不提交、但不能偷偷提交）。

## 5. 设计硬约束（来自用户反复强调）

- hover **不能**改变列宽；编辑态**不能**撑高行
- 编辑态文字位置、字号与展示态一致
- 浮层在**单元格下方、左边缘对齐单元格左侧**，不遮挡单元格
- 同一字段类型在 单元格 / 筛选 / 分组 / 列配置 用同一套交互

## 6. 已验证的技术结论（省得重查）

- 语雀版本：antd **v4**；本项目：antd **6.7.2** + dayjs + `@dnd-kit/*`
- 语雀 flot 规格：`border-radius:8px; box-shadow:0 8px 16px 4px rgba(0,0,0,.04)`
- 语雀主色/文字色：`--yq-green #29ad76`、`--yq-text-primary #262626/#e2e2e2`、`--yq-text-caption #8a8f8d`
- 拖拽必须用 dnd-kit；手写 HTML5 drag / 自算 FLIP 已三次翻车
