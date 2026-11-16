import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminLayout from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ImagePlus,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

const HOME_CAROUSEL_MAX_ITEMS = 10;

type Topic = {
  id: number;
  title: string;
  body: string | null;
  imageUrl: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
  sortOrder: number;
  isPublished: "published" | "draft";
  createdAt: Date;
  updatedAt: Date;
};

type FormState = {
  id?: number;
  title: string;
  body: string;
  imageUrl: string;
  buttonText: string;
  buttonUrl: string;
  sortOrder: number;
  isPublished: "published" | "draft";
};

const emptyForm = (): FormState => ({
  title: "",
  body: "",
  imageUrl: "",
  buttonText: "",
  buttonUrl: "",
  sortOrder: 0,
  isPublished: "published",
});

export default function AdminTopics() {
  const utils = trpc.useUtils();
  const { data: topics = [], isLoading } = trpc.topic.adminList.useQuery();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [deleteTarget, setDeleteTarget] = useState<Topic | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upsert = trpc.topic.upsert.useMutation({
    onSuccess: () => {
      utils.topic.adminList.invalidate();
      utils.topic.list.invalidate();
      setDialogOpen(false);
      toast.success(form.id ? "ホームスライドを更新しました" : "ホームスライドを追加しました");
    },
    onError: (error) => toast.error(error.message),
  });
  const deleteMutation = trpc.topic.delete.useMutation({
    onSuccess: () => {
      utils.topic.adminList.invalidate();
      utils.topic.list.invalidate();
      setDeleteTarget(null);
      toast.success("ホームスライドを削除しました");
    },
    onError: (error) => toast.error(error.message),
  });
  const uploadImage = trpc.topic.uploadImage.useMutation({
    onSuccess: (data) => {
      setForm((current) => ({ ...current, imageUrl: data.url }));
      setUploading(false);
      toast.success("スライド画像をアップロードしました");
    },
    onError: (error) => {
      setUploading(false);
      toast.error(error.message);
    },
  });

  const openNew = () => {
    if (topics.length >= HOME_CAROUSEL_MAX_ITEMS) {
      toast.error(`ホームスライドは最大${HOME_CAROUSEL_MAX_ITEMS}枚です。追加する場合は既存のスライドを削除してください。`);
      return;
    }
    setForm({ ...emptyForm(), sortOrder: topics.length });
    setDialogOpen(true);
  };

  const openEdit = (topic: Topic) => {
    setForm({
      id: topic.id,
      title: topic.title,
      body: topic.body ?? "",
      imageUrl: topic.imageUrl ?? "",
      buttonText: topic.buttonText ?? "",
      buttonUrl: topic.buttonUrl ?? "",
      sortOrder: topic.sortOrder,
      isPublished: topic.isPublished,
    });
    setDialogOpen(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) {
      toast.error("タイトルは必須です");
      return;
    }
    upsert.mutate({
      ...form,
      title: form.title.trim(),
      body: form.body.trim() || undefined,
      imageUrl: form.imageUrl || undefined,
      buttonText: form.buttonText.trim() || undefined,
      buttonUrl: form.buttonUrl.trim() || undefined,
    });
  };

  const handleImageFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error("JPEG・PNG・WebP形式の画像を選択してください");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("画像は8MB以下にしてください");
      return;
    }
    setUploading(true);
    const reader = new FileReader();
    reader.onload = (loadEvent) => {
      const base64 = (loadEvent.target?.result as string).split(",")[1];
      uploadImage.mutate({ base64, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp" });
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  };

  return (
    <AdminLayout>
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-serif text-xl font-semibold">ホームスライド管理</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">会員ホームに表示する画像付きスライドを最大10枚まで登録できます。</p>
          </div>
          <Button onClick={openNew} size="sm" className="w-full rounded-xl sm:w-auto" disabled={topics.length >= HOME_CAROUSEL_MAX_ITEMS}>
            <Plus size={15} /> スライドを追加
          </Button>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-aqua-300 bg-aqua-100 px-4 py-3">
          <div><p className="text-sm font-semibold text-brown-800">登録状況</p><p className="mt-0.5 text-xs text-brown-600">画像1枚ごとに1スライドとして、カルーセルに表示されます。</p></div>
          <span className="rounded-pill bg-card px-3 py-1.5 text-sm font-bold text-aqua-700">{topics.length} / {HOME_CAROUSEL_MAX_ITEMS}</span>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">読み込み中...</div>
        ) : topics.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">スライドはまだありません。「スライドを追加」から画像を登録してください。</div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {topics.map((topic) => (
              <article key={topic.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                <div className="relative aspect-[16/8] bg-cream-100">
                  {topic.imageUrl ? <img src={topic.imageUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-brown-300"><ImagePlus size={28} /></div>}
                  <div className="absolute left-3 top-3 flex gap-1.5">
                    <Badge className="border-0 bg-card/90 text-brown-700">#{topic.sortOrder + 1}</Badge>
                    <Badge variant={topic.isPublished === "published" ? "default" : "secondary"} className="border-0">{topic.isPublished === "published" ? "公開" : "下書き"}</Badge>
                  </div>
                </div>
                <div className="p-4">
                  <h2 className="line-clamp-1 text-sm font-semibold text-brown-800">{topic.title}</h2>
                  <p className="mt-1 min-h-9 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{topic.body || "説明は未設定です"}</p>
                  <div className="mt-3 flex gap-2 border-t border-border pt-3">
                    <Button size="sm" variant="outline" className="h-8 flex-1 rounded-lg text-xs" onClick={() => openEdit(topic)}><Pencil size={13} /> 編集</Button>
                    <Button size="sm" variant="outline" className="h-8 rounded-lg px-2 text-destructive" onClick={() => setDeleteTarget(topic)} aria-label={`${topic.title}を削除`}><Trash2 size={13} /></Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader><DialogTitle className="font-serif">{form.id ? "ホームスライドを編集" : "ホームスライドを追加"}</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="mt-2 space-y-4">
            <div><Label className="text-xs">タイトル *</Label><Input value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="例: 今月のお知らせ" maxLength={200} className="mt-1 h-10 rounded-xl text-sm" required /></div>
            <div><Label className="text-xs">説明文</Label><Textarea value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} placeholder="スライドに表示する説明を入力" rows={3} className="mt-1 rounded-xl text-sm" /></div>
            <div>
              <Label className="text-xs">スライド画像</Label>
              <button type="button" onClick={() => fileRef.current?.click()} className="mt-1 flex aspect-[16/8] w-full items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-border bg-cream-50 transition-colors hover:border-primary/50">
                {form.imageUrl ? <img src={form.imageUrl} alt="アップロードプレビュー" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><Upload size={19} /><span>クリックして画像を選択</span></span>}
              </button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageFile} />
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">JPEG・PNG・WebP / 8MB以下。画像は横長スライドとして表示されます。</p>
              {uploading && <p className="mt-1 text-xs text-muted-foreground">アップロード中…</p>}
            </div>
            <div><Label className="text-xs">または画像URLを直接入力</Label><Input type="url" value={form.imageUrl} onChange={(event) => setForm((current) => ({ ...current, imageUrl: event.target.value }))} placeholder="https://..." className="mt-1 h-10 rounded-xl text-sm" /></div>
            <div className="grid grid-cols-2 gap-3"><div><Label className="text-xs">ボタンラベル</Label><Input value={form.buttonText} onChange={(event) => setForm((current) => ({ ...current, buttonText: event.target.value }))} placeholder="例: 詳細を見る" maxLength={100} className="mt-1 h-10 rounded-xl text-sm" /></div><div><Label className="text-xs">リンク先</Label><Input value={form.buttonUrl} onChange={(event) => setForm((current) => ({ ...current, buttonUrl: event.target.value }))} placeholder="/videos または https://..." className="mt-1 h-10 rounded-xl text-sm" /></div></div>
            <div className="grid grid-cols-2 gap-3"><div><Label className="text-xs">表示順</Label><Input type="number" min={0} value={form.sortOrder} onChange={(event) => setForm((current) => ({ ...current, sortOrder: Number(event.target.value) }))} className="mt-1 h-10 rounded-xl text-sm" /></div><div><Label className="text-xs">公開状態</Label><select value={form.isPublished} onChange={(event) => setForm((current) => ({ ...current, isPublished: event.target.value as FormState["isPublished"] }))} className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"><option value="published">公開</option><option value="draft">下書き</option></select></div></div>
            <div className="flex gap-3 pt-2"><Button type="button" variant="outline" className="h-11 flex-1 rounded-xl" onClick={() => setDialogOpen(false)}>キャンセル</Button><Button type="submit" className="h-11 flex-1 rounded-xl" disabled={upsert.isPending || uploading}>{upsert.isPending ? "保存中…" : "保存する"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-2xl"><AlertDialogHeader><AlertDialogTitle>ホームスライドを削除しますか？</AlertDialogTitle><AlertDialogDescription>「{deleteTarget?.title}」を削除すると、会員ホームのカルーセルから直ちに非表示になります。</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>キャンセル</AlertDialogCancel><AlertDialogAction onClick={(event) => { event.preventDefault(); if (deleteTarget) deleteMutation.mutate({ id: deleteTarget.id }); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">削除する</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
