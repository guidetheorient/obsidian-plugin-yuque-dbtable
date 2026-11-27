// 体积探针：量不同 antd 版本 + 不同用法组合的打包体积
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const PROBE = `
import { ConfigProvider, Tooltip } from "antd";
export const A = { ConfigProvider, Tooltip };
`;

const PROBE_BATCH1 = `
import { ConfigProvider, Tooltip, Select, DatePicker, InputNumber, Rate, Progress, Dropdown, Popover, Input } from "antd";
export const B = { ConfigProvider, Tooltip, Select, DatePicker, InputNumber, Rate, Progress, Dropdown, Popover, Input };
`;

const common = {
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2020",
  minify: true,
  treeShaking: true,
  logLevel: "warning",
  define: { "process.env.NODE_ENV": '"production"' },
  external: ["react", "react-dom", "dayjs"],
};

async function measure(name, entry) {
  const outfile = `.tmp-test/probe-${name}.js`;
  await build({ ...common, entryPoints: [entry], outfile });
  const code = readFileSync(outfile);
  return { kb: statSync(outfile).size / 1024, gz: gzipSync(code, { level: 9 }).length / 1024 };
}

const A = await measure("A", resolve("tests/probe-a.ts"));
const B = await measure("B", resolve("tests/probe-b.ts"));
console.log(`antd ${process.env.ANTD_VER || "?"}`);
console.log(`  A 当前用法(仅 ConfigProvider+Tooltip)      : ${A.kb.toFixed(0)} KB  gzip ${A.gz.toFixed(0)} KB`);
console.log(`  B 批次1用法(+Select/DatePicker/InputNumber/ : ${B.kb.toFixed(0)} KB  gzip ${B.gz.toFixed(0)} KB`);
console.log(`    Rate/Progress/Dropdown/Popover/Input)`);
console.log(`  react+react-dom 底噪(外置)                 : ~139 KB (minify)`);
