import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Megaphone, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type CampaignForm = { title: string; description: string; ctaUrl: string; ctaLabel: string; audienceType: "all" | "team"; teamId: string; isPublished: boolean; sortOrder: number };
const emptyForm: CampaignForm = { title: "", description: "", ctaUrl: "", ctaLabel: "申込み・詳細を見る", audienceType: "all", teamId: "none", isPublished: true, sortOrder: 0 };

export default function AdminCampaigns() {
  const { data: campaigns, refetch } = trpc.campaign.adminList.useQuery();
  const { data: teams } = trpc.team.list.useQuery();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<CampaignForm>(emptyForm);

  const upsert = trpc.campaign.upsert.useMutation({
    onSuccess: () => { toast.success(editId ? "キャンペーンを更新しました" : "キャンペーンを追加しました"); refetch(); setOpen(false); },
    onError: (error: { message: string }) => toast.error(error.message),
  });
  const remove = trpc.campaign.delete.useMutation({
    onSuccess: () => { toast.success("キャンペーンを削除しました"); refetch(); },
    onError: (error: { message: string }) => toast.error(error.message),
  });

  const openCreate = () => { setEditId(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (campaign: NonNullable<typeof campaigns>[number]) => {
    setEditId(campaign.id);
    setForm({ title: campaign.title, description: campaign.description ?? "", ctaUrl: campaign.ctaUrl ?? "", ctaLabel: campaign.ctaLabel ?? "申込み・詳細を見る", audienceType: campaign.audienceType, teamId: campaign.teamId ? String(campaign.teamId) : "none", isPublished: campaign.isPublished, sortOrder: campaign.sortOrder });
    setOpen(true);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (form.audienceType === "team" && form.teamId === "none") { toast.error("対象チームを選択してください"); return; }
    upsert.mutate({ ...(editId ? { id: editId } : {}), title: form.title, description: form.description || undefined, ctaUrl: form.ctaUrl || undefined, ctaLabel: form.ctaLabel || undefined, audienceType: form.audienceType, teamId: form.audienceType === "team" ? Number(form.teamId) : null, isPublished: form.isPublished, sortOrder: form.sortOrder });
  };

  return (
    <AdminLayout>
      <div className="max-w-4xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h1 className="text-xl font-serif font-semibold">キャンペーン管理</h1><p className="mt-0.5 text-sm text-muted-foreground">全会員または指定チームにだけ表示するお知らせ・申込導線を管理できます。</p></div><Button onClick={openCreate} size="sm" className="w-full rounded-xl sm:w-auto"><Plus size={15} /> 追加</Button></div>
        <div className="space-y-3">
          {(campaigns ?? []).map((campaign) => (
            <article key={campaign.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-butter-100 text-butter-700"><Megaphone size={19} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold text-brown-800">{campaign.title}</h2><span className={`rounded-full px-2 py-0.5 text-[10px] ${campaign.isPublished ? "bg-forest-100 text-forest-700" : "bg-stone-100 text-stone-500"}`}>{campaign.isPublished ? "公開" : "下書き"}</span><span className="rounded-full bg-mint-100 px-2 py-0.5 text-[10px] text-mint-700">{campaign.audienceType === "team" ? `${teams?.find((team) => team.id === campaign.teamId)?.name ?? "チーム未設定"} 限定` : "全会員向け"}</span></div>{campaign.description && <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{campaign.description}</p>}{campaign.ctaUrl && <p className="mt-2 truncate text-[11px] text-aqua-700">導線：{campaign.ctaLabel ?? "申込み・詳細を見る"}</p>}</div><div className="flex shrink-0 gap-1"><Button size="sm" variant="outline" className="h-8 w-8 rounded-lg p-0" onClick={() => openEdit(campaign)}><Pencil size={13} /></Button><Button size="sm" variant="outline" className="h-8 w-8 rounded-lg p-0 text-destructive" onClick={() => { if (confirm(`「${campaign.title}」を削除しますか？`)) remove.mutate({ id: campaign.id }); }}><Trash2 size={13} /></Button></div></div>
            </article>
          ))}
          {(campaigns ?? []).length === 0 && <div className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">キャンペーンはまだありません</div>}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-2xl"><DialogHeader><DialogTitle className="font-serif">{editId ? "キャンペーンを編集" : "キャンペーンを追加"}</DialogTitle></DialogHeader><form onSubmit={submit} className="mt-2 space-y-4"><div><Label className="text-xs">タイトル *</Label><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-1 h-10 rounded-xl text-sm" required /></div><div><Label className="text-xs">本文</Label><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1 min-h-24 rounded-xl text-sm" /></div><div><Label className="text-xs">表示対象 *</Label><Select value={form.audienceType} onValueChange={(value) => setForm({ ...form, audienceType: value as "all" | "team", teamId: value === "all" ? "none" : form.teamId })}><SelectTrigger className="mt-1 h-10 rounded-xl text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全会員に表示</SelectItem><SelectItem value="team">指定チームのみに表示</SelectItem></SelectContent></Select></div>{form.audienceType === "team" && <div><Label className="text-xs">対象チーム *</Label><Select value={form.teamId} onValueChange={(value) => setForm({ ...form, teamId: value })}><SelectTrigger className="mt-1 h-10 rounded-xl text-sm"><SelectValue placeholder="チームを選択" /></SelectTrigger><SelectContent><SelectItem value="none">選択してください</SelectItem>{(teams ?? []).filter((team) => team.isActive || String(team.id) === form.teamId).map((team) => <SelectItem key={team.id} value={String(team.id)}>{team.name}</SelectItem>)}</SelectContent></Select></div>}<div className="grid grid-cols-2 gap-3"><div><Label className="text-xs">申込み・詳細URL</Label><Input type="url" value={form.ctaUrl} onChange={(event) => setForm({ ...form, ctaUrl: event.target.value })} placeholder="https://..." className="mt-1 h-10 rounded-xl text-sm" /></div><div><Label className="text-xs">導線ラベル</Label><Input value={form.ctaLabel} onChange={(event) => setForm({ ...form, ctaLabel: event.target.value })} className="mt-1 h-10 rounded-xl text-sm" /></div></div><div className="grid grid-cols-2 gap-3"><div><Label className="text-xs">表示順</Label><Input type="number" min={0} value={form.sortOrder} onChange={(event) => setForm({ ...form, sortOrder: Number(event.target.value) })} className="mt-1 h-10 rounded-xl text-sm" /></div><div className="flex items-end justify-between rounded-xl bg-cream-100 px-3 py-2"><Label className="text-xs">公開する</Label><Switch checked={form.isPublished} onCheckedChange={(checked) => setForm({ ...form, isPublished: checked })} /></div></div><div className="flex gap-3 pt-2"><Button type="button" variant="outline" className="h-11 flex-1 rounded-xl" onClick={() => setOpen(false)}>キャンセル</Button><Button type="submit" className="h-11 flex-1 rounded-xl" disabled={upsert.isPending}>{upsert.isPending ? "保存中…" : editId ? "更新" : "追加"}</Button></div></form></DialogContent></Dialog>
    </AdminLayout>
  );
}
