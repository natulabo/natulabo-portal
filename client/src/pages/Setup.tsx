import MemberLayout from "@/components/MemberLayout";
import ContentVisualHero from "@/components/ContentVisualHero";
import { trpc } from "@/lib/trpc";
import { usePageView } from "@/hooks/usePageView";
import { isSafeSetupUrl, parseSetupActions, type SetupAction } from "@shared/setupActions";
import {
  Apple, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Heart,
  Instagram, Link2, MessageCircle, PlayCircle, Smartphone, Sparkles,
  Trophy, UserRound, type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const actionIcons: Record<SetupAction["icon"], LucideIcon> = {
  profile: UserRound,
  chat: MessageCircle,
  instagram: Instagram,
  apple: Apple,
  android: Smartphone,
  video: PlayCircle,
  heart: Heart,
  ranking: Trophy,
  link: Link2,
};

export default function Setup() {
  usePageView("初期設定フロー");
  const { data: steps, isLoading, isError, refetch: refetchSteps } = trpc.setup.list.useQuery();
  const {
    data: progress, isLoading: progressLoading, isError: progressError,
    refetch: refetchProgress,
  } = trpc.setup.myProgress.useQuery();
  const utils = trpc.useUtils();
  const toggleCompletion = trpc.setup.toggleCompletion.useMutation({
    onSuccess: () => { void utils.setup.myProgress.invalidate(); },
    onError: () => toast.error("完了状態を更新できませんでした。もう一度お試しください。"),
  });
  const [expanded, setExpanded] = useState<number | null>(null);
  const initialized = useRef(false);
  useEffect(() => {
    // Open the first step once, then keep the selected ID even if the list changes order.
    if (!initialized.current && steps?.length) {
      initialized.current = true;
      setExpanded(steps[0].id);
    }
  }, [steps]);
  const completedStepIds = new Set(progress?.completedStepIds ?? []);
  const completedCount = (steps ?? []).filter((step) => completedStepIds.has(step.id)).length;
  const allCompleted = !progressError && !isError && Boolean(steps?.length) && completedCount === steps?.length;

  return (
    <MemberLayout>
      <div className="container py-6 lg:py-8">
        <ContentVisualHero eyebrow="START HERE" title="はじめての方へ" description="dōTERRAをより楽しむために、まずこちらの準備ステップを順番に進めてください。" icon={Sparkles} tone="apricot" />

        {!isLoading && !isError && !progressError && (steps?.length ?? 0) > 0 && (
          <section className="mb-6 rounded-2xl border border-apricot-300 bg-apricot-100 p-4 animate-fade-in-up" aria-label="初期設定の進捗">
            <div className="flex items-center justify-between gap-3"><div><p className="text-sm font-semibold text-brown-800">準備の進捗</p><p className="mt-0.5 text-xs text-brown-600">確認できたステップをチェックしてください。</p></div><span className="shrink-0 rounded-pill bg-card px-3 py-1.5 text-sm font-bold text-apricot-700">{progressLoading ? "確認中…" : `${completedCount} / ${steps?.length} 達成中`}</span></div>
            <div className="mt-3 h-2 overflow-hidden rounded-pill bg-card/70" role="progressbar" aria-label="準備の達成率" aria-valuemin={0} aria-valuemax={steps?.length} aria-valuenow={completedCount}><div className="h-full rounded-pill bg-apricot-500 transition-all duration-200" style={{ width: `${Math.round((completedCount / (steps?.length ?? 1)) * 100)}%` }} /></div>
          </section>
        )}

        {progressError && !isError && (
          <div className="mb-6 rounded-xl border border-border bg-card p-4 text-sm" role="alert">
            <p>進捗を読み込めませんでした。完了状態を確認してから、もう一度お試しください。</p>
            <button type="button" className="mt-2 min-h-11 rounded-xl px-3 text-primary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => { void refetchProgress(); }}>進捗を再読み込み</button>
          </div>
        )}

        {allCompleted && (
          <section className="mb-6 rounded-2xl border border-mint-300 bg-mint-100 p-5 text-center animate-fade-in-up" role="status">
            <CheckCircle2 className="mx-auto h-8 w-8 text-mint-700" aria-hidden="true" />
            <h2 className="mt-2 text-base font-semibold text-brown-800">すべて達成しました！</h2>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-brown-600">{progress?.completionMessage ?? "すべてのステップを完了しました！これからも、あなたのペースでNatuLaboをお楽しみください。"}</p>
          </section>
        )}

        {isLoading ? (
          <div className="space-y-3" aria-label="ステップを読み込み中" aria-busy="true">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-muted rounded-xl animate-pulse" />
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-2xl border border-border bg-card p-5 text-sm" role="alert">
            <p>準備ステップを読み込めませんでした。</p>
            <button type="button" className="mt-2 min-h-11 rounded-xl px-3 text-primary hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => { void refetchSteps(); }}>もう一度読み込む</button>
          </div>
        ) : !steps?.length ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground" role="status">準備ステップはただいま準備中です。</div>
        ) : (
          <div className="space-y-3">
            {steps.map((step, index) => {
              const isOpen = expanded === step.id;
              const isCompleted = completedStepIds.has(step.id);
              const headerId = `setup-step-${step.id}-header`;
              const panelId = `setup-step-${step.id}-panel`;
              const actions = parseSetupActions(step.actions);
              const legacyUrl = step.linkUrl?.trim();
              const displayActions: SetupAction[] = actions.length > 0 ? actions :
                legacyUrl && isSafeSetupUrl(legacyUrl) ? [
                  { label: step.linkLabel || "詳細を見る", url: legacyUrl, icon: "link" },
                ] : [];
              const iconStyle = step.actionStyle === "icons";
              return (
                <div
                  key={step.id}
                  className={`bg-card rounded-2xl border transition-all duration-200 overflow-hidden animate-fade-in-up ${
                    isOpen ? "border-primary/30 shadow-sm" : "border-border"
                  }`}
                  style={{ animationDelay: `${index * 60}ms` }}
                >
                  <h2>
                    <button
                      type="button"
                      id={headerId}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setExpanded(isOpen ? null : step.id)}
                      className="w-full min-h-11 flex items-center gap-4 p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                    >
                      <span className={`relative w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 transition-colors ${
                        isCompleted ? "bg-mint-100 text-mint-700" : isOpen ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      }`}>
                        {index + 1}
                        {isCompleted && <CheckCircle2 size={16} className="absolute -right-1 -top-1 rounded-full bg-card text-mint-700" aria-hidden="true" />}
                      </span>
                      <span className="flex-1 min-w-0 font-medium text-sm text-foreground break-words">
                        {step.title}
                        {isCompleted && <span className="sr-only">（完了済み）</span>}
                      </span>
                      {isOpen ? (
                        <ChevronUp size={16} className="text-muted-foreground shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronDown size={16} className="text-muted-foreground shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  </h2>

                  <div id={panelId} role="region" aria-labelledby={headerId} hidden={!isOpen}>
                    {isOpen && (
                      <div className="px-4 pb-5 space-y-4 border-t border-border/50 pt-4">
                        {(step.description || step.accessCode) && (
                          <div className="rounded-xl bg-cream-100 p-4">
                            {step.description && (
                              <div>
                                <p className="mb-1 text-xs font-semibold text-brown-700">ご案内</p>
                                <p className="whitespace-pre-line break-words text-sm text-brown-600 leading-relaxed">{step.description}</p>
                              </div>
                            )}
                            {step.accessCode && (
                              <dl className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                                <dt className="font-medium text-brown-700">参加コード</dt>
                                <dd className="rounded-lg bg-card px-3 py-2 font-semibold text-brown-800 break-all select-all">{step.accessCode}</dd>
                              </dl>
                            )}
                          </div>
                        )}

                        {step.imageUrl && (
                          <img src={step.imageUrl} alt={step.title} className="w-full rounded-xl object-cover max-h-48" />
                        )}

                        {step.videoUrl && (
                          <div className="rounded-xl overflow-hidden bg-black aspect-video">
                            <iframe
                              src={step.videoUrl}
                              title={step.title}
                              className="w-full h-full"
                              allowFullScreen
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            />
                          </div>
                        )}

                        {displayActions.length > 0 && (
                          <nav aria-label={`${step.title}のリンク`} className={iconStyle ? "grid grid-cols-3 gap-2 sm:gap-3" : "flex flex-col gap-2 sm:flex-row sm:flex-wrap"}>
                            {displayActions.map((action, actionIndex) => {
                              const Icon = actionIcons[action.icon];
                              const isExternal = !action.url.startsWith("/");
                              return (
                                <a
                                  key={`${action.url}-${actionIndex}`}
                                  href={action.url}
                                  target={isExternal ? "_blank" : undefined}
                                  rel={isExternal ? "noopener noreferrer" : undefined}
                                  className={`min-h-11 rounded-xl text-primary font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                                    iconStyle ? "flex min-w-0 flex-col items-center justify-center gap-2 border border-cream-300 bg-cream-100 px-2 py-4 text-center text-xs hover:bg-cream-200" : "inline-flex items-center justify-center gap-2 bg-primary/10 px-4 py-3 text-sm hover:bg-primary/15"
                                  }`}
                                >
                                  <Icon size={iconStyle ? 26 : 18} className="shrink-0" aria-hidden="true" />
                                  <span className="min-w-0 break-words">{action.label}</span>
                                  {isExternal && !iconStyle && <ExternalLink size={14} className="shrink-0" aria-hidden="true" />}
                                  {isExternal && <span className="sr-only">（新しいタブで開きます）</span>}
                                </a>
                              );
                            })}
                          </nav>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleCompletion.mutate({ setupStepId: step.id })}
                          disabled={toggleCompletion.isPending || progressLoading || progressError}
                          aria-pressed={isCompleted}
                          className={`min-h-11 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                            isCompleted ? "bg-mint-100 text-mint-700 hover:bg-mint-200" : "bg-cream-100 text-brown-600 hover:bg-cream-200"
                          }`}
                        >
                          <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
                          {isCompleted ? "完了済み（タップで取消）" : "このステップを完了にする"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </MemberLayout>
  );
}
