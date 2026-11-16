import BrandMark from "@/components/BrandMark";
import SoftBackdrop from "@/components/SoftBackdrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { Link, useLocation } from "wouter";
import { useMemo, useState } from "react";

export default function ResetPassword() {
  const [, navigate] = useLocation();
  const token = useMemo(() => new URLSearchParams(window.location.search).get("token") ?? "", []);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const mutation = trpc.auth.resetPassword.useMutation({ onSuccess: () => navigate("/login"), onError: (e: { message: string }) => setError(e.message) });
  const submit = (e: React.FormEvent) => { e.preventDefault(); setError(""); if (password !== confirmation) { setError("パスワードが一致しません"); return; } mutation.mutate({ token, newPassword: password }); };

  return <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4"><SoftBackdrop /><div className="relative z-10 w-full max-w-sm"><div className="mb-8 text-center"><BrandMark variant="circle" className="mx-auto mb-4 h-20 w-20" title="NatuLabo" /><h1 className="font-display text-xl font-bold tracking-[0.12em] text-brown-800">新しいパスワード</h1></div><div className="rounded-card border border-cream-300 bg-card p-7 shadow-float"><form onSubmit={submit} className="space-y-4"><div><Label htmlFor="new-password" className="text-xs">新しいパスワード（8文字以上）</Label><Input id="new-password" type="password" minLength={8} required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-11 rounded-field" /></div><div><Label htmlFor="confirm-password" className="text-xs">新しいパスワード（確認）</Label><Input id="confirm-password" type="password" minLength={8} required autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className="mt-1 h-11 rounded-field" /></div>{error && <p role="alert" className="text-xs text-destructive">{error}</p>}<Button type="submit" disabled={!token || mutation.isPending} className="h-12 w-full rounded-pill">{mutation.isPending ? "変更中..." : "パスワードを変更する"}</Button></form><Link href="/login" className="mt-5 block text-center text-xs text-primary underline underline-offset-2">ログインへ戻る</Link></div></div></div>;
}
