import { App } from "obsidian";
import React, { useState } from "react";
import { Field, TYPE_ICON } from "../types";
import { TableStore, cellRawText, cellValue, makeField } from "../data";
import { CellEditor, CellView } from "./Cells";
import { Icon } from "./common";
import { TypePicker } from "./Panels";

/** 空值占位：语雀详情里显示「请输入」 */
const PLACEHOLDER: Record<string, string> = {
  text: "请输入",
  longtext: "请输入",
  number: "请输入",
  select: "请选择",
  multiselect: "请选择",
  status: "请选择",
  date: "请选择日期",
  user: "请选择",
  link: "请输入链接",
  image: "请上传图片",
  attachment: "请上传附件",
  rating: "请评分",
  progress: "请输入",
  checkbox: "请选择",
  formula: "自动计算",
  autoNumber: "自动编号",
  createdTime: "自动记录",
  modifiedTime: "自动记录",
};

export function RecordDetail({
  app,
  store,
  rowId,
  onClose,
  onNavigate,
}: {
  app: App;
  store: TableStore;
  rowId: string;
  onClose: () => void;
  onNavigate: (id: string) => void;
}) {
  const db = store.db;
  const row = db.records.find((r) => r.id === rowId);
  const [editing, setEditing] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null);
  if (!row) return null;

  const primary = db.fields.find((f) => f.isPrimary) || db.fields[0];
  const rest = db.fields.filter((f) => f.id !== primary?.id);
  const editable = (f: Field) =>
    !["createdTime", "modifiedTime", "autoNumber", "formula"].includes(f.type);

  const renderCell = (f: Field) =>
    editing === f.id && editable(f) ? (
      <CellEditor
        app={app}
        store={store}
        field={f}
        row={row}
        onDone={() => setEditing(null)}
        onCancel={() => setEditing(null)}
      />
    ) : (
      <CellView app={app} store={store} field={f} row={row} />
    );

  const isEmpty = (f: Field) => {
    const v = cellValue(db, f, row);
    if (v === undefined || v === null || v === "") return true;
    if (Array.isArray(v)) return v.length === 0;
    if (f.type === "rating" || f.type === "progress") return !Number(v);
    return false;
  };

  const goto = (delta: number) => {
    const i = db.records.indexOf(row);
    const next = db.records[i + delta];
    if (next) {
      setEditing(null);
      onNavigate(next.id);
    }
  };

  return (
    <div className="yq-detail">
      <div className="yq-detail-head">
        <div
          className="yq-detail-title"
          onClick={() => {
            if (primary && editable(primary) && !store.readOnly) {
              store.snapshot();
              setEditing(primary.id);
            }
          }}
        >
          {editing === primary?.id ? (
            renderCell(primary)
          ) : (
            <span>{cellRawText(db, primary, row) || "未命名记录"}</span>
          )}
        </div>
        <div className="yq-detail-actions">
          <button className="yq-icon-btn" title="上一条" onClick={() => goto(-1)}>
            <Icon name="chevron-up" size={16} />
          </button>
          <button className="yq-icon-btn" title="下一条" onClick={() => goto(1)}>
            <Icon name="chevron-down" size={16} />
          </button>
          <button
            className="yq-icon-btn"
            title="删除记录"
            onClick={() => {
              store.mutate(() => (db.records = db.records.filter((r) => r.id !== row.id)));
              onClose();
            }}
          >
            <Icon name="trash-2" size={15} />
          </button>
          <button className="yq-icon-btn" title="关闭" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
      </div>

      <div className="yq-detail-body">
        {rest.map((f) => (
          <div className="yq-detail-row" key={f.id}>
            <div className="yq-detail-label">
              <Icon name={TYPE_ICON[f.type]} size={14} />
              <span>{f.name}</span>
            </div>
            <div
              className={"yq-detail-val" + (editing === f.id ? " is-editing" : "")}
              onClick={() => {
                if (editable(f) && !store.readOnly && editing !== f.id) {
                  store.snapshot();
                  setEditing(f.id);
                }
              }}
            >
              {editing === f.id ? (
                renderCell(f)
              ) : isEmpty(f) ? (
                <span className="yq-detail-ph">{PLACEHOLDER[f.type] || "请输入"}</span>
              ) : (
                renderCell(f)
              )}
            </div>
          </div>
        ))}

        <div className="yq-detail-addfield" onClick={(e) => setPicker({ x: e.clientX, y: e.clientY })}>
          <Icon name="plus" size={14} /> 新增字段
        </div>

        <div className="yq-detail-bodytext">点击输入正文内容</div>
      </div>

      {picker && (
        <TypePicker
          x={picker.x}
          y={picker.y}
          withSearch
          onClose={() => setPicker(null)}
          onPick={(t) => {
            store.mutate((d) => d.fields.push(makeField(t)));
            setPicker(null);
          }}
        />
      )}
    </div>
  );
}
