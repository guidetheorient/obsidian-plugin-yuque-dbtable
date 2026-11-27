// L2 交互测试：启动带调试端口的 Obsidian，逐个跑 obs-*.mjs 用例
// 每个用例脚本自己负责断言；这里只负责串行执行并汇总退出码
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve("..");
const SHELL = "powershell.exe";

const cases = [
  { name: "表格配置面板", ps: "obs-cfg.ps1" },
  { name: "拖拽排序(dnd-kit)", ps: "obs-drag2.ps1" },
  { name: "筛选面板", ps: "obs-filter.ps1" },
  { name: "浮层溢出检查", ps: "obs-ovf.ps1" },
  { name: "计算样式快照", ps: "obs-cm2.ps1" },
];

let failed = 0;
for (const c of cases) {
  const ps = resolve(ROOT, c.ps);
  if (!existsSync(ps)) {
    console.log(`SKIP  ${c.name}（缺 ${c.ps}）`);
    continue;
  }
  console.log(`\n=== ${c.name} ===`);
  const r = spawnSync(SHELL, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps], {
    stdio: "inherit",
    cwd: ROOT,
  });
  if (r.status !== 0) {
    failed++;
    console.log(`FAIL  ${c.name}`);
  } else {
    console.log(`PASS  ${c.name}`);
  }
}
console.log(`\nUI 用例：${cases.length - failed} 通过 / ${failed} 失败`);
process.exit(failed ? 1 : 0);
