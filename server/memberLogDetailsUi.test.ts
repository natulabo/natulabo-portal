import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../client/src/components/MemberLogDetails.tsx", import.meta.url),
  "utf8"
);

function tabPanel(value: string): string {
  const pattern = new RegExp(
    `<TabsContent\\b[^>]*\\bvalue="${value}"[^>]*>([\\s\\S]*?)<\\/TabsContent>`
  );
  return source.match(pattern)?.[1] ?? "";
}

// These checks cover this component's UI contract only. Backend authorization
// and aggregation belong to the memberContentLogs router's own tests.
describe("MemberLogDetails の表示契約", () => {
  it("指定された型付きの入力と管理者用tRPC取得だけを使う", () => {
    expect(source).toMatch(/export default function MemberLogDetails\(/);
    expect(source).toMatch(/userId:\s*number/);
    expect(source).toMatch(/month:\s*string/);
    expect(source).toMatch(/onBack:\s*\(\)\s*=>\s*void/);
    expect(source).toMatch(
      /trpc\.admin\.memberContentLogs\.useQuery\(\s*\{\s*userId,\s*month\s*\}/
    );
    expect(source).not.toMatch(/\b(?:fetch|axios)\s*\(/);
    expect(source).not.toMatch(/as\s+any|@ts-(?:ignore|expect-error)/);
    expect(source).not.toMatch(/trpc\.(?:auth|video)\./);
  });

  it("会員と対象月を取得キーにし、別会員・別月の直前データを表示しない", () => {
    expect(source).toMatch(/staleTime:\s*0/);
    expect(source).toMatch(/refetchOnMount:\s*"always"/);
    expect(source).toMatch(/placeholderData:\s*\(\)\s*=>\s*undefined/);
    expect(source).toContain("!logs.isPlaceholderData");
    expect(source).toContain("logs.data?.member.id === userId");
    expect(source).toContain("logs.data.month === month");
    expect(source).not.toContain("keepPreviousData");
  });

  it("戻るボタンを読み込み・エラー状態の外に常設し、再試行も用意する", () => {
    expect(source).toContain("メンバー一覧に戻る");
    expect(source).toMatch(/onClick=\{onBack\}/);
    expect(source.indexOf("メンバー一覧に戻る")).toBeLessThan(
      source.indexOf("{logs.isError ?")
    );
    expect(source).toContain('role="status"');
    expect(source).toContain('role="alert"');
    expect(source).toContain("ログ詳細を読み込み中…");
    expect(source).toContain("ログ詳細を読み込めませんでした。");
    expect(source).toContain("再試行");
    expect(source).toMatch(/onClick=\{\(\)\s*=>\s*logs\.refetch\(\)\}/);
  });

  it("会員名・メール・対象月と対象月全体の集計値を表示する", () => {
    expect(source).toContain('aria-labelledby="member-log-heading"');
    expect(source).toContain("{memberName}のログ詳細");
    expect(source).toContain("data?.member.name");
    expect(source).toContain("data.member.email");
    expect(source).toContain("対象月：{monthLabel}（日本時間）");
    expect(source).toContain("対象月の閲覧回数");
    expect(source).toContain("対象月の動画視聴回数");
    expect(source).toContain("formatCount(data.totals.pageViews)");
    expect(source).toContain("formatCount(data.totals.videoViews)");
    expect(source).not.toMatch(/(?:pageHistory|videoHistory)\.length\}\s*回/);
  });

  it("進捗タブを初期表示し、スマートフォンでタブを2列にする", () => {
    expect(source).toMatch(/<Tabs\b[^>]*defaultValue="progress"/);
    expect(source).toMatch(/<TabsList\b[^>]*grid-cols-2[^>]*md:grid-cols-4/);
    expect(source).toContain('aria-label="メンバーログの表示内容"');
  });

  it.each([
    ["progress", "動画の視聴進捗", "videoStats"],
    ["pages", "ページ別閲覧回数", "pageStats"],
    ["page-history", "閲覧履歴", "pageHistory"],
    ["video-history", "動画再生履歴", "videoHistory"],
  ])(
    "%s タブは名前・データ・カードとデスクトップ表を持つ",
    (value, label, collection) => {
      const trigger = new RegExp(
        `<TabsTrigger\\b[^>]*value="${value}"[^>]*>\\s*${label}\\s*<\\/TabsTrigger>`
      );
      expect(source).toMatch(trigger);
      const panel = tabPanel(value);
      expect(panel).toContain(label);
      expect(panel).toContain(`data.${collection}.map`);
      expect(panel).toMatch(/className="[^"]*\bmd:hidden\b/);
      expect(panel).toContain("className={tableClass}");
      expect(panel).toContain("className={cardClass}");
      expect(panel).toMatch(/<table\b[^>]*aria-label=/);
      expect(panel).toContain(`data.${collection}.length === 0`);
      expect(panel).toContain("<EmptyState>");
      expect(source).toMatch(/const tableClass\s*=\s*"hidden[^"\n]*md:block"/);
    }
  );

  it("月間回数と全期間の進捗の違い・古い視聴記録の制限を明示する", () => {
    expect(source).toContain(
      "閲覧回数と履歴は対象月、視聴進捗は全期間の最新状況です。動画の回数は記録された再生開始を集計します。記録開始前の繰り返し視聴回数は復元できません。"
    );
    const progress = tabPanel("progress");
    expect(progress).toContain("対象月の視聴回数");
    expect(progress).toContain("全期間の最新状況");
    expect(progress).toContain("formatCount(video.viewCount)");
    expect(progress).toContain("formatTime(video.lastPosition)");
    expect(progress).toContain("formatTime(video.duration)");
    expect(progress).toContain("video.category");
    expect(progress).toContain("formatDate(video.updatedAt)");
  });

  it("丸めで0%になった視聴位置を未視聴と誤表示せず、完了と進捗を示す", () => {
    expect(source).toMatch(/lastPosition > 0\s*\? "視聴中（1%未満）"/);
    expect(source).toContain('completed: "yes" | "no"');
    expect(source).toContain('completed === "yes"');
    expect(source).toContain('"完了"');
    expect(source).toContain("視聴開始（進捗未記録）");
    expect(source).toContain('role="progressbar"');
    expect(source).toContain("aria-valuetext={label}");
  });

  it("ページごとの正確な回数と最終閲覧を表示し、記録URLはリンクにしない", () => {
    const pages = tabPanel("pages");
    expect(pages).toContain("formatCount(page.viewCount)");
    expect(pages).toContain("formatDate(page.lastViewedAt)");
    for (const value of ["pages", "page-history"]) {
      const panel = tabPanel(value);
      expect(panel).toContain("{page.pageName}");
      expect(panel).toMatch(
        /<p\b[^>]*break-all[^>]*>\s*\{page\.pageUrl\}\s*<\/p>/
      );
    }
    expect(source).not.toMatch(
      /\bhref\s*=|dangerouslySetInnerHTML|<a\s|<Link\b/
    );
    expect(source).not.toContain("<img");
  });

  it("新しい順・最大200件と対象月全体の回数の違いを両履歴に示す", () => {
    expect(source).toContain(
      "履歴は新しい順に最大200件を表示。回数は対象月の全記録を集計しています。"
    );
    for (const value of ["page-history", "video-history"]) {
      expect(tabPanel(value)).toContain("{historyNote}");
      expect(tabPanel(value)).toContain("対象月：{monthLabel}");
    }
    expect(tabPanel("page-history")).toContain("formatDate(page.viewedAt)");
    expect(tabPanel("video-history")).toContain("formatDate(video.startedAt)");
    expect(source).not.toMatch(/(?:pageHistory|videoHistory)\.slice\(/);
  });

  it("日時は日本時間で統一し、専門用語や無関係な全会員集計を出さない", () => {
    expect(source).toContain('timeZone: "Asia/Tokyo"');
    expect(source).toContain('date.toLocaleString("ja-JP"');
    expect(source).not.toMatch(/\bPV\b|セッション|ハートビート/);
    expect(source).not.toMatch(
      /trpc\.admin\.(?:pageViewStats|videoViewStats|allPageViews)/
    );
  });
});
