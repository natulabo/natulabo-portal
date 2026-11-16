import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// No auth/router imports, browser, filesystem images, or real storage calls.
vi.mock("@/components/AdminLayout", () => ({ default: () => null }));
vi.mock("@/lib/trpc", () => ({ trpc: {} }));

import {
  MAX_EXCLUSIVE_THUMBNAIL_BYTES,
  uploadExclusiveThumbnail,
  validateExclusiveThumbnail,
} from "../client/src/pages/admin/AdminExclusiveContents";

const source = readFileSync(
  new URL(
    "../client/src/pages/admin/AdminExclusiveContents.tsx",
    import.meta.url
  ),
  "utf8"
);
const fileSource = ts.createSourceFile(
  "AdminExclusiveContents.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX
);
function elements(tag: string) {
  const found: (ts.JsxOpeningElement | ts.JsxSelfClosingElement)[] = [];
  function visit(node: ts.Node) {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(fileSource) === tag
    )
      found.push(node);
    ts.forEachChild(node, visit);
  }
  visit(fileSource);
  return found;
}
function attrs(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
  return new Map(
    node.attributes.properties
      .filter(ts.isJsxAttribute)
      .map(attribute => [
        attribute.name.getText(fileSource),
        attribute.initializer?.getText(fileSource) ?? "true",
      ])
  );
}
function section(from: string, until: string) {
  const start = source.indexOf(from);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf(until, start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

// Plain metadata + harmless base64 text, deliberately not image/photo contents.
const fixtureBase64 = Buffer.from("thumbnail-contract-fixture").toString(
  "base64"
);
const fakeFile = (type = "image/png", size = 123): File =>
  ({ name: "fixture.png", type, size }) as File;
const uploaded = {
  url: "https://storage.example.test/exclusive/thumb.png",
  key: "exclusive/thumb.png",
  success: true as const,
};

class MockFileReader {
  static instances: MockFileReader[] = [];
  static mode: "success" | "error" | "abort" | "invalid" | "empty" | "throw" =
    "success";
  result: string | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  onprogress:
    | ((event: {
        loaded: number;
        total: number;
        lengthComputable: boolean;
      }) => void)
    | null = null;
  constructor() {
    MockFileReader.instances.push(this);
  }
  readAsDataURL(file: File) {
    if (MockFileReader.mode === "throw") throw new Error("read failure");
    queueMicrotask(() => {
      if (MockFileReader.mode === "error") {
        this.onerror?.();
        return;
      }
      if (MockFileReader.mode === "abort") {
        this.onabort?.();
        return;
      }
      this.onprogress?.({ loaded: 50, total: 100, lengthComputable: true });
      this.result =
        MockFileReader.mode === "invalid"
          ? "not-a-data-url"
          : `data:${file.type};base64,${MockFileReader.mode === "empty" ? "" : fixtureBase64}`;
      this.onload?.();
    });
  }
}

beforeEach(() => {
  MockFileReader.instances = [];
  MockFileReader.mode = "success";
  vi.stubGlobal("FileReader", MockFileReader);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("exclusive thumbnail upload helper contract (synthetic metadata only)", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])(
    "reads %s asynchronously and uploads prefix-free base64 with the exact MIME",
    async mimeType => {
      const phases: string[] = [];
      const upload = vi.fn(async input => {
        phases.push("mutation");
        expect(input).toEqual({ base64: fixtureBase64, mimeType });
        expect(input.base64).not.toContain("data:");
        expect(input.base64).not.toContain(",");
        return uploaded;
      });
      const progress = vi.fn();
      const promise = uploadExclusiveThumbnail(
        fakeFile(mimeType),
        upload,
        phase => phases.push(phase),
        progress
      );
      expect(upload).not.toHaveBeenCalled();
      expect(phases).toEqual(["reading"]);
      await expect(promise).resolves.toEqual(uploaded);
      expect(phases).toEqual(["reading", "uploading", "mutation"]);
      expect(progress).toHaveBeenCalledWith(50);
      expect(upload).toHaveBeenCalledTimes(1);
      expect(MockFileReader.instances[0]).toMatchObject({
        onload: null,
        onerror: null,
        onabort: null,
        onprogress: null,
      });
    }
  );

  it("accepts exactly 5 MiB and rejects larger or empty files before reading or mutation", async () => {
    expect(MAX_EXCLUSIVE_THUMBNAIL_BYTES).toBe(5 * 1024 * 1024);
    expect(
      validateExclusiveThumbnail(
        fakeFile("image/png", MAX_EXCLUSIVE_THUMBNAIL_BYTES)
      )
    ).toBe("image/png");
    const upload = vi.fn(async () => uploaded);
    for (const size of [0, -1, MAX_EXCLUSIVE_THUMBNAIL_BYTES + 1]) {
      await expect(
        uploadExclusiveThumbnail(fakeFile("image/png", size), upload)
      ).rejects.toThrow("5MB以下");
    }
    expect(MockFileReader.instances).toHaveLength(0);
    expect(upload).not.toHaveBeenCalled();
  });

  it.each([
    "image/gif",
    "image/svg+xml",
    "image/jpg",
    "application/octet-stream",
    "",
  ])(
    "rejects unsupported MIME %s without trying to read/upload",
    async mimeType => {
      const upload = vi.fn(async () => uploaded);
      await expect(
        uploadExclusiveThumbnail(fakeFile(mimeType), upload)
      ).rejects.toThrow("JPEG・PNG・WebP");
      expect(MockFileReader.instances).toHaveLength(0);
      expect(upload).not.toHaveBeenCalled();
    }
  );

  it.each(["error", "abort", "invalid", "empty", "throw"] as const)(
    "propagates FileReader %s, skips the mutation, and clears event handlers",
    async mode => {
      MockFileReader.mode = mode;
      const upload = vi.fn(async () => uploaded);
      await expect(
        uploadExclusiveThumbnail(fakeFile(), upload)
      ).rejects.toThrow();
      expect(upload).not.toHaveBeenCalled();
      expect(MockFileReader.instances[0]).toMatchObject({
        onload: null,
        onerror: null,
        onabort: null,
        onprogress: null,
      });
    }
  );

  it("propagates an API failure and permits a clean retry returning the actual storage URL", async () => {
    const upload = vi
      .fn()
      .mockRejectedValueOnce(new Error("storage unavailable"))
      .mockResolvedValueOnce(uploaded);
    await expect(uploadExclusiveThumbnail(fakeFile(), upload)).rejects.toThrow(
      "storage unavailable"
    );
    await expect(uploadExclusiveThumbnail(fakeFile(), upload)).resolves.toEqual(
      uploaded
    );
    expect(upload).toHaveBeenCalledTimes(2);
    for (const [input] of upload.mock.calls)
      expect(input).toEqual({ base64: fixtureBase64, mimeType: "image/png" });
  });

  it("rejects incomplete API success instead of accepting an empty thumbnail URL", async () => {
    const upload = vi.fn(async () => ({ ...uploaded, url: "" }));
    await expect(uploadExclusiveThumbnail(fakeFile(), upload)).rejects.toThrow(
      "アップロード結果"
    );
  });
});

describe("exclusive content admin thumbnail UI contracts", () => {
  it("has one labelled JPEG/PNG/WebP file picker, and no thumbnail URL textbox", () => {
    const picker = elements("Input").find(
      node => attrs(node).get("type") === '"file"'
    );
    expect(picker).toBeDefined();
    expect(attrs(picker!).get("id")).toBe('"exclusive-thumbnail"');
    expect(attrs(picker!).get("accept")).toBe(
      '"image/jpeg,image/png,image/webp"'
    );
    expect(attrs(picker!).get("disabled")).toBe("{busy}");
    expect(
      elements("Label").some(
        node => attrs(node).get("htmlFor") === '"exclusive-thumbnail"'
      )
    ).toBe(true);
    expect(source).not.toContain("サムネイル画像URL");
    expect(
      elements("Input").filter(node => attrs(node).get("type") === '"url"')
    ).toHaveLength(1);
    expect(source).not.toMatch(
      /value=\{form\.thumbnailUrl\}|URL\.createObjectURL|as any|@ts-ignore/
    );
  });

  it("uploads through the new real mutation and previews/persists only its returned URL", () => {
    expect(source).toContain(
      "trpc.exclusiveContent.uploadThumbnail.useMutation()"
    );
    expect(source).toContain("uploadThumbnail.mutateAsync(input)");
    const success = section(
      "const startThumbnailUpload =",
      "} catch (error)"
    );
    expect(success).toContain("thumbnailUrl: result.url");
    expect(success).not.toContain("upsert.mutate");
    const preview = elements("img")[0];
    expect(attrs(preview).get("src")).toBe("{form.thumbnailUrl}");
    expect(attrs(preview).get("alt")).toContain("プレビュー");
    const submit = section("const submit =", "const grant =");
    expect(submit).toContain("thumbnailUrl: form.thumbnailUrl || null");
  });

  it("retains an existing thumbnail when editing and never mutates/closes/saves in the upload failure path", () => {
    const edit = section("const openEdit =", "const changeOpen =");
    expect(edit).toContain('thumbnailUrl: content.thumbnailUrl ?? ""');
    const failure = section("} catch (error) {", "} finally {");
    expect(failure).toContain("setThumbnailError(message)");
    expect(failure).not.toMatch(/setForm\(|setOpen\(|upsert\.mutate/);
    expect(source).toContain("サムネイルは変更されていません。");
    expect(source).toContain('role="alert"');
    expect(source).toContain("startThumbnailUpload(thumbnailFile)");
    expect(source).toContain("onClick={resetThumbnailSelection}");
  });

  it("locks synchronously across both FileReader and mutation to avoid stale async form races", () => {
    const start = section(
      "const startThumbnailUpload =",
      "const removeThumbnail ="
    );
    expect(start).toContain(
      "if (uploadLock.current || upsert.isPending) return"
    );
    expect(start.indexOf("uploadLock.current = true")).toBeLessThan(
      start.indexOf("await uploadExclusiveThumbnail")
    );
    expect(start).toContain("setUploadPending(true)");
    expect(start).toContain("uploadLock.current = false");
    expect(start).toContain("if (!mounted.current) return");
    expect(start).toContain("if (mounted.current) setUploadPending(false)");
    expect(source).toMatch(/return\s*\(\)\s*=>\s*{\s*mounted\.current\s*=\s*false;\s*}/);
    const submit = section("const submit =", "const grant =");
    expect(submit).toContain(
      "if (uploadLock.current || busy || thumbnailError)"
    );
    expect(submit.indexOf("return;")).toBeLessThan(
      submit.indexOf("upsert.mutate")
    );
    expect(source).toContain(
      "if (file && !uploadLock.current && !upsert.isPending)"
    );
    expect(source).toContain('event.target.value = ""');
    expect(source).toContain("disabled={busy || !!thumbnailError}");
  });

  it("blocks cancel, Escape/outside close and form changes until upload/save completes", () => {
    const close = section("const changeOpen =", "const startThumbnailUpload =");
    expect(close).toContain("if (uploadLock.current || upsert.isPending)");
    expect(close.indexOf("return;")).toBeLessThan(
      close.indexOf("setOpen(nextOpen)")
    );
    expect(attrs(elements("Dialog")[0]).get("onOpenChange")).toBe(
      "{changeOpen}"
    );
    expect(attrs(elements("DialogContent")[0]).get("showCloseButton")).toBe(
      "{false}"
    );
    expect(attrs(elements("fieldset")[0]).get("disabled")).toBe("{busy}");
    const cancel = elements("Button").find(
      node => attrs(node).get("onClick") === "{() => changeOpen(false)}"
    );
    expect(attrs(cancel!).get("disabled")).toBe("{busy}");
  });

  it("explicitly clears the thumbnail, with a remove button, instead of omitting an empty upsert field", () => {
    const remove = section("const removeThumbnail =", "const submit =");
    expect(remove).toContain(
      "if (uploadLock.current || upsert.isPending) return"
    );
    expect(remove).toContain('thumbnailUrl: ""');
    expect(remove).toContain("resetThumbnailSelection()");
    const button = elements("Button").find(
      node => attrs(node).get("onClick") === "{removeThumbnail}"
    );
    expect(attrs(button!).get("type")).toBe('"button"');
    expect(attrs(button!).get("disabled")).toBe("{busy}");
    expect(source).toContain("サムネイルを削除");
    expect(source).not.toContain(
      "thumbnailUrl: form.thumbnailUrl || undefined"
    );
  });

  it("announces reading/uploading progress and keeps every admin button at least 44px tall", () => {
    const status = elements("div").find(node => attrs(node).get("role") === '"status"');
    expect(status).toBeDefined();
    expect(attrs(status!).get("aria-live")).toBe('"polite"');
    expect(source).toContain("画像を読み込み中…");
    expect(source).toContain("画像をアップロード中…");
    expect(attrs(elements("progress")[0]).get("value")?.replace(/\s+/g, "")).toBe(
      '{uploadPhase==="reading"?readProgress:undefined}'
    );
    for (const button of elements("Button"))
      expect(attrs(button).get("className")).toContain("min-h-11");
  });

  it("preserves required metadata, eight-character passcode validation, approval controls and change notice", () => {
    const passcode = elements("Input").find(
      node => attrs(node).get("id") === '"exclusive-passcode"'
    );
    expect(attrs(passcode!).get("type")).toBe('"password"');
    expect(attrs(passcode!).get("minLength")).toBe("{8}");
    expect(attrs(passcode!).get("required")).toBe("{!editId}");
    expect(source).toContain(
      "閲覧者は新しいパスコードを再入力する必要があります。"
    );
    const submit = section("const submit =", "const grant =");
    for (const field of [
      "title",
      "description",
      "videoUrl",
      "accessMode",
      "passcode",
      "isPublished",
      "sortOrder",
    ]) {
      expect(submit).toContain(`${field}: form.${field}`);
    }
    expect(source).toContain('editId && form.accessMode === "admin_approval"');
    expect(source).toContain("trpc.exclusiveContent.setAccess.useMutation");
    expect(source).toContain(
      "contentId: editId, userId: Number(memberId), approved"
    );
    expect(source).toContain("grant(true)");
    expect(source).toContain("grant(false)");
  });
});
