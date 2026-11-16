import AdminLayout from "@/components/AdminLayout";
import VideoCategoryManager from "@/components/VideoCategoryManager";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Youtube,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { videoAccessLabels } from "@shared/videoAccess";

type VideoForm = {
  title: string;
  category: string;
  videoUrl: string;
  thumbnailUrl: string;
  description: string;
  isLatest: boolean;
  sortOrder: number;
  videoChannelId: string;
  accessTier: keyof typeof videoAccessLabels;
};
const emptyForm: VideoForm = {
  title: "",
  category: "",
  videoUrl: "",
  thumbnailUrl: "",
  description: "",
  isLatest: false,
  sortOrder: 0,
  videoChannelId: "none",
  accessTier: "common",
};

export default function AdminVideos() {
  const { data: videos, refetch } = trpc.video.adminList.useQuery();
  const { data: videoChannels } = trpc.videoChannel.list.useQuery();
  const categoryQuery = trpc.videoCategory.list.useQuery(undefined, {
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const categories = categoryQuery.data ?? [];
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<VideoForm>(emptyForm);

  const upsertMutation = trpc.video.upsert.useMutation({
    onSuccess: () => {
      toast.success(editId ? "動画を更新しました" : "動画を追加しました");
      refetch();
      setOpen(false);
      void utils.videoCategory.list.invalidate();
    },
    onError: (e: { message: string }) => {
      toast.error(e.message);
      void utils.videoCategory.list.invalidate();
    },
  });
  const deleteMutation = trpc.video.delete.useMutation({
    onSuccess: () => {
      toast.success("削除しました");
      refetch();
      void utils.videoCategory.list.invalidate();
    },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  // 限定公開動画180本の一括インポート（APIキー不要）
  const importMutation = trpc.video.importSeed.useMutation({
    onSuccess: r => {
      toast.success(
        `インポート完了（対象 ${r.seedCount}件 / 新規 ${r.inserted} / 更新 ${r.updated} / 紐付け ${r.linked}）`
      );
      refetch();
      void utils.videoCategory.list.invalidate();
    },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  // YouTube 再生リストとの同期（通常は cron が自動実行。ここは手動トリガー用）
  const { data: syncStatus, refetch: refetchStatus } =
    trpc.video.syncStatus.useQuery();
  const syncMutation = trpc.video.syncNow.useMutation({
    onSuccess: r => {
      toast.success(
        `同期しました（取得 ${r.fetched}件 / 新規 ${r.inserted} / 更新 ${r.updated} / 紐付け ${r.linked} / 非表示 ${r.unpublished}）`
      );
      refetch();
      refetchStatus();
      void utils.videoCategory.list.invalidate();
    },
    onError: (e: { message: string }) => toast.error(e.message),
  });

  const openCreate = () => {
    setForm({
      ...emptyForm,
      videoChannelId: videoChannels?.[0] ? String(videoChannels[0].id) : "none",
    });
    setEditId(null);
    setOpen(true);
  };
  const openEdit = (v: NonNullable<typeof videos>[0]) => {
    setForm({
      title: v.title,
      category: v.category,
      videoUrl: v.videoUrl,
      thumbnailUrl: v.thumbnailUrl ?? "",
      description: v.description ?? "",
      isLatest: v.isLatest,
      sortOrder: v.sortOrder,
      videoChannelId: v.videoChannelId ? String(v.videoChannelId) : "none",
      accessTier: v.accessTier,
    });
    setEditId(v.id);
    setOpen(true);
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (categoryQuery.isError || categoryQuery.isLoading) {
      toast.error("カテゴリ一覧を読み込んでから保存してください");
      return;
    }
    if (!categories.some(category => category.name === form.category)) {
      toast.error("最新のカテゴリ一覧からカテゴリを選択してください");
      return;
    }
    if (form.videoChannelId === "none") {
      toast.error("動画ソースを選択してください");
      return;
    }
    const payload = { ...form, videoChannelId: Number(form.videoChannelId) };
    upsertMutation.mutate(editId ? { id: editId, ...payload } : payload);
  };

  return (
    <AdminLayout>
      <div className="space-y-5 max-w-4xl">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-serif font-semibold">動画管理</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              動画の追加・編集と、共通／WA専用／WC限定の閲覧対象を設定できます。
            </p>
          </div>
          <Button
            onClick={openCreate}
            size="sm"
            className="w-full rounded-xl gap-1.5 sm:w-auto"
          >
            <Plus size={15} /> 追加
          </Button>
        </div>

        <VideoCategoryManager
          categories={categories}
          isLoading={categoryQuery.isLoading}
          errorMessage={
            categoryQuery.isError ? categoryQuery.error.message : undefined
          }
          onRetry={() => {
            void categoryQuery.refetch();
          }}
          onCategoryChanged={(previousName, nextName) => {
            setForm(current =>
              current.category === previousName
                ? { ...current, category: nextName }
                : current
            );
          }}
        />

        {/* 限定公開動画の一括インポート */}
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 min-w-0">
              <Youtube size={18} className="mt-0.5 shrink-0 text-red-600" />
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  YouTube動画を一括インポート
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  限定公開の180本を一度に登録します。何度押しても重複しません。
                  <br />
                  非公開の24本は会員が再生できないため含まれていません。
                </p>
              </div>
            </div>
            <Button
              onClick={() => importMutation.mutate()}
              disabled={importMutation.isPending}
              size="sm"
              className="w-full rounded-xl gap-1.5 sm:w-auto"
            >
              <Download size={15} />
              {importMutation.isPending
                ? "インポート中..."
                : "180本をインポート"}
            </Button>
          </div>
        </div>

        {/* YouTube 自動連携の状態 */}
        <div className="bg-card rounded-xl border border-border p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 min-w-0">
              <Youtube size={18} className="mt-0.5 shrink-0 text-red-600" />
              <div className="min-w-0">
                <p className="text-sm font-medium">YouTube自動連携</p>
                {syncStatus?.configured ? (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    同期済み {syncStatus.syncedCount}件
                    {syncStatus.lastSyncedAt
                      ? ` ・ 最終同期 ${new Date(syncStatus.lastSyncedAt).toLocaleString("ja-JP")}`
                      : " ・ 未同期"}
                  </p>
                ) : (
                  <p className="text-xs text-amber-600 mt-0.5">
                    未設定です。環境変数 YOUTUBE_API_KEY と YOUTUBE_PLAYLIST_ID
                    を設定してください。
                  </p>
                )}
              </div>
            </div>
            <Button
              onClick={() => syncMutation.mutate()}
              disabled={!syncStatus?.configured || syncMutation.isPending}
              size="sm"
              variant="outline"
              className="w-full rounded-xl gap-1.5 sm:w-auto"
            >
              <RefreshCw
                size={15}
                className={syncMutation.isPending ? "animate-spin" : ""}
              />
              {syncMutation.isPending ? "同期中..." : "今すぐ同期"}
            </Button>
          </div>
        </div>

        <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                    画像・タイトル
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground hidden sm:table-cell">
                    カテゴリ
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                    最新
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {videos?.map(v => (
                  <tr
                    key={v.id}
                    className="hover:bg-muted/20 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {v.thumbnailUrl ? (
                          <img
                            src={v.thumbnailUrl}
                            alt=""
                            className="h-9 w-14 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <div
                            className="h-9 w-14 shrink-0 rounded-md"
                            style={{ background: "var(--cream-100)" }}
                          />
                        )}
                        <span className="truncate text-xs font-medium">
                          {v.title}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-brown-500">
                        {videoAccessLabels[v.accessTier]}
                        {videoChannels?.find(
                          channel => channel.id === v.videoChannelId
                        )?.accessTier === "wa"
                          ? " ／ ソースもWA専用"
                          : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground hidden sm:table-cell">
                      <div>{v.category}</div>
                      <div className="mt-0.5 text-[10px] text-aqua-700">
                        {videoChannels?.find(
                          channel => channel.id === v.videoChannelId
                        )?.name ?? "動画ソース未設定"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {v.isLatest && (
                        <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">
                          NEW
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 rounded-lg"
                          onClick={() => openEdit(v)}
                        >
                          <Pencil size={13} />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive"
                          onClick={() => deleteMutation.mutate({ id: v.id })}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3 md:hidden">
          {videos?.map(v => (
            <article
              key={v.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                {v.thumbnailUrl ? (
                  <img
                    src={v.thumbnailUrl}
                    alt=""
                    className="h-16 w-24 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div
                    className="h-16 w-24 shrink-0 rounded-xl"
                    style={{ background: "var(--cream-100)" }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-2 text-sm font-semibold leading-5 text-brown-800">
                      {v.title}
                    </h2>
                    {v.isLatest && (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-700">
                        NEW
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {v.category || "カテゴリ未設定"} ・{" "}
                    <span className="text-aqua-700">
                      {videoChannels?.find(
                        channel => channel.id === v.videoChannelId
                      )?.name ?? "動画ソース未設定"}
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-brown-500">
                    {videoAccessLabels[v.accessTier]}
                    {videoChannels?.find(
                      channel => channel.id === v.videoChannelId
                    )?.accessTier === "wa"
                      ? " ／ ソースもWA専用"
                      : ""}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex gap-2 border-t border-border pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 flex-1 rounded-xl gap-1.5"
                  onClick={() => openEdit(v)}
                >
                  <Pencil size={13} />
                  編集
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 flex-1 rounded-xl gap-1.5 text-destructive hover:text-destructive"
                  onClick={() => deleteMutation.mutate({ id: v.id })}
                >
                  <Trash2 size={13} />
                  削除
                </Button>
              </div>
            </article>
          ))}
          {videos && videos.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              動画が登録されていません
            </div>
          )}
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl max-w-md">
            <DialogHeader>
              <DialogTitle className="font-serif">
                {editId ? "動画を編集" : "動画を追加"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4 mt-2">
              <div>
                <Label className="text-xs">タイトル *</Label>
                <Input
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                  className="mt-1 h-10 rounded-xl text-sm"
                  required
                />
              </div>
              <div>
                <Label htmlFor="video-form-category" className="text-xs">
                  カテゴリ *
                </Label>
                <Select
                  value={
                    categories.some(category => category.name === form.category)
                      ? form.category
                      : ""
                  }
                  onValueChange={category =>
                    setForm(current => ({ ...current, category }))
                  }
                  disabled={
                    categoryQuery.isLoading ||
                    categoryQuery.isError ||
                    categories.length === 0
                  }
                >
                  <SelectTrigger
                    id="video-form-category"
                    className="mt-1 h-10 w-full rounded-xl text-sm"
                  >
                    <SelectValue
                      placeholder={
                        categoryQuery.isLoading
                          ? "カテゴリを読み込み中…"
                          : "カテゴリを選択"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map(category => (
                      <SelectItem key={category.id} value={category.name}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {categoryQuery.isError ? (
                  <div role="alert" className="mt-2 text-xs text-destructive">
                    <p>
                      カテゴリ一覧を読み込めませんでした。保存前に再読み込みしてください。
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => {
                        void categoryQuery.refetch();
                      }}
                    >
                      再読み込み
                    </Button>
                  </div>
                ) : !categoryQuery.isLoading && categories.length === 0 ? (
                  <p className="mt-2 text-xs text-destructive">
                    先に動画管理画面の「動画カテゴリの管理」でカテゴリを追加してください。
                  </p>
                ) : form.category &&
                  !categories.some(
                    category => category.name === form.category
                  ) ? (
                  <p
                    role="alert"
                    className="mt-2 break-words text-xs text-destructive"
                  >
                    「{form.category}
                    」は変更または削除されています。カテゴリを選び直してください。
                  </p>
                ) : (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    カテゴリの追加・名称変更・削除は動画管理画面で行えます。
                  </p>
                )}
              </div>
              <div>
                <Label className="text-xs">動画ソース *</Label>
                <Select
                  value={form.videoChannelId}
                  onValueChange={value =>
                    setForm({ ...form, videoChannelId: value })
                  }
                >
                  <SelectTrigger className="mt-1 h-10 rounded-xl text-sm">
                    <SelectValue placeholder="動画ソースを選択" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">選択してください</SelectItem>
                    {(videoChannels ?? [])
                      .filter(
                        channel =>
                          channel.isActive ||
                          String(channel.id) === form.videoChannelId
                      )
                      .map(channel => (
                        <SelectItem key={channel.id} value={String(channel.id)}>
                          {channel.name}
                          {channel.isActive ? "" : "（停止中）"}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {(videoChannels ?? []).length === 0 && (
                  <p className="mt-1 text-[11px] text-destructive">
                    先に「アクセス・チーム管理」で動画ソースを追加してください。
                  </p>
                )}
              </div>
              <div>
                <Label className="text-xs">動画の閲覧対象 *</Label>
                <Select
                  value={form.accessTier}
                  onValueChange={value =>
                    setForm({
                      ...form,
                      accessTier: value as VideoForm["accessTier"],
                    })
                  }
                >
                  <SelectTrigger className="mt-1 h-10 rounded-xl text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(videoAccessLabels).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  WA専用ソースを選ぶと、この設定にかかわらずWC・未設定会員には表示されません。WC限定は共通ソースに登録してください。
                </p>
              </div>
              <div>
                <Label className="text-xs">
                  動画URL（Google Drive / YouTube等） *
                </Label>
                <Input
                  value={form.videoUrl}
                  onChange={e => setForm({ ...form, videoUrl: e.target.value })}
                  placeholder="https://..."
                  className="mt-1 h-10 rounded-xl text-sm"
                  required
                />
              </div>
              <div>
                <Label className="text-xs">サムネイル画像URL</Label>
                <Input
                  value={form.thumbnailUrl}
                  onChange={e =>
                    setForm({ ...form, thumbnailUrl: e.target.value })
                  }
                  placeholder="/manus-storage/... または https://..."
                  className="mt-1 h-10 rounded-xl text-sm"
                />
              </div>
              <div>
                <Label className="text-xs">説明</Label>
                <Input
                  value={form.description}
                  onChange={e =>
                    setForm({ ...form, description: e.target.value })
                  }
                  className="mt-1 h-10 rounded-xl text-sm"
                />
              </div>
              <div>
                <Label className="text-xs">表示順</Label>
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={e =>
                    setForm({ ...form, sortOrder: Number(e.target.value) })
                  }
                  className="mt-1 h-10 rounded-xl text-sm"
                />
              </div>
              <div className="flex items-center justify-between">
                <Label className="text-xs">最新動画として表示</Label>
                <Switch
                  checked={form.isLatest}
                  onCheckedChange={v => setForm({ ...form, isLatest: v })}
                />
              </div>
              <div className="flex gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 rounded-xl"
                  onClick={() => setOpen(false)}
                >
                  キャンセル
                </Button>
                <Button
                  type="submit"
                  className="flex-1 rounded-xl"
                  disabled={
                    upsertMutation.isPending ||
                    categoryQuery.isLoading ||
                    categoryQuery.isError ||
                    !categories.some(
                      category => category.name === form.category
                    )
                  }
                >
                  {editId ? "更新" : "追加"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}
