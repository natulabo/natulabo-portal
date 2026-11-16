import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertCircle,
  Check,
  ClipboardCheck,
  Clock3,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type ReviewTarget = {
  id: number;
  title: string;
  authorName: string;
  kind: "testimonial" | "recipe";
  status: "approved" | "rejected";
};
const statuses = {
  pending: "承認待ち・未公開",
  approved: "承認済み・掲載中",
  rejected: "見送り・未公開",
};

export default function AdminSubmissions() {
  const [status, setStatus] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("pending");
  const [kind, setKind] = useState<"all" | "testimonial" | "recipe">("all");
  const [target, setTarget] = useState<ReviewTarget | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const utils = trpc.useUtils();
  const list = trpc.submission.adminList.useQuery(
    {
      status: status === "all" ? undefined : status,
      kind: kind === "all" ? undefined : kind,
    },
    { refetchInterval: 30000 }
  );
  const pending = trpc.submission.pendingCount.useQuery(undefined, {
    refetchInterval: 30000,
  });
  const refresh = () =>
    Promise.all([
      utils.submission.adminList.invalidate(),
      utils.submission.pendingCount.invalidate(),
      utils.submission.published.invalidate(),
      utils.submission.mine.invalidate(),
      utils.testimonial.list.invalidate(),
    ]);
  const review = trpc.submission.review.useMutation({
    onSuccess: async result => {
      toast.success(
        result.status === "approved"
          ? "承認しました。会員ページへ掲載されます。"
          : "掲載を見送りました。投稿者の申請状況に表示されます。"
      );
      setTarget(null);
      setReviewNote("");
      await refresh();
    },
    onError: async error => {
      toast.error(error.message);
      await refresh();
    },
  });
  const startReview = (
    item: Omit<ReviewTarget, "status">,
    decision: "approved" | "rejected"
  ) => {
    setTarget({
      id: item.id,
      title: item.title,
      authorName: item.authorName,
      kind: item.kind,
      status: decision,
    });
    setReviewNote("");
    review.reset();
  };

  return (
    <AdminLayout>
      <div className="max-w-4xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-serif font-semibold">掲載申請・承認</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              会員の体験談・レシピを確認し、承認後に会員ページへ掲載します。
            </p>
          </div>
          <Button
            variant="outline"
            className="gap-2 rounded-xl"
            onClick={() => refresh()}
          >
            <RefreshCw size={14} />
            一覧を更新
          </Button>
        </header>
        <div
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900"
          role="status"
        >
          <Clock3 className="mt-0.5 shrink-0" size={19} />
          <div>
            <p className="text-sm font-semibold">
              {pending.isLoading
                ? "未承認の申請を確認中…"
                : pending.isError
                  ? "未承認件数を取得できませんでした"
                  : `未承認の掲載申請：${pending.data ?? 0}件`}
            </p>
            <p className="mt-1 text-xs leading-relaxed">
              申請時点では未公開です。権利・個人情報・表現・使用上の注意を確認してください。通知はサイト内で行われ、外部メールは送信されません。
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="submission-status">審査状況</Label>
            <Select
              value={status}
              onValueChange={value => setStatus(value as typeof status)}
            >
              <SelectTrigger id="submission-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">承認待ち</SelectItem>
                <SelectItem value="approved">承認済み</SelectItem>
                <SelectItem value="rejected">見送り</SelectItem>
                <SelectItem value="all">すべて</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="submission-kind">申請の種類</Label>
            <Select
              value={kind}
              onValueChange={value => setKind(value as typeof kind)}
            >
              <SelectTrigger id="submission-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">体験談・レシピ</SelectItem>
                <SelectItem value="testimonial">体験談</SelectItem>
                <SelectItem value="recipe">レシピ</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {list.isLoading && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-2xl bg-card p-10 text-sm"
          >
            <Loader2 size={18} className="animate-spin" />
            申請を読み込み中…
          </div>
        )}
        {list.isError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
          >
            <p className="flex items-center gap-2">
              <AlertCircle size={17} />
              {list.error.message}
            </p>
            <Button
              className="mt-3"
              variant="outline"
              onClick={() => list.refetch()}
            >
              再試行
            </Button>
          </div>
        )}
        {!list.isLoading && !list.isError && !list.data?.length && (
          <div className="rounded-2xl border border-border bg-card py-12 text-center">
            <ClipboardCheck
              size={30}
              className="mx-auto mb-3 text-muted-foreground"
            />
            <p className="text-sm text-muted-foreground">
              この条件の掲載申請はありません。
            </p>
          </div>
        )}
        <div className="space-y-4">
          {list.data?.map(item => (
            <article
              key={item.id}
              className="overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-cream-100 px-2.5 py-1 text-brown-700">
                  {item.kind === "testimonial" ? "体験談" : "レシピ"} /{" "}
                  {item.category}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 ${item.status === "pending" ? "bg-amber-100 text-amber-800" : item.status === "approved" ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-600"}`}
                >
                  {statuses[item.status]}
                </span>
                <span className="text-muted-foreground">申請 #{item.id}</span>
              </div>
              <h2 className="mt-3 break-words text-base font-semibold">
                {item.title}
              </h2>
              <p className="mt-1 break-words text-xs text-muted-foreground">
                掲載名：{item.authorName}
                {item.authorLabel && `（${item.authorLabel}）`} / 申請日：
                {new Date(item.createdAt).toLocaleString("ja-JP")}
              </p>
              <div
                className={`mt-4 grid gap-4 ${item.imageUrl ? "sm:grid-cols-[160px_1fr]" : ""}`}
              >
                {item.imageUrl && (
                  <figure>
                    <img
                      src={item.imageUrl}
                      alt={`${item.title}の申請写真`}
                      loading="lazy"
                      className={`w-full max-w-64 rounded-xl object-cover ${item.kind === "testimonial" ? "aspect-square" : "aspect-[4/3]"}`}
                    />
                    <figcaption className="mt-1 text-[11px] text-muted-foreground">
                      {item.kind === "testimonial"
                        ? "体験談の写真は正方形で掲載されます"
                        : "申請された写真"}
                    </figcaption>
                  </figure>
                )}
                <div className="min-w-0 space-y-3 text-sm leading-relaxed">
                  <p className="whitespace-pre-wrap break-words">
                    {item.content}
                  </p>
                  {item.oilsUsed && (
                    <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                      使用したオイル：{item.oilsUsed}
                    </p>
                  )}
                  {item.kind === "recipe" && (
                    <>
                      <div className="rounded-xl bg-cream-50 p-3">
                        <h3 className="mb-2 text-xs font-semibold">材料</h3>
                        <ul className="list-inside list-disc space-y-1 text-xs">
                          {item.ingredients.map((line, index) => (
                            <li
                              key={index}
                              className="whitespace-pre-wrap break-words"
                            >
                              {line}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h3 className="mb-2 text-xs font-semibold">作り方</h3>
                        <ol className="ml-5 list-decimal space-y-2 text-xs">
                          {item.steps.map((line, index) => (
                            <li
                              key={index}
                              className="whitespace-pre-wrap break-words pl-1"
                            >
                              {line}
                            </li>
                          ))}
                        </ol>
                      </div>
                      {item.tips && (
                        <div className="rounded-xl bg-cream-50 p-3 text-xs">
                          <h3 className="mb-1 font-semibold">
                            コツ・使用上の注意
                          </h3>
                          <p className="whitespace-pre-wrap break-words">
                            {item.tips}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              {item.status === "pending" ? (
                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
                  <Button
                    variant="outline"
                    disabled={review.isPending}
                    className="gap-1.5 rounded-xl"
                    onClick={() => startReview(item, "rejected")}
                  >
                    <X size={15} />
                    見送りを確認
                  </Button>
                  <Button
                    disabled={review.isPending}
                    className="gap-1.5 rounded-xl"
                    onClick={() => startReview(item, "approved")}
                  >
                    <Check size={15} />
                    承認を確認
                  </Button>
                </div>
              ) : (
                <div className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                  <p>
                    審査日：
                    {item.reviewedAt
                      ? new Date(item.reviewedAt).toLocaleString("ja-JP")
                      : "―"}{" "}
                    / 審査者ID：{item.reviewedBy ?? "―"}
                  </p>
                  {item.reviewNote && (
                    <p className="mt-2 whitespace-pre-wrap break-words">
                      投稿者へのコメント：{item.reviewNote}
                    </p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </div>
      <Dialog
        open={target !== null}
        onOpenChange={open => {
          if (!open && !review.isPending) setTarget(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {target?.status === "approved"
                ? "この申請を承認して掲載しますか？"
                : "この申請の掲載を見送りますか？"}
            </DialogTitle>
            <DialogDescription>
              {target?.status === "approved"
                ? "承認すると、掲載名・プロフィール・本文・写真が会員ページに表示されます。内容と使用許可をご確認ください。"
                : "申請内容は公開されません。申請状況とコメントは投稿者本人に表示されます。"}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl bg-cream-50 p-3 text-sm">
            <p className="break-words font-semibold">{target?.title}</p>
            <p className="mt-1 break-words text-xs text-muted-foreground">
              掲載名：{target?.authorName}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="review-note">
              投稿者へのコメント（任意・1,000文字まで）
            </Label>
            <Textarea
              id="review-note"
              maxLength={1000}
              rows={4}
              disabled={review.isPending}
              value={reviewNote}
              onChange={event => setReviewNote(event.target.value)}
              placeholder={
                target?.status === "rejected"
                  ? "見直してほしい点などをお伝えください"
                  : "掲載についてのメッセージ"
              }
            />
            <p className="text-xs text-muted-foreground">
              このコメントは本人だけに表示され、掲載ページには表示されません。
            </p>
          </div>
          {review.error && (
            <p role="alert" className="text-sm text-destructive">
              {review.error.message}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              disabled={review.isPending}
              onClick={() => setTarget(null)}
            >
              キャンセル
            </Button>
            <Button
              disabled={review.isPending || !target}
              variant={
                target?.status === "rejected" ? "destructive" : "default"
              }
              onClick={() => {
                if (target && !review.isPending)
                  review.mutate({
                    id: target.id,
                    status: target.status,
                    reviewNote: reviewNote || undefined,
                  });
              }}
            >
              {review.isPending
                ? "処理中…"
                : target?.status === "approved"
                  ? "はい、承認して掲載する"
                  : "はい、掲載を見送る"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
