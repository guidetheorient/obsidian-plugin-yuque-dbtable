import React, { useRef, useState, useEffect, useLayoutEffect } from "react";
import { Select } from "antd";
import {
  FIELD_TYPES,
  Field,
  FieldType,
  OPTION_COLORS,
  PICKABLE_FIELD_TYPES,
  SelectOption,
  TYPE_ICON,
  TYPE_LABEL,
  ViewType,
  colorOf,
} from "../types";
import {
  TableStore,
  defaultView,
  makeField,
  makeOption,
  opsForType,
  filterNeedsValue,
  fieldById,
  uid,
} from "../data";
import { Float, Icon, MenuList } from "./common";
import { FieldInput } from "./FieldInputs";
import { OptionPicker } from "./OptionPicker";

/** 支持「默认值」的字段类型：人员/图片/附件/创建人/创建时间/自动编号/公式不支持 */
const DEFAULTABLE: FieldType[] = [
  "text",
  "longtext",
  "number",
  "select",
  "status",
  "multiselect",
  "date",
  "rating",
  "progress",
  "checkbox",
  "email",
  "phone",
  "link",
];
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

/**
 * 通用下拉：统一用 antd Select（和语雀一致，不用原生 select）。
 * options 支持 `group` 字段做分组标题（语雀「通用格式」那种）。
 */
export function Sel({
  value,
  onChange,
  options,
  width,
  placeholder,
  prefix,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; group?: string }[];
  width?: number;
  placeholder?: string;
  prefix?: React.ReactNode;
}) {
  const grouped: { label: string; options: { value: string; label: string }[] }[] = [];
  for (const o of options) {
    const g = o.group || "";
    let bucket = grouped.find((x) => x.label === g);
    if (!bucket) {
      bucket = { label: g, options: [] };
      grouped.push(bucket);
    }
    bucket.options.push({ value: o.value, label: o.label });
  }
  const data = options.some((o) => o.group)
    ? grouped.map((g) =>
        g.label
          ? { label: g.label, title: g.label, options: g.options }
          : (g.options[0] as any)
      )
    : options.map((o) => ({ value: o.value, label: o.label }));

  return (
    <Select
      className="yq-ant-sel"
      style={width ? { width } : { width: "100%" }}
      value={value === "" ? undefined : value}
      placeholder={placeholder}
      prefix={prefix}
      onChange={(v: any) => onChange(String(v ?? ""))}
      options={data as any}
      popupMatchSelectWidth={false}
      getPopupContainer={(node: any) =>
        (node && node.closest && (node.closest(".yq-float") as HTMLElement)) ||
        (document.body as HTMLElement)
      }
    />
  );
}

/* ------------------------------ 筛选 ------------------------------ */

/** 筛选条件的值输入框：统一走 FieldInput（和单元格同一个控件） */
function CondValue({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
}) {
  if (["select", "status", "multiselect"].includes(field.type))
    return <OptionPicker field={field} value={value} onChange={onChange} />;
  return <FieldInput field={field} value={value} onChange={onChange} variant="filter" />;
}

/** 递归删除某个节点（含分组内的） */
function removeNode(items: FilterCond[], id: string): FilterCond[] {
  return items
    .filter((it) => it.id !== id)
    .map((it) => (it.group ? { ...it, group: removeNode(it.group, id) } : it));
}

/** 把某个规则包成一个条件组（语雀的「创建分组」） */
function wrapNode(items: FilterCond[], id: string): FilterCond[] {
  return items.map((it) => {
    if (it.id === id) {
      if (it.group) return it;
      return {
        id: uid("g_"),
        conn: it.conn || "and",
        group: [{ ...it, conn: "and" }],
      };
    }
    return it.group ? { ...it, group: wrapNode(it.group, id) } : it;
  });
}

export function FilterPanel({ store }: { store: TableStore }) {
  const view = store.view;
  const db = store.db;
  const fields = db.fields.filter((f) => f.type !== "formula");
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);

  const newCond = (): FilterCond => {
    const f = fields[0];
    return {
      id: uid("c_"),
      conn: "and",
      fieldId: f?.id,
      op: f ? opsForType(f.type)[0].op : "",
      value: "",
    };
  };

  const addInto = (arr: FilterCond[]) =>
    store.mutate(() => {
      arr.push(newCond());
    });

  const renderRows = (items: FilterCond[], depth: number) =>
    items.map((it, i) => {
      const first = i === 0;
      const opCell = first ? (
        <div className="yq-fp-op">
          <span className="yq-fp-when">当</span>
        </div>
      ) : (
        <div className="yq-fp-op">
          <Sel
            value={it.conn || "and"}
            width={56}
            onChange={(v) =>
              store.mutate(() => {
                it.conn = v === "or" ? "or" : "and";
              })
            }
            options={[
              { value: "and", label: "与" },
              { value: "or", label: "或" },
            ]}
          />
        </div>
      );

      const moreBtn = (
        <button
          className="yq-fp-more"
          title="更多"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setMenu({ id: it.id, x: r.left - 120, y: r.bottom + 4 });
          }}
        >
          <Icon name="more-horizontal" size={15} />
        </button>
      );

      if (Array.isArray(it.group)) {
        return (
          <div className="yq-fp-row is-group" key={it.id}>
            {opCell}
            <div className="yq-fp-group">
              {renderRows(it.group, depth + 1)}
              <button className="yq-fp-add" onClick={() => addInto(it.group!)}>
                <Icon name="plus" size={13} /> 添加筛选规则
              </button>
            </div>
            <div className="yq-fp-set">{moreBtn}</div>
          </div>
        );
      }

      const f = it.fieldId ? fieldById(db, it.fieldId) : undefined;
      if (!f) return null;
      const ops = opsForType(f.type);
      const isDate = f.type === "date";
      return (
        <div className="yq-fp-row" key={it.id}>
          {opCell}
          <div className="yq-fp-thing">
            <span className="yq-fp-field">
              <Sel
                value={f.id}
                prefix={<Icon name={TYPE_ICON[f.type]} size={14} />}
                onChange={(v) => {
                  const nf = fieldById(db, v);
                  if (!nf) return;
                  store.mutate(() => {
                    it.fieldId = v;
                    it.op = opsForType(nf.type)[0].op;
                    it.value = "";
                  });
                }}
                options={fields.map((x) => ({ value: x.id, label: x.name }))}
              />
            </span>
            <Sel
              value={it.op || ops[0].op}
              width={depth > 0 ? 86 : 110}
              onChange={(v) =>
                store.mutate(() => {
                  it.op = v;
                  it.value = "";
                })
              }
              options={ops.map((o) => ({ value: o.op, label: o.label }))}
            />
            {isDate && (
              <Sel
                value={it.valueKind || "exact"}
                width={110}
                onChange={(v) =>
                  store.mutate(() => {
                    it.valueKind = v;
                  })
                }
                options={[
                  { value: "exact", label: "具体日期" },
                  { value: "relative", label: "相对日期" },
                ]}
              />
            )}
            {filterNeedsValue(it.op || ops[0].op) ? (
              <span className="yq-fp-val">
                <CondValue
                  field={f}
                  value={it.value}
                  onChange={(v) =>
                    store.mutate(() => {
                      it.value = v;
                    })
                  }
                />
              </span>
            ) : (
              <span className="yq-fp-val" />
            )}
          </div>
          <div className="yq-fp-set">{moreBtn}</div>
        </div>
      );
    });

  return (
    <div className="yq-panel yq-panel-filter">
      <div className="yq-panel-body is-filter">
        {!view.filters.length && <div className="yq-fp-tip">还没有筛选条件</div>}
        {renderRows(view.filters, 0)}
        <button className="yq-fp-add" onClick={() => addInto(view.filters)}>
          <Icon name="plus" size={13} /> 添加筛选规则
        </button>
      </div>
      {!!view.filters.length && (
        <>
          <div className="yq-fp-hr" />
          <div className="yq-panel-body">
            <button
              className="yq-fp-del"
              onClick={() =>
                store.mutate(() => {
                  view.filters = [];
                })
              }
            >
              <Icon name="trash-2" size={14} />
              <span>删除筛选</span>
            </button>
          </div>
        </>
      )}
      {menu && (
        <Float x={menu.x} y={menu.y} width={140} onClose={() => setMenu(null)}>
          <div className="yq-menu">
            <button
              className="yq-menu-item"
              onClick={() => {
                const id = menu.id;
                setMenu(null);
                store.mutate(() => {
                  view.filters = wrapNode(view.filters, id);
                });
              }}
            >
              <span className="yq-menu-icon">
                <Icon name="layers" size={13} />
              </span>
              <span className="yq-menu-label">创建分组</span>
            </button>
            <button
              className="yq-menu-item is-danger"
              onClick={() => {
                const id = menu.id;
                setMenu(null);
                store.mutate(() => {
                  view.filters = removeNode(view.filters, id);
                });
              }}
            >
              <span className="yq-menu-icon">
                <Icon name="trash-2" size={13} />
              </span>
              <span className="yq-menu-label">删除规则</span>
            </button>
          </div>
        </Float>
      )}
    </div>
  );
}

export function SortPanel({ store }: { store: TableStore }) {
  const view = store.view;
  const db = store.db;
  const fields = db.fields.filter((f) => f.type !== "formula");
  return (
    <div className="yq-panel">
      <div className="yq-panel-body">
        {!view.sorts.length && <div className="yq-panel-tip">还没有排序规则</div>}
        {view.sorts.map((s, i) => (
          <div className="yq-cond" key={s.id}>
            <span className="yq-cond-index">{i + 1}</span>
            <Sel
              value={s.fieldId}
              width={130}
              onChange={(v) => store.mutate(() => (s.fieldId = v))}
              options={fields.map((x) => ({ value: x.id, label: x.name }))}
            />
            <Sel
              value={s.desc ? "desc" : "asc"}
              width={84}
              onChange={(v) => store.mutate(() => (s.desc = v === "desc"))}
              options={[
                { value: "asc", label: "升序" },
                { value: "desc", label: "降序" },
              ]}
            />
            <button
              className="yq-icon-btn"
              onClick={() => store.mutate(() => view.sorts.splice(view.sorts.indexOf(s), 1))}
            >
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
        <button
          className="yq-add-line"
          onClick={() =>
            store.mutate(() => {
              const f = fields[0];
              if (f) view.sorts.push({ id: uid("s_"), fieldId: f.id, desc: false });
            })
          }
        >
          <Icon name="plus" size={13} /> 添加排序
        </button>
      </div>
      <div className="yq-panel-foot">
        <button
          className="yq-btn yq-btn-text"
          disabled={!view.sorts.length}
          onClick={() => store.mutate(() => (view.sorts = []))}
        >
          清空
        </button>
      </div>
    </div>
  );
}

/* ------------------------------ 分组 ------------------------------ */

export function GroupPanel({ store }: { store: TableStore }) {
  const view = store.view;
  const db = store.db;
  const fields = db.fields.filter((f) => !["image", "attachment", "formula"].includes(f.type));
  const setGroup = (id: string) => store.mutate(() => (view.groupBy = id || undefined));
  return (
    <div className="yq-panel yq-panel-group">
      <div className="yq-panel-body">
        <Sel
          value={view.groupBy || ""}
          onChange={setGroup}
          placeholder="选择一列进行分组"
          options={fields.map((f) => ({ value: f.id, label: f.name }))}
        />
        <div className="yq-group-fieldlist">
          {fields.map((f) => (
            <div
              key={f.id}
              className={"yq-group-field" + (view.groupBy === f.id ? " is-active" : "")}
              onClick={() => setGroup(view.groupBy === f.id ? "" : f.id)}
            >
              <Icon name={TYPE_ICON[f.type]} size={15} />
              <span>{f.name}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --------------------------- 字段配置面板 --------------------------- */


/** 可排序的一行（dnd-kit）：只有拖拽柄能拖动，被拖的行半透明跟随 */
function SortableRow({
  id,
  hidden,
  onToggleVisible,
  onOpenMenu,
  onEdit,
  children,
}: {
  id: string;
  hidden?: boolean;
  onToggleVisible?: () => void;
  onOpenMenu?: (e: React.MouseEvent) => void;
  onEdit?: (e: React.MouseEvent) => void;
  children?: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={"yq-cfg-row" + (isDragging ? " is-dragging" : "") + (hidden ? " is-hidden" : "")}
    >
      <span className="yq-cfg-grip" title="拖拽排序" {...attributes} {...listeners}>
        <Icon name="grip-vertical" size={14} />
      </span>
      {children}
    </div>
  );
}

export function FieldPanel({
  store,
  onEditField,
  onAddField,
}: {
  store: TableStore;
  onEditField: (f: Field, anchor: { x: number; y: number }) => void;
  onAddField: (anchor: { x: number; y: number }) => void;
}) {
  const view = store.view;
  const db = store.db;
  const [menu, setMenu] = useState<{ f: Field; x: number; y: number } | null>(null);
  const ordered = (): Field[] => {
    const map = new Map(db.fields.map((f) => [f.id, f]));
    const ids = view.fieldOrder.length ? view.fieldOrder : db.fields.map((f) => f.id);
    const list = ids.map((id) => map.get(id)).filter(Boolean) as Field[];
    db.fields.forEach((f) => {
      if (!list.includes(f)) list.push(f);
    });
    return list;
  };

  const commitOrder = (idsInOrder: string[]) => {
    store.mutate(() => {
      const map = new Map(db.fields.map((f) => [f.id, f]));
      const list = idsInOrder.map((id) => map.get(id)).filter(Boolean) as Field[];
      db.fields.forEach((f) => {
        if (!list.includes(f)) list.push(f);
      });
      view.fieldOrder = list.map((f) => f.id);
      db.fields = list;
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 3 } })
  );

  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const ids = ordered().map((f) => f.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const next = [...ids];
    next.splice(to, 0, next.splice(from, 1)[0]);
    commitOrder(next);
  };

  const list = ordered();
  return (
    <>
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <SortableContext items={list.map((f) => f.id)} strategy={verticalListSortingStrategy}>
    <div className="yq-cfg">
      {list.map((f) => {
        const visible = !view.hiddenFields.includes(f.id) && !f.hidden;
        return (
          <SortableRow
            key={f.id}
            id={f.id}
            hidden={!visible}
            onOpenMenu={(e) => {
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setMenu({ f, x: r.right + 4, y: r.top - 6 });
            }}
            onEdit={(e) => onEditField(f, { x: e.clientX, y: e.clientY })}
            onToggleVisible={() =>
              store.mutate(() => {
                const i = view.hiddenFields.indexOf(f.id);
                if (i >= 0) view.hiddenFields.splice(i, 1);
                else view.hiddenFields.push(f.id);
              })
            }
          >
            <Icon name={TYPE_ICON[f.type]} size={15} />
            <span className="yq-cfg-name" onClick={(e) => onEditField(f, { x: e.clientX, y: e.clientY })}>
              {f.name}
            </span>
            <button
              className="yq-icon-btn"
              title={visible ? "隐藏该列" : "显示该列"}
              onClick={() =>
                store.mutate(() => {
                  const i = view.hiddenFields.indexOf(f.id);
                  if (i >= 0) view.hiddenFields.splice(i, 1);
                  else view.hiddenFields.push(f.id);
                })
              }
            >
              <Icon name={visible ? "eye" : "eye-off"} size={15} />
            </button>
            <button
              className="yq-icon-btn"
              title="更多"
              onClick={(e) => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setMenu({ f, x: r.right + 4, y: r.top - 6 });
              }}
            >
              <Icon name="more-horizontal" size={15} />
            </button>
          </SortableRow>
        );
      })}
        </div>
      </SortableContext>
    </DndContext>

      {menu && (
        <Float x={menu.x} y={menu.y} width={80} onClose={() => setMenu(null)}>
          <div className="yq-menu">
            <button
              className="yq-menu-item"
              onClick={() => {
                const f = menu.f;
                const p = { x: menu.x, y: menu.y };
                setMenu(null);
                onEditField(f, p);
              }}
            >
              <span className="yq-menu-icon">
                <Icon name="pencil" size={16} />
              </span>
              <span className="yq-menu-label">编辑</span>
            </button>
            <button
              className="yq-menu-item is-danger"
              onClick={() => {
                const f = menu.f;
                setMenu(null);
                store.mutate(() => {
                  db.fields = db.fields.filter((z) => z.id !== f.id);
                  db.records.forEach((r) => delete r.cells[f.id]);
                  view.hiddenFields = view.hiddenFields.filter((x) => x !== f.id);
                  view.fieldOrder = view.fieldOrder.filter((x) => x !== f.id);
                });
              }}
            >
              <span className="yq-menu-icon">
                <Icon name="trash-2" size={16} />
              </span>
              <span className="yq-menu-label">删除</span>
            </button>
          </div>
        </Float>
      )}
    </>
  );
}

export function TypePicker({
  x,
  y,
  onPick,
  onClose,
  withSearch,
  current,
}: {
  x: number;
  y: number;
  onPick: (t: FieldType) => void;
  onClose: () => void;
  withSearch?: boolean;
  current?: FieldType;
}) {
  const [q, setQ] = useState("");
  const match = (t: any) =>
    !q || t.label.toLowerCase().includes(q.toLowerCase()) || t.type.includes(q.toLowerCase());
  const basic = PICKABLE_FIELD_TYPES.filter((t) => t.group === "basic" && match(t));
  const advanced = PICKABLE_FIELD_TYPES.filter((t) => t.group === "advanced" && match(t));

  const item = (t: any) => (
    <button
      key={t.type}
      className={"yq-type-item" + (current === t.type ? " is-current" : "")}
      onClick={() => {
        onPick(t.type);
        onClose();
      }}
    >
      <Icon name={t.icon} size={15} />
      <span className="yq-type-name">{t.label}</span>
      {current === t.type && <Icon name="check" size={14} className="yq-type-check" />}
    </button>
  );

  return (
    <Float x={x} y={y} width={330} onClose={onClose} className="yq-type-picker">
      {withSearch && (
        <div className="yq-opt-search">
          <Icon name="search" size={14} />
          <input autoFocus placeholder="搜索列类型" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )}
      {!!basic.length && (
        <>
          <div className="yq-type-group">基础</div>
          <div className="yq-type-cols">{basic.map(item)}</div>
        </>
      )}
      {!!advanced.length && (
        <>
          <div className="yq-type-group">高级</div>
          <div className="yq-type-cols">{advanced.map(item)}</div>
        </>
      )}
    </Float>
  );
}

/* ---------------------------- 字段编辑 ---------------------------- */

export function FieldEditorPanel({
  store,
  field,
  x,
  y,
  onClose,
  mode = "edit",
  afterId,
  align = "left",
  onCreated,
}: {
  store: TableStore;
  field: Field;
  x: number;
  y: number;
  onClose: () => void;
  mode?: "edit" | "create";
  afterId?: string;
  align?: "left" | "right" | "center";
  onCreated?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Field>(() => JSON.parse(JSON.stringify(field)));
  const [colorFor, setColorFor] = useState<string | null>(null);
  const [colorAnchor, setColorAnchor] = useState<{ x: number; y: number } | null>(null);
  // hover 打开色板、移出延时关闭：需要跨「色块 → 浮层」两个元素，所以用定时器而不是立刻关
  const colorTimer = useRef<any>(null);
  const [typePicker, setTypePicker] = useState<{ x: number; y: number } | null>(null);

  const up = (patch: Partial<Field>) => setDraft((d) => ({ ...d, ...patch }));

  const changeType = (t: FieldType) => {
    const next: Field = { ...draft, type: t };
    if ((t === "select" || t === "multiselect" || t === "status") && !next.options?.length)
      next.options = [makeOption("选项 1", "blue"), makeOption("选项 2", "green")];
    if (t === "rating" && !next.ratingMax) next.ratingMax = 5;
    if (t === "progress" && !next.progressMax) next.progressMax = 100;
    if (t === "date" && !next.dateFormat) next.dateFormat = "ym";
    setDraft(next);
  };

  const save = () => {
    const finalName = draft.name.trim() || "未命名字段";
    if (mode === "create") {
      const f: Field = { ...draft, id: draft.id || makeField(draft.type).id, name: finalName };
      if (["text", "select", "status", "multiselect"].includes(f.type) && !f.width) f.width = 160;
      store.mutate((db) => {
        /* 插入位置：先算 fields 下标，再同步写进每个视图的 fieldOrder。
           显示顺序只看 fieldOrder，之前只 push 到末尾 → 点「向左/向右插入列」都跑到最后一列后面。 */
        let insertAt = db.fields.length;
        let anchorId: string | null = null;
        let beforeAnchor = false;
        if (afterId) {
          if (afterId.startsWith("__before__")) {
            const id = afterId.replace("__before__", "");
            const i = db.fields.findIndex((z) => z.id === id);
            insertAt = Math.max(0, i);
            anchorId = id;
            beforeAnchor = true;
          } else {
            const i = db.fields.findIndex((z) => z.id === afterId);
            insertAt = i < 0 ? db.fields.length : i + 1;
            anchorId = afterId;
            beforeAnchor = false;
          }
        }
        db.fields.splice(insertAt, 0, f);
        db.views.forEach((v) => {
          if (!Array.isArray(v.fieldOrder)) v.fieldOrder = db.fields.filter((z) => z.id !== f.id).map((z) => z.id);
          if (v.fieldOrder.includes(f.id)) return;
          const j = anchorId ? v.fieldOrder.indexOf(anchorId) : -1;
          if (j >= 0) v.fieldOrder.splice(beforeAnchor ? j : j + 1, 0, f.id);
          else v.fieldOrder.push(f.id);
        });
      });
      if (onCreated) onCreated(f.id);
      else onClose();
      return;
    }
    store.mutate(() => {
      const i = store.db.fields.findIndex((z) => z.id === draft.id);
      if (i < 0) return;
      const prevType = store.db.fields[i].type;
      store.db.fields[i] = { ...draft, name: finalName };
      if (prevType !== draft.type) {
        store.db.records.forEach((r) => {
          if (draft.type !== "select" && draft.type !== "multiselect" && draft.type !== "status")
            delete r.cells[draft.id];
        });
      }
    });
    onClose();
  };

  const optTypes = ["select", "multiselect", "status"].includes(draft.type);

  return (
    <Float x={x} y={y} width={330} onClose={onClose} className="yq-field-editor" align={align}>
      <div className="yq-fe-body">
        <label className="yq-label">数据表列名</label>
        <input
          className="yq-input is-block"
          value={draft.name}
          autoFocus
          onChange={(e) => up({ name: e.target.value })}
        />

        <label className="yq-label">
          列类型
          <span className="yq-label-sub">
            <Icon name="help-circle" size={13} />
          </span>
        </label>
        <button
          className="yq-type-row"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            // 语雀是右侧级联：类型九宫格贴在本面板右边、与本行顶部对齐，且本面板保留；
            // 右边放不下就翻到面板左侧，永远不飞到屏幕中央、也不压在面板上
            const W = 330;
            const panelRect = (e.currentTarget as HTMLElement)
              .closest(".yq-float")!
              .getBoundingClientRect();
            let px = Math.round(panelRect.right) + 6;
            if (px + W > window.innerWidth - 8) px = Math.max(8, Math.round(panelRect.left) - W - 6);
            setTypePicker({ x: px, y: Math.round(r.top) });
          }}
        >
          <Icon name={TYPE_ICON[draft.type]} size={14} />
          <span>{TYPE_LABEL[draft.type] || draft.type}</span>
          <Icon name="chevron-right" size={14} className="yq-type-arrow" />
        </button>

        {optTypes && (
          <>
            <div className="yq-label-row">
              <label className="yq-label">选项设置</label>
              <label className="yq-color-toggle">
                <input
                  type="checkbox"
                  checked={!!draft.autoColor}
                  onChange={(e) => {
                    const on = e.target.checked;
                    if (on) {
                      // 勾选「颜色」= 自动配色：只给「还没有颜色」的选项补色，
                      // 已经选过颜色的绝不覆盖（用户 m08751）
                      up({
                        autoColor: true,
                        options: (draft.options || []).map((o, i) =>
                          o.color
                            ? o
                            : { ...o, color: OPTION_COLORS[i % OPTION_COLORS.length].key }
                        ),
                      });
                    } else {
                      // 取消勾选只关掉「自动」，颜色原样保留
                      up({ autoColor: false });
                    }
                  }}
                />
                颜色
              </label>
            </div>
            <div className="yq-opt-edit-list">
              {(draft.options || []).map((o, oi) => (
                <div className="yq-opt-edit" key={o.id}>
                  {!draft.autoColor && (
                    <span
                      className="yq-opt-dot is-big"
                      style={{
                        background: colorOf(o.color).bg,
                        boxShadow: "inset 0 0 0 1px " + colorOf(o.color).fg + "26",
                      }}
                      onMouseEnter={(e) => {
                        if (colorTimer.current) clearTimeout(colorTimer.current);
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        setColorFor(o.id);
                        setColorAnchor({ x: Math.round(r.left), y: Math.round(r.bottom) + 4 });
                      }}
                      onMouseLeave={() => {
                        colorTimer.current = setTimeout(() => setColorFor(null), 180);
                      }}
                    />
                  )}
                  <input
                    className="yq-input"
                    value={o.name}
                    onChange={(e) =>
                      up({
                        options: (draft.options || []).map((z) =>
                          z.id === o.id ? { ...z, name: e.target.value } : z
                        ),
                      })
                    }
                  />
                  <button
                    className="yq-icon-btn"
                    onClick={() => up({ options: (draft.options || []).filter((z) => z.id !== o.id) })}
                  >
                    <Icon name="x" size={13} />
                  </button>
                </div>
              ))}
              <button
                className="yq-add-line"
                onClick={() =>
                  up({
                    options: [
                      ...(draft.options || []),
                      {
                        ...makeOption(`选项 ${(draft.options?.length || 0) + 1}`),
                        // 自动配色模式下，新选项取「调色板里还没被用过」的第一个颜色
                        ...(draft.autoColor
                          ? {
                              color: (() => {
                                const used = new Set((draft.options || []).map((z) => z.color));
                                const free = OPTION_COLORS.find((c) => !used.has(c.key));
                                return (free || OPTION_COLORS[(draft.options?.length || 0) % OPTION_COLORS.length]).key;
                              })(),
                            }
                          : {}),
                      },
                    ],
                  })
                }
              >
                <Icon name="plus" size={13} /> 添加选项
              </button>
            </div>
          </>
        )}

        {draft.type === "number" && (
          <>
            <label className="yq-label">数字格式</label>
            <Sel
              value={draft.numberFormat || "plain"}
              onChange={(v) => up({ numberFormat: v as any })}
              options={[
                { value: "plain", label: "数字", group: "通用格式" },
                { value: "thousand", label: "带千分分隔符的数字", group: "通用格式" },
                { value: "percent", label: "百分比", group: "通用格式" },
              ]}
            />
          </>
        )}
        {draft.type === "date" && (
          <>
            <label className="yq-label">日期格式</label>
            <Sel
              value={draft.dateFormat || "ym"}
              onChange={(v) => up({ dateFormat: v as any })}
              options={[
                { value: "ym", label: "年/月" },
                { value: "date", label: "年/月/日" },
                { value: "datetime", label: "年/月/日 时:分" },
              ]}
            />
          </>
        )}
        {draft.type === "rating" && (
          <>
            <label className="yq-label">最大分值</label>
            <Sel
              value={String(draft.ratingMax || 5)}
              onChange={(v) => up({ ratingMax: Number(v) })}
              options={[3, 5, 10].map((n) => ({ value: String(n), label: String(n) }))}
            />
          </>
        )}
        {draft.type === "progress" && (
          <>
            <label className="yq-label">进度上限</label>
            <input
              className="yq-input"
              type="number"
              value={draft.progressMax || 100}
              onChange={(e) => up({ progressMax: Number(e.target.value) || 100 })}
            />
          </>
        )}
        {DEFAULTABLE.includes(draft.type) && (
          <>
            <label className="yq-label">默认值</label>
            <FieldInput
              field={draft}
              value={draft.defaultValue}
              variant="default"
              onChange={(v) => up({ defaultValue: v })}
            />
          </>
        )}
      </div>

      <div className="yq-fe-foot">
        <button className="yq-btn" onClick={onClose}>
          取消
        </button>
        <button className="yq-btn yq-btn-primary" onClick={save}>
          确定
        </button>
      </div>

      {colorFor && colorAnchor && (
        <Float x={colorAnchor.x} y={colorAnchor.y} width={138} onClose={() => setColorFor(null)}>
          <div
            className="yq-color-wrap"
            onMouseEnter={() => {
              if (colorTimer.current) clearTimeout(colorTimer.current);
            }}
            onMouseLeave={() => {
              colorTimer.current = setTimeout(() => setColorFor(null), 180);
            }}
          >
            <div className="yq-color-grid">
              {OPTION_COLORS.map((c) => {
                const cur = (draft.options || []).find((z) => z.id === colorFor);
                const sel = cur?.color === c.key;
                // 语雀：外层 24×24 命中区（透明），内层 18×18 圆角色块，选中时 12×12 对勾
                return (
                  <span
                    key={c.key}
                    className="yq-color-cell"
                    title={c.label}
                    onClick={() => {
                      up({
                        options: (draft.options || []).map((z) =>
                          z.id === colorFor ? { ...z, color: c.key } : z
                        ),
                      });
                      setColorFor(null);
                    }}
                  >
                    <span className="yq-color-swatch" style={{ background: c.bg }}>
                      {sel ? (
                        <svg
                          className="yq-color-check"
                          viewBox="3.5 5.59 17.5 13.41"
                          width={12}
                          height={12}
                          fill="#262626"
                        >
                          <path
                            d="M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z"
                            fill="#262626"
                          />
                        </svg>
                      ) : null}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        </Float>
      )}

      {typePicker && (
        <TypePicker
          x={typePicker.x}
          y={typePicker.y}
          current={draft.type}
          withSearch
          onClose={() => setTypePicker(null)}
          onPick={(t) => changeType(t)}
        />
      )}
    </Float>
  );
}

/* ---------------------------- 视图菜单 ---------------------------- */

export function ViewMenu({
  store,
  x,
  y,
  onClose,
  onRename,
}: {
  store: TableStore;
  x: number;
  y: number;
  onClose: () => void;
  onRename: () => void;
}) {
  const db = store.db;
  const view = store.view;
  const newView = (type: ViewType, name: string) => {
    store.mutate(() => {
      const v = defaultView(name, type);
      v.fieldOrder = db.fields.map((f) => f.id);
      if (type === "kanban") {
        const f = db.fields.find((z) => z.type === "select" || z.type === "status");
        v.kanbanField = f?.id;
        v.groupBy = f?.id;
        v.rowHeight = "medium";
      }
      if (type === "gallery") {
        const f = db.fields.find((z) => z.type === "image");
        v.coverField = f?.id;
        v.coverFit = "cover";
      }
      if (type === "calendar") {
        const f = db.fields.find((z) => z.type === "date");
        v.calendarDateField = f?.id;
      }
      if (type === "form") v.formFieldIds = db.fields.map((f) => f.id);
      db.views.push(v);
      db.activeViewId = v.id;
    });
    onClose();
  };

  return (
    <Float x={x} y={y} width={236} onClose={onClose} className="yq-view-menu">
      <div className="yq-vm-list">
        {db.views.map((v) => (
          <div
            key={v.id}
            className={"yq-vm-item" + (v.id === view.id ? " is-active" : "")}
            onClick={() => {
              store.mutate(() => (db.activeViewId = v.id));
              onClose();
            }}
          >
            <Icon name={viewIcon(v.type)} size={14} />
            <span className="yq-vm-name">{v.name}</span>
            {v.id === view.id && <Icon name="check" size={13} />}
          </div>
        ))}
      </div>
      <div className="yq-menu-divider" />
      <MenuList
        items={[
          { label: "重命名视图", icon: "pencil", onClick: onRename },
          {
            label: "复制视图",
            icon: "copy",
            onClick: () => {
              store.mutate(() => {
                const copy = JSON.parse(JSON.stringify(view));
                copy.id = uid("v_");
                copy.name = view.name + " 副本";
                db.views.push(copy);
                db.activeViewId = copy.id;
              });
              onClose();
            },
          },
          {
            label: "删除视图",
            icon: "trash-2",
            danger: true,
            disabled: db.views.length <= 1,
            onClick: () => {
              store.mutate(() => {
                const i = db.views.findIndex((v) => v.id === view.id);
                db.views.splice(i, 1);
                db.activeViewId = db.views[0].id;
              });
              onClose();
            },
          },
        ]}
      />
    </Float>
  );
}

const VIEW_KINDS: { type: ViewType; name: string; desc: string; color: string }[] = [
  { type: "grid", name: "表格视图", desc: "规范化存储和展示数据", color: "#29ad76" },
  { type: "kanban", name: "看板视图", desc: "任务流转一目了然", color: "#1f9fc4" },
  { type: "gallery", name: "画册视图", desc: "适合展示图片类数据", color: "#3370ff" },
  { type: "calendar", name: "日历视图", desc: "轻松搞定日程安排", color: "#8b5cf6" },
  { type: "form", name: "表单视图", desc: "像问卷一样收集信息", color: "#f59e0b" },
];

export function NewViewMenu({
  store,
  x,
  y,
  onClose,
}: {
  store: TableStore;
  x: number;
  y: number;
  onClose: () => void;
}) {
  const db = store.db;
  const create = (type: ViewType, name: string) => {
    store.mutate(() => {
      const v = defaultView(name, type);
      v.fieldOrder = db.fields.map((f) => f.id);
      if (type === "kanban") {
        const f = db.fields.find((z) => z.type === "select" || z.type === "status");
        v.kanbanField = f?.id;
        v.groupBy = f?.id;
        v.rowHeight = "medium";
      }
      if (type === "gallery") {
        const f = db.fields.find((z) => z.type === "image");
        v.coverField = f?.id;
        v.coverFit = "cover";
      }
      if (type === "calendar") {
        const f = db.fields.find((z) => z.type === "date");
        v.calendarDateField = f?.id;
      }
      if (type === "form") v.formFieldIds = db.fields.map((f) => f.id);
      db.views.push(v);
      db.activeViewId = v.id;
    });
    onClose();
  };

  return (
    <Float x={x} y={y} width={302} onClose={onClose} className="yq-newview-menu">
      {VIEW_KINDS.map((k) => (
        <button key={k.type} className="yq-nv-item" onClick={() => create(k.type, k.name)}>
          <span className="yq-nv-ico" style={{ color: k.color }}>
            <Icon name={viewIcon(k.type)} size={18} />
          </span>
          <span className="yq-nv-text">
            <span className="yq-nv-name">{k.name}</span>
            <span className="yq-nv-desc">{k.desc}</span>
          </span>
        </button>
      ))}
    </Float>
  );
}

export function viewIcon(t: ViewType) {
  switch (t) {
    case "kanban":
      return "columns-3";
    case "gallery":
      return "layout-grid";
    case "calendar":
      return "calendar";
    case "form":
      return "clipboard-list";
    default:
      return "table";
  }
}
