export type FieldType =
  | "text"
  | "longtext"
  | "number"
  | "select"
  | "multiselect"
  | "status"
  | "date"
  | "user"
  | "link"
  | "image"
  | "attachment"
  | "rating"
  | "progress"
  | "checkbox"
  | "email"
  | "phone"
  | "createdBy"
  | "modifiedBy"
  | "createdTime"
  | "modifiedTime"
  | "autoNumber"
  | "formula";

export type NumberFormat = "plain" | "thousand" | "percent";

export interface SelectOption {
  id: string;
  name: string;
  color: string;
}

export interface Field {
  id: string;
  name: string;
  type: FieldType;
  width?: number;
  hidden?: boolean;
  isPrimary?: boolean;
  options?: SelectOption[];
  precision?: number;
  /** 数字显示格式（语雀只有三种）：数字 / 带千分分隔符的数字 / 百分比 */
  numberFormat?: NumberFormat;
  /** 列级文本颜色（语雀列菜单「文本颜色」），值取自 TEXT_COLORS[].hex；空 = 默认色 */
  textColor?: string;
  /** 高亮重复值：该列出现多次的值给单元格加琥珀底色（语雀 2024.10 行为） */
  dupHighlight?: boolean;
  /** 新建记录时的默认值（同类型的输入控件里配） */
  /** 选项颜色自动分配（勾选「颜色」后按顺序取调色板，不再手动选色 / 不显示行首色块） */
  autoColor?: boolean;
  defaultValue?: any;
  dateFormat?: "date" | "ym" | "ymd" | "datetime";
  ratingMax?: number;
  progressMax?: number;
  formula?: string;
  desc?: string;
}

export interface TableRow {
  id: string;
  cells: Record<string, any>;
  createdAt: number;
  updatedAt: number;
  createdBy?: string;
  updatedBy?: string;
}

/**
 * 筛选节点：规则或条件组（对齐语雀「与/或 + 可嵌套分组」）
 * - 规则：fieldId + op + value
 * - 分组：group 里再放一层节点；分组自身也可以有 conn
 * - conn 表示「与上一行的关系」，第一行忽略
 */
export interface FilterCond {
  id: string;
  conn?: "and" | "or";
  fieldId?: string;
  op?: string;
  value?: any;
  valueKind?: string;
  group?: FilterCond[];
}

export interface SortCond {
  id: string;
  fieldId: string;
  desc: boolean;
}

export type ViewType = "grid" | "kanban" | "gallery" | "calendar" | "form";

export interface ViewCfg {
  id: string;
  name: string;
  type: ViewType;
  filters: FilterCond[];
  filterConjunction: "and" | "or";
  sorts: SortCond[];
  groupBy?: string;
  search: string;
  hiddenFields: string[];
  fieldOrder: string[];
  rowHeight: "short" | "medium" | "tall";
  /** 分组折叠状态（按分组 key 存），持久化到 .dbtable（C06） */
  collapsedGroups?: string[];
  // kanban
  kanbanField?: string;
  kanbanProps?: string[];
  // gallery
  coverField?: string;
  coverFit?: "cover" | "contain";
  galleryProps?: string[];
  // calendar
  calendarDateField?: string;
  calendarColorField?: string;
  // form
  formFieldIds?: string[];
  formTitle?: string;
  formDesc?: string;
  formSubmitText?: string;
}

export interface Database {
  version: number;
  id: string;
  name: string;
  icon?: string;
  fields: Field[];
  records: TableRow[];
  views: ViewCfg[];
  activeViewId: string;
  updatedAt?: number;
}

export const FIELD_TYPES: { type: FieldType; label: string; icon: string; group: "basic" | "advanced" }[] = [
  // 基础（按语雀的顺序，两列排布）
  { type: "text", label: "文本", icon: "type", group: "basic" },
  { type: "number", label: "数字", icon: "hash", group: "basic" },
  { type: "select", label: "单选", icon: "circle-dot", group: "basic" },
  { type: "multiselect", label: "多选", icon: "list-checks", group: "basic" },
  { type: "date", label: "日期", icon: "calendar", group: "basic" },
  { type: "user", label: "人员", icon: "user", group: "basic" },
  { type: "image", label: "图片", icon: "image", group: "basic" },
  { type: "attachment", label: "附件", icon: "paperclip", group: "basic" },
  { type: "checkbox", label: "复选框", icon: "check-square", group: "basic" },
  { type: "link", label: "链接", icon: "link", group: "basic" },
  { type: "email", label: "邮箱", icon: "mail", group: "basic" },
  { type: "phone", label: "手机号码", icon: "phone", group: "basic" },
  { type: "rating", label: "评分", icon: "star", group: "basic" },
  { type: "progress", label: "进度", icon: "bar-chart", group: "basic" },
  // 高级
  { type: "createdBy", label: "创建人", icon: "user-plus", group: "advanced" },
  { type: "createdTime", label: "创建时间", icon: "calendar-plus", group: "advanced" },
  { type: "modifiedBy", label: "修改人", icon: "user-check", group: "advanced" },
  { type: "modifiedTime", label: "修改时间", icon: "calendar-check", group: "advanced" },
];

/**
 * 决策表（docs/数据表功能规格.md 第一章）里标「不做」的类型：
 * 新建列时不再提供，但历史数据里已经存在的仍要能正常显示/编辑。
 * - user 人员：A17 个人库没有成员体系
 * - createdBy / modifiedBy：A18 个人库只有一个「我」，无信息量
 */
export const HIDDEN_TYPES: FieldType[] = ["user", "createdBy", "modifiedBy"];

/** 可以新建的类型（= 全部类型 - 决策为「不做」的） */
export const PICKABLE_FIELD_TYPES = FIELD_TYPES.filter(
  (t) => !HIDDEN_TYPES.includes(t.type)
);

/** 旧数据里可能存在但新建时不提供的类型 */
export const LEGACY_TYPES: { type: FieldType; label: string; icon: string }[] = [
  { type: "longtext", label: "多行文本", icon: "align-left" },
  { type: "status", label: "状态", icon: "loader" },
  { type: "autoNumber", label: "自动编号", icon: "hash" },
  { type: "formula", label: "公式", icon: "sigma" },
];

const ALL_TYPES = [...FIELD_TYPES, ...LEGACY_TYPES];
export const TYPE_LABEL: Record<string, string> = Object.fromEntries(
  ALL_TYPES.map((t) => [t.type, t.label])
);
export const TYPE_ICON: Record<string, string> = Object.fromEntries(
  ALL_TYPES.map((t) => [t.type, t.icon])
);

/** 语雀风格的选项配色（背景 / 文字）—— 带 ★ 的是从语雀真页面实测取到的值 */
/**
 * 语雀「选项颜色」调色板（浅色主题）。
 * 取自语雀设计 token（`pc.*.js` 里的 `@<name>-100` = 背景、`@<name>-900` = 文字），
 * 并已用真页面 4 个 chip 复核：fiction=yuque-green、Fantasy=blue、Young Adult=yellow、已读完=yellow。
 * 顺序按语雀取色面板的排列（浅 → 深 → 灰）。
 */
export const OPTION_COLORS: { key: string; label: string; bg: string; fg: string }[] = [
  // 语雀取色面板实测顺序（5 列 × 4 行 = 20 块，2026-11-26 从真页面 DOM 逐个读 backgroundColor）
  { key: "green",    label: "绿色 1",  bg: "#daf6ea", fg: "#003d23" },   // ★ fiction
  { key: "yellow",   label: "金盏黄 1", bg: "#f9efcd", fg: "#664900" },  // ★ Young Adult / 已读完
  { key: "blue",     label: "浅蓝 1",  bg: "#d9eafc", fg: "#00346b" },   // ★ Fantasy
  { key: "grey",     label: "浅灰 3",  bg: "#eff0f0", fg: "#262626" },
  { key: "red",      label: "红色 1",  bg: "#fbe4e7", fg: "#70000d" },
  { key: "brown",    label: "棕色 1",  bg: "#f0e7d6", fg: "#523f1e" },
  { key: "cyan",     label: "青色 1",  bg: "#cef5f7", fg: "#004347" },
  { key: "purple",   label: "紫色 1",  bg: "#e6dcf9", fg: "#270070" },
  { key: "pea-green",label: "草绿 1",  bg: "#e8f7cf", fg: "#2a4200" },
  { key: "sea-blue", label: "蓝色 1",  bg: "#d9dffc", fg: "#101e60" },
  { key: "red-2",    label: "红色 2",  bg: "#f1a2ab", fg: "#70000d" },
  { key: "yellow-2", label: "金盏黄 2", bg: "#f5d480", fg: "#664900" },
  { key: "lime",     label: "草绿 2",  bg: "#c1e77e", fg: "#2a4200" },
  { key: "green-2",  label: "绿色 2",  bg: "#82edc0", fg: "#003d23" },
  { key: "cyan-2",   label: "青色 2",  bg: "#81dfe4", fg: "#004347" },
  { key: "blue-2",   label: "浅蓝 2",  bg: "#81bbf8", fg: "#00346b" },
  { key: "sea-blue-2", label: "蓝色 2", bg: "#96a7fd", fg: "#101e60" },
  { key: "purple-2", label: "紫色 2",  bg: "#ba9bf2", fg: "#270070" },
  { key: "brown-2",  label: "棕色 2",  bg: "#dbc39a", fg: "#523f1e" },
  { key: "grey-2",   label: "灰色 2",  bg: "#bec0bf", fg: "#262626" },
];

/** 旧版本用过的颜色 key → 上面 20 色里的等价项（历史文件里可能还是这些） */
export const COLOR_ALIAS: Record<string, string> = {
  gray: "grey",
  teal: "cyan",
  pink: "red",
  magenta: "red",
  vermilion: "red",
  orange: "yellow",
  "bright-yellow": "yellow",
};
export function colorOf(key?: string) {
  const k = key ? COLOR_ALIAS[key] || key : "";
  return OPTION_COLORS.find((c) => c.key === k) || OPTION_COLORS[0];
}

export const ROW_HEIGHTS = { short: 36, medium: 60, tall: 92 };

/** 语雀「文本颜色」面板的 11 个颜色（--lt-base-<hue>-6），第一格是"无颜色"。顺序与语雀面板一致。 */
export const TEXT_COLORS: { key: string; label: string; hex: string }[] = [
  { key: "blue", label: "蓝色", hex: "#117CEE" },
  { key: "magenta", label: "玫红", hex: "#D22D8D" },
  { key: "orange", label: "橙色", hex: "#ED740C" },
  { key: "pea-green", label: "草绿", hex: "#74B602" },
  { key: "purple", label: "紫色", hex: "#601BDE" },
  { key: "grey", label: "灰色", hex: "#BEC0BF" },
  { key: "red", label: "红色", hex: "#DF2A3F" },
  { key: "green", label: "绿色", hex: "#00B96B" },
  { key: "yellow", label: "黄色", hex: "#ECAA04" },
  { key: "cyan", label: "青色", hex: "#01B2BC" },
  { key: "brown", label: "棕色", hex: "#B1873F" },
];
