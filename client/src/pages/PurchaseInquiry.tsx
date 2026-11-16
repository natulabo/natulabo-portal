import BrandMark from "@/components/BrandMark";
import SoftBackdrop from "@/components/SoftBackdrop";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import {
  INQUIRY_TOPICS,
  PREFECTURES,
  purchaseInquiryInputSchema,
  type PurchaseInquiryInput,
} from "@shared/purchaseInquiry";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Loader2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "wouter";

type Draft = Omit<PurchaseInquiryInput, "requestId" | "privacyConsent"> & {
  privacyConsent: boolean;
};
type Field = keyof Draft;
type FieldErrors = Partial<Record<Field, string>>;
type Step = "input" | "review" | "success";

const FIELD_LABELS: Record<Field, string> = {
  lastName: "姓",
  firstName: "名",
  email: "メールアドレス",
  emailConfirm: "メールアドレス（確認）",
  phone: "電話番号",
  prefecture: "お住まいの都道府県",
  topics: "お問い合わせ内容",
  message: "ご希望・ご質問・ご意見",
  privacyConsent: "個人情報の取り扱いへの同意",
  website: "ウェブサイト",
};

const FIELD_ORDER: Field[] = [
  "lastName", "firstName", "email", "emailConfirm", "phone", "prefecture",
  "topics", "message", "privacyConsent", "website",
];

function fieldId(field: Field) {
  return field === "topics" ? "purchase-topic-introduction" : `purchase-${field}`;
}

function focusAndScroll(id: string) {
  window.requestAnimationFrame(() => {
    const target = document.getElementById(id);
    target?.scrollIntoView({ behavior: "auto", block: "center" });
    target?.focus({ preventScroll: true });
  });
}

function FieldLabel({ field, optional = false }: { field: Field; optional?: boolean }) {
  return (
    <Label htmlFor={fieldId(field)} className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-brown-800">
      {FIELD_LABELS[field]}
      <span className={`rounded-pill px-2 py-0.5 text-[11px] font-normal ${optional ? "bg-cream-100 text-brown-600" : "bg-blossom-100 text-blossom-700"}`}>
        {optional ? "任意" : "必須"}
      </span>
    </Label>
  );
}

function FieldError({ field, errors }: { field: Field; errors: FieldErrors }) {
  return errors[field] ? (
    <p id={`purchase-${field}-error`} className="mt-2 text-sm leading-relaxed text-destructive">
      {errors[field]}
    </p>
  ) : null;
}

function comparableInput(input: PurchaseInquiryInput) {
  // An unchanged retry must keep the original ID, even after returning to edit.
  const { requestId: _requestId, ...fields } = input;
  return JSON.stringify(fields);
}

export default function PurchaseInquiry() {
  // This page is public: no authentication check or signed-in redirect.
  const [step, setStep] = useState<Step>("input");
  const [draft, setDraft] = useState<Draft>({
    lastName: "", firstName: "", email: "", emailConfirm: "", phone: "",
    prefecture: "", topics: [], message: "", privacyConsent: false, website: "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reviewedInput, setReviewedInput] = useState<PurchaseInquiryInput | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const requestIdRef = useRef<string | null>(null);
  const previousReviewRef = useRef<PurchaseInquiryInput | null>(null);
  const submittingRef = useRef(false);

  const mutation = trpc.purchaseInquiry.submit.useMutation({
    onSuccess: (result: { success: boolean; requestId: string }) => {
      if (!result.success || result.requestId !== requestIdRef.current) {
        setSubmitError("受付を確認できませんでした。入力内容は保持されています。時間をおいて、同じ内容で再度お試しください。");
        focusAndScroll("purchase-submit-error");
        return;
      }
      setSubmitError(null);
      setReceiptId(result.requestId);
      setStep("success");
      focusAndScroll("purchase-success-title");
    },
    onError: () => {
      setSubmitError("受付を確認できませんでした。入力内容は保持されています。時間をおいて、同じ内容で再度お試しください。");
      focusAndScroll("purchase-submit-error");
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  function updateField<K extends Field>(field: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [field]: value }));
    setErrors(current => ({ ...current, [field]: undefined }));
    setFormError(null);
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setFormError(null);
    requestIdRef.current ??= crypto.randomUUID();
    const parsed = purchaseInquiryInputSchema.safeParse({
      ...draft,
      requestId: requestIdRef.current,
      website: draft.website.trim(),
    });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as Field;
        if (field in FIELD_LABELS && !nextErrors[field]) nextErrors[field] = issue.message;
      }
      setErrors(nextErrors);
      const firstField = FIELD_ORDER.find(field => nextErrors[field]);
      if (firstField && firstField !== "website") {
        focusAndScroll(fieldId(firstField));
      } else {
        setFormError("入力内容を確認してください。問題が続く場合はページを開き直してください。");
        focusAndScroll("purchase-error-summary");
      }
      return;
    }

    const input = parsed.data;
    // Only deliberately changed, valid content starts a new application attempt.
    // Neither an error, editing navigation nor an unchanged retry rotates the ID.
    if (previousReviewRef.current && comparableInput(previousReviewRef.current) !== comparableInput(input)) {
      requestIdRef.current = crypto.randomUUID();
      input.requestId = requestIdRef.current;
    }
    previousReviewRef.current = input;
    setReviewedInput(input);
    setErrors({});
    setStep("review");
    focusAndScroll("purchase-review-title");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewedInput || submittingRef.current || mutation.isPending || step !== "review") return;
    submittingRef.current = true;
    setSubmitError(null);
    // Submit the exact validated review snapshot, including its retained requestId.
    mutation.mutate(reviewedInput);
  }

  function edit() {
    if (submittingRef.current || mutation.isPending) return;
    setSubmitError(null);
    mutation.reset();
    setStep("input");
    focusAndScroll("purchase-input-title");
  }

  const inputClass = "h-12 rounded-field bg-cream-50/50 text-base";
  const invalidProps = (field: Field, helpId?: string) => ({
    "aria-invalid": Boolean(errors[field]),
    "aria-describedby": [helpId, errors[field] ? `purchase-${field}-error` : undefined].filter(Boolean).join(" ") || undefined,
  });

  return (
    <div className="relative min-h-screen bg-cream-50 font-sans text-brown-700">
      <SoftBackdrop />
      <header className="relative z-10 border-b border-cream-300/70 bg-cream-50/80">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="NatuLabo ホーム" className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-primary">
            <BrandMark className="text-lg sm:text-xl" />
          </Link>
          <nav aria-label="公開ページ" className="flex items-center gap-2 sm:gap-4">
            <Link href="/" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm hover:bg-cream-200 focus-visible:outline-2 focus-visible:outline-primary">ホーム</Link>
            <Link href="/login" className="inline-flex min-h-11 items-center rounded-pill border border-cream-300 bg-card px-4 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary">ログイン</Link>
          </nav>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-2xl px-4 pb-12 pt-8 sm:px-6 sm:pt-12">
        <div className="mb-8 text-center">
          <BrandMark variant="circle" className="mx-auto mb-4 h-20 w-20" title="NatuLabo" />
          <p className="mb-2 font-display text-[11px] font-semibold tracking-[0.22em] text-brown-600">PURCHASE & CONSULTATION</p>
          <h1 className="text-2xl font-bold leading-relaxed text-brown-800 sm:text-3xl">ドテラ製品の購入・ご相談</h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-7">製品の購入やご紹介、学びについてのご希望をお聞かせください。<br className="hidden sm:block" />会員登録・ログインなしで、どなたでもご相談いただけます。</p>
        </div>

        <div className="mb-6 rounded-2xl border border-mint-300 bg-mint-100/70 p-4 text-sm leading-7 text-brown-800 sm:p-5">
          このフォームは購入のご相談・紹介の申請です。送信時点で注文・決済は行われません。
        </div>

        <ol aria-label="申請の手順" className="mb-6 grid grid-cols-3 gap-2 text-center text-xs sm:gap-4 sm:text-sm">
          {(["input", "review", "success"] as const).map((item, index) => (
            <li key={item} aria-current={step === item ? "step" : undefined} className={`flex min-h-11 items-center justify-center gap-2 rounded-pill border px-2 py-2 ${step === item ? "border-forest-400 bg-forest-100 font-semibold text-forest-700" : "border-cream-300 bg-card/70 text-brown-600"}`}>
              <span className="font-display" aria-hidden="true">0{index + 1}</span>
              {item === "input" ? "入力" : item === "review" ? "確認" : "受付"}
            </li>
          ))}
        </ol>

        <section className="rounded-card border border-cream-300 bg-card p-5 shadow-float sm:p-8">
          {step === "input" && (
            <>
              <h2 id="purchase-input-title" tabIndex={-1} className="mb-2 text-xl font-semibold text-brown-800 outline-none">ご相談内容の入力</h2>
              <p className="mb-7 text-sm leading-7 text-brown-600">「必須」の項目をご入力ください。次の画面で内容をご確認いただけます。</p>
              <form onSubmit={review} noValidate className="space-y-7">
                {(formError || Object.values(errors).some(Boolean)) && (
                  <div id="purchase-error-summary" role="alert" tabIndex={-1} className="rounded-2xl border border-destructive/30 bg-blossom-100/40 p-4 text-sm text-destructive">
                    <p className="font-semibold">{formError || "入力内容を確認してください。"}</p>
                    <ul className="mt-1">
                      {FIELD_ORDER.filter(field => errors[field] && field !== "website").map(field => (
                        <li key={field}><a href={`#${fieldId(field)}`} onClick={event => { event.preventDefault(); focusAndScroll(fieldId(field)); }} className="inline-flex min-h-11 items-center underline underline-offset-4">{FIELD_LABELS[field]}：{errors[field]}</a></li>
                      ))}
                    </ul>
                  </div>
                )}

                <fieldset className="grid gap-5 sm:grid-cols-2">
                  <legend className="sr-only">お名前</legend>
                  {(["lastName", "firstName"] as const).map(field => (
                    <div key={field}>
                      <FieldLabel field={field} />
                      <Input id={fieldId(field)} name={field} required aria-required="true" autoComplete={field === "lastName" ? "family-name" : "given-name"} maxLength={100} value={draft[field]} onChange={event => updateField(field, event.target.value)} className={inputClass} {...invalidProps(field)} />
                      <FieldError field={field} errors={errors} />
                    </div>
                  ))}
                </fieldset>

                <div className="space-y-5">
                  {(["email", "emailConfirm"] as const).map(field => (
                    <div key={field}>
                      <FieldLabel field={field} />
                      <Input id={fieldId(field)} name={field} type="email" inputMode="email" autoComplete={field === "email" ? "email" : "off"} autoCapitalize="none" spellCheck={false} required aria-required="true" maxLength={320} value={draft[field]} onChange={event => updateField(field, event.target.value)} className={inputClass} {...invalidProps(field, field === "email" ? "purchase-email-help" : "purchase-emailConfirm-help")} />
                      <p id={`purchase-${field}-help`} className="mt-2 text-xs leading-6 text-brown-600">{field === "email" ? "担当者からのご案内を受け取れるアドレスをご入力ください。" : "確認のため、同じメールアドレスをもう一度ご入力ください。"}</p>
                      <FieldError field={field} errors={errors} />
                    </div>
                  ))}
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <FieldLabel field="phone" optional />
                    <Input id="purchase-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} value={draft.phone} onChange={event => updateField("phone", event.target.value)} className={inputClass} {...invalidProps("phone")} />
                    <FieldError field="phone" errors={errors} />
                  </div>
                  <div>
                    <FieldLabel field="prefecture" optional />
                    <select id="purchase-prefecture" name="prefecture" autoComplete="address-level1" value={draft.prefecture} onChange={event => updateField("prefecture", event.target.value as Draft["prefecture"])} className="h-12 w-full rounded-field border border-input bg-cream-50/50 px-3 text-base focus-visible:outline-2 focus-visible:outline-ring" {...invalidProps("prefecture")}>
                      <option value="">選択してください</option>
                      {PREFECTURES.map(prefecture => <option key={prefecture} value={prefecture}>{prefecture}</option>)}
                    </select>
                    <FieldError field="prefecture" errors={errors} />
                  </div>
                </div>

                <fieldset aria-required="true" aria-invalid={Boolean(errors.topics)} aria-describedby={["purchase-topics-help", errors.topics ? "purchase-topics-error" : ""].filter(Boolean).join(" ")}>
                  <legend className="mb-2 text-sm font-semibold text-brown-800">お問い合わせ内容 <span className="ml-2 rounded-pill bg-blossom-100 px-2 py-0.5 text-[11px] font-normal text-blossom-700">必須</span></legend>
                  <p id="purchase-topics-help" className="mb-3 text-xs leading-6 text-brown-600">1つ以上お選びください。複数選択できます。</p>
                  <div className="space-y-3">
                    {INQUIRY_TOPICS.map(topic => (
                      <div key={topic.value}>
                        <div className="flex items-center gap-3 rounded-2xl border border-cream-300 bg-cream-50/50 p-3">
                          <Checkbox id={`purchase-topic-${topic.value}`} name="topics" value={topic.value} checked={draft.topics.includes(topic.value)} onCheckedChange={checked => updateField("topics", checked === true ? [...draft.topics, topic.value] : draft.topics.filter(value => value !== topic.value))} className="size-11 rounded-xl" {...invalidProps("topics", "purchase-topics-help")} />
                          <Label htmlFor={`purchase-topic-${topic.value}`} className="flex min-h-11 flex-1 cursor-pointer items-center text-sm leading-6 text-brown-800">{topic.label}</Label>
                        </div>
                        {topic.value === "question" && (
                          <aside aria-labelledby="purchase-advisory-title" className="ml-2 mt-3 rounded-2xl bg-butter-100 px-4 py-3 text-xs leading-6 text-brown-700 sm:ml-4">
                            <h3 id="purchase-advisory-title" className="mb-1 font-semibold">お願い</h3>
                            <p>NatuLaboはドテラ社の公式窓口ではありません。オフィスへのログインや注文の変更など、ドテラ社のサービスに関するお問い合わせは、doTERRAまたはご紹介者へお願いいたします。</p>
                          </aside>
                        )}
                      </div>
                    ))}
                  </div>
                  <FieldError field="topics" errors={errors} />
                </fieldset>

                <div>
                  <FieldLabel field="message" />
                  <Textarea id="purchase-message" name="message" required aria-required="true" maxLength={5000} rows={7} value={draft.message} onChange={event => updateField("message", event.target.value)} placeholder="気になっている製品や、ご相談したいことをお聞かせください。" className="min-h-44 resize-y rounded-field bg-cream-50/50 text-base leading-7" {...invalidProps("message", "purchase-message-help purchase-message-count")} />
                  <div className="mt-2 flex flex-wrap items-start justify-between gap-2 text-xs leading-6 text-brown-600">
                    <p id="purchase-message-help">5,000文字以内。カード番号やパスワードは入力しないでください。</p>
                    <p id="purchase-message-count" className="ml-auto font-display tabular-nums">{draft.message.length.toLocaleString()} / 5,000</p>
                  </div>
                  <FieldError field="message" errors={errors} />
                </div>

                <div className="rounded-2xl border border-cream-300 bg-cream-50 p-4 sm:p-5">
                  <h3 id="purchase-privacy-title" className="mb-2 text-sm font-semibold text-brown-800">個人情報の取り扱い <span className="ml-2 rounded-pill bg-blossom-100 px-2 py-0.5 text-[11px] font-normal text-blossom-700">必須</span></h3>
                  <p id="purchase-privacy-purpose" className="text-xs leading-7 text-brown-700">ご入力いただいた氏名・連絡先・ご相談内容などの申請情報は、ご相談への回答とご紹介のご案内のために使用します。申請内容はNatuLaboの担当運営者2名へ通知され、担当者が確認します。申請情報がサイトに一般公開されることはありません。</p>
                  <div className="mt-3 flex items-center gap-3">
                    <Checkbox id="purchase-privacyConsent" name="privacyConsent" checked={draft.privacyConsent} onCheckedChange={checked => updateField("privacyConsent", checked === true)} required aria-required="true" className="size-11 rounded-xl" {...invalidProps("privacyConsent", "purchase-privacy-purpose")} />
                    <Label htmlFor="purchase-privacyConsent" className="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-semibold leading-6">上記の個人情報の取り扱いに同意します</Label>
                  </div>
                  <FieldError field="privacyConsent" errors={errors} />
                </div>

                <div hidden aria-hidden="true">
                  <Label htmlFor="purchase-website">ウェブサイト（入力しないでください）</Label>
                  <Input id="purchase-website" name="website" tabIndex={-1} autoComplete="off" maxLength={200} value={draft.website} onChange={event => updateField("website", event.target.value)} />
                </div>

                <div className="border-t border-cream-300 pt-6">
                  <Button type="submit" className="h-12 w-full rounded-pill text-base">入力内容を確認する <ArrowRight className="ml-1 size-4" aria-hidden="true" /></Button>
                  <p className="mt-3 text-center text-xs leading-6 text-brown-600">このボタンでは、まだ申請は送信されません。</p>
                </div>
              </form>
            </>
          )}

          {step === "review" && reviewedInput && (
            <>
              <h2 id="purchase-review-title" tabIndex={-1} className="mb-2 text-xl font-semibold text-brown-800 outline-none">入力内容の確認</h2>
              <p className="mb-6 text-sm leading-7 text-brown-600">以下の内容で申請します。特にメールアドレスにお間違いがないかご確認ください。</p>
              <dl className="divide-y divide-cream-300 rounded-2xl border border-cream-300 bg-cream-50/50 px-4 sm:px-5">
                {(["lastName", "firstName", "email", "emailConfirm", "phone", "prefecture"] as const).map(field => (
                  <div key={field} className="py-4 sm:grid sm:grid-cols-[10rem_1fr] sm:gap-4">
                    <dt className="mb-1 text-xs font-semibold text-brown-600 sm:mb-0">{FIELD_LABELS[field]}</dt>
                    <dd className="break-words text-sm leading-6 [overflow-wrap:anywhere]">{reviewedInput[field] || "未入力（任意）"}</dd>
                  </div>
                ))}
                <div className="py-4">
                  <dt className="mb-2 text-xs font-semibold text-brown-600">お問い合わせ内容</dt>
                  <dd><ul className="space-y-2">{INQUIRY_TOPICS.filter(topic => reviewedInput.topics.includes(topic.value)).map(topic => <li key={topic.value} className="flex gap-2 text-sm leading-6"><Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />{topic.label}</li>)}</ul></dd>
                </div>
                <div className="py-4">
                  <dt className="mb-2 text-xs font-semibold text-brown-600">ご希望・ご質問・ご意見</dt>
                  <dd className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{reviewedInput.message}</dd>
                </div>
                <div className="py-4">
                  <dt className="mb-1 text-xs font-semibold text-brown-600">個人情報の取り扱い</dt>
                  <dd className="text-sm leading-7">同意済み。回答・ご紹介のためにNatuLaboの担当運営者2名が確認します。一般公開はされません。</dd>
                </div>
              </dl>
              <form onSubmit={submit} aria-busy={mutation.isPending} className="mt-6 space-y-4">
                {submitError && <p id="purchase-submit-error" role="alert" tabIndex={-1} className="rounded-2xl border border-destructive/30 bg-blossom-100/40 p-4 text-sm leading-7 text-destructive">{submitError}</p>}
                <p className="text-sm leading-7 text-brown-700">「この内容で申請する」を押すと、担当者へ購入のご相談・紹介の申請を送信します。注文や決済は行われません。</p>
                <Button type="submit" disabled={mutation.isPending} className="h-12 w-full rounded-pill text-base">
                  {mutation.isPending ? <><Loader2 className="mr-2 size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />申請中…</> : "この内容で申請する"}
                </Button>
                <Button type="button" variant="outline" disabled={mutation.isPending} onClick={edit} className="h-12 w-full rounded-pill text-sm"><ArrowLeft className="mr-2 size-4" aria-hidden="true" />入力内容を修正する</Button>
                <p role="status" aria-live="polite" className="text-center text-xs leading-6 text-brown-600">{mutation.isPending ? "受付を確認しています。しばらくお待ちください。" : submitError ? "同じ内容で再試行する場合は、申請ボタンをもう一度押してください。" : "内容を修正する場合は、入力画面へ戻れます。"}</p>
              </form>
            </>
          )}

          {step === "success" && (
            <div role="status" className="space-y-5 py-3 text-center">
              <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-mint-100"><CheckCircle2 className="size-8 text-forest-600" aria-hidden="true" /></div>
              <h2 id="purchase-success-title" tabIndex={-1} className="text-xl font-semibold text-brown-800 outline-none">申請を受け付けました</h2>
              <p className="text-sm leading-7">担当者が内容を確認し、ご入力の連絡先へご案内します。<br />ご相談いただき、ありがとうございます。</p>
              <p className="rounded-2xl bg-cream-100 p-4 text-xs leading-7 text-brown-700">確認・ご案内のメールはこれからの対応となります。この画面はメールの配信完了をお知らせするものではありません。申請による注文・決済は発生していません。</p>
              <div className="text-xs leading-6 text-brown-600"><p>受付番号</p><p className="mt-1 break-all font-mono text-brown-800">{receiptId}</p></div>
              <Button asChild className="h-12 w-full rounded-pill"><Link href="/">ホームへ戻る</Link></Button>
            </div>
          )}
        </section>

        <footer className="mt-7 space-y-3 text-center text-xs leading-6 text-brown-600">
          <p>NatuLaboはドテラ社の公式窓口ではありません。</p>
          <p>© {new Date().getFullYear()} NatuLabo. All rights reserved.</p>
        </footer>
      </main>
    </div>
  );
}
