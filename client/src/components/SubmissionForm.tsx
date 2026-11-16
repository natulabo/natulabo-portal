import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  CheckCircle2,
  Clock3,
  ImagePlus,
  Loader2,
  Send,
  XCircle,
} from "lucide-react";
import { useId, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { toast } from "sonner";

const categories = {
  testimonial: ["健康", "美容", "メンタル", "家族", "その他"],
  recipe: ["アロマ", "スキンケア", "ボディケア", "クリーニング", "その他"],
};
const statusLabels = {
  pending: "承認待ち（未公開）",
  approved: "承認済み・掲載中",
  rejected: "見送り（未公開）",
};
const initialForm = (kind: "testimonial" | "recipe") => ({
  title: "",
  category: categories[kind][0],
  authorName: "",
  authorLabel: "",
  content: "",
  oilsUsed: "",
  ingredients: "",
  steps: "",
  tips: "",
  imageUrl: "",
  rightsConsent: false,
  privacyConsent: false,
});
const lines = (value: string) =>
  value
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

/** Member-only submissions; never expose a pending post in the published content list. */
export default function SubmissionForm({
  kind,
}: {
  kind: "testimonial" | "recipe";
}) {
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => initialForm(kind));
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const prefix = useId();
  const utils = trpc.useUtils();
  const mine = trpc.submission.mine.useQuery(
    { kind },
    {
      enabled: isAuthenticated,
      refetchInterval: 30000,
      refetchOnWindowFocus: true,
    }
  );
  const label = kind === "testimonial" ? "体験談" : "レシピ";
  const upload = trpc.submission.uploadImage.useMutation();
  const submit = trpc.submission.submit.useMutation({
    onSuccess: async () => {
      setOpen(false);
      setForm(initialForm(kind));
      setError("");
      toast.success(
        "掲載申請を受け付けました。承認後に会員ページへ掲載されます。"
      );
      await Promise.all([
        utils.submission.mine.invalidate(),
        utils.submission.pendingCount.invalidate(),
        utils.submission.adminList.invalidate(),
        utils.submission.published.invalidate(),
      ]);
    },
    onError: e => {
      setError(e.message);
      toast.error(e.message);
    },
  });
  const busy = reading || upload.isPending || submit.isPending;
  const update = (
    name: keyof ReturnType<typeof initialForm>,
    value: string | boolean
  ) => setForm(current => ({ ...current, [name]: value }));

  async function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      !/\.(jpe?g|png|webp)$/i.test(file.name)
    ) {
      setError(
        "JPEG・PNG・WebP形式の写真を選択してください（SVGは利用できません）。"
      );
      return;
    }
    if (
      file.size <= 0 ||
      file.size > 5 * 1024 * 1024 ||
      file.name.length > 150
    ) {
      setError("写真は5MB以下、ファイル名は150文字以内にしてください。");
      return;
    }
    setReading(true);
    try {
      const encoded = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result.split(",")[1])
            : reject(new Error("写真を読み込めませんでした"));
        reader.onerror = () => reject(new Error("写真を読み込めませんでした"));
        reader.onabort = () =>
          reject(new Error("写真の読み込みを中止しました"));
        reader.readAsDataURL(file);
      });
      const result = await upload.mutateAsync({
        filename: file.name,
        base64: encoded,
        mimeType: file.type as "image/jpeg" | "image/png" | "image/webp",
      });
      setForm(current => ({ ...current, imageUrl: result.url }));
      toast.success("写真をアップロードしました");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "写真をアップロードできませんでした"
      );
    } finally {
      setReading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!form.rightsConsent || !form.privacyConsent) {
      setError(
        "文章・写真の使用許可と、掲載情報の公開への同意を確認してください。"
      );
      return;
    }
    const ingredients = lines(form.ingredients);
    const steps = lines(form.steps);
    if (
      kind === "recipe" &&
      (!ingredients.length ||
        !steps.length ||
        ingredients.length > 40 ||
        steps.length > 30 ||
        ingredients.some(line => line.length > 200) ||
        steps.some(line => line.length > 500))
    ) {
      setError(
        "材料は1〜40行（1行200文字以内）、作り方は1〜30行（1行500文字以内）で入力してください。"
      );
      return;
    }
    submit.mutate({
      kind,
      title: form.title,
      category: form.category,
      authorName: form.authorName,
      authorLabel: form.authorLabel || undefined,
      content: form.content,
      oilsUsed: form.oilsUsed || undefined,
      ...(kind === "recipe"
        ? { ingredients, steps, tips: form.tips || undefined }
        : {}),
      imageUrl: form.imageUrl || undefined,
      rightsConsent: true,
      privacyConsent: true,
    });
  }

  if (!isAuthenticated) return null;
  return (
    <section
      className="mb-7 rounded-2xl border border-cream-300 bg-cream-50 p-4 text-brown-700"
      aria-label={`${label}の掲載申請`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold">
            あなたの{label}をシェアしませんか？
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-brown-500">
            申請内容はまだ公開されません。管理者の承認後に、会員ページへ掲載されます。写真なしでも申請できます。
          </p>
        </div>
        <Button
          className="shrink-0 gap-2 rounded-xl"
          onClick={() => {
            setError("");
            setOpen(true);
          }}
        >
          <Send size={15} />
          掲載を申請する
        </Button>
      </div>
      <details className="mt-4 border-t border-cream-300 pt-3">
        <summary className="cursor-pointer text-xs font-medium">
          自分の申請状況{mine.data?.length ? `（${mine.data.length}件）` : ""}
        </summary>
        <div className="mt-3 space-y-2" aria-live="polite">
          {mine.isLoading && <p className="text-xs">申請状況を読み込み中…</p>}
          {mine.isError && (
            <div className="text-xs text-destructive">
              申請状況を読み込めませんでした。
              <button className="ml-2 underline" onClick={() => mine.refetch()}>
                再試行
              </button>
            </div>
          )}
          {!mine.isLoading && !mine.isError && !mine.data?.length && (
            <p className="text-xs text-brown-500">まだ申請はありません。</p>
          )}
          {mine.data?.map(item => (
            <div
              key={item.id}
              className="rounded-xl border border-cream-300 bg-card p-3 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 break-words font-medium">{item.title}</p>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 ${item.status === "approved" ? "text-emerald-700" : item.status === "rejected" ? "text-brown-600" : "text-amber-700"}`}
                >
                  {item.status === "approved" ? (
                    <CheckCircle2 size={13} />
                  ) : item.status === "rejected" ? (
                    <XCircle size={13} />
                  ) : (
                    <Clock3 size={13} />
                  )}
                  {statusLabels[item.status]}
                </span>
              </div>
              <p className="mt-1 text-brown-500">
                申請日：{new Date(item.createdAt).toLocaleDateString("ja-JP")}
              </p>
              {item.reviewNote && (
                <p className="mt-2 whitespace-pre-wrap break-words text-brown-600">
                  管理者から：{item.reviewNote}
                </p>
              )}
              {item.status === "rejected" && (
                <p className="mt-2 text-brown-500">
                  内容を見直して、新しく申請できます。
                </p>
              )}
            </div>
          ))}
        </div>
      </details>
      <Dialog
        open={open}
        onOpenChange={next => {
          if (!busy) setOpen(next);
        }}
      >
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle>{label}の掲載申請</DialogTitle>
            <DialogDescription>
              この内容は管理者だけが確認します。承認されるまでは会員ページには表示されません。
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <fieldset disabled={busy} className="space-y-4 disabled:opacity-70">
              <div className="space-y-1.5">
                <Label htmlFor={`${prefix}-title`}>
                  タイトル（必須・200文字まで）
                </Label>
                <Input
                  id={`${prefix}-title`}
                  maxLength={200}
                  required
                  value={form.title}
                  onChange={e => update("title", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${prefix}-category`}>カテゴリ（必須）</Label>
                <Select
                  value={form.category}
                  onValueChange={value => update("category", value)}
                >
                  <SelectTrigger id={`${prefix}-category`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories[kind].map(category => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`${prefix}-author`}>
                    掲載名（必須・100文字まで）
                  </Label>
                  <Input
                    id={`${prefix}-author`}
                    maxLength={100}
                    required
                    value={form.authorName}
                    onChange={e => update("authorName", e.target.value)}
                    placeholder="ニックネームでも構いません"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${prefix}-label`}>
                    プロフィール表記（任意）
                  </Label>
                  <Input
                    id={`${prefix}-label`}
                    maxLength={100}
                    value={form.authorLabel}
                    onChange={e => update("authorLabel", e.target.value)}
                    placeholder="愛用歴3年など・100文字まで"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${prefix}-content`}>
                  {kind === "testimonial" ? "体験談本文" : "レシピの説明"}
                  （必須）
                </Label>
                <Textarea
                  id={`${prefix}-content`}
                  rows={6}
                  maxLength={8000}
                  required
                  value={form.content}
                  onChange={e => update("content", e.target.value)}
                />
                <p className="text-right text-xs text-muted-foreground">
                  {form.content.length} / 8,000文字
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${prefix}-oils`}>
                  使用したオイル（任意・1,000文字まで）
                </Label>
                <Input
                  id={`${prefix}-oils`}
                  maxLength={1000}
                  value={form.oilsUsed}
                  onChange={e => update("oilsUsed", e.target.value)}
                  placeholder="ラベンダー,レモン（カンマ区切り）"
                />
              </div>
              {kind === "recipe" && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${prefix}-ingredients`}>
                      材料（必須・1行に1つ）
                    </Label>
                    <Textarea
                      id={`${prefix}-ingredients`}
                      rows={5}
                      maxLength={8040}
                      required
                      value={form.ingredients}
                      onChange={e => update("ingredients", e.target.value)}
                      placeholder={"ラベンダー 3滴\n精製水 50ml"}
                    />
                    <p className="text-xs text-muted-foreground">
                      40行まで・1行200文字まで。分量も記載してください。
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${prefix}-steps`}>
                      作り方（必須・1行に1手順）
                    </Label>
                    <Textarea
                      id={`${prefix}-steps`}
                      rows={5}
                      maxLength={15030}
                      required
                      value={form.steps}
                      onChange={e => update("steps", e.target.value)}
                      placeholder={"材料を容器に入れる\nよく混ぜる"}
                    />
                    <p className="text-xs text-muted-foreground">
                      30行まで・1行500文字まで。
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${prefix}-tips`}>
                      コツ・使用上の注意（任意・2,000文字まで）
                    </Label>
                    <Textarea
                      id={`${prefix}-tips`}
                      rows={3}
                      maxLength={2000}
                      value={form.tips}
                      onChange={e => update("tips", e.target.value)}
                    />
                  </div>
                </>
              )}
              <div className="space-y-2">
                <Label htmlFor={`${prefix}-photo`}>写真（任意）</Label>
                <input
                  ref={fileRef}
                  id={`${prefix}-photo`}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleImage}
                  className="block w-full max-w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-cream-100 file:px-3 file:py-2 file:text-brown-700"
                />
                {form.imageUrl ? (
                  <figure className="max-w-48">
                    <img
                      src={form.imageUrl}
                      alt="申請する写真のプレビュー"
                      className={`w-full rounded-xl object-cover ${kind === "testimonial" ? "aspect-square" : "aspect-[4/3]"}`}
                    />
                    <figcaption className="mt-1 text-xs text-muted-foreground">
                      {kind === "testimonial"
                        ? "掲載時は中央を正方形に表示します。"
                        : "申請する写真のプレビュー"}
                    </figcaption>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => update("imageUrl", "")}
                    >
                      写真を外す
                    </Button>
                  </figure>
                ) : (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <ImagePlus size={14} />
                    写真がなくても申請できます。
                  </p>
                )}
                <p className="text-xs leading-relaxed text-muted-foreground">
                  JPEG・PNG・WebP / 5MB以下。
                  {kind === "testimonial" &&
                    "一覧では中央を正方形に切り取って表示します。"}
                  写真に写る方の許可を取り、住所や連絡先などが写っていないか確認してください。
                </p>
              </div>
              <div className="space-y-3 rounded-xl bg-cream-50 p-3 text-xs leading-relaxed">
                <p className="font-medium">
                  掲載名・プロフィール・本文・写真は、承認後に会員へ公開されます。メールアドレスは掲載しません。不要な個人情報は入力しないでください。
                </p>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    required
                    checked={form.rightsConsent}
                    onChange={e => update("rightsConsent", e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span>
                    文章・写真を使用する権利と、写っている方の許可があり、NatuLabo会員ページへの掲載に同意します。
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    required
                    checked={form.privacyConsent}
                    onChange={e => update("privacyConsent", e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span>
                    掲載名・プロフィール・投稿内容・写真に含まれる情報が、承認後に会員へ公開されることに同意します。
                  </span>
                </label>
              </div>
            </fieldset>
            {error && (
              <p
                role="alert"
                className="whitespace-pre-wrap break-words rounded-xl bg-red-50 p-3 text-xs text-red-700"
              >
                {error}
              </p>
            )}
            {reading || upload.isPending ? (
              <p role="status" className="flex items-center gap-2 text-xs">
                <Loader2 size={14} className="animate-spin" />
                写真をアップロード中…
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                キャンセル
              </Button>
              <Button
                type="submit"
                disabled={busy || !form.rightsConsent || !form.privacyConsent}
                className="gap-2"
              >
                {submit.isPending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    申請中…
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    この内容で申請する
                  </>
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
