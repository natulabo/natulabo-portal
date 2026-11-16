import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  INQUIRY_TOPICS,
  PREFECTURES,
  purchaseInquiryInputSchema,
} from "../shared/purchaseInquiry";

// These checks deliberately need neither a browser nor a running API/database.
// Route, landing-page button and server integration are tested by their owners.
const page = readFileSync(
  new URL("../client/src/pages/PurchaseInquiry.tsx", import.meta.url),
  "utf8",
);
const functionBody = (name: string, nextName: string) =>
  page.slice(page.indexOf(`function ${name}(`), page.indexOf(`function ${nextName}(`));

const validInput = {
  requestId: "00000000-0000-4000-8000-000000000001",
  lastName: " 山田 ",
  firstName: " 花子 ",
  email: " Applicant@Example.COM ",
  emailConfirm: " applicant@example.com ",
  phone: "",
  prefecture: "" as const,
  topics: ["question"] as const,
  message: " 購入方法について相談したいです。 ",
  privacyConsent: true as const,
  website: "",
};

function validate(overrides: Record<string, unknown> = {}) {
  return purchaseInquiryInputSchema.safeParse({ ...validInput, topics: [...validInput.topics], ...overrides });
}

function errorPaths(overrides: Record<string, unknown>) {
  const result = validate(overrides);
  if (result.success) return [];
  return result.error.issues.map(issue => issue.path[0]);
}

describe("public purchase inquiry UI", () => {
  it("exports an unauthenticated branded page without an auth redirect", () => {
    expect(page).toContain("export default function PurchaseInquiry()");
    expect(page).toContain("<BrandMark");
    expect(page).toContain("<SoftBackdrop");
    expect(page).toContain("font-sans");
    expect(page).toContain("font-display");
    expect(page).toContain("bg-cream-50");
    expect(page).not.toMatch(/useAuth|useLocation|window\.location|navigate\(/);
    expect(page).not.toMatch(/<img\b|https?:\/\/|mailto:|fetch\(/);
  });

  it("keeps public home and login navigation outside all form steps", () => {
    const header = page.slice(page.indexOf("<header"), page.indexOf("</header>"));
    expect(header).toContain('href="/"');
    expect(header).toContain('href="/login"');
    expect(header).toContain('aria-label="公開ページ"');
    expect(header).toContain("min-h-11");
    expect(header).not.toContain("step ===");
  });

  it("clearly identifies an inquiry rather than a checkout", () => {
    expect(page).toContain("ドテラ製品の購入・ご相談");
    expect(page).toContain("このフォームは購入のご相談・紹介の申請です。送信時点で注文・決済は行われません。");
    expect(page).toContain("会員登録・ログインなし");
    expect(page).not.toMatch(/stripe|checkout|cardNumber|paymentIntent/i);
  });

  it("consumes the shared schema and all shared choices instead of maintaining client copies", () => {
    expect(page).toContain('from "@shared/purchaseInquiry"');
    expect(page).toContain("purchaseInquiryInputSchema.safeParse");
    expect(page).toContain("INQUIRY_TOPICS.map");
    expect(page).toContain("PREFECTURES.map");
    expect(page).not.toMatch(/const (PREFECTURES|INQUIRY_TOPICS)\s*=/);
    expect(PREFECTURES).toHaveLength(48);
    expect(PREFECTURES).toContain("海外");
    expect(new Set(PREFECTURES).size).toBe(48);
    expect(INQUIRY_TOPICS).toHaveLength(4);
    expect(INQUIRY_TOPICS.find(topic => topic.value === "question")?.label).toBe("質問・相談があります");
  });

  it("provides native prefecture selection, optional phone and confirmation email", () => {
    expect(page).toMatch(/<select[\s\S]*?id="purchase-prefecture"/);
    expect(page).toContain('<option value="">選択してください</option>');
    expect(page).toContain('field="phone" optional');
    expect(page).toContain('field="prefecture" optional');
    expect(page).toContain('type="tel"');
    expect(page).toContain('autoComplete="tel"');
    expect(page).toContain('"email", "emailConfirm"');
    expect(page).toContain('"lastName", "firstName"');
    expect(page).toContain('autoComplete={field === "lastName" ? "family-name" : "given-name"}');
  });

  it("shows the doTERRA-specific advisory immediately after the question option", () => {
    const options = page.slice(page.indexOf("{INQUIRY_TOPICS.map"), page.indexOf('<FieldError field="topics"'));
    expect(options.indexOf("{topic.label}")).toBeLessThan(options.indexOf('topic.value === "question"'));
    expect(options).toContain("お願い");
    expect(options).toContain("NatuLaboはドテラ社の公式窓口ではありません。");
    expect(options).toContain("オフィスへのログインや注文の変更");
    expect(options).toContain("doTERRAまたはご紹介者");
  });

  it("explains purpose, the two operators and non-public handling without exposing recipients", () => {
    expect(page).toContain("ご相談への回答とご紹介のご案内のために使用します");
    expect(page).toContain("NatuLaboの担当運営者2名へ通知");
    expect(page).toContain("申請情報がサイトに一般公開されることはありません");
    expect(page).toContain('id="purchase-privacyConsent"');
    expect(page).toContain("上記の個人情報の取り扱いに同意します");
    expect(page).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    expect(page).not.toMatch(/RESEND_API_KEY|recipientEmail|toEmails|operators@/i);
  });

  it("provides required markers, inline field errors, an error summary and focus navigation", () => {
    expect(page).toContain('optional ? "任意" : "必須"');
    expect(page).toContain('aria-required="true"');
    expect(page).toContain('"aria-invalid": Boolean(errors[field])');
    expect(page).toContain('"aria-describedby"');
    expect(page).toContain("htmlFor={fieldId(field)}");
    expect(page).toContain('id={`purchase-${field}-error`}');
    expect(page).toContain('id="purchase-error-summary"');
    expect(page).toContain('role="alert"');
    expect(page).toContain("focusAndScroll(fieldId(firstField))");
    expect(page).toContain("scrollIntoView");
    expect(page).toContain("focus({ preventScroll: true })");
    expect(page).toContain("noValidate");
  });

  it("limits the message and preserves accessible mobile-sized controls", () => {
    expect(page).toContain('id="purchase-message"');
    expect(page).toContain("maxLength={5000}");
    expect(page).toContain("draft.message.length.toLocaleString()");
    expect(page).toContain("カード番号やパスワードは入力しないでください");
    expect(page).toContain("size-11 rounded-xl");
    expect(page).toContain("min-h-11");
    expect(page).toContain("h-12 w-full rounded-pill");
    expect(page).toContain("sm:grid-cols-2");
  });

  it("only sends the validated, read-only review snapshot and allows editing", () => {
    const review = functionBody("review", "submit");
    const submit = functionBody("submit", "edit");
    expect(review).toContain("purchaseInquiryInputSchema.safeParse");
    expect(review).toContain("if (!parsed.success)");
    expect(review).toContain("setReviewedInput(input)");
    expect(review).toContain('setStep("review")');
    expect(review).toContain('focusAndScroll("purchase-review-title")');
    expect(review).not.toContain("mutation.mutate");
    expect(submit).toContain("mutation.mutate(reviewedInput)");
    expect(submit).not.toContain("...draft");
    expect(page).toContain("入力内容を確認する");
    expect(page).toContain("この内容で申請する");
    expect(page).toContain("入力内容を修正する");
    const reviewMarkup = page.slice(page.indexOf('{step === "review"'), page.indexOf('{step === "success"'));
    expect(reviewMarkup).toContain("<dl");
    expect(reviewMarkup).toContain("{reviewedInput[field]");
    expect(reviewMarkup).toContain("{reviewedInput.message}");
    expect(reviewMarkup).toContain("whitespace-pre-wrap");
    expect(reviewMarkup).not.toMatch(/<Input|<Textarea|<select|dangerouslySetInnerHTML/);
  });

  it("uses the real tRPC mutation and prevents double submission with loading and retry states", () => {
    expect(page).toContain("trpc.purchaseInquiry.submit.useMutation");
    const submit = functionBody("submit", "edit");
    expect(submit).toContain("submittingRef.current || mutation.isPending");
    expect(submit).toContain("submittingRef.current = true");
    expect(submit.indexOf("submittingRef.current = true")).toBeLessThan(submit.indexOf("mutation.mutate"));
    expect(page).toContain("onSettled:");
    expect(page).toContain("submittingRef.current = false");
    expect(page).toContain("disabled={mutation.isPending}");
    expect(page).toContain('aria-busy={mutation.isPending}');
    expect(page).toContain("申請中…");
    expect(page).toContain("入力内容は保持されています");
    expect(page).toContain("同じ内容で再試行する場合");
    expect(page).not.toMatch(/setTimeout|mockMutation|localStorage|sessionStorage/);
  });

  it("retains a crypto request ID across unchanged retries and errors, including back/edit", () => {
    const review = functionBody("review", "submit");
    const submit = functionBody("submit", "edit");
    const edit = page.slice(page.indexOf("function edit("), page.indexOf("const inputClass"));
    expect(page).toContain("useRef<string | null>(null)");
    expect(review).toContain("requestIdRef.current ??= crypto.randomUUID()");
    expect(review).toContain("comparableInput(previousReviewRef.current) !== comparableInput(input)");
    expect(review).toContain("input.requestId = requestIdRef.current");
    expect(submit).not.toContain("crypto.randomUUID");
    expect(edit).not.toContain("requestIdRef.current =");
    expect(edit).not.toContain("setDraft");
    const handlers = page.slice(page.indexOf("onSuccess:"), page.indexOf("function updateField"));
    expect(handlers).not.toContain("crypto.randomUUID");
    expect(handlers).not.toContain("setDraft");
    expect(handlers).not.toContain("setReviewedInput(null)");
  });

  it("has a noninteractive, trimmed honeypot rather than an external form submission", () => {
    expect(page).toContain('<div hidden aria-hidden="true">');
    expect(page).toContain('name="website"');
    expect(page).toContain("tabIndex={-1}");
    expect(page).toContain('autoComplete="off"');
    expect(page).toContain("website: draft.website.trim()");
    expect(page).not.toMatch(/<form[^>]*(action=|method=)/);
  });

  it("only displays a receipt after a matching successful API response, not email delivery", () => {
    const handlers = page.slice(page.indexOf("onSuccess:"), page.indexOf("function updateField"));
    expect(handlers).toContain("!result.success || result.requestId !== requestIdRef.current");
    expect(handlers).toContain("setReceiptId(result.requestId)");
    expect(handlers).toContain('setStep("success")');
    expect(handlers).toContain('focusAndScroll("purchase-success-title")');
    expect(page).toContain("申請を受け付けました");
    expect(page).toContain("担当者が内容を確認");
    expect(page).toContain("メールはこれからの対応");
    expect(page).toContain("メールの配信完了をお知らせするものではありません");
    expect(page).toContain("受付番号");
    expect(page).not.toMatch(/メールを送信しました|メールが届きました|配信が完了しました/);
  });
});

describe("purchase form shared validation contract", () => {
  it("normalizes the same submitted fields that the review displays", () => {
    const result = validate();
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.lastName).toBe("山田");
    expect(result.data.firstName).toBe("花子");
    expect(result.data.email).toBe("applicant@example.com");
    expect(result.data.emailConfirm).toBe(result.data.email);
    expect(result.data.message).toBe("購入方法について相談したいです。");
    expect(result.data.phone).toBe("");
    expect(result.data.prefecture).toBe("");
    expect(Object.keys(result.data).sort()).toEqual([
      "requestId", "lastName", "firstName", "email", "emailConfirm", "phone",
      "prefecture", "topics", "message", "privacyConsent", "website",
    ].sort());
  });

  it("requires both names, valid matching emails, one topic, a message and consent", () => {
    for (const field of ["lastName", "firstName", "email", "emailConfirm", "message"] as const) {
      expect(errorPaths({ [field]: " " })).toContain(field);
    }
    expect(errorPaths({ email: "not-an-email" })).toContain("email");
    expect(errorPaths({ emailConfirm: "other@example.com" })).toContain("emailConfirm");
    expect(errorPaths({ topics: [] })).toContain("topics");
    expect(errorPaths({ privacyConsent: false })).toContain("privacyConsent");
    expect(errorPaths({ message: "あ".repeat(5001) })).toContain("message");
    expect(validate({ message: "あ".repeat(5000) }).success).toBe(true);
  });

  it("accepts each of the shared prefectures and topics, and rejects unsupported options", () => {
    for (const prefecture of PREFECTURES) expect(validate({ prefecture }).success).toBe(true);
    for (const topic of INQUIRY_TOPICS) expect(validate({ topics: [topic.value] }).success).toBe(true);
    expect(errorPaths({ prefecture: "未定" })).toContain("prefecture");
    expect(errorPaths({ topics: ["unknown"] })).toContain("topics");
    expect(errorPaths({ topics: ["question", "question"] })).toContain("topics");
  });
});
