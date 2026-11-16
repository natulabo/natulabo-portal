import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const adminLogs = readFileSync(
  new URL("../client/src/pages/admin/AdminLogs.tsx", import.meta.url),
  "utf8"
);
const usageColorSettings = readFileSync(
  new URL("../client/src/components/UsageColorSettings.tsx", import.meta.url),
  "utf8"
);
const usageContent =
  adminLogs.match(
    /<TabsContent\b[^>]*\bvalue="usage"[^>]*>([\s\S]*?)<\/TabsContent>/
  )?.[1] ?? "";
const monthlyTable =
  usageContent.match(/<table\b[^>]*>[\s\S]*?<\/table>/)?.[0] ?? "";

// 表示ソースのみを検証し、集計・利用履歴・認証の実装は拘束しない。
describe("管理ログのわかりやすい表示", () => {
  it("スマートフォンとデスクトップで閲覧回数を表示し、PVラベルを残さない", () => {
    expect(adminLogs).not.toMatch(/>\s*PV\s*</);
    expect(
      usageContent.match(/<(?:p|th)\b[^>]*>\s*閲覧回数\s*<\/(?:p|th)>/g)
    ).toHaveLength(2);
    expect(usageContent.match(/\{member\.pageViewCount\}\s*回/g)).toHaveLength(
      2
    );
  });

  it("セッションの用語と月間件数表示を除き、利用履歴は残す", () => {
    expect(adminLogs).not.toContain("セッション");
    expect(adminLogs).not.toContain("member.sessionCount");
    expect(usageContent).toMatch(/<h2\b[^>]*>\s*直近の利用履歴\s*<\/h2>/);
    expect(usageContent).toContain("利用履歴がありません");
  });

  it("ハートビートと自動確認の説明を表示せず、日本時間の集計だけ案内する", () => {
    expect(adminLogs).not.toContain("ハートビート");
    expect(adminLogs).not.toContain("利用状況の自動確認");
    expect(usageContent).toContain("選択した月の滞在時間を日本時間で集計しています");
  });

  it("月間利用状況のスマートフォン指標を2列にする", () => {
    expect(usageContent).toMatch(
      /className="[^"]*\bgrid\s+grid-cols-2\b[^"]*"/
    );
    expect(usageContent).not.toMatch(/\bgrid-cols-3\b/);
  });

  it("月間利用状況の表を4列にし、読み込み中と空表示も4列分にする", () => {
    const header = monthlyTable.match(/<thead>[\s\S]*?<\/thead>/)?.[0] ?? "";
    expect(header.match(/<th\b/g)).toHaveLength(4);
    expect(monthlyTable).toMatch(
      /\{usageLoading\s*&&\s*\([\s\S]*?<td\b[^>]*colSpan=\{4\}[^>]*>\s*月間データを読み込み中…\s*<\/td>/
    );
    expect(monthlyTable).toMatch(
      /\{!usageLoading\s*&&\s*!usageError\s*&&\s*monthlyUsage\?\.length\s*===\s*0\s*&&\s*\([\s\S]*?<td\b[^>]*colSpan=\{4\}[^>]*>\s*会員データがありません\s*<\/td>/
    );
    expect(monthlyTable).not.toContain("colSpan={5}");
  });

  it("色分けの説明でもPVではなく閲覧回数を使う", () => {
    expect(usageColorSettings).not.toContain("PV");
    expect(usageColorSettings).toContain("閲覧回数");
  });
});
