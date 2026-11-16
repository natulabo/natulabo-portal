import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { CheckCircle2, Clock } from "lucide-react";
import { useState } from "react";
import UsageColorSettings, {
  UsageBandBadge,
} from "@/components/UsageColorSettings";
import { getUsageColorBand } from "@shared/usageColors";
import MemberLogDetails from "@/components/MemberLogDetails";

// 秒数を "mm:ss" 形式に変換
function formatTime(seconds: number): string {
  if (!seconds || seconds <= 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "0分";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}時間${minutes}分` : `${minutes}分`;
}

export default function AdminLogs() {
  const [activeTab, setActiveTab] = useState("usage");
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const openMemberDetails = (userId: number) => {
    setSelectedMemberId(userId);
    setActiveTab("progress");
  };
  const backToMembers = () => {
    setSelectedMemberId(null);
    setActiveTab("usage");
  };
  const [month, setMonth] = useState(() => {
    const tokyo = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return `${tokyo.getUTCFullYear()}-${String(tokyo.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const { data: pageViewStats } = trpc.admin.pageViewStats.useQuery(undefined, {
    enabled: activeTab === "pages",
  });
  const { data: videoViewStats } = trpc.admin.videoViewStats.useQuery(
    undefined,
    {
      enabled: activeTab === "videos",
    }
  );
  const { data: allPageViews } = trpc.admin.allPageViews.useQuery(undefined, {
    enabled: activeTab === "history",
  });
  const { data: allProgress } = trpc.video.allProgress.useQuery(undefined, {
    enabled: activeTab === "progress" && selectedMemberId === null,
  });
  const {
    data: monthlyUsage,
    isLoading: usageLoading,
    isError: usageError,
    refetch: refetchUsage,
  } = trpc.admin.monthlyUsage.useQuery(
    { month },
    { enabled: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) }
  );
  const { data: recentSessions } = trpc.admin.recentSessions.useQuery();
  const { data: colorSettings } = trpc.usageColor.settings.useQuery();

  return (
    <AdminLayout>
      <div className="space-y-5 max-w-5xl">
        <div>
          <h1 className="text-xl font-serif font-semibold">閲覧ログ</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            会員の閲覧履歴・動画視聴履歴を確認できます。
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="rounded-xl h-auto min-h-9 flex flex-wrap justify-start">
            <TabsTrigger value="usage" className="text-xs rounded-lg">
              メンバー別ログ詳細
            </TabsTrigger>
            <TabsTrigger value="progress" className="text-xs rounded-lg">
              視聴進捗
            </TabsTrigger>
            <TabsTrigger value="pages" className="text-xs rounded-lg">
              ページ閲覧
            </TabsTrigger>
            <TabsTrigger value="videos" className="text-xs rounded-lg">
              動画視聴数
            </TabsTrigger>
            <TabsTrigger value="history" className="text-xs rounded-lg">
              閲覧履歴
            </TabsTrigger>
          </TabsList>

          <TabsContent value="usage" className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <div>
                <h2 className="text-sm font-semibold">会員別の月間滞在時間</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  選択した月の滞在時間を日本時間で集計しています。
                </p>
                <p className="mt-2 text-xs text-forest-600">
                  メンバーの行・カードを押すと、その人の視聴進捗・閲覧回数・履歴を確認できます。
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                対象月
                <input
                  type="month"
                  value={month}
                  onChange={event => setMonth(event.target.value)}
                  className="rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground"
                />
              </label>
            </div>
            <UsageColorSettings />
            {!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) && (
              <p className="text-sm text-destructive">
                対象月を選択してください。
              </p>
            )}
            {usageError && (
              <p className="text-sm text-destructive">
                月間データを読み込めませんでした。
                <button
                  type="button"
                  className="ml-2 underline"
                  onClick={() => refetchUsage()}
                >
                  再試行
                </button>
              </p>
            )}
            <div
              className="space-y-3 sm:hidden"
              aria-label="会員別の月間利用状況"
            >
              {monthlyUsage?.map(member => {
                const band = colorSettings
                  ? getUsageColorBand(
                      Number(member.totalSeconds),
                      colorSettings.bands
                    )
                  : null;
                return (
                  <article
                    key={member.userId}
                    role="button"
                    tabIndex={0}
                    aria-label={`${member.userName ?? `ID:${member.userId}`}のログ詳細を表示`}
                    onClick={() => openMemberDetails(member.userId)}
                    onKeyDown={event => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openMemberDetails(member.userId);
                      }
                    }}
                    className="cursor-pointer rounded-2xl border border-border bg-card p-4 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest-500"
                    style={
                      band
                        ? { borderLeft: `4px solid ${band.color}` }
                        : undefined
                    }
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          {member.userName ?? `ID:${member.userId}`}
                        </p>
                        <p className="mt-1 break-all text-[11px] text-muted-foreground">
                          {member.userEmail ?? ""}
                        </p>
                      </div>
                      {band && <UsageBandBadge band={band} />}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-cream-50 p-3">
                      <div>
                        <p className="text-[11px] text-muted-foreground">
                          滞在時間
                        </p>
                        <p className="mt-1 text-xs font-semibold">
                          {formatDuration(Number(member.totalSeconds))}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">
                          閲覧回数
                        </p>
                        <span className="mt-1 block text-xs font-semibold">
                          {member.pageViewCount}回
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      最終利用：
                      {member.lastActiveAt
                        ? new Date(member.lastActiveAt).toLocaleString("ja-JP")
                        : "記録なし"}
                    </p>
                    <p className="mt-3 text-xs font-medium text-forest-600">
                      視聴進捗・閲覧履歴を見る →
                    </p>
                  </article>
                );
              })}
              {usageLoading && (
                <p className="p-4 text-sm text-muted-foreground">
                  月間データを読み込み中…
                </p>
              )}
              {!usageLoading && !usageError && monthlyUsage?.length === 0 && (
                <p className="p-4 text-sm text-muted-foreground">
                  会員データがありません
                </p>
              )}
            </div>
            <div className="hidden overflow-x-auto rounded-xl border border-border bg-card sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      会員
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      滞在時間・区分
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      閲覧回数
                    </th>
                    <th className="hidden px-4 py-3 text-left text-xs font-medium text-muted-foreground sm:table-cell">
                      最終利用
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {monthlyUsage?.map(member => {
                    const band = colorSettings
                      ? getUsageColorBand(
                          Number(member.totalSeconds),
                          colorSettings.bands
                        )
                      : null;
                    return (
                      <tr
                        key={member.userId}
                        role="button"
                        tabIndex={0}
                        aria-label={`${member.userName ?? `ID:${member.userId}`}のログ詳細を表示`}
                        onClick={() => openMemberDetails(member.userId)}
                        onKeyDown={event => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            openMemberDetails(member.userId);
                          }
                        }}
                        className="cursor-pointer transition-shadow hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-forest-500"
                        style={
                          band
                            ? { backgroundColor: `${band.color}22` }
                            : undefined
                        }
                      >
                        <td className="px-4 py-3 text-xs font-medium">
                          {member.userName ?? `ID:${member.userId}`}
                          <div className="break-all font-normal text-muted-foreground">
                            {member.userEmail ?? ""}
                          </div>
                          <div className="mt-1 font-normal text-forest-600">
                            視聴進捗・閲覧履歴を見る →
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          <div className="mb-1 whitespace-nowrap">
                            {formatDuration(Number(member.totalSeconds))}
                          </div>
                          {band && <UsageBandBadge band={band} />}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {member.pageViewCount}回
                        </td>
                        <td className="hidden px-4 py-3 text-xs text-muted-foreground sm:table-cell">
                          {member.lastActiveAt
                            ? new Date(member.lastActiveAt).toLocaleString(
                                "ja-JP"
                              )
                            : "-"}
                        </td>
                      </tr>
                    );
                  })}
                  {usageLoading && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-8 text-center text-sm text-muted-foreground"
                      >
                        月間データを読み込み中…
                      </td>
                    </tr>
                  )}
                  {!usageLoading &&
                    !usageError &&
                    monthlyUsage?.length === 0 && (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-8 text-center text-sm text-muted-foreground"
                        >
                          会員データがありません
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <div className="border-b border-border bg-muted/20 px-4 py-3">
                <h2 className="text-sm font-semibold">直近の利用履歴</h2>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      会員
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      滞在時間
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      最終ページ
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">
                      最終更新
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentSessions?.slice(0, 20).map(session => (
                    <tr key={session.id}>
                      <td className="px-4 py-3 text-xs">
                        {session.userName ?? `ID:${session.userId}`}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {formatDuration(Number(session.durationSeconds))}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {session.currentPage ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {new Date(session.lastHeartbeatAt).toLocaleString(
                          "ja-JP"
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!recentSessions || recentSessions.length === 0) && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-8 text-center text-sm text-muted-foreground"
                      >
                        利用履歴がありません
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </TabsContent>

          {/* 視聴進捗タブ（新機能） */}
          <TabsContent value="progress" className="mt-4">
            {selectedMemberId !== null ? (
              <MemberLogDetails
                key={`${selectedMemberId}:${month}`}
                userId={selectedMemberId}
                month={month}
                onBack={backToMembers}
              />
            ) : (
              <div className="bg-card rounded-xl border border-border overflow-hidden">
                <div className="px-4 py-3 border-b border-border bg-muted/20">
                  <p className="text-xs text-muted-foreground">
                    各会員がどの動画をどこまで視聴したかを確認できます。進捗は5秒ごとに自動保存されます。
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/30">
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                          会員名
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                          動画タイトル
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                          視聴位置
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                          進捗
                        </th>
                        <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground hidden sm:table-cell">
                          最終更新
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {allProgress?.map(p => (
                        <tr
                          key={p.id}
                          className="hover:bg-muted/20 transition-colors"
                        >
                          <td className="px-4 py-3 text-xs font-medium">
                            {p.userName ?? `ID:${p.userId}`}
                            {p.userEmail && (
                              <div className="text-muted-foreground font-normal">
                                {p.userEmail}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {p.videoTitle ?? `動画ID:${p.videoId}`}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-mono">
                              {formatTime(p.lastPosition)}
                            </span>
                            {p.duration > 0 && (
                              <span className="text-muted-foreground">
                                {" "}
                                / {formatTime(p.duration)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <div className="flex items-center gap-2">
                              {p.completed === "yes" ? (
                                <span className="flex items-center gap-1 text-green-600 font-medium">
                                  <CheckCircle2 size={12} /> 完了
                                </span>
                              ) : p.progressPct > 0 ? (
                                <span className="flex items-center gap-1 text-amber-600">
                                  <Clock size={12} /> {p.progressPct}%
                                </span>
                              ) : (
                                <span className="text-muted-foreground">
                                  未視聴
                                </span>
                              )}
                              {p.progressPct > 0 && (
                                <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${p.completed === "yes" ? "bg-green-500" : "bg-amber-400"}`}
                                    style={{ width: `${p.progressPct}%` }}
                                  />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground hidden sm:table-cell">
                            {p.updatedAt
                              ? new Date(p.updatedAt).toLocaleString("ja-JP")
                              : "-"}
                          </td>
                        </tr>
                      ))}
                      {(!allProgress || allProgress.length === 0) && (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-4 py-8 text-center text-sm text-muted-foreground"
                          >
                            視聴データがありません
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="pages" className="mt-4">
            <div className="bg-card rounded-xl border border-border p-4">
              <h3 className="text-sm font-medium mb-4">ページ別閲覧数</h3>
              {pageViewStats && pageViewStats.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart
                    data={pageViewStats}
                    margin={{ top: 0, right: 0, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="hsl(var(--border))"
                    />
                    <XAxis dataKey="pageName" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                    <Bar
                      dataKey="count"
                      fill="hsl(var(--primary))"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">
                  データがありません
                </p>
              )}
            </div>
          </TabsContent>

          <TabsContent value="videos" className="mt-4">
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                        動画タイトル
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                        視聴数
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {videoViewStats?.map((v, i) => (
                      <tr
                        key={i}
                        className="hover:bg-muted/20 transition-colors"
                      >
                        <td className="px-4 py-3 text-xs font-medium">
                          動画ID: {v.videoId}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {v.count}回
                        </td>
                      </tr>
                    ))}
                    {(!videoViewStats || videoViewStats.length === 0) && (
                      <tr>
                        <td
                          colSpan={2}
                          className="px-4 py-8 text-center text-sm text-muted-foreground"
                        >
                          データがありません
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                        会員
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                        ページ
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground hidden sm:table-cell">
                        日時
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {allPageViews?.slice(0, 100).map(pv => (
                      <tr
                        key={pv.id}
                        className="hover:bg-muted/20 transition-colors"
                      >
                        <td className="px-4 py-3 text-xs">
                          {(pv as { userName?: string }).userName ??
                            `ID:${pv.userId}`}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-muted-foreground">
                          {pv.pageName}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground hidden sm:table-cell">
                          {new Date(pv.viewedAt).toLocaleString("ja-JP")}
                        </td>
                      </tr>
                    ))}
                    {(!allPageViews || allPageViews.length === 0) && (
                      <tr>
                        <td
                          colSpan={3}
                          className="px-4 py-8 text-center text-sm text-muted-foreground"
                        >
                          データがありません
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AdminLayout>
  );
}
