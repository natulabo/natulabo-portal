import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2, Palette } from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_USAGE_COLOR_BANDS,
  getContrastTextColor,
  getUsageBandRange,
  usageColorBandsSchema,
  type UsageColorBand,
} from "@shared/usageColors";

export function UsageBandBadge({ band }: { band: UsageColorBand }) {
  return (
    <span
      className="inline-block rounded-full px-2.5 py-1 text-[11px] font-semibold"
      style={{
        backgroundColor: band.color,
        color: getContrastTextColor(band.color),
      }}
    >
      {band.label}
    </span>
  );
}

export default function UsageColorSettings() {
  const utils = trpc.useUtils();
  const query = trpc.usageColor.settings.useQuery();
  const [bands, setBands] = useState<UsageColorBand[]>([]);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (query.data && !dirty)
      setBands(query.data.bands.map(band => ({ ...band })));
  }, [query.data, dirty]);
  const save = trpc.usageColor.save.useMutation({
    onSuccess: async () => {
      await utils.usageColor.settings.invalidate();
      setDirty(false);
      toast.success("色分けの基準を保存しました");
    },
    onError: error => toast.error(error.message),
  });
  const change = (index: number, patch: Partial<UsageColorBand>) => {
    setDirty(true);
    setBands(current =>
      current.map((band, i) => (i === index ? { ...band, ...patch } : band))
    );
  };
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <Palette size={16} className="text-forest-600" />
        <h3 className="text-sm font-semibold">色分けの基準</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        選択した月の合計滞在時間（分）で会員を色分けします。閲覧回数はページを開いた回数です。色分けの判定には閲覧回数ではなく滞在時間を使います。権限や会員種別は変更しません。
      </p>
      {query.isLoading && <p className="mt-3 text-xs">設定を読み込み中…</p>}
      {query.isError && (
        <div className="mt-3 text-sm text-destructive">
          色設定を読み込めませんでした。
          <Button size="sm" variant="outline" onClick={() => query.refetch()}>
            再試行
          </Button>
        </div>
      )}
      {query.data && (
        <>
          <div
            className="mt-3 flex flex-wrap gap-3"
            aria-label="保存済みの色分け基準"
          >
            {query.data.bands.map((band, index) => (
              <div key={index} className="flex flex-col gap-1">
                <UsageBandBadge band={band} />
                <span className="text-[11px] text-muted-foreground">
                  {getUsageBandRange(index, query.data.bands)}
                </span>
              </div>
            ))}
          </div>
          <details className="mt-4 border-t border-border pt-3">
            <summary className="cursor-pointer text-sm font-medium text-forest-700">
              色・時間基準を変更する
            </summary>
            <p className="mt-2 text-xs text-muted-foreground">
              最初は0分、以降は小さい順に設定してください。2〜10区分まで追加できます。「保存」後に一覧へ反映します。
            </p>
            <fieldset disabled={save.isPending} className="mt-3 space-y-3">
              {bands.map((band, index) => (
                <div
                  key={index}
                  className="grid grid-cols-2 gap-2 rounded-xl bg-cream-50 p-3 sm:grid-cols-[1fr_120px_180px_36px]"
                >
                  <label className="col-span-2 text-xs sm:col-span-1">
                    区分名
                    <Input
                      aria-label={`区分${index + 1}の名前`}
                      className="mt-1"
                      value={band.label}
                      maxLength={40}
                      onChange={event =>
                        change(index, { label: event.target.value })
                      }
                    />
                  </label>
                  <label className="text-xs">
                    この時間以上（分）
                    <Input
                      aria-label={`区分${index + 1}の基準分`}
                      className="mt-1"
                      type="number"
                      min={0}
                      max={525600}
                      step={1}
                      value={band.minMinutes}
                      disabled={index === 0}
                      onChange={event =>
                        change(index, {
                          minMinutes: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                  <label className="text-xs">
                    表示色
                    <div className="mt-1 flex gap-2">
                      <input
                        aria-label={`区分${index + 1}の色を選択`}
                        type="color"
                        value={
                          /^#[0-9a-fA-F]{6}$/.test(band.color)
                            ? band.color
                            : "#E6E6E6"
                        }
                        onChange={event =>
                          change(index, { color: event.target.value })
                        }
                        className="h-10 w-10 shrink-0 rounded border border-border bg-white p-1"
                      />
                      <Input
                        aria-label={`区分${index + 1}のカラーコード`}
                        value={band.color}
                        maxLength={7}
                        onChange={event =>
                          change(index, { color: event.target.value })
                        }
                        className="min-w-0"
                      />
                    </div>
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`区分${index + 1}を削除`}
                    disabled={index === 0 || bands.length <= 2}
                    className="self-end"
                    onClick={() => {
                      setDirty(true);
                      setBands(current =>
                        current.filter((_, i) => i !== index)
                      );
                    }}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={bands.length >= 10}
                  onClick={() => {
                    setDirty(true);
                    setBands(current => [
                      ...current,
                      {
                        label: "新しい区分",
                        minMinutes: (current.at(-1)?.minMinutes ?? 0) + 30,
                        color: "#F0DDF5",
                      },
                    ]);
                  }}
                >
                  <Plus size={14} className="mr-1" />
                  区分を追加
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDirty(true);
                    setBands(
                      DEFAULT_USAGE_COLOR_BANDS.map(band => ({ ...band }))
                    );
                  }}
                >
                  初期基準に戻す
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!dirty}
                  onClick={() => {
                    const parsed = usageColorBandsSchema.safeParse(bands);
                    if (!parsed.success) {
                      toast.error(
                        parsed.error.issues[0]?.message ??
                          "基準を確認してください"
                      );
                      return;
                    }
                    save.mutate({ bands: parsed.data });
                  }}
                >
                  {save.isPending ? "保存中…" : "基準を保存"}
                </Button>
              </div>
              {dirty && (
                <p className="text-xs text-amber-700">
                  未保存の変更があります。一覧の色はまだ変更されていません。
                </p>
              )}
            </fieldset>
          </details>
        </>
      )}
    </section>
  );
}
