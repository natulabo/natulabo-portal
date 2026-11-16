import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type Form = {
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl: string;
  accessMode: "passcode" | "admin_approval";
  passcode: string;
  isPublished: boolean;
  sortOrder: number;
};
const emptyForm: Form = {
  title: "",
  description: "",
  videoUrl: "",
  thumbnailUrl: "",
  accessMode: "passcode",
  passcode: "",
  isPublished: true,
  sortOrder: 0,
};

export const MAX_EXCLUSIVE_THUMBNAIL_BYTES = 5 * 1024 * 1024;
export type ExclusiveThumbnailMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp";
type ThumbnailUploadInput = {
  base64: string;
  mimeType: ExclusiveThumbnailMimeType;
};
type ThumbnailUploadResult = { url: string; key: string; success: true };
type ThumbnailUploadPhase = "reading" | "uploading";

export function validateExclusiveThumbnail(
  file: Pick<File, "type" | "size">
): ExclusiveThumbnailMimeType {
  const mimeType = file.type;
  if (
    mimeType !== "image/jpeg" &&
    mimeType !== "image/png" &&
    mimeType !== "image/webp"
  ) {
    throw new Error("JPEG・PNG・WebP の画像を選択してください。");
  }
  if (file.size <= 0 || file.size > MAX_EXCLUSIVE_THUMBNAIL_BYTES) {
    throw new Error("画像は空でない、5MB以下のファイルを選択してください。");
  }
  return mimeType;
}

function readThumbnailBase64(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const cleanup = () => {
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
      reader.onprogress = null;
    };
    reader.onload = () => {
      const result = reader.result;
      cleanup();
      const prefix = `data:${file.type};base64,`;
      if (typeof result !== "string" || !result.startsWith(prefix)) {
        reject(
          new Error("画像を読み込めませんでした。もう一度選択してください。")
        );
        return;
      }
      const base64 = result.slice(prefix.length);
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
        reject(
          new Error(
            "画像データを読み込めませんでした。もう一度選択してください。"
          )
        );
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => {
      cleanup();
      reject(new Error("画像の読み込みに失敗しました。再試行してください。"));
    };
    reader.onabort = () => {
      cleanup();
      reject(new Error("画像の読み込みが中断されました。再試行してください。"));
    };
    reader.onprogress = event => {
      if (event.lengthComputable)
        onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    try {
      reader.readAsDataURL(file);
    } catch {
      cleanup();
      reject(new Error("画像の読み込みに失敗しました。再試行してください。"));
    }
  });
}

// Kept beside the UI so its real FileReader → tRPC payload contract can be tested without photos or a browser.
export async function uploadExclusiveThumbnail(
  file: File,
  upload: (input: ThumbnailUploadInput) => Promise<ThumbnailUploadResult>,
  onPhase?: (phase: ThumbnailUploadPhase) => void,
  onReadProgress?: (percent: number) => void
): Promise<ThumbnailUploadResult> {
  const mimeType = validateExclusiveThumbnail(file);
  onPhase?.("reading");
  const base64 = await readThumbnailBase64(file, onReadProgress);
  onPhase?.("uploading");
  const result = await upload({ base64, mimeType });
  if (result.success !== true || !result.url || !result.key) {
    throw new Error(
      "アップロード結果を確認できませんでした。再試行してください。"
    );
  }
  return result;
}

export default function AdminExclusiveContents() {
  const { data: contents, refetch } =
    trpc.exclusiveContent.adminList.useQuery();
  const { data: users } = trpc.admin.users.useQuery();
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [memberId, setMemberId] = useState("none");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailError, setThumbnailError] = useState<string | null>(null);
  const [uploadPending, setUploadPending] = useState(false);
  const [uploadPhase, setUploadPhase] =
    useState<ThumbnailUploadPhase>("reading");
  const [readProgress, setReadProgress] = useState(0);
  // Lock synchronously, including the FileReader stage before the mutation becomes pending.
  const uploadLock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const uploadThumbnail = trpc.exclusiveContent.uploadThumbnail.useMutation();
  const upsert = trpc.exclusiveContent.upsert.useMutation({
    onSuccess: () => {
      toast.success(
        editId ? "限定コンテンツを更新しました" : "限定コンテンツを追加しました"
      );
      refetch();
      setOpen(false);
    },
    onError: (error: { message: string }) => toast.error(error.message),
  });
  const remove = trpc.exclusiveContent.delete.useMutation({
    onSuccess: () => {
      toast.success("削除しました");
      refetch();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  });
  const setAccess = trpc.exclusiveContent.setAccess.useMutation({
    onSuccess: (_, variables) =>
      toast.success(
        variables.approved
          ? "会員に閲覧を許可しました"
          : "会員の閲覧を取り消しました"
      ),
    onError: (error: { message: string }) => toast.error(error.message),
  });
  const busy = uploadPending || upsert.isPending;
  const resetThumbnailSelection = () => {
    setThumbnailFile(null);
    setThumbnailError(null);
    setReadProgress(0);
  };
  const openCreate = () => {
    if (uploadLock.current || upsert.isPending) return;
    setEditId(null);
    setForm(emptyForm);
    setMemberId("none");
    resetThumbnailSelection();
    setOpen(true);
  };
  const openEdit = (content: NonNullable<typeof contents>[number]) => {
    if (uploadLock.current || upsert.isPending) return;
    setEditId(content.id);
    setForm({
      title: content.title,
      description: content.description ?? "",
      videoUrl: content.videoUrl,
      thumbnailUrl: content.thumbnailUrl ?? "",
      accessMode: content.accessMode,
      passcode: "",
      isPublished: content.isPublished,
      sortOrder: content.sortOrder,
    });
    setMemberId("none");
    resetThumbnailSelection();
    setOpen(true);
  };
  const changeOpen = (nextOpen: boolean) => {
    if (uploadLock.current || upsert.isPending) {
      toast.info("画像のアップロードまたは保存が完了するまでお待ちください。");
      return;
    }
    if (!nextOpen) resetThumbnailSelection();
    setOpen(nextOpen);
  };
  const startThumbnailUpload = async (file: File) => {
    if (uploadLock.current || upsert.isPending) return;
    uploadLock.current = true;
    setUploadPending(true);
    setUploadPhase("reading");
    setReadProgress(0);
    setThumbnailError(null);
    setThumbnailFile(file);
    try {
      const result = await uploadExclusiveThumbnail(
        file,
        input => uploadThumbnail.mutateAsync(input),
        phase => {
          if (mounted.current) setUploadPhase(phase);
        },
        percent => {
          if (mounted.current) setReadProgress(percent);
        }
      );
      if (!mounted.current) return;
      // Only the storage API's actual URL is previewed and persisted; never a data/blob URL.
      setForm(current => ({ ...current, thumbnailUrl: result.url }));
      setThumbnailFile(null);
      toast.success(
        "画像をアップロードしました。保存するとサムネイルに反映されます。"
      );
    } catch (error) {
      if (!mounted.current) return;
      const message =
        error instanceof Error
          ? error.message
          : "画像のアップロードに失敗しました。再試行してください。";
      setThumbnailError(message);
      toast.error(message);
      // Do not change the previous thumbnail, save the form, or close the dialog on failure.
    } finally {
      uploadLock.current = false;
      if (mounted.current) setUploadPending(false);
    }
  };
  const removeThumbnail = () => {
    if (uploadLock.current || upsert.isPending) return;
    setForm(current => ({ ...current, thumbnailUrl: "" }));
    resetThumbnailSelection();
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (uploadLock.current || busy || thumbnailError) {
      toast.error(
        "画像のアップロードを完了するか、選択を取り消してから保存してください。"
      );
      return;
    }
    upsert.mutate({
      ...(editId ? { id: editId } : {}),
      title: form.title,
      description: form.description || undefined,
      videoUrl: form.videoUrl,
      thumbnailUrl: form.thumbnailUrl || null,
      accessMode: form.accessMode,
      passcode: form.passcode || undefined,
      isPublished: form.isPublished,
      sortOrder: form.sortOrder,
    });
  };
  const grant = (approved: boolean) => {
    if (!editId || memberId === "none") {
      toast.error("対象会員を選択してください");
      return;
    }
    setAccess.mutate({ contentId: editId, userId: Number(memberId), approved });
  };

  return (
    <AdminLayout>
      <div className="max-w-4xl space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-serif font-semibold">
              限定コンテンツ管理
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              パスコード式または管理者承認式の特典動画を入稿・公開できます。
            </p>
          </div>
          <Button
            size="sm"
            className="min-h-11 w-full rounded-xl sm:w-auto"
            onClick={openCreate}
            disabled={busy}
          >
            <Plus size={15} /> 追加
          </Button>
        </div>
        <div className="space-y-3">
          {(contents ?? []).map(content => (
            <article
              key={content.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-butter-100 text-butter-700">
                  {content.accessMode === "passcode" ? (
                    <KeyRound size={19} />
                  ) : (
                    <ShieldCheck size={19} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-brown-800">
                      {content.title}
                    </h2>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] ${content.isPublished ? "bg-forest-100 text-forest-700" : "bg-stone-100 text-stone-500"}`}
                    >
                      {content.isPublished ? "公開" : "下書き"}
                    </span>
                    <span className="rounded-full bg-butter-100 px-2 py-0.5 text-[10px] text-butter-700">
                      {content.accessMode === "passcode"
                        ? "パスコード式"
                        : "管理者承認式"}
                    </span>
                  </div>
                  {content.description && (
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {content.description}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11 min-w-11 rounded-lg p-0"
                    aria-label={`${content.title}を編集`}
                    onClick={() => openEdit(content)}
                    disabled={busy}
                  >
                    <Pencil size={13} />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="min-h-11 min-w-11 rounded-lg p-0 text-destructive"
                    aria-label={`${content.title}を削除`}
                    disabled={busy || remove.isPending}
                    onClick={() => {
                      if (confirm(`「${content.title}」を削除しますか？`))
                        remove.mutate({ id: content.id });
                    }}
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              </div>
            </article>
          ))}
          {(contents ?? []).length === 0 && (
            <div className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
              限定コンテンツはまだありません
            </div>
          )}
        </div>
      </div>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          className="max-h-[90dvh] max-w-lg overflow-y-auto rounded-2xl"
          showCloseButton={false}
        >
          <DialogHeader>
            <DialogTitle className="font-serif">
              {editId ? "限定コンテンツを編集" : "限定コンテンツを追加"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="mt-2 space-y-4">
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              <div>
                <Label htmlFor="exclusive-title" className="text-xs">
                  タイトル *
                </Label>
                <Input
                  id="exclusive-title"
                  value={form.title}
                  onChange={event =>
                    setForm({ ...form, title: event.target.value })
                  }
                  className="mt-1 h-11 rounded-xl text-sm"
                  required
                />
              </div>
              <div>
                <Label htmlFor="exclusive-description" className="text-xs">
                  説明
                </Label>
                <Textarea
                  id="exclusive-description"
                  value={form.description}
                  onChange={event =>
                    setForm({ ...form, description: event.target.value })
                  }
                  className="mt-1 min-h-20 rounded-xl text-sm"
                />
              </div>
              <div>
                <Label htmlFor="exclusive-video-url" className="text-xs">
                  動画URL *
                </Label>
                <Input
                  id="exclusive-video-url"
                  type="url"
                  value={form.videoUrl}
                  onChange={event =>
                    setForm({ ...form, videoUrl: event.target.value })
                  }
                  placeholder="https://..."
                  className="mt-1 h-11 rounded-xl text-sm"
                  required
                />
              </div>
              <div className="space-y-2" aria-busy={uploadPending}>
                <Label htmlFor="exclusive-thumbnail" className="text-xs">
                  サムネイル画像
                </Label>
                <Input
                  id="exclusive-thumbnail"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  aria-describedby="exclusive-thumbnail-help"
                  className="min-h-11 rounded-xl text-sm file:mr-3 file:min-h-11 file:px-3"
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file && !uploadLock.current && !upsert.isPending)
                      void startThumbnailUpload(file);
                  }}
                />
                <p
                  id="exclusive-thumbnail-help"
                  className="text-[11px] leading-relaxed text-muted-foreground"
                >
                  JPEG・PNG・WebP、5MB以下。アップロードした画像は、保存すると会員サイトのサムネイルに反映されます。
                </p>
                {form.thumbnailUrl && (
                  <img
                    src={form.thumbnailUrl}
                    alt="保存対象のサムネイル画像プレビュー"
                    className="aspect-video w-full rounded-xl border border-border bg-cream-100 object-contain"
                  />
                )}
                {thumbnailFile && (
                  <p className="break-all text-xs text-muted-foreground">
                    選択した画像: {thumbnailFile.name}
                  </p>
                )}
                {uploadPending && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="space-y-1 text-xs text-muted-foreground"
                  >
                    <p>
                      {uploadPhase === "reading"
                        ? `画像を読み込み中… ${readProgress}%`
                        : "画像をアップロード中…"}
                    </p>
                    <progress
                      aria-label="サムネイルアップロードの進行状況"
                      max={100}
                      value={
                        uploadPhase === "reading" ? readProgress : undefined
                      }
                      className="h-2 w-full"
                    />
                  </div>
                )}
                {thumbnailError && (
                  <div
                    role="alert"
                    className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
                  >
                    <p>{thumbnailError}</p>
                    <p>
                      サムネイルは変更されていません。再試行するか、選択を取り消してから保存してください。
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 rounded-xl"
                        disabled={busy || !thumbnailFile}
                        onClick={() => {
                          if (thumbnailFile)
                            void startThumbnailUpload(thumbnailFile);
                        }}
                      >
                        再試行
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 rounded-xl"
                        disabled={busy}
                        onClick={resetThumbnailSelection}
                      >
                        選択を取り消す
                      </Button>
                    </div>
                  </div>
                )}
                {form.thumbnailUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 w-full rounded-xl sm:w-auto"
                    disabled={busy}
                    onClick={removeThumbnail}
                  >
                    <Trash2 size={14} />
                    サムネイルを削除
                  </Button>
                )}
              </div>
              <div>
                <Label htmlFor="exclusive-access-mode" className="text-xs">
                  利用方式 *
                </Label>
                <Select
                  value={form.accessMode}
                  disabled={busy}
                  onValueChange={value =>
                    setForm({
                      ...form,
                      accessMode: value as Form["accessMode"],
                    })
                  }
                >
                  <SelectTrigger
                    id="exclusive-access-mode"
                    className="mt-1 h-11 rounded-xl text-sm"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="passcode">パスコード式</SelectItem>
                    <SelectItem value="admin_approval">管理者承認式</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.accessMode === "passcode" && (
                <div>
                  <Label htmlFor="exclusive-passcode" className="text-xs">
                    パスコード {editId ? "（変更する場合のみ入力）" : "*"}
                  </Label>
                  <Input
                    id="exclusive-passcode"
                    type="password"
                    minLength={8}
                    value={form.passcode}
                    onChange={event =>
                      setForm({ ...form, passcode: event.target.value })
                    }
                    placeholder="8文字以上"
                    className="mt-1 h-11 rounded-xl text-sm"
                    required={!editId}
                  />
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    パスコードは復元できない形式で保存されます。パスコードを変更すると、閲覧者は新しいパスコードを再入力する必要があります。
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="exclusive-sort-order" className="text-xs">
                    表示順
                  </Label>
                  <Input
                    id="exclusive-sort-order"
                    type="number"
                    min={0}
                    value={form.sortOrder}
                    onChange={event =>
                      setForm({
                        ...form,
                        sortOrder: Number(event.target.value),
                      })
                    }
                    className="mt-1 h-11 rounded-xl text-sm"
                  />
                </div>
                <div className="flex items-end justify-between rounded-xl bg-cream-100 px-3 py-2">
                  <Label htmlFor="exclusive-published" className="text-xs">
                    公開する
                  </Label>
                  <Switch
                    id="exclusive-published"
                    checked={form.isPublished}
                    disabled={busy}
                    onCheckedChange={checked =>
                      setForm({ ...form, isPublished: checked })
                    }
                  />
                </div>
              </div>
            </fieldset>
            <div className="flex gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 rounded-xl"
                disabled={busy}
                onClick={() => changeOpen(false)}
              >
                キャンセル
              </Button>
              <Button
                type="submit"
                className="min-h-11 flex-1 rounded-xl"
                disabled={busy || !!thumbnailError}
              >
                {uploadPending
                  ? "画像アップロード中…"
                  : upsert.isPending
                    ? "保存中…"
                    : editId
                      ? "更新"
                      : "追加"}
              </Button>
            </div>
          </form>
          {editId && form.accessMode === "admin_approval" && (
            <section className="mt-5 border-t border-border pt-5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-brown-800">
                <UserCheck size={15} />
                会員ごとの閲覧承認
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                会員を選択して、閲覧を許可または取り消しできます。
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Select
                  value={memberId}
                  onValueChange={setMemberId}
                  disabled={busy || setAccess.isPending}
                >
                  <SelectTrigger
                    className="min-h-11 flex-1 rounded-xl text-sm"
                    aria-label="閲覧承認の対象会員"
                  >
                    <SelectValue placeholder="会員を選択" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">会員を選択してください</SelectItem>
                    {(users ?? [])
                      .filter(user => user.role === "user")
                      .map(user => (
                        <SelectItem key={user.id} value={String(user.id)}>
                          {user.name ?? "未設定"}（
                          {user.email ?? "メール未設定"}）
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-11 flex-1 rounded-xl"
                    onClick={() => grant(true)}
                    disabled={busy || setAccess.isPending}
                  >
                    許可
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 flex-1 rounded-xl"
                    onClick={() => grant(false)}
                    disabled={busy || setAccess.isPending}
                  >
                    <UserMinus size={13} />
                    取消
                  </Button>
                </div>
              </div>
            </section>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
