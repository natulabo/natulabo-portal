import { useAuth } from "@/_core/hooks/useAuth";
import MemberLayout from "@/components/MemberLayout";
import { usePageView } from "@/hooks/usePageView";
import { trpc } from "@/lib/trpc";
import { sectionTone, tone } from "@/lib/categoryTheme";
import {
  getTokyoMonthLabel,
  selectTokyoMonthlyEvents,
  TOKYO_TIME_ZONE,
} from "@shared/monthlyEvents";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  Heart,
  House,
  Link2,
  MessageCircleHeart,
  Play,
  Settings2,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";

const HOME_CAROUSEL_MAX_ITEMS = 10;

const menuItems = [
  {
    href: "/dashboard",
    icon: House,
    title: "ホーム",
    en: "HOME",
    description:
      "お知らせ、準備の進捗、おすすめコンテンツを確認する会員ホームです。",
  },
  {
    href: "/setup",
    icon: WandSparkles,
    title: "はじめに",
    en: "START HERE",
    description: "初めての方は、準備ステップを上から順番に進めてください。",
  },
  {
    href: "/videos",
    icon: BookOpen,
    title: "学習動画",
    en: "VIDEO LIBRARY",
    description:
      "カテゴリを選び、見たい動画を再生できます。続きからの再生にも対応しています。",
  },
  {
    href: "/recipes",
    icon: Sparkles,
    title: "クラフトレシピ",
    en: "RECIPES",
    description: "暮らしに取り入れやすいレシピを一覧から選んで確認できます。",
  },
  {
    href: "/testimonials",
    icon: Heart,
    title: "体験談",
    en: "TRUE STORIES",
    description: "メンバーの体験談から、日々の使い方のヒントを見つけられます。",
  },
  {
    href: "/calendar",
    icon: CalendarDays,
    title: "イベント",
    en: "EVENTS",
    description: "イベントや講座の日程を確認し、参加申し込みへ進めます。",
  },
  {
    href: "/contact",
    icon: MessageCircleHeart,
    title: "お問い合わせ",
    en: "CONTACT",
    description: "困ったときは、内容に合った相談窓口を確認してください。",
  },
  {
    href: "/links",
    icon: Link2,
    title: "リンク集",
    en: "USEFUL LINKS",
    description: "よく使う外部サイトや関連サービスをまとめています。",
  },
] as const;

type Topic = {
  id: number;
  title: string;
  body: string | null;
  imageUrl: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
  sortOrder: number;
  isPublished: "published" | "draft";
};

const gradients = [
  "linear-gradient(125deg, var(--mint-100) 0%, var(--mint-300) 100%)",
  "linear-gradient(125deg, var(--aqua-100) 0%, var(--aqua-300) 100%)",
  "linear-gradient(125deg, var(--butter-100) 0%, var(--butter-300) 100%)",
  "linear-gradient(125deg, var(--blossom-100) 0%, var(--blossom-300) 100%)",
  "linear-gradient(125deg, var(--lilac-100) 0%, var(--lilac-300) 100%)",
];

function SectionHeader({
  no,
  title,
  href,
}: {
  no: string;
  title: string;
  href?: string;
}) {
  return (
    <div className="mb-5 flex items-end justify-between">
      <div className="flex items-center gap-3">
        <span
          className="font-display text-gold-500"
          style={{ fontSize: "0.64rem", letterSpacing: "0.22em" }}
        >
          {no}
        </span>
        <span className="h-px w-7 bg-gold-400" />
        <span className="font-serif text-base font-medium tracking-[0.07em] text-brown-800">
          {title}
        </span>
      </div>
      {href && (
        <Link
          href={href}
          className="group flex items-center gap-1.5 text-xs font-medium tracking-[0.06em] text-brown-800"
        >
          すべて見る{" "}
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}

export default function Dashboard() {
  usePageView("ダッシュボード");
  const { user } = useAuth();
  const { data: events, isLoading: eventsLoading } = trpc.event.list.useQuery(
    {}
  );
  const { data: videos } = trpc.video.list.useQuery();
  const { data: steps = [], isLoading: stepsLoading } =
    trpc.setup.list.useQuery();
  const { data: progress } = trpc.setup.myProgress.useQuery();
  const utils = trpc.useUtils();
  const toggleCompletion = trpc.setup.toggleCompletion.useMutation({
    onSuccess: () => {
      void utils.setup.myProgress.invalidate();
    },
  });
  const now = new Date();
  const completedStepIds = new Set(progress?.completedStepIds ?? []);
  const completedCount = steps.filter(step =>
    completedStepIds.has(step.id)
  ).length;
  const nextStep = steps.find(step => !completedStepIds.has(step.id));
  const allCompleted = steps.length > 0 && completedCount === steps.length;
  const monthlyEvents = selectTokyoMonthlyEvents(events ?? [], now);
  const currentMonthLabel = getTokyoMonthLabel(now);
  const upcomingEvents =
    events?.filter(event => new Date(event.startAt) >= now).slice(0, 3) ?? [];
  const latestVideos =
    videos?.filter(video => video.isLatest).slice(0, 2) ?? [];

  return (
    <MemberLayout>
      <div className="px-4 py-5 sm:px-7 sm:py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-[1280px] space-y-9 lg:space-y-12">
          <section aria-labelledby="monthly-events-title">
            <div className="relative overflow-hidden rounded-card animate-fade-in-up">
              <div aria-hidden="true" className="absolute inset-0 bg-cream-100">
                <span className="soft-blob natu-float -right-10 -top-16 h-72 w-72 bg-mint-300 opacity-45" />
                <span className="soft-blob -bottom-24 right-32 h-56 w-56 bg-butter-300 opacity-40" />
              </div>
              <div className="relative p-6 sm:p-8">
                <div className="flex items-center justify-between gap-4">
                  <span
                    className="font-display text-mint-700"
                    style={{ fontSize: "0.63rem", letterSpacing: "0.2em" }}
                  >
                    MEMBER&apos;S HOME
                  </span>
                  <span
                    className="rounded-pill border border-mint-300 bg-card px-3 py-1 font-display text-brown-600"
                    style={{ fontSize: "0.58rem", letterSpacing: "0.14em" }}
                  >
                    {now.toLocaleDateString("ja-JP", {
                      timeZone: TOKYO_TIME_ZONE,
                      month: "long",
                      day: "numeric",
                      weekday: "short",
                    })}
                  </span>
                </div>
                <p
                  className="mt-6 font-display text-mint-700"
                  style={{ fontSize: "0.78rem", letterSpacing: "0.14em" }}
                >
                  HELLO, {user?.name ?? "MEMBER"}
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p
                      className="font-display text-gold-600"
                      style={{ fontSize: "0.6rem", letterSpacing: "0.2em" }}
                    >
                      MONTHLY EVENTS
                    </p>
                    <h1
                      id="monthly-events-title"
                      className="mt-1 font-serif text-brown-800"
                      style={{
                        fontSize: "clamp(1.45rem, 3vw, 2.15rem)",
                        letterSpacing: "0.03em",
                        lineHeight: 1.4,
                      }}
                    >
                      {currentMonthLabel}のイベント
                    </h1>
                  </div>
                  {!eventsLoading && (
                    <span className="w-fit rounded-pill bg-card/90 px-3 py-1.5 text-xs font-semibold text-mint-700">
                      {monthlyEvents.length}件
                    </span>
                  )}
                </div>

                {eventsLoading ? (
                  <div className="mt-5 grid gap-2 sm:grid-cols-2">
                    {[1, 2].map(item => (
                      <div
                        key={item}
                        className="h-24 animate-pulse rounded-2xl bg-card/70"
                      />
                    ))}
                  </div>
                ) : monthlyEvents.length > 0 ? (
                  <div className="mt-5 grid gap-2 sm:grid-cols-2">
                    {monthlyEvents.map(event => {
                      const date = new Date(event.startAt);
                      return (
                        <article
                          key={event.id}
                          className="rounded-2xl border border-white/80 bg-card/90 p-4 shadow-soft backdrop-blur"
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-mint-100 text-mint-700">
                              <span className="font-display text-[0.52rem] tracking-[0.12em]">
                                {date
                                  .toLocaleDateString("ja-JP", {
                                    timeZone: TOKYO_TIME_ZONE,
                                    month: "numeric",
                                  })
                                  .replace("月", "")}
                              </span>
                              <span className="font-serif text-lg font-semibold leading-none">
                                {date.toLocaleDateString("ja-JP", {
                                  timeZone: TOKYO_TIME_ZONE,
                                  day: "numeric",
                                })}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[10px] font-medium tracking-[0.08em] text-mint-700">
                                {date.toLocaleDateString("ja-JP", {
                                  timeZone: TOKYO_TIME_ZONE,
                                  month: "long",
                                  day: "numeric",
                                  weekday: "short",
                                })}
                                {" ・ "}
                                {date.toLocaleTimeString("ja-JP", {
                                  timeZone: TOKYO_TIME_ZONE,
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </p>
                              <h2 className="mt-1 line-clamp-2 text-sm font-semibold leading-relaxed text-brown-800">
                                {event.title}
                              </h2>
                              {event.location && (
                                <p className="mt-1 truncate text-xs text-brown-500">
                                  {event.location}
                                </p>
                              )}
                            </div>
                          </div>
                          {event.description && (
                            <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-brown-600">
                              {event.description}
                            </p>
                          )}
                          <div className="mt-3 flex justify-end">
                            {event.formUrl ? (
                              <a
                                href={event.formUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-pill bg-mint-600 px-3 py-1.5 text-xs font-semibold text-white"
                              >
                                申し込む{" "}
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <Link
                                href="/calendar"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-mint-700"
                              >
                                詳細を見る{" "}
                                <ChevronRight className="h-3.5 w-3.5" />
                              </Link>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl border border-white/80 bg-card/85 p-5 text-center backdrop-blur">
                    <CalendarDays className="mx-auto h-6 w-6 text-mint-600" />
                    <p className="mt-2 text-sm font-medium text-brown-700">
                      今月のイベントは現在準備中です
                    </p>
                    <Link
                      href="/calendar"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-mint-700"
                    >
                      イベントページを見る{" "}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section aria-labelledby="home-progress-title">
            <SectionHeader no="01" title="はじめての準備" href="/setup" />
            {stepsLoading ? (
              <div className="h-36 animate-pulse rounded-2xl bg-cream-100" />
            ) : steps.length === 0 ? (
              <EmptyPanel label="準備ステップをお待ちください" />
            ) : (
              <div className="rounded-2xl border border-apricot-300 bg-apricot-100 p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2
                      id="home-progress-title"
                      className="text-base font-semibold text-brown-800"
                    >
                      準備の進捗
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-brown-600">
                      確認できたステップを完了にして、あなたのペースで進めましょう。
                    </p>
                  </div>
                  <span className="w-fit rounded-pill bg-card px-3 py-1.5 text-sm font-bold text-apricot-700">
                    {completedCount} / {steps.length} 達成中
                  </span>
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-pill bg-card/80">
                  <div
                    className="h-full rounded-pill bg-apricot-500 transition-all duration-200"
                    style={{
                      width: `${Math.round((completedCount / steps.length) * 100)}%`,
                    }}
                  />
                </div>
                {allCompleted ? (
                  <div className="mt-4 flex items-start gap-3 rounded-xl bg-mint-100 p-3 text-sm text-mint-700">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                    <p>
                      {progress?.completionMessage ??
                        "すべてのステップを完了しました！"}
                    </p>
                  </div>
                ) : nextStep ? (
                  <div className="mt-4 flex flex-col gap-3 rounded-xl bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-[10px] font-medium tracking-[0.16em] text-apricot-700">
                        NEXT STEP
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-brown-800">
                        {nextStep.title}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        href="/setup"
                        className="inline-flex h-9 items-center justify-center rounded-xl border border-cream-300 px-3 text-xs font-medium text-brown-600"
                      >
                        内容を見る
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          toggleCompletion.mutate({ setupStepId: nextStep.id })
                        }
                        disabled={toggleCompletion.isPending}
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-apricot-500 px-3 text-xs font-semibold text-white disabled:opacity-60"
                      >
                        <CheckCircle2 size={14} />
                        完了にする
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <TopicsCarousel />

          <section aria-labelledby="content-guide-title">
            <SectionHeader no="02" title="各ページの使い方" />
            <p
              id="content-guide-title"
              className="-mt-2 mb-4 text-xs text-brown-500"
            >
              目的に合わせて、気になるコンテンツを選んでください。
            </p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {menuItems.map((item, index) => {
                const Icon = item.icon;
                const t = tone(sectionTone[item.href]);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group card-hover relative overflow-hidden rounded-card border border-cream-300 bg-cream-100 p-4 sm:p-5"
                    style={{ animationDelay: `${index * 60}ms` }}
                  >
                    <span
                      aria-hidden="true"
                      className={`soft-blob -right-5 -top-6 h-20 w-20 ${t.surface} opacity-80`}
                    />
                    <div className="relative flex items-start gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-pill transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110 ${t.surface} ${t.ink}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-brown-800">
                              {item.title}
                            </p>
                            <span
                              className={`mt-0.5 block font-display ${t.ink}`}
                              style={{
                                fontSize: "0.5rem",
                                letterSpacing: "0.12em",
                              }}
                            >
                              {item.en}
                            </span>
                          </div>
                          <ArrowUpRight
                            className={`h-4 w-4 shrink-0 ${t.ink}`}
                          />
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-brown-600">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          <section className="grid gap-10 xl:grid-cols-2">
            <div>
              <SectionHeader no="03" title="直近のイベント" href="/calendar" />
              {upcomingEvents.length > 0 ? (
                <div className="space-y-2">
                  {upcomingEvents.map(event => {
                    const date = new Date(event.startAt);
                    return (
                      <Link
                        key={event.id}
                        href="/calendar"
                        className="group flex items-center gap-4 rounded-2xl border border-cream-300 bg-white p-4 transition-shadow hover:shadow-md"
                      >
                        <div className="w-14 shrink-0 rounded-xl bg-cream-100 py-2 text-center">
                          <p
                            className="font-display text-gold-600"
                            style={{
                              fontSize: "0.55rem",
                              letterSpacing: "0.18em",
                            }}
                          >
                            {date.getMonth() + 1}月
                          </p>
                          <p className="font-serif text-[1.35rem] font-medium leading-[1.15] text-forest-600">
                            {date.getDate()}
                          </p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium tracking-[0.04em] text-brown-800">
                            {event.title}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-light text-brown-500">
                            <Clock3 className="h-3 w-3" />
                            {event.location ??
                              date.toLocaleTimeString("ja-JP", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-brown-300" />
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <EmptyPanel label="これからのイベントは準備中です" />
              )}
            </div>
            <div>
              <SectionHeader no="04" title="最新動画" href="/videos" />
              {latestVideos.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {latestVideos.map(video => (
                    <Link
                      key={video.id}
                      href={`/videos#video-${video.id}`}
                      className="group overflow-hidden rounded-2xl border border-cream-300 bg-white transition-all duration-300 hover:-translate-y-1"
                    >
                      <div className="relative h-28 overflow-hidden bg-forest-600">
                        {video.thumbnailUrl && (
                          <img
                            src={video.thumbnailUrl}
                            alt=""
                            aria-hidden="true"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        )}
                        <div
                          className="absolute inset-0"
                          style={{
                            background: video.thumbnailUrl
                              ? "transparent"
                              : "linear-gradient(130deg, var(--forest-600), var(--forest-400))",
                          }}
                        />
                        <span className="absolute bottom-3 left-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-forest-600">
                          <Play className="ml-0.5 h-3.5 w-3.5" />
                        </span>
                      </div>
                      <div className="p-4">
                        <p
                          className="font-display text-gold-600"
                          style={{
                            fontSize: "0.55rem",
                            letterSpacing: "0.18em",
                          }}
                        >
                          {video.category}
                        </p>
                        <p className="mt-2 line-clamp-2 font-serif text-sm font-medium leading-relaxed tracking-[0.04em] text-brown-800">
                          {video.title}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyPanel label="新しい動画を準備中です" />
              )}
            </div>
          </section>
        </div>
      </div>
    </MemberLayout>
  );
}

function EmptyPanel({ label }: { label: string }) {
  return (
    <div className="flex min-h-[8rem] items-center justify-center rounded-2xl border border-dashed border-cream-400 bg-white">
      <p className="text-xs font-light tracking-[0.05em] text-brown-500">
        {label}
      </p>
    </div>
  );
}

function TopicsCarousel() {
  const { data: rawTopics = [], isLoading } = trpc.topic.list.useQuery();
  const topics = rawTopics.slice(0, HOME_CAROUSEL_MAX_ITEMS) as Topic[];
  const [current, setCurrent] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef(0);
  const dragDeltaX = useRef(0);
  const autoPlayRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const count = topics.length;
  const goTo = useCallback(
    (index: number) => {
      if (count > 0) setCurrent(((index % count) + count) % count);
    },
    [count]
  );
  const next = useCallback(() => goTo(current + 1), [current, goTo]);
  const previous = useCallback(() => goTo(current - 1), [current, goTo]);
  useEffect(() => {
    if (count <= 1) return;
    autoPlayRef.current = setInterval(next, 6000);
    return () => {
      if (autoPlayRef.current) clearInterval(autoPlayRef.current);
    };
  }, [count, next]);
  const resetAutoPlay = () => {
    if (autoPlayRef.current) clearInterval(autoPlayRef.current);
    if (count > 1) autoPlayRef.current = setInterval(next, 6000);
  };
  const dragStart = (clientX: number) => {
    setIsDragging(true);
    dragStartX.current = clientX;
    dragDeltaX.current = 0;
    if (autoPlayRef.current) clearInterval(autoPlayRef.current);
  };
  const dragMove = (clientX: number) => {
    if (isDragging) dragDeltaX.current = clientX - dragStartX.current;
  };
  const dragEnd = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (dragDeltaX.current < -45) next();
    if (dragDeltaX.current > 45) previous();
    resetAutoPlay();
  };
  if (isLoading || count === 0) return null;
  const topic = topics[current];
  const topicHref = topic.buttonUrl ?? "/dashboard";
  const isExternal = /^https?:\/\//.test(topicHref);
  const content = (
    <div className="relative z-10 flex h-full flex-col justify-between p-4 sm:p-5">
      <div className="flex w-fit items-center gap-3 rounded-pill border border-white/70 bg-white/85 px-2.5 py-1 backdrop-blur">
        <span
          className="font-display text-forest-600"
          style={{ fontSize: "0.60rem", letterSpacing: "0.24em" }}
        >
          HOME SLIDES
        </span>
        <span
          className="font-display text-brown-600"
          style={{ fontSize: "0.58rem", letterSpacing: "0.16em" }}
        >
          {String(current + 1).padStart(2, "0")} /{" "}
          {String(count).padStart(2, "0")}
        </span>
      </div>
      <div className="max-w-xl rounded-xl border border-white/75 bg-white/90 p-3.5 shadow-soft backdrop-blur sm:p-4">
        <p className="line-clamp-2 text-[clamp(0.95rem,2.4vw,1.3rem)] font-bold leading-snug tracking-[0.02em] text-brown-800">
          {topic.title}
        </p>
        {topic.body && (
          <p className="mt-1.5 line-clamp-2 max-w-lg text-xs leading-relaxed text-brown-600">
            {topic.body}
          </p>
        )}
        {topic.buttonText && topic.buttonUrl && (
          <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.04em] text-forest-600">
            {topic.buttonText}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        )}
      </div>
    </div>
  );
  return (
    <section aria-label="ホームスライド">
      <SectionHeader no="HOME" title="おすすめ・お知らせ" />
      <div
        className="relative h-[12rem] select-none overflow-hidden rounded-card sm:h-[14rem]"
        style={{ cursor: isDragging ? "grabbing" : "grab" }}
        onMouseDown={event => dragStart(event.clientX)}
        onMouseMove={event => dragMove(event.clientX)}
        onMouseUp={dragEnd}
        onMouseLeave={dragEnd}
        onTouchStart={event => dragStart(event.touches[0].clientX)}
        onTouchMove={event => dragMove(event.touches[0].clientX)}
        onTouchEnd={dragEnd}
      >
        <div
          className="absolute inset-0 transition-all duration-700"
          style={{
            background: topic.imageUrl
              ? `url(${topic.imageUrl}) center/cover no-repeat`
              : gradients[current % gradients.length],
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: topic.imageUrl
              ? "linear-gradient(to top, rgba(10,25,13,0.28) 0%, rgba(10,25,13,0.04) 58%, rgba(10,25,13,0.08) 100%)"
              : "linear-gradient(to top, rgba(0,0,0,0.20), transparent)",
          }}
        />
        <div className="absolute -right-20 -top-36 h-96 w-96 rounded-full border border-white/20" />
        {topic.buttonUrl ? (
          isExternal ? (
            <a
              href={topicHref}
              target="_blank"
              rel="noreferrer"
              className="absolute inset-0 z-10"
            >
              {content}
            </a>
          ) : (
            <Link href={topicHref} className="absolute inset-0 z-10">
              {content}
            </Link>
          )
        ) : (
          content
        )}
        {count > 1 && (
          <>
            <button
              aria-label="前のスライド"
              onClick={event => {
                event.stopPropagation();
                previous();
                resetAutoPlay();
              }}
              className="absolute left-4 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-white/80 text-forest-600 backdrop-blur sm:flex"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              aria-label="次のスライド"
              onClick={event => {
                event.stopPropagation();
                next();
                resetAutoPlay();
              }}
              className="absolute right-4 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/70 bg-white/80 text-forest-600 backdrop-blur sm:flex"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <div className="absolute bottom-3 right-4 z-20 flex gap-1.5 rounded-pill bg-white/85 px-2 py-1.5 backdrop-blur">
              {topics.map((item, index) => (
                <button
                  key={item.id}
                  aria-label={`${index + 1}枚目のスライドを表示`}
                  onClick={event => {
                    event.stopPropagation();
                    goTo(index);
                    resetAutoPlay();
                  }}
                  className="rounded-full transition-all duration-300"
                  style={{
                    width: index === current ? "1.45rem" : "0.42rem",
                    height: "0.42rem",
                    background:
                      index === current
                        ? "var(--gold-500)"
                        : "var(--brown-300)",
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
