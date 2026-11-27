# 语雀数据表 · Obsidian 插件

把语雀「数据表」的那套多维表格搬进 Obsidian：一份数据、多视图展示，字段有类型，行有记录详情，
工具栏上一排 字段配置 / 筛选 / 分组 / 排序 / 行高 / 搜索 跟语雀一个位置。

## 安装（本地插件）

```
复制 main.js / manifest.json / styles.css
→ <你的仓库>/.obsidian/plugins/yuque-database/
→ Obsidian 设置 → 第三方插件 → 关闭限制模式 → 启用「语雀数据表」
```

本机已部署到测试仓库：`C:\Users\chris\Documents\deepseek-harness\yuque-db-workspace\yuque-db-vault-dsh`（独立仓库，没动主库）。

## 用法

- 命令面板 / 左侧表格图标：**新建数据表**、**新建示例数据表**、**打开数据表**
- 数据表本身就是仓库里的一个 `*.dbtable` 文件（JSON，UTF-8，缩进 2），可以 Git 管理
- 在 Markdown 里嵌入：

  ````
  ```dbtable
  目录/文件.dbtable
  ```
  ````

  代码块里直接写 JSON 也能渲染，但那种是只读的。

## 已实现

**视图**：表格 / 看板 / 画册 / 日历 / 表单。同一份记录，各视图独立保存自己的筛选、排序、分组、字段显隐。
新建视图：点左上角视图名 → 底部「新建视图」。

**字段类型（18 种）**
单行文本、多行文本、数字、单选、多选、状态、日期、人员、链接、图片、附件、评分、进度、复选框、
创建时间、修改时间、自动编号、公式。

**表格视图**
- 列头点击出菜单：编辑字段 / 升序 / 降序 / 按此字段筛选 / 按此字段分组 / 向左插入列 / 向右插入列 / 复制字段 / 隐藏 / 删除
- 拖列宽；数字列右对齐；行高 紧凑 / 中等 / 宽松
- 行：右键 展开记录 / 上下插入 / 复制 / 删除；左侧拖拽把手换序；悬停出复选框，可批量删
- 分组：分组行可折叠，显示「N 条记录」，分组内直接新增会带上分组值
- 单元格：点击即编辑，`Enter` 提交下移、`Tab` 提交右移、`Esc` 取消

**筛选**：多条件 + 全部/任一；操作符按字段类型变化（包含、等于、早于、为空…）
**排序**：多级排序，升/降序
**搜索**：全字段关键字过滤

**看板**：按单选/状态/人员/文本分组，卡片可拖动换列（直接改分组字段值），列内可加卡
**画册**：封面字段 + 裁剪/适应，卡片显示字段可勾选
**日历**：月视图，按日期字段落位，颜色可按单选字段着色，点空白加记录，点事件开详情
**表单**：左侧字段开关、右侧表单预览、提交后写入数据表

**记录详情**：右侧抽屉，全部字段可编辑，上一条/下一条，删除

**其它**：撤销/重做（`Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z`）、自动保存（250ms 防抖）、
深色/浅色跟随 Obsidian 主题、文档内嵌视图。

## 没做 / 做了简化（别当成有）

| 项 | 现状 |
|---|---|
| 关联 / 引用其他数据表 | 未实现 |
| 权限、协作、评论、历史版本 | 单机库，没有服务端，不适用 |
| 人员字段 | 纯文本，不接语雀/飞书成员体系 |
| 图片 / 附件 | 从当前仓库选文件，不复制不转存 |
| 公式 | 简化版：`{字段名}` 引用 + 四则运算/比较/`&` 拼接，函数 SUM AVG MIN MAX ROUND ABS IF AND OR NOT CONCAT LEN UPPER LOWER TODAY NOW YEAR MONTH DAY。没有跨表、没有 lookup |
| 表单分享 | 只能在本库内填写，没有对外收集链接 |
| 虚拟滚动 | 没做，几千行会卡 |
| 字段类型转换 | 只改 type，不转换已有值（切到选项类会丢原值显示） |

## 数据格式

```jsonc
{
  "version": 1,
  "id": "db_xxx",
  "name": "示例数据表",
  "fields": [{ "id": "f_x", "name": "任务", "type": "text", "width": 240, "isPrimary": true }],
  "records": [{ "id": "r_x", "cells": { "f_x": "写文档" }, "createdAt": 0, "updatedAt": 0 }],
  "views": [{ "id": "v_x", "name": "表格视图", "type": "grid", "filters": [], "sorts": [], "groupBy": "f_y" }],
  "activeViewId": "v_x"
}
```

## 开发

```bash
npm install
npm run dev      # watch 构建
npm run build    # 出 main.js
npm run deploy   # 构建 + 拷到 DSH 测试仓 yuque-db-vault-dsh
npm run preview  # 出浏览器预览 dev/preview.html
```

- `src/main.ts` 插件入口：注册视图 / `.dbtable` 扩展名 / `dbtable` 代码块 / 命令
- `src/data.ts` 数据层：schema、筛选排序分组、Store（含撤销栈和自动保存）
- `src/ui/App.tsx` 外壳：视图切换、工具栏、面板调度、详情抽屉
- `src/ui/Grid.tsx` 表格视图（列宽、编辑导航、拖拽排序、右键菜单）
- `src/ui/Cells.tsx` 18 种字段的展示与编辑控件
- `src/ui/Views.tsx` 看板 / 画册 / 日历 / 表单
- `src/ui/Panels.tsx` 筛选 / 排序 / 分组 / 字段配置 / 视图菜单
- `styles.css` 视觉，配色取自语雀客户端取样：文字 `#262626`、次级 `#646A73`、表头 `#FAFAFA`、边框 `#EFF0F0`、品牌绿 `#00B96B`

`dev/` 下是浏览器预览壳：把 `obsidian` 模块替换成 `dev/mock-obsidian.ts`，用无头 Chrome 截图验证 UI，不需要开 Obsidian。

## 还原依据

- 语雀官方帮助文档（表格视图、字段类型、表单、日历/看板视图）
- 本机语雀客户端截图（`D:\workbuddy\2026-11-23-11-42-29\ref-yuque.png`）：工具栏顺序、表头样式、标签圆角、行高、分组行、数字右对齐
- 用户给的参考文档链接 `yuque.com/guidetheorient/levenl/eqzg9ry54y2ks2dq` 返回 401（私有），没读到，UI 细节以客户端截图为准

## 开发约定（重要）

**所有 UI 改动必须在真实 Obsidian 中实测后才能交付，禁止用 `dev/preview.html` 截图作为验收依据。**

原因：`dev/preview.html` 只加载本插件样式，没有 Obsidian 的 `app.css`。Obsidian 的
`button:not(.clickable-icon)`、`select`、`input`/`textarea` 默认样式会覆盖本插件声明，
导致在预览里正常、在 Obsidian 里多出边框 / 高度错位 / 文字起点跳动。

流程：

1. `npm run check:css && npm run deploy` —— 校验按钮权重 + 构建并复制到 vault
2. 运行仓库外的 `max-restart.ps1` —— 正常关闭（保住最大化状态）后**重启 Obsidian，
   并让它保持打开**（不要关掉让用户手动开，交付时他看到的应该是新版本）
3. 运行仓库外的 `snap.ps1 none out.png` 截图；要看右侧列用 `snap.ps1 hscroll out.png`
4. 看过截图确认，才算改完；交付时明确说「Obsidian 已重启并打开」

## Obsidian 样式权重规则（必读，已踩坑两次）

Obsidian 自带 `button:not(.clickable-icon)`，权重 **0,1,1**，会把按钮组件的
`height / width / padding / font-size / line-height / gap` 全部重置掉。
而单类选择器 `.yq-xxx` 只有 **0,1,0** —— 会被它压掉。

**规则**：凡是渲染在 `<button>` 上的组件，尺寸声明必须用 0,2,0 权重：

```css
/* ✗ 会被 Obsidian 覆盖 */
.yq-menu-item { height: 32px; padding: 0 7px; }

/* ✓ */
.yq-float .yq-menu-item { height: 32px; padding: 0 7px; }
```

（也可以把尺寸写在文件末尾的「按钮尺寸兜底」区块里统一声明。）

**提交前必跑**：

```bash
npm run check:css
```

它会扫 `src/**` 里所有 `<button>` 的 class，再扫 `styles.css` 里这些类的单类尺寸声明，
缺 0,2,0 兜底就报错退出 1。已挂进 `npm run build`，构建时会自动校验。
