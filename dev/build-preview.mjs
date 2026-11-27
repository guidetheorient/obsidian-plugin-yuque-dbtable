import esbuild from "esbuild";
import fs from "fs";

const demo = JSON.parse(fs.readFileSync("dev/demo.json", "utf8"));

await esbuild.build({
  entryPoints: ["dev/preview.tsx"],
  bundle: true,
  outfile: "dev/preview.js",
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  loader: { ".css": "text" },
  alias: { obsidian: "./dev/mock-obsidian.ts" },
  define: { __DEMO__: JSON.stringify(demo) },
  sourcemap: false,
  logLevel: "info",
});

fs.copyFileSync("styles.css", "dev/preview.css");
console.log("preview built");
