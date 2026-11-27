/**
 * 检查：所有渲染在 <button> 上的组件类，其尺寸声明（height/padding/font-size/...）
 * 必须用 ≥0,2,0 的选择器，否则会被 Obsidian 自带的 button 重置（0,1,1）压掉。
 *
 * 背景：Obsidian 的 `button` 默认样式权重是 0,1,1（button:not(.clickable-icon)），
 * 而 `.yq-xxx` 单类选择器只有 0,1,0 —— height/padding/font-size 会被清成 auto/0。
 * 2026-11-23 因为这个 bug，菜单项实际高度只有 21px（行高）而不是写的 32px。
 *
 * 用法：node scripts/check-css-spec.mjs
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir, out = []) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if ([".tsx", ".ts"].includes(extname(p))) out.push(p);
  }
  return out;
};

// 1) 收集所有用在 <button> 上的类名
const btnClasses = new Set();
for (const file of walk(join(root, "src"))) {
  const src = readFileSync(file, "utf8");
  const re = /<button\b[^>]*className=\{?["'`]([^"'`{]+)["'`]/g;
  let m;
  while ((m = re.exec(src))) m[1].split(/\s+/).filter(Boolean).forEach((c) => btnClasses.add(c));
}

// 2) 扫描 css，找出"单类选择器 + 尺寸属性"的规则
const css = readFileSync(join(root, "styles.css"), "utf8");
const props = ["height", "padding", "padding-left", "padding-right", "padding-top", "padding-bottom",
  "font-size", "line-height", "gap", "min-height", "width"];
const bad = [];
const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
let r;
while ((r = ruleRe.exec(css))) {
  const sel = r[1].trim().replace(/\s+/g, " ");
  const body = r[2];
  if (sel.startsWith("@") || sel.includes("@")) continue;
  const hit = props.filter((p) => new RegExp(`(^|;|\\s)${p}\\s*:`).test(body));
  if (!hit.length) continue;
  for (const part of sel.split(",")) {
    const s = part.trim();
    const m = s.match(/^\.([a-z0-9-]+)$/i);
    if (!m) continue;               // 只看单类选择器
    const cls = m[1];
    if (!btnClasses.has(cls)) continue;
    bad.push({ cls, sel: s, props: hit.join(",") });
  }
}

// 2b) 检查是否已有 >=0,2,0 的兜底声明（有则这条基础规则本身不算错）
const hasFallback = (cls) => {
  const re2 = /([^{}]+)\{([^{}]*)\}/g;
  let m2;
  while ((m2 = re2.exec(css))) {
    const sel = m2[1].trim().replace(/\s+/g, " ");
    if (sel.startsWith("@") || sel.includes("@")) continue;
    for (const part of sel.split(",")) {
      const s2 = part.trim();
      // 需要至少两个类（0,2,0）或带元素/属性选择器加权
      const classes = s2.match(/\.[a-z0-9_-]+/gi) || [];
      if (classes.length >= 2 && classes.some((c) => c.slice(1) === cls)) {
        const body = m2[2];
        if (props.some((p2) => new RegExp(`(^|;|\\s)${p2}\\s*:`).test(body))) return true;
      }
    }
  }
  return false;
};
const missing = bad.filter((b) => !hasFallback(b.cls));

if (missing.length) {
  console.error("✗ 以下 <button> 组件的尺寸声明权重过低（会被 Obsidian 的 button 重置覆盖）：\n");
  for (const b of missing) console.error(`  .${b.cls}  →  ${b.props}\n     需要写成 .yq-db .${b.cls} / .yq-float .${b.cls}（权重 0,2,0）`);
  console.error("\n修法：在 styles.css 末尾的「按钮尺寸兜底」区块里，用 0,2,0 权重重新声明一次。");
  process.exit(1);
}
console.log(`✓ 按钮样式权重检查通过（${btnClasses.size} 个 button 组件，${bad.length - missing.length} 个已有兜底）`);
