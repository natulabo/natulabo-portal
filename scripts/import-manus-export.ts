/**
 * import-manus-export.ts
 *
 * 旧 Manus サイトの管理者 API から書き出した JSON（backups/manus-export-<日付>/export.json）を
 * 新しい MySQL に投入する。ID はそのまま保持する（会員・動画・進捗の紐付けを壊さないため）。
 *
 * 使い方:
 *   DATABASE_URL='mysql://...' pnpm exec tsx scripts/import-manus-export.ts backups/manus-export-2026-11-27/export.json [--dry-run] [--force]
 *
 *   --dry-run : DB に接続せず、投入予定の件数だけ表示する
 *   --force   : 投入先テーブルに既存行があっても続行する（通常は空の DB にだけ使う）
 *
 * 前提: `pnpm run db:push` 等でテーブル作成済みであること。
 */
import fs from "node:fs";
import { getTableColumns, type Table } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "../drizzle/schema";

type Row = Record<string, unknown>;
type Export = { exportedAt: string; source: string; procedures: Record<string, { result?: { data?: { json?: unknown } } }> };

const [, , file, ...flags] = process.argv;
if (!file) {
  console.error("export.json のパスを指定してください");
  process.exit(1);
}
const dryRun = flags.includes("--dry-run");
const force = flags.includes("--force");

const exported: Export = JSON.parse(fs.readFileSync(file, "utf8"));
const proc = (name: string): unknown => exported.procedures[name]?.result?.data?.json;
const list = (name: string): Row[] => {
  const v = proc(name);
  return Array.isArray(v) ? (v as Row[]) : [];
};

/** 投入計画: テーブル ← エクスポート手続き。rows は列を絞った行の配列。 */
const plan: Array<{ table: Table; name: string; rows: Row[] }> = [
  { table: schema.users, name: "users", rows: list("admin.users") },
  { table: schema.teams, name: "teams", rows: list("team.list") },
  { table: schema.videoChannels, name: "video_channels", rows: list("videoChannel.list") },
  { table: schema.videoCategories, name: "video_categories", rows: list("videoCategory.list") },
  { table: schema.invitations, name: "invitations", rows: list("invitation.list") },
  { table: schema.setupSteps, name: "setup_steps", rows: list("setup.adminList") },
  {
    table: schema.onboardingSettings,
    name: "onboarding_settings",
    rows: (() => {
      const s = proc("setup.settings") as Row | undefined;
      return s && s.completionMessage != null ? [{ completionMessage: s.completionMessage }] : [];
    })(),
  },
  { table: schema.contactItems, name: "contact_items", rows: list("contact.adminList") },
  { table: schema.videos, name: "videos", rows: list("video.adminList") },
  { table: schema.campaigns, name: "campaigns", rows: list("campaign.adminList") },
  { table: schema.events, name: "events", rows: list("event.adminList") },
  { table: schema.externalLinks, name: "external_links", rows: list("link.adminList") },
  { table: schema.managedImages, name: "managed_images", rows: list("image.list") },
  { table: schema.testimonials, name: "testimonials", rows: list("testimonial.adminList") },
  { table: schema.exclusiveContents, name: "exclusive_contents", rows: list("exclusiveContent.adminList") },
  { table: schema.topics, name: "topics", rows: list("topic.adminList") },
  { table: schema.contentSubmissions, name: "content_submissions", rows: list("submission.adminList") },
  { table: schema.purchaseInquiries, name: "purchase_inquiries", rows: list("purchaseInquiry.list") },
  {
    table: schema.usageColorSettings,
    name: "usage_color_settings",
    rows: (() => {
      const s = proc("usageColor.settings") as Row | undefined;
      // id は autoincrement ではなく、アプリは id=1 の 1 行を前提にしている
      return s && s.bands ? [{ id: 1, bands: s.bands, updatedAt: s.updatedAt }] : [];
    })(),
  },
  { table: schema.videoViews, name: "video_views", rows: list("video.allProgress") },
  { table: schema.pageViews, name: "page_views", rows: list("admin.allPageViews") },
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

/** スキーマの列だけを残し、日時文字列は Date に直す（結合で付いた userName などは落ちる）。 */
function shapeRow(table: Table, row: Row): Row {
  const columns = getTableColumns(table);
  const out: Row = {};
  for (const [key, column] of Object.entries(columns)) {
    if (!(key in row)) continue;
    let value = row[key];
    if (value === undefined) continue;
    if (typeof value === "string" && column.dataType === "date" && ISO_DATE.test(value)) {
      value = new Date(value);
    }
    // API は text 列の JSON 文字列（例: submissions.ingredients/steps）を配列に展開して返すので、文字列に戻す
    if (value !== null && typeof value === "object" && !(value instanceof Date) && column.dataType === "string") {
      value = JSON.stringify(value);
    }
    out[key] = value;
  }
  return out;
}

const shaped = plan.map((p) => ({ ...p, rows: p.rows.map((r) => shapeRow(p.table, r)) }));

console.log(`エクスポート元: ${exported.source}（${exported.exportedAt}）`);
for (const p of shaped) console.log(`  ${p.name.padEnd(22)} ${String(p.rows.length).padStart(4)} 件`);

if (dryRun) {
  console.log("--dry-run のため DB には接続しませんでした。");
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL が未設定です。");
  process.exit(1);
}

const pool = mysql.createPool({ uri: url, timezone: "Z", supportBigNumbers: true });
const db = drizzle(pool);

try {
  // 既存データの有無を確認（空の DB にだけ流す想定）
  const nonEmpty: string[] = [];
  for (const p of shaped) {
    if (p.rows.length === 0) continue;
    const [r] = await pool.query<mysql.RowDataPacket[]>(`SELECT COUNT(*) AS c FROM \`${p.name}\``);
    if (Number(r[0]?.c ?? 0) > 0) nonEmpty.push(`${p.name}(${r[0].c})`);
  }
  if (nonEmpty.length && !force) {
    console.error(`投入先に既存行があります: ${nonEmpty.join(", ")}\n上書き事故を防ぐため中止しました。続行するには --force を付けてください。`);
    process.exit(2);
  }

  await db.transaction(async (tx) => {
    await tx.execute(`SET FOREIGN_KEY_CHECKS = 0`);
    for (const p of shaped) {
      if (p.rows.length === 0) continue;
      // 1 行ずつ入れると遅いが件数は少ないので分かりやすさ優先
      for (const row of p.rows) {
        await tx.insert(p.table).values(row as never);
      }
      console.log(`✓ ${p.name}: ${p.rows.length} 件`);
    }
    await tx.execute(`SET FOREIGN_KEY_CHECKS = 1`);
  });
  console.log("完了しました。");
} finally {
  await pool.end();
}
