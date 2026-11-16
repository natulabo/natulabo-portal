import { useAuth } from "@/_core/hooks/useAuth";
import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  Bell,
  ChevronRight,
  ExternalLink,
  Image,
  KeyRound,
  Leaf,
  Link2,
  LogOut,
  MessageCircle,
  Megaphone,
  Menu,
  Settings,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";

const navItems = [
  { href: "/admin",             icon: BarChart3,     label: "ダッシュボード",     en: "DASHBOARD" },
  { href: "/admin/users",       icon: Users,         label: "会員管理",           en: "MEMBERS" },
  { href: "/admin/access",      icon: Settings,      label: "アクセス・チーム管理", en: "ACCESS & TEAMS" },
  { href: "/admin/logs",        icon: Activity,      label: "閲覧ログ",           en: "ACTIVITY LOG" },
  { href: "/admin/submissions", icon: Bell,          label: "掲載申請・承認",      en: "SUBMISSIONS" },
  { href: "/admin/purchase-inquiries", icon: MessageCircle, label: "購入・相談申請", en: "PURCHASE REQUESTS" },
  { href: "/admin/videos",      icon: BookOpen,      label: "動画管理",           en: "VIDEOS" },
  { href: "/admin/events",      icon: Calendar,      label: "イベント管理",       en: "EVENTS" },
  { href: "/admin/campaigns",   icon: Megaphone,     label: "キャンペーン管理",   en: "CAMPAIGNS" },
  { href: "/admin/exclusive",   icon: KeyRound,      label: "限定コンテンツ管理", en: "EXCLUSIVE" },
  { href: "/admin/contact",     icon: MessageCircle, label: "問い合わせ先管理",   en: "CONTACT" },
  { href: "/admin/links",       icon: Link2,         label: "外部リンク管理",     en: "LINKS" },
  { href: "/admin/setup",       icon: Settings,      label: "初期設定管理",       en: "SETUP" },
  { href: "/admin/images",      icon: Image,         label: "画像管理",           en: "IMAGES" },
  { href: "/admin/invitations", icon: ExternalLink,  label: "招待コード管理",     en: "INVITES" },
  { href: "/admin/testimonials", icon: Leaf,          label: "体験談管理",         en: "STORIES" },
  { href: "/admin/topics",        icon: Leaf,          label: "トピックス管理",       en: "TOPICS" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, loading } = useAuth();
  const [location, navigate] = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { data: pendingCount, isError: pendingError } = trpc.submission.pendingCount.useQuery(undefined, {
    enabled: isAuthenticated && user?.role === "admin",
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const logoutMutation = trpc.auth.logout.useMutation({
    onSuccess: () => { window.location.href = "/"; },
  });

  useEffect(() => {
    if (!loading) {
      if (!isAuthenticated) {
        window.location.href = getLoginUrl();
      } else if (user?.role !== "admin") {
        navigate("/dashboard");
      }
    }
  }, [isAuthenticated, loading, user, navigate]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location]);

  if (loading || !isAuthenticated || user?.role !== "admin") {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "var(--cream-50)" }}
      >
        <div
          className="w-10 h-10 rounded-full flex items-center justify-center"
          style={{ background: "var(--forest-500)" }}
        >
          <Leaf className="w-5 h-5 text-white animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex" style={{ background: "var(--cream-50)" }}>

      {/* ── Sidebar ──────────────────────────────────────────────── */}
      <aside
        className="hidden lg:flex flex-col fixed left-0 top-0 h-full w-56 z-30"
        style={{
          background: "white",
          borderRight: "1px solid var(--cream-300)",
        }}
      >
        {/* Logo */}
        <div
          className="flex items-center gap-2.5 px-5 py-4"
          style={{ borderBottom: "1px solid var(--cream-200)" }}
        >
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: "var(--forest-500)" }}
          >
            <Leaf className="w-4 h-4 text-white" />
          </div>
          <div>
            <p
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: "0.8rem",
                fontWeight: 500,
                letterSpacing: "0.06em",
                color: "var(--brown-800)",
                lineHeight: 1.2,
              }}
            >
              NatuLabo
            </p>
            <p
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "0.5rem",
                letterSpacing: "0.3em",
                textTransform: "uppercase",
                color: "var(--gold-500)",
              }}
            >
              Admin
            </p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-2 py-4 space-y-0.5 overflow-y-auto">
          {navItems.map(({ href, icon: Icon, label, en }) => {
            const active = location === href || (href !== "/admin" && location.startsWith(href));
            return (
              <Link key={href} href={href}>
                <div
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg cursor-pointer transition-all duration-200"
                  style={{
                    background: active ? "var(--cream-100)" : "transparent",
                    borderLeft: active ? "2px solid var(--gold-400)" : "2px solid transparent",
                  }}
                  onMouseEnter={e => {
                    if (!active) (e.currentTarget as HTMLDivElement).style.background = "var(--cream-50)";
                  }}
                  onMouseLeave={e => {
                    if (!active) (e.currentTarget as HTMLDivElement).style.background = "transparent";
                  }}
                >
                  <Icon
                    size={14}
                    style={{ color: active ? "var(--forest-500)" : "var(--brown-300)", flexShrink: 0 }}
                  />
                  <div>
                    <p
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: "0.75rem",
                        fontWeight: active ? 500 : 300,
                        letterSpacing: "0.04em",
                        color: active ? "var(--brown-800)" : "var(--brown-500)",
                        lineHeight: 1.2,
                      }}
                    >
                      {label}
                      {href === "/admin/submissions" && Boolean(pendingCount) && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">{pendingCount}</span>}
                    </p>
                    <p
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: "0.48rem",
                        letterSpacing: "0.2em",
                        textTransform: "uppercase",
                        color: active ? "var(--gold-500)" : "var(--brown-300)",
                      }}
                    >
                      {en}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div
          className="px-2 py-3 space-y-0.5"
          style={{ borderTop: "1px solid var(--cream-200)" }}
        >
          <Link href="/dashboard">
            <div
              className="flex items-center gap-2.5 px-3 py-2 rounded-lg cursor-pointer transition-all duration-200"
              onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.background = "var(--cream-50)"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.background = "transparent"; }}
            >
              <Leaf size={14} style={{ color: "var(--brown-300)" }} />
              <p
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.72rem",
                  fontWeight: 300,
                  color: "var(--brown-500)",
                  letterSpacing: "0.04em",
                }}
              >
                会員ページへ
              </p>
            </div>
          </Link>
          <button
            onClick={() => logoutMutation.mutate()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-200"
            style={{ background: "transparent" }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "var(--cream-50)"; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
          >
            <LogOut size={14} style={{ color: "var(--brown-300)" }} />
            <p
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.72rem",
                fontWeight: 300,
                color: "var(--brown-300)",
                letterSpacing: "0.04em",
              }}
            >
              ログアウト
            </p>
          </button>
        </div>
      </aside>

      {/* ── Mobile header ────────────────────────────────────────── */}
      <div
        className="lg:hidden fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-4 h-14"
        style={{
          background: "rgba(255,255,255,0.96)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid var(--cream-300)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: "var(--forest-500)" }}>
            <Leaf className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <span
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: "0.82rem",
              fontWeight: 500,
              letterSpacing: "0.06em",
              color: "var(--brown-800)",
            }}
            >管理画面</span>
            <p className="truncate text-[0.58rem] text-brown-400">{navItems.find((item) => item.href === location)?.label ?? "ダッシュボード"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className="hidden xs:block rounded-full px-2.5 py-1.5 text-[0.68rem] text-forest-600">会員ページ</Link>
          <button type="button" aria-label="管理メニューを開く" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-full bg-cream-100 text-brown-700">
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* ── Main ─────────────────────────────────────────────────── */}
      <main className="flex-1 lg:pl-56 pt-14 lg:pt-0 min-h-screen">

        <div className="p-4 lg:p-6">
          {Boolean(pendingCount) && <Link href="/admin/submissions" className="mb-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900" role="status">
            <Bell size={18} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">未承認の掲載申請が{pendingCount}件あります</span><span className="mt-1 block text-xs">体験談・クラフトレシピの申請内容を確認してください。承認するまで会員には公開されません。</span></span>
            <ChevronRight size={18} className="shrink-0" />
          </Link>}
          {pendingError && <Link href="/admin/submissions" className="mb-4 block rounded-xl border border-border p-3 text-xs text-muted-foreground">掲載申請のお知らせを取得できませんでした。申請一覧で確認してください。</Link>}
          {children}
        </div>
      </main>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="管理メニュー">
          <button type="button" aria-label="メニューを閉じる" onClick={() => setMobileMenuOpen(false)} className="absolute inset-0 bg-brown-900/30" />
          <aside className="absolute inset-y-0 right-0 flex w-[86%] max-w-sm flex-col bg-cream-50 shadow-2xl">
            <div className="flex items-center justify-between border-b border-cream-300 bg-white px-5 py-4">
              <div><p className="font-serif text-base font-medium text-brown-800">管理メニュー</p><p className="font-display text-[0.55rem] tracking-[0.2em] text-gold-500">NATULABO ADMIN</p></div>
              <button type="button" aria-label="メニューを閉じる" onClick={() => setMobileMenuOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full bg-cream-100 text-brown-700"><X className="h-5 w-5" /></button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3">
              {navItems.map(({ href, icon: Icon, label, en }) => {
                const active = location === href || (href !== "/admin" && location.startsWith(href));
                return <Link key={href} href={href} className="block">
                  <div className={`mb-1 flex items-center gap-3 rounded-2xl px-4 py-3.5 ${active ? "bg-white shadow-soft" : "active:bg-cream-100"}`}>
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${active ? "bg-forest-500 text-white" : "bg-cream-200 text-brown-500"}`}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1"><span className={`block text-sm ${active ? "font-semibold text-brown-800" : "text-brown-600"}`}>{label}{href === "/admin/submissions" && Boolean(pendingCount) && <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{pendingCount}</span>}</span><span className="font-display text-[0.55rem] tracking-[0.16em] text-brown-300">{en}</span></span>
                    <ChevronRight className={`h-4 w-4 ${active ? "text-forest-500" : "text-brown-300"}`} />
                  </div>
                </Link>;
              })}
            </nav>
            <div className="border-t border-cream-300 bg-white p-3">
              <Link href="/dashboard" className="mb-1 flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-brown-600"><Leaf className="h-4 w-4 text-forest-500" />会員ページへ</Link>
              <button type="button" onClick={() => logoutMutation.mutate()} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-brown-500"><LogOut className="h-4 w-4" />ログアウト</button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
