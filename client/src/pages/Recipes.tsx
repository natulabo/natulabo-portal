import MemberLayout from "@/components/MemberLayout";
import SubmissionForm from "@/components/SubmissionForm";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { usePageView } from "@/hooks/usePageView";
import { doterraSources } from "@/lib/doterraAssets";
import { tone, type ToneName } from "@/lib/categoryTheme";
import {
  ArrowLeft,
  Search,
  X,
  Leaf,
  Droplets,
  Home,
  Sparkles,
  Wind,
} from "lucide-react";
import { useState } from "react";
import { useLocation, useRoute } from "wouter";

/* ── Types ─────────────────────────────────────────────────────────────── */
interface Recipe {
  id: number;
  category: string;
  title: string;
  titleEn: string;
  tagline: string;
  description: string;
  ingredients: string[];
  steps: string[];
  tips?: string;
  oilColor: string;
  imageUrl?: string;
  authorName?: string;
  authorLabel?: string;
  oilsUsed?: string;
}

/* ── Sample data ────────────────────────────────────────────────────────── */
const recipes: Recipe[] = [
  {
    id: 1,
    category: "アロマ",
    title: "リラックス ルームスプレー",
    titleEn: "Relax Room Spray",
    tagline: "就寝前の空間づくりに",
    description:
      "ラベンダーとフランキンセンスの穏やかな香りが、心と空間をリセットしてくれます。枕元やリビングに一吹きするだけで、深いリラックスタイムへ。",
    ingredients: [
      "ラベンダー 5滴",
      "フランキンセンス 3滴",
      "精製水 50ml",
      "無水エタノール 5ml",
    ],
    steps: [
      "スプレーボトルに無水エタノールを入れる",
      "エッセンシャルオイルを加えてよく混ぜる",
      "精製水を加えてさらに混ぜる",
      "使用前に毎回よく振ってから使用する",
    ],
    tips: "就寝30分前に枕元や寝室にスプレーするのがおすすめです。",
    oilColor: "oklch(0.780 0.080 290)",
  },
  {
    id: 2,
    category: "スキンケア",
    title: "モイスチャー フェイスオイル",
    titleEn: "Moisture Face Oil",
    tagline: "乾燥が気になる肌に",
    description:
      "フランキンセンスの細胞再生力とラベンダーの鎮静効果を組み合わせた、贅沢な保湿フェイスオイル。朝のスキンケアの仕上げや、夜のナイトケアとして。",
    ingredients: [
      "フランキンセンス 2滴",
      "ラベンダー 2滴",
      "ホホバオイル 10ml",
    ],
    steps: [
      "ロールオンボトルにホホバオイルを入れる",
      "エッセンシャルオイルを加える",
      "よく振り混ぜて完成",
      "洗顔後、化粧水の後に数滴なじませる",
    ],
    tips: "パッチテストを行ってから使用してください。妊娠中の方はご注意ください。",
    oilColor: "oklch(0.820 0.060 80)",
  },
  {
    id: 3,
    category: "クリーニング",
    title: "マルチパーパス クリーナー",
    titleEn: "Multipurpose Cleaner",
    tagline: "家中を安心・安全に",
    description:
      "レモンの洗浄力とオンガードの除菌力を組み合わせた、家族みんなが安心して使えるナチュラルクリーナー。キッチンから洗面台まで幅広く活躍します。",
    ingredients: [
      "レモン 10滴",
      "オンガード 5滴",
      "白酢 100ml",
      "精製水 100ml",
    ],
    steps: [
      "スプレーボトルに白酢と精製水を入れる",
      "エッセンシャルオイルを加える",
      "よく振り混ぜて完成",
      "使用前に毎回よく振ってから使用する",
    ],
    tips: "大理石や天然石には使用しないでください。",
    oilColor: "oklch(0.820 0.100 105)",
  },
  {
    id: 4,
    category: "アロマ",
    title: "集中力アップ ディフューザーブレンド",
    titleEn: "Focus Diffuser Blend",
    tagline: "仕事・勉強のお供に",
    description:
      "ペパーミントのクリアな刺激とローズマリーの活性化作用、レモンの爽やかさが脳をシャキッとさせます。テレワークや勉強タイムに最適なブレンドです。",
    ingredients: ["ペパーミント 3滴", "ローズマリー 2滴", "レモン 2滴"],
    steps: [
      "ディフューザーに水を規定量入れる",
      "エッセンシャルオイルを合計7滴加える",
      "スイッチを入れて30〜60分拡散させる",
    ],
    tips: "就寝前の使用は避けてください。乳幼児のいる部屋での使用は控えめに。",
    oilColor: "oklch(0.780 0.100 160)",
  },
  {
    id: 5,
    category: "ボディケア",
    title: "リフレッシュ バスソルト",
    titleEn: "Refresh Bath Salt",
    tagline: "疲れた体を癒すバスタイムに",
    description:
      "ユーカリとペパーミントの爽快な香りが、一日の疲れをすっきりと洗い流してくれます。重曹が肌をなめらかに整え、ミネラル豊富な天然塩が体を芯から温めます。",
    ingredients: [
      "ユーカリ 5滴",
      "ペパーミント 3滴",
      "天然塩（粗塩） 200g",
      "重曹 50g",
    ],
    steps: [
      "天然塩と重曹をボウルでよく混ぜる",
      "エッセンシャルオイルを加えてさらに混ぜる",
      "密閉容器に入れて保存する",
      "入浴時に大さじ2〜3杯をお湯に溶かす",
    ],
    tips: "肌が敏感な方は少量から試してください。妊娠中の方はペパーミントの使用量を減らしてください。",
    oilColor: "oklch(0.780 0.080 200)",
  },
  {
    id: 6,
    category: "スキンケア",
    title: "ナチュラル リップバーム",
    titleEn: "Natural Lip Balm",
    tagline: "乾燥した唇に潤いを",
    description:
      "ミツロウのコーティング力とホホバオイルの保湿力が唇をしっかり守ります。ラベンダーとミルラの組み合わせが唇の荒れを整え、自然なツヤを与えます。",
    ingredients: [
      "ラベンダー 2滴",
      "ミルラ 1滴",
      "ミツロウ 5g",
      "ホホバオイル 10ml",
    ],
    steps: [
      "ミツロウをホホバオイルと一緒に湯煎で溶かす",
      "火から外して少し冷ましてからエッセンシャルオイルを加える",
      "リップバームの容器に素早く流し込む",
      "完全に固まるまで（約30分）触れずに待つ",
    ],
    tips: "夏場は冷蔵庫で保管するとよいでしょう。",
    oilColor: "oklch(0.820 0.060 30)",
  },
  {
    id: 7,
    category: "ボディケア",
    title: "マッサージ ボディオイル",
    titleEn: "Massage Body Oil",
    tagline: "全身のコリと疲れに",
    description:
      "ディープブルーのクールな感触とラベンダーの鎮静効果が、筋肉の緊張をほぐします。入浴後のマッサージに使うことで、翌朝の体の軽さを実感できます。",
    ingredients: [
      "ディープブルー 3滴",
      "ラベンダー 3滴",
      "フランキンセンス 2滴",
      "スイートアーモンドオイル 20ml",
    ],
    steps: [
      "ボトルにスイートアーモンドオイルを入れる",
      "エッセンシャルオイルを加えてよく混ぜる",
      "入浴後、適量を手に取り気になる部位をマッサージする",
    ],
    tips: "傷や炎症のある部位には使用しないでください。",
    oilColor: "oklch(0.650 0.100 230)",
  },
  {
    id: 8,
    category: "クリーニング",
    title: "フレッシュ ランドリースプレー",
    titleEn: "Fresh Laundry Spray",
    tagline: "衣類・布製品のリフレッシュに",
    description:
      "レモングラスとラベンダーの爽やかな香りで、衣類や布製品をリフレッシュ。洗濯後のシワ伸ばしにも使えます。クローゼットや引き出しにひと吹きするだけで香りが持続します。",
    ingredients: [
      "レモングラス 5滴",
      "ラベンダー 5滴",
      "精製水 100ml",
      "ウォッカまたは無水エタノール 10ml",
    ],
    steps: [
      "スプレーボトルにウォッカ（または無水エタノール）を入れる",
      "エッセンシャルオイルを加えてよく混ぜる",
      "精製水を加えてさらに混ぜる",
      "衣類から20〜30cm離してスプレーする",
    ],
    oilColor: "oklch(0.820 0.080 130)",
  },
];

/* ── Category config ────────────────────────────────────────────────────── */
const categories = [
  { label: "すべて", icon: Sparkles },
  { label: "アロマ", icon: Wind },
  { label: "スキンケア", icon: Droplets },
  { label: "ボディケア", icon: Leaf },
  { label: "クリーニング", icon: Home },
  { label: "その他", icon: Sparkles },
];

// カテゴリごとの見た目。写真をやめてパステルとアイコンで区別する。
const recipeTone: Record<string, ToneName> = {
  アロマ: "lilac",
  スキンケア: "blossom",
  クリーニング: "aqua",
  ボディケア: "mint",
  その他: "butter",
};

/* ── Recipe Card ────────────────────────────────────────────────────────── */
function RecipeCard({
  recipe,
  onClick,
}: {
  recipe: Recipe;
  onClick: () => void;
}) {
  const t = tone(recipeTone[recipe.category]);
  return (
    <button
      onClick={onClick}
      className="w-full text-left rounded-2xl overflow-hidden transition-all duration-300 group"
      style={{
        background: "white",
        border: "1px solid var(--cream-300)",
        boxShadow: "0 2px 8px oklch(0.200 0.030 60 / 0.04)",
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLButtonElement).style.boxShadow =
          "0 8px 24px oklch(0.200 0.030 60 / 0.10)";
        (e.currentTarget as HTMLButtonElement).style.transform =
          "translateY(-2px)";
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLButtonElement).style.boxShadow =
          "0 2px 8px oklch(0.200 0.030 60 / 0.04)";
        (e.currentTarget as HTMLButtonElement).style.transform =
          "translateY(0)";
      }}
    >
      <div className="relative h-48 overflow-hidden">
        <div aria-hidden="true" className={`absolute inset-0 ${t.surface}`}>
          <span
            className={`soft-blob -right-6 -top-8 h-36 w-36 ${t.dot} opacity-30`}
          />
          <span
            className={`soft-blob -left-8 bottom-0 h-28 w-28 ${t.dot} opacity-20`}
          />
        </div>
        {recipe.imageUrl && (
          <img
            src={recipe.imageUrl}
            alt={`${recipe.title}の写真`}
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <span
          className={`absolute bottom-3 left-4 rounded-pill bg-card px-3 py-1 font-display shadow-soft ${t.ink}`}
          style={{ fontSize: "0.58rem", letterSpacing: "0.14em" }}
        >
          {recipe.category}
        </span>
      </div>
      <div className="p-5">
        {/* Title */}
        <h3
          style={{
            fontFamily: "var(--font-serif)",
            fontSize: "1rem",
            fontWeight: 400,
            letterSpacing: "0.04em",
            color: "var(--brown-800)",
            lineHeight: 1.4,
            marginBottom: "0.3rem",
          }}
        >
          {recipe.title}
        </h3>
        <p
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "0.6rem",
            letterSpacing: "0.15em",
            color: "var(--gold-500)",
            marginBottom: "0.75rem",
          }}
        >
          {recipe.titleEn}
        </p>

        {/* Tagline */}
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: "0.78rem",
            fontWeight: 300,
            color: "var(--brown-500)",
            letterSpacing: "0.04em",
            lineHeight: 1.6,
          }}
        >
          {recipe.tagline}
        </p>

        {recipe.authorName && (
          <p className="mt-2 break-words text-xs text-brown-500">
            掲載名：{recipe.authorName}
          </p>
        )}
        {/* Ingredient count */}
        <div
          className="flex items-center gap-1.5 mt-4 pt-4"
          style={{ borderTop: "1px solid var(--cream-200)" }}
        >
          <Droplets size={12} style={{ color: "var(--forest-400)" }} />
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.72rem",
              fontWeight: 300,
              color: "var(--brown-400)",
              letterSpacing: "0.04em",
            }}
          >
            材料 {recipe.ingredients.length}種類
          </span>
          <span
            className="ml-auto"
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "0.58rem",
              letterSpacing: "0.15em",
              color: "var(--gold-500)",
              textTransform: "uppercase",
            }}
          >
            詳しく見る →
          </span>
        </div>
      </div>
    </button>
  );
}

/* ── Recipe detail page ─────────────────────────────────────────────────── */
function RecipeDetailPage({
  recipe,
  onBack,
}: {
  recipe: Recipe;
  onBack: () => void;
}) {
  const t = tone(recipeTone[recipe.category]);
  return (
    <MemberLayout>
      <div className="container max-w-2xl py-8 lg:py-10">
        <button
          onClick={onBack}
          className="mb-5 inline-flex items-center gap-2 rounded-full px-3 py-2 transition-colors hover:bg-[var(--cream-100)]"
          style={{
            color: "var(--brown-600)",
            fontSize: "0.76rem",
            letterSpacing: "0.04em",
          }}
        >
          <ArrowLeft size={15} /> レシピ一覧へ戻る
        </button>
        <article
          className="overflow-hidden rounded-3xl shadow-sm"
          style={{ background: "var(--cream-50)" }}
        >
          <div className="relative h-48 overflow-hidden rounded-t-3xl sm:rounded-t-2xl">
            <div aria-hidden="true" className={`absolute inset-0 ${t.surface}`}>
              <span
                className={`soft-blob natu-float -right-8 -top-10 h-44 w-44 ${t.dot} opacity-30`}
              />
              <span
                className={`soft-blob -left-10 bottom-0 h-32 w-32 ${t.dot} opacity-20`}
              />
            </div>
            {recipe.imageUrl && (
              <img
                src={recipe.imageUrl}
                alt={`${recipe.title}の写真`}
                className="absolute inset-0 h-full w-full object-cover"
              />
            )}
            <span
              className={`absolute bottom-4 left-5 rounded-pill bg-card px-3 py-1 font-display shadow-soft ${t.ink}`}
              style={{ fontSize: "0.58rem", letterSpacing: "0.14em" }}
            >
              {recipe.category}
            </span>
          </div>

          <div className="p-6 space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  style={{
                    fontFamily: "var(--font-serif)",
                    fontSize: "1.2rem",
                    fontWeight: 400,
                    letterSpacing: "0.04em",
                    color: "var(--brown-800)",
                    lineHeight: 1.4,
                  }}
                >
                  {recipe.title}
                </h2>
                <p
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "0.6rem",
                    letterSpacing: "0.2em",
                    color: "var(--gold-500)",
                    marginTop: "0.25rem",
                  }}
                >
                  {recipe.titleEn}
                </p>
              </div>
              <button
                onClick={onBack}
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors"
                style={{ background: "var(--cream-200)" }}
              >
                <X size={14} style={{ color: "var(--brown-500)" }} />
              </button>
            </div>

            {/* Description */}
            <p
              className="whitespace-pre-wrap break-words"
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.85rem",
                fontWeight: 300,
                color: "var(--brown-600)",
                lineHeight: 1.9,
                letterSpacing: "0.04em",
              }}
            >
              {recipe.description}
            </p>

            {recipe.authorName && (
              <p className="break-words text-xs text-brown-500">
                掲載名：{recipe.authorName}
                {recipe.authorLabel && `（${recipe.authorLabel}）`}
              </p>
            )}
            {recipe.oilsUsed && (
              <p className="whitespace-pre-wrap break-words text-xs text-brown-500">
                使用したオイル：{recipe.oilsUsed}
              </p>
            )}
            {/* Ingredients */}
            <div
              className="rounded-xl p-4"
              style={{
                background: "white",
                border: "1px solid var(--cream-300)",
              }}
            >
              <p
                className="mb-3"
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "0.6rem",
                  letterSpacing: "0.25em",
                  textTransform: "uppercase",
                  color: "var(--gold-500)",
                }}
              >
                Ingredients — 材料
              </p>
              <ul className="space-y-2">
                {recipe.ingredients.map((ing, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                      style={{ background: recipe.oilColor, opacity: 0.6 }}
                    >
                      <Droplets size={10} style={{ color: "white" }} />
                    </div>
                    <span
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: "0.82rem",
                        fontWeight: 400,
                        color: "var(--brown-700)",
                        letterSpacing: "0.04em",
                      }}
                    >
                      {ing}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Steps */}
            <div>
              <p
                className="mb-3"
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "0.6rem",
                  letterSpacing: "0.25em",
                  textTransform: "uppercase",
                  color: "var(--gold-500)",
                }}
              >
                How to Make — 作り方
              </p>
              <ol className="space-y-3">
                {recipe.steps.map((step, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5"
                      style={{
                        background: "var(--cream-200)",
                        fontFamily: "var(--font-serif)",
                        fontSize: "0.7rem",
                        fontWeight: 500,
                        color: "var(--forest-600)",
                      }}
                    >
                      {i + 1}
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: "0.82rem",
                        fontWeight: 300,
                        color: "var(--brown-700)",
                        letterSpacing: "0.04em",
                        lineHeight: 1.7,
                      }}
                    >
                      {step}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Tips */}
            {recipe.tips && (
              <div
                className="flex items-start gap-3 p-4 rounded-xl"
                style={{
                  background: "oklch(0.970 0.015 80)",
                  border: "1px solid var(--gold-200)",
                }}
              >
                <Leaf
                  size={14}
                  style={{
                    color: "var(--gold-500)",
                    flexShrink: 0,
                    marginTop: "0.15rem",
                  }}
                />
                <div>
                  <p
                    className="mb-1"
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: "0.58rem",
                      letterSpacing: "0.2em",
                      textTransform: "uppercase",
                      color: "var(--gold-600)",
                    }}
                  >
                    Tips
                  </p>
                  <p
                    style={{
                      fontFamily: "var(--font-sans)",
                      fontSize: "0.8rem",
                      fontWeight: 300,
                      color: "var(--brown-600)",
                      letterSpacing: "0.04em",
                      lineHeight: 1.7,
                    }}
                  >
                    {recipe.tips}
                  </p>
                </div>
              </div>
            )}
          </div>
        </article>
      </div>
    </MemberLayout>
  );
}

/* ── Main page ──────────────────────────────────────────────────────────── */
export default function Recipes() {
  usePageView("クラフトレシピ集");
  const [selectedCategory, setSelectedCategory] = useState("すべて");
  const [searchQuery, setSearchQuery] = useState("");
  const [, setLocation] = useLocation();
  const [isDetailRoute, routeParams] = useRoute("/recipes/:id");
  const { isAuthenticated } = useAuth();
  const published = trpc.submission.published.useQuery(
    { kind: "recipe" },
    { enabled: isAuthenticated }
  );
  const memberRecipes: Recipe[] = (published.data ?? []).map(item => ({
    id: item.id,
    category: item.category,
    title: item.title,
    titleEn: "Member Recipe",
    tagline: item.content.slice(0, 65),
    description: item.content,
    ingredients: item.ingredients,
    steps: item.steps,
    tips: item.tips || undefined,
    oilColor: "oklch(0.780 0.100 160)",
    imageUrl: item.imageUrl || undefined,
    authorName: item.authorName,
    authorLabel: item.authorLabel || undefined,
    oilsUsed: item.oilsUsed || undefined,
  }));
  const allRecipes = [...recipes, ...memberRecipes];
  const selectedRecipe = isDetailRoute
    ? (allRecipes.find(recipe => recipe.id === Number(routeParams?.id)) ?? null)
    : null;

  if (selectedRecipe) {
    return (
      <RecipeDetailPage
        recipe={selectedRecipe}
        onBack={() => setLocation("/recipes")}
      />
    );
  }

  if (isDetailRoute) {
    return (
      <MemberLayout>
        <div className="container max-w-2xl py-10">
          <button
            className="mb-5 inline-flex items-center gap-2 text-sm text-brown-600"
            onClick={() => setLocation("/recipes")}
          >
            <ArrowLeft size={15} />
            レシピ一覧へ戻る
          </button>
          <div className="rounded-2xl border border-cream-300 bg-card p-6 text-sm text-brown-600">
            {published.isLoading && isAuthenticated ? (
              "レシピを読み込み中…"
            ) : published.isError ? (
              <>
                <p>レシピを読み込めませんでした。</p>
                <button
                  className="mt-3 underline"
                  onClick={() => published.refetch()}
                >
                  再試行
                </button>
              </>
            ) : (
              "このレシピは掲載されていないか、見つかりませんでした。"
            )}
          </div>
        </div>
      </MemberLayout>
    );
  }
  const filtered = allRecipes.filter(r => {
    const matchCat =
      selectedCategory === "すべて" || r.category === selectedCategory;
    const matchSearch =
      searchQuery === "" ||
      r.title.includes(searchQuery) ||
      r.description.includes(searchQuery) ||
      r.tagline.includes(searchQuery) ||
      r.ingredients.some(i => i.includes(searchQuery));
    return matchCat && matchSearch;
  });

  return (
    <MemberLayout>
      <div className="container py-8 lg:py-10 max-w-3xl">
        {/* ── Header ──────────────────────────────────────────────── */}
        <div className="mb-8 animate-fade-in-up">
          <div className="inline-flex items-center gap-2 mb-3">
            <span
              style={{
                width: "1.5rem",
                height: "1px",
                background: "var(--gold-400)",
                display: "inline-block",
              }}
            />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "0.6rem",
                letterSpacing: "0.25em",
                textTransform: "uppercase",
                color: "var(--gold-500)",
              }}
            >
              Craft Recipes
            </span>
          </div>
          <h1
            style={{
              fontFamily: "var(--font-serif)",
              fontSize: "clamp(1.5rem, 3.5vw, 2rem)",
              fontWeight: 400,
              letterSpacing: "0.05em",
              color: "var(--brown-800)",
              lineHeight: 1.3,
            }}
          >
            クラフトレシピ集
          </h1>
          <p
            className="mt-2"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.85rem",
              fontWeight: 300,
              letterSpacing: "0.05em",
              color: "var(--brown-500)",
              lineHeight: 1.8,
            }}
          >
            エッセンシャルオイルを使った、日常を豊かにするハンドメイドレシピ集です。
          </p>
        </div>

        <SubmissionForm kind="recipe" />
        {isAuthenticated && published.isLoading && (
          <p role="status" className="mb-4 text-xs text-brown-500">
            会員からの承認済みレシピを読み込み中…
          </p>
        )}
        {published.isError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
          >
            会員レシピを読み込めませんでした。既存レシピは引き続きご覧いただけます。
            <button
              className="ml-2 underline"
              onClick={() => published.refetch()}
            >
              再試行
            </button>
          </div>
        )}
        {/* ── Search ──────────────────────────────────────────────── */}
        <div
          className="animate-fade-in-up stagger-1 flex items-center gap-3 px-4 py-3 rounded-2xl mb-5"
          style={{ background: "white", border: "1px solid var(--cream-300)" }}
        >
          <Search
            size={15}
            style={{ color: "var(--brown-300)", flexShrink: 0 }}
          />
          <input
            type="text"
            placeholder="レシピ名・オイル名で検索..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="flex-1 outline-none bg-transparent"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.85rem",
              fontWeight: 300,
              letterSpacing: "0.04em",
              color: "var(--brown-800)",
            }}
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")}>
              <X size={14} style={{ color: "var(--brown-300)" }} />
            </button>
          )}
        </div>

        {/* ── Category tabs ───────────────────────────────────────── */}
        <div className="animate-fade-in-up stagger-1 flex gap-2 flex-wrap mb-7">
          {categories.map(({ label, icon: Icon }) => {
            const active = selectedCategory === label;
            return (
              <button
                key={label}
                onClick={() => setSelectedCategory(label)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full transition-all duration-200"
                style={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "0.75rem",
                  fontWeight: active ? 500 : 300,
                  letterSpacing: "0.04em",
                  background: active ? "var(--forest-500)" : "white",
                  color: active ? "white" : "var(--brown-500)",
                  border: active
                    ? "1px solid var(--forest-500)"
                    : "1px solid var(--cream-300)",
                  transform: active ? "scale(1.02)" : "scale(1)",
                }}
              >
                <Icon size={12} />
                {label}
              </button>
            );
          })}
        </div>

        {/* ── Recipe grid ─────────────────────────────────────────── */}
        {filtered.length === 0 ? (
          <div
            className="text-center py-16 rounded-2xl animate-fade-in-up"
            style={{
              background: "white",
              border: "1px solid var(--cream-300)",
            }}
          >
            <Leaf
              size={36}
              style={{ color: "var(--cream-300)", margin: "0 auto 1rem" }}
            />
            <p
              style={{
                fontFamily: "var(--font-serif)",
                fontSize: "0.95rem",
                fontWeight: 400,
                color: "var(--brown-400)",
                letterSpacing: "0.05em",
              }}
            >
              該当するレシピが見つかりませんでした
            </p>
            <p
              className="mt-1"
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.78rem",
                fontWeight: 300,
                color: "var(--brown-300)",
                letterSpacing: "0.04em",
              }}
            >
              別のキーワードやカテゴリでお試しください
            </p>
          </div>
        ) : (
          <>
            <p
              className="mb-4 animate-fade-in-up stagger-2"
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: "0.75rem",
                fontWeight: 300,
                color: "var(--brown-400)",
                letterSpacing: "0.04em",
              }}
            >
              {filtered.length}件のレシピ
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in-up stagger-2">
              {filtered.map(recipe => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  onClick={() => setLocation(`/recipes/${recipe.id}`)}
                />
              ))}
            </div>
          </>
        )}

        {/* ── Footer note ─────────────────────────────────────────── */}
        <div
          className="mt-8 flex items-start gap-3 p-4 rounded-xl animate-fade-in-up stagger-3"
          style={{
            background: "var(--cream-100)",
            border: "1px solid var(--cream-300)",
          }}
        >
          <Leaf
            size={14}
            style={{
              color: "var(--gold-500)",
              flexShrink: 0,
              marginTop: "0.15rem",
            }}
          />
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "0.78rem",
              fontWeight: 300,
              color: "var(--brown-600)",
              letterSpacing: "0.04em",
              lineHeight: 1.7,
            }}
          >
            会員のレシピは管理者の承認後に掲載されます。エッセンシャルオイルの使用には個人差があります。ご使用前に必ず使用上の注意をご確認ください。
          </p>
        </div>
      </div>
    </MemberLayout>
  );
}
