import MemberLayout from "@/components/MemberLayout";
import ContentVisualHero from "@/components/ContentVisualHero";
import YouTubePlayer, { extractYouTubeId } from "@/components/YouTubePlayer";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePageView } from "@/hooks/usePageView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { KeyRound, LockKeyhole, PlayCircle, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
export default function ExclusiveContents() {
  usePageView("限定コンテンツ");
  const { user } = useAuth();
  // このページ内だけの証明。再読み込み・再入場・ログイン変更時には再入力が必要。
  const [accessTokens, setAccessTokens] = useState<Record<string, string>>({});
  const input = useMemo(
    () => ({ viewerId: user?.id, accessTokens }),
    [user?.id, accessTokens]
  );
  const query = trpc.exclusiveContent.list.useQuery(input, {
    enabled: !!user,
    refetchOnWindowFocus: true,
    refetchInterval: 15000,
    staleTime: 0,
  });
  const contents = user ? (query.data ?? []) : [];
  const [passcodeTarget, setPasscodeTarget] = useState<number | null>(null);
  const [passcode, setPasscode] = useState("");
  const [playingId, setPlayingId] = useState<number | null>(null);
  const unlock = trpc.exclusiveContent.unlock.useMutation({
    onSuccess: result => {
      setAccessTokens(current => ({
        ...Object.fromEntries(Object.entries(current).slice(-19)),
        [String(result.contentId)]: result.accessToken,
      }));
      setPasscodeTarget(null);
      setPasscode("");
      toast.success("パスコードを確認しました。再生できます。");
    },
    onError: error => toast.error(error.message),
  });
  useEffect(() => {
    setAccessTokens({});
    setPlayingId(null);
    setPasscodeTarget(null);
    setPasscode("");
  }, [user?.id]);
  useEffect(() => {
    if (playingId && query.isError) {
      setPlayingId(null);
    }
  }, [playingId, query.isError]);
  const target = contents.find(content => content.id === passcodeTarget);
  return (
    <MemberLayout>
      <div className="container space-y-6 py-6 lg:py-8">
        <ContentVisualHero
          eyebrow="MEMBER BENEFITS"
          title="限定コンテンツ"
          description="対象会員向けの特典動画です。パスコード式は、パスコードを入力してからご覧ください。管理者は入力不要です。"
          icon={KeyRound}
          tone="butter"
          compact
        />
        <p className="rounded-xl bg-cream-100 px-4 py-3 text-xs leading-relaxed text-brown-700">
          {user?.role === "admin"
            ? "管理者権限で閲覧しています。パスコードの入力・個別の閲覧承認は不要です。"
            : "パスコード式は、このページを開くたびに入力が必要です。確認の有効期限が切れた場合も、もう一度入力してください。"}
        </p>
        {query.isLoading && (
          <p
            role="status"
            className="py-10 text-center text-sm text-muted-foreground"
          >
            読み込み中…
          </p>
        )}
        {query.isError && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/20 bg-card p-4 text-sm text-destructive"
          >
            コンテンツを読み込めませんでした。
            <Button
              onClick={() => query.refetch()}
              variant="outline"
              className="ml-2 min-h-11"
            >
              再試行
            </Button>
          </div>
        )}
        {!query.isLoading && !query.isError && contents.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
            現在公開中の限定コンテンツはありません
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {contents.map(content => {
            const canPlay =
              content.isUnlocked && !!content.videoUrl && !query.isError;
            const youtubeId = canPlay
              ? extractYouTubeId(content.videoUrl!)
              : null;
            return (
              <article
                key={content.id}
                className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
              >
                <div className="relative aspect-video bg-cream-100">
                  {canPlay && playingId === content.id ? (
                    youtubeId ? (
                      <YouTubePlayer
                        videoId={youtubeId}
                        className="h-full w-full"
                      />
                    ) : (
                      <iframe
                        src={content.videoUrl!}
                        title={content.title}
                        className="h-full w-full"
                        allow="autoplay"
                        allowFullScreen
                      />
                    )
                  ) : content.thumbnailUrl ? (
                    <img
                      src={content.thumbnailUrl}
                      alt={`${content.title}のサムネイル`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-butter-700">
                      <LockKeyhole size={30} />
                    </div>
                  )}
                  {!canPlay && (
                    <span className="absolute inset-0 flex items-center justify-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-card text-brown-700 shadow-soft">
                        <LockKeyhole size={21} aria-label="ロック中" />
                      </span>
                    </span>
                  )}
                </div>
                <div className="p-4">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-butter-700">
                    {content.accessMode === "passcode" ? (
                      <>
                        <KeyRound size={14} />
                        パスコード式
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={14} />
                        管理者承認式
                      </>
                    )}
                  </div>
                  <h2 className="text-sm font-semibold text-brown-800">
                    {content.title}
                  </h2>
                  {content.description && (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {content.description}
                    </p>
                  )}
                  {canPlay ? (
                    <Button
                      className="mt-4 min-h-11 w-full rounded-xl"
                      onClick={() => setPlayingId(content.id)}
                    >
                      <PlayCircle size={16} />
                      再生する
                    </Button>
                  ) : content.accessMode === "passcode" ? (
                    <Button
                      variant="outline"
                      className="mt-4 min-h-11 w-full rounded-xl"
                      onClick={() => {
                        setPlayingId(null);
                        setPasscodeTarget(content.id);
                        setPasscode("");
                      }}
                    >
                      <KeyRound size={16} />
                      パスコードを入力
                    </Button>
                  ) : (
                    <p className="mt-4 rounded-xl bg-cream-100 px-3 py-2 text-center text-xs text-brown-600">
                      利用には管理者の承認が必要です
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      <Dialog
        open={passcodeTarget !== null}
        onOpenChange={open => {
          if (!open && !unlock.isPending) {
            setPasscodeTarget(null);
            setPasscode("");
          }
        }}
      >
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>パスコードを入力</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={event => {
              event.preventDefault();
              if (passcodeTarget && !unlock.isPending)
                unlock.mutate({ contentId: passcodeTarget, passcode });
            }}
            className="mt-2 space-y-4"
          >
            <p className="text-sm text-muted-foreground">
              「{target?.title}」のパスコードを入力してください。
            </p>
            <Label htmlFor="exclusive-passcode">パスコード</Label>
            <Input
              id="exclusive-passcode"
              type="password"
              value={passcode}
              onChange={event => setPasscode(event.target.value)}
              minLength={8}
              maxLength={200}
              required
              disabled={unlock.isPending}
              autoComplete="off"
              className="h-11 rounded-xl"
            />
            <div className="flex gap-3">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-xl"
                disabled={unlock.isPending}
                onClick={() => {
                  setPasscodeTarget(null);
                  setPasscode("");
                }}
              >
                キャンセル
              </Button>
              <Button
                type="submit"
                className="min-h-11 flex-1 rounded-xl"
                disabled={unlock.isPending}
              >
                {unlock.isPending ? "確認中…" : "解除する"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </MemberLayout>
  );
}
