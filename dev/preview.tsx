import { createRoot } from "react-dom/client";
import { DatabaseApp } from "../src/ui/App";
import { TableStore, normalizeDatabase } from "../src/data";

const app: any = {
  vault: {
    getFiles: () => [],
    getAbstractFileByPath: () => null,
    getResourcePath: (p: string) => p,
    adapter: { write: async () => {}, read: async () => "" },
    modify: async () => {},
    create: async () => null,
  },
  workspace: {
    openLinkText: () => {},
    getLeaf: () => ({ openFile: async () => {} }),
    trigger: () => {},
  },
};

declare const __DEMO__: any;

const db = normalizeDatabase(__DEMO__, "示例数据表");
const params = new URLSearchParams(location.search);
const vi = Number(params.get("v") || 0);
if (db.views[vi]) db.activeViewId = db.views[vi].id;

const store = new TableStore(app, "demo.dbtable", db);
(globalThis as any).__store = store;

const root = createRoot(document.getElementById("app")!);
root.render(<DatabaseApp app={app} store={store} embedded={false} file={null} />);

if (params.get("dark")) document.body.className = "theme-dark";

if (params.get("detail")) {
  setTimeout(() => {
    (document.querySelector(".yq-row-expand") as HTMLElement)?.click();
  }, 200);
}

const act = params.get("act");
if (act) {
  setTimeout(() => {
    const clickText = (t: string) => {
      const b = Array.from(document.querySelectorAll("button")).find((x) =>
        (x.textContent || "").trim().startsWith(t)
      );
      b?.click();
    };
    if (act === "filter") clickText("筛选");
    if (act === "field") clickText("表格配置");
    if (act === "view") (document.querySelector(".yq-view-pill") as HTMLElement)?.click();
    if (act === "sort") clickText("排序");
    if (act === "group") clickText("分组");
    if (act === "edit") {
      const cells = document.querySelectorAll(".yq-row .yq-cell");
      (cells[1] as HTMLElement)?.click();
    }
    if (act === "edittext") {
      const cells = document.querySelectorAll(".yq-row .yq-cell");
      (cells[0] as HTMLElement)?.click();
    }
    if (act === "header") (document.querySelector(".yq-th") as HTMLElement)?.click();
    if (act === "fieldtype") {
      (document.querySelector(".yq-th") as HTMLElement)?.click();
      setTimeout(() => {
        const b = Array.from(document.querySelectorAll("button")).find(
          (x) => (x.textContent || "").trim() === "编辑字段"
        );
        (b as HTMLElement)?.click();
        setTimeout(
          () => (document.querySelector(".yq-type-row") as HTMLElement)?.click(),
          350
        );
      }, 350);
    }
    if (act === "rowheight") clickText("行高");
    if (act === "addrecord") clickText("添加记录");
  }, 200);
}
