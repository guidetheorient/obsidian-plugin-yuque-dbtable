import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Checkbox,
  DatePicker,
  Input,
  InputNumber,
  Progress,
  Rate,
  Select,
} from "antd";
import dayjs from "dayjs";
import { Field, colorOf } from "../types";
import { toDateMs } from "../data";

/**
 * 统一的字段输入控件：同一种字段类型，在单元格 / 筛选值 / 默认值里都是同一个控件。
 * 全部用 antd v6，浮层挂到插件容器内（避免 portal 到 body 导致层级错乱）。
 */

export type FieldInputVariant = "cell" | "filter" | "default";

/** 把浮层挂到最近的插件容器里（而不是 document.body） */
function inPluginContainer(trigger: HTMLElement | null) {
  const host =
    (trigger && (trigger.closest(".yq-float") as HTMLElement | null)) ||
    (trigger && (trigger.closest(".yq-db") as HTMLElement | null));
  return host || (document.body as HTMLElement);
}

/** 彩色 chip（语雀的单选/多选就是这个样式） */
function Chip({ label, color }: { label: string; color?: string }) {
  const c = colorOf(color || "");
  return (
    <span
      className="yq-chip"
      style={{ background: c.bg, color: c.fg, borderColor: c.bg }}
    >
      {label}
    </span>
  );
}


/** 单选/状态/多选：antd Select，彩色 chip（语雀同款） */
function OptionFieldInput({
  field,
  value,
  onChange,
  variant,
  placeholder,
  defaultOpen,
  forceOpen,
  onCreateOption,
  onDeleteOption,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  variant: FieldInputVariant;
  placeholder?: string;
  defaultOpen?: boolean;
  onCreateOption?: (name: string) => void;
  onDeleteOption?: (id: string) => void;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [q, setQ] = useState("");
  const multi = field.type === "multiselect";
  const opts = (field.options || []).map((o) => ({
    value: o.id,
    label: o.name,
    color: o.color,
  }));
  const isSelected = (v: any) =>
    multi ? (Array.isArray(value) && value.includes(v)) : value === v;
  const chip = (v: any) => {
    const hit = opts.find((x) => x.value === v);
    if (!hit) return null;
    return <Chip label={hit.label} color={hit.color} />;
  };
  const common = {
    className: "yq-fi-select",
    size: (variant === "cell" ? "small" : "middle") as "small" | "middle",
    variant: (variant === "cell" ? "borderless" : "outlined") as any,
    open: defaultOpen ? open : undefined,
    onOpenChange: (o: boolean) => setOpen(o),
    placeholder: placeholder || (variant === "cell" ? "可搜索或新建选项" : "选择值"),
    allowClear: true,
    showSearch: true,
    filterOption: (input: string, o: any) =>
      String(o.label ?? "").toLowerCase().includes(input.toLowerCase()),
    onSearch: setQ,
    getPopupContainer: inPluginContainer,
    // 语雀：选项右侧有「⋯」可以管理（改名/改色/删除）
    optionRender: (o: any) => (
      <span className="yq-opt-row">
        <span className="yq-opt-main">
          {isSelected(o.value) && <span className="yq-opt-check">✓</span>}
          {chip(o.value)}
        </span>
        {onDeleteOption && (
          <button
            className="yq-opt-more"
            title="删除选项"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteOption(o.value);
            }}
          >
            ⋯
          </button>
        )}
      </span>
    ),
    labelRender: (p: any) => chip(p.value),
    // 语雀：搜索框下面可以直接新建选项
    popupRender: (origin: any) => (
      <div className="yq-opt-pop">
        {origin}
        {onCreateOption && q.trim() && (
          <button
            className="yq-opt-create"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onCreateOption(q.trim());
              setQ("");
            }}
          >
            新建「{q.trim()}」
          </button>
        )}
      </div>
    ),
  };
  if (multi) {
    return (
      <Select
        {...common}
        mode="multiple"
        value={Array.isArray(value) ? value : []}
        onChange={(v) => onChange(v ?? [])}
        options={opts.map((o) => ({ value: o.value, label: o.label }))}
      />
    );
  }
  return (
    <Select
      {...common}
      value={value || undefined}
      onChange={(v) => onChange(v ?? "")}
      options={opts.map((o) => ({ value: o.value, label: o.label }))}
    />
  );
}

/* 只把 rc-trigger 的锚点从「输入框」换算成「单元格」：
   输入框距单元格左 8px → x −8；单元格下沿比输入框下沿低 11px → y +11 / 上翻 −10。
   翻转、水平回退全部交给 @rc-component/trigger 自己算（overflow.adjustX/adjustY），不再自己摆位置 */
const YQ_DATE_PLACEMENTS = {
  bottomLeft: { points: ["tl", "bl"], offset: [-8, 11], overflow: { adjustX: 1, adjustY: 1 } },
  bottomRight: { points: ["tr", "br"], offset: [1, 11], overflow: { adjustX: 1, adjustY: 1 } },
  topLeft: { points: ["bl", "tl"], offset: [-8, -10], overflow: { adjustX: 1, adjustY: 1 } },
  topRight: { points: ["br", "tr"], offset: [1, -10], overflow: { adjustX: 1, adjustY: 1 } },
};

/** 日期：antd DatePicker（语雀的 dateFormat → dayjs format） */
function DateFieldInput({
  field,
  value,
  onChange,
  variant,
  placeholder,
  defaultOpen,
  forceOpen,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  variant: FieldInputVariant;
  placeholder?: string;
  defaultOpen?: boolean;
  /** 单元格编辑态：面板常开，只有 Esc / 点外部 / 选中日期才关闭 */
  forceOpen?: boolean;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  /** 面板贴边翻转：空间不够时向上/向右，和语雀一样始终在视窗内 */
  const [popClass, setPopClass] = useState("yq-picker-pop");
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (variant !== "cell" || !forceOpen) return;
    const el = wrapRef.current?.closest("td.yq-cell") as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const PANEL_H = 344;
    const PANEL_W = 288;
    const up = r.bottom + PANEL_H + 8 > window.innerHeight;
    const right = r.left + PANEL_W + 8 > window.innerWidth;
    setPopClass("yq-picker-pop" + (up ? " is-up" : "") + (right ? " is-right" : ""));
  }, [variant, forceOpen]);
  /* 位置交给 antd（rc-trigger 自己会做边界翻转/水平回退），
     我们只用 CSS margin 把「输入框锚点」换算成「单元格锚点」：x −8、y +7（向下）/ −7（向上） */
  const ms = toDateMs(value);
  /* 必须记忆化：每次 render 新建 dayjs 对象会被 antd 当成 value 变化，把面板月份重置回原值 */
  const dv = useMemo(() => (ms ? dayjs(ms) : null), [ms]);
  const fmt =
    field.dateFormat === "ym"
      ? "YYYY/MM"
      : field.dateFormat === "datetime"
        ? "YYYY/MM/DD HH:mm"
        : field.dateFormat === "ymd"
          ? "YYYY/MM/DD"
          : "YYYY-MM-DD";
  return (
    <span ref={wrapRef} className="yq-fi-date-wrap">
    <DatePicker
      className="yq-fi-date"
      size={variant === "cell" ? "small" : "middle"}
      value={dv}
      format={fmt}
      showTime={field.dateFormat === "datetime" ? { format: "HH:mm" } : undefined}
      placeholder={placeholder || "请选择日期"}
      allowClear
      open={forceOpen ? true : defaultOpen ? open : undefined}
      onOpenChange={(o) => {
        if (forceOpen) return;
        setOpen(o);
      }}
      onChange={(d) => onChange(d ? d.format(fmt) : "")}
      /* 语雀面板底部只有左侧的「今天」（antd v4 布局），v6 默认居中 */
      showToday={false}
      renderExtraFooter={() => (
        <div className="yq-dp-foot">
          <a
            className="yq-dp-foot-btn"
            onClick={() => {
              onChange(dayjs().format(fmt));
              if (defaultOpen) setOpen(false);
            }}
          >
            今天
          </a>
        </div>
      )}
      /* 单元格里：日历挂在 td 上，再由 CSS 钉到「单元格左下角 + 4px」，
         否则 antd 会按 input 的底边定位并盖住单元格下边框 */
      /* 单元格里也挂到插件根容器（.yq-db）而不是 td：
         td 处在 sticky 冻结列的层叠上下文里，日历面板会被冻结列盖住；挂到 .yq-db 后
         面板的 z-index 才真正高于冻结列（见 styles.css 的 .yq-picker-pop 规则） */
      /* 方向固定 bottomLeft，由 rc-trigger 的 overflow.adjustY 自动翻到上方 */
      placement="bottomLeft"
      builtinPlacements={YQ_DATE_PLACEMENTS as any}
      popupClassName={variant === "cell" ? "yq-picker-pop" : undefined}
      /* 单元格里：日历挂在 td 上，再由 CSS 钉到「单元格左下角 + 4px」，
         并用 CSS 把编辑中的单元格抬到冻结列之上（见 .is-editing 的 z-index） */
      getPopupContainer={
        variant === "cell"
          ? (node: HTMLElement) =>
              (node?.closest("td.yq-cell") as HTMLElement | null)?.ownerDocument.body ||
              inPluginContainer(node)
          : inPluginContainer
      }
    />
    </span>
  );
}

export function FieldInput({
  field,
  value,
  onChange,
  variant = "filter",
  placeholder,
  autoFocus,
  defaultOpen,
  forceOpen,
  onCreateOption,
  onDeleteOption,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  variant?: FieldInputVariant;
  placeholder?: string;
  autoFocus?: boolean;
  /** 单元格编辑时：面板默认展开（语雀双击即弹出） */
  defaultOpen?: boolean;
  /** 单元格编辑态：面板常开（只有 Esc / 点外部 / 选中日期才关） */
  forceOpen?: boolean;
  /** 新建选项（语雀：可搜索或新建选项） */
  onCreateOption?: (name: string) => void;
  /** 删除选项 */
  onDeleteOption?: (id: string) => void;
}) {
  const opts = (field.options || []).map((o) => ({
    value: o.id,
    label: o.name,
    color: o.color,
  }));
  const w = variant === "cell" ? undefined : { width: "100%" };

  switch (field.type) {
    case "select":
    case "status":
    case "multiselect":
      return (
        <OptionFieldInput
          field={field}
          value={value}
          onChange={onChange}
          variant={variant}
          placeholder={placeholder}
          defaultOpen={defaultOpen}
          onCreateOption={onCreateOption}
          onDeleteOption={onDeleteOption}
        />
      );
    case "date":
      return (
        <DateFieldInput
          field={field}
          value={value}
          onChange={onChange}
          variant={variant}
          placeholder={placeholder}
          defaultOpen={defaultOpen}
          forceOpen={forceOpen}
        />
      );
    case "number":
      return (
        <InputNumber
          {...w}
          className="yq-fi-num"
          size={variant === "cell" ? "small" : "middle"}
          value={value === "" || value === undefined || value === null ? null : Number(value)}
          placeholder={placeholder || "输入数值"}
          onChange={(v) => onChange(v === null ? "" : v)}
        />
      );
    case "rating":
      return (
        <Rate
          className="yq-fi-rate"
          allowClear={false}
          value={Number(value) || 0}
          onChange={(v) => onChange(v)}
        />
      );
    case "progress":
      return (
        <span className="yq-fi-progress">
          <Progress percent={Number(value) || 0} size="small" showInfo={false} />
          <InputNumber
            size="small"
            min={0}
            max={100}
            value={Number(value) || 0}
            onChange={(v) => onChange(v ?? 0)}
          />
        </span>
      );
    case "checkbox":
      return (
        <Checkbox
          checked={!!value && value !== "false"}
          onChange={(e) => onChange(e.target.checked)}
        />
      );
    case "longtext":
      return (
        <Input.TextArea
          {...w}
          className="yq-fi-text"
          autoSize={{ minRows: 2, maxRows: 6 }}
          value={value ?? ""}
          placeholder={placeholder || "输入内容"}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "email":
    case "phone": {
      const s = String(value ?? "");
      const isEmail = field.type === "email";
      const ok =
        !s ||
        (isEmail
          ? /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())
          : /^\+?[\d\s-]{5,20}$/.test(s.trim()));
      const hint = isEmail ? "邮箱格式不正确" : "手机号格式不正确";
      return (
        <span className={"yq-fi-wrap" + (ok ? "" : " is-invalid")} title={ok ? undefined : hint}>
          <Input
            {...w}
            className="yq-fi-text"
            size={variant === "cell" ? "small" : "middle"}
            status={ok ? undefined : "error"}
            value={s}
            placeholder={placeholder || (isEmail ? "name@example.com" : "13800000000")}
            onChange={(e) => onChange(e.target.value)}
          />
          {!ok && variant !== "cell" && <span className="yq-fi-hint">{hint}</span>}
        </span>
      );
    }
    case "link":
    case "text":
    default:
      return (
        <Input
          {...w}
          className="yq-fi-text"
          size={variant === "cell" ? "small" : "middle"}
          value={value ?? ""}
          placeholder={placeholder || "输入内容"}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}
