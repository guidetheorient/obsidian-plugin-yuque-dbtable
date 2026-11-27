import { App, Notice, TFile } from "obsidian";
import React, { useMemo, useState } from "react";
import { Field, colorOf } from "../types";
import {
  TableStore,
  cellRawText,
  cellValue,
  fieldById,
  newRow,
  optionName,
  primaryField,
  queryRows,
  visibleFields,
} from "../data";
import { CellView, OptionTag, ProgressBar, Stars } from "./Cells";
import { Checkbox, Icon, EmptyState } from "./common";
import { Sel } from "./Panels";

interface ViewProps {
  app: App;
  store: TableStore;
  onOpenDetail: (id: string) => void;
}

/* ------------------------------- 看板 ------------------------------- */

export function Kanban({ app, store, onOpenDetail }: ViewProps) {
  const db = store.db;
  const view = store.view;
  const gf = fieldById(db, view.kanbanField || view.groupBy);
  const groups = queryRows(db, { ...view, groupBy: view.kanbanField || view.groupBy });
  const [drag, setDrag] = useState<string | null>(null);
  const primary = primaryField(db);
  const props = (view.kanbanProps?.length ? view.kanbanProps : db.fields.slice(1, 4).map((f) => f.id))
    .map((id) => fieldById(db, id))
    .filter(Boolean) as Field[];

  if (!gf)
    return (
      <EmptyState
        title="看板视图需要一个分组字段"
        desc="请在上方选择按「单选 / 状态 / 人员」字段分组"
      />
    );

  const drop = (g: any) => {
    if (!drag) return;
    const row = db.records.find((r) => r.id === drag);
    if (!row) return;
    store.mutate(() => {
      if (gf.type === "select" || gf.type === "status") {
        if (g.optionId) row.cells[gf.id] = g.optionId;
        else delete row.cells[gf.id];
      } else row.cells[gf.id] = g.label;
      row.updatedAt = Date.now();
    });
    setDrag(null);
  };

  return (
    <div className="yq-kanban">
      {groups.filter((g) => g.rows.length > 0 || g.key !== "__empty__").map((g) => (
        <div
          key={g.key}
          className={"yq-kb-col" + (drag ? " is-dropping" : "")}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => drop(g)}
        >
          <div className="yq-kb-head">
            {g.optionId && (
              <span
                className="yq-kb-dot"
                style={{ background: colorOf(fieldById(db, gf.id)?.options?.find((o) => o.id === g.optionId)?.color).fg }}
              />
            )}
            <span className="yq-kb-name">{g.label}</span>
            <span className="yq-kb-count">{g.rows.length}</span>
            <button
              className="yq-icon-btn"
              title="在此分组新增记录"
              onClick={() => {
                store.mutate(() => {
                  const partial: any = {};
                  if (g.optionId) partial[gf.id] = g.optionId;
                  else if (g.key !== "__empty__") partial[gf.id] = g.label;
                  db.records.push(newRow(db.fields, partial));
                });
              }}
            >
              <Icon name="plus" size={13} />
            </button>
          </div>
          <div className="yq-kb-body">
            {g.rows.map((row) => (
              <div
                key={row.id}
                className="yq-kb-card"
                draggable
                onDragStart={() => setDrag(row.id)}
                onDragEnd={() => setDrag(null)}
                onClick={() => onOpenDetail(row.id)}
              >
                <div className="yq-kb-title">{cellRawText(db, primary, row) || "未命名"}</div>
                {props.map((f) => {
                  const v = cellValue(db, f, row);
                  if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length))
                    return null;
                  return (
                    <div className="yq-kb-row" key={f.id}>
                      <span className="yq-kb-label">{f.name}</span>
                      <span className="yq-kb-val">
                        <CellView app={app} store={store} field={f} row={row} />
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
            <button
              className="yq-kb-add"
              onClick={() =>
                store.mutate(() => {
                  const partial: any = {};
                  if (g.optionId) partial[gf.id] = g.optionId;
                  else if (g.key !== "__empty__") partial[gf.id] = g.label;
                  db.records.push(newRow(db.fields, partial));
                })
              }
            >
              <Icon name="plus" size={13} /> 添加
            </button>
          </div>
        </div>
      ))}
      {!groups.length && <EmptyState title="暂无记录" />}
    </div>
  );
}

/* ------------------------------- 画册 ------------------------------- */

export function Gallery({ app, store, onOpenDetail }: ViewProps) {
  const db = store.db;
  const view = store.view;
  const groups = queryRows(db, { ...view, groupBy: undefined });
  const rows = groups.flatMap((g) => g.rows);
  const primary = primaryField(db);
  const cover = fieldById(db, view.coverField);
  const props = (view.galleryProps?.length ? view.galleryProps : db.fields.filter((f) => f.id !== cover?.id && !f.isPrimary).slice(0, 2).map((f) => f.id))
    .map((id) => fieldById(db, id))
    .filter(Boolean) as Field[];

  const imgSrc = (p: string) => {
    const f = app.vault.getAbstractFileByPath(p);
    return f instanceof TFile ? app.vault.getResourcePath(f) : p;
  };

  return (
    <div className="yq-gallery">
      {rows.map((row) => {
        const cv = cover ? cellValue(db, cover, row) : null;
        const first = Array.isArray(cv) ? cv[0] : null;
        return (
          <div key={row.id} className="yq-card" onClick={() => onOpenDetail(row.id)}>
            <div className={"yq-card-cover " + (view.coverFit === "contain" ? "is-contain" : "")}>
              {first ? (
                <img src={imgSrc(first.path || first.name)} alt="" />
              ) : (
                <div className="yq-card-cover-ph">
                  <Icon name="image" size={22} />
                </div>
              )}
            </div>
            <div className="yq-card-body">
              <div className="yq-card-title">{cellRawText(db, primary, row) || "未命名"}</div>
              {props.map((f) => {
                const v = cellValue(db, f, row);
                if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length))
                  return null;
                return (
                  <div className="yq-card-row" key={f.id}>
                    <span className="yq-card-label">{f.name}</span>
                    <span className="yq-card-val">
                      <CellView app={app} store={store} field={f} row={row} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <button
        className="yq-card is-add"
        onClick={() => store.mutate(() => db.records.push(newRow(db.fields)))}
      >
        <Icon name="plus" size={18} />
      </button>
      {!rows.length && <EmptyState title="暂无记录" desc="点击「新增记录」开始" />}
    </div>
  );
}

/* ------------------------------- 日历 ------------------------------- */

export function Calendar({ app, store, onOpenDetail }: ViewProps) {
  const db = store.db;
  const view = store.view;
  const df = fieldById(db, view.calendarDateField);
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const primary = primaryField(db);
  const colorField = fieldById(db, view.calendarColorField);

  const byDay = useMemo(() => {
    const map = new Map<string, typeof db.records>();
    if (!df) return map;
    for (const r of queryRows(db, { ...view, groupBy: undefined }).flatMap((g) => g.rows)) {
      const v = cellValue(db, df, r);
      if (!v) continue;
      const d = new Date(Number(v));
      if (isNaN(d.getTime())) continue;
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    return map;
  }, [db, view, df]);

  if (!df)
    return <EmptyState title="日历视图需要一个日期字段" desc="请在上方选择日期字段" />;

  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1);
  const startOffset = (first.getDay() + 6) % 7; // 周一开头
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let i = 1; i <= daysInMonth; i++) cells.push(new Date(y, m, i));
  while (cells.length % 7) cells.push(null);

  const today = new Date();
  const isToday = (d: Date) =>
    d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();

  return (
    <div className="yq-cal">
      <div className="yq-cal-head">
        <button className="yq-icon-btn" onClick={() => setCursor(new Date(y, m - 1, 1))}>
          <Icon name="chevron-left" size={16} />
        </button>
        <span className="yq-cal-title">
          {y} 年 {m + 1} 月
        </span>
        <button className="yq-icon-btn" onClick={() => setCursor(new Date(y, m + 1, 1))}>
          <Icon name="chevron-right" size={16} />
        </button>
        <button className="yq-btn yq-btn-ghost" onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}>
          今天
        </button>
      </div>
      <div className="yq-cal-week">
        {["一", "二", "三", "四", "五", "六", "日"].map((w) => (
          <div key={w} className="yq-cal-wd">
            周{w}
          </div>
        ))}
      </div>
      <div className="yq-cal-grid">
        {cells.map((d, i) => {
          const key = d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : "";
          const list = d ? byDay.get(key) || [] : [];
          return (
            <div key={i} className={"yq-cal-cell" + (d ? "" : " is-mute") + (d && isToday(d) ? " is-today" : "")}>
              {d && (
                <>
                  <div className="yq-cal-date">
                    <span className={isToday(d) ? "is-today-num" : ""}>{d.getDate()}</span>
                    <button
                      className="yq-icon-btn yq-cal-add"
                      onClick={() =>
                        store.mutate(() =>
                          db.records.push(newRow(db.fields, { [df.id]: d.getTime() }))
                        )
                      }
                    >
                      <Icon name="plus" size={12} />
                    </button>
                  </div>
                  <div className="yq-cal-items">
                    {list.slice(0, 3).map((r) => {
                      const cf = colorField ? fieldById(db, colorField.id) : undefined;
                      let bg = "#eef1ff";
                      let fg = "#2b4bcc";
                      if (cf) {
                        if (cf.type === "select" || cf.type === "status") {
                          const o = cf.options?.find((o) => o.id === cellValue(db, cf, r));
                          if (o) {
                            bg = colorOf(o.color).bg;
                            fg = colorOf(o.color).fg;
                          }
                        }
                      }
                      return (
                        <div
                          key={r.id}
                          className="yq-cal-chip"
                          style={{ background: bg, color: fg }}
                          onClick={() => onOpenDetail(r.id)}
                        >
                          {cellRawText(db, primary, r) || "未命名"}
                        </div>
                      );
                    })}
                    {list.length > 3 && <div className="yq-cal-more">+{list.length - 3}</div>}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------- 表单 ------------------------------- */

export function FormView({ app, store, onSubmitted }: { app: App; store: TableStore; onSubmitted?: () => void }) {
  const db = store.db;
  const view = store.view;
  const ids = view.formFieldIds?.length ? view.formFieldIds : db.fields.map((f) => f.id);
  const fields = ids.map((id) => fieldById(db, id)).filter(Boolean) as Field[];
  const [vals, setVals] = useState<Record<string, any>>({});
  const [done, setDone] = useState(false);

  const set = (id: string, v: any) => setVals((s) => ({ ...s, [id]: v }));

  const submit = () => {
    store.mutate(() => {
      db.records.push(newRow(db.fields, JSON.parse(JSON.stringify(vals))));
    });
    setVals({});
    setDone(true);
    new Notice("已提交，记录已添加到数据表");
    onSubmitted?.();
    setTimeout(() => setDone(false), 2000);
  };

  return (
    <div className="yq-form-wrap">
      <div className="yq-form-card">
        <h2 className="yq-form-title">{view.formTitle || "信息收集表"}</h2>
        {view.formDesc && <p className="yq-form-desc">{view.formDesc}</p>}
        {fields.map((f) => (
          <div className="yq-form-item" key={f.id}>
            <label className="yq-form-label">
              {f.name}
              {f.isPrimary && <span className="yq-form-req">*</span>}
            </label>
            <FormInput app={app} field={f} value={vals[f.id]} onChange={(v) => set(f.id, v)} />
          </div>
        ))}
        <button className="yq-btn yq-btn-primary is-block" onClick={submit}>
          {done ? "已提交 ✓" : view.formSubmitText || "提交"}
        </button>
      </div>
      <div className="yq-form-side">
        <div className="yq-form-side-title">表单字段</div>
        {db.fields.map((f) => {
          const on = ids.includes(f.id);
          return (
            <div
              key={f.id}
              className="yq-form-side-item"
              onClick={() =>
                store.mutate(() => {
                  const arr = view.formFieldIds?.length ? [...view.formFieldIds] : ids.slice();
                  const i = arr.indexOf(f.id);
                  if (i >= 0) arr.splice(i, 1);
                  else arr.push(f.id);
                  view.formFieldIds = arr;
                })
              }
            >
              <span className={on ? "yq-form-check is-on" : "yq-form-check"}>
                {on && <Icon name="check" size={11} />}
              </span>
              {f.name}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FormInput({
  app,
  field,
  value,
  onChange,
}: {
  app: App;
  field: Field;
  value: any;
  onChange: (v: any) => void;
}) {
  switch (field.type) {
    case "longtext":
      return <textarea className="yq-input is-block" rows={3} value={value || ""} onChange={(e) => onChange(e.target.value)} />;
    case "number":
    case "progress":
      return <input className="yq-input" type="number" value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
    case "date":
      return (
        <input
          className="yq-input"
          type={field.dateFormat === "datetime" ? "datetime-local" : "date"}
          value={value ? new Date(Number(value)).toISOString().slice(0, field.dateFormat === "datetime" ? 16 : 10) : ""}
          onChange={(e) => onChange(e.target.value ? new Date(e.target.value).getTime() : null)}
        />
      );
    case "checkbox":
      return <Checkbox checked={!!value} onChange={onChange} />;
    case "rating":
      return <Stars value={Number(value) || 0} max={field.ratingMax || 5} onPick={onChange} />;
    case "select":
    case "status":
      return (
        <div className="yq-form-opts">
          {(field.options || []).map((o) => (
            <span
              key={o.id}
              className={"yq-form-opt" + (value === o.id ? " is-on" : "")}
              onClick={() => onChange(value === o.id ? null : o.id)}
            >
              <OptionTag option={o} />
            </span>
          ))}
        </div>
      );
    case "multiselect":
      return (
        <div className="yq-form-opts">
          {(field.options || []).map((o) => {
            const arr: string[] = Array.isArray(value) ? value : [];
            const on = arr.includes(o.id);
            return (
              <span
                key={o.id}
                className={"yq-form-opt" + (on ? " is-on" : "")}
                onClick={() => onChange(on ? arr.filter((x) => x !== o.id) : [...arr, o.id])}
              >
                <OptionTag option={o} />
              </span>
            );
          })}
        </div>
      );
    default:
      return <input className="yq-input is-block" value={value || ""} onChange={(e) => onChange(e.target.value)} />;
  }
}
