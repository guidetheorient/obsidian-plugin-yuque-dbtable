// 一键构建（免提权）：check:css → 测试 → esbuild → deploy
// 用法：node scripts/build-all.mjs
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const steps = [
  ["check:css", [resolve(root, "scripts/check-css-spec.mjs")]],
  ["test", [resolve(root, "scripts/run-tests.mjs")]],
  ["build", [resolve(root, "scripts/build-raw.mjs")]],
  ["deploy", [resolve(root, "deploy.js")]],
];

for (const [name, args] of steps) {
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`[build-all] step "${name}" failed with`, r.status);
    process.exit(r.status ?? 1);
  }
}
console.log("[build-all] done");
