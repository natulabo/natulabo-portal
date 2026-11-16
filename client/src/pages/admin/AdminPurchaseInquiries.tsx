import { useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { inquiryTopicLabels } from "@shared/purchaseInquiry";
import { toast } from "sonner";

const notificationLabels = {
  pending: "通知待ち",
  sending: "送信処理中",
  sent: "メール送信受付済み",
  failed: "通知失敗",
};
function formatDate(value: Date | string | null) {
  return value
    ? new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })
    : "—";
}
function topicNames(value: string) {
  try {
    return inquiryTopicLabels(JSON.parse(value)).join("・");
  } catch {
    return "内容を確認してください";
  }
}
export default function AdminPurchaseInquiries() {
  const [status, setStatus] = useState<"all" | "new" | "handled">("new");
  const utils = trpc.useUtils();
  const list = trpc.purchaseInquiry.list.useQuery(
    { status },
    { refetchOnWindowFocus: true }
  );
  const config = trpc.purchaseInquiry.notificationConfig.useQuery();
  const refresh = async () => {
    await Promise.all([
      utils.purchaseInquiry.list.invalidate(),
      utils.purchaseInquiry.pendingCount.invalidate(),
    ]);
  };
  const handled = trpc.purchaseInquiry.setHandled.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("対応状況を更新しました");
    },
    onError: e => toast.error(e.message),
  });
  const retry = trpc.purchaseInquiry.retryNotification.useMutation({
    onSuccess: async data => {
      await refresh();
      toast[data.sent ? "success" : "error"](
        data.sent
          ? "メール送信が受け付けられました"
          : "メールを送信できませんでした。設定をご確認ください。"
      );
    },
    onError: e => toast.error(e.message),
  });
  return (
    <AdminLayout>
      <div className="mx-auto max-w-5xl space-y-5">
        <header>
          <h1 className="text-xl font-semibold text-brown-800">
            購入・相談申請
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            ログイン前のフォームから届いた申請を確認できます。申請情報はサイトに保存されます。最新100件を表示しています。
          </p>
        </header>
        {config.data && !config.data.configured && (
          <div
            role="status"
            className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900"
          >
            自動メール通知の設定が未完了です。申請は保存されますが、メールはまだ送信されません。必要な設定：
            {config.data.missing.join("、")}。
          </div>
        )}
        <div className="flex flex-wrap gap-2" aria-label="申請の状態で絞り込み">
          {(
            [
              ["new", "未対応"],
              ["handled", "対応済み"],
              ["all", "すべて"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              onClick={() => setStatus(value)}
              variant={value === status ? "default" : "outline"}
              className="min-h-11 rounded-full"
            >
              {label}
            </Button>
          ))}
        </div>
        {list.isLoading && (
          <p
            role="status"
            className="p-6 text-center text-sm text-muted-foreground"
          >
            申請を読み込み中…
          </p>
        )}
        {list.isError && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
          >
            申請を読み込めませんでした。
            <Button
              variant="outline"
              onClick={() => list.refetch()}
              className="ml-2"
            >
              再試行
            </Button>
          </div>
        )}
        {!list.isLoading && !list.isError && list.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-cream-300 p-8 text-center text-sm text-muted-foreground">
            該当する申請はありません。
          </p>
        )}
        <div className="space-y-4">
          {list.data?.map(row => (
            <article
              key={row.id}
              className="rounded-2xl border border-cream-300 bg-card p-4 text-card-foreground sm:p-6"
            >
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    申請 #{row.id} ・ {formatDate(row.createdAt)}（日本時間）
                  </p>
                  <h2 className="mt-2 break-words text-lg font-semibold">
                    {row.lastName} {row.firstName}
                  </h2>
                  <p className="mt-1 break-all text-sm text-muted-foreground">
                    {row.email}
                  </p>
                </div>
                <span className="rounded-full bg-cream-100 px-3 py-1.5 text-xs">
                  {row.status === "handled" ? "対応済み" : "未対応"}
                </span>
              </header>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">電話番号</dt>
                  <dd className="mt-1 break-all">{row.phone || "未入力"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">
                    お住まいの地域
                  </dt>
                  <dd className="mt-1">{row.prefecture || "未入力"}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">
                    お問い合わせ内容
                  </dt>
                  <dd className="mt-1 leading-relaxed">
                    {topicNames(row.topics)}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">
                    ご希望・ご質問・ご意見
                  </dt>
                  <dd className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-cream-50 p-4 leading-relaxed">
                    {row.message}
                  </dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-col gap-3 border-t border-cream-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  メール通知：{notificationLabels[row.notificationStatus]}
                  {row.notifiedAt && `（${formatDate(row.notifiedAt)}）`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {row.notificationStatus !== "sent" && (
                    <Button
                      variant="outline"
                      className="min-h-11 rounded-full"
                      disabled={
                        !config.data?.configured ||
                        retry.isPending ||
                        row.notificationStatus === "sending"
                      }
                      onClick={() => retry.mutate({ id: row.id })}
                    >
                      {retry.isPending ? "送信中…" : "通知メールを再送"}
                    </Button>
                  )}
                  <Button
                    variant={row.status === "handled" ? "outline" : "default"}
                    className="min-h-11 rounded-full"
                    disabled={handled.isPending}
                    onClick={() =>
                      handled.mutate({
                        id: row.id,
                        handled: row.status !== "handled",
                      })
                    }
                  >
                    {row.status === "handled"
                      ? "未対応に戻す"
                      : "対応済みにする"}
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </AdminLayout>
  );
}
