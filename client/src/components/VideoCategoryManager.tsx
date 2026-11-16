import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { VideoCategoryListItem } from "../../../server/videoCategories";

type Props = {
  categories: VideoCategoryListItem[];
  isLoading: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onCategoryChanged: (previousName: string, nextName: string) => void;
};

export default function VideoCategoryManager({
  categories,
  isLoading,
  errorMessage,
  onRetry,
  onCategoryChanged,
}: Props) {
  const utils = trpc.useUtils();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<VideoCategoryListItem | null>(null);
  const [editName, setEditName] = useState("");
  const [deleting, setDeleting] = useState<VideoCategoryListItem | null>(null);
  const [targetId, setTargetId] = useState("");
  const refresh = async () => {
    await Promise.all([
      utils.videoCategory.list.invalidate(),
      utils.video.adminList.invalidate(),
      utils.video.list.invalidate(),
      utils.video.favorites.invalidate(),
    ]);
  };
  const onError = (error: { message: string }) => {
    toast.error(error.message);
    void refresh();
    // Force a fresh confirmation rather than reusing a stale count/name.
    setDeleting(null);
  };
  const create = trpc.videoCategory.create.useMutation({
    onSuccess: async () => {
      setNewName("");
      toast.success("カテゴリを追加しました");
      await refresh();
    },
    onError,
  });
  const rename = trpc.videoCategory.rename.useMutation({
    onSuccess: async (result, input) => {
      onCategoryChanged(input.expectedName, result.name);
      setEditing(null);
      toast.success(
        `カテゴリ名を変更しました（動画 ${result.updatedVideos}件も更新）`
      );
      await refresh();
    },
    onError,
  });
  const remove = trpc.videoCategory.delete.useMutation({
    onSuccess: async (result, input) => {
      onCategoryChanged(input.expectedName, result.targetCategoryName ?? "");
      setDeleting(null);
      toast.success(
        result.movedVideos
          ? `動画 ${result.movedVideos}件を移動し、カテゴリを削除しました`
          : "カテゴリを削除しました"
      );
      await refresh();
    },
    onError,
  });
  const busy = create.isPending || rename.isPending || remove.isPending;
  const unavailable = isLoading || !!errorMessage;
  const destinations = categories.filter(
    category => category.id !== deleting?.id
  );
  const selectedTarget = destinations.find(
    category => String(category.id) === targetId
  );

  return (
    <section
      aria-labelledby="video-category-heading"
      className="rounded-2xl border border-border bg-card p-4 text-card-foreground sm:p-5"
    >
      <div className="flex items-start gap-2.5">
        <FolderOpen size={18} className="mt-0.5 shrink-0 text-aqua-700" />
        <div>
          <h2 id="video-category-heading" className="text-sm font-semibold">
            動画カテゴリの管理
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            動画登録時はここに登録したカテゴリから選択します。名称変更や移動で動画の閲覧権限は変わりません。
          </p>
        </div>
      </div>
      {errorMessage && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive"
        >
          <p>カテゴリ一覧を読み込めませんでした。{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="mt-2 rounded-lg"
          >
            再読み込み
          </Button>
        </div>
      )}
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={event => {
          event.preventDefault();
          if (newName.trim()) create.mutate({ name: newName.trim() });
        }}
      >
        <div className="min-w-0 flex-1">
          <Label htmlFor="new-video-category" className="text-xs">
            新しいカテゴリ名（128文字以内）
          </Label>
          <Input
            id="new-video-category"
            value={newName}
            onChange={event => setNewName(event.target.value)}
            maxLength={128}
            required
            disabled={busy || unavailable}
            placeholder="例：基礎知識"
            className="mt-1 h-10 rounded-xl"
          />
        </div>
        <Button
          type="submit"
          size="sm"
          disabled={!newName.trim() || busy || unavailable}
          className="h-10 gap-1.5 rounded-xl sm:w-auto"
        >
          {create.isPending ? (
            <Loader2 size={15} className="animate-spin" />
          ) : (
            <Plus size={15} />
          )}{" "}
          カテゴリを追加
        </Button>
      </form>
      {isLoading ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          カテゴリを読み込んでいます…
        </p>
      ) : !errorMessage && categories.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          カテゴリはまだありません。先にカテゴリを追加してください。
        </p>
      ) : (
        !errorMessage && (
          <ul className="mt-4 space-y-2">
            {categories.map(category => (
              <li
                key={category.id}
                className="flex flex-col gap-3 rounded-xl bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">
                    {category.name}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    動画 {category.videoCount}件（非公開も含む）
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 flex-1 gap-1.5 rounded-lg sm:flex-none"
                    disabled={busy}
                    onClick={() => {
                      setEditing(category);
                      setEditName(category.name);
                    }}
                    aria-label={`${category.name}の名称変更`}
                  >
                    <Pencil size={13} /> 名称変更
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 flex-1 gap-1.5 rounded-lg text-destructive sm:flex-none"
                    disabled={busy}
                    onClick={() => {
                      setDeleting(category);
                      setTargetId("");
                    }}
                    aria-label={`${category.name}を削除`}
                  >
                    <Trash2 size={13} /> 削除
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
      <Dialog
        open={!!editing}
        onOpenChange={open => {
          if (!open && !busy) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>カテゴリ名を変更</DialogTitle>
            <DialogDescription className="break-words">
              「{editing?.name}
              」に属する動画のカテゴリ名も同時に更新します。動画や閲覧権限は削除・変更されません。
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={event => {
              event.preventDefault();
              if (editing && editName.trim())
                rename.mutate({
                  id: editing.id,
                  expectedName: editing.name,
                  name: editName.trim(),
                });
            }}
          >
            <div>
              <Label htmlFor="rename-video-category">新しいカテゴリ名</Label>
              <Input
                id="rename-video-category"
                value={editName}
                onChange={event => setEditName(event.target.value)}
                maxLength={128}
                required
                disabled={busy}
                className="mt-1 rounded-xl"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                キャンセル
              </Button>
              <Button
                type="submit"
                disabled={
                  busy || !editName.trim() || editName.trim() === editing?.name
                }
              >
                {rename.isPending ? "変更中…" : "はい、名称を変更"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={open => {
          if (!open && !busy) setDeleting(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle size={18} className="text-amber-600" />{" "}
              カテゴリを削除しますか？
            </DialogTitle>
            <DialogDescription className="break-words">
              「{deleting?.name}
              」を削除します。この操作は取り消せません。動画自体は削除されません。
            </DialogDescription>
          </DialogHeader>
          {!!deleting?.videoCount && (
            <div className="space-y-3">
              <p className="rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
                このカテゴリには動画が{deleting.videoCount}
                件あります。非公開動画も含め、すべて選択した既存カテゴリへ移動してから削除します。
              </p>
              <div>
                <Label htmlFor="video-category-destination">
                  動画の移動先 *
                </Label>
                <Select
                  value={targetId}
                  onValueChange={setTargetId}
                  disabled={busy || !!errorMessage}
                >
                  <SelectTrigger
                    id="video-category-destination"
                    className="mt-1 w-full rounded-xl"
                  >
                    <SelectValue placeholder="別のカテゴリを選択" />
                  </SelectTrigger>
                  <SelectContent>
                    {destinations.map(category => (
                      <SelectItem key={category.id} value={String(category.id)}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {destinations.length === 0 && (
                <p className="text-sm text-destructive">
                  移動先がありません。キャンセルして別のカテゴリを追加してください。
                </p>
              )}
              {selectedTarget && (
                <p className="break-words text-xs text-muted-foreground">
                  移動先：「{selectedTarget.name}
                  」。閲覧対象（WA・WCなど）は現在の設定を維持します。
                </p>
              )}
            </div>
          )}
          {deleting?.videoCount === 0 && (
            <p className="text-sm text-muted-foreground">
              現在このカテゴリを使用している動画はありません。
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDeleting(null)}
            >
              キャンセル
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                busy ||
                !!errorMessage ||
                (!!deleting?.videoCount && !selectedTarget)
              }
              onClick={() => {
                if (!deleting) return;
                remove.mutate({
                  id: deleting.id,
                  expectedName: deleting.name,
                  expectedVideoCount: deleting.videoCount,
                  confirmed: true,
                  ...(selectedTarget
                    ? { targetCategoryId: selectedTarget.id }
                    : {}),
                });
              }}
            >
              {remove.isPending
                ? "処理中…"
                : deleting?.videoCount
                  ? "はい、動画を移動して削除"
                  : "はい、カテゴリを削除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
