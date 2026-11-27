import {
  App,
  FuzzySuggestModal,
  MarkdownPostProcessorContext,
  MarkdownRenderChild,
  Notice,
  Plugin,
  TFile,
  TFolder,
  FileView,
  WorkspaceLeaf,
  normalizePath,
} from "obsidian";
import * as React from "react";
import { createRoot, Root } from "react-dom/client";
import { createDatabase, findDatabaseFiles, normalizeDatabase, TableStore } from "./data";
import { DatabaseApp } from "./ui/App";

export const VIEW_TYPE = "yuque-database-view";
const EXT = "dbtable";

class FilePicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private onPick: (f: TFile) => void) {
    super(app);
    this.setPlaceholder("选择要打开的数据表…");
  }
  getItems(): TFile[] {
    return findDatabaseFiles(this.app);
  }
  getItemText(f: TFile): string {
    return f.path;
  }
  onChooseItem(f: TFile): void {
    this.onPick(f);
  }
}

export class DatabaseFileView extends FileView {
  plugin: YuqueDatabasePlugin;
  store: TableStore | null = null;
  root: Root | null = null;
  loadedPath = "";

  constructor(leaf: WorkspaceLeaf, plugin: YuqueDatabasePlugin) {
    super(leaf);
    this.plugin = plugin;
    this.navigation = true;
    this.allowNoFile = true;
  }

  getViewType() {
    return VIEW_TYPE;
  }
  getIcon() {
    return "table";
  }
  getDisplayText() {
    if (this.file) return this.file.basename;
    if (this.loadedPath) {
      const p = this.loadedPath.split("/").pop() || this.loadedPath;
      return p.replace(/\.dbtable$/, "");
    }
    return "数据表";
  }
  canAcceptExtension(extension: string) {
    return extension === EXT;
  }

  async onOpen(): Promise<void> {
    const f = this.file as TFile | null;
    if (f) await this.loadFile(f);
  }

  async onLoadFile(file: TFile): Promise<void> {
    if (!this.file) this.file = file;
    await this.loadFile(file);
  }

  getState() {
    const base = super.getState() as any;
    base.file = this.file?.path || this.loadedPath || base.file || "";
    return base;
  }

  async onUnloadFile(file: TFile): Promise<void> {
    this.store?.flush();
    this.store = null;
    this.unmount();
  }

  async onRename(file: TFile): Promise<void> {
    this.store && (this.store.path = file.path);
    this.app.workspace.requestSaveLayout();
  }

  private unmount() {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
  }

  async loadFile(file: TFile) {
    if (this.loadedPath === file.path && this.root) return;
    this.loadedPath = file.path;
    this.unmount();
    let db;
    try {
      const text = await this.app.vault.adapter.read(file.path);
      db = normalizeDatabase(JSON.parse(text), file.basename);
    } catch (e) {
      void this.plugin.log("loadFile parse FAILED: " + (e as Error)?.message);
      this.contentEl.createDiv({
        cls: "yq-error",
        text: "数据表文件解析失败：" + (e as Error).message,
      });
      return;
    }
    this.store = new TableStore(this.app, file.path, db);
    this.addAction("save", "立即保存", () => {
      this.store?.flush();
      new Notice("已保存");
    });
    this.addAction("rotate-ccw", "撤销", () => this.store?.undo());
    this.addAction("rotate-cw", "重做", () => this.store?.redo());

    // 撤销 / 重做快捷键：注册在 Obsidian 组件的 dom 事件里（不依赖 React，焦点在 body 上也能收）
    this.registerDomEvent(document, "keydown", (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== "z" && k !== "y") return;
      const t = e.target as HTMLElement | null;
      // 输入框里不抢浏览器原生撤销；但格子自己的编辑框（Enter 后焦点可能还在里面）要接管
      const inCellEditor = !!t?.closest?.(".yq-cell-editing");
      if (!inCellEditor && t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // 只处理当前激活的这个数据表视图，避免多开时同时撤销
      if (this.app.workspace.activeLeaf?.view !== this) return;
      e.preventDefault();
      e.stopPropagation();
      if (k === "y" || (k === "z" && e.shiftKey)) this.store?.redo();
      else this.store?.undo();
    });

    const host = this.contentEl.createDiv({ cls: "yq-root-host yq-file-host" });
    try {
      this.root = createRoot(host);
      this.root.render(
        React.createElement(DatabaseApp, {
          app: this.app,
          store: this.store,
          embedded: false,
          file,
        })
      );
    } catch (e) {
      void this.plugin.log("render FAILED: " + (e as Error)?.message + "\n" + (e as Error)?.stack);
      console.error("[yuque-database] render failed", e);
      host.createDiv({ cls: "yq-error", text: "渲染失败：" + (e as Error).message });
    }
    this.plugin.lastPath = file.path;
    void this.plugin.saveData({ lastPath: file.path });
    (this.leaf as any)?.updateHeader?.();
    this.app.workspace.trigger("layout-change");
    void this.plugin.log("loaded ok, file=" + (this.file?.path ?? "null"));
  }

  async onClose(): Promise<void> {
    this.store?.flush();
    this.unmount();
  }
}

class EmbedChild extends MarkdownRenderChild {
  root: Root | null = null;
  constructor(
    el: HTMLElement,
    private plugin: YuqueDatabasePlugin,
    private source: string
  ) {
    super(el);
  }

  async onload() {
    const src = this.source.trim();
    if (!src) return;
    let db = null;
    let path = "";
    if (src.startsWith("{")) {
      try {
        db = normalizeDatabase(JSON.parse(src), "内联数据表");
      } catch {
        this.containerEl.createDiv({ cls: "yq-error", text: "内联数据表 JSON 解析失败" });
        return;
      }
    } else {
      path = normalizePath(src.replace(/^\[\[|\]\]$/g, "").replace(/\.md$/, "") + (src.endsWith("." + EXT) ? "" : "." + EXT));
      const af = this.plugin.app.vault.getAbstractFileByPath(path);
      if (!(af instanceof TFile)) {
        this.containerEl.createDiv({ cls: "yq-error", text: `找不到数据表文件：${path}` });
        return;
      }
      try {
        db = normalizeDatabase(JSON.parse(await this.plugin.app.vault.read(af)), af.basename);
      } catch (e) {
        this.containerEl.createDiv({ cls: "yq-error", text: "解析失败：" + (e as Error).message });
        return;
      }
    }
    const store = new TableStore(this.plugin.app, path, db);
    store.readOnly = src.startsWith("{");
    const host = this.containerEl.createDiv({ cls: "yq-root-host yq-embedded" });
    this.root = createRoot(host);
    this.root.render(
      React.createElement(DatabaseApp, { app: this.plugin.app, store, embedded: true, file: null })
    );
  }

  onunload() {
    this.root?.unmount();
    this.root = null;
  }
}

export default class YuqueDatabasePlugin extends Plugin {
  lastPath = "";

  async onload() {
    try {
      const data: any = (await this.loadData()) || {};
      this.lastPath = data.lastPath || "";
    } catch {}
    this.app.workspace.onLayoutReady(() => void this.restoreEmptyLeaves());
    this.registerView(VIEW_TYPE, (leaf) => new DatabaseFileView(leaf, this));
    await this.log("--- onload ---");
    try {
      this.registerExtensions([EXT], VIEW_TYPE);
      await this.log("registerExtensions ok");
    } catch (e) {
      await this.log("registerExtensions FAILED: " + (e as Error)?.message + "\n" + (e as Error)?.stack);
      console.warn("[yuque-database] registerExtensions 不可用", e);
    }

    // 兜底：无论扩展名有没有被正确关联，只要打开了 .dbtable 就切到本视图
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (!file || file.extension !== EXT) return;
            const leaf = this.app.workspace.getMostRecentLeaf();
        if (!leaf) return;
        if (leaf.view.getViewType() === VIEW_TYPE) {
          const v = leaf.view as DatabaseFileView;
          if (v.loadedPath !== file.path) void v.loadFile(file);
          return;
        }
        void leaf.setViewState({ type: VIEW_TYPE, state: { file: file.path } });
      })
    );

    this.registerMarkdownCodeBlockProcessor("dbtable", (source, el, ctx) => {
      ctx.addChild(new EmbedChild(el, this, source));
    });

    this.addRibbonIcon("table", "新建数据表", () => this.createNew(false));
    this.addRibbonIcon("table-2", "打开数据表", () => this.openPicker());

    this.addCommand({
      id: "new-database",
      name: "新建数据表",
      callback: () => this.createNew(false),
    });
    this.addCommand({
      id: "new-database-sample",
      name: "新建示例数据表",
      callback: () => this.createNew(true),
    });
    this.addCommand({
      id: "open-database",
      name: "打开数据表",
      callback: () => this.openPicker(),
    });
    this.addCommand({
      id: "open-as-database",
      name: "用数据表视图打开当前文件",
      checkCallback: (checking) => {
        const f = this.app.workspace.getActiveFile();
        if (!f || f.extension !== EXT) return false;
        if (!checking) this.openInView(f);
        return true;
      },
    });
    this.addCommand({
      id: "insert-database",
      name: "在当前文档插入数据表",
      editorCallback: (editor) => this.openPicker(async (f) => {
        const link = `\n\`\`\`dbtable\n${f.path}\n\`\`\`\n`;
        editor.replaceSelection(link);
      }),
    });
  }

  async log(msg: string) {
    if (!(window as any).__YQ_DEBUG) return;
    try {
      const line = `[${new Date().toISOString().slice(11, 23)}] ${msg}\n`;
      await this.app.vault.adapter.append(
        ".obsidian/plugins/yuque-database/debug.log",
        line
      );
    } catch {}
  }

  async restoreEmptyLeaves() {
    if (!this.lastPath) return;
    const af = this.app.vault.getAbstractFileByPath(this.lastPath);
    if (!(af instanceof TFile)) return;
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      const v = leaf.view as DatabaseFileView;
      if (!v.loadedPath) {
        v.file = af;
        await v.loadFile(af);
      }
    }
  }

  async openInView(file: TFile) {
    await this.log("openInView " + file.path);
    try {
      const leaf = this.app.workspace.getLeaf(false);
      await leaf.openFile(file);
      await this.log(
        "after openFile: leafView=" + leaf.view.getViewType() +
        " active=" + this.app.workspace.activeLeaf?.view.getViewType()
      );
    } catch (e) {
      await this.log("setViewState FAILED: " + (e as Error)?.message + "\n" + (e as Error)?.stack);
    }
  }

  openPicker(after?: (f: TFile) => void) {
    new FilePicker(this.app, async (f) => {
      if (after) return after(f);
      await this.openInView(f);
    }).open();
  }

  async createNew(withSample: boolean) {
    const base = withSample ? "示例数据表" : "未命名数据表";
    const folder =
      this.app.workspace.getActiveFile()?.parent?.path ||
      (this.app.vault.getAbstractFileByPath("数据表") instanceof TFolder ? "数据表" : "");
    let name = base;
    let path = normalizePath((folder ? folder + "/" : "") + name + "." + EXT);
    let i = 1;
    while (this.app.vault.getAbstractFileByPath(path)) {
      name = `${base} ${i++}`;
      path = normalizePath((folder ? folder + "/" : "") + name + "." + EXT);
    }
    const db = createDatabase(name, withSample);
    const file = await this.app.vault.create(path, JSON.stringify(db, null, 2));
    await this.openInView(file);
  }

  onunload() {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE);
  }
}
