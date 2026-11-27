import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { readFileSync } from "node:fs";
import type { SQL } from "drizzle-orm";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), storagePut: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.getDb }));
vi.mock("./storage", () => ({ storagePut: mocks.storagePut }));
import {
  assertOwnedSubmissionImage,
  MAX_SUBMISSION_IMAGE_BYTES,
  submissionRouter,
  validateSubmissionImage,
  parseSubmissionLines,
} from "./submissions";

type Row = Record<string, any>;
let rows: Row[];
let capturedInsert: Row | undefined;
let capturedUpdate: Row | undefined;
let capturedSelect: Record<string, unknown> | undefined;
let capturedWhere: ReturnType<MySqlDialect["sqlToQuery"]> | undefined;
const dialect = new MySqlDialect();

/** A deterministic in-memory Drizzle double that evaluates the actual WHERE SQL.
 * There are no production connections or DB writes in these tests. */
function matches(row: Row, condition: SQL | undefined) {
  if (!condition) return true;
  const query = dialect.sqlToQuery(condition);
  capturedWhere = query;
  const columns = [
    ...query.sql.matchAll(/`content_submissions`\.`([^`]+)` = \?/g),
  ].map(match => match[1]);
  if (columns.length !== query.params.length)
    throw new Error(`Unexpected test SQL: ${query.sql}`);
  return columns.every((column, index) => row[column] === query.params[index]);
}
function fakeDb() {
  return {
    insert: () => ({
      values: (value: Row) => ({
        $returningId: async () => {
          capturedInsert = value;
          const id = rows.length + 1;
          rows.push({
            id,
            ...value,
            reviewNote: null,
            reviewedBy: null,
            reviewedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          return [{ id }];
        },
      }),
    }),
    select: (projection?: Record<string, any>) => {
      capturedSelect = projection;
      return {
        from: () => ({
          where: (condition: SQL) => {
            const filtered = rows.filter(row => matches(row, condition));
            const selected = projection?.count
              ? [{ count: filtered.length }]
              : projection
                ? filtered.map(row =>
                    Object.fromEntries(
                      Object.entries(projection).map(([key, column]) => [
                        key,
                        row[column.name],
                      ])
                    )
                  )
                : filtered.map(row => ({ ...row }));
            return {
              orderBy: async () => selected,
              then: (resolve: (value: Row[]) => unknown) =>
                Promise.resolve(selected).then(resolve),
            };
          },
        }),
      };
    },
    update: () => ({
      set: (value: Row) => ({
        where: async (condition: SQL) => {
          capturedUpdate = value;
          const filtered = rows.filter(row => matches(row, condition));
          filtered.forEach(row => Object.assign(row, value));
          return [{ affectedRows: filtered.length }];
        },
      }),
    }),
  };
}
function caller(role: "admin" | "user" | null = "user", id = 7) {
  return submissionRouter.createCaller({
    user: role ? ({ id, role } as TrpcContext["user"]) : null,
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}
const testimonial = {
  kind: "testimonial" as const,
  title: "私の体験談",
  category: "家族",
  authorName: "なつ",
  authorLabel: "愛用歴3年",
  content: "日々の香りの楽しみ方です。",
  rightsConsent: true as const,
  privacyConsent: true as const,
};
const recipe = {
  ...testimonial,
  kind: "recipe" as const,
  category: "アロマ",
  ingredients: ["ラベンダー 3滴", "精製水 50ml"],
  steps: ["材料を容器に入れる", "よく混ぜる"],
  tips: "使用上の注意を確認してください",
};
const uuid = "12345678-1234-4123-8123-123456789abc";
function png() {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6F4AAAAAASUVORK5CYII=",
    "base64"
  );
}
function pngInput() {
  return {
    filename: "写真.png",
    mimeType: "image/png" as const,
    base64: png().toString("base64"),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  rows = [];
  capturedInsert = undefined;
  capturedUpdate = undefined;
  capturedSelect = undefined;
  capturedWhere = undefined;
  mocks.getDb.mockResolvedValue(fakeDb());
  mocks.storagePut.mockImplementation(async (key: string) => ({
    key,
    url: `/manus-storage/${key.replace(/\.(png|jpg|webp)$/, "_abcdef12.$1")}`,
  }));
});

describe("掲載申請の権限・公開境界", () => {
  it("未ログインでは投稿・本人一覧・掲載一覧・写真保存を使用できない", async () => {
    const guest = caller(null);
    await expect(guest.submit(testimonial)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(guest.mine()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      guest.published({ kind: "testimonial" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(guest.uploadImage(pngInput())).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(mocks.storagePut).not.toHaveBeenCalled();
  });
  it.each([null, "user"] as const)(
    "管理者以外（%s）は審査・全件一覧・未承認件数を使用できない",
    async role => {
      await expect(caller(role).adminList()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(caller(role).pendingCount()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        caller(role).review({ id: 1, status: "approved" })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(mocks.getDb).not.toHaveBeenCalled();
    }
  );
  it("本人IDはサーバー付与、pending固定で写真なしでも申請可能", async () => {
    await expect(caller("user", 42).submit(testimonial)).resolves.toEqual({
      id: 1,
      status: "pending",
    });
    expect(capturedInsert).toMatchObject({
      userId: 42,
      status: "pending",
      imageUrl: null,
      ingredients: null,
      steps: null,
    });
    expect(capturedInsert).not.toHaveProperty("rightsConsent");
    expect(capturedInsert).not.toHaveProperty("reviewedBy");
    await expect(caller("admin").pendingCount()).resolves.toBe(1);
    await expect(caller().published({ kind: "testimonial" })).resolves.toEqual(
      []
    );
  });
  it.each([
    { userId: 99 },
    { status: "approved" },
    { reviewedBy: 1 },
    { reviewedAt: new Date() },
  ])("クライアントの管理属性を拒否 %j", async extra => {
    await expect(
      caller().submit({ ...testimonial, ...extra } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
  it("使用許可・公開同意をAPIでも必須にする", async () => {
    await expect(
      caller().submit({ ...testimonial, rightsConsent: false } as any)
    ).rejects.toThrow();
    await expect(
      caller().submit({ ...testimonial, privacyConsent: false } as any)
    ).rejects.toThrow();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
  it.each([
    { content: "  " },
    { title: "  " },
    { authorName: "" },
    { title: "a".repeat(201) },
    { content: "a".repeat(8001) },
    { category: "不正" },
    { authorLabel: "a".repeat(101) },
  ])("本文・掲載名・最大長・カテゴリを検証 %j", async invalid => {
    await expect(
      caller().submit({ ...testimonial, ...invalid })
    ).rejects.toThrow();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
  it("材料と手順をJSON配列文字列として保存し、空欄や上限超過を拒否する", async () => {
    await caller().submit(recipe);
    expect(capturedInsert?.ingredients).toBe(
      JSON.stringify(recipe.ingredients)
    );
    expect(capturedInsert?.steps).toBe(JSON.stringify(recipe.steps));
    for (const invalid of [
      { ingredients: [] },
      { steps: [] },
      { ingredients: [" "] },
      { ingredients: ["a".repeat(201)] },
      { steps: Array(31).fill("step") },
    ]) {
      await expect(
        caller().submit({ ...recipe, ...invalid })
      ).rejects.toThrow();
    }
  });
  it("mineは本人分のみ、他会員ID指定で取得不可、審査者やアカウントIDを返さない", async () => {
    await caller("user", 7).submit(testimonial);
    await caller("user", 8).submit({ ...testimonial, title: "別会員" });
    await caller("user", 7).submit(recipe);
    const mine = await caller("user", 7).mine({ kind: "testimonial" });
    expect(mine).toHaveLength(1);
    expect(mine[0].title).toBe(testimonial.title);
    expect(capturedWhere?.params).toEqual([7, "testimonial"]);
    expect(mine[0]).not.toHaveProperty("userId");
    expect(mine[0]).not.toHaveProperty("reviewedBy");
    await expect(caller().mine({ userId: 8 } as any)).rejects.toThrow();
  });
  it("管理者の承認後のみ掲載、公開IDは負数・個人/審査属性は投影でも応答でも除外", async () => {
    await caller().submit(testimonial);
    await caller().submit({ ...testimonial, title: "未承認" });
    await caller().submit(recipe);
    await caller("admin", 51).review({
      id: 1,
      status: "approved",
      reviewNote: "非公開コメント",
    });
    expect(capturedUpdate).toMatchObject({
      reviewedBy: 51,
      status: "approved",
      reviewNote: "非公開コメント",
    });
    expect(capturedWhere?.params).toEqual([1, "pending"]);
    const published = await caller().published({ kind: "testimonial" });
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      id: -1,
      title: testimonial.title,
      authorName: "なつ",
    });
    for (const privateField of [
      "userId",
      "email",
      "reviewNote",
      "reviewedBy",
      "reviewedAt",
      "status",
    ]) {
      expect(capturedSelect).not.toHaveProperty(privateField);
      expect(published[0]).not.toHaveProperty(privateField);
    }
    expect(capturedWhere?.params).toEqual(["approved", "testimonial"]);
    await expect(caller("admin").pendingCount()).resolves.toBe(2);
    const own = await caller().mine();
    expect(own.find(row => row.id === 1)?.reviewNote).toBe("非公開コメント");
  });
  it("レシピも承認済みだけ負数IDと材料・手順配列で返す", async () => {
    await caller().submit(recipe);
    await caller("admin").review({ id: 1, status: "approved" });
    await expect(caller().published({ kind: "recipe" })).resolves.toMatchObject(
      [
        {
          id: -1,
          ingredients: recipe.ingredients,
          steps: recipe.steps,
          tips: recipe.tips,
        },
      ]
    );
  });
  it("見送りは未公開、二度目の承認/見送りはCONFLICTで状態を変えない", async () => {
    await caller().submit(testimonial);
    await caller("admin", 55).review({
      id: 1,
      status: "rejected",
      reviewNote: "個人情報を削除してください",
    });
    await expect(caller().published({ kind: "testimonial" })).resolves.toEqual(
      []
    );
    await expect(
      caller("admin").review({ id: 1, status: "approved" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      caller("admin").review({ id: 1, status: "rejected" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(rows[0].status).toBe("rejected");
    expect(rows[0].reviewedBy).toBe(55);
    await expect(caller("admin").pendingCount()).resolves.toBe(0);
  });
  it("同時承認は条件付き更新で一度だけ成功し二重公開しない", async () => {
    await caller().submit(testimonial);
    const results = await Promise.allSettled([
      caller("admin", 1).review({ id: 1, status: "approved" }),
      caller("admin", 2).review({ id: 1, status: "approved" }),
    ]);
    expect(
      results.filter(result => result.status === "fulfilled")
    ).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(
      1
    );
    const published = await caller().published({ kind: "testimonial" });
    expect(published).toHaveLength(1);
    expect(rows).toHaveLength(1);
    await expect(
      caller("admin").review({ id: 999, status: "approved" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("管理一覧は審査状態・種類フィルターに従う", async () => {
    await caller().submit(testimonial);
    await caller().submit(recipe);
    await caller("admin").review({ id: 1, status: "approved" });
    const pending = await caller("admin").adminList({
      status: "pending",
      kind: "recipe",
    });
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      id: 2,
      ingredients: recipe.ingredients,
    });
    await expect(caller("admin").adminList()).resolves.toHaveLength(2);
  });
  it("DB接続不可は成功として返さない", async () => {
    mocks.getDb.mockResolvedValue(null);
    await expect(caller().submit(testimonial)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    await expect(
      caller().published({ kind: "testimonial" })
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
});

describe("会員写真アップロード", () => {
  it("本人に束縛したUUIDキーと検証済みバッファでstoragePutする", async () => {
    const result = await caller("user", 42).uploadImage(pngInput());
    expect(mocks.storagePut).toHaveBeenCalledWith(
      expect.stringMatching(/^submissions\/42\/[0-9a-f-]{36}\.png$/),
      png(),
      "image/png"
    );
    expect(result.url).toMatch(/^\/manus-storage\/submissions\/42\/.*\.png$/);
    await expect(
      caller("user", 42).submit({ ...testimonial, imageUrl: result.url })
    ).resolves.toMatchObject({ status: "pending" });
    await expect(
      caller("user", 43).submit({ ...testimonial, imageUrl: result.url })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it.each([
    { filename: "x.svg", base64: Buffer.from("<svg />").toString("base64") },
    { filename: "../x.png" },
    { filename: "x\\x.png" },
    { filename: "x\u0000.png" },
    { base64: "not base64!" },
    { base64: "data:image/png;base64,AAAA" },
    {
      base64: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString(
        "base64"
      ),
    },
    { mimeType: "image/jpeg", filename: "x.jpg" },
    { filename: "x.jpg" },
    { base64: "" },
    { mimeType: "image/svg+xml" },
  ])("SVG・偽装・不正ペイロード/名前を保存しない %j", async invalid => {
    await expect(
      caller().uploadImage({ ...pngInput(), ...invalid } as any)
    ).rejects.toThrow();
    expect(mocks.storagePut).not.toHaveBeenCalled();
  });
  it("デコード後5MB超とbase64上限超を拒否", async () => {
    const buffer = Buffer.alloc(MAX_SUBMISSION_IMAGE_BYTES + 1);
    png().copy(buffer);
    await expect(
      caller().uploadImage({ ...pngInput(), base64: buffer.toString("base64") })
    ).rejects.toThrow();
    await expect(
      caller().uploadImage({
        ...pngInput(),
        base64: "A".repeat(8 * 1024 * 1024),
      })
    ).rejects.toThrow();
    expect(mocks.storagePut).not.toHaveBeenCalled();
  });
  it("JPEGとWebPのmagicを検証する", () => {
    expect(
      validateSubmissionImage({
        filename: "photo.jpeg",
        mimeType: "image/jpeg",
        base64: Buffer.from([255, 216, 255, 224, 0, 0, 255, 217]).toString(
          "base64"
        ),
      }).extension
    ).toBe("jpg");
    const webp = Buffer.alloc(20);
    webp.write("RIFF");
    webp.writeUInt32LE(12, 4);
    webp.write("WEBPVP8 ", 8);
    expect(
      validateSubmissionImage({
        filename: "photo.webp",
        mimeType: "image/webp",
        base64: webp.toString("base64"),
      }).extension
    ).toBe("webp");
  });
  it("任意URL・他会員・SVG・パストラバーサルを投稿に添付できない", () => {
    assertOwnedSubmissionImage(
      `/manus-storage/submissions/7/${uuid}_abcdef12.png`,
      7
    );
    assertOwnedSubmissionImage(
      `https://abc123xyz.public.blob.vercel-storage.com/submissions/7/${uuid}_abcdef12.png`,
      7
    );
    for (const url of [
      "https://example.com/image.png",
      `https://abc123xyz.public.blob.vercel-storage.com/submissions/8/${uuid}.png`,
      `https://evil.example.com/abc.public.blob.vercel-storage.com/submissions/7/${uuid}.png`,
      `/manus-storage/submissions/8/${uuid}.png`,
      `/manus-storage/submissions/7/${uuid}.svg`,
      `/manus-storage/submissions/7/../8/${uuid}.png`,
      `/manus-storage/submissions/7/${uuid}.png?x=1`,
    ]) {
      expect(() => assertOwnedSubmissionImage(url, 7)).toThrow();
    }
  });
  it("保存失敗時は内部情報を出さずにエラーを返す", async () => {
    mocks.storagePut.mockRejectedValue(new Error("secret storage credential"));
    await expect(caller().uploadImage(pngInput())).rejects.toThrow(
      "写真を保存できませんでした"
    );
  });
});

describe("掲載UIと既存データの保持", () => {
  it("レシピ8本を残し、承認済み負数IDも同じ詳細ルートで解決する", () => {
    const source = readFileSync(
      new URL("../client/src/pages/Recipes.tsx", import.meta.url),
      "utf8"
    );
    for (let id = 1; id <= 8; id++) expect(source).toContain(`id: ${id},`);
    expect(source).toContain('useRoute("/recipes/:id")');
    expect(source).toContain("allRecipes.find");
    expect(source).toContain('SubmissionForm kind="recipe"');
  });
  it("体験談は従来一覧も保持し、写真正方形と申請導線を表示する", () => {
    const source = readFileSync(
      new URL("../client/src/pages/Testimonials.tsx", import.meta.url),
      "utf8"
    );
    expect(source).toContain("trpc.testimonial.list.useQuery");
    expect(source).toContain('SubmissionForm kind="testimonial"');
    expect(source).toContain("aspect-square");
  });
  it("承認・見送りには明示的な二段階確認、全関連キャッシュ更新がある", () => {
    const source = readFileSync(
      new URL(
        "../client/src/pages/admin/AdminSubmissions.tsx",
        import.meta.url
      ),
      "utf8"
    );
    expect(source).toContain("承認を確認");
    expect(source).toContain("見送りを確認");
    expect(source).toContain("はい、承認して掲載する");
    expect(source).toContain("はい、掲載を見送る");
    for (const key of ["adminList", "pendingCount", "published", "mine"])
      expect(source).toContain(`utils.submission.${key}.invalidate()`);
  });
  it("不正/空のJSONは安全に空配列へ落とす", () => {
    expect(parseSubmissionLines(null)).toEqual([]);
    expect(parseSubmissionLines("invalid")).toEqual([]);
    expect(parseSubmissionLines("{}")).toEqual([]);
    expect(parseSubmissionLines('["one",1,null,"two"]')).toEqual([
      "one",
      "two",
    ]);
  });
});
