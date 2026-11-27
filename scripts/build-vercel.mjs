#!/usr/bin/env node
/**
 * build-vercel.mjs — Vercel Build Output API (v3) 形式の成果物を作る。
 *
 *   pnpm run build:vercel
 *     = vite build（dist/public）→ 本スクリプト
 *
 * 生成物:
 *   .vercel/output/config.json                       ルーティングと cron
 *   .vercel/output/static/                           dist/public のコピー（CDN配信）
 *   .vercel/output/functions/api/index.func/index.mjs  Express 本体（1ファイルにバンドル）
 *
 * Docker / ローカルの `pnpm run build` には影響しない。
 */
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, ".vercel", "output");
const staticDir = path.join(out, "static");
const fnDir = path.join(out, "functions", "api", "index.func");
const clientDist = path.join(root, "dist", "public");

if (!fs.existsSync(path.join(clientDist, "index.html"))) {
  console.error("dist/public/index.html がありません。先に `vite build` を実行してください。");
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(fnDir, { recursive: true });
fs.cpSync(clientDist, staticDir, { recursive: true });

await build({
  entryPoints: [path.join(root, "server", "_core", "vercel.ts")],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: path.join(fnDir, "index.mjs"),
  // CommonJS 依存が内部で使う require() を ESM バンドル内でも動かす
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info",
  legalComments: "none",
});

fs.writeFileSync(
  path.join(fnDir, ".vc-config.json"),
  JSON.stringify(
    {
      runtime: "nodejs22.x",
      handler: "index.mjs",
      launcherType: "Nodejs",
      shouldAddHelpers: false,
      maxDuration: 60,
    },
    null,
    2
  )
);

const config = {
  version: 3,
  routes: [
    // ハッシュ付きアセットは長期キャッシュ
    {
      src: "^/assets/(.*)$",
      headers: { "cache-control": "public, max-age=31536000, immutable" },
      continue: true,
    },
    // API と旧ストレージURLは Express へ。元のパスは __orig で渡す（vercel.ts が復元）
    { src: "^/api/(.*)$", dest: "/api/index?__orig=/api/$1" },
    { src: "^/manus-storage/(.*)$", dest: "/api/index?__orig=/manus-storage/$1" },
    { handle: "filesystem" },
    // それ以外は SPA の index.html
    { src: "^/(.*)$", dest: "/index.html" },
  ],
  // Hobby プランは 1 日 1 回まで。時刻は UTC（18:00 UTC = 翌 03:00 JST）
  crons: [
    { path: "/api/scheduled/syncYoutube", schedule: "0 18 * * *" },
    { path: "/api/scheduled/syncEvents", schedule: "30 18 * * *" },
  ],
};
fs.writeFileSync(path.join(out, "config.json"), JSON.stringify(config, null, 2));

const size = fs.statSync(path.join(fnDir, "index.mjs")).size;
console.log(`✓ .vercel/output を生成しました（function bundle: ${(size / 1024 / 1024).toFixed(1)} MB）`);
