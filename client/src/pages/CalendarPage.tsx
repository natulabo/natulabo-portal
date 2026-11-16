import MemberLayout from "@/components/MemberLayout";
import ContentVisualHero from "@/components/ContentVisualHero";
import { trpc } from "@/lib/trpc";
import { usePageView } from "@/hooks/usePageView";
import { Button } from "@/components/ui/button";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Copy, ExternalLink, MapPin, Megaphone, Rss } from "lucide-react";
import { useState } from "react";

const categoryColors: Record<string, { bg: string; text: string; dot: string }> = {
  company: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  team: { bg: "bg-green-50", text: "text-green-700", dot: "bg-green-500" },
  online: { bg: "bg-purple-50", text: "text-purple-700", dot: "bg-purple-500" },
  workshop: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  seminar: { bg: "bg-pink-50", text: "text-pink-700", dot: "bg-pink-500" },
  business: { bg: "bg-indigo-50", text: "text-indigo-700", dot: "bg-indigo-500" },
  user: { bg: "bg-teal-50", text: "text-teal-700", dot: "bg-teal-500" },
};

const categoryLabels: Record<string, string> = {
  company: "本社", team: "チーム", online: "オンライン",
  workshop: "ワークショップ", seminar: "セミナー",
  business: "ビジネス", user: "愛用者",
};

const DAYS = ["日", "月", "火", "水", "木", "金", "土"];

export default function CalendarPage() {
  usePageView("カレンダー");
  const { data: allEvents } = trpc.event.list.useQuery({});
  const { data: campaigns } = trpc.campaign.list.useQuery();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const events = allEvents;

  const calendarFeedUrl = `${window.location.origin}/api/calendar/natulabo.ics`;
  const googleSubscribeUrl = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calendarFeedUrl)}`;
  const appleSubscribeUrl = calendarFeedUrl.replace(/^https?:/, "webcal:");

  const copyCalendarFeedUrl = async () => {
    await navigator.clipboard.writeText(calendarFeedUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const getEventsForDate = (day: number) => {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return (events ?? []).filter((e) => {
      const d = new Date(e.startAt);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return ds === dateStr;
    });
  };

  const selectedEvents = selectedDate
    ? (events ?? []).filter((e) => {
        const d = new Date(e.startAt);
        const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        return ds === selectedDate;
      })
    : [];

  const upcomingEvents = (events ?? [])
    .filter((e) => new Date(e.startAt) >= new Date())
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, 6);

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  return (
    <MemberLayout>
      <div className="container py-6 lg:py-8 space-y-6">
        <ContentVisualHero eyebrow="EVENTS & COMMUNITY" title="イベント・講座カレンダー" description="学び、つながり、日々の暮らしを豊かにする予定をカレンダーから確認できます。" icon={CalendarDays} tone="lilac" compact />

        {campaigns && campaigns.length > 0 && (
          <section className="space-y-3 animate-fade-in-up" aria-labelledby="campaign-title">
            <div className="flex items-center gap-2"><Megaphone size={16} className="text-butter-700" /><h2 id="campaign-title" className="text-base font-semibold">お知らせ・キャンペーン</h2></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {campaigns.map((campaign) => (
                <article key={campaign.id} className="rounded-2xl border border-butter-300 bg-butter-100 p-4">
                  <h3 className="text-sm font-semibold text-brown-800">{campaign.title}</h3>
                  {campaign.description && <p className="mt-1.5 text-xs leading-relaxed text-brown-600">{campaign.description}</p>}
                  {campaign.ctaUrl && <a href={campaign.ctaUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-butter-700 hover:underline"><ExternalLink size={12} />{campaign.ctaLabel ?? "申込み・詳細を見る"}</a>}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* 購読の導線。カレンダー本体を早く見せたいので、説明は最小限にして1行に収める。 */}
        <section className="rounded-card border border-cream-300 bg-cream-100 px-4 py-3 animate-fade-in-up" aria-labelledby="calendar-subscribe-title">
          <div className="flex items-center gap-3">
              <h2 id="calendar-subscribe-title" className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-brown-700">
                <Rss size={13} aria-hidden="true" className="text-primary" />
                全会員向け予定を購読
            </h2>
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto scrollbar-hide">
              <Button asChild size="sm" className="shrink-0 rounded-pill bg-primary px-3 text-primary-foreground hover:bg-primary/90">
                <a href={googleSubscribeUrl} target="_blank" rel="noopener noreferrer"><CalendarPlus size={13} aria-hidden="true" />Google</a>
              </Button>
              <Button asChild size="sm" variant="outline" className="shrink-0 rounded-pill px-3">
                <a href={appleSubscribeUrl}><CalendarPlus size={13} aria-hidden="true" />Apple</a>
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={copyCalendarFeedUrl} className="shrink-0 rounded-pill px-2" aria-label="共有カレンダーの購読用URLをコピー">
                <Copy size={13} aria-hidden="true" />{copied ? "コピー済" : "URL"}
              </Button>
            </div>
          </div>
        </section>

        {/* Calendar */}
        <div className="bg-card rounded-2xl border border-border p-4 animate-fade-in-up stagger-1">
          {/* Month nav */}
          <div className="flex items-center justify-between mb-4">
            <Button variant="ghost" size="icon" onClick={prevMonth} aria-label="前の月を表示" className="rounded-xl">
              <ChevronLeft size={18} />
            </Button>
            <h2 className="font-semibold text-base">{year}年 {month + 1}月</h2>
            <Button variant="ghost" size="icon" onClick={nextMonth} aria-label="次の月を表示" className="rounded-xl">
              <ChevronRight size={18} />
            </Button>
          </div>

          {/* Day headers */}
          <div className="grid grid-cols-7 mb-2">
            {DAYS.map((d, i) => (
              <div key={d} className={`text-center text-xs font-medium py-1 ${i === 0 ? "text-rose-500" : i === 6 ? "text-blue-500" : "text-muted-foreground"}`}>
                {d}
              </div>
            ))}
          </div>

          {/* Calendar grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {Array.from({ length: firstDay }).map((_, i) => (
              <div key={`empty-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const dayEvents = getEventsForDate(day);
              const isToday = dateStr === todayStr;
              const isSelected = dateStr === selectedDate;
              const dayOfWeek = (firstDay + i) % 7;

              return (
                <button
                  key={day}
                  onClick={() => setSelectedDate(isSelected ? null : dateStr)}
                  className={`relative flex flex-col items-center py-1.5 rounded-xl transition-all ${
                    isSelected
                      ? "bg-primary/10 ring-1 ring-primary/30"
                      : isToday
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted"
                  }`}
                >
                  <span className={`text-xs font-medium ${
                    isToday ? "text-primary-foreground" :
                    dayOfWeek === 0 ? "text-rose-500" :
                    dayOfWeek === 6 ? "text-blue-500" :
                    "text-foreground"
                  }`}>
                    {day}
                  </span>
                  {dayEvents.length > 0 && (
                    <div className="flex gap-0.5 mt-0.5 flex-wrap justify-center">
                      {dayEvents.slice(0, 2).map((e) => (
                        <div
                          key={e.id}
                          className={`w-1.5 h-1.5 rounded-full ${categoryColors[e.category]?.dot ?? "bg-gray-400"}`}
                        />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected date events */}
        {selectedDate && selectedEvents.length > 0 && (
          <div className="animate-fade-in-up space-y-3">
            <h3 className="text-sm font-semibold text-foreground">
              {selectedDate.replace(/-/g, "/")} のイベント
            </h3>
            {selectedEvents.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}

        {/* Upcoming events list */}
        <div className="animate-fade-in-up stagger-2">
          <h2 className="text-base font-semibold mb-3">今後の予定</h2>
          {upcomingEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">予定されているイベントはありません</p>
          ) : (
            <div className="space-y-3">
              {upcomingEvents.map((event, index) => (
                <div key={event.id} className="animate-fade-in-up" style={{ animationDelay: `${index * 60}ms` }}>
                  <EventCard event={event} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </MemberLayout>
  );
}

function EventCard({ event }: { event: { id: number; title: string; description?: string | null; category: string; startAt: Date; endAt?: Date | null; location?: string | null; formUrl?: string | null; audienceType: "all" | "team"; teamName?: string | null } }) {
  const colors = categoryColors[event.category] ?? categoryColors.online;
  const start = new Date(event.startAt);
  const end = event.endAt ? new Date(event.endAt) : new Date(start.getTime() + 60 * 60 * 1000);
  const googleCalendarUrl = (() => {
    const format = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const details = [event.description, event.formUrl ? `申込み・詳細: ${event.formUrl}` : null].filter(Boolean).join("\n\n");
    const query = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates: `${format(start)}/${format(end)}` });
    if (details) query.set("details", details);
    if (event.location) query.set("location", event.location);
    return `https://calendar.google.com/calendar/render?${query.toString()}`;
  })();
  return (
    <div className={`bg-card rounded-2xl border p-4 ${colors.bg.replace("bg-", "border-").replace("-50", "-100")}`}>
      <div className="flex items-start gap-3">
        <div className={`w-12 h-12 rounded-xl ${colors.bg} flex flex-col items-center justify-center shrink-0`}>
          <span className="text-xs text-muted-foreground">{start.getMonth() + 1}月</span>
          <span className={`text-lg font-bold leading-none ${colors.text}`}>{start.getDate()}</span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${colors.bg} ${colors.text}`}>
              {categoryLabels[event.category] ?? event.category}
            </span>
            {event.audienceType === "team" && <span className="rounded-full bg-mint-100 px-2 py-0.5 text-xs font-medium text-mint-700">{event.teamName ?? "チーム"} 限定</span>}
          </div>
          <h3 className="font-semibold text-sm text-foreground">{event.title}</h3>
          {event.description && (
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">{event.description}</p>
          )}
          <div className="flex flex-wrap gap-3 mt-2">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <span>🕐</span>
              <span>{start.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}</span>
              {event.endAt && (
                <span>〜{new Date(event.endAt).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" })}</span>
              )}
            </div>
            {event.location && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin size={11} />
                <span>{event.location}</span>
              </div>
            )}
          </div>
          {event.formUrl && (
            <a
              href={event.formUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 mt-3 text-xs font-medium ${colors.text} hover:underline`}
            >
              <ExternalLink size={12} />
              申込みフォームへ
            </a>
          )}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            <a href={googleCalendarUrl} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colors.text} hover:underline`}>
              <CalendarPlus size={13} aria-hidden="true" />Googleカレンダーに追加
            </a>
            {event.audienceType === "all" && <a href={`/api/calendar/events/${event.id}.ics`} download className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colors.text} hover:underline`}>
              <CalendarPlus size={13} aria-hidden="true" />Apple / Outlookに追加
            </a>}
          </div>
        </div>
      </div>
    </div>
  );
}
