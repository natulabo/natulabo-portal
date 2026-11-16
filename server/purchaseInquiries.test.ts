import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import type { TrpcContext } from "./_core/context";
import {
  purchaseInquiryInputSchema,
  type PurchaseInquiryInput,
} from "../shared/purchaseInquiry";

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.getDb }));
import { purchaseInquiryRouter } from "./purchaseInquiries";

type Row = Record<string, any>;
const dialect = new MySqlDialect();
let rows: Row[];
let inserts: Row[];
let updates: Row[];
let queries: ReturnType<MySqlDialect["sqlToQuery"]>[];
let limits: number[];
let insertError: Error | undefined;
let raceRow: Row | undefined;
let fetchMock: ReturnType<typeof vi.fn>;
let sequence = 0;

/** Evaluate the real Drizzle SQL guards rather than silently accepting every update.
 * No database connection, external email call or source recipient is used. */
function matches(row: Row, condition?: SQL) {
  if (!condition) return true;
  const query = dialect.sqlToQuery(condition);
  queries.push(query);
  const clauses = Array.from(
    query.sql.matchAll(
      /`purchase_inquiries`\.`([^`]+)` (= \?|in \((?:\?,?\s*)+\))/g
    )
  );
  let paramIndex = 0;
  const result = clauses.every(clause => {
    const count = (clause[2].match(/\?/g) ?? []).length;
    const values = query.params.slice(paramIndex, paramIndex + count);
    paramIndex += count;
    return values.includes(row[clause[1]]);
  });
  // all clauses must be evaluated to check parameter consumption, including nonmatches
  const expectedParams = clauses.reduce(
    (total, clause) => total + (clause[2].match(/\?/g) ?? []).length,
    0
  );
  if (clauses.length === 0 || expectedParams !== query.params.length) {
    throw new Error(`Unsupported mock SQL: ${query.sql}`);
  }
  return result;
}

function fakeDb() {
  return {
    insert: () => ({
      values: async (value: Row) => {
        inserts.push({ ...value });
        if (raceRow) {
          rows.push({
            id: rows.length + 1,
            notificationError: null,
            notificationId: null,
            notifiedAt: null,
            ...value,
            ...raceRow,
          });
          raceRow = undefined;
          throw new Error("ER_DUP_ENTRY");
        }
        if (insertError) throw insertError;
        if (rows.some(row => row.requestId === value.requestId))
          throw new Error("ER_DUP_ENTRY");
        rows.push({
          id: rows.length + 1,
          notificationError: null,
          notificationId: null,
          notifiedAt: null,
          ...value,
        });
        return [{ affectedRows: 1 }];
      },
    }),
    select: (projection?: Row) => ({
      from: () => {
        let condition: SQL | undefined;
        let maximum: number | undefined;
        let ordered = false;
        const selected = () => {
          let filtered = rows.filter(row => matches(row, condition));
          if (projection?.count) return [{ count: filtered.length }];
          if (ordered)
            filtered = [...filtered].sort(
              (a, b) =>
                b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id
            );
          if (maximum !== undefined) filtered = filtered.slice(0, maximum);
          return filtered.map(row => ({ ...row }));
        };
        const query = {
          where: (value?: SQL) => {
            condition = value;
            return query;
          },
          orderBy: (..._ordering: unknown[]) => {
            ordered = true;
            return query;
          },
          limit: (value: number) => {
            maximum = value;
            limits.push(value);
            return query;
          },
          then: (
            resolve: (value: Row[]) => unknown,
            reject?: (reason: unknown) => unknown
          ) => Promise.resolve().then(selected).then(resolve, reject),
        };
        return query;
      },
    }),
    update: () => ({
      set: (value: Row) => ({
        where: async (condition: SQL) => {
          updates.push({ ...value });
          const filtered = rows.filter(row => matches(row, condition));
          filtered.forEach(row => Object.assign(row, value));
          return [{ affectedRows: filtered.length }];
        },
      }),
    }),
  };
}

function caller(role: "admin" | "user" | null = null, ip = "192.0.2.1") {
  return purchaseInquiryRouter.createCaller({
    user: role ? ({ id: 1, role } as TrpcContext["user"]) : null,
    req: { ip, headers: { host: "attacker.invalid" } } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}

function input(
  overrides: Partial<PurchaseInquiryInput> = {}
): PurchaseInquiryInput {
  return {
    requestId: randomUUID(),
    lastName: "山田",
    firstName: "花子",
    email: "applicant@example.com",
    emailConfirm: "applicant@example.com",
    phone: "090-1234-5678",
    prefecture: "東京都",
    topics: ["introduction", "question"],
    message: "製品について相談したいです。",
    privacyConsent: true,
    website: "",
    ...overrides,
  };
}

function configure() {
  vi.stubEnv("RESEND_API_KEY", "re_mock_secret");
  vi.stubEnv("RESET_EMAIL_FROM", "NatuLabo <notify@example.com>");
  vi.stubEnv(
    "PURCHASE_INQUIRY_RECIPIENTS",
    "first@example.com, second@example.com"
  );
}

function sentResponse(id: unknown = "email-1") {
  return { ok: true, status: 200, json: vi.fn().mockResolvedValue({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  rows = [];
  inserts = [];
  updates = [];
  queries = [];
  limits = [];
  insertError = undefined;
  raceRow = undefined;
  // Expire all previous process-local rate windows without exporting a production reset hook.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 0, 1) + ++sequence * 3_600_001));
  mocks.getDb.mockResolvedValue(fakeDb());
  fetchMock = vi.fn().mockResolvedValue(sentResponse());
  vi.stubGlobal("fetch", fetchMock);
  configure();
  vi.stubEnv("PUBLIC_SITE_URL", "");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("公開購入・相談申請のバリデーションと個人情報境界", () => {
  it.each([
    { privacyConsent: false },
    { emailConfirm: "different@example.com" },
    { email: "invalid", emailConfirm: "invalid" },
    { lastName: "" },
    { firstName: "bad\nname" },
    { phone: "letters" },
    { prefecture: "不正な地域" },
    { topics: [] },
    { topics: ["question", "question"] },
    { topics: ["unknown"] },
    { message: "" },
    { message: "x".repeat(5001) },
    { requestId: "not-a-uuid" },
    { website: "x".repeat(201) },
  ])("不正な申請を保存・通知前に拒否 %j", async invalid => {
    await expect(
      caller().submit({ ...input(), ...invalid } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { to: ["injected@example.com"] },
    { recipients: "injected@example.com" },
    { from: "injected@example.com" },
    { status: "handled" },
    { notificationStatus: "sent" },
    { notificationId: "injected" },
    { payloadHash: "a".repeat(64) },
    { userId: 999 },
  ])("クライアントの通知・管理属性をstrict schemaで拒否 %j", async extra => {
    await expect(
      caller().submit({ ...input(), ...extra } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("websiteトラップは空白を含め非空なら静かに成功し、DBも通知も呼ばない", async () => {
    for (const website of ["https://bot.invalid", " "]) {
      const submission = input({ website });
      await expect(caller().submit(submission)).resolves.toEqual({
        success: true,
        requestId: submission.requestId,
      });
    }
    expect(mocks.getDb).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("未ログインでも保存でき、公開返却は受付番号のみでPIIや配信状態を含まない", async () => {
    const submission = input();
    await expect(caller().submit(submission)).resolves.toEqual({
      success: true,
      requestId: submission.requestId,
    });
    expect(inserts[0]).toMatchObject({
      status: "new",
      notificationStatus: "pending",
      privacyConsentAt: expect.any(Date),
    });
    expect(inserts[0].payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(inserts[0]).not.toHaveProperty("emailConfirm");
    expect(inserts[0]).not.toHaveProperty("website");
    expect(inserts[0]).not.toHaveProperty("privacyConsent");
    expect(rows[0].notificationStatus).toBe("sent");
  });

  it("共有schemaで空の任意項目を許可し、氏名・メールを正規化する", () => {
    const parsed = purchaseInquiryInputSchema.parse(
      input({
        lastName: " 山田 ",
        firstName: " 花子 ",
        email: " APPLICANT@EXAMPLE.COM ",
        emailConfirm: "applicant@example.com",
        phone: "",
        prefecture: "",
      })
    );
    expect(parsed).toMatchObject({
      lastName: "山田",
      firstName: "花子",
      email: "applicant@example.com",
      phone: "",
      prefecture: "",
    });
  });
});

describe("受付番号の冪等性とレート制限", () => {
  it("同じUUIDのcanonical payloadは1保存・1通知のみ、項目順や改行を正規化", async () => {
    const submission = input({ message: "一行目\r\n二行目" });
    const receipt = await caller().submit(submission);
    for (let repeat = 0; repeat < 5; repeat += 1) {
      await expect(
        caller().submit({
          ...submission,
          requestId: submission.requestId.toUpperCase(),
          lastName: " 山田 ",
          email: "APPLICANT@EXAMPLE.COM",
          topics: ["question", "introduction"],
          message: "一行目\n二行目",
        })
      ).resolves.toEqual(receipt);
    }
    expect(inserts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("同じUUIDで申請内容が変わるとCONFLICTになり元データを上書きしない", async () => {
    const submission = input();
    await caller().submit(submission);
    await expect(
      caller().submit({ ...submission, message: "別の内容" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(rows).toHaveLength(1);
    expect(rows[0].message).toBe(submission.message);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("同時の同じ申請もUUID一意制約で1保存・1通知にする", async () => {
    const submission = input();
    const results = await Promise.all([
      caller().submit(submission),
      caller().submit(submission),
    ]);
    expect(results).toEqual(
      Array(2).fill({ success: true, requestId: submission.requestId })
    );
    expect(rows).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("競合挿入の成功済みデータから復帰し、既存申請を再送信しない", async () => {
    raceRow = {};
    const submission = input();
    await expect(caller().submit(submission)).resolves.toEqual({
      success: true,
      requestId: submission.requestId,
    });
    expect(rows).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("競合挿入でも別payloadならCONFLICTにする", async () => {
    raceRow = { payloadHash: "b".repeat(64) };
    await expect(caller().submit(input())).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("同じemailは1時間3件まで、上限後の同じUUID再試行は成功、時間経過で解除", async () => {
    const first = input();
    await caller().submit(first);
    await caller().submit(input());
    await caller().submit(input());
    await expect(caller().submit(input())).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    await expect(caller().submit(first)).resolves.toEqual({
      success: true,
      requestId: first.requestId,
    });
    expect(rows).toHaveLength(3);
    vi.setSystemTime(Date.now() + 3_600_001);
    await caller().submit(input());
    expect(rows).toHaveLength(4);
  });

  it("IPはメールを変えても1時間60件までで、異なるIPは独立している", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    for (let index = 0; index < 60; index += 1) {
      const email = `applicant${index}@example.com`;
      await caller(null, "192.0.2.50").submit(
        input({ email, emailConfirm: email })
      );
    }
    const email = "another@example.com";
    await expect(
      caller(null, "192.0.2.50").submit(input({ email, emailConfirm: email }))
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await caller(null, "192.0.2.51").submit(
      input({ email, emailConfirm: email })
    );
    expect(rows).toHaveLength(61);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(inserts.every(row => !("ip" in row))).toBe(true);
  });
});

describe("管理者限定の一覧・件数・対応状態・安全な設定", () => {
  it.each([null, "user"] as const)(
    "管理者以外（%s）は全管理APIを使用できない",
    async role => {
      const client = caller(role);
      for (const operation of [
        () => client.list(),
        () => client.pendingCount(),
        () => client.notificationConfig(),
        () => client.setHandled({ id: 1, handled: true }),
        () => client.retryNotification({ id: 1 }),
      ])
        await expect(operation()).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(mocks.getDb).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it("最新100件の配列・status filter・数値件数・対応状態を管理者に返す", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await caller().submit(input());
    const saved = rows[0];
    rows = Array.from({ length: 105 }, (_, index) => ({
      ...saved,
      id: index + 1,
      requestId: randomUUID(),
      status: index % 2 === 0 ? "new" : "handled",
      createdAt: new Date(Date.now() + index * 1000),
    }));
    const admin = caller("admin");
    const latest = await admin.list();
    expect(latest).toHaveLength(100);
    expect(latest[0].id).toBe(105);
    expect(latest[0].email).toBe(saved.email);
    expect(await admin.list({ status: "all" })).toEqual(latest);
    expect(
      (await admin.list({ status: "handled" })).every(
        row => row.status === "handled"
      )
    ).toBe(true);
    expect(
      (await admin.list({ status: "new" })).every(row => row.status === "new")
    ).toBe(true);
    expect(limits).toContain(100);
    await expect(admin.pendingCount()).resolves.toBe(53);
    await expect(admin.setHandled({ id: 105, handled: true })).resolves.toEqual(
      { success: true }
    );
    await expect(admin.pendingCount()).resolves.toBe(52);
    await admin.setHandled({ id: 105, handled: false });
    await expect(admin.pendingCount()).resolves.toBe(53);
    expect(rows[104].notificationStatus).toBe("pending");
  });

  it("管理APIでも不正IDとunknown fieldsを拒否し、不明IDはNOT_FOUND", async () => {
    const admin = caller("admin");
    for (const id of [0, -1, 1.5]) {
      await expect(
        admin.setHandled({ id, handled: true })
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(admin.retryNotification({ id })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    }
    await expect(
      admin.setHandled({ id: 1, handled: true, status: "sent" } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.retryNotification({ id: 1, to: ["injected@example.com"] } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      admin.list({ status: "all", email: "injected@example.com" } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.getDb).not.toHaveBeenCalled();
    await expect(
      admin.setHandled({ id: 99, handled: true })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(admin.retryNotification({ id: 99 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("設定レスポンスには設定可否・不足変数名のみでキー・宛先を返さない", async () => {
    await expect(caller("admin").notificationConfig()).resolves.toEqual({
      configured: true,
      missing: [],
    });
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("RESET_EMAIL_FROM", "");
    vi.stubEnv("PURCHASE_INQUIRY_RECIPIENTS", "");
    await expect(caller("admin").notificationConfig()).resolves.toEqual({
      configured: false,
      missing: [
        "RESEND_API_KEY",
        "RESET_EMAIL_FROM",
        "PURCHASE_INQUIRY_RECIPIENTS",
      ],
    });
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("2件の固定通知先と安全な送信元設定", () => {
  it.each([
    "",
    "one@example.com",
    "a@example.com,b@example.com,c@example.com",
    "Same@example.com,same@example.com",
    "a@example.com,invalid",
    "a@example.com,",
    "a@example.com,b@example.com\r\n",
    "a@example.com,,b@example.com",
  ])("2件以外・重複・不正メール設定は通知不可 %j", async recipients => {
    vi.stubEnv("PURCHASE_INQUIRY_RECIPIENTS", recipients);
    await expect(caller("admin").notificationConfig()).resolves.toEqual({
      configured: false,
      missing: ["PURCHASE_INQUIRY_RECIPIENTS"],
    });
    await caller().submit(input());
    expect(rows[0].notificationStatus).toBe("pending");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "",
    "not-email",
    "<notify@example.com>",
    "NatuLabo <invalid>",
    "notify@example.com\n",
    "NatuLabo\r\nBcc: injected@example.com <notify@example.com>",
    "notify@example.com, second@example.com",
    "NatuLabo <notify@example.com> garbage",
  ])("送信元の形式不正・改行注入を拒否 %j", async from => {
    vi.stubEnv("RESET_EMAIL_FROM", from);
    await expect(caller("admin").notificationConfig()).resolves.toEqual({
      configured: false,
      missing: ["RESET_EMAIL_FROM"],
    });
    await caller().submit(input());
    expect(rows[0].notificationStatus).toBe("pending");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "notify@example.com",
    "NatuLabo <notify@example.com>",
    "なつラボ <notify@example.com>",
  ])("妥当な送信元を許可し宛先を正規化 %j", async from => {
    vi.stubEnv("RESET_EMAIL_FROM", from);
    vi.stubEnv(
      "PURCHASE_INQUIRY_RECIPIENTS",
      " FIRST@EXAMPLE.COM , second@example.com "
    );
    await expect(caller("admin").notificationConfig()).resolves.toEqual({
      configured: true,
      missing: [],
    });
    await caller().submit(input());
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.from).toBe(from);
    expect(payload.to).toEqual(["first@example.com", "second@example.com"]);
  });
});

describe("保存後のResend通知・失敗の保持・手動再試行", () => {
  it("保存済みデータを平文の1 POSTで2件へ送りreply_to・JST・冪等ヘッダーを指定", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    const submission = input({ message: "<script>これは本文です</script>" });
    fetchMock.mockImplementation(async () => {
      expect(rows).toHaveLength(1);
      expect(rows[0].notificationStatus).toBe("sending");
      return sentResponse("confirmed-1");
    });
    await caller().submit(submission);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("https://api.resend.com/emails");
    expect(options.method).toBe("POST");
    expect(options.headers).toEqual({
      Authorization: "Bearer re_mock_secret",
      "Content-Type": "application/json",
      "Idempotency-Key": `purchase-inquiry/${submission.requestId}`,
    });
    expect(timeoutSpy).toHaveBeenCalledWith(15_000);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    const payload = JSON.parse(options.body);
    expect(Object.keys(payload).sort()).toEqual([
      "from",
      "reply_to",
      "subject",
      "text",
      "to",
    ]);
    expect(payload).toMatchObject({
      from: "NatuLabo <notify@example.com>",
      to: ["first@example.com", "second@example.com"],
      reply_to: "applicant@example.com",
      subject: "【NatuLabo】ドテラ製品の購入・相談申請",
    });
    for (const text of [
      "申請ID: 1",
      submission.requestId,
      "日本時間 / JST",
      "山田 花子",
      submission.email,
      submission.phone,
      submission.prefecture,
      "ドテラの紹介希望",
      "質問・相談があります",
      submission.message,
    ]) {
      expect(payload.text).toContain(text);
    }
    const japan = new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(rows[0].createdAt);
    expect(payload.text).toContain(japan);
    expect(payload.text).not.toContain("attacker.invalid");
    expect(rows[0]).toMatchObject({
      notificationStatus: "sent",
      notificationId: "confirmed-1",
      notificationError: null,
      notifiedAt: expect.any(Date),
    });
    expect(
      queries.some(
        query =>
          query.sql.includes("notificationStatus` in") &&
          query.params.includes("pending")
      )
    ).toBe(true);
    expect(
      queries.some(
        query =>
          query.sql.includes("notificationStatus` =") &&
          query.params.includes("sending")
      )
    ).toBe(true);
    timeoutSpy.mockRestore();
  });

  it("任意電話と地域がなくても保存・通知できる", async () => {
    await caller().submit(input({ phone: "", prefecture: "" }));
    expect(rows[0]).toMatchObject({ phone: null, prefecture: null });
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.text).not.toContain("電話番号:");
    expect(payload.text).toContain("都道府県・地域: 未選択");
  });

  it.each([
    "RESEND_API_KEY",
    "RESET_EMAIL_FROM",
    "PURCHASE_INQUIRY_RECIPIENTS",
  ])(
    "%s未設定でも申請を保存しpendingのまま受付成功、設定後に管理者が通知",
    async key => {
      vi.stubEnv(key, "");
      const submission = input();
      await expect(caller().submit(submission)).resolves.toEqual({
        success: true,
        requestId: submission.requestId,
      });
      expect(rows[0].notificationStatus).toBe("pending");
      await expect(
        caller("admin").retryNotification({ id: 1 })
      ).resolves.toEqual({ sent: false });
      expect(fetchMock).not.toHaveBeenCalled();
      configure();
      await expect(
        caller("admin").retryNotification({ id: 1 })
      ).resolves.toEqual({ sent: true });
      expect(rows[0].notificationStatus).toBe("sent");
      expect(fetchMock).toHaveBeenCalledOnce();
    }
  );

  it("API拒否でも保存済み申請は成功し、PIIを含む失敗本文を読まずコードだけ記録", async () => {
    const body = vi
      .fn()
      .mockResolvedValue({
        error: "private applicant@example.com re_mock_secret",
      });
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      json: body,
      text: body,
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const submission = input();
    await expect(caller().submit(submission)).resolves.toEqual({
      success: true,
      requestId: submission.requestId,
    });
    expect(rows[0]).toMatchObject({
      notificationStatus: "failed",
      notificationError: "RESEND_HTTP_403",
      notifiedAt: null,
    });
    const list = await caller("admin").list();
    expect(list[0].notificationStatus).toBe("failed");
    expect(body).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it.each([
    ["network", "RESEND_NETWORK_ERROR"],
    ["timeout", "RESEND_TIMEOUT"],
    ["missingId", "RESEND_INVALID_RESPONSE"],
    ["emptyId", "RESEND_INVALID_RESPONSE"],
    ["invalidId", "RESEND_INVALID_RESPONSE"],
    ["longId", "RESEND_INVALID_RESPONSE"],
    ["badJson", "RESEND_INVALID_RESPONSE"],
  ])("%s送信失敗も申請を失わずコードのみ保存", async (mode, code) => {
    if (mode === "network")
      fetchMock.mockRejectedValue(
        new Error("private applicant@example.com re_mock_secret")
      );
    if (mode === "timeout")
      fetchMock.mockRejectedValue(new DOMException("private", "TimeoutError"));
    if (mode === "missingId")
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    if (mode === "emptyId") fetchMock.mockResolvedValue(sentResponse(""));
    if (mode === "invalidId")
      fetchMock.mockResolvedValue(sentResponse("private@example.com\nsecret"));
    if (mode === "longId")
      fetchMock.mockResolvedValue(sentResponse("x".repeat(129)));
    if (mode === "badJson")
      fetchMock.mockResolvedValue({
        ok: true,
        json: async () => {
          throw new Error("private");
        },
      });
    const submission = input();
    await expect(caller().submit(submission)).resolves.toEqual({
      success: true,
      requestId: submission.requestId,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      notificationStatus: "failed",
      notificationError: code,
      notificationId: null,
    });
  });

  it("保存失敗なら成功と表示せずメールも送らず、ドライバのPIIエラーを返さない", async () => {
    insertError = new Error("SQL private applicant@example.com re_mock_secret");
    const result = caller().submit(input());
    await expect(result).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    await expect(result).rejects.not.toThrow(
      /private|applicant@example|re_mock/
    );
    expect(rows).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("DB未接続なら保存成功にしない", async () => {
    mocks.getDb.mockResolvedValue(null);
    await expect(caller().submit(input())).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    expect(inserts).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("失敗の公開再試行は再通知せず、管理者の手動再試行でのみ同じキーで送る", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 });
    const submission = input();
    await caller().submit(submission);
    await caller().submit(submission);
    expect(fetchMock).toHaveBeenCalledOnce();
    await expect(caller("admin").retryNotification({ id: 1 })).resolves.toEqual(
      { sent: true }
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"]).toBe(
      fetchMock.mock.calls[1][1].headers["Idempotency-Key"]
    );
    expect(rows[0].notificationStatus).toBe("sent");
  });

  it("sentは設定がなくなっても再送不可・trueを返す", async () => {
    await caller().submit(input());
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(caller("admin").retryNotification({ id: 1 })).resolves.toEqual(
      { sent: true }
    );
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("sendingの記録を再取得・再通知しない", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await caller().submit(input());
    rows[0].notificationStatus = "sending";
    configure();
    await expect(caller("admin").retryNotification({ id: 1 })).resolves.toEqual(
      { sent: false }
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("同時の管理者再試行でもDB claimによりPOSTは1回", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await caller().submit(input());
    configure();
    const results = await Promise.all([
      caller("admin").retryNotification({ id: 1 }),
      caller("admin").retryNotification({ id: 1 }),
    ]);
    expect(results.some(result => result.sent)).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(rows[0].notificationStatus).toBe("sent");
  });
});
