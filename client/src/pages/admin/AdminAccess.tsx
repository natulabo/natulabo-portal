import AdminLayout from "@/components/AdminLayout";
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
import { BookOpen, Pencil, Plus, UsersRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type ManagedForm = {
  name: string;
  description: string;
  isActive: boolean;
  sortOrder: number;
  accessTier: "common" | "wa";
};
const emptyForm: ManagedForm = {
  name: "",
  description: "",
  isActive: true,
  sortOrder: 0,
  accessTier: "common",
};

export default function AdminAccess() {
  const { data: channels, refetch: refetchChannels } =
    trpc.videoChannel.list.useQuery();
  const { data: teams, refetch: refetchTeams } = trpc.team.list.useQuery();
  const [mode, setMode] = useState<"channel" | "team" | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<ManagedForm>(emptyForm);

  const channelMutation = trpc.videoChannel.upsert.useMutation({
    onSuccess: () => {
      toast.success(
        editId ? "動画ソースを更新しました" : "動画ソースを追加しました"
      );
      refetchChannels();
      setMode(null);
    },
    onError: (error: { message: string }) => toast.error(error.message),
  });
  const teamMutation = trpc.team.upsert.useMutation({
    onSuccess: () => {
      toast.success(editId ? "チームを更新しました" : "チームを追加しました");
      refetchTeams();
      setMode(null);
    },
    onError: (error: { message: string }) => toast.error(error.message),
  });

  const openCreate = (nextMode: "channel" | "team") => {
    setMode(nextMode);
    setEditId(null);
    setForm(emptyForm);
  };
  const openEdit = (
    nextMode: "channel" | "team",
    item: {
      id: number;
      name: string;
      description: string | null;
      isActive: boolean;
      sortOrder: number;
      accessTier?: "common" | "wa";
    }
  ) => {
    setMode(nextMode);
    setEditId(item.id);
    setForm({
      name: item.name,
      description: item.description ?? "",
      isActive: item.isActive,
      sortOrder: item.sortOrder,
      accessTier: item.accessTier ?? "common",
    });
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const payload = {
      ...(editId ? { id: editId } : {}),
      ...form,
      description: form.description || undefined,
    };
    if (mode === "channel") channelMutation.mutate(payload);
    if (mode === "team") teamMutation.mutate(payload);
  };
  const saving = channelMutation.isPending || teamMutation.isPending;

  return (
    <AdminLayout>
      <div className="max-w-5xl space-y-6">
        <div>
          <h1 className="text-xl font-serif font-semibold">
            アクセス・チーム管理
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            動画の出し分けに使う動画ソースと、限定情報の配信先となるチームを管理します。
          </p>
        </div>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-aqua-100 text-aqua-700">
                <BookOpen size={19} />
              </span>
              <div>
                <h2 className="font-semibold text-brown-800">動画ソース</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  YouTubeアカウントごとにソースを作成できます。「WA専用」にしたソースの動画は、WA会員と管理者だけに表示されます。ここでの登録だけではYouTube自動同期は追加されません。
                </p>
              </div>
            </div>
            <Button
              size="sm"
              className="w-full rounded-xl sm:w-auto"
              onClick={() => openCreate("channel")}
            >
              <Plus size={14} /> 動画ソースを追加
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(channels ?? []).map(channel => (
              <article
                key={channel.id}
                className="rounded-xl border border-border bg-cream-50 p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-brown-800">
                      {channel.name}
                    </h3>
                    <p className="mt-1 min-h-8 text-xs text-muted-foreground">
                      {channel.description || "説明は未設定です"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 shrink-0 rounded-lg px-2"
                    onClick={() => openEdit("channel", channel)}
                  >
                    <Pencil size={13} />
                  </Button>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-cream-300 pt-2.5 text-[11px] text-muted-foreground">
                  <span>
                    {channel.accessTier === "wa" ? "WA専用" : "共通ソース"} ・
                    表示順 {channel.sortOrder}
                  </span>
                  <span
                    className={
                      channel.isActive ? "text-forest-600" : "text-brown-400"
                    }
                  >
                    {channel.isActive ? "利用中" : "停止中"}
                  </span>
                </div>
              </article>
            ))}
            {(channels ?? []).length === 0 && (
              <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground sm:col-span-2">
                動画ソースがありません
              </p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint-100 text-mint-700">
                <UsersRound size={19} />
              </span>
              <div>
                <h2 className="font-semibold text-brown-800">チーム</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  例：chikaチーム。会員に所属チームを設定すると、チーム限定イベント・キャンペーンだけを当該会員に表示できます。
                </p>
              </div>
            </div>
            <Button
              size="sm"
              className="w-full rounded-xl sm:w-auto"
              onClick={() => openCreate("team")}
            >
              <Plus size={14} /> チームを追加
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(teams ?? []).map(team => (
              <article
                key={team.id}
                className="rounded-xl border border-border bg-cream-50 p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-brown-800">
                      {team.name}
                    </h3>
                    <p className="mt-1 min-h-8 text-xs text-muted-foreground">
                      {team.description || "説明は未設定です"}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 shrink-0 rounded-lg px-2"
                    onClick={() => openEdit("team", team)}
                  >
                    <Pencil size={13} />
                  </Button>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-cream-300 pt-2.5 text-[11px] text-muted-foreground">
                  <span>表示順 {team.sortOrder}</span>
                  <span
                    className={
                      team.isActive ? "text-forest-600" : "text-brown-400"
                    }
                  >
                    {team.isActive ? "利用中" : "停止中"}
                  </span>
                </div>
              </article>
            ))}
            {(teams ?? []).length === 0 && (
              <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground sm:col-span-2">
                チームがありません
              </p>
            )}
          </div>
        </section>
      </div>

      <Dialog
        open={mode !== null}
        onOpenChange={open => !open && setMode(null)}
      >
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif">
              {mode === "channel"
                ? editId
                  ? "動画ソースを編集"
                  : "動画ソースを追加"
                : editId
                  ? "チームを編集"
                  : "チームを追加"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="mt-2 space-y-4">
            <div>
              <Label className="text-xs">名称 *</Label>
              <Input
                value={form.name}
                onChange={event =>
                  setForm(current => ({ ...current, name: event.target.value }))
                }
                placeholder={
                  mode === "channel" ? "例: チャンネルA" : "例: chikaチーム"
                }
                className="mt-1 h-10 rounded-xl text-sm"
                required
              />
            </div>
            <div>
              <Label className="text-xs">説明</Label>
              <Input
                value={form.description}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                className="mt-1 h-10 rounded-xl text-sm"
              />
            </div>
            {mode === "channel" && (
              <div>
                <Label className="text-xs">ソースの閲覧対象</Label>
                <Select
                  value={form.accessTier}
                  onValueChange={value =>
                    setForm(current => ({
                      ...current,
                      accessTier: value as ManagedForm["accessTier"],
                    }))
                  }
                >
                  <SelectTrigger className="mt-1 h-11 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="common">
                      共通ソース（動画ごとに制限可能）
                    </SelectItem>
                    <SelectItem value="wa">WA専用ソース</SelectItem>
                  </SelectContent>
                </Select>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  WA専用に変更すると、そのソースの既存動画もWC・未設定会員には表示されません。
                </p>
              </div>
            )}
            <div>
              <Label className="text-xs">表示順</Label>
              <Input
                type="number"
                min={0}
                value={form.sortOrder}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    sortOrder: Number(event.target.value),
                  }))
                }
                className="mt-1 h-10 rounded-xl text-sm"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-cream-100 p-3">
              <div>
                <Label className="text-sm">利用状態</Label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  停止中にすると新規の会員割当には表示されません。
                </p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={checked =>
                  setForm(current => ({ ...current, isActive: checked }))
                }
              />
            </div>
            <div className="flex gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 flex-1 rounded-xl"
                onClick={() => setMode(null)}
              >
                キャンセル
              </Button>
              <Button
                type="submit"
                className="h-11 flex-1 rounded-xl"
                disabled={saving}
              >
                {saving ? "保存中…" : editId ? "更新" : "追加"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
