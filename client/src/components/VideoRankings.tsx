import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart3, Loader2, PlayCircle, Trophy } from "lucide-react";
import { useState } from "react";
import type { VideoRankingPeriod } from "@shared/videoRanking";

export default function VideoRankings({
  onPlay,
}: {
  onPlay: (videoId: number) => void;
}) {
  const [period, setPeriod] = useState<VideoRankingPeriod>("month");
  const ranking = trpc.video.ranking.useQuery(
    { period },
    {
      staleTime: 15_000,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
    }
  );
  return (
    <section
      id="video-rankings"
      className="rounded-3xl border border-cream-300 bg-card p-4 sm:p-6"
      aria-labelledby="video-ranking-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trophy size={20} className="text-amber-600" />
            <h2 id="video-ranking-heading" className="text-base font-semibold">
              閲覧数ランキング
            </h2>
            <span className="rounded-pill bg-butter-100 px-2.5 py-1 text-[11px] font-semibold text-brown-700">
              TOP 10
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            NatuLabo内でよく見られている動画です。閲覧できる動画だけを順位順に表示します。
          </p>
        </div>
      </div>
      <Tabs
        value={period}
        onValueChange={value => setPeriod(value as VideoRankingPeriod)}
        className="mt-4"
      >
        <TabsList
          className="grid w-full grid-cols-2 rounded-xl bg-cream-100 sm:max-w-xs"
          aria-label="ランキングの集計期間"
        >
          <TabsTrigger value="month" className="min-h-10 rounded-lg">
            今月
          </TabsTrigger>
          <TabsTrigger value="week" className="min-h-10 rounded-lg">
            今週
          </TabsTrigger>
        </TabsList>
        <TabsContent value={period} className="mt-4" aria-live="polite">
          <p className="mb-3 text-xs text-muted-foreground">
            {ranking.data?.label ??
              (period === "month" ? "当月のランキング" : "今週のランキング")}
            （日本時間・週は月曜始まり）
          </p>
          {ranking.isLoading ? (
            <div
              role="status"
              className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"
            >
              <Loader2 size={18} className="animate-spin" />
              ランキングを集計中…
            </div>
          ) : ranking.isError ? (
            <div
              role="alert"
              className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
            >
              <p>ランキングを取得できませんでした。</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3"
                onClick={() => ranking.refetch()}
              >
                再試行
              </Button>
            </div>
          ) : ranking.data?.items.length ? (
            <ol
              className="grid gap-2 sm:grid-cols-2"
              aria-label={`${period === "month" ? "今月" : "今週"}の動画TOP10`}
            >
              {ranking.data.items.map(video => (
                <li key={video.id}>
                  <button
                    type="button"
                    onClick={() => onPlay(video.id)}
                    aria-label={`${video.rank}位「${video.title}」を再生`}
                    className="group flex h-full min-h-24 w-full items-center gap-3 rounded-2xl border border-cream-300 bg-cream-50 p-3 text-left transition-colors hover:bg-cream-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-600"
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold tabular-nums ${video.rank === 1 ? "bg-amber-100 text-amber-800" : video.rank === 2 ? "bg-slate-100 text-slate-700" : video.rank === 3 ? "bg-orange-100 text-orange-800" : "bg-card text-brown-600"}`}
                      aria-label={`${video.rank}位`}
                    >
                      {video.rank}
                    </span>
                    <span className="relative h-12 w-20 shrink-0 overflow-hidden rounded-lg bg-aqua-100">
                      {video.thumbnailUrl ? (
                        <img
                          src={video.thumbnailUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <PlayCircle
                          className="m-auto h-full text-aqua-700"
                          size={22}
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-xs font-semibold leading-relaxed text-brown-800 sm:text-sm">
                        {video.title}
                      </span>
                      <span className="mt-1 block truncate text-[10px] text-muted-foreground">
                        {video.category}
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-forest-700">
                        <BarChart3 size={12} />
                        閲覧 {video.viewCount.toLocaleString("ja-JP")}回
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <div className="rounded-2xl border border-dashed border-cream-300 py-9 text-center text-sm text-muted-foreground">
              <BarChart3 size={25} className="mx-auto mb-2 text-aqua-700" />
              この期間の閲覧データはまだありません。
              <p className="mt-2 text-xs">
                動画が再生されるとランキングに反映されます。
              </p>
            </div>
          )}
          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
            サイト内の再生開始数で集計します。YouTube全体の再生回数とは異なります。一時停止・再開では重複加算しません。過去の履歴は確認できる初回視聴のみを反映しています。
          </p>
        </TabsContent>
      </Tabs>
    </section>
  );
}
