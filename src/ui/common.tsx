import { setIcon } from "obsidian";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function Icon({
  name,
  size,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.empty?.();
      ref.current.innerHTML = "";
      setIcon(ref.current, name);
    }
  }, [name]);
  return (
    <span
      ref={ref}
      className={"yq-ico " + (className || "")}
      style={size ? { fontSize: size, width: size, height: size } : undefined}
    />
  );
}

export function useOutsideClose(
  ref: React.RefObject<HTMLElement>,
  onClose: () => void,
  active = true
) {
  useEffect(() => {
    if (!active) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current && ref.current.contains(t)) return;
      // 点击任何浮层内部都不关闭，避免嵌套浮层互相误关
      if (t.closest && t.closest(".yq-float")) return;
      // antd 的浮层是 portal 出来的，也算「内部点击」，不能误关
      if (
        t.closest &&
        t.closest(
          ".ant-select-dropdown, .ant-picker-dropdown, .ant-dropdown, .ant-popover, .ant-tooltip"
        )
      )
        return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const t = window.setTimeout(() => document.addEventListener("mousedown", onDown, true), 0);
    document.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [onClose, active]);
}

/** 语雀那种细「+」（两条 1.2px 线，不是 lucide 的粗笔画） */
export function ThinPlus({ size = 14 }: { size?: number }) {
  return (
    <svg
      className="yq-thin-plus"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path d="M8 2.6v10.8M2.6 8h10.8" stroke="currentColor" strokeWidth={1.2} strokeLinecap="round" />
    </svg>
  );
}

export function Float({
  x,
  y,
  width,
  onClose,
  children,
  className,
  align = "left",
}: {
  x: number;
  y: number;
  width?: number;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y, ready: false });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let left = x;
    if (align === "right") left = x - r.width;
    if (align === "center") left = x - r.width / 2;
    let top = y;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (left + r.width > vw - 8) left = vw - r.width - 8;
    if (left < 8) left = 8;
    if (top + r.height > vh - 8) top = Math.max(8, y - r.height - 4);
    setPos({ left, top, ready: true });
  }, [x, y, align]);
  useOutsideClose(ref, onClose);
  return createPortal(
    <div
      ref={ref}
      className={"yq-float " + (className || "")}
      style={{ left: pos.left, top: pos.top, width, visibility: pos.ready ? "visible" : "hidden" }}
      onContextMenu={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  );
}

export interface MenuItem {
  label?: string;
  icon?: string;
  /** 图标额外类名，例如 is-red 让「文本颜色」的 A 变红（对齐语雀） */
  iconClass?: string;
  hint?: string;
  /** 自定义图标节点（优先于 icon） */
  node?: React.ReactNode;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onClick?: () => void;
  children?: React.ReactNode;
}

export function MenuList({
  items,
  onClose,
  className,
}: {
  items: MenuItem[];
  onClose?: () => void;
  className?: string;
}) {
  return (
    <div className={"yq-menu " + (className || "")}>
      {items.map((it, i) =>
        it.divider ? (
          <div key={i} className="yq-menu-divider" />
        ) : (
          <button
            key={i}
            className={
              "yq-menu-item" +
              (it.danger ? " is-danger" : "") +
              (it.disabled ? " is-disabled" : "")
            }
            disabled={it.disabled}
            onClick={() => {
              if (it.disabled) return;
              it.onClick?.();
              onClose?.();
            }}
          >
            <span className={"yq-menu-icon" + (it.iconClass ? " " + it.iconClass : "")}>
              {it.checked ? (
                <Icon name="check" />
              ) : it.node ? (
                it.node
              ) : it.icon ? (
                <Icon name={it.icon} />
              ) : null}
            </span>
            <span className="yq-menu-label">{it.label}</span>
            {it.hint && <span className="yq-menu-hint">{it.hint}</span>}
          </button>
        )
      )}
    </div>
  );
}

export function useMenuState<T = void>() {
  const [menu, setMenu] = useState<{ x: number; y: number; data?: T } | null>(null);
  const open = useCallback((e: { clientX: number; clientY: number } | DOMRect, data?: T) => {
    const x = "clientX" in e ? e.clientX : e.left;
    const y = "clientY" in e ? e.clientY : e.bottom + 4;
    setMenu({ x, y, data });
  }, []);
  const close = useCallback(() => setMenu(null), []);
  return { menu, open, close };
}

export function ToolbarButton({
  icon,
  label,
  active,
  onClick,
  title,
  disabled,
  badge,
  badgeText,
}: {
  icon?: string;
  label?: string;
  active?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
  disabled?: boolean;
  badge?: number;
  badgeText?: string;
}) {
  return (
    <button
      className={"yq-tb-btn" + (active ? " is-active" : "")}
      onClick={onClick}
      title={title || label}
      disabled={disabled}
    >
      {icon && <Icon name={icon} size={14} />}
      {label && <span className="yq-tb-label">{label}</span>}
      {!!badge && <span className="yq-tb-badge">{badge}</span>}
      {!!badgeText && <span className="yq-tb-badge-text">{badgeText}</span>}
    </button>
  );
}

export function Checkbox({
  checked,
  onChange,
  indeterminate,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (v: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="yq-checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/**
 * D09/F04：删除类操作的二次确认。
 * 语雀的删除菜单是红字，且真正执行前会再问一次（危险操作统一走这里）。
 */
export function Confirm({
  title,
  desc,
  okText = "删除",
  onCancel,
  onOk,
}: {
  title: string;
  desc?: string;
  okText?: string;
  onCancel: () => void;
  onOk: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return createPortal(
    <div className="yq-confirm-mask" onMouseDown={onCancel}>
      <div className="yq-confirm" onMouseDown={(e) => e.stopPropagation()}>
        <div className="yq-confirm-title">{title}</div>
        {desc && <div className="yq-confirm-desc">{desc}</div>}
        <div className="yq-confirm-foot">
          <button className="yq-btn" onClick={onCancel}>
            取消
          </button>
          <button className="yq-btn is-danger" onClick={onOk}>
            {okText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function EmptyState({ title, desc }: { title: string; desc?: string }) {
  return (
    <div className="yq-empty">
      <div className="yq-empty-title">{title}</div>
      {desc && <div className="yq-empty-desc">{desc}</div>}
    </div>
  );
}

export function tip(text: string) {
  return text;
}
