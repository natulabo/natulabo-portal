import BrandMark from "@/components/BrandMark";
import SoftBackdrop from "@/components/SoftBackdrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";
import { useState } from "react";
import { MailCheck } from "lucide-react";

export default function PasswordResetRequest() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { data: deliveryMode, isLoading, error: statusError } = trpc.auth.passwordResetDeliveryMode.useQuery();
  const mutation = trpc.auth.requestPasswordReset.useMutation({ onSuccess: () => setSent(true) });
  const unavailable = deliveryMode === "unavailable" || Boolean(statusError);

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-8">
      <SoftBackdrop />
      <div className="relative z-10 w-full max-w-sm">
        <div className="mb-8 text-center">
          <BrandMark variant="circle" className="mx-auto mb-4 h-20 w-20" title="NatuLabo" />
          <h1 className="font-display text-xl font-bold tracking-[0.12em] text-brown-800">パスワード再設定</h1>
        </div>
        <div className="rounded-card border border-cream-300 bg-card p-7 shadow-float">
          {sent ? (
            <div className="space-y-4 text-center" role="status">
              <MailCheck className="mx-auto h-10 w-10 text-forest-600" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-foreground">メールをご確認ください</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">入力されたメールアドレスが登録済みの場合、パスワード再設定用のリンクを送信します。</p>
              <p className="text-xs leading-relaxed text-muted-foreground">リンクは24時間有効・1回限りです。届かない場合は迷惑メールフォルダとメールアドレスをご確認ください。再送は10分ほどお待ちください。</p>
              <Link href="/login" className="block"><Button className="h-11 w-full rounded-pill">ログインへ戻る</Button></Link>
              <button type="button" onClick={() => { setSent(false); mutation.reset(); }} className="min-h-10 text-xs text-primary underline underline-offset-2">メールアドレスを入力し直す</button>
            </div>
          ) : (
            <>
              <h2 className="mb-2 text-lg font-semibold text-foreground">再設定リンクを受け取る</h2>
              <p className="mb-6 text-sm leading-relaxed text-muted-foreground">会員登録したメールアドレスを入力してください。再設定用リンクをメールでお送りします。管理者への再発行依頼は不要です。</p>
              {unavailable && <p role="alert" className="mb-4 rounded-xl bg-cream-100 p-3 text-xs text-destructive">現在メール送信を利用できません。時間をおいて再度お試しください。</p>}
              <form onSubmit={(event) => { event.preventDefault(); mutation.mutate({ email: email.trim() }); }} className="space-y-4">
                <div>
                  <Label htmlFor="reset-email" className="text-xs">登録済みメールアドレス</Label>
                  <Input id="reset-email" type="email" required maxLength={320} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 h-11 rounded-field" placeholder="you@example.com" />
                </div>
                {mutation.error && <p role="alert" className="text-xs text-destructive">{mutation.error.message}</p>}
                <Button type="submit" disabled={mutation.isPending || isLoading || deliveryMode !== "email"} className="h-12 w-full rounded-pill">
                  {mutation.isPending ? "送信中..." : isLoading ? "確認中..." : "再設定リンクを送信する"}
                </Button>
              </form>
              <Link href="/login" className="mt-5 block min-h-10 text-center text-xs text-primary underline underline-offset-2">ログインへ戻る</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
