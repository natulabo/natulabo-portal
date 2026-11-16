import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  isSafeSetupUrl, parseSetupActions, setupActionSchema, setupActionsSchema,
  type SetupAction,
} from "@shared/setupActions";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

type Form = {
  title: string; description: string; videoUrl: string; imageUrl: string;
  linkUrl: string; linkLabel: string; sortOrder: number;
  actions: SetupAction[]; accessCode: string; actionStyle: "buttons" | "icons";
  isPublished: boolean;
};
const emptyForm: Form = {
  title: "", description: "", videoUrl: "", imageUrl: "", linkUrl: "", linkLabel: "", sortOrder: 0,
  actions: [], accessCode: "", actionStyle: "buttons", isPublished: true,
};
const iconLabels: Record<SetupAction["icon"], string> = {
  profile: "プロフィール", chat: "チャット", instagram: "Instagram", apple: "Apple / iOS",
  android: "Android", video: "動画", heart: "お気に入り", ranking: "ランキング", link: "リンク",
};
const selectClass = "mt-1 min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

export default function AdminSetup() {
  const { data: steps, isLoading, isError, refetch } = trpc.setup.adminList.useQuery();
  const { data: settings, refetch: refetchSettings } = trpc.setup.settings.useQuery();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [completionMessage, setCompletionMessage] = useState("");
  const [showUnpublished, setShowUnpublished] = useState(false);
  const visibleSteps = (steps ?? []).filter((step) => showUnpublished || step.isPublished);

  useEffect(() => {
    setCompletionMessage(settings?.completionMessage ?? "");
  }, [settings?.completionMessage]);

  const refreshSteps = () => {
    void refetch();
    void utils.setup.list.invalidate();
    void utils.setup.myProgress.invalidate();
  };
  const upsertMutation = trpc.setup.upsert.useMutation({
    onSuccess: () => { toast.success(editId ? "更新しました" : "追加しました"); refreshSteps(); setOpen(false); },
    onError: (e: { message: string }) => toast.error(e.message),
  });
  const deleteMutation = trpc.setup.delete.useMutation({
    onSuccess: () => { toast.success("削除しました"); refreshSteps(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });
  const updateSettingsMutation = trpc.setup.updateSettings.useMutation({
    onSuccess: () => { toast.success("全達成メッセージを更新しました"); void refetchSettings(); void utils.setup.myProgress.invalidate(); },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  const openCreate = () => { setForm({ ...emptyForm, actions: [] }); setEditId(null); setOpen(true); };
  const openEdit = (step: NonNullable<typeof steps>[0]) => {
    setForm({
      title: step.title, description: step.description ?? "", videoUrl: step.videoUrl ?? "",
      imageUrl: step.imageUrl ?? "", linkUrl: step.linkUrl ?? "", linkLabel: step.linkLabel ?? "",
      sortOrder: step.sortOrder, actions: parseSetupActions(step.actions),
      accessCode: step.accessCode ?? "", actionStyle: step.actionStyle ?? "buttons",
      isPublished: step.isPublished,
    });
    setEditId(step.id);
    setOpen(true);
  };
  const updateAction = (index: number, patch: Partial<SetupAction>) => {
    setForm((current) => ({ ...current, actions: current.actions.map((action, i) => i === index ? { ...action, ...patch } : action) }));
  };
  const addAction = () => {
    setForm((current) => current.actions.length >= 6 ? current : {
      ...current, actions: [...current.actions, { label: "", url: "", icon: "link" }],
    });
  };
  const removeAction = (index: number) => {
    setForm((current) => ({ ...current, actions: current.actions.filter((_, i) => i !== index) }));
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (upsertMutation.isPending) return;
    const parsedActions = setupActionsSchema.safeParse(form.actions);
    if (!parsedActions.success) {
      toast.error(parsedActions.error.issues[0]?.message ?? "リンクの入力内容を確認してください。");
      return;
    }
    if (form.linkUrl.trim() && !isSafeSetupUrl(form.linkUrl.trim())) {
      toast.error("従来のリンクURLにはサイト内のパスまたはhttpsのURLを入力してください。");
      return;
    }
    const payload = {
      ...(editId ? { id: editId } : {}),
      title: form.title.trim(),
      description: form.description,
      videoUrl: form.videoUrl.trim(),
      imageUrl: form.imageUrl.trim(),
      linkUrl: form.linkUrl.trim(),
      linkLabel: form.linkLabel,
      sortOrder: form.sortOrder,
      actions: parsedActions.data,
      accessCode: form.accessCode,
      actionStyle: form.actionStyle,
      isPublished: form.isPublished,
    };
    upsertMutation.mutate(payload);
  };

  return (
    <AdminLayout>
      <div className="space-y-5 max-w-4xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-serif font-semibold">初期設定管理</h1>
            <p className="text-sm text-muted-foreground mt-0.5">「はじめての方へ」のステップを管理します。</p>
          </div>
          <Button onClick={openCreate} size="sm" className="min-h-11 rounded-xl gap-1.5"><Plus size={15} aria-hidden="true" /> 追加</Button>
        </div>

        <section className="rounded-2xl border border-apricot-300 bg-apricot-100 p-4">
          <h2 className="text-sm font-semibold text-brown-800">全達成時のメッセージ</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-brown-600">会員が「はじめての方へ」の全ステップを完了したときに表示します。プレゼント案内などに変更できます。</p>
          <Label htmlFor="setup-completion-message" className="sr-only">全達成メッセージ</Label>
          <Textarea id="setup-completion-message" value={completionMessage} onChange={(event) => setCompletionMessage(event.target.value)} className="mt-3 min-h-20 rounded-xl bg-card text-sm" maxLength={2000} placeholder="すべてのステップを完了しました！" />
          <div className="mt-3 flex justify-end"><Button size="sm" className="min-h-11 rounded-xl" disabled={updateSettingsMutation.isPending} onClick={() => updateSettingsMutation.mutate({ completionMessage: completionMessage || undefined })}>{updateSettingsMutation.isPending ? "保存中…" : "メッセージを保存"}</Button></div>
        </section>

        <label htmlFor="setup-show-unpublished" className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm">
          <input id="setup-show-unpublished" type="checkbox" checked={showUnpublished} onChange={(event) => setShowUnpublished(event.target.checked)} className="size-4 accent-primary" />
          非公開のステップも表示する
        </label>

        {isLoading ? (
          <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground" role="status">ステップを読み込み中…</p>
        ) : isError ? (
          <div className="rounded-xl border border-border bg-card p-5 text-sm" role="alert"><p>ステップを読み込めませんでした。</p><Button variant="outline" className="mt-3 min-h-11" onClick={() => { void refetch(); }}>再読み込み</Button></div>
        ) : !visibleSteps.length ? (
          <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground" role="status">{showUnpublished ? "ステップはまだ登録されていません。" : "公開中のステップはありません。非公開のステップも表示して確認できます。"}</p>
        ) : (
          <>
            <div className="space-y-3 sm:hidden">
              {visibleSteps.map((step) => (
                <article key={step.id} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-3"><h2 className="min-w-0 break-words text-sm font-medium">{step.title}</h2><span className="shrink-0 text-xs text-muted-foreground">順 {step.sortOrder}</span></div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className={`rounded-full px-2 py-1 text-xs ${step.isPublished ? "bg-mint-100 text-mint-700" : "bg-muted text-muted-foreground"}`}>{step.isPublished ? "公開中" : "非公開"}</span>
                    <div className="flex gap-2">
                      <Button variant="outline" className="min-h-11 rounded-xl" onClick={() => openEdit(step)} aria-label={`${step.title}を編集`}><Pencil size={15} aria-hidden="true" />編集</Button>
                      <Button variant="ghost" className="min-h-11 min-w-11 rounded-xl text-destructive" disabled={deleteMutation.isPending} aria-label={`${step.title}を削除`} onClick={() => deleteMutation.mutate({ id: step.id })}><Trash2 size={15} aria-hidden="true" /></Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden sm:block bg-card rounded-xl border border-border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">順</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">タイトル</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">公開状態</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">動画URL</th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleSteps.map((step) => (
                      <tr key={step.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3 text-xs text-muted-foreground">{step.sortOrder}</td>
                        <td className="px-4 py-3 text-xs font-medium">{step.title}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{step.isPublished ? "公開中" : "非公開"}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs truncate">{step.videoUrl || "-"}</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1.5">
                            <Button size="sm" variant="ghost" className="min-h-11 min-w-11 p-0 rounded-lg" onClick={() => openEdit(step)} aria-label={`${step.title}を編集`}><Pencil size={15} aria-hidden="true" /></Button>
                            <Button size="sm" variant="ghost" className="min-h-11 min-w-11 p-0 rounded-lg text-destructive" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate({ id: step.id })} aria-label={`${step.title}を削除`}><Trash2 size={15} aria-hidden="true" /></Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="rounded-2xl w-[calc(100%_-_2rem)] max-w-2xl max-h-[90dvh] overflow-y-auto">
            <DialogHeader><DialogTitle className="font-serif">{editId ? "ステップを編集" : "ステップを追加"}</DialogTitle></DialogHeader>
            <form onSubmit={handleSubmit} className="mt-2 min-w-0">
              <fieldset disabled={upsertMutation.isPending} className="min-w-0 space-y-4">
                <div><Label htmlFor="setup-title" className="text-xs">タイトル *</Label><Input id="setup-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 min-h-11 rounded-xl text-sm" required maxLength={255} /></div>
                <div><Label htmlFor="setup-description" className="text-xs">説明・注意事項</Label><Textarea id="setup-description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1 min-h-28 rounded-xl text-sm" /><p className="mt-1 text-xs text-muted-foreground">改行をそのまま表示します。HTML・Markdown装飾は使えません。</p></div>
                <div><Label htmlFor="setup-access-code" className="text-xs">参加コード（任意）</Label><Input id="setup-access-code" type="text" value={form.accessCode} onChange={(e) => setForm({ ...form, accessCode: e.target.value })} className="mt-1 min-h-11 rounded-xl text-sm" maxLength={64} autoComplete="off" /><p className="mt-1 text-xs text-muted-foreground">会員がステップを開いたときに表示します。空欄で保存すると削除できます。</p></div>
                <div><Label htmlFor="setup-action-style" className="text-xs">リンクの表示形式</Label><select id="setup-action-style" value={form.actionStyle} onChange={(e) => setForm({ ...form, actionStyle: e.target.value as Form["actionStyle"] })} className={selectClass}><option value="buttons">ボタン</option><option value="icons">アイコン（3列）</option></select></div>

                <section aria-labelledby="setup-actions-heading" className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
                  <h3 id="setup-actions-heading" className="text-sm font-semibold">リンク（最大6件）</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">サイト内のパス（先頭は /）またはhttpsのURLを入力してください。リンクがない場合は従来のリンクを表示します。</p>
                  {form.actions.map((action, index) => (
                    <fieldset key={index} className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-3">
                      <legend className="px-1 text-xs font-medium">リンク {index + 1}</legend>
                      <div><Label htmlFor={`setup-action-${index}-label`} className="text-xs">ラベル *</Label><Input id={`setup-action-${index}-label`} value={action.label} onChange={(e) => updateAction(index, { label: e.target.value })} className="mt-1 min-h-11 rounded-xl text-sm" required maxLength={100} /></div>
                      <div><Label htmlFor={`setup-action-${index}-url`} className="text-xs">URL *</Label><Input id={`setup-action-${index}-url`} value={action.url} onChange={(e) => updateAction(index, { url: e.target.value })} className="mt-1 min-h-11 rounded-xl text-sm" inputMode="url" required maxLength={2048} /></div>
                      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
                        <div><Label htmlFor={`setup-action-${index}-icon`} className="text-xs">アイコン</Label><select id={`setup-action-${index}-icon`} value={action.icon} onChange={(e) => updateAction(index, { icon: e.target.value as SetupAction["icon"] })} className={selectClass}>{setupActionSchema.shape.icon.unwrap().options.map((icon) => <option key={icon} value={icon}>{iconLabels[icon]}</option>)}</select></div>
                        <Button type="button" variant="ghost" className="min-h-11 rounded-xl text-destructive" onClick={() => removeAction(index)} aria-label={`リンク${index + 1}を削除`}><Trash2 size={15} aria-hidden="true" />リンクを削除</Button>
                      </div>
                    </fieldset>
                  ))}
                  <Button type="button" variant="outline" className="min-h-11 w-full rounded-xl" onClick={addAction} disabled={form.actions.length >= 6}><Plus size={15} aria-hidden="true" />リンクを追加（{form.actions.length} / 6）</Button>
                </section>

                <section className="space-y-4 rounded-xl border border-border p-3 sm:p-4" aria-labelledby="setup-legacy-heading">
                  <h3 id="setup-legacy-heading" className="text-sm font-semibold">画像・動画・従来のリンク</h3>
                  <div><Label htmlFor="setup-video-url" className="text-xs">動画URL（Google Drive等）</Label><Input id="setup-video-url" value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })} placeholder="https://..." className="mt-1 min-h-11 rounded-xl text-sm" /></div>
                  <div><Label htmlFor="setup-image-url" className="text-xs">画像URL</Label><Input id="setup-image-url" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://..." className="mt-1 min-h-11 rounded-xl text-sm" /></div>
                  <div><Label htmlFor="setup-link-url" className="text-xs">従来のリンクURL</Label><Input id="setup-link-url" value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} placeholder="https://..." className="mt-1 min-h-11 rounded-xl text-sm" /></div>
                  <div><Label htmlFor="setup-link-label" className="text-xs">従来のリンクラベル</Label><Input id="setup-link-label" value={form.linkLabel} onChange={(e) => setForm({ ...form, linkLabel: e.target.value })} placeholder="詳細を見る" className="mt-1 min-h-11 rounded-xl text-sm" maxLength={128} /></div>
                </section>

                <div><Label htmlFor="setup-sort-order" className="text-xs">表示順</Label><Input id="setup-sort-order" type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} className="mt-1 min-h-11 rounded-xl text-sm" /></div>
                <label htmlFor="setup-is-published" className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input id="setup-is-published" type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} className="size-4 accent-primary" />このステップを公開する</label>
                <div className="flex gap-3 pt-2">
                  <Button type="button" variant="outline" className="min-h-11 flex-1 rounded-xl" onClick={() => setOpen(false)}>キャンセル</Button>
                  <Button type="submit" className="min-h-11 flex-1 rounded-xl" disabled={upsertMutation.isPending}>{upsertMutation.isPending ? "保存中…" : editId ? "更新" : "追加"}</Button>
                </div>
              </fieldset>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}
