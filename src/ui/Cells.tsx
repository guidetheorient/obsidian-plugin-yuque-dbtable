import { App, TFile } from "obsidian";
import { DatePop, fmtYmd, parseDateText } from "./DatePicker";
import { Tooltip } from "antd";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  TableRow,
  Field,
  SelectOption,
  colorOf,
  OPTION_COLORS,
} from "../types";
import {
  cellValue,
  fmtDate,
  fmtNumber,
  makeOption,
  optionById,
  toInputDate,
  isEmptyValue,
  toDateMs,
} from "../data";
import { TableStore } from "../data";
import { Checkbox, Float, Icon } from "./common";
import { FieldInput } from "./FieldInputs";
import { OptionPicker } from "./OptionPicker";

export function OptionTag({
  truncate,
  off,
  maxWidth,
  option,
  small,
  dot,
}: {
  option?: SelectOption;
  small?: boolean;
  dot?: boolean;
  truncate?: boolean;
  off?: boolean;
  maxWidth?: number;
}) {
  if (!option) return null;
  const c = colorOf(option.color);
  return (
    <span
      className={
        "yq-tag" +
        (small ? " is-small" : "") +
        (truncate ? " is-trunc" : "") +
        (off ? " is-off" : "")
      }
      style={{ background: c.bg, color: c.fg, maxWidth }}
    >
      {dot && <i className="yq-tag-dot" style={{ background: c.fg }} />}
      {option.name}
    </span>
  );
}

export function ProgressBar({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 100)) * 100));
  return (
    <span className="yq-progress">
      <span className="yq-progress-track">
        <span className="yq-progress-fill" style={{ width: pct + "%" }} />
      </span>
      <span className="yq-progress-label">{Math.round(pct)}%</span>
    </span>
  );
}

export function Stars({ value, max = 5, onPick }: { value: number; max?: number; onPick?: (v: number) => void }) {
  return (
    <span className={"yq-stars" + (onPick ? " is-editable" : "")}>
      {Array.from({ length: max }).map((_, i) => {
        const on = i < (value || 0);
        return (
          <span
            key={i}
            className={"yq-star" + (on ? " is-on" : "")}
            onClick={
              onPick
                ? (e) => {
                    e.stopPropagation();
                    onPick(i + 1 === value ? 0 : i + 1);
                  }
                : undefined
            }
          >
            <svg viewBox="0 0 24 24" width="15" height="15" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={on ? 0.6 : 1.6} strokeLinejoin="round">
              <path d="m12 3 2.7 5.6 6.3.9-4.5 4.4 1 6.1-5.5-2.9-5.5 2.9 1-6.1L3 9.5l6.3-.9z" />
            </svg>
          </span>
        );
      })}
    </span>
  );
}

function imgUrl(app: App, path: string) {
  const f = app.vault.getAbstractFileByPath(path);
  if (f instanceof TFile) return app.vault.getResourcePath(f);
  return path;
}

/** 单元格里的标签行（对齐语雀）：
 *  - 放得下就都显示
 *  - 放不下：最后一个截断成「Young A...」，其余折成灰色「+N」
 *  - hover「+N」出深色 tooltip，列出被折叠的标签
 */
function TagRow({ field, ids, full }: { field: Field; ids: string[]; full?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [vis, setVis] = useState({ count: ids.length, trunc: false, hidden: 0, truncW: 0 });

  useLayoutEffect(() => {
    if (full) {
      setVis({ count: ids.length, trunc: false, hidden: 0, truncW: 0 });
      return;
    }
    const el = ref.current;
    if (!el) return;
    const calc = () => {
      const W = el.clientWidth;
      if (!W) return;
      const tags = Array.from(
        el.querySelectorAll(".yq-tag:not(.yq-tag-more)")
      ) as HTMLElement[];
      if (!tags.length) return;
      const widths = tags.map((t) => Math.max(t.offsetWidth, t.scrollWidth));
      const PLUS = 34; // 「+N」宽度
      const MIN = 24; // 最后一个可见 tag 的最小宽度
      const gap = 6;
      const sum = (n: number) => {
        let s = 0;
        for (let i = 0; i < n; i++) s += widths[i] + (i ? gap : 0);
        return s;
      };
      // 从全部显示往回退：最后一个可见 tag 允许被压到 MIN，其余放不下就折成 +N
      let vis = widths.length;
      while (vis > 0) {
        const need =
          sum(vis - 1) +
          (vis > 1 ? gap : 0) +
          MIN +
          (vis < widths.length ? PLUS : 0);
        if (need <= W) break;
        vis--;
      }
      const hidden = widths.length - vis;
      setVis({
        count: vis,
        trunc: vis > 0, // 最后一个可见的允许被 flex 压缩
        hidden,
        truncW: 0,
      });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ids.join(","), field.id, full]);

  const hiddenIds = ids.slice(vis.count);
  const tip = hiddenIds.map((id) => optionById(field, id)?.name).filter(Boolean).join("、");

  // 所有 tag 都留在 DOM 里（隐藏而不是移除），否则量不到被折叠的那些
  return (
    <span className="yq-tag-row" ref={ref}>
      {ids.map((id, i) => (
        <OptionTag
          key={id}
          option={optionById(field, id)}
          truncate={vis.trunc && i === vis.count - 1}
          off={i >= vis.count}
        />
      ))}
      {vis.hidden > 0 && (
        <Tooltip title={tip} placement="top" mouseEnterDelay={0.1}>
          <span className="yq-tag yq-tag-more">+{vis.hidden}</span>
        </Tooltip>
      )}
    </span>
  );
}

export function CellView({
  full,
  app,
  store,
  field,
  row,
  onOpenDetail,
}: {
  app: App;
  store: TableStore;
  field: Field;
  row: TableRow;
  onOpenDetail?: () => void;
  full?: boolean;
}) {
  const v = cellValue(store.db, field, row);
  if (isEmptyValue(v)) return <span className="yq-cell-empty" />;

  switch (field.type) {
    case "select":
    case "status": {
      const o = optionById(field, String(v));
      if (!o) return <span className="yq-cell-text">{String(v)}</span>;
      // 语雀单元格里就是纯 chip（.lakex-table-select-item > span-text），不带小圆点
      return <OptionTag option={o} />;
    }
    case "multiselect": {
      const arr: string[] = Array.isArray(v) ? v : [];
      return <TagRow field={field} ids={arr} full={full} />;
    }
    case "number":
      return (
        <span className="yq-cell-num">
          {fmtNumber(v, field.numberFormat)}
        </span>
      );
    case "progress":
      return <ProgressBar value={Number(v) || 0} max={field.progressMax || 100} />;
    case "rating":
      return <Stars value={Number(v) || 0} max={field.ratingMax || 5} />;
    case "checkbox":
      return <Checkbox checked={!!v} onChange={() => {}} />;
    case "date":
      return <span className="yq-cell-text">{fmtDate(v, field.dateFormat === "datetime", field.dateFormat === "ym")}</span>;
    case "email":
    case "phone":
      // 只显示文本 + 编辑时校验，不做 mailto:/tel: 跳转（用户 m07307）
      return v ? (
        <span className="yq-cell-text">{String(v)}</span>
      ) : (
        <span className="yq-cell-empty" />
      );
    case "createdBy":
    case "modifiedBy":
      return v ? (
        <span className="yq-user">
          <span className="yq-avatar">{String(v).slice(0, 1)}</span>
          {String(v)}
        </span>
      ) : (
        <span className="yq-cell-empty" />
      );
    case "createdTime":
    case "modifiedTime":
      return <span className="yq-cell-text yq-cell-dim">{fmtDate(v, true)}</span>;
    case "user": {
      const arr: string[] = Array.isArray(v) ? v : [String(v)];
      return (
        <span className="yq-tag-row">
          {arr.filter(Boolean).map((u) => (
            <span key={u} className="yq-user">
              <span className="yq-avatar">{u.slice(0, 1)}</span>
              {u}
            </span>
          ))}
        </span>
      );
    }
    case "link":
      return (
        <a
          className="yq-link"
          href={String(v)}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (/^https?:/i.test(String(v))) window.open(String(v));
            else app.workspace.openLinkText(String(v), "", false);
          }}
        >
          {String(v).replace(/^https?:\/\//, "")}
        </a>
      );
    case "image": {
      const arr = Array.isArray(v) ? v : [];
      return <ImageCell app={app} items={arr} />;
    }
    case "attachment": {
      const arr = Array.isArray(v) ? v : [];
      return (
        <span className="yq-files">
          {arr.slice(0, 2).map((f: any, i: number) => (
            <span key={i} className="yq-file" onClick={(e) => { e.stopPropagation(); app.workspace.openLinkText(f.path, "", false); }}>
              <Icon name="paperclip" size={12} />
              {f.name}
            </span>
          ))}
          {arr.length > 2 && <span className="yq-cell-dim">+{arr.length - 2}</span>}
        </span>
      );
    }
    case "longtext":
    case "formula":
    default:
      // 语雀 2023.07.27 起「单行/多行文本」合并：文本按行高折行（低 1 / 中 2 / 高 3 行）
      return (
        <span className={"yq-cell-text" + (full ? "" : " yq-cell-clamp")}>{String(v)}</span>
      );
  }
}

/* ------------------------------------------------------------------ */
/* 图片：缩略图 + 点击看大图（整列图片预览）                            */
/* ------------------------------------------------------------------ */

function ImageCell({ app, items }: { app: App; items: any[] }) {
  const [idx, setIdx] = useState<number | null>(null);

  useEffect(() => {
    if (idx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setIdx(null);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIdx((i) => (i === null ? 0 : (i + 1) % items.length));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIdx((i) => (i === null ? 0 : (i - 1 + items.length) % items.length));
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [idx, items.length]);

  const pathOf = (it: any) => it.path || it.name;
  const cur = idx === null ? null : items[idx];

  return (
    <>
      <span className="yq-thumbs">
        {items.slice(0, 3).map((img: any, i: number) => (
          <img
            key={i}
            src={imgUrl(app, pathOf(img))}
            alt={img.name}
            onClick={(e) => {
              e.stopPropagation();
              setIdx(i);
            }}
          />
        ))}
        {items.length > 3 && <span className="yq-thumb-more">+{items.length - 3}</span>}
      </span>
      {cur &&
        createPortal(
          <div
            className="yq-lightbox"
            onClick={(e) => {
              e.stopPropagation();
              setIdx(null);
            }}
          >
            <span className="yq-lb-count">
              {(idx as number) + 1} / {items.length}
            </span>
            {items.length > 1 && (
              <button
                className="yq-lb-nav is-prev"
                onClick={(e) => {
                  e.stopPropagation();
                  setIdx((i) => (i === null ? 0 : (i - 1 + items.length) % items.length));
                }}
              >
                ‹
              </button>
            )}
            <img
              className="yq-lb-img"
              src={imgUrl(app, pathOf(cur))}
              alt={cur.name}
              onClick={(e) => e.stopPropagation()}
            />
            {items.length > 1 && (
              <button
                className="yq-lb-nav is-next"
                onClick={(e) => {
                  e.stopPropagation();
                  setIdx((i) => (i === null ? 0 : (i + 1) % items.length));
                }}
              >
                ›
              </button>
            )}
            <button
              className="yq-lb-close"
              onClick={(e) => {
                e.stopPropagation();
                setIdx(null);
              }}
            >
              ×
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* editing                                                             */
/* ------------------------------------------------------------------ */

interface EditorProps {
  app: App;
  store: TableStore;
  field: Field;
  row: TableRow;
  onDone: (next?: "down" | "right" | "left" | "up") => void;
  onCancel: () => void;
  /** 选中态直接打字时带进来的第一个字符（语雀实测行为：旧值被替换） */
  seed?: string;
}

const isPlain = (t: string) =>
  ["text", "longtext", "number", "link", "user", "formula"].includes(t);

export function CellEditor(props: EditorProps) {
  const { field } = props;
  if (field.type === "select" || field.type === "status" || field.type === "multiselect")
    return <OptionEditor {...props} />;
  if (field.type === "date") return <DateEditor {...props} />;
  if (field.type === "image" || field.type === "attachment") return <FileEditor {...props} />;
  if (field.type === "rating") return <RatingEditor {...props} />;
  if (field.type === "checkbox") return <CheckboxEditor {...props} />;
  if (field.type === "progress") return <PlainEditor {...props} numeric />;
  if (field.type === "number") return <PlainEditor {...props} numeric />;
  if (field.type === "createdTime" || field.type === "modifiedTime" || field.type === "autoNumber")
    return <span className="yq-cell-dim">自动生成</span>;
  return <PlainEditor {...props} multiline={field.type === "longtext"} />;
}

function PlainEditor({
  store,
  field,
  row,
  onDone,
  onCancel,
  numeric,
  multiline,
  seed,
}: EditorProps & { numeric?: boolean; multiline?: boolean }) {
  const raw = cellValue(store.db, field, row);
  // 语雀：选中态直接打字进编辑时，格子里只留这次敲进去的字符，旧值被替换
  const [val, setVal] = useState(
    seed !== undefined ? seed : raw === undefined || raw === null ? "" : String(raw)
  );
  // Enter 提交后组件卸载会再触发一次 blur，第二次提交会多压一条历史，撤销就撤不掉
  const doneRef = useRef(false);
  const commit = (dir?: "down" | "right" | "left" | "up") => {
    if (doneRef.current) return;
    doneRef.current = true;
    let next: any = val;
    if (numeric) {
      if (val === "") next = null;
      else {
        const n = parseFloat(val);
        next = isNaN(n) ? null : n;
      }
    }
    if (String(next ?? "") !== String(raw ?? "")) {
      // 进编辑时 startEdit 已经压过历史，这里只改数据（再 mutate 会多压一条，撤销看起来没反应）
      store.update((db) => {
        const r = db.records.find((x) => x.id === row.id);
        if (!r) return;
        if (next === null || next === "") delete r.cells[field.id];
        else r.cells[field.id] = next;
        r.updatedAt = Date.now();
      });
    }
    onDone(dir);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (!doneRef.current) {
        doneRef.current = true;
        onCancel();
      }
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      commit("down");
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit(e.shiftKey ? "left" : "right");
    } else if (e.key === "Enter" && multiline) {
      // 换行
    }
  };
  // 不全选：光标定位在最后一个字后面
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const n = el.value.length;
    el.setSelectionRange(n, n);
  }, []);

  const common = {
    className: "yq-cell-input",
    ref: inputRef as any,
    value: val,
    onKeyDown: onKey,
    onChange: (e: any) => setVal(e.target.value),
    onBlur: () => commit(),
  };
  if (multiline)
    return (
      <div className="yq-cell-editing">
        <textarea
          {...common}
          rows={Math.min(8, Math.max(1, Math.ceil((val || "").length / 28)))}
          onBlur={() => commit()}
        />
      </div>
    );
  const invalid =
    !!val.trim() &&
    ((field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim())) ||
      (field.type === "phone" && !/^\+?[\d\s-]{5,20}$/.test(val.trim())));
  return (
    <div className={"yq-cell-editing" + (invalid ? " is-invalid" : "")}>
      <input {...common} inputMode={numeric ? "decimal" : undefined} />
    </div>
  );
}

function CheckboxEditor({ store, field, row, onDone }: EditorProps) {
  const v = !!row.cells[field.id];
  useEffect(() => {
    store.update((db) => {
      const r = db.records.find((x) => x.id === row.id);
      if (r) {
        r.cells[field.id] = !v;
        r.updatedAt = Date.now();
      }
    });
    onDone();
  }, []);
  return null;
}

function RatingEditor({ store, field, row, onDone }: EditorProps) {
  const v = Number(row.cells[field.id]) || 0;
  return (
    <div className="yq-cell-editing">
      <Stars
        value={v}
        max={field.ratingMax || 5}
        onPick={(n) => {
          store.update((db) => {
            const r = db.records.find((x) => x.id === row.id);
            if (r) {
              r.cells[field.id] = n;
              r.updatedAt = Date.now();
            }
          });
          onDone();
        }}
      />
    </div>
  );
}

function DateEditor({ store, field, row, onDone, onCancel }: EditorProps) {
  const cur = row.cells[field.id] as number | undefined;
  /* 点日历以外的地方（含表格空白、别的格）就要收起编辑态：
     antd 的 outside 判定在受控常开（forceOpen）下会被忽略，所以自己挂一次全局监听 */
  React.useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if (t.closest(".yq-cell-editing")) return;
      if (t.closest(".ant-picker-dropdown")) return;
      if (t.closest(".yq-float")) return;
      onDone();
    };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, []);
  /* 用 antd DatePicker（语雀本身也是组件库实现）；面板由 getPopupContainer 挂在 td 上，
     层级问题在 styles.css 里用「编辑行抬高」解决，不再自己造日历 */
  const write = (v: any) => {
    const ms = v ? toDateMs(v) : null;
    store.update((db) => {
      const r = db.records.find((x) => x.id === row.id);
      if (!r) return;
      if (ms == null) delete r.cells[field.id];
      else r.cells[field.id] = ms;
      r.updatedAt = Date.now();
    });
    onDone();
  };
  return (
    <div className="yq-cell-editing">
      <FieldInput
        field={field}
        value={cur}
        onChange={write}
        variant="cell"
        placeholder="请选择日期"
        defaultOpen
        forceOpen
      />
    </div>
  );
}

function OptionEditor({ app, store, field, row, onDone, onCancel }: EditorProps) {
  const multi = field.type === "multiselect";
  const cur = multi
    ? (Array.isArray(row.cells[field.id]) ? row.cells[field.id] : [])
    : row.cells[field.id];
  const write = (v: any) => {
    store.update((db) => {
      const r = db.records.find((x) => x.id === row.id);
      if (!r) return;
      if (multi) {
        if (Array.isArray(v) && v.length) r.cells[field.id] = v;
        else delete r.cells[field.id];
      } else {
        if (v) r.cells[field.id] = v;
        else delete r.cells[field.id];
      }
      r.updatedAt = Date.now();
    });
  };
  const createOption = (name: string) => {
    store.update((db) => {
      const f = db.fields.find((x) => x.id === field.id);
      if (!f) return;
      f.options = [...(f.options || []), makeOption(name)];
    });
  };
  const deleteOption = (optId: string) => {
    store.update((db) => {
      const f = db.fields.find((x) => x.id === field.id);
      if (!f) return;
      f.options = (f.options || []).filter((o) => o.id !== optId);
      db.records.forEach((r) => {
        const v = r.cells[f.id];
        if (Array.isArray(v)) r.cells[f.id] = v.filter((x) => x !== optId);
        else if (v === optId) delete r.cells[f.id];
      });
    });
  };
  return (
    <div className="yq-cell-editing">
      <OptionPicker
        field={field}
        value={cur}
        onChange={write}
        onCreateOption={createOption}
        onDeleteOption={deleteOption}
      />
    </div>
  );
}

function FileEditor({ app, store, field, row, onDone, onCancel }: EditorProps) {
  const multi = true;
  const cur: any[] = Array.isArray(row.cells[field.id]) ? row.cells[field.id] : [];
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ x: r.left, y: r.bottom + 2 });
  }, []);

  const files = useMemo(() => {
    const imgs = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"];
    return app.vault
      .getFiles()
      .filter((f) => (field.type === "image" ? imgs.includes(f.extension.toLowerCase()) : true))
      .filter((f) => !q || f.path.toLowerCase().includes(q.toLowerCase()))
      .slice(0, 60);
  }, [q, field.type, app]);

  const add = (f: TFile) => {
    const next = [...cur, { path: f.path, name: f.basename }];
    store.update((db) => {
      const r = db.records.find((x) => x.id === row.id);
      if (r) {
        r.cells[field.id] = next;
        r.updatedAt = Date.now();
      }
    });
  };
  const remove = (path: string) => {
    const next = cur.filter((x) => x.path !== path);
    store.update((db) => {
      const r = db.records.find((x) => x.id === row.id);
      if (r) {
        if (next.length) r.cells[field.id] = next;
        else delete r.cells[field.id];
      }
    });
  };

  return (
    <div className="yq-cell-editing" ref={ref}>
      {pos && (
        <Float x={pos.x} y={pos.y} width={280} onClose={() => onDone()} className="yq-opt-pop">
          <div className="yq-opt-search">
            <Icon name="search" size={13} />
            <input
              autoFocus
              value={q}
              placeholder={field.type === "image" ? "搜索图片…" : "搜索文件…"}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && onCancel()}
            />
          </div>
          {!!cur.length && (
            <div className="yq-file-cur">
              {cur.map((f) => (
                <span key={f.path} className="yq-file-chip">
                  {f.name}
                  <span className="yq-file-x" onClick={() => remove(f.path)}>
                    <Icon name="x" size={11} />
                  </span>
                </span>
              ))}
            </div>
          )}
          <div className="yq-opt-list is-tall">
            {files.map((f) => (
              <div key={f.path} className="yq-opt-item" onClick={() => add(f)}>
                <Icon name={field.type === "image" ? "image" : "file"} size={13} />
                <span className="yq-opt-name">{f.path}</span>
              </div>
            ))}
            {!files.length && <div className="yq-opt-empty">没有匹配的文件</div>}
          </div>
          <div className="yq-opt-foot">
            <button className="yq-btn yq-btn-text" onClick={() => onDone()}>
              完成
            </button>
          </div>
        </Float>
      )}
    </div>
  );
}
