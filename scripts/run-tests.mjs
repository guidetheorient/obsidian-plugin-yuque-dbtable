// 用 esbuild 把 TS 源码和测试打成一个 ESM bundle，再用 node --test 跑。
// 注意：这里直接调用 esbuild 二进制（spawnSync + stdio: inherit），
// 不走 esbuild 的 JS API —— JS API 要 spawn 服务进程 + stdio 管道，沙箱下会 EPERM。
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const exe = resolve(root, "node_modules/@esbuild/win32-x64/esbuild.exe");
mkdirSync(resolve(root, ".tmp-test"), { recursive: true });

const b = spawnSync(
  exe,
  [
    "tests/data.test.mjs",
    "--bundle",
    "--format=esm",
    "--platform=node",
    "--target=node20",
    "--log-level=warning",
    "--outfile=.tmp-test/data.test.mjs",
    "--alias:obsidian=./tests/stubs/obsidian.ts",
  ],
  { cwd: root, stdio: "inherit" }
);
if (b.status !== 0) {
  console.error("[test] bundle failed:", b.status);
  process.exit(b.status ?? 1);
}

const r = spawnSync(
  process.execPath,
  ["--test", "--test-isolation=none", ".tmp-test/data.test.mjs"],
  { cwd: root, stdio: "inherit" }
);
process.exit(r.status ?? 1);
