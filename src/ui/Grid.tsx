import { App, Menu } from "obsidian";
import React, { useEffect, useRef, useState } from "react";
import { Field, ROW_HEIGHTS, TEXT_COLORS, TYPE_ICON, ViewCfg, colorOf } from "../types";
import {
  TableStore,
  cellValue,
  cellRawText,
  cellHasError,
  fieldById,
  isEmptyValue,
  makeField,
  newRow,
  primaryField,
  queryRows,
  visibleFields,
} from "../data";
import { CellEditor, CellView } from "./Cells";
import { Checkbox, Confirm, Float, Icon, MenuList, ThinPlus, useMenuState } from "./common";
import { FieldEditorPanel } from "./Panels";
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ClusterOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FilterOutlined,
  ExpandAltOutlined,
} from "@ant-design/icons";
import { TextColorIcon } from "./TextColorIcon";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

/** 行拖拽：dnd-kit（AGENTS §6）。tr 由这里出，拖拽柄（六点）很深，用 Context 把 listeners 传下去 */
const RowHandleCtx = React.createContext<Record<string, any> | null>(null);
/* 被拖行「跟随指针」的纵向位移：由 onDragMove 的 e.delta 写入。
   不能直接用 useSortable 给的 transform —— 跨分组时它在别的 SortableContext 里算，
   会把行翻译到错误的坐标（表现为「拖着拖着行就不见了」）。 */
const RowDeltaCtx = React.createContext(0);

function SortableRow({
  id,
  className,
  children,
  ...rest
}: {
  id: string;
  className?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLTableRowElement>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const liveDelta = React.useContext(RowDeltaCtx);
  const style: React.CSSProperties = {
    /* 与语雀一致：拖动中的行就是原行本身，跟着指针走（样式天然保留），源位置空出来。
       位移用我们自己记的 delta，不使用 useSortable 的 transform（跨分组会算错坐标）。 */
    transform: isDragging ? `translate3d(0px, ${liveDelta}px, 0px)` : CSS.Transform.toString(transform),
    transition: transition || undefined,
    zIndex: isDragging ? 120 : undefined,
    position: "relative",
  };
  return (
    <RowHandleCtx.Provider value={{ ...attributes, ...listeners }}>
      <tr
        {...rest}
        ref={setNodeRef}
        data-rid={id}
        style={style}
        className={(className || "") + (isDragging ? " is-dragging" : "")}
      >
        {children}
      </tr>
    </RowHandleCtx.Provider>
  );
}

/** 行内的六点拖拽柄 */
function RowGrip({ title }: { title: string }) {
  const handle = React.useContext(RowHandleCtx);
  return (
    <span className="yq-g-slot is-hoverable yq-g-grip" title={title} {...(handle || {})}>
      <Icon name="grip-vertical" size={16} />
    </span>
  );
}


interface GridProps {
  app: App;
  store: TableStore;
  onOpenDetail: (rowId: string) => void;
}

type EditState = { rowId: string; fieldId: string; seed?: string } | null;

/** 表头单元格：用 dnd-kit 做列拖动换位（AGENTS §6：拖拽一律走 dnd-kit） */
function SortableTh({
  f,
  fi,
  isSel,
  isOrigin,
  onSelect,
  onMenu,
  onCaret,
  onResizeStart,
}: {
  f: Field;
  fi: number;
  isSel: boolean;
  isOrigin?: boolean;
  onSelect: () => void;
  onMenu: (e: React.MouseEvent) => void;
  onCaret: (e: React.MouseEvent) => void;
  onResizeStart: (e: React.MouseEvent, f: Field) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({ id: f.id });
  return (
    <th
      ref={setNodeRef}
      data-fid={f.id}
      className={
        "yq-th" +
        (["number", "progress"].includes(f.type) ? " is-num" : "") +
        (fi === 0 ? " is-frozen" : "") +
        (isSel ? " is-sel" : "") +
        (isOrigin ? " is-col-origin" : "") +
        (isDragging ? " is-dragging" : "")
      }
      onClick={onSelect}
      onContextMenu={onMenu}
    >
      <span className="yq-th-inner" {...attributes} {...listeners}>
        <Icon name={TYPE_ICON[f.type]} size={13} className="yq-th-ico" />
        <span className="yq-th-name">{f.name}</span>
      </span>
      <button
        className="yq-th-caret"
        title="列菜单"
        onClick={(e) => {
          e.stopPropagation();
          onCaret(e);
        }}
      >
        <span className="yq-th-caret-tri" />
      </button>
      <span className="yq-col-resize" onMouseDown={(e) => onResizeStart(e, f)} />
    </th>
  );
}

export function Grid({ app, store, onOpenDetail }: GridProps) {
  const db = store.db;
  const view = store.view;
  const fields = visibleFields(db, view);
  const groups = queryRows(db, view);
  /** 行拖拽排序：分组视图顺序由分组派生，禁用拖动；有排序时拖动会切换成手动顺序 */
  const dragDisabled = false;
  /* 列拖动换位：dnd-kit（水平排序），落盘到 view.fieldOrder；第 1 列永远是冻结列，所以拖到最前即自动成为固定列 */
  const colSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  /** 拖动时：① 跟随鼠标的「整列淡蓝幽灵」（含表头）② 最终落位的 2px 蓝线；其他列完全不动 */
  const [colGhost, setColGhost] = useState<{ left: number; width: number; height: number; label: string; icon: string } | null>(null);
  const [colLine, setColLine] = useState<{ left: number; height: number } | null>(null);
  /** 被拖列的原位置：保留淡青底色（语雀做法，rgba(94,211,217,.12)） */
  const [colDragId, setColDragId] = useState<string | null>(null);
  const ghostBase = useRef<{ left: number; width: number; height: number; top: number } | null>(null);
  const measureBase = (fid: string | null) => {
    if (!fid) return null;
    const sc = scrollRef.current;
    if (!sc) return null;
    const th = sc.querySelector(`.yq-table th[data-fid="${fid}"]`) as HTMLElement | null;
    const table = sc.querySelector(".yq-table") as HTMLElement | null;
    if (!th || !table) return null;
    const r = th.getBoundingClientRect();
    const s = sc.getBoundingClientRect();
    const t = table.getBoundingClientRect();
    return {
      left: r.left - s.left + sc.scrollLeft,
      width: r.width,
      height: t.height,
      top: t.top - s.top + sc.scrollTop,
    };
  };
  /** 落位线：往右拖落在目标列右缘，往左拖落在目标列左缘 */
  const measureLine = (fid: string, dir: number) => {
    const b = measureBase(fid);
    if (!b) return null;
    return { left: dir > 0 ? b.left + b.width : b.left, height: b.height };
  };
  const onColDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    setColGhost(null);
    setColLine(null);
    setColDragId(null);
    ghostBase.current = null;
    if (!over || active.id === over.id) return;
    const ids = fields.map((f) => f.id);
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    const next = arrayMove(ids, from, to);
    store.update((d) => {
      const v = d.views.find((x) => x.id === view.id);
      if (!v) return;
      const base = v.fieldOrder && v.fieldOrder.length ? v.fieldOrder : d.fields.map((f) => f.id);
      const rest = base.filter((id) => next.indexOf(id) < 0);
      v.fieldOrder = next.concat(rest);
    });
  };
  const [dragHint, setDragHint] = useState<string | null>(null);
  /** 行拖拽：dnd-kit 垂直排序，每个分组一个 SortableContext；只对被拖行做视觉变化 */
  const rowSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const clearRowDrag = () => {
    setDragId(null);
    setRowLine(null);
    setRowDelta(0);
    rowBase.current = null;
  };
  const onRowDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over) {
      clearRowDrag();
      return;
    }
    const from = String(active.id);
    const to = String(over.id);
    /* 落位线画在 over 的上沿还是下沿，由指针在 over 上半/下半决定（与语雀一致）。
       这里按「松手瞬间」重新算一次，不能沿用 rowLine（over 可能刚变过，它是上一帧的）。 */
    let before = false;
    const overTr = document.querySelector(`tr.yq-row[data-rid="${to}"]`) as HTMLElement | null;
    if (overTr) {
      const r = overTr.getBoundingClientRect();
      const act = e.activatorEvent as PointerEvent | undefined;
      const pointerY = (act ? act.clientY : r.top) + (e.delta?.y || 0);
      before = pointerY < r.top + r.height / 2;
    } else if (rowLine && rowLine.overId === to) {
      before = rowLine.before;
    }
    if (from !== to) moveRow(from, to, before);
    /* mutate 之后必须再触发一次渲染，否则 dnd-kit 的 transform 复位而顺序没刷新（表现为「松手回到原位」） */
    clearRowDrag();
    bump((n) => n + 1);
  };
  const moveRow = (from: string, to: string, before: boolean) => {
    if (from === to) return;
    const hadSort = !!(view.sorts && view.sorts.length);
    const srcGroup = groups.find((gr) => gr.rows.some((r) => r.id === from));
    const targetGroup = groups.find((gr) => gr.rows.some((r) => r.id === to));
    const gf = view.groupBy ? fieldById(db, view.groupBy) : null;
    store.mutate((d) => {
      const dispIds = groups.flatMap((gr) => gr.rows.map((r) => r.id));
      if (dispIds.indexOf(from) < 0 || dispIds.indexOf(to) < 0) return;
      /* 落位语义跟落位线一致：线在 over 上沿 = 插到它前面，下沿 = 插到它后面。
         先摘掉自己再按目标下标插入，避免「拖到自己后面一行」时位置算错。 */
      const rest = dispIds.filter((x) => x !== from);
      const at = rest.indexOf(to);
      if (at < 0) return;
      rest.splice(before ? at : at + 1, 0, from);
      const byId = new Map(d.records.map((r) => [r.id, r] as const));
      const moved = byId.get(from);
      if (!moved) return;
      const sameGroup = !!srcGroup && !!targetGroup && srcGroup.key === targetGroup.key;
      if (gf && targetGroup && !sameGroup) {
        if (gf.type === "select" || gf.type === "status" || gf.type === "multiselect") {
          if (targetGroup.optionId) moved.cells[gf.id] = targetGroup.optionId;
          else delete moved.cells[gf.id];
        } else if (gf.type === "text" || gf.type === "longtext") {
          if (targetGroup.key && targetGroup.key !== "__empty") moved.cells[gf.id] = targetGroup.label;
          else delete moved.cells[gf.id];
        } else if (gf.type === "date" || gf.type === "createdTime" || gf.type === "modifiedTime") {
          /* 日期分组：组 key 是 y-m-d，直接把该行日期改成目标组那一天 */
          if (targetGroup.key === "__empty") delete moved.cells[gf.id];
          else {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetGroup.key);
            if (m) moved.cells[gf.id] = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0).getTime();
          }
        } else if (gf.type === "checkbox") {
          moved.cells[gf.id] = targetGroup.key === "true";
        }
      }
      const restRecs = d.records.filter((r) => !rest.includes(r.id));
      d.records = rest.map((id) => byId.get(id)!).concat(restRecs);
      if (hadSort) {
        const v = d.views.find((z) => z.id === view.id) || d.views[0];
        if (v) v.sorts = [];
      }
    });
    if (hadSort) {
      setDragHint("已切换为手动顺序（原排序已清除）");
      setTimeout(() => setDragHint(null), 3200);
    }
  };
  const [dragId, setDragId] = useState<string | null>(null);
  /** 行拖动落位线（语雀 `.ne-ui-table-row-moving-line`：2px 实线，宽度=行宽） */
  const [rowLine, setRowLine] = useState<{ top: number; left: number; width: number; overId: string; before: boolean } | null>(null);
  /** 被拖行跟随指针的纵向位移（px） */
  const [rowDelta, setRowDelta] = useState(0);
  const rowBase = React.useRef<{ left: number; top: number; width: number } | null>(null);
  /** 行拖动落盘后强制刷新一次（mutate 只改数据，dnd-kit 复位后需要一次渲染才对上顺序） */
  const [, bump] = useState(0);
  /** C06：折叠状态持久化在 view.collapsedGroups（不是内存），重开插件仍在 */
  const collapsedGroups = new Set<string>(view.collapsedGroups || []);
  const toggleGroup = (key: string) => {
    store.update((d) => {
      const v = d.views.find((z) => z.id === view.id) || d.views[0];
      const set = new Set<string>(v.collapsedGroups || []);
      if (set.has(key)) set.delete(key);
      else set.add(key);
      v.collapsedGroups = [...set];
    });
  };
  const [editing, setEditing] = useState<EditState>(null);
  /** 当前选中的单元格（蓝环 + 右下蓝点）；语雀单击任何格都只到这一步 */
  const [focusCell, setFocusCell] = useState<EditState>(null);
  /** D06：Shift 点选/Shift+方向键时的锚点；为空表示只有单格选区 */
  const [rangeAnchor, setRangeAnchor] = useState<EditState>(null);
  /** H01 文本颜色面板：{ field, x, y }，面板贴列头左下 */
  const [textColorFor, setTextColorFor] = useState<{ field: Field; x: number; y: number } | null>(null);
  /** 整列选中（左键点表头）：只记字段 id，渲染时给该列其余行铺淡青底 */
  const [colSel, setColSel] = useState<string | null>(null);
  // 编辑态的「最新值」镜像，供 blur 提交时判断是否已被新的编辑目标取代
  const editingRef = useRef<EditState>(null);
  editingRef.current = editing;
  const [expanded, setExpanded] = useState<EditState>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editField, setEditField] = useState<{ f: Field; x: number; y: number } | null>(null);
  const [newField, setNewField] = useState<{
    x: number;
    y: number;
    afterId?: string;
    align?: "left" | "right";
  } | null>(null);

  /** 新建列面板：贴着触发点下缘；右边放不下就右对齐到触发点，永远不进屏幕中央 */
  const openNewField = (r: DOMRect, afterId?: string) => {
    const W = 330;
    const overflow = r.left + W > window.innerWidth - 8;
    setNewField({
      x: overflow ? Math.round(r.right) : Math.round(r.left),
      y: Math.round(r.bottom) + 4,
      afterId,
      align: overflow ? "right" : "left",
    });
  };
  const { menu, open: openMenu, close: closeMenu } = useMenuState<{ rowId?: string; fieldId?: string }>();
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const el = bodyRef.current;
    if (el) el.focus();
  }, [menu]);

  const allRows = groups.flatMap((g) => g.rows);
  // 高亮重复值：该列出现 >1 次的值集合（仅对开启开关的列计算）
  // 高亮重复值：该列出现 >1 次的值集合（仅对开启开关的列计算）
  const dupSets: Record<string, Set<string>> = {};
  for (const f of fields) {
    if (!f.dupHighlight) continue;
    const cnt = new Map<string, number>();
    for (const r2 of allRows) {
      const t = cellRawText(db, f, r2);
      if (!t) continue;
      cnt.set(t, (cnt.get(t) || 0) + 1);
    }
    dupSets[f.id] = new Set([...cnt.entries()].filter(([, n]) => n > 1).map(([k]) => k));
  }



  /* ---------------- D06 区域选择 / D08 复制粘贴 ---------------- */

  /** 选区矩形（行列序号，闭区间）。rangeAnchor 为空时就是单格。 */
  const selectionRect = () => {
    if (!focusCell) return null;
    const cols = fields.length;
    const idx = (c: EditState) => {
      if (!c) return -1;
      const r = allRows.findIndex((x) => x.id === c.rowId);
      const f = fields.findIndex((x) => x.id === c.fieldId);
      return r < 0 || f < 0 ? -1 : r * cols + f;
    };
    const a = idx(focusCell);
    const b = rangeAnchor ? idx(rangeAnchor) : a;
    if (a < 0 || b < 0) return null;
    const ra = Math.floor(a / cols);
    const ca = a % cols;
    const rb = Math.floor(b / cols);
    const cb = b % cols;
    return {
      r0: Math.min(ra, rb),
      r1: Math.max(ra, rb),
      c0: Math.min(ca, cb),
      c1: Math.max(ca, cb),
    };
  };

  /** 供渲染用：这一格是否在选区内（单格时只有自己） */
  const inSelection = (ri: number, ci: number) => {
    const rect = selectionRect();
    if (!rect) return false;
    return ri >= rect.r0 && ri <= rect.r1 && ci >= rect.c0 && ci <= rect.c1;
  };

  /** 选区是否跨了多个格子：只有多格才铺浅蓝底，单格选中只留 2px 蓝环（对齐语雀） */
  const selRect = selectionRect();
  const multiSel = !!selRect && (selRect.r1 - selRect.r0 + 1) * (selRect.c1 - selRect.c0 + 1) > 1;
  /** 单格选中时整行淡青底（语雀行为），多格选区不铺行底 */
  const rowTintRow = selRect && !multiSel && !colSel ? selRect.r0 : -1;
  /* ---------------- D07 下拉填充 ---------------- */

  /** 拖拽填充：记录手指当前所在的单元格（可上/下/左/右，四个方向都支持） */
  type FillEdge = { row: number; col: number };
  const [fillTo, setFillTo] = useState<FillEdge | null>(null);

  const mod = (n: number, m: number) => ((n % m) + m) % m;

  /** 按源区域（src）的模式填到 rect 内、src 之外的格子 */
  const applyFill = (
    src: { r0: number; r1: number; c0: number; c1: number },
    rect: { r0: number; r1: number; c0: number; c1: number }
  ) => {
    const srcH = src.r1 - src.r0 + 1;
    const srcW = src.c1 - src.c0 + 1;
    store.mutate((db) => {
      for (let r = rect.r0; r <= rect.r1; r++) {
        for (let c = rect.c0; c <= rect.c1; c++) {
          const inSrc = r >= src.r0 && r <= src.r1 && c >= src.c0 && c <= src.c1;
          if (inSrc) continue;
          const row = allRows[r];
          const f = fields[c];
          if (!row || !f || readOnlyField(f)) continue;
          const rec = db.records.find((x) => x.id === row.id);
          if (!rec) continue;

          // 行/列都按「沿拖拽方向从近端继续循环」映射回源格
          const sr =
            r < src.r0
              ? src.r1 - mod(src.r0 - r - 1, srcH)
              : r > src.r1
              ? src.r0 + mod(r - src.r1 - 1, srcH)
              : src.r0 + mod(r - src.r0, srcH);
          const sc =
            c < src.c0
              ? src.c1 - mod(src.c0 - c - 1, srcW)
              : c > src.c1
              ? src.c0 + mod(c - src.c1 - 1, srcW)
              : src.c0 + mod(c - src.c0, srcW);

          const srow = allRows[sr];
          const sf = fields[sc];
          let v: any = srow && sf ? srow.cells[sf.id] : undefined;

          // 纵向拖数字且源区 ≥2 行：按等差继续（1,2 → 3,4；向上则 0,-1）
          if (f.type === "number" && srcH >= 2 && (r < src.r0 || r > src.r1) && c >= src.c0 && c <= src.c1) {
            const a = Number(allRows[src.r0]?.cells[f.id]);
            const b = Number(allRows[src.r0 + 1]?.cells[f.id]);
            if (Number.isFinite(a) && Number.isFinite(b)) v = a + (b - a) * (r - src.r0);
          }
          if (v === undefined) delete rec.cells[f.id];
          else rec.cells[f.id] = Array.isArray(v) ? [...v] : v;
          rec.updatedAt = Date.now();
        }
      }
    });
  };

  /** 拖拽时的预览矩形（源选区 ∪ 手指所在格），四个方向都成立 */
  const fillRect =
    fillTo && selRect
      ? {
          r0: Math.min(selRect.r0, fillTo.row),
          r1: Math.max(selRect.r1, fillTo.row),
          c0: Math.min(selRect.c0, fillTo.col),
          c1: Math.max(selRect.c1, fillTo.col),
        }
      : null;
  const fillPrev = (ri: number, ci: number) => {
    if (!fillRect) return false;
    const inRect = ri >= fillRect.r0 && ri <= fillRect.r1 && ci >= fillRect.c0 && ci <= fillRect.c1;
    const inSrc = !!selRect && ri >= selRect.r0 && ri <= selRect.r1 && ci >= selRect.c0 && ci <= selRect.c1;
    return inRect && !inSrc;
  };
  /** 手柄画在哪一格：拖拽中画在手指所在格，否则画在选区右下角 */
  const handleAt = (ri: number, ci: number) => {
    if (fillTo) return ri === fillTo.row && ci === fillTo.col;
    if (multiSel && selRect) return ri === selRect.r1 && ci === selRect.c1;
    return !!focusCell && focusCell.rowId === allRows[ri]?.id && focusCell.fieldId === fields[ci]?.id;
  };

  /** 按住小方块开始拖拽填充（上/下/左/右都行） */
  const startFill = (e: React.MouseEvent) => {
    const src = selectionRect();
    if (!src) return;
    e.preventDefault();
    e.stopPropagation();
    const onMove = (ev: MouseEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("td.yq-cell") as HTMLElement | null;
      if (!el) return;
      const r = allRows.findIndex((x) => x.id === el.getAttribute("data-rid"));
      const c = fields.findIndex((f) => f.id === el.getAttribute("data-fid"));
      if (r < 0 || c < 0) return;
      setFillTo({ row: r, col: c });
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("mouseup", onUp, true);
      setFillTo((cur) => {
        if (cur) {
          const rect = {
            r0: Math.min(src.r0, cur.row),
            r1: Math.max(src.r1, cur.row),
            c0: Math.min(src.c0, cur.col),
            c1: Math.max(src.c1, cur.col),
          };
          applyFill(src, rect);
        }
        return null;
      });
    };
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("mouseup", onUp, true);
  };

  /** 只读字段（创建/修改时间、自动编号、公式）不参与清空与粘贴 */
  const readOnlyField = (f: Field) =>
    ["createdTime", "modifiedTime", "autoNumber", "formula"].includes(f.type);

  /** D06：清空选区里的值（Delete / Backspace） */
  const clearSelection = () => {
    const rect = selectionRect();
    if (!rect) return;
    const targets: { rowId: string; fieldId: string }[] = [];
    for (let r = rect.r0; r <= rect.r1; r++) {
      const row = allRows[r];
      if (!row) continue;
      for (let c = rect.c0; c <= rect.c1; c++) {
        const f = fields[c];
        if (!f || readOnlyField(f)) continue;
        targets.push({ rowId: row.id, fieldId: f.id });
      }
    }
    if (!targets.length) return;
    store.mutate((d) => {
      for (const t of targets) {
        const rec = d.records.find((x) => x.id === t.rowId);
        if (rec) {
          delete rec.cells[t.fieldId];
          rec.updatedAt = Date.now();
        }
      }
    });
  };

  /** D08：把选区导出成 TSV（Excel / 语雀都能识别） */
  const selectionToTsv = () => {
    const rect = selectionRect();
    if (!rect) return "";
    const lines: string[] = [];
    for (let r = rect.r0; r <= rect.r1; r++) {
      const row = allRows[r];
      const cells: string[] = [];
      for (let c = rect.c0; c <= rect.c1; c++) {
        const f = fields[c];
        const v = row && f ? cellRawText(db, f, row) : "";
        cells.push(String(v ?? "").replace(/[\t\r\n]/g, " "));
      }
      lines.push(cells.join("\t"));
    }
    return lines.join("\n");
  };

  /** D08：同一份选区再导出一份 HTML 表格，粘到语雀/飞书/Word 里能识别成表格 */
  const selectionToHtml = () => {
    const rect = selectionRect();
    if (!rect) return "";
    const rows: string[] = [];
    for (let r = rect.r0; r <= rect.r1; r++) {
      const row = allRows[r];
      const tds: string[] = [];
      for (let c = rect.c0; c <= rect.c1; c++) {
        const f = fields[c];
        const v = row && f ? String(cellRawText(db, f, row) ?? "") : "";
        tds.push("<td>" + v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + "</td>");
      }
      rows.push("<tr>" + tds.join("") + "</tr>");
    }
    return "<table>" + rows.join("") + "</table>";
  };
  /** D08：把 TSV 写进从锚点开始的格子 */
  const pasteTsv = (text: string) => {
    if (!focusCell || !text) return;
    const cols = fields.length;
    const r0 = allRows.findIndex((x) => x.id === focusCell.rowId);
    const c0 = fields.findIndex((x) => x.id === focusCell.fieldId);
    if (r0 < 0 || c0 < 0) return;
    const rowsData = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((l) => l.split("\t"));
    store.mutate((d) => {
      rowsData.forEach((line, dr) => {
        const rec = allRows[r0 + dr];
        if (!rec) return;
        line.forEach((raw, dc) => {
          const f = fields[c0 + dc];
          if (!f || readOnlyField(f) || !rec) return;
          const target = d.records.find((x) => x.id === rec.id);
          if (!target) return;
          const val = raw.trim();
          if (!val) { delete target.cells[f.id]; return; }
          // 按字段类型做最小转换：数字/评分/进度存 number，复选框存 boolean，其余存字符串
          if (["number", "rating", "progress"].includes(f.type)) {
            const n = Number(val.replace(/[,\s%¥]/g, ""));
            target.cells[f.id] = Number.isNaN(n) ? val : n;
          } else if (f.type === "checkbox") {
            target.cells[f.id] = /^(true|1|是|✓|yes)$/i.test(val);
          } else {
            target.cells[f.id] = val;
          }
          target.updatedAt = Date.now();
        });
      });
    });
    void cols;
  };

  /**
   * 把单元格滚到「真正可见」的位置。
   * 行号列（76px）和第一列数据列都是 position:sticky 的覆盖层，
   * 浏览器自己的 scrollIntoView 只按滚动容器的矩形判断，会把被盖住的格子当成可见。
   */
  const ensureCellVisible = (td: HTMLElement) => {
    const sc = td.closest(".yq-grid-scroll") as HTMLElement | null;
    if (!sc) return;
    const GUTTER = 80;
    const sticky = document.querySelector("td.yq-cell.is-frozen") as HTMLElement | null;
    const isFrozenCell = td === sticky;
    const frozenW = sticky && !isFrozenCell ? sticky.getBoundingClientRect().width : 0;
    const headH = (document.querySelector(".yq-table thead") as HTMLElement | null)?.getBoundingClientRect().height || 0;

    let dx = 0;
    let dy = 0;
    for (let i = 0; i < 2; i++) {
      const sb = sc.getBoundingClientRect();
      const b = td.getBoundingClientRect();
      const leftLimit = sb.left + GUTTER + frozenW;
      const rightLimit = sb.right - 2;
      const topLimit = sb.top + headH;
      const bottomLimit = sb.bottom - 2;
      dx = 0;
      dy = 0;
      if (b.left < leftLimit) dx = b.left - leftLimit;
      else if (b.right > rightLimit) dx = b.right - rightLimit;
      if (b.top < topLimit) dy = b.top - topLimit;
      else if (b.bottom > bottomLimit) dy = b.bottom - bottomLimit;
      if (!dx && !dy) break;
      sc.scrollLeft += dx;
      sc.scrollTop += dy;
    }
  };
  const totalRows = db.records.length;

  // 单击 = 选中（蓝环 + 右下蓝点）。语雀实测：
  //   文本 / 数字 / 日期 / 评分：单击只选中，进编辑要双击或在选中态直接打字
  //   单选 / 状态 / 多选：单击就进编辑（格内显示全部 chip + × + ▾）并弹出浮层
  const DROPDOWN_TYPES = ["select", "status", "multiselect"];
  // 空单元格单击即进编辑的类型（语雀实测：文本类空格单击直接进编辑）
  const EMPTY_EDIT_TYPES = ["text", "longtext", "number", "email", "phone", "link"];
  const cellClick = (rowId: string, fieldId: string, shift = false) => {
    // 点任意单元格都取消「整列选中」
    if (colSel) setColSel(null);
    // 点在自己这一格的编辑区里（输入框、浮层触发器）不能收掉编辑态，否则光标位置没了
    if (editing?.rowId === rowId && editing.fieldId === fieldId) return;
    // D06：Shift 点另一格 = 从原选中格扩成矩形选区，不改变锚点、不进编辑
    if (shift && focusCell) {
      if (editing) setEditing(null);
      setRangeAnchor(focusCell.rowId === rowId && focusCell.fieldId === fieldId ? null : focusCell);
      setFocusCell({ rowId, fieldId });
      setExpanded(null);
      return;
    }
    setRangeAnchor(null);
    // 点到别的单元格：先把上一个单元格的编辑态收掉（否则它一直挂着蓝环和 × 标签）
    if (editing) setEditing(null);
    setFocusCell({ rowId, fieldId });
    setExpanded(null);
    const f = fieldById(db, fieldId);
    if (!f) return;
    if (DROPDOWN_TYPES.includes(f.type)) { startEdit(rowId, fieldId); return; }
    // 语雀实测：**空**的文本类单元格单击就进编辑（有值时单击只选中）
    const row = db.records.find((r) => r.id === rowId);
    if (row && EMPTY_EDIT_TYPES.includes(f.type) && isEmptyValue(cellValue(db, f, row))) {
      startEdit(rowId, fieldId);
    }
  };

  /** D06：鼠标按住拖过一片单元格就能连续扩选（比 Shift 更顺手，对齐 Excel / 语雀） */
  const dragSelRef = useRef(false);

  const startDragSel = (rowId: string, fieldId: string, e: React.MouseEvent) => {
    if (e.button !== 0 || e.shiftKey) return; // Shift 交给 cellClick 处理
    const t = e.target as HTMLElement | null;
    if (t?.closest("input, textarea, .yq-op-cell, .yq-op-pop, .ant-picker, .yq-cell-editing")) return;
    dragSelRef.current = true;
    if (colSel) setColSel(null);
    setRangeAnchor({ rowId, fieldId });
    setFocusCell({ rowId, fieldId });
    setExpanded(null);
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragSelRef.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const td = el?.closest("td.yq-cell") as HTMLElement | null;
      const rid = td?.dataset.rid;
      const fid = td?.dataset.fid;
      if (!rid || !fid) return;
      setFocusCell((prev) => (prev && prev.rowId === rid && prev.fieldId === fid ? prev : { rowId: rid, fieldId: fid }));
    };
    const onUp = () => {
      dragSelRef.current = false;
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
  }, []);

  /** 选区内包含哪些行（按行去重、保持表格顺序） */
  const selectionRows = () => {
    const rect = selectionRect();
    if (!rect) return [] as typeof allRows;
    return allRows.slice(rect.r0, rect.r1 + 1);
  };

  const deleteRowsByIds = (ids: string[]) => {
    if (!ids.length) return;
    store.mutate(() => {
      db.records = db.records.filter((r) => !ids.includes(r.id));
    });
    setSelected(new Set());
    setRangeAnchor(null);
  };

  const confirmDeleteRows = (ids: string[]) => {
    const n = ids.length;
    setConfirmState({
      title: n > 1 ? `确定删除选中的 ${n} 行吗？` : "确定删除这一行吗？",
      desc:
        db.records.length <= n
          ? "删掉后表格将没有任何数据。"
          : "这些行的所有内容会一起删除。",
      onOk: () => {
        setConfirmState(null);
        deleteRowsByIds(ids);
      },
    });
  };

  const copySelectionToClipboard = async () => {
    const tsv = selectionToTsv();
    if (!tsv) return;
    const html = selectionToHtml();
    try {
      if (html && typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([tsv], { type: "text/plain" }),
            "text/html": new Blob([html], { type: "text/html" }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(tsv);
      }
    } catch {
      /* 剪贴板不可用时静默失败，Ctrl+C 仍可用 */
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) pasteTsv(text);
    } catch {
      /* 没有剪贴板权限时忽略 */
    }
  };

  /** 单元格右键菜单（对齐语雀：复制 / 粘贴 / 删除行） */
  const cellMenu = (e: React.MouseEvent, rowId: string, fieldId: string) => {
    e.preventDefault();
    e.stopPropagation(); // 别让 <tr> 的行菜单把单元格菜单覆盖掉
    const rect = selectionRect();
    const inside =
      rect &&
      focusCell &&
      (() => {
        const ri = allRows.findIndex((r) => r.id === rowId);
        const ci = fields.findIndex((f) => f.id === fieldId);
        return ri >= rect.r0 && ri <= rect.r1 && ci >= rect.c0 && ci <= rect.c1;
      })();
    if (!inside) {
      setRangeAnchor(null);
      setFocusCell({ rowId, fieldId });
    }
    const rows = inside ? selectionRows() : [db.records.find((r) => r.id === rowId)!].filter(Boolean);
    const ids = rows.map((r) => r.id);
    openMenu(
      { clientX: e.clientX, clientY: e.clientY },
      { rowId, fieldId }
    );
    setMenuItems(
      [
        { label: "复制", node: <CopyOutlined />, onClick: () => void copySelectionToClipboard() },
        { label: "粘贴", icon: "", onClick: () => void pasteFromClipboard() },
        { divider: true },
        {
          label: ids.length > 1 ? `删除 ${ids.length} 行` : "删除行",
          node: <DeleteOutlined />,
          danger: true,
          onClick: () => confirmDeleteRows(ids),
        },
      ] as any
    );
  };
  const startEdit = (rowId: string, fieldId: string, seed?: string) => {
    const f = fieldById(db, fieldId);
    if (!f) return;
    if (["createdTime", "modifiedTime", "autoNumber", "formula"].includes(f.type)) return;
    store.snapshot();
    setEditing({ rowId, fieldId, seed });
    // 编辑态可能贴着视窗底部，日历会弹在视窗外：先把这一格滚到视野内
    const td = document.querySelector(
      `td.yq-cell[data-rid="${rowId}"][data-fid="${fieldId}"]`
    ) as HTMLElement | null;
    if (td) ensureCellVisible(td);
  };

  // D03（语雀实测）：单元格处于「选中」态时直接敲一个可见字符 → 进入编辑，
  // 格子内容被这个字符替换（旧值不保留）。下拉类已在单击时就进编辑，这里跳过。
  useEffect(() => {
    if (!focusCell || editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || t?.isContentEditable) return;
      if (e.key.length !== 1) return;
      const f = fieldById(db, focusCell.fieldId);
      if (!f || DROPDOWN_TYPES.includes(f.type)) return;
      e.preventDefault();
      startEdit(focusCell.rowId, focusCell.fieldId, e.key);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [focusCell, editing, db]);

  // D05：选中态的方向键 / Tab 在单元格之间移动（语雀用户确认支持；语雀 web 版的
  // 键盘事件落在隐藏 textarea 上，自动化测不出移动效果，故此处按 Excel 习惯实现）
  useEffect(() => {
    if (!focusCell || editing) return;
    const move = (dr: number, dc: number, wrap: boolean, extend = false) => {
      if (colSel) setColSel(null);
      const cols = fields.length;
      const ri = allRows.findIndex((r) => r.id === focusCell.rowId);
      const ci = fields.findIndex((f) => f.id === focusCell.fieldId);
      if (ri < 0 || ci < 0 || cols === 0) return;
      let flat = ri * cols + ci + dr * cols + dc;
      if (wrap) {
        const total = allRows.length * cols;
        flat = ((flat % total) + total) % total;
      } else {
        const maxFlat = allRows.length * cols - 1;
        if (flat < 0 || flat > maxFlat) return;
        // 左右移动不跨行
        if (dr === 0 && Math.floor(flat / cols) !== ri) return;
      }
      const nr = allRows[Math.floor(flat / cols)];
      const nf = fields[flat % cols];
      if (!nr || !nf) return;
      if (extend) {
        // Shift+方向键：从当前锚点扩展矩形选区（第一次按 Shift 时把原格设为锚点）
        setRangeAnchor((prev) => prev || focusCell);
      } else {
        setRangeAnchor(null);
      }
      setFocusCell({ rowId: nr.id, fieldId: nf.id });
      setExpanded(null);
      // 让目标格真正「露出来」：行号列(76px)与冻结列是 sticky 覆盖层，
      // scrollIntoView 只认滚动容器，会以为被盖住的格子已经可见（用户 m09443）。
      // 直接同步调用——Electron 后台窗口里 requestAnimationFrame 会被节流甚至不跑。
      const td = document.querySelector(
        `td.yq-cell[data-rid="${nr.id}"][data-fid="${nf.id}"]`
      ) as HTMLElement | null;
      if (td) ensureCellVisible(td);
    };
    const onNav = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || t?.isContentEditable) return;
      switch (e.key) {
        case "Enter": {
          // 语雀：选中态按 Enter，文本/数字类进编辑，其它类型没反应
          const f = fieldById(db, focusCell.fieldId);
          if (!f || !EMPTY_EDIT_TYPES.includes(f.type)) return;
          e.preventDefault();
          startEdit(focusCell.rowId, focusCell.fieldId);
          return;
        }
        case "ArrowUp":
          e.preventDefault();
          move(-1, 0, false, e.shiftKey);
          break;
        case "ArrowDown":
          e.preventDefault();
          move(1, 0, false, e.shiftKey);
          break;
        case "ArrowLeft":
          e.preventDefault();
          move(0, -1, false, e.shiftKey);
          break;
        case "ArrowRight":
          e.preventDefault();
          move(0, 1, false, e.shiftKey);
          break;
        case "Tab":
          e.preventDefault();
          move(0, e.shiftKey ? -1 : 1, true);
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          clearSelection();
          return;
        default:
          break;
      }
    };
    document.addEventListener("keydown", onNav, true);
    return () => document.removeEventListener("keydown", onNav, true);
  }, [focusCell, editing, allRows, fields]);

  // D08：Ctrl/Cmd+C 复制选区为 TSV，Ctrl/Cmd+V 从当前格开始粘贴（对齐 Excel / 语雀）
  useEffect(() => {
    if (!focusCell || editing) return;
    const isFieldTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      const tag = el?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || !!el?.isContentEditable;
    };
    const onCopy = (e: ClipboardEvent) => {
      if (isFieldTarget(e.target)) return;
      const tsv = selectionToTsv();
      if (!tsv) return;
      e.clipboardData?.setData("text/plain", tsv);
      const html = selectionToHtml();
      if (html) e.clipboardData?.setData("text/html", html);
      e.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isFieldTarget(e.target)) return;
      const text = e.clipboardData?.getData("text/plain") || "";
      if (!text) return;
      e.preventDefault();
      pasteTsv(text);
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, [focusCell, editing, db, allRows, fields, rangeAnchor]);

  const nav = (rowId: string, fieldId: string, dir?: "up" | "down" | "left" | "right") => {
    setEditing(null);
    setExpanded(null);
    if (!dir) return;
    const rIdx = allRows.findIndex((r) => r.id === rowId);
    const fIdx = fields.findIndex((f) => f.id === fieldId);
    let nr = rIdx;
    let nf = fIdx;
    if (dir === "down") nr = Math.min(allRows.length - 1, rIdx + 1);
    if (dir === "up") nr = Math.max(0, rIdx - 1);
    if (dir === "right") {
      if (fIdx < fields.length - 1) nf = fIdx + 1;
      else {
        nf = 0;
        nr = Math.min(allRows.length - 1, rIdx + 1);
      }
    }
    if (dir === "left") {
      if (fIdx > 0) nf = fIdx - 1;
      else {
        nf = fields.length - 1;
        nr = Math.max(0, rIdx - 1);
      }
    }
    const target = allRows[nr];
    const tf = fields[nf];
    if (target && tf) {
      // 选中态跟着编辑态一起走：否则旧格还留着 is-cell-selected 的环，
      // 画面上就是「两个格子同时高亮」（用户 m09396 报的 Tab 双高亮）。
      setFocusCell({ rowId: target.id, fieldId: tf.id });
      // 只移动选中，不自动打开下一格的编辑器：
      // 1) 和 Excel / 语雀一致（Enter/Tab 提交后停在选中态，继续打字才进编辑）；
      // 2) 自动进编辑会多压一条 history，导致 Ctrl+Z 撤不回刚才那次编辑。
      setEditing(null);
    }
  };

  const addRow = (group?: { optionId?: string; key?: string }) => {
    const pf = primaryField(db);
    const partial: Record<string, any> = {};
    if (view.groupBy && group) {
      const gf = fieldById(db, view.groupBy);
      if (gf) {
        if (gf.type === "select" || gf.type === "status") {
          if (group.optionId) partial[gf.id] = group.optionId;
        } else if (gf.type === "checkbox") {
          partial[gf.id] = group.key === "true";
        } else if (gf.type === "date") {
          if (/^\d{4}-\d{2}-\d{2}$/.test(group.key || "")) partial[gf.id] = new Date(group.key!).getTime();
        }
      }
    }
    store.mutate(() => {
      db.records.push(newRow(db.fields, partial));
    });
    // 立即进入主字段编辑
    setTimeout(() => {
      const last = db.records[db.records.length - 1];
      if (pf && last) {
        store.snapshot();
        setEditing({ rowId: last.id, fieldId: pf.id });
      }
    }, 0);
  };

  const toggleSelect = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  const bulkDelete = () => {
    if (selected.size) {
      const n = selected.size;
      setConfirmState({
        title: `确定删除选中的 ${n} 条记录吗？`,
        desc: "这些记录的所有内容会一起删除。",
        onOk: () => {
          setConfirmState(null);
          doBulkDelete();
        },
      });
      return;
    }
  };

  const doBulkDelete = () => {
    store.mutate(() => {
      db.records = db.records.filter((r) => !selected.has(r.id));
    });
    setSelected(new Set());
  };

  const rowMenu = (e: React.MouseEvent, rowId: string) => {
    e.preventDefault();
    const idx = db.records.findIndex((r) => r.id === rowId);
    openMenu({ clientX: e.clientX, clientY: e.clientY }, { rowId });
    setMenuItems(
      [
        { label: "展开记录", icon: "panel-right-open", onClick: () => onOpenDetail(rowId) },
        { label: "在上方插入行", icon: "", onClick: () => insertRow(idx, true) },
        { label: "在下方插入行", icon: "", onClick: () => insertRow(idx, false) },
        { label: "复制记录", node: <CopyOutlined />, onClick: () => duplicateRow(rowId) },
        { divider: true },
        {
          label: selected.has(rowId) && selected.size > 1 ? `删除 ${selected.size} 行` : "删除记录",
          node: <DeleteOutlined />,
          danger: true,
          onClick: () =>
            confirmDeleteRows(selected.has(rowId) && selected.size > 1 ? [...selected] : [rowId]),
        },
      ] as any
    );
  };

  const [menuItems, setMenuItems] = useState<any[]>([]);
  /** D09：删除类操作的二次确认 */
  const [confirmState, setConfirmState] = useState<{
    title: string;
    desc?: string;
    okText?: string;
    onOk: () => void;
  } | null>(null);

  const insertRow = (idx: number, before: boolean) => {
    store.mutate(() => {
      db.records.splice(before ? idx : idx + 1, 0, newRow(db.fields));
    });
  };

  const duplicateRow = (rowId: string) => {
    const src = db.records.find((r) => r.id === rowId);
    if (!src) return;
    store.mutate(() => {
      const copy = newRow(db.fields, JSON.parse(JSON.stringify(src.cells)));
      db.records.splice(db.records.indexOf(src) + 1, 0, copy);
    });
  };

  const fieldMenu = (e: React.MouseEvent, f: Field) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom }, { fieldId: f.id });
    setMenuItems(
      [
        {
          label: "编辑列",
          node: <EditOutlined />,
          onClick: () => setEditField({ f, x: r.left, y: r.bottom + 4 }),
        },
        {
          label: "复制列",
          node: <CopyOutlined />,
          onClick: () =>
            store.mutate((d) => {
              const copy = JSON.parse(JSON.stringify(f));
              copy.id = "f_" + Date.now().toString(36);
              copy.name = f.name + " 副本";
              copy.isPrimary = false;
              // 插到当前列右边：fields 顺序 + 视图自己的 fieldOrder（visibleFields 只认 view.fieldOrder）
              const at = d.fields.findIndex((x) => x.id === f.id);
              d.fields.splice(at < 0 ? d.fields.length : at + 1, 0, copy);
              const v = d.views.find((x) => x.id === view.id);
              if (v && Array.isArray(v.fieldOrder) && v.fieldOrder.indexOf(f.id) >= 0) {
                v.fieldOrder.splice(v.fieldOrder.indexOf(f.id) + 1, 0, copy.id);
              }
              d.records.forEach((row) => {
                if (row.cells[f.id] !== undefined)
                  row.cells[copy.id] = JSON.parse(JSON.stringify(row.cells[f.id]));
              });
            }),
        },
        { divider: true },
        {
          label: "向左插入列",
          node: <ArrowLeftOutlined />,
          onClick: () => openNewField(r, "__before__" + f.id),
        },
        {
          label: "向右插入列",
          node: <ArrowRightOutlined />,
          onClick: () => openNewField(r, f.id),
        },
        { divider: true },
        {
          label: "按本列分组",
          node: <ClusterOutlined />,
          onClick: () => store.mutate(() => (view.groupBy = f.id)),
        },
        {
          label: "按本列筛选",
          node: <FilterOutlined />,
          onClick: () =>
            store.mutate(() => {
              view.filters.push({ id: "c_" + Date.now(), fieldId: f.id, op: "isNotEmpty", value: "" });
            }),
        },
        {
          label: "升序",
          icon: "",
          onClick: () =>
            store.mutate(() => {
              view.sorts = [{ id: "s_" + Date.now(), fieldId: f.id, desc: false }];
            }),
        },
        {
          label: "降序",
          icon: "",
          onClick: () =>
            store.mutate(() => {
              view.sorts = [{ id: "s_" + Date.now(), fieldId: f.id, desc: true }];
            }),
        },
        {
          label: f.dupHighlight ? "取消高亮重复值" : "高亮重复值",
          checked: false,
          onClick: () =>
            store.mutate(() => {
              const fld = db.fields.find((z) => z.id === f.id);
              if (fld) fld.dupHighlight = !fld.dupHighlight;
            }),
        },
        {
          label: "文本颜色",
          node: <TextColorIcon size={16} />,
          hint: "ctrl+Shift+E",
          onClick: () => setTextColorFor({ field: f, x: r.left, y: r.bottom + 4 }),
        },
        { divider: true },
        {
          label: "删除列",
          node: <DeleteOutlined />,
          danger: true,
          disabled: db.fields.length <= 1,
          onClick: () =>
            setConfirmState({
              title: `确定删除「${f.name}」列吗？`,
              desc: "这一列在所有记录里的内容都会被删除。",
              onOk: () => {
                setConfirmState(null);
                store.mutate(() => {
                  db.fields = db.fields.filter((z) => z.id !== f.id);
                  db.records.forEach((row) => delete row.cells[f.id]);
                  db.views.forEach((v) => {
                    v.filters = v.filters.filter((c) => c.fieldId !== f.id);
                    v.sorts = v.sorts.filter((c) => c.fieldId !== f.id);
                    if (v.groupBy === f.id) v.groupBy = undefined;
                  });
                });
              },
            }),
        },
      ] as any
    );
  };

  /* 列宽拖拽 */
  const resizing = useRef<{ id: string; startX: number; startW: number } | null>(null);
  const onResizeStart = (e: React.MouseEvent, f: Field) => {
    e.preventDefault();
    e.stopPropagation();
    store.snapshot();
    resizing.current = { id: f.id, startX: e.clientX, startW: f.width || 160 };
    const move = (ev: MouseEvent) => {
      if (!resizing.current) return;
      const w = Math.max(72, resizing.current.startW + (ev.clientX - resizing.current.startX));
      store.update((d) => {
        const t = d.fields.find((z) => z.id === resizing.current!.id);
        if (t) t.width = w;
      });
    };
    const up = () => {
      resizing.current = null;
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  const rowH = ROW_HEIGHTS[view.rowHeight] || 36;
  const primary = primaryField(db);

  return (
    <div className={"yq-grid-wrap yq-rh-" + view.rowHeight} ref={bodyRef}>
      {/* 语雀没有浮动操作条：选中数量显示在表格底部状态栏，删除走右键菜单 */}
      <div className={"yq-grid-scroll" + (colGhost ? " is-col-dragging" : "")} ref={scrollRef}>
        {colGhost && (
          /* 语雀实测：幽灵列带一份表头副本（图标+列名），随整列一起 0.3 半透明 */
          <div
            className="yq-col-ghost"
            style={{ left: colGhost.left, top: colGhost.top, width: colGhost.width, height: colGhost.height }}
          >
            <div className="yq-col-ghost-head">
              <Icon name={colGhost.icon} size={13} />
              <span>{colGhost.label}</span>
            </div>
          </div>
        )}
        {colLine && <div className="yq-col-line" style={{ left: colLine.left, height: colLine.height }} />}
        <table
          className="yq-table"
          style={{
            width:
              80 +
              fields.reduce((a, f) => a + (f.width || 160), 0) +
              56,
          }}
        >
          <colgroup>
            <col style={{ width: 80 }} />
            {fields.map((f) => (
              <col key={f.id} style={{ width: f.width || 160 }} />
            ))}
            <col style={{ width: 56 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="yq-gutter">
                <div className="yq-gutter-inner">
                  <span className="yq-g-slot" />
                  <span className="yq-g-slot">
                    <Checkbox
                      checked={!!allRows.length && selected.size === allRows.length}
                      indeterminate={selected.size > 0 && selected.size < allRows.length}
                      onChange={(v) => setSelected(v ? new Set(allRows.map((r) => r.id)) : new Set())}
                    />
                  </span>
                  <span className="yq-g-slot" />
                </div>
              </th>
              <DndContext
                sensors={colSensors}
                collisionDetection={closestCenter}
                onDragStart={(e) => {
                  const base = measureBase(String(e.active.id));
                  ghostBase.current = base;
                  setColDragId(String(e.active.id));
                  if (base) {
                    const f = fields.find((x) => x.id === String(e.active.id));
                    setColGhost({ ...base, label: f?.name || "", icon: f ? TYPE_ICON[f.type] : "" });
                    setColLine({ left: base.left, height: base.height });
                  }
                }}
                onDragMove={(e) => {
                  const base = ghostBase.current;
                  if (!base) return;
                  setColGhost((g) => (g ? { ...g, left: base.left + e.delta.x } : g));
                }}
                onDragOver={(e) => {
                  const b = ghostBase.current;
                  if (!e.over || !b) return;
                  const target = measureBase(String(e.over.id));
                  if (!target) return;
                  setColLine(measureLine(String(e.over.id), target.left >= b.left ? 1 : -1));
                }}
                onDragCancel={() => {
                  setColGhost(null);
                  setColLine(null);
                  setColDragId(null);
                  ghostBase.current = null;
                }}
                onDragEnd={onColDragEnd}
              >
                <SortableContext items={fields.map((f) => f.id)} strategy={horizontalListSortingStrategy}>
                  {fields.map((f, fi) => (
                    <SortableTh
                      key={f.id}
                      f={f}
                      fi={fi}
                      isSel={colSel === f.id}
                      isOrigin={colDragId === f.id}
                      onSelect={() => {
                        // 语雀：左键点表头 = 选中整列（表头淡青 + 该列首格选中、其余淡青）
                        setColSel(f.id);
                        setEditing(null);
                        setExpanded(null);
                        setRangeAnchor(null);
                        const first = allRows[0];
                        setFocusCell(first ? { rowId: first.id, fieldId: f.id } : null);
                      }}
                      onMenu={(e) => fieldMenu(e, f)}
                      onCaret={(e) => {
                        setColSel(f.id);
                        setEditing(null);
                        setExpanded(null);
                        setRangeAnchor(null);
                        fieldMenu(e as any, f);
                      }}
                      onResizeStart={onResizeStart}
                    />
                  ))}
                </SortableContext>
              </DndContext>
              <th className="yq-th-add">
                <button
                  className="yq-addcol-btn"
                  title="添加列"
                  onClick={(e) => {
                    const r = (e.currentTarget.closest("th") as HTMLElement).getBoundingClientRect();
                    openNewField(r);
                  }}
                >
                  <ThinPlus size={16} />
                </button>
              </th>
            </tr>
          </thead>
          <DndContext
            sensors={rowSensors}
            collisionDetection={closestCenter}
            onDragStart={(e) => {
              setDragId(String(e.active.id));
              const sc = scrollRef.current;
              const tr = document.querySelector(`tr.yq-row[data-rid="${e.active.id}"]`) as HTMLElement | null;
              if (!sc || !tr) return;
              const r = tr.getBoundingClientRect();
              const c = sc.getBoundingClientRect();
              rowBase.current = {
                left: r.left - c.left + sc.scrollLeft,
                top: r.top - c.top + sc.scrollTop,
                width: r.width,
              };
            }}
            onDragMove={(e) => {
              /* 拖动中的行跟随指针（用 e.delta 自己算，跨分组也正确）；落点只画一条 2px 横线。
                 线的位置 = 指针在目标行上半 → 目标行上沿（插到它前面）、下半 → 下沿（插到它后面） */
              setRowDelta(Math.round(e.delta.y));
              const sc = scrollRef.current;
              if (!sc || !e.over) return;
              const tr = document.querySelector(`tr.yq-row[data-rid="${e.over.id}"]`) as HTMLElement | null;
              if (!tr) return;
              const r = tr.getBoundingClientRect();
              const c = sc.getBoundingClientRect();
              const act = (e.activatorEvent as PointerEvent | undefined) || null;
              const pointerY = (act ? act.clientY : r.top) + (e.delta.y || 0);
              const before = pointerY < r.top + r.height / 2;
              setRowLine({
                top: Math.round((before ? r.top : r.bottom) - c.top + sc.scrollTop) - 1,
                left: r.left - c.left + sc.scrollLeft,
                width: r.width,
                overId: String(e.over.id),
                before,
              });
            }}
            onDragEnd={onRowDragEnd}
            onDragCancel={() => {
              clearRowDrag();
            }}
          >
            <RowDeltaCtx.Provider value={rowDelta}>
            <tbody>
            {groups.filter((g) => g.rows.length > 0).map((g) => (
              <React.Fragment key={g.key}>
                {view.groupBy && (
                  <tr className="yq-group-row">
                    <td colSpan={fields.length + 2}>
                      <div className="yq-group-inner">
                        <span
                          className={"yq-group-caret" + (collapsedGroups.has(g.key) ? " is-collapsed" : "")}
                          onClick={() => toggleGroup(g.key)}
                        >
                          <Icon name="chevron-down" size={14} />
                        </span>
                        {g.color && (
                          <span className="yq-group-dot" style={{ background: colorOf(g.color).fg }} />
                        )}
                        <span className="yq-group-name">{g.label}</span>
                        <span className="yq-group-count">{g.rows.length} 条记录</span>
                      </div>
                    </td>
                  </tr>
                )}
                {!collapsedGroups.has(g.key) && (
                <SortableContext items={g.rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
                {g.rows.map((row) => {
                  const globalRow = allRows.findIndex((r) => r.id === row.id);
                    const shown = allRows.findIndex((r) => r.id === row.id) + 1;
                    const realIdx = shown > 0 ? shown : db.records.indexOf(row) + 1;
                    const isSel = selected.has(row.id);
                    return (
                      <SortableRow
                        key={row.id}
                        id={row.id}
                        className={"yq-row" + (isSel ? " is-selected" : "") + (dragId === row.id ? " is-dragging" : "")}
                        onContextMenu={(e) => rowMenu(e, row.id)}
                      >
                        <td className="yq-gutter">
                          <div className="yq-gutter-inner">
                            {/* 未勾选：拖拽 + 行号（行号占勾选框那一格）+ 展开，仅 hover 时整组出现 */}
                            <RowGrip title="拖拽排序" />
                            <span className="yq-g-slot yq-g-mid">
                              <span className="yq-row-no">{realIdx}</span>
                              <span className="yq-g-cb">
                                <Checkbox
                                  checked={isSel}
                                  onChange={(v) => toggleSelect(row.id, v)}
                                />
                              </span>
                            </span>
                            <span
                              className="yq-g-slot is-hoverable yq-g-expand"
                              title="展开记录"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenDetail(row.id);
                              }}
                            >
                              <ExpandAltOutlined style={{ fontSize: 16 }} />
                            </span>
                          </div>
                        </td>
                        {fields.map((f, fi) => {
                          const isEditing = editing?.rowId === row.id && editing.fieldId === f.id;
                          const isFocused = focusCell?.rowId === row.id && focusCell.fieldId === f.id;
                          const isNum = ["number", "progress"].includes(f.type);
                          return (
                            <td
                              key={f.id}
                              data-rid={row.id}
                              data-fid={f.id}
                              style={f.textColor ? { color: f.textColor } : undefined}
                              className={
                                "yq-cell" +
                                (isNum ? " is-num" : "") +
                                (isEditing ? " is-editing" : "") +
                                (isFocused ? " is-cell-selected" : "") +
                                (multiSel && inSelection(globalRow, fi) ? " is-range-sel" : "") +
                                (globalRow === rowTintRow && !isFocused ? " is-row-sel" : "") +
                          (colSel === f.id && globalRow > 0 ? " is-col-sel" : "") +
                          (colDragId === f.id ? " is-col-origin" : "") +
                          (dupSets[f.id]?.has(cellRawText(db, f, row)) ? " is-dup" : "") +
                                (fillPrev(globalRow, fi) ? " is-fill-preview" : "") +
                                (fi === 0 ? " is-frozen" : "") +
                                (cellHasError(f, cellValue(store.db, f, row)) ? " is-invalid" : "")
                              }
                              onMouseDown={(e) => startDragSel(row.id, f.id, e)}
                              onContextMenu={(e) => cellMenu(e, row.id, f.id)}
                              onClick={(e) => cellClick(row.id, f.id, e.shiftKey)}
                              onDoubleClick={() => {
                                if (!isEditing) {
                                  setFocusCell({ rowId: row.id, fieldId: f.id });
                                  startEdit(row.id, f.id);
                                }
                              }}
                            >
                              {/* 2px 蓝环画成覆盖层：层级高于右下角手柄，手柄的白描边才不会在环上切缺口 */}
                              {(isEditing || isFocused) && <span className="yq-ring" />}
                              {isEditing ? (
                                <CellEditor
                                  app={app}
                                  store={store}
                                  field={f}
                                  row={row}
                                  seed={editing.seed}
                                  onDone={(dir) => {
                                  // 旧编辑器的 blur 提交可能比「切换单元格」晚一步；只有当它仍是当前
                                  // 编辑目标时才收尾，否则会把刚打开的新编辑态一起清掉
                                  const cur = editingRef.current;
                                  if (cur && (cur.rowId !== row.id || cur.fieldId !== f.id)) return;
                                  nav(row.id, f.id, dir);
                                }}
                                  onCancel={() => setEditing(null)}
                                />
                              ) : (
                                <CellView app={app} store={store} field={f} row={row} />
                              )}
                              {focusCell &&
                            handleAt(globalRow, fi) &&
                            (!isEditing || DROPDOWN_TYPES.includes(f.type)) ? (
                              <span className="yq-fill-handle" onMouseDown={startFill} />
                            ) : null}
                            </td>
                          );
                        })}
                        <td className="yq-row-tail">
                          <button
                            className="yq-icon-btn yq-row-expand"
                            title="展开记录"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDetail(row.id);
                            }}
                          >
                            <Icon name="panel-right-open" size={13} />
                          </button>
                        </td>
                      </SortableRow>
                    );
                  })}
                </SortableContext>
                )}
                {!collapsedGroups.has(g.key) && (
                  <tr className="yq-addrow">
                    <td className="yq-gutter">
                      <div className="yq-gutter-inner">
                        <button
                          className="yq-addrow-btn"
                          title="新增记录"
                          onClick={() => addRow({ optionId: g.optionId, key: g.key })}
                        >
                          <Icon name="plus" size={14} />
                        </button>
                      </div>
                    </td>
                    {/* 只有 + 按钮新增记录：空白区域点击不能加行（否则点空白关闭浮层会误加一堆空行） */}
                    <td colSpan={fields.length + 1}>
                      <span className="yq-addrow-line" />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
            </tbody>
            </RowDeltaCtx.Provider>
          </DndContext>
        </table>
        {rowLine && (
          <div
            className="yq-row-line"
            style={{ top: rowLine.top, left: rowLine.left, width: rowLine.width }}
          />
        )}
      </div>
      <div className="yq-grid-foot">
        <span className="yq-foot-count">
          {dragHint ? (
            <>{dragHint}</>
          ) : selected.size > 0 ? (
            <>已选择 {selected.size} 行</>
          ) : (
            <>
              {totalRows} 条记录
              {view.filters.length || view.search ? `（已筛选 ${allRows.length} 条）` : ""}
            </>
          )}
        </span>
        {selected.size > 0 ? (
          <button className="yq-btn yq-btn-ghost" onClick={() => setSelected(new Set())}>
            取消选择
          </button>
        ) : (
          <button className="yq-btn yq-btn-ghost" onClick={() => addRow()}>
            <Icon name="plus" size={13} /> 新增记录
          </button>
        )}
      </div>

      {menu && (
        <Float x={menu.x} y={menu.y} width={240} onClose={closeMenu}>
          <MenuList items={menuItems} onClose={closeMenu} />
        </Float>
      )}
      {textColorFor && (
        <Float
          x={textColorFor.x}
          y={textColorFor.y}
          width={176}
          onClose={() => setTextColorFor(null)}
          className="is-plain"
        >
          <div className="yq-tc-pop">
            <div className="yq-tc-grid">
              <button
                className="yq-tc-cell is-empty"
                title="无颜色"
                onClick={() => {
                  store.mutate(() => {
                    const f = db.fields.find((z) => z.id === textColorFor.field.id);
                    if (f) delete f.textColor;
                  });
                  setTextColorFor(null);
                }}
              >
                <span className="yq-tc-sw is-empty" />
              </button>
              {TEXT_COLORS.map((c) => (
                <button
                  key={c.key}
                  className={
                    "yq-tc-cell" +
                    (textColorFor.field.textColor === c.hex ? " is-on" : "")
                  }
                  title={c.label}
                  onClick={() => {
                    store.mutate(() => {
                      const f = db.fields.find((z) => z.id === textColorFor.field.id);
                      if (f) f.textColor = c.hex;
                    });
                    setTextColorFor(null);
                  }}
                >
                  <span className="yq-tc-sw" style={{ background: c.hex }} />
                </button>
              ))}
            </div>
            <button className="yq-tc-close" onClick={() => setTextColorFor(null)} title="关闭">
              <Icon name="x" size={14} />
            </button>
          </div>
        </Float>
      )}
      {newField && (
        <FieldEditorPanel
          store={store}
          field={makeField("text")}
          mode="create"
          afterId={newField.afterId}
          x={newField.x}
          y={newField.y}
          align={newField.align}
          onClose={() => setNewField(null)}
          onCreated={(id) => {
            setNewField(null);
            // 新建完把新列滚进视窗（贴着行号列右侧）。
            // 注意：Electron 窗口在后台时 requestAnimationFrame 会被节流甚至不跑；
            // 而且新列是异步长出来的，offsetLeft 会变 —— 所以轮询到“真的完整可见”为止。
            let tries = 0;
            const step = () => {
              tries += 1;
              const th = document.querySelector(
                `.yq-table th[data-fid="${id}"]`
              ) as HTMLElement | null;
              const sc = th?.closest(".yq-grid-scroll") as HTMLElement | null;
              if (th && sc) {
                const tb = th.getBoundingClientRect();
                const sb = sc.getBoundingClientRect();
                const visible = tb.left >= sb.left + 70 && tb.right <= sb.right - 4;
                if (!visible) sc.scrollLeft = Math.max(0, th.offsetLeft - 80);
              }
              if (tries < 10) setTimeout(step, 120);
            };
            setTimeout(step, 0);
          }}
        />
      )}
      {editField && (
        <FieldEditorPanel
          store={store}
          field={editField.f}
          x={editField.x}
          y={editField.y}
          onClose={() => setEditField(null)}
        />
      )}
      {confirmState && (
        <Confirm
          title={confirmState.title}
          desc={confirmState.desc}
          okText={confirmState.okText}
          onCancel={() => setConfirmState(null)}
          onOk={confirmState.onOk}
        />
      )}
    </div>
  );
}
