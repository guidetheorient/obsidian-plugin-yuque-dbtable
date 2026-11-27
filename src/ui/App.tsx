import { App, TFile, Notice } from "obsidian";
import { ConfigProvider, theme as antTheme } from "antd";
import zhCN from "antd/locale/zh_CN";
import "dayjs/locale/zh-cn";
import dayjs from "dayjs";

dayjs.locale("zh-cn");
import React, { useEffect, useRef, useState } from "react";
import { Database, Field, TYPE_ICON, ViewType } from "../types";
import {
  TableStore,
  countFilters,
  defaultView,
  fieldById,
  makeField,
  newRow,
  optionName,
  primaryField,
  queryRows,
  visibleFields,
} from "../data";
import { Float, Icon, ToolbarButton, Checkbox } from "./common";
import {
  FieldEditorPanel,
  FieldPanel,
  FilterPanel,
  GroupPanel,
  SortPanel,
  TypePicker,
  ViewMenu,
  viewIcon,
  NewViewMenu,
} from "./Panels";
import { Grid } from "./Grid";
import { RecordDetail } from "./RecordDetail";
import { Calendar, FormView, Gallery, Kanban } from "./Views";

type PanelKind = "field" | "filter" | "sort" | "group" | "view" | "rowheight" | "vset" | "addfield" | null;

export function DatabaseApp({
  app,
  store,
  embedded,
  file,
}: {
  app: App;
  store: TableStore;
  embedded: boolean;
  file: TFile | null;
}) {
  const [, force] = useState(0);
  useEffect(() => {
    const un = store.subscribe(() => force((n) => n + 1));
    return () => {
      un();
      store.flush();
    };
  }, [store]);

  const db = store.db;
  const view = store.view;
  const [panel, setPanel] = useState<{ kind: PanelKind; x: number; y: number } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(!!view.search);
  const [editField, setEditField] = useState<{ f: Field; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newView, setNewView] = useState<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const openPanel = (kind: PanelKind) => (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPanel({ kind, x: r.left, y: r.bottom + 6 });
  };

  const close = () => setPanel(null);


  const rowsShown = queryRows(db, view).reduce((n, g) => n + g.rows.length, 0);
  const activeFilterCount = countFilters(view.filters) + (view.search ? 1 : 0);
  const fields = visibleFields(db, view);

  const addRecord = () =>
    store.mutate(() => {
      const row = newRow(db.fields);
      db.records.push(row);
      setDetailId(row.id);
    });

  const newViewOfType = (type: ViewType, name: string) => {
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
        v.coverField = db.fields.find((z) => z.type === "image")?.id;
        v.coverFit = "cover";
      }
      if (type === "calendar") v.calendarDateField = db.fields.find((z) => z.type === "date")?.id;
      if (type === "form") v.formFieldIds = db.fields.map((f) => f.id);
      db.views.push(v);
      db.activeViewId = v.id;
    });
    close();
  };

  return (
    <ConfigProvider
      locale={zhCN}
      theme={{
        algorithm: antTheme.defaultAlgorithm,
        token: {
          colorPrimary: "#29ad76",
          colorText: "#262626",
          colorTextSecondary: "#585a5a",
          colorTextTertiary: "#8a8f8d",
          colorBorder: "#e7e9e8",
          colorBorderSecondary: "#eff0f0",
          borderRadius: 6,
          fontSize: 14,
          controlHeight: 32,
          boxShadow: "0 8px 16px 4px rgba(0,0,0,0.04)",
        },
      }}
    >
    <div className={"yq-db" + (embedded ? " is-embedded" : "")} ref={rootRef}>
      <div className="yq-viewbar">
        <button className="yq-view-pill" onClick={openPanel("view")}>
          <Icon name={viewIcon(view.type)} size={15} className="is-green" />
          <span className="yq-view-name">{view.name}</span>
          <span className="yq-pill-dots">
            <Icon name="more-horizontal" size={15} />
          </span>
        </button>
        <button
          className="yq-icon-btn yq-newview-btn"
          title="新建视图"
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setNewView({ x: r.left - 8, y: r.bottom + 6 });
          }}
        >
          <Icon name="plus" size={16} />
        </button>
        <div className="yq-viewbar-right">
          {store.readOnly ? (
            <span className="yq-badge">只读</span>
          ) : (
            <span className="yq-save-hint">
              <Icon name="cloud" size={13} /> 自动保存
            </span>
          )}
        </div>
      </div>

      <div className="yq-toolbar">
        <ToolbarButton icon="grid" label="表格配置" onClick={openPanel("field")} />
        <ToolbarButton
          icon="filter"
          label="筛选"
          badgeText={countFilters(view.filters) ? `${countFilters(view.filters)}个筛选` : undefined}
          active={!!view.filters.length}
          onClick={openPanel("filter")}
        />
        <ToolbarButton
          icon="layers"
          label="分组"
          active={!!view.groupBy}
          onClick={openPanel("group")}
        />
        <ToolbarButton
          icon="arrow-up-down"
          label="排序"
          badge={view.sorts.length}
          active={!!view.sorts.length}
          onClick={openPanel("sort")}
        />
        <ToolbarButton
          icon="rows-3"
          label="行高"
          active={view.rowHeight !== "short"}
          onClick={openPanel("rowheight")}
        />
        {searchOpen ? (
          <div className="yq-search">
            <Icon name="search" size={13} />
            <input
              autoFocus
              value={view.search}
              placeholder="搜索记录"
              onChange={(e) => store.update(() => (view.search = e.target.value))}
              onBlur={() => !view.search && setSearchOpen(false)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  store.update(() => (view.search = ""));
                  setSearchOpen(false);
                }
              }}
            />
            {!!view.search && (
              <button
                className="yq-icon-btn"
                onClick={() => {
                  store.update(() => (view.search = ""));
                  setSearchOpen(false);
                }}
              >
                <Icon name="x" size={12} />
              </button>
            )}
          </div>
        ) : (
          <ToolbarButton icon="search" label="搜索" onClick={() => setSearchOpen(true)} />
        )}
        <span className="yq-tb-sep" />
        <ToolbarButton icon="plus" label="添加记录" onClick={addRecord} />
        <div className="yq-toolbar-right">
          {view.type === "grid" && (
            <ToolbarButton icon="clipboard-list" label="生成表单" onClick={() => newViewOfType("form", "表单")} />
          )}
          {(view.type === "kanban" || view.type === "gallery" || view.type === "calendar") && (
            <ToolbarButton icon="settings" label="视图设置" onClick={openPanel("vset")} />
          )}
          <span className="yq-count">
            {rowsShown} 条记录
          </span>
        </div>
      </div>

      <div className="yq-content">
        {view.type === "grid" && (
          <Grid app={app} store={store} onOpenDetail={(id) => setDetailId(id)} />
        )}
        {view.type === "kanban" && (
          <Kanban app={app} store={store} onOpenDetail={(id) => setDetailId(id)} />
        )}
        {view.type === "gallery" && (
          <Gallery app={app} store={store} onOpenDetail={(id) => setDetailId(id)} />
        )}
        {view.type === "calendar" && (
          <Calendar app={app} store={store} onOpenDetail={(id) => setDetailId(id)} />
        )}
        {view.type === "form" && (
          <FormView app={app} store={store} onSubmitted={() => store.notify()} />
        )}
      </div>

      {detailId && db.records.some((r) => r.id === detailId) && (
        <RecordDetail
          app={app}
          store={store}
          rowId={detailId}
          onClose={() => setDetailId(null)}
          onNavigate={(id) => setDetailId(id)}
        />
      )}

      {panel?.kind === "field" && (
        <Float x={panel.x} y={panel.y} width={268} onClose={close} className="yq-fields-float">
          <FieldPanel
            store={store}
            onEditField={(f, a) => {
              setEditField({ f, x: a.x, y: a.y });
            }}
            onAddField={(a) => {
              setPanel({ kind: "addfield", x: a.x, y: a.y });
            }}
          />
        </Float>
      )}
      {panel?.kind === "addfield" && (
        <TypePicker
          x={panel.x}
          y={panel.y}
          withSearch
          onClose={close}
          onPick={(t) => {
            const f = makeField(t);
            store.mutate(() => db.fields.push(f));
            setEditField({ f, x: panel.x, y: panel.y });
          }}
        />
      )}
      {panel?.kind === "filter" && (
        <Float x={panel.x} y={panel.y} width={672} onClose={close}>
          <FilterPanel store={store} />
        </Float>
      )}
      {panel?.kind === "sort" && (
        <Float x={panel.x} y={panel.y} width={320} onClose={close}>
          <SortPanel store={store} />
        </Float>
      )}
      {panel?.kind === "group" && (
        <Float x={panel.x} y={panel.y} width={248} onClose={close}>
          <GroupPanel store={store} />
        </Float>
      )}
      {panel?.kind === "rowheight" && (
        <Float x={panel.x} y={panel.y} width={150} onClose={close}>
          <div className="yq-menu">
            {(
              [
                ["short", "低"],
                ["medium", "中"],
                ["tall", "高"],
              ] as ["short" | "medium" | "tall", string][]
            ).map(([k, n]) => (
              <button
                key={k}
                className="yq-menu-item"
                onClick={() => {
                  store.mutate(() => (view.rowHeight = k));
                  close();
                }}
              >
                <span className="yq-menu-icon">
                  {view.rowHeight === k && <Icon name="check" size={13} />}
                </span>
                <span className="yq-menu-label">{n}</span>
              </button>
            ))}
          </div>
        </Float>
      )}
      {panel?.kind === "view" && (
        <ViewMenu
          store={store}
          x={panel.x}
          y={panel.y}
          onClose={close}
          onRename={() => {
            close();
            setRenaming(true);
          }}
        />
      )}
      {panel?.kind === "vset" && <ViewSettings store={store} x={panel.x} y={panel.y} onClose={close} />}

      {renaming && (
        <Float x={window.innerWidth / 2 - 140} y={160} width={280} onClose={() => setRenaming(false)}>
          <div className="yq-panel">
            <div className="yq-panel-head">重命名视图</div>
            <div className="yq-panel-body">
              <input
                className="yq-input is-block"
                autoFocus
                defaultValue={view.name}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const v = (e.target as HTMLInputElement).value.trim();
                    if (v) store.mutate(() => (view.name = v));
                    setRenaming(false);
                  }
                  if (e.key === "Escape") setRenaming(false);
                }}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== view.name) store.mutate(() => (view.name = v));
                  setRenaming(false);
                }}
              />
            </div>
          </div>
        </Float>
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

      {newView && (
        <NewViewMenu
          store={store}
          x={newView.x}
          y={newView.y}
          onClose={() => setNewView(null)}
        />
      )}
    </div>
    </ConfigProvider>
  );
}

function ViewSettings({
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
  const view = store.view;
  const selFields = db.fields.filter((f) => f.type !== "formula");

  return (
    <Float x={x} y={y} width={280} onClose={onClose} className="yq-vset">
      <div className="yq-panel">
        <div className="yq-panel-head">视图设置</div>
        <div className="yq-panel-body">
          {view.type === "kanban" && (
            <>
              <label className="yq-label">分组字段</label>
              <select
                className="yq-select is-block"
                value={view.kanbanField || ""}
                onChange={(e) => store.mutate(() => (view.kanbanField = e.target.value))}
              >
                {db.fields
                  .filter((f) => ["select", "status", "user", "text"].includes(f.type))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
              <label className="yq-label">卡片显示的字段</label>
              <div className="yq-check-list">
                {selFields.map((f) => {
                  const on = (view.kanbanProps || []).includes(f.id);
                  return (
                    <label key={f.id} className="yq-check-row">
                      <Checkbox
                        checked={on}
                        onChange={(v) =>
                          store.mutate(() => {
                            const arr = new Set(view.kanbanProps || []);
                            if (v) arr.add(f.id);
                            else arr.delete(f.id);
                            view.kanbanProps = Array.from(arr);
                          })
                        }
                      />
                      {f.name}
                    </label>
                  );
                })}
              </div>
            </>
          )}
          {view.type === "gallery" && (
            <>
              <label className="yq-label">封面字段</label>
              <select
                className="yq-select is-block"
                value={view.coverField || ""}
                onChange={(e) => store.mutate(() => (view.coverField = e.target.value || undefined))}
              >
                <option value="">无封面</option>
                {db.fields
                  .filter((f) => ["image", "attachment"].includes(f.type))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
              <label className="yq-label">封面显示</label>
              <div className="yq-seg">
                {(
                  [
                    ["cover", "裁剪"],
                    ["contain", "适应"],
                  ] as ["cover" | "contain", string][]
                ).map(([k, n]) => (
                  <button
                    key={k}
                    className={"yq-seg-btn" + (view.coverFit === k ? " is-on" : "")}
                    onClick={() => store.mutate(() => (view.coverFit = k))}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <label className="yq-label">卡片显示的字段</label>
              <div className="yq-check-list">
                {selFields.map((f) => {
                  const on = (view.galleryProps || []).includes(f.id);
                  return (
                    <label key={f.id} className="yq-check-row">
                      <Checkbox
                        checked={on}
                        onChange={(v) =>
                          store.mutate(() => {
                            const arr = new Set(view.galleryProps || []);
                            if (v) arr.add(f.id);
                            else arr.delete(f.id);
                            view.galleryProps = Array.from(arr);
                          })
                        }
                      />
                      {f.name}
                    </label>
                  );
                })}
              </div>
            </>
          )}
          {view.type === "calendar" && (
            <>
              <label className="yq-label">日期字段</label>
              <select
                className="yq-select is-block"
                value={view.calendarDateField || ""}
                onChange={(e) => store.mutate(() => (view.calendarDateField = e.target.value))}
              >
                {db.fields
                  .filter((f) => ["date", "createdTime", "modifiedTime"].includes(f.type))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
              <label className="yq-label">颜色依据</label>
              <select
                className="yq-select is-block"
                value={view.calendarColorField || ""}
                onChange={(e) => store.mutate(() => (view.calendarColorField = e.target.value || undefined))}
              >
                <option value="">默认</option>
                {db.fields
                  .filter((f) => ["select", "status"].includes(f.type))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
            </>
          )}
          {view.type === "form" && (
            <>
              <label className="yq-label">表单标题</label>
              <input
                className="yq-input is-block"
                value={view.formTitle || ""}
                onChange={(e) => store.update(() => (view.formTitle = e.target.value))}
              />
              <label className="yq-label">说明</label>
              <textarea
                className="yq-input is-block"
                rows={2}
                value={view.formDesc || ""}
                onChange={(e) => store.update(() => (view.formDesc = e.target.value))}
              />
              <label className="yq-label">提交按钮</label>
              <input
                className="yq-input is-block"
                value={view.formSubmitText || ""}
                onChange={(e) => store.update(() => (view.formSubmitText = e.target.value))}
              />
            </>
          )}
        </div>
      </div>
    </Float>
  );
}
