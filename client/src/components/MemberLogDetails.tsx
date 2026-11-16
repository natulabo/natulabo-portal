import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  PlayCircle,
} from "lucide-react";

const scopeNote =
  "閲覧回数と履歴は対象月、視聴進捗は全期間の最新状況です。動画の回数は記録された再生開始を集計します。記録開始前の繰り返し視聴回数は復元できません。";
const historyNote =
  "履歴は新しい順に最大200件を表示。回数は対象月の全記録を集計しています。";
const cardClass =
  "rounded-2xl border border-cream-300 bg-card p-4 text-card-foreground";
const tableClass =
  "hidden overflow-x-auto rounded-2xl border border-cream-300 bg-card text-card-foreground md:block";
const headingCellClass =
  "px-4 py-3 text-left text-xs font-medium text-muted-foreground";
const cellClass = "px-4 py-4 align-top text-xs leading-relaxed";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.floor(seconds % 60);
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function formatDate(value: Date | null): string {
  if (!value) return "記録なし";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "記録なし";
  return date.toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatCount(count: number): string {
  return `${count.toLocaleString("ja-JP")}回`;
}

function formatMonth(month: string): string {
  const [year, number] = month.split("-");
  return `${year}年${Number(number)}月`;
}

function EmptyState({ children }: { children: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-cream-300 bg-cream-50 px-4 py-10 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function VideoProgress({
  lastPosition,
  progressPct,
  completed,
  viewCount,
  lastViewedAt,
}: {
  lastPosition: number;
  progressPct: number;
  completed: "yes" | "no";
  viewCount: number;
  lastViewedAt: Date | null;
}) {
  const percentage = Number.isFinite(progressPct)
    ? Math.max(0, Math.min(100, Math.floor(progressPct)))
    : 0;
  const isCompleted = completed === "yes";
  const label = isCompleted
    ? "完了"
    : percentage > 0
      ? `視聴中（${percentage}%）`
      : lastPosition > 0
        ? "視聴中（1%未満）"
        : viewCount > 0 || lastViewedAt
          ? "視聴開始（進捗未記録）"
          : "未視聴";
  const progress = isCompleted ? 100 : percentage;

  return (
    <div className="min-w-28 space-y-2">
      <span
        className={`inline-flex items-center gap-1 text-xs font-medium ${isCompleted ? "text-forest-700" : "text-brown-700"}`}
      >
        {isCompleted ? (
          <CheckCircle2 size={14} aria-hidden="true" />
        ) : (
          <Clock size={14} aria-hidden="true" />
        )}
        {label}
      </span>
      <div
        role="progressbar"
        aria-label="動画の視聴進捗"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-valuetext={label}
        className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-cream-200"
      >
        <div
          className={`h-full rounded-full ${isCompleted ? "bg-forest-500" : "bg-amber-400"}`}
          style={{
            width: `${lastPosition > 0 && progress === 0 ? 1 : progress}%`,
          }}
        />
      </div>
    </div>
  );
}

export default function MemberLogDetails({
  userId,
  month,
  onBack,
}: {
  userId: number;
  month: string;
  onBack: () => void;
}) {
  const logs = trpc.admin.memberContentLogs.useQuery(
    { userId, month },
    {
      staleTime: 0,
      refetchOnMount: "always",
      placeholderData: () => undefined,
    }
  );
  // Do not display a previous member or month's response during a query change.
  const data =
    !logs.isError &&
    !logs.isPlaceholderData &&
    logs.data?.member.id === userId &&
    logs.data.month === month
      ? logs.data
      : undefined;
  const memberName = data?.member.name || `メンバー ID:${userId}`;
  const monthLabel = formatMonth(month);

  return (
    <section className="min-w-0 space-y-4" aria-labelledby="member-log-heading">
      <Button
        type="button"
        variant="outline"
        onClick={onBack}
        className="min-h-11 rounded-xl bg-card text-card-foreground"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        メンバー一覧に戻る
      </Button>

      <header className="rounded-2xl border border-cream-300 bg-cream-50 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="member-log-heading"
              className="break-words text-lg font-serif font-semibold text-brown-800 sm:text-xl"
            >
              {memberName}のログ詳細
            </h2>
            {data && (
              <p className="mt-1 break-all text-xs text-muted-foreground">
                {data.member.email || "メールアドレス未登録"}
              </p>
            )}
          </div>
          <p className="rounded-xl bg-butter-100 px-3 py-2 text-xs font-semibold text-brown-700">
            対象月：{monthLabel}（日本時間）
          </p>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {scopeNote}
        </p>
      </header>

      {logs.isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>ログ詳細を読み込めませんでした。</p>
          <Button
            type="button"
            variant="outline"
            className="mt-3 min-h-11 rounded-xl"
            disabled={logs.isFetching}
            onClick={() => logs.refetch()}
          >
            {logs.isFetching ? "再読み込み中…" : "再試行"}
          </Button>
        </div>
      ) : logs.isLoading || !data ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2 rounded-2xl border border-cream-300 bg-card py-10 text-sm text-muted-foreground"
        >
          <Loader2
            size={18}
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          ログ詳細を読み込み中…
        </div>
      ) : (
        <>
          <dl
            className="grid grid-cols-2 gap-3"
            aria-label={`${monthLabel}の閲覧回数と動画視聴回数`}
          >
            <div className="rounded-2xl border border-cream-300 bg-card p-4 text-card-foreground">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <FileText
                  size={15}
                  className="shrink-0 text-aqua-700"
                  aria-hidden="true"
                />
                対象月の閲覧回数
              </dt>
              <dd className="mt-2 text-xl font-semibold tabular-nums text-brown-800 sm:text-2xl">
                {formatCount(data.totals.pageViews)}
              </dd>
            </div>
            <div className="rounded-2xl border border-cream-300 bg-card p-4 text-card-foreground">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <PlayCircle
                  size={15}
                  className="shrink-0 text-forest-700"
                  aria-hidden="true"
                />
                対象月の動画視聴回数
              </dt>
              <dd className="mt-2 text-xl font-semibold tabular-nums text-brown-800 sm:text-2xl">
                {formatCount(data.totals.videoViews)}
              </dd>
            </div>
          </dl>

          <Tabs defaultValue="progress" className="min-w-0">
            <TabsList
              className="grid h-auto w-full grid-cols-2 gap-1 rounded-2xl bg-cream-100 p-1 md:grid-cols-4"
              aria-label="メンバーログの表示内容"
            >
              <TabsTrigger
                value="progress"
                className="min-h-11 whitespace-normal rounded-xl text-xs leading-relaxed"
              >
                動画の視聴進捗
              </TabsTrigger>
              <TabsTrigger
                value="pages"
                className="min-h-11 whitespace-normal rounded-xl text-xs leading-relaxed"
              >
                ページ別閲覧回数
              </TabsTrigger>
              <TabsTrigger
                value="page-history"
                className="min-h-11 whitespace-normal rounded-xl text-xs leading-relaxed"
              >
                閲覧履歴
              </TabsTrigger>
              <TabsTrigger
                value="video-history"
                className="min-h-11 whitespace-normal rounded-xl text-xs leading-relaxed"
              >
                動画再生履歴
              </TabsTrigger>
            </TabsList>

            <TabsContent value="progress" className="mt-2 space-y-3">
              <h3 className="text-sm font-semibold text-brown-800">
                動画の視聴進捗
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                視聴回数は{monthLabel}
                、視聴位置・進捗・最終更新は全期間の最新状況です。
              </p>
              {data.videoStats.length === 0 ? (
                <EmptyState>動画の視聴データがありません。</EmptyState>
              ) : (
                <>
                  <div
                    className="space-y-3 md:hidden"
                    aria-label="動画の視聴進捗のカード一覧"
                  >
                    {data.videoStats.map(video => (
                      <article key={video.videoId} className={cardClass}>
                        <h4 className="break-words text-sm font-semibold leading-relaxed">
                          {video.title}
                        </h4>
                        <p className="mt-1 break-words text-xs text-muted-foreground">
                          {video.category || "カテゴリーなし"}
                        </p>
                        <dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-cream-50 p-3">
                          <div>
                            <dt className="text-[11px] text-muted-foreground">
                              対象月の視聴回数
                            </dt>
                            <dd className="mt-1 text-sm font-semibold tabular-nums">
                              {formatCount(video.viewCount)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-muted-foreground">
                              視聴位置 / 動画の長さ
                            </dt>
                            <dd className="mt-1 font-mono text-xs">
                              {formatTime(video.lastPosition)} /{" "}
                              {video.duration > 0
                                ? formatTime(video.duration)
                                : "長さ未記録"}
                            </dd>
                          </div>
                        </dl>
                        <div className="mt-3">
                          <VideoProgress {...video} />
                        </div>
                        <p className="mt-3 text-[11px] text-muted-foreground">
                          最終更新：{formatDate(video.updatedAt)}
                        </p>
                      </article>
                    ))}
                  </div>
                  <div className={tableClass}>
                    <table
                      className="w-full text-sm"
                      aria-label="動画の視聴進捗の一覧"
                    >
                      <thead>
                        <tr className="border-b border-cream-300 bg-cream-50">
                          <th scope="col" className={headingCellClass}>
                            動画タイトル・カテゴリー
                          </th>
                          <th scope="col" className={headingCellClass}>
                            対象月の視聴回数
                          </th>
                          <th scope="col" className={headingCellClass}>
                            視聴位置 / 動画の長さ
                          </th>
                          <th scope="col" className={headingCellClass}>
                            視聴進捗
                          </th>
                          <th scope="col" className={headingCellClass}>
                            最終更新
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200">
                        {data.videoStats.map(video => (
                          <tr key={video.videoId}>
                            <td
                              className={`${cellClass} min-w-40 max-w-72 break-words`}
                            >
                              <p className="font-semibold">{video.title}</p>
                              <p className="mt-1 text-muted-foreground">
                                {video.category || "カテゴリーなし"}
                              </p>
                            </td>
                            <td
                              className={`${cellClass} whitespace-nowrap font-semibold tabular-nums`}
                            >
                              {formatCount(video.viewCount)}
                            </td>
                            <td
                              className={`${cellClass} whitespace-nowrap font-mono`}
                            >
                              {formatTime(video.lastPosition)} /{" "}
                              {video.duration > 0
                                ? formatTime(video.duration)
                                : "長さ未記録"}
                            </td>
                            <td className={cellClass}>
                              <VideoProgress {...video} />
                            </td>
                            <td
                              className={`${cellClass} min-w-28 text-muted-foreground`}
                            >
                              {formatDate(video.updatedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="pages" className="mt-2 space-y-3">
              <h3 className="text-sm font-semibold text-brown-800">
                ページ別閲覧回数
              </h3>
              <p className="text-xs text-muted-foreground">
                {monthLabel}
                の全記録をページ別に集計しています。最終閲覧も対象月の記録です。
              </p>
              {data.pageStats.length === 0 ? (
                <EmptyState>対象月のページ閲覧データがありません。</EmptyState>
              ) : (
                <>
                  <div
                    className="space-y-3 md:hidden"
                    aria-label="ページ別閲覧回数のカード一覧"
                  >
                    {data.pageStats.map(page => (
                      <article
                        key={`${page.pageName}:${page.pageUrl}`}
                        className={cardClass}
                      >
                        <h4 className="break-words text-sm font-semibold">
                          {page.pageName}
                        </h4>
                        <p className="mt-1 break-all text-xs text-muted-foreground">
                          {page.pageUrl}
                        </p>
                        <dl className="mt-3 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-xs text-muted-foreground">
                              対象月の閲覧回数
                            </dt>
                            <dd className="text-sm font-semibold tabular-nums">
                              {formatCount(page.viewCount)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[11px] text-muted-foreground">
                              最終閲覧
                            </dt>
                            <dd className="mt-1 text-xs">
                              {formatDate(page.lastViewedAt)}
                            </dd>
                          </div>
                        </dl>
                      </article>
                    ))}
                  </div>
                  <div className={tableClass}>
                    <table
                      className="w-full text-sm"
                      aria-label="ページ別閲覧回数の一覧"
                    >
                      <thead>
                        <tr className="border-b border-cream-300 bg-cream-50">
                          <th scope="col" className={headingCellClass}>
                            ページ
                          </th>
                          <th scope="col" className={headingCellClass}>
                            対象月の閲覧回数
                          </th>
                          <th scope="col" className={headingCellClass}>
                            最終閲覧
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200">
                        {data.pageStats.map(page => (
                          <tr key={`${page.pageName}:${page.pageUrl}`}>
                            <td className={`${cellClass} max-w-md`}>
                              <p className="break-words font-semibold">
                                {page.pageName}
                              </p>
                              <p className="mt-1 break-all text-muted-foreground">
                                {page.pageUrl}
                              </p>
                            </td>
                            <td
                              className={`${cellClass} font-semibold tabular-nums`}
                            >
                              {formatCount(page.viewCount)}
                            </td>
                            <td
                              className={`${cellClass} text-muted-foreground`}
                            >
                              {formatDate(page.lastViewedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="page-history" className="mt-2 space-y-3">
              <h3 className="text-sm font-semibold text-brown-800">閲覧履歴</h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                対象月：{monthLabel}。{historyNote}
              </p>
              {data.pageHistory.length === 0 ? (
                <EmptyState>対象月の閲覧履歴がありません。</EmptyState>
              ) : (
                <>
                  <ol
                    className="space-y-3 md:hidden"
                    aria-label="閲覧履歴のカード一覧"
                  >
                    {data.pageHistory.map(page => (
                      <li key={page.id} className={cardClass}>
                        <p className="break-words text-sm font-semibold">
                          {page.pageName}
                        </p>
                        <p className="mt-1 break-all text-xs text-muted-foreground">
                          {page.pageUrl}
                        </p>
                        <p className="mt-3 text-xs text-muted-foreground">
                          閲覧日時：{formatDate(page.viewedAt)}
                        </p>
                      </li>
                    ))}
                  </ol>
                  <div className={tableClass}>
                    <table
                      className="w-full text-sm"
                      aria-label="閲覧履歴の一覧"
                    >
                      <thead>
                        <tr className="border-b border-cream-300 bg-cream-50">
                          <th scope="col" className={headingCellClass}>
                            ページ
                          </th>
                          <th scope="col" className={headingCellClass}>
                            閲覧日時
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200">
                        {data.pageHistory.map(page => (
                          <tr key={page.id}>
                            <td className={`${cellClass} max-w-md`}>
                              <p className="break-words font-semibold">
                                {page.pageName}
                              </p>
                              <p className="mt-1 break-all text-muted-foreground">
                                {page.pageUrl}
                              </p>
                            </td>
                            <td
                              className={`${cellClass} text-muted-foreground`}
                            >
                              {formatDate(page.viewedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="video-history" className="mt-2 space-y-3">
              <h3 className="text-sm font-semibold text-brown-800">
                動画再生履歴
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                対象月：{monthLabel}。{historyNote}
              </p>
              {data.videoHistory.length === 0 ? (
                <EmptyState>対象月の動画再生履歴がありません。</EmptyState>
              ) : (
                <>
                  <ol
                    className="space-y-3 md:hidden"
                    aria-label="動画再生履歴のカード一覧"
                  >
                    {data.videoHistory.map(video => (
                      <li key={video.id} className={cardClass}>
                        <p className="break-words text-sm font-semibold">
                          {video.title}
                        </p>
                        <p className="mt-3 text-xs text-muted-foreground">
                          再生開始日時：{formatDate(video.startedAt)}
                        </p>
                      </li>
                    ))}
                  </ol>
                  <div className={tableClass}>
                    <table
                      className="w-full text-sm"
                      aria-label="動画再生履歴の一覧"
                    >
                      <thead>
                        <tr className="border-b border-cream-300 bg-cream-50">
                          <th scope="col" className={headingCellClass}>
                            動画タイトル
                          </th>
                          <th scope="col" className={headingCellClass}>
                            再生開始日時
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cream-200">
                        {data.videoHistory.map(video => (
                          <tr key={video.id}>
                            <td
                              className={`${cellClass} max-w-md break-words font-semibold`}
                            >
                              {video.title}
                            </td>
                            <td
                              className={`${cellClass} text-muted-foreground`}
                            >
                              {formatDate(video.startedAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </section>
  );
}
