import { App, TFile, normalizePath } from "obsidian";
import {
  Database,
  Field,
  FieldType,
  FilterCond,
  NumberFormat,
  COLOR_ALIAS,
  OPTION_COLORS,
  SelectOption,
  SortCond,
  TableRow,
  ViewCfg,
  colorOf,
} from "./types";
import { evalFormula } from "./formula";

export function uid(prefix = "") {
  return prefix + Math.random().toString(36).slice(2, 10);
}

export function nowStr() {
  return new Date().toISOString();
}

export function defaultWidth(type: FieldType) {
  switch (type) {
    case "text":
      return 200;
    case "longtext":
      return 260;
    case "number":
    case "rating":
    case "progress":
      return 120;
    case "select":
    case "status":
      return 150;
    case "multiselect":
    case "user":
      return 180;
    case "date":
      return 160;
    case "checkbox":
      return 90;
    case "image":
      return 140;
    case "attachment":
    case "link":
      return 200;
    case "createdBy":
    case "modifiedBy":
    case "createdTime":
    case "modifiedTime":
      return 160;
    case "autoNumber":
      return 100;
    default:
      return 160;
  }
}

let colorCursor = 0;
function nextColor() {
  const c = OPTION_COLORS[colorCursor % OPTION_COLORS.length];
  colorCursor++;
  return c.key;
}

export function makeOption(name: string, color?: string): SelectOption {
  return { id: uid("o_"), name: name || "未命名", color: color || nextColor() };
}

export function makeField(type: FieldType, name?: string, extra: Partial<Field> = {}): Field {
  const f: Field = {
    id: uid("f_"),
    name: name || defaultFieldName(type),
    type,
    width: defaultWidth(type),
    ...extra,
  };
  if (type === "select" || type === "multiselect" || type === "status") {
    f.options = extra.options || defaultOptions(type);
  }
  if (type === "rating") f.ratingMax = extra.ratingMax || 5;
  if (type === "progress") f.progressMax = extra.progressMax || 100;
  if (type === "number") f.precision = extra.precision ?? 0;
  if (type === "date") f.dateFormat = extra.dateFormat || "date";
  return f;
}

function defaultFieldName(type: FieldType) {
  const map: Record<string, string> = {
    text: "文本",
    longtext: "多行文本",
    number: "数字",
    select: "单选",
    multiselect: "多选",
    status: "状态",
    date: "日期",
    user: "人员",
    link: "链接",
    image: "图片",
    attachment: "附件",
    rating: "评分",
    progress: "进度",
    checkbox: "复选框",
    createdTime: "创建时间",
    modifiedTime: "修改时间",
    autoNumber: "编号",
    formula: "公式",
  };
  return map[type] || "字段";
}

function defaultOptions(type: FieldType): SelectOption[] {
  if (type === "status") {
    return [
      { id: uid("o_"), name: "未开始", color: "gray" },
      { id: uid("o_"), name: "进行中", color: "blue" },
      { id: uid("o_"), name: "已完成", color: "green" },
    ];
  }
  return [
    makeOption("选项 1", "blue"),
    makeOption("选项 2", "green"),
    makeOption("选项 3", "orange"),
  ];
}

export function newRow(fields: Field[], partial: Record<string, any> = {}): TableRow {
  const t = Date.now();
  // 列配置里的「默认值」：新建记录时自动带上（语雀 2025.07.04）
  const cells: Record<string, any> = {};
  for (const f of fields) {
    if (f.defaultValue === undefined || f.defaultValue === null || f.defaultValue === "") continue;
    cells[f.id] = Array.isArray(f.defaultValue) ? [...f.defaultValue] : f.defaultValue;
  }
  return {
    id: uid("r_"),
    cells: { ...cells, ...partial },
    createdAt: t,
    updatedAt: t,
    createdBy: "我",
    updatedBy: "我",
  };
}

export function defaultView(name = "表格视图", type: ViewCfg["type"] = "grid"): ViewCfg {
  return {
    id: uid("v_"),
    name,
    type,
    filters: [],
    filterConjunction: "and",
    sorts: [],
    search: "",
    hiddenFields: [],
    fieldOrder: [],
    rowHeight: "short",
    kanbanProps: [],
    galleryProps: [],
    formFieldIds: [],
    formTitle: "信息收集表",
    formDesc: "",
    formSubmitText: "提交",
  };
}

export function createDatabase(name = "未命名数据表", withSample = false): Database {
  const fName = makeField("text", "名称");
  fName.isPrimary = true;
  fName.width = 260;
  const fStatus = makeField("status", "状态");
  const fTag = makeField("select", "标签");
  const fUser = makeField("user", "负责人");
  const fDate = makeField("date", "截止日期");
  const fProgress = makeField("progress", "进度");
  const fNote = makeField("longtext", "备注");
  fNote.hidden = false;

  const fields = [fName, fStatus, fTag, fUser, fDate, fProgress, fNote];
  const opts = (f: Field, n: string) => f.options?.find((o) => o.name === n)?.id;

  const records: TableRow[] = withSample
    ? [
        newRow(fields, {
          [fName.id]: "完成产品需求文档",
          [fStatus.id]: opts(fStatus, "进行中"),
          [fTag.id]: [opts(fTag, "选项 1")],
          [fUser.id]: "我",
          [fDate.id]: Date.now() + 86400000 * 3,
          [fProgress.id]: 60,
          [fNote.id]: "梳理核心流程，输出 PRD 初稿",
        }),
        newRow(fields, {
          [fName.id]: "数据表视图原型",
          [fStatus.id]: opts(fStatus, "已完成"),
          [fTag.id]: [opts(fTag, "选项 2")],
          [fUser.id]: "我",
          [fDate.id]: Date.now() - 86400000,
          [fProgress.id]: 100,
          [fNote.id]: "",
        }),
        newRow(fields, {
          [fName.id]: "整理季度复盘",
          [fStatus.id]: opts(fStatus, "未开始"),
          [fTag.id]: [opts(fTag, "选项 3")],
          [fUser.id]: "我",
          [fDate.id]: Date.now() + 86400000 * 10,
          [fProgress.id]: 0,
          [fNote.id]: "收集各组数据",
        }),
      ]
    : [];

  const v = defaultView("表格视图", "grid");
  return {
    version: 1,
    id: uid("db_"),
    name,
    fields,
    records,
    views: [v],
    activeViewId: v.id,
    updatedAt: Date.now(),
  };
}

/* ---------------- normalize / migrate ---------------- */

export function normalizeDatabase(raw: any, name = "未命名数据表"): Database {
  const db: Database = raw && typeof raw === "object" ? raw : createDatabase(name);
  db.version = db.version || 1;
  db.id = db.id || uid("db_");
  db.name = db.name || name;
  db.fields = Array.isArray(db.fields) ? db.fields : [];
  db.records = Array.isArray(db.records) ? db.records : [];
  if (!db.fields.length) {
    const f = makeField("text", "名称");
    f.isPrimary = true;
    db.fields.push(f);
  }
  for (const f of db.fields) {
    if (!f.id) f.id = uid("f_");
    if (!f.width) f.width = defaultWidth(f.type);
    // 旧数据里的 integer / currency 已不在语雀的三种格式内，就地迁移
    if (f.numberFormat && !["plain", "thousand", "percent"].includes(f.numberFormat)) {
      f.numberFormat = f.numberFormat === "currency" ? "thousand" : "plain";
    }
    if ((f.type === "select" || f.type === "multiselect" || f.type === "status") && !f.options)
      f.options = defaultOptions(f.type);
    // 旧颜色 key（lime/pink/gray/teal）迁移到语雀 token key
    if (f.options && f.options.length) {
      f.options = f.options.map((o) => {
        const k = COLOR_ALIAS[o.color];
        return k ? { ...o, color: k } : o;
      });
    }
  }
  for (const r of db.records) {
    if (!r.id) r.id = uid("r_");
    if (!r.cells) r.cells = {};
    if (!r.createdAt) r.createdAt = Date.now();
    if (!r.updatedAt) r.updatedAt = r.createdAt;
  }
  db.views = Array.isArray(db.views) && db.views.length ? db.views : [defaultView()];
  for (const v of db.views) {
    const base = defaultView(v.name || "视图", v.type || "grid");
    for (const k of Object.keys(base) as (keyof ViewCfg)[]) {
      if ((v as any)[k] === undefined) (v as any)[k] = (base as any)[k];
    }
    if (!Array.isArray(v.filters)) v.filters = [];
    if (!Array.isArray(v.sorts)) v.sorts = [];
    if (!Array.isArray(v.hiddenFields)) v.hiddenFields = [];
    if (!Array.isArray(v.fieldOrder)) v.fieldOrder = [];
    if (v.id && db.activeViewId === undefined) db.activeViewId = v.id;
  }
  if (!db.activeViewId || !db.views.some((v) => v.id === db.activeViewId))
    db.activeViewId = db.views[0].id;
  return db;
}

/* ---------------- helpers ---------------- */

export function fieldById(db: Database, id?: string) {
  return db.fields.find((f) => f.id === id);
}

export function primaryField(db: Database) {
  return db.fields.find((f) => f.isPrimary) || db.fields[0];
}

export function visibleFields(db: Database, view: ViewCfg): Field[] {
  const order = view.fieldOrder || [];
  const list = db.fields.filter((f) => !view.hiddenFields.includes(f.id) && !f.hidden);
  return list.slice().sort((a, b) => {
    const ia = order.indexOf(a.id);
    const ib = order.indexOf(b.id);
    if (ia === -1 && ib === -1) return db.fields.indexOf(a) - db.fields.indexOf(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

export function optionById(field: Field | undefined, id: string) {
  return field?.options?.find((o) => o.id === id);
}

export function optionName(field: Field | undefined, id: string) {
  return optionById(field, id)?.name || "";
}

export function isEmptyValue(v: any) {
  if (v === undefined || v === null || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/* 联系类字段的校验（邮箱 / 手机号）：只做格式检查，不做跳转 */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_RE = /^\+?[\d\s-]{5,20}$/;

export function isContactValueValid(type: FieldType, v: any) {
  const s = String(v ?? "").trim();
  if (!s) return true;
  if (type === "email") return EMAIL_RE.test(s);
  if (type === "phone") return PHONE_RE.test(s);
  return true;
}

/** 单元格是否需要显示「校验失败」的红色三角 */
export function cellHasError(field: Field, value: any) {
  if (field.type !== "email" && field.type !== "phone") return false;
  if (isEmptyValue(value)) return false;
  return !isContactValueValid(field.type, value);
}

function toNum(v: any) {
  if (typeof v === "number") return v;
  const n = parseFloat(String(v).replace(/[^\d.\-]/g, ""));
  return isNaN(n) ? 0 : n;
}

export function toDateMs(v: any): number | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return v;
  const t = new Date(v).getTime();
  return isNaN(t) ? null : t;
}

export function fmtNumber(v: any, format: NumberFormat = "plain") {
  if (isEmptyValue(v)) return "";
  const n = toNum(v);
  // 语雀只有三种数字格式：数字 / 带千分分隔符的数字 / 百分比（不提供整数、货币、小数位数）
  switch (format) {
    case "thousand":
      return n.toLocaleString("zh-CN", { useGrouping: true, maximumFractionDigits: 10 });
    case "percent":
      // 与 Excel / 语雀一致：0.5 显示 50%
      return (n * 100).toLocaleString("zh-CN", { maximumFractionDigits: 10 }) + "%";
    default:
      return n.toLocaleString("zh-CN", { useGrouping: false, maximumFractionDigits: 10 });
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

export function fmtDate(v: any, withTime = false, ym = false) {
  const ms = toDateMs(v);
  if (ms === null) return "";
  const d = new Date(ms);
  if (ym) return `${d.getFullYear()}/${pad(d.getMonth() + 1)}`;
  const base = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  return withTime ? `${base} ${pad(d.getHours())}:${pad(d.getMinutes())}` : base;
}

export function toInputDate(v: any, withTime: boolean) {
  const ms = toDateMs(v);
  if (ms === null) return "";
  const d = new Date(ms);
  const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${base}T${pad(d.getHours())}:${pad(d.getMinutes())}` : base;
}

export function cellRawText(db: Database, field: Field, row: TableRow): string {
  const v = cellValue(db, field, row);
  if (isEmptyValue(v)) return "";
  switch (field.type) {
    case "select":
    case "status":
      return optionName(field, v);
    case "multiselect":
      return (Array.isArray(v) ? v : [v]).map((x) => optionName(field, x)).join(" ");
    case "date":
      return fmtDate(v, field.dateFormat === "datetime", field.dateFormat === "ym");
    case "createdBy":
    case "modifiedBy":
    case "createdTime":
    case "modifiedTime":
      return fmtDate(v, true);
    case "number":
      return fmtNumber(v, field.numberFormat);
    case "user":
      return Array.isArray(v) ? v.join(" ") : String(v);
    case "checkbox":
      return v ? "是" : "否";
    case "image":
    case "attachment":
      return (Array.isArray(v) ? v : []).map((x: any) => x.name || x.path).join(" ");
    default:
      return String(v);
  }
}

/** 计算单元格的最终值（含公式、创建时间等系统字段） */
export function cellValue(db: Database, field: Field, row: TableRow): any {
  if (field.type === "createdBy") return row.createdBy || "我";
  if (field.type === "modifiedBy") return row.updatedBy || "我";
  if (field.type === "createdTime") return row.createdAt;
  if (field.type === "modifiedTime") return row.updatedAt;
  if (field.type === "autoNumber") return db.records.indexOf(row) + 1;
  if (field.type === "formula") {
    try {
      return evalFormula(field.formula || "", (name) => {
        const f = db.fields.find((x) => x.name === name || x.id === name);
        if (!f) return undefined;
        if (f.type === "formula") return evalFormula(f.formula || "", () => undefined);
        if (f.type === "select" || f.type === "status") return optionName(f, row.cells[f.id]);
        if (f.type === "multiselect")
          return (row.cells[f.id] || []).map((id: string) => optionName(f, id)).join(",");
        return row.cells[f.id];
      });
    } catch {
      return "";
    }
  }
  return row.cells[field.id];
}

/* ---------------- filter / sort ---------------- */

/* 操作符文案严格照抄语雀（2026-11 实测，见 docs/数据表功能规格.md） */
export const OPS: Record<string, { op: string; label: string }[]> = {
  text: [
    { op: "startsWith", label: "开头是" },
    { op: "notStartsWith", label: "开头不是" },
    { op: "endsWith", label: "结尾是" },
    { op: "notEndsWith", label: "结尾不是" },
    { op: "contains", label: "包含" },
    { op: "notContains", label: "不包含" },
    { op: "isEmpty", label: "为空" },
    { op: "isNotEmpty", label: "非空" },
  ],
  number: [
    { op: "eq", label: "等于" },
    { op: "neq", label: "不等于" },
    { op: "gt", label: "大于" },
    { op: "gte", label: "大于等于" },
    { op: "lt", label: "小于" },
    { op: "lte", label: "小于等于" },
    { op: "isEmpty", label: "为空" },
    { op: "isNotEmpty", label: "非空" },
  ],
  date: [
    { op: "is", label: "等于" },
    { op: "before", label: "早于" },
    { op: "after", label: "晚于" },
    { op: "isEmpty", label: "为空" },
    { op: "isNotEmpty", label: "非空" },
  ],
  select: [
    { op: "is", label: "是" },
    { op: "isNot", label: "不是" },
    { op: "isEmpty", label: "为空" },
    { op: "isNotEmpty", label: "非空" },
  ],
  multiselect: [
    { op: "is", label: "是" },
    { op: "isNot", label: "不是" },
    { op: "has", label: "包含一个" },
    { op: "hasAll", label: "包含所有" },
    { op: "hasNot", label: "不包含" },
    { op: "isEmpty", label: "为空" },
    { op: "isNotEmpty", label: "非空" },
  ],
  checkbox: [
    { op: "checked", label: "已勾选" },
    { op: "unchecked", label: "未勾选" },
  ],
};

export function opsForType(type: FieldType) {
  if (OPS[type]) return OPS[type];
  if (type === "multiselect" || type === "image" || type === "attachment") return OPS.multiselect;
  if (type === "user" || type === "link" || type === "longtext") return OPS.text;
  if (type === "rating" || type === "progress" || type === "autoNumber") return OPS.number;
  if (type === "createdTime" || type === "modifiedTime") return OPS.date;
  return OPS.text;
}

export function filterNeedsValue(op: string) {
  return op !== "isEmpty" && op !== "isNotEmpty" && op !== "checked" && op !== "unchecked";
}

export function matchFilter(db: Database, view: ViewCfg, field: Field, row: TableRow, cond: FilterCond) {
  const raw = cellValue(db, field, row);
  const op = cond.op;
  // 条件还没填值时视为「未生效」，不能把数据全过滤掉
  if (filterNeedsValue(op)) {
    const v = cond.value;
    const empty =
      v === undefined ||
      v === null ||
      v === "" ||
      (Array.isArray(v) && v.length === 0);
    if (empty) return true;
  }
  if (op === "isEmpty") return isEmptyValue(raw);
  if (op === "isNotEmpty") return !isEmptyValue(raw);
  if (op === "checked") return !!raw;
  if (op === "unchecked") return !raw;

  if (field.type === "select" || field.type === "status") {
    if (op === "is") return raw === cond.value;
    if (op === "isNot") return raw !== cond.value;
  }
  if (field.type === "multiselect") {
    const arr: string[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const want: string[] = Array.isArray(cond.value)
      ? cond.value
      : cond.value
      ? [cond.value]
      : [];
    if (op === "has" || op === "is") return want.some((x) => arr.includes(x));
    if (op === "hasAll") return want.every((x) => arr.includes(x));
    if (op === "hasNot" || op === "isNot") return !want.some((x) => arr.includes(x));
  }
  if (field.type === "date" || field.type === "createdTime" || field.type === "modifiedTime") {
    const a = toDateMs(raw);
    const b = toDateMs(cond.value);
    if (a === null) return false;
    if (b === null) return false;
    const dayA = new Date(a).setHours(0, 0, 0, 0);
    const dayB = new Date(b).setHours(0, 0, 0, 0);
    if (op === "is") return dayA === dayB;
    if (op === "before") return dayA < dayB;
    if (op === "after") return dayA > dayB;
    if (op === "onOrBefore") return dayA <= dayB;
    if (op === "onOrAfter") return dayA >= dayB;
  }
  if (["number", "rating", "progress", "autoNumber"].includes(field.type)) {
    const a = toNum(raw);
    const b = toNum(cond.value);
    if (op === "eq") return a === b;
    if (op === "neq") return a !== b;
    if (op === "gt") return a > b;
    if (op === "gte") return a >= b;
    if (op === "lt") return a < b;
    if (op === "lte") return a <= b;
  }
  const a = String(raw ?? "").toLowerCase();
  const b = String(cond.value ?? "").toLowerCase();
  if (op === "contains") return a.includes(b);
  if (op === "notContains") return !a.includes(b);
  if (op === "startsWith") return a.startsWith(b);
  if (op === "notStartsWith") return !a.startsWith(b);
  if (op === "endsWith") return a.endsWith(b);
  if (op === "notEndsWith") return !a.endsWith(b);
  if (op === "is") return a === b;
  if (op === "isNot") return a !== b;
  return true;
}

/** 递归计算筛选树：同一层内按每行自己的 与/或 从左到右折叠；分组先算内部 */
export function matchFilterTree(
  db: Database,
  view: ViewCfg,
  row: TableRow,
  items: FilterCond[] | undefined
): boolean {
  if (!items || !items.length) return true;
  let acc: boolean | null = null;
  for (const it of items) {
    let v: boolean;
    if (Array.isArray(it.group)) {
      v = matchFilterTree(db, view, row, it.group);
    } else {
      const f = it.fieldId ? fieldById(db, it.fieldId) : undefined;
      v = f ? matchFilter(db, view, f, row, it) : true;
    }
    if (acc === null) acc = v;
    else acc = (it.conn || "and") === "or" ? acc || v : acc && v;
  }
  return acc === null ? true : acc;
}

/** 统计实际规则条数（分组内的也算），用于工具栏角标 */
export function countFilters(items: FilterCond[] | undefined): number {
  if (!items) return 0;
  return items.reduce(
    (n, it) => n + (Array.isArray(it.group) ? Math.max(1, countFilters(it.group)) : 1),
    0
  );
}

export function compareRows(db: Database, field: Field, a: TableRow, b: TableRow): number {
  const va = cellValue(db, field, a);
  const vb = cellValue(db, field, b);
  const ea = isEmptyValue(va);
  const eb = isEmptyValue(vb);
  if (ea && eb) return 0;
  if (ea) return 1;
  if (eb) return -1;
  if (field.type === "date" || field.type === "createdTime" || field.type === "modifiedTime") {
    return (toDateMs(va) || 0) - (toDateMs(vb) || 0);
  }
  if (["number", "rating", "progress", "autoNumber", "formula"].includes(field.type)) {
    return toNum(va) - toNum(vb);
  }
  if (field.type === "select" || field.type === "status") {
    const ia = field.options?.findIndex((o) => o.id === va) ?? 0;
    const ib = field.options?.findIndex((o) => o.id === vb) ?? 0;
    return ia - ib;
  }
  if (field.type === "checkbox") return (va ? 1 : 0) - (vb ? 1 : 0);
  return String(va).localeCompare(String(vb), "zh-CN", { numeric: true });
}

export interface RowGroup {
  key: string;
  label: string;
  color?: string;
  optionId?: string;
  rows: TableRow[];
  collapsed?: boolean;
}

export function queryRows(db: Database, view: ViewCfg, collapsed?: Set<string>): RowGroup[] {
  let rows = db.records.slice();

  const q = (view.search || "").trim().toLowerCase();
  if (q) {
    rows = rows.filter((r) =>
      db.fields.some((f) => {
        if (f.type === "image" || f.type === "attachment") return false;
        return cellRawText(db, f, r).toLowerCase().includes(q);
      })
    );
  }

  const conds = (view.filters || []).filter(
    (c) => Array.isArray(c.group) || (c.fieldId && fieldById(db, c.fieldId))
  );
  if (conds.length) {
    rows = rows.filter((r) => matchFilterTree(db, view, r, conds));
  }

  const sorts = (view.sorts || []).filter((s) => fieldById(db, s.fieldId));
  rows.sort((a, b) => {
    for (const s of sorts) {
      const f = fieldById(db, s.fieldId)!;
      const c = compareRows(db, f, a, b);
      if (c !== 0) return s.desc ? -c : c;
    }
    return db.records.indexOf(a) - db.records.indexOf(b);
  });

  const groupField = view.groupBy ? fieldById(db, view.groupBy) : undefined;
  if (!groupField) return [{ key: "__all__", label: "", rows }];

  const groups = new Map<string, RowGroup>();
  const ensure = (key: string, label: string, color?: string, optionId?: string) => {
    if (!groups.has(key)) groups.set(key, { key, label, color, optionId, rows: [] });
    return groups.get(key)!;
  };

  if (groupField.type === "select" || groupField.type === "status") {
    for (const o of groupField.options || []) ensure(o.id, o.name, o.color, o.id);
    ensure("__empty__", "未分组");
  } else if (groupField.type === "checkbox") {
    ensure("true", "已勾选", "green");
    ensure("false", "未勾选", "gray");
  } else if (["date", "createdTime", "modifiedTime"].includes(groupField.type)) {
    // 按天分组
  } else {
    ensure("__empty__", "未分组");
  }

  for (const r of rows) {
    const v = cellValue(db, groupField, r);
    if (isEmptyValue(v)) {
      ensure("__empty__", ["date", "createdTime", "modifiedTime"].includes(groupField.type) ? "无日期" : "未分组").rows.push(r);
      continue;
    }
    if (groupField.type === "select" || groupField.type === "status") {
      ensure(String(v), optionName(groupField, String(v)), optionById(groupField, String(v))?.color, String(v)).rows.push(r);
    } else if (groupField.type === "checkbox") {
      ensure(v ? "true" : "false", v ? "已勾选" : "未勾选").rows.push(r);
    } else if (["date", "createdTime", "modifiedTime"].includes(groupField.type)) {
      const d = new Date(toDateMs(v)!);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const label = groupField.dateFormat === "ym" ? `${d.getFullYear()}/${pad(d.getMonth() + 1)}` : key;
      ensure(key, label, "blue").rows.push(r);
    } else {
      const s = cellRawText(db, groupField, r) || "未分组";
      ensure(s, s).rows.push(r);
    }
  }

  const list = Array.from(groups.values());
  /* 分组顺序必须稳定：按分组值升序，空值组永远最后（语雀行为）。
     否则改掉某行的日期后，分组会跟着记录顺序上下乱跳 */
  const orderOf = (g: RowGroup): number => {
    if (g.key === "__empty__") return 1e9;
    if (groupField.type === "select" || groupField.type === "status") {
      const i = (groupField.options || []).findIndex((o) => o.id === g.key);
      return i < 0 ? 1e8 : i;
    }
    return 0;
  };
  list.sort((a, b) => {
    const oa = orderOf(a);
    const ob = orderOf(b);
    if (oa !== ob) return oa - ob;
    if (["date", "createdTime", "modifiedTime"].includes(groupField.type)) {
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    }
    return String(a.label).localeCompare(String(b.label), "zh-Hans-CN");
  });
  // 空选项组保留（语雀分组会展示空分组），但空的自定义分组丢弃
  return list.filter((g) => g.rows.length > 0 || (groupField.options || []).some((o) => o.id === g.key) || g.key === "__empty__");
}

/* ---------------- store ---------------- */

type Listener = () => void;

export class TableStore {
  db: Database;
  path: string;
  private listeners = new Set<Listener>();
  private saveTimer: number | null = null;
  private history: string[] = [];
  private future: string[] = [];
  private app: App;
  collapsedGroups = new Set<string>();
  dirty = false;
  readOnly = false;

  constructor(app: App, path: string, db: Database) {
    this.app = app;
    this.path = path;
    this.db = db;
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.listeners.forEach((f) => f());
  }

  get view(): ViewCfg {
    return this.db.views.find((v) => v.id === this.db.activeViewId) || this.db.views[0];
  }

  async save() {
    if (this.readOnly) return;
    try {
      const norm = normalizePath(this.path);
      const af = this.app.vault.getAbstractFileByPath(norm);
      const data = JSON.stringify(this.db, null, 2);
      if (af instanceof TFile) await this.app.vault.modify(af, data);
      else await this.app.vault.adapter.write(norm, data);
      this.dirty = false;
    } catch (e) {
      console.error("[yuque-database] save failed", e);
    }
  }

  scheduleSave() {
    this.dirty = true;
    if (this.saveTimer) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, 250);
  }

  /** 记录一次可撤销的变更 */
  snapshot() {
    try {
      this.history.push(JSON.stringify(this.db));
      if (this.history.length > 60) this.history.shift();
      this.future = [];
    } catch {}
  }

  mutate(fn: (db: Database) => void, opts: { snapshot?: boolean } = {}) {
    if (opts.snapshot !== false) this.snapshot();
    fn(this.db);
    this.db.updatedAt = Date.now();
    this.scheduleSave();
    this.notify();
  }

  /** 高频编辑（输入中）不单独入栈 */
  update(fn: (db: Database) => void) {
    fn(this.db);
    this.db.updatedAt = Date.now();
    this.scheduleSave();
    this.notify();
  }

  flush() {
    if (this.saveTimer) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.dirty) void this.save();
  }

  canUndo() {
    return this.history.length > 0;
  }
  canRedo() {
    return this.future.length > 0;
  }
  undo() {
    const prev = this.history.pop();
    if (!prev) return;
    this.future.push(JSON.stringify(this.db));
    this.db = normalizeDatabase(JSON.parse(prev), this.db.name);
    this.scheduleSave();
    this.notify();
  }
  redo() {
    const next = this.future.pop();
    if (!next) return;
    this.history.push(JSON.stringify(this.db));
    this.db = normalizeDatabase(JSON.parse(next), this.db.name);
    this.scheduleSave();
    this.notify();
  }

  getOptionColor(key?: string) {
    return colorOf(key);
  }
}

export function findDatabaseFiles(app: App): TFile[] {
  return app.vault.getFiles().filter((f) => f.extension === "dbtable");
}
