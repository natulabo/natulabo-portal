import { z } from "zod";

export const INQUIRY_TOPICS = [
  { value: "introduction", label: "ドテラの紹介希望" },
  { value: "online_course", label: "オンライン講座視聴希望" },
  {
    value: "qualification",
    label: "メディカルアロマの資格取得に興味があります",
  },
  { value: "question", label: "質問・相談があります" },
] as const;
export const PREFECTURES = [
  "北海道",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
  "茨城県",
  "栃木県",
  "群馬県",
  "埼玉県",
  "千葉県",
  "東京都",
  "神奈川県",
  "新潟県",
  "富山県",
  "石川県",
  "福井県",
  "山梨県",
  "長野県",
  "岐阜県",
  "静岡県",
  "愛知県",
  "三重県",
  "滋賀県",
  "京都府",
  "大阪府",
  "兵庫県",
  "奈良県",
  "和歌山県",
  "鳥取県",
  "島根県",
  "岡山県",
  "広島県",
  "山口県",
  "徳島県",
  "香川県",
  "愛媛県",
  "高知県",
  "福岡県",
  "佐賀県",
  "長崎県",
  "熊本県",
  "大分県",
  "宮崎県",
  "鹿児島県",
  "沖縄県",
  "海外",
] as const;
const name = z
  .string()
  .trim()
  .min(1, "お名前を入力してください")
  .max(100)
  .refine(v => !/[\x00-\x1f\x7f]/.test(v), "お名前を確認してください");
const email = z
  .string()
  .trim()
  .email("メールアドレスを確認してください")
  .max(320)
  .transform(v => v.toLowerCase());
export const purchaseInquiryInputSchema = z
  .object({
    requestId: z.string().uuid(),
    lastName: name,
    firstName: name,
    email,
    emailConfirm: email,
    phone: z
      .string()
      .trim()
      .max(40)
      .regex(/^[0-9+()\-\s]*$/, "電話番号を確認してください")
      .default(""),
    prefecture: z.union([z.enum(PREFECTURES), z.literal("")]).default(""),
    topics: z
      .array(
        z.enum(["introduction", "online_course", "qualification", "question"])
      )
      .min(1, "お問い合わせ内容を1つ以上選んでください")
      .max(4)
      .refine(
        v => new Set(v).size === v.length,
        "同じ内容は1回だけ選択してください"
      ),
    message: z
      .string()
      .trim()
      .min(1, "ご希望・ご質問・ご意見を入力してください")
      .max(5000, "5000文字以内で入力してください")
      .refine(
        v => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),
        "内容を確認してください"
      ),
    privacyConsent: z.literal(true, {
      error: "個人情報の取り扱いに同意してください",
    }),
    website: z.string().max(200).default(""),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.email !== v.emailConfirm)
      ctx.addIssue({
        code: "custom",
        path: ["emailConfirm"],
        message: "メールアドレスが一致しません",
      });
  });
export type PurchaseInquiryInput = z.infer<typeof purchaseInquiryInputSchema>;
export function inquiryTopicLabels(topics: readonly string[]) {
  return topics.map(
    value => INQUIRY_TOPICS.find(t => t.value === value)?.label ?? "その他"
  );
}
