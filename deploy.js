const fs = require("fs");
const path = require("path");

const dst =
  "C:/Users/chris/Documents/deepseek-harness/yuque-db-workspace/yuque-db-vault-dsh/.obsidian/plugins/yuque-database";
fs.mkdirSync(dst, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) {
  fs.copyFileSync(f, path.join(dst, f));
  console.log("  " + f + "  " + (fs.statSync(f).size / 1024).toFixed(1) + " KB");
}
console.log("deployed to " + dst);
