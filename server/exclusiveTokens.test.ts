import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EXCLUSIVE_TOKEN_TTL_SECONDS,
  issueExclusiveToken,
  verifyExclusiveToken,
  type ExclusiveTokenContext,
} from "./exclusiveTokens";

const SECRET = "test-only-exclusive-token-secret-not-for-production";
const NAMESPACE = "natulabo-exclusive-passcode-v1";
const NOW = new Date("2026-11-16T05:00:00.123Z");
const ctx: ExclusiveTokenContext = {
  userId: 7,
  contentId: 42,
  passcodeHash: "scrypt$test$salt$current-passcode-hash",
  sessionCookie: "actual-authenticated-session-cookie",
};

function payloadOf(token: string): Record<string, unknown> {
  return JSON.parse(
    Buffer.from(token.split(".")[0], "base64url").toString("utf8")
  );
}

// Signing intentionally invalid data isolates schema validation from tamper checks.
function signBytes(
  bytes: Buffer,
  namespace = NAMESPACE,
  purpose = "token"
): string {
  const encoded = bytes.toString("base64url");
  const signature = createHmac("sha256", SECRET)
    .update(`${namespace}\0${purpose}\0`, "utf8")
    .update(encoded, "utf8")
    .digest("base64url");
  return `${encoded}.${signature}`;
}

function signPayload(payload: unknown): string {
  return signBytes(Buffer.from(JSON.stringify(payload), "utf8"));
}

describe("exclusive passcode limited access tokens", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("issues a synchronous compact token with an integer 15-minute expiry", () => {
    const token = issueExclusiveToken(ctx);
    const payload = payloadOf(token);
    expect(typeof token).toBe("string");
    expect(token.split(".")).toHaveLength(2);
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    expect(EXCLUSIVE_TOKEN_TTL_SECONDS).toBe(900);
    expect(payload).toEqual({
      v: 1,
      uid: ctx.userId,
      cid: ctx.contentId,
      exp: Math.floor(NOW.getTime() / 1000) + 900,
      fp: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
    });
    expect(verifyExclusiveToken(token, ctx)).toBe(true);
  });

  it("never stores raw passcode hash, session cookie, or server secret in the payload", () => {
    const token = issueExclusiveToken(ctx);
    const decoded = Buffer.from(token.split(".")[0], "base64url").toString(
      "utf8"
    );
    for (const sensitive of [ctx.passcodeHash, ctx.sessionCookie, SECRET]) {
      expect(decoded).not.toContain(sensitive);
      expect(token).not.toContain(sensitive);
    }
  });

  it.each([
    ["another user", { userId: 8 }],
    ["another content", { contentId: 43 }],
    ["another login session", { sessionCookie: "other-authenticated-cookie" }],
    ["changed passcode hash", { passcodeHash: "scrypt$new-salt$new-hash" }],
  ])("rejects a grant bound to %s", (_label, changed) => {
    expect(
      verifyExclusiveToken(issueExclusiveToken(ctx), { ...ctx, ...changed })
    ).toBe(false);
  });

  it("does not derive session binding from the user ID or normalize cookie/hash values", () => {
    const token = issueExclusiveToken(ctx);
    expect(
      verifyExclusiveToken(token, { ...ctx, sessionCookie: String(ctx.userId) })
    ).toBe(false);
    expect(
      verifyExclusiveToken(token, {
        ...ctx,
        sessionCookie: ` ${ctx.sessionCookie}`,
      })
    ).toBe(false);
    expect(
      verifyExclusiveToken(token, {
        ...ctx,
        passcodeHash: `${ctx.passcodeHash} `,
      })
    ).toBe(false);
  });

  it("frames the fingerprint inputs so different hash/cookie pairs cannot collide by concatenation", () => {
    const first = { ...ctx, passcodeHash: "ab", sessionCookie: "c" };
    const second = { ...ctx, passcodeHash: "a", sessionCookie: "bc" };
    expect(verifyExclusiveToken(issueExclusiveToken(first), second)).toBe(
      false
    );
  });

  it("ignores metadata changes and never extends an existing grant", () => {
    const token = issueExclusiveToken(ctx);
    const metadata = {
      ...ctx,
      title: "Changed",
      description: "Edited",
      updatedAt: new Date(),
      role: "admin",
    };
    vi.setSystemTime(NOW.getTime() + 600_000);
    expect(verifyExclusiveToken(token, metadata)).toBe(true);
    expect(payloadOf(token).exp).toBe(Math.floor(NOW.getTime() / 1000) + 900);
    vi.setSystemTime(NOW.getTime() + 900_000);
    expect(verifyExclusiveToken(token, metadata)).toBe(false);
  });

  it("expires exactly at the UTC-second boundary, including subsecond issuance", () => {
    vi.setSystemTime(new Date("2026-11-16T05:00:00.999Z"));
    const token = issueExclusiveToken(ctx);
    vi.setSystemTime(new Date("2026-11-16T05:14:59.999Z"));
    expect(verifyExclusiveToken(token, ctx)).toBe(true);
    vi.setSystemTime(new Date("2026-11-16T05:15:00.000Z"));
    expect(verifyExclusiveToken(token, ctx)).toBe(false);
  });

  it("rejects a signed expiry outside the maximum lifetime and clock rollback beyond issuance", () => {
    const token = issueExclusiveToken(ctx);
    const payload = payloadOf(token);
    expect(
      verifyExclusiveToken(
        signPayload({ ...payload, exp: Number(payload.exp) + 1 }),
        ctx
      )
    ).toBe(false);
    expect(
      verifyExclusiveToken(
        signPayload({ ...payload, exp: Math.floor(NOW.getTime() / 1000) }),
        ctx
      )
    ).toBe(false);
    vi.setSystemTime(NOW.getTime() - 1000);
    expect(verifyExclusiveToken(token, ctx)).toBe(false);
  });

  it.each([undefined, "", " ", "\n\t"])(
    "requires a nonempty server JWT_SECRET (%j)",
    secret => {
      const token = issueExclusiveToken(ctx);
      vi.stubEnv("JWT_SECRET", secret);
      expect(() => issueExclusiveToken(ctx)).toThrow(
        "Unable to issue exclusive access token"
      );
      expect(verifyExclusiveToken(token, ctx)).toBe(false);
    }
  );

  it("fails closed after server secret rotation", () => {
    const token = issueExclusiveToken(ctx);
    vi.stubEnv("JWT_SECRET", "a-different-server-secret");
    expect(verifyExclusiveToken(token, ctx)).toBe(false);
    expect(verifyExclusiveToken(issueExclusiveToken(ctx), ctx)).toBe(true);
  });

  const invalidContexts: [string, unknown][] = [
    ["missing context", undefined],
    ["null context", null],
    ["array context", []],
    ["string context", "spoof"],
    ["empty object", {}],
    ["zero user", { ...ctx, userId: 0 }],
    ["negative user", { ...ctx, userId: -1 }],
    ["fractional user", { ...ctx, userId: 1.5 }],
    ["string user", { ...ctx, userId: "7" }],
    ["unsafe content ID", { ...ctx, contentId: Number.MAX_SAFE_INTEGER + 1 }],
    ["NaN ID", { ...ctx, contentId: NaN }],
    ["infinite ID", { ...ctx, contentId: Infinity }],
    ["zero content", { ...ctx, contentId: 0 }],
    ["fractional content", { ...ctx, contentId: 42.5 }],
    ["string content", { ...ctx, contentId: "42" }],
    ["empty hash", { ...ctx, passcodeHash: "" }],
    ["blank hash", { ...ctx, passcodeHash: " \n" }],
    ["missing hash", { ...ctx, passcodeHash: undefined }],
    ["non-string hash", { ...ctx, passcodeHash: 7 }],
    ["oversized hash", { ...ctx, passcodeHash: "h".repeat(4097) }],
    ["empty session", { ...ctx, sessionCookie: "" }],
    ["blank session", { ...ctx, sessionCookie: "\t " }],
    ["missing session", { ...ctx, sessionCookie: undefined }],
    [
      "non-string session",
      { ...ctx, sessionCookie: { toString: () => ctx.sessionCookie } },
    ],
    ["oversized session", { ...ctx, sessionCookie: "s".repeat(16_385) }],
  ];

  it.each(invalidContexts)(
    "rejects %s generically without throwing during verification",
    (_label, input) => {
      const token = issueExclusiveToken(ctx);
      const spoof = input as ExclusiveTokenContext;
      expect(() => issueExclusiveToken(spoof)).toThrow(
        "Unable to issue exclusive access token"
      );
      expect(verifyExclusiveToken(token, spoof)).toBe(false);
    }
  );

  it("handles hostile context property access without leaking exceptions", () => {
    const spoof = new Proxy(ctx, {
      get: () => {
        throw new Error("sensitive-details");
      },
    });
    expect(() => issueExclusiveToken(spoof)).toThrow(
      "Unable to issue exclusive access token"
    );
    expect(verifyExclusiveToken(issueExclusiveToken(ctx), spoof)).toBe(false);
  });

  it("accepts safe integer IDs and bounded hash/cookie values at their limits", () => {
    const maximums = {
      userId: Number.MAX_SAFE_INTEGER,
      contentId: Number.MAX_SAFE_INTEGER,
      passcodeHash: "h".repeat(4096),
      sessionCookie: "s".repeat(16_384),
    };
    expect(verifyExclusiveToken(issueExclusiveToken(maximums), maximums)).toBe(
      true
    );
  });

  it.each([
    undefined,
    null,
    7,
    true,
    {},
    [],
    "",
    ".",
    "abc",
    "a.b.c",
    "a..b",
    "a.b",
    "a".repeat(10_000),
  ])("returns false for malformed or spoofed token input %j", token => {
    expect(verifyExclusiveToken(token as string | undefined, ctx)).toBe(false);
  });

  it("rejects tampered payloads, signatures, whitespace, padding, and noncanonical base64", () => {
    const token = issueExclusiveToken(ctx);
    const [encoded, signature] = token.split(".");
    const changed = Buffer.from(
      JSON.stringify({ ...payloadOf(token), uid: 8 })
    ).toString("base64url");
    const alphabet =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = alphabet.indexOf(signature.at(-1)!);
    const alternateSignature = signature.slice(0, -1) + alphabet[last + 1];
    for (const invalid of [
      `${changed}.${signature}`,
      `${encoded}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`,
      `${encoded}.${signature.slice(1)}`,
      `${encoded}.${signature}A`,
      `${encoded}.${alternateSignature}`,
      `${encoded}=.${signature}`,
      `${encoded}.${signature}=`,
      `${encoded}.${"!".repeat(43)}`,
      `${encoded.slice(0, -1)}+.${signature}`,
      ` ${token}`,
      `${token}\n`,
    ])
      expect(verifyExclusiveToken(invalid, ctx)).toBe(false);
  });

  it("uses the dedicated namespace and separated token/fingerprint purposes, not auth JWT", () => {
    const token = issueExclusiveToken(ctx);
    const bytes = Buffer.from(token.split(".")[0], "base64url");
    expect(token).toBe(signBytes(bytes));
    expect(verifyExclusiveToken(signBytes(bytes, "auth-jwt"), ctx)).toBe(false);
    expect(
      verifyExclusiveToken(signBytes(bytes, NAMESPACE, "fingerprint"), ctx)
    ).toBe(false);
    const jwt = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")}.${token}`;
    expect(verifyExclusiveToken(jwt, ctx)).toBe(false);
  });

  it("strictly validates every payload field even when the signature is valid", () => {
    const payload = payloadOf(issueExclusiveToken(ctx));
    const invalid: unknown[] = [
      null,
      [],
      "payload",
      7,
      {},
      { ...payload, extra: true },
      { ...payload, purpose: "auth" },
    ];
    for (const field of ["v", "uid", "cid", "exp", "fp"]) {
      const missing = { ...payload };
      delete missing[field];
      invalid.push(missing);
    }
    for (const v of [0, 2, "1", null, true]) invalid.push({ ...payload, v });
    for (const field of ["uid", "cid", "exp"]) {
      for (const value of [
        0,
        -1,
        1.5,
        "7",
        null,
        true,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        invalid.push({ ...payload, [field]: value });
      }
    }
    for (const fp of [
      null,
      7,
      "",
      "A".repeat(42),
      "A".repeat(44),
      "!".repeat(43),
      "A".repeat(43),
      "_".repeat(43),
    ]) {
      invalid.push({ ...payload, fp });
    }
    for (const candidate of invalid)
      expect(verifyExclusiveToken(signPayload(candidate), ctx)).toBe(false);
  });

  it("rejects oversized encoded/decoded payloads and alternate JSON representations", () => {
    const token = issueExclusiveToken(ctx);
    const payload = payloadOf(token);
    const json = JSON.stringify(payload);
    const invalid = [
      Buffer.from(" ".repeat(257)),
      Buffer.from(" ".repeat(256)),
      Buffer.from(JSON.stringify({ ...payload, fp: "a".repeat(1000) })),
      Buffer.from(`${json.slice(0, -1)},"uid":7}`),
      Buffer.from(`${json.slice(0, -1)},"__proto__":{}}`),
      Buffer.from(` ${json}`),
      Buffer.from(json.replace('"uid":7', '"uid":7.0')),
      Buffer.from(json.replace('"uid":7', '"uid":7e0')),
      Buffer.from(json.replace('"v":1', '"v":1e999')),
      Buffer.from(json.replace('"v":1', '"v":NaN')),
      Buffer.from(json.replace('"fp":', '"f\\u0070":')),
      Buffer.from("{bad-json"),
      Buffer.from([0xff, 0xfe, 0xfd]),
    ];
    for (const bytes of invalid)
      expect(verifyExclusiveToken(signBytes(bytes), ctx)).toBe(false);
    const [, signature] = token.split(".");
    expect(verifyExclusiveToken(`${"A".repeat(343)}.${signature}`, ctx)).toBe(
      false
    );
  });

  it("fails closed for an invalid or pre-epoch clock", () => {
    const token = issueExclusiveToken(ctx);
    for (const now of [NaN, Infinity, -1000]) {
      vi.spyOn(Date, "now").mockReturnValue(now);
      expect(() => issueExclusiveToken(ctx)).toThrow(
        "Unable to issue exclusive access token"
      );
      expect(verifyExclusiveToken(token, ctx)).toBe(false);
      vi.mocked(Date.now).mockRestore();
    }
  });
});
