import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Field, colorOf } from "../types";
import { Float, Icon } from "./common";

/**
 * 选项选择器（单选 / 状态 / 多选）—— 结构与尺寸照语雀实测（2026-11-24）：
 *   单元格内：只有 chip（span），没有 input、没有 placeholder 文字，右侧一个 ▾
 *   浮层：贴在单元格 border-box 下方 4px、左边缘对齐单元格左边缘，宽 316（单元格更宽则跟随），
 *        padding 8 / radius 8 / 搜索行 38 / 选项行 32（radius 6、✓ 绝对定位在左 8、⋯ hover 才出）
 */

export function Chip({ label, color }: { label: string; color?: string }) {
  const c = colorOf(color || "");
  return (
    <span className="yq-chip" style={{ background: c.bg, color: c.fg }}>
      {label}
    </span>
  );
}

type Anchor = { x: number; y: number; w: number };

export function OptionPicker({
  field,
  value,
  onChange,
  onCreateOption,
  onDeleteOption,
  onClose,
}: {
  field: Field;
  value: any;
  onChange: (v: any) => void;
  /** 新建选项（语雀：搜索框可直接新建） */
  onCreateOption?: (name: string) => void;
  /** 删除选项（语雀：选项右侧 ⋯，hover 才出） */
  onDeleteOption?: (id: string) => void;
  onClose?: () => void;
}) {
  const multi = field.type === "multiselect";
  const opts = field.options || [];
  const sel = multi
    ? (Array.isArray(value) ? value : [])
    : value
      ? [value]
      : [];
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [q, setQ] = useState("");
  const cellRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** 打开时刻：用来忽略「刚打开就被触发本次编辑的同一次点击关掉」 */
  const openedAt = useRef(0);

  /** 量的是单元格（td）的 border-box，不是 chip 容器的 padding box；
   *  y 取「单元格底」与「内容底」的较大值 —— chip 换行把内容撑高时浮层要落在内容下方，
   *  否则浮层会盖住第 2、3 个 chip（看着像只显示了一个值）。 */
  const measure = (): Anchor | null => {
    const el = cellRef.current;
    if (!el) return null;
    const td = el.closest("td.yq-cell") as HTMLElement | null;
    const r = (td || el).getBoundingClientRect();
    const cr = el.getBoundingClientRect();
    return {
      x: r.left,
      y: Math.max(r.bottom, cr.bottom) + 4,
      w: Math.max(316, Math.round(r.width)),
    };
  };

  const openPop = () => {
    const a = measure();
    if (a) setAnchor(a);
    openedAt.current = Date.now();
    setOpen(true);
  };

  // 浮层状态一开就量位置：useLayoutEffect 在 commit 之后、paint 之前跑，
  // 既不会闪，也不依赖 rAF（Electron 窗口在后台时 rAF 会被节流/暂停）。
  useLayoutEffect(() => {
    if (!open) return;
    const a = measure();
    if (a) setAnchor(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, [open]);

  /** 外部点击 / Esc 关闭；150ms 内的关闭请求忽略（同一次 mousedown 的回声） */
  const dismiss = () => {
    if (Date.now() - openedAt.current < 150) return;
    setOpen(false);
    onClose?.();
  };

  const close = () => {
    setOpen(false);
    onClose?.();
  };

  const toggle = (id: string) => {
    if (multi) {
      const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
      onChange(next);
    } else {
      onChange(sel.includes(id) ? "" : id);
      close();
    }
  };

  /** chip 上的 × ：只去掉这个值，不关浮层、不退出编辑（语雀行为） */
  const removeChip = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    onChange(multi ? sel.filter((x) => x !== id) : "");
  };

  const filtered = opts.filter(
    (o) => !q.trim() || o.name.toLowerCase().includes(q.trim().toLowerCase()),
  );

  return (
    <>
      <div
        className="yq-op-cell"
        ref={cellRef}
        /* 语雀：单击只选中（chip + × 可操作），浮层要双击「空白处」或点右侧 ▾ 才展开；
           双击 chip / chip 上的 × 不弹浮层（否则点 × 会连带把浮层打开） */
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const t = e.target as HTMLElement | null;
          if (t && (t.closest(".yq-op-tag") || t.closest(".yq-op-arrow"))) return;
          if (open) setOpen(false);
          else openPop();
        }}
      >
        {sel.map((id: string) => {
          const o = opts.find((x) => x.id === id);
          if (!o) return null;
          return (
            <span className="yq-op-tag" key={id}>
              <Chip label={o.name} color={o.color} />
              <span
                className="yq-op-x"
                title="清除"
                onClick={(e) => removeChip(e, id)}
              >
                <Icon name="x" size={10} />
              </span>
            </span>
          );
        })}
        <span
          className="yq-op-arrow"
          onClick={(e) => {
            e.stopPropagation();
            if (open) setOpen(false);
            else openPop();
          }}
        />
      </div>

      {open && anchor && (
        <Float x={anchor.x} y={anchor.y} width={anchor.w} onClose={dismiss} className="is-plain">
          <div className="yq-op-pop">
            <div className="yq-op-search">
              <input
                ref={inputRef}
                value={q}
                placeholder="可搜索或新建选项"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") close();
                  if (e.key === "Enter") {
                    if (onCreateOption && q.trim() && !filtered.length) {
                      onCreateOption(q.trim());
                      setQ("");
                    } else if (filtered.length === 1) {
                      toggle(filtered[0].id);
                    } else if (onCreateOption && q.trim()) {
                      onCreateOption(q.trim());
                      setQ("");
                    }
                  }
                }}
              />
            </div>
            <div className="yq-op-list">
              {filtered.map((o) => (
                <div
                  className={"yq-op-item" + (sel.includes(o.id) ? " is-sel" : "")}
                  key={o.id}
                  onClick={() => toggle(o.id)}
                >
                  <span className="yq-op-check">
                    {sel.includes(o.id) ? <Icon name="check" size={12} /> : null}
                  </span>
                  <Chip label={o.name} color={o.color} />
                  {onDeleteOption && (
                    <button
                      className="yq-opt-more"
                      title="删除选项"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOption(o.id);
                      }}
                    >
                      ⋯
                    </button>
                  )}
                </div>
              ))}
              {!filtered.length && !q.trim() && <div className="yq-op-empty">暂无数据</div>}
            </div>
            {onCreateOption && !!q.trim() && (
              <div
                className="yq-op-create"
                onClick={() => {
                  onCreateOption(q.trim());
                  setQ("");
                }}
              >
                新建「{q.trim()}」
              </div>
            )}
          </div>
        </Float>
      )}
    </>
  );
}
