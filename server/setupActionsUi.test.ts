import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  isSafeSetupUrl, parseSetupActions, setupActionSchema, setupActionsSchema,
  type SetupAction,
} from "../shared/setupActions";

// Deliberately static UI contracts: no browser, live database or running API needed.
const member = readFileSync(new URL("../client/src/pages/Setup.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../client/src/pages/admin/AdminSetup.tsx", import.meta.url), "utf8");
const icons = setupActionSchema.shape.icon.unwrap().options;
const action: SetupAction = { label: "プロフィール", url: "/profile", icon: "profile" };

function sourceFile(source: string) {
  return ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function elements(source: string, tag: string) {
  const file = sourceFile(source);
  const found: (ts.JsxOpeningElement | ts.JsxSelfClosingElement)[] = [];
  function visit(node: ts.Node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(file) === tag) found.push(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return found;
}
function attrs(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
  return new Map(node.attributes.properties.filter(ts.isJsxAttribute).map((attribute) => [
    attribute.name.getText(), attribute.initializer?.getText() ?? "true",
  ]));
}
function section(source: string, start: string, end: string) {
  const from = source.indexOf(start);
  expect(from).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

describe("numbered member setup accordion UI contracts", () => {
  it("uses stable IDs for initial selection, comparisons, keys and accordion toggle", () => {
    expect(member).toContain("useState<number | null>(null)");
    expect(member).toContain("setExpanded(steps[0].id)");
    expect(member).toContain("expanded === step.id");
    expect(member).toContain("setExpanded(isOpen ? null : step.id)");
    expect(member).toContain("key={step.id}");
    expect(member).not.toMatch(/expanded === index|setExpanded\([^\n]*: index/);
  });

  it("retains the step number alongside an optional completed check", () => {
    const header = section(member, "<h2>", "</h2>");
    expect(header).toContain("{index + 1}");
    expect(header).toContain("isCompleted && <CheckCircle2");
    expect(header).toContain("（完了済み）");
    expect(header).not.toMatch(/isCompleted\s*\?\s*<CheckCircle2/);
  });

  it("links a semantic heading button to a persistent, hidden-or-open panel", () => {
    expect(member).toContain("`setup-step-${step.id}-header`");
    expect(member).toContain("`setup-step-${step.id}-panel`");
    const accordion = elements(member, "button").find((node) => attrs(node).has("aria-expanded"));
    expect(accordion).toBeDefined();
    const attributes = attrs(accordion!);
    expect(attributes.get("type")).toBe('"button"');
    expect(attributes.get("id")).toBe("{headerId}");
    expect(attributes.get("aria-expanded")).toBe("{isOpen}");
    expect(attributes.get("aria-controls")).toBe("{panelId}");
    const panel = elements(member, "div").find((node) => attrs(node).get("id") === "{panelId}");
    expect(attrs(panel!).get("role")).toBe('"region"');
    expect(attrs(panel!).get("aria-labelledby")).toBe("{headerId}");
    expect(attrs(panel!).get("hidden")).toBe("{!isOpen}");
  });

  it("keeps plain-text notices, access code, links and media only inside open panels", () => {
    const body = section(member, "{isOpen && (", "</nav>");
    expect(body).toContain("{step.description}");
    expect(body).toContain("whitespace-pre-line");
    expect(body).toContain("参加コード");
    expect(body).toContain("{step.accessCode}");
    expect(body).toContain("{displayActions.map");
    expect(body).toContain("src={step.imageUrl}");
    expect(body).toContain("src={step.videoUrl}");
    expect(member).not.toMatch(/dangerouslySetInnerHTML|Streamdown|ReactMarkdown|<Textarea|<Input/);
  });

  it("uses validated shared actions, with a safe legacy fallback only when no actions are available", () => {
    expect(member).toContain('from "@shared/setupActions"');
    expect(member).toContain("parseSetupActions(step.actions)");
    expect(member).toContain("actions.length > 0 ? actions :");
    expect(member).toContain("legacyUrl && isSafeSetupUrl(legacyUrl)");
    expect(member).toContain('label: step.linkLabel || "詳細を見る"');
    expect(member).not.toMatch(/JSON\.parse\(step\.actions/);
  });

  it("uses regular hyperlinks: internal routes and hashes same-tab, external https new-tab protected", () => {
    const links = elements(member, "a");
    expect(links).toHaveLength(1);
    const attributes = attrs(links[0]);
    expect(attributes.get("href")).toBe("{action.url}");
    expect(attributes.get("target")).toBe('{isExternal ? "_blank" : undefined}');
    expect(attributes.get("rel")).toBe('{isExternal ? "noopener noreferrer" : undefined}');
    expect(member).toContain('const isExternal = !action.url.startsWith("/")');
    expect(member).toContain("（新しいタブで開きます）");
    expect(member).not.toMatch(/from "wouter"|<Link\b|window\.open|preventDefault/);
  });

  it("provides three-column icon tiles, mapping every supported icon to Lucide", () => {
    expect(member).toContain('step.actionStyle === "icons"');
    expect(member).toContain("grid grid-cols-3");
    expect(member).toContain("const Icon = actionIcons[action.icon]");
    for (const icon of icons) expect(member).toMatch(new RegExp(`\\b${icon}: [A-Z]`));
    expect(elements(member, "img")).toHaveLength(1);
    expect(attrs(elements(member, "img")[0]).get("src")).toBe("{step.imageUrl}");
    expect(member).not.toMatch(/https?:\/\/|8888|dangerouslySetInnerHTML/);
  });

  it("preserves mobile-sized button and hyperlink touch targets with visible keyboard focus", () => {
    for (const tag of ["button", "a"]) {
      for (const element of elements(member, tag)) {
        expect(attrs(element).get("className")).toContain("min-h-11");
        expect(attrs(element).get("className")).toContain("focus-visible:");
      }
    }
  });

  it("preserves completion, counts, settings, and invalidates the dashboard-shared progress key", () => {
    expect(member).toContain("trpc.setup.myProgress.useQuery()");
    expect(member).toContain("utils.setup.myProgress.invalidate()");
    expect(member).not.toContain("utils.setup.list.invalidate()");
    expect(member).not.toContain("utils.auth.me.invalidate()");
    expect(member).toContain("completedStepIds.has(step.id)");
    expect(member).toContain("completedCount === steps?.length");
    expect(member).toContain("progress?.completionMessage");
    expect(member).toContain("toggleCompletion.mutate({ setupStepId: step.id })");
    expect(member).toContain("aria-pressed={isCompleted}");
    expect(member).toContain("disabled={toggleCompletion.isPending || progressLoading || progressError}");
    expect(member).toContain("完了済み（タップで取消）");
  });

  it("distinguishes step loading, step errors, empty results and progress errors with retry", () => {
    expect(member).toContain("isLoading ? (");
    expect(member).toContain(") : isError ? (");
    expect(member).toContain(") : !steps?.length ? (");
    expect(member).toContain("準備ステップはただいま準備中です。");
    expect(member).toContain("void refetchSteps()");
    expect(member).toContain("void refetchProgress()");
    expect(member).toContain("progressError && !isError");
    expect(member).toContain("onError:");
    expect(member).toContain('role="alert"');
  });
});

describe("admin setup multi-action editor UI contracts", () => {
  it("loads all editable properties while preserving legacy image, video and link fields", () => {
    expect(admin).toContain("actions: SetupAction[]; accessCode: string; actionStyle: \"buttons\" | \"icons\"");
    expect(admin).toContain("isPublished: boolean");
    const edit = section(admin, "const openEdit =", "const updateAction =");
    for (const field of ["title", "description", "videoUrl", "imageUrl", "linkUrl", "linkLabel", "sortOrder", "accessCode", "actionStyle", "isPublished"]) {
      expect(edit).toContain(`step.${field}`);
    }
    expect(edit).toContain("parseSetupActions(step.actions)");
  });

  it("allows up to six labelled actions to be added, modified and removed without JSON editing", () => {
    expect(admin).toContain("current.actions.length >= 6 ? current");
    expect(admin).toContain("disabled={form.actions.length >= 6}");
    expect(admin).toContain("current.actions.map");
    expect(admin).toContain("current.actions.filter((_, i) => i !== index)");
    expect(admin).toContain("リンク（最大6件）");
    for (const field of ["label", "url", "icon"]) {
      expect(admin).toContain(`htmlFor={\`setup-action-\${index}-${field}\`}`);
      expect(admin).toContain(`id={\`setup-action-\${index}-${field}\`}`);
    }
    expect(admin).toContain("setupActionsSchema.safeParse(form.actions)");
    expect(admin).toContain("if (!parsedActions.success)");
    expect(admin).not.toMatch(/JSON\.stringify|JSON\.parse/);
  });

  it("uses meaningful English enum values in native selects, without empty SelectItems", () => {
    expect(admin).toContain("setupActionSchema.shape.icon.unwrap().options.map");
    expect(admin).toContain("<option key={icon} value={icon}>{iconLabels[icon]}</option>");
    for (const icon of icons) expect(admin).toMatch(new RegExp(`\\b${icon}: "`));
    const selects = elements(admin, "select");
    expect(selects).toHaveLength(2);
    expect(admin).toContain('<option value="buttons">ボタン</option>');
    expect(admin).toContain('<option value="icons">アイコン（3列）</option>');
    expect(admin).not.toMatch(/SelectItem|<option\s+value=""/);
  });

  it("edits descriptions as plain multiline text and access code as optional text", () => {
    const textareas = elements(admin, "Textarea");
    expect(textareas.some((node) => attrs(node).get("id") === '"setup-description"')).toBe(true);
    expect(textareas.some((node) => attrs(node).get("id") === '"setup-completion-message"')).toBe(true);
    const code = elements(admin, "Input").find((node) => attrs(node).get("id") === '"setup-access-code"');
    expect(attrs(code!).get("type")).toBe('"text"');
    expect(attrs(code!).get("value")).toBe("{form.accessCode}");
    expect(attrs(code!).get("maxLength")).toBe("{64}");
    expect(admin).not.toMatch(/8888|openchat\.line\.me|apps\.apple\.com|play\.google\.com|instagram\.com/);
  });

  it("sends validated action arrays and explicit empty code, display style and publication state", () => {
    const payload = section(admin, "const payload = {", "upsertMutation.mutate(payload)");
    expect(payload).toContain("actions: parsedActions.data");
    expect(payload).toContain("accessCode: form.accessCode");
    expect(payload).toContain("actionStyle: form.actionStyle");
    expect(payload).toContain("isPublished: form.isPublished");
    expect(payload).not.toMatch(/accessCode:[^\n]*(undefined|\|\|)/);
    for (const field of ["description", "videoUrl", "imageUrl", "linkUrl", "linkLabel"]) expect(payload).toContain(`${field}: form.${field}`);
    expect(admin).toContain("isSafeSetupUrl(form.linkUrl.trim())");
  });

  it("defaults to published steps, offers archived steps and edits publication state", () => {
    expect(admin).toContain("const [showUnpublished, setShowUnpublished] = useState(false)");
    expect(admin).toContain("showUnpublished || step.isPublished");
    const checkbox = elements(admin, "input").find((node) => attrs(node).get("id") === '"setup-is-published"');
    expect(attrs(checkbox!).get("type")).toBe('"checkbox"');
    expect(attrs(checkbox!).get("checked")).toBe("{form.isPublished}");
    expect(admin).toContain('id="setup-show-unpublished"');
    expect(admin).toContain("非公開のステップも表示する");
    expect(admin).toContain('step.isPublished ? "公開中" : "非公開"');
  });

  it("keeps completion-message editing, useful empty/error states and mobile cards", () => {
    expect(admin).toContain("trpc.setup.settings.useQuery()");
    expect(admin).toContain("trpc.setup.updateSettings.useMutation");
    expect(admin).toContain("updateSettingsMutation.mutate({ completionMessage:");
    expect(admin).toContain("公開中のステップはありません。");
    expect(admin).toContain("ステップを読み込めませんでした。");
    expect(admin).toContain("space-y-3 sm:hidden");
    expect(admin).toContain("hidden sm:block");
    expect(admin).toContain("visibleSteps.map");
    expect(admin).toContain("max-h-[90dvh] overflow-y-auto");
    expect(admin).toContain("min-h-11");
    expect(admin).toContain("aria-label={`${step.title}を編集`}");
  });
});

describe("shared setup action validation consumed by both UIs", () => {
  it("allows internal routes including hashes and secure external destinations", () => {
    for (const url of ["/profile", "/videos#favorites", "/videos#ranking", "https://example.com/path#section"]) {
      expect(isSafeSetupUrl(url)).toBe(true);
      expect(parseSetupActions(JSON.stringify([{ ...action, url }]))).toEqual([{ ...action, url }]);
    }
  });

  it("blocks unsafe protocols, protocol-relative paths, credentials and control-character links", () => {
    for (const url of ["javascript:alert(1)", "data:text/html,test", "http://example.com", "//example.com", "/\\example.com", "/pro\nfile", "https://user:pass@example.com", "https://example.com/\tpath", "#favorites", ""]) {
      expect(isSafeSetupUrl(url)).toBe(false);
      expect(parseSetupActions(JSON.stringify([{ ...action, url }]))).toEqual([]);
    }
  });

  it("supports the full icon enum and six links, rejecting seven", () => {
    for (const icon of icons) expect(parseSetupActions(JSON.stringify([{ ...action, icon }]))).toEqual([{ ...action, icon }]);
    const six = Array.from({ length: 6 }, (_, index) => ({ ...action, label: `リンク ${index + 1}` }));
    expect(setupActionsSchema.safeParse(six).success).toBe(true);
    expect(parseSetupActions(JSON.stringify(six))).toHaveLength(6);
    expect(parseSetupActions(JSON.stringify([...six, action]))).toEqual([]);
  });

  it("handles missing, malformed and invalid legacy JSON without crashing", () => {
    for (const raw of [undefined, null, "", "not json", "{}", "[]", JSON.stringify([{ ...action, icon: "unknown" }]), JSON.stringify([{ ...action, label: "" }]), JSON.stringify([{ ...action, extra: "unexpected" }])]) {
      expect(parseSetupActions(raw)).toEqual([]);
    }
    expect(parseSetupActions(JSON.stringify([{ label: " ラベル ", url: " /profile " }]))).toEqual([{ label: "ラベル", url: "/profile", icon: "link" }]);
  });
});
