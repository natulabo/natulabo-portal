import { createHmac, timingSafeEqual } from "node:crypto";

/** This is a limited content grant, never an authentication/session token. */
export type ExclusiveTokenContext = {
  userId: number;
  contentId: number;
  passcodeHash: string;
  /** The actual authenticated session cookie, supplied by server-side code. */
  sessionCookie: string;
};

export const EXCLUSIVE_TOKEN_TTL_SECONDS = 900;

const NAMESPACE = "natulabo-exclusive-passcode-v1";
const MAX_PAYLOAD_BYTES = 256;
const MAX_ENCODED_PAYLOAD_LENGTH = Math.ceil((MAX_PAYLOAD_BYTES * 4) / 3);
const SIGNATURE_LENGTH = 43; // Unpadded base64url encoding of 32 SHA-256 bytes.
const MAX_TOKEN_LENGTH = MAX_ENCODED_PAYLOAD_LENGTH + 1 + SIGNATURE_LENGTH;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const ISSUE_ERROR = "Unable to issue exclusive access token";

type Payload = {
  v: 1;
  uid: number;
  cid: number;
  exp: number;
  fp: string;
};

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function requireContext(ctx: ExclusiveTokenContext): ExclusiveTokenContext {
  if (!ctx || typeof ctx !== "object" || Array.isArray(ctx)) {
    throw new Error(ISSUE_ERROR);
  }
  // Snapshot only the binding fields; content metadata is deliberately ignored.
  const { userId, contentId, passcodeHash, sessionCookie } = ctx;
  if (
    !positiveInteger(userId) ||
    !positiveInteger(contentId) ||
    typeof passcodeHash !== "string" ||
    !passcodeHash.trim() ||
    passcodeHash.length > 4096 ||
    typeof sessionCookie !== "string" ||
    !sessionCookie.trim() ||
    sessionCookie.length > 16_384
  ) {
    throw new Error(ISSUE_ERROR);
  }
  return { userId, contentId, passcodeHash, sessionCookie };
}

function requireSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (typeof secret !== "string" || !secret.trim()) {
    throw new Error(ISSUE_ERROR);
  }
  return secret;
}

function currentSeconds(): number {
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) throw new Error(ISSUE_ERROR);
  return now;
}

function hmac(
  secret: string,
  purpose: "token" | "fingerprint",
  input: string
): Buffer {
  return createHmac("sha256", secret)
    .update(`${NAMESPACE}\0${purpose}\0`, "utf8")
    .update(input, "utf8")
    .digest();
}

function fingerprint(secret: string, ctx: ExclusiveTokenContext): string {
  // JSON array framing prevents ambiguity between cookie/hash boundaries.
  return hmac(
    secret,
    "fingerprint",
    JSON.stringify([ctx.passcodeHash, ctx.sessionCookie])
  ).toString("base64url");
}

function decodeCanonical(segment: string): Buffer | undefined {
  if (!BASE64URL.test(segment)) return undefined;
  const bytes = Buffer.from(segment, "base64url");
  return bytes.toString("base64url") === segment ? bytes : undefined;
}

export function issueExclusiveToken(ctx: ExclusiveTokenContext): string {
  try {
    const binding = requireContext(ctx);
    const secret = requireSecret();
    const exp = currentSeconds() + EXCLUSIVE_TOKEN_TTL_SECONDS;
    if (!positiveInteger(exp)) throw new Error(ISSUE_ERROR);
    const payload: Payload = {
      v: 1,
      uid: binding.userId,
      cid: binding.contentId,
      exp,
      fp: fingerprint(secret, binding),
    };
    const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
      "base64url"
    );
    return `${encoded}.${hmac(secret, "token", encoded).toString("base64url")}`;
  } catch {
    // Never leak the server secret, cookie, passcode hash, or internal failure.
    throw new Error(ISSUE_ERROR);
  }
}

export function verifyExclusiveToken(
  token: string | undefined,
  ctx: ExclusiveTokenContext
): boolean {
  try {
    if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH)
      return false;
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [encoded, signature] = parts;
    if (
      !encoded ||
      encoded.length > MAX_ENCODED_PAYLOAD_LENGTH ||
      signature.length !== SIGNATURE_LENGTH
    )
      return false;

    const payloadBytes = decodeCanonical(encoded);
    const signatureBytes = decodeCanonical(signature);
    if (
      !payloadBytes ||
      payloadBytes.length > MAX_PAYLOAD_BYTES ||
      !signatureBytes ||
      signatureBytes.length !== 32
    )
      return false;

    const binding = requireContext(ctx);
    const secret = requireSecret();
    if (!timingSafeEqual(signatureBytes, hmac(secret, "token", encoded)))
      return false;

    const parsed: unknown = JSON.parse(payloadBytes.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return false;
    const record = parsed as Record<string, unknown>;
    const fields = Object.keys(record);
    if (
      fields.length !== 5 ||
      !["v", "uid", "cid", "exp", "fp"].every(key =>
        Object.hasOwn(record, key)
      ) ||
      record.v !== 1 ||
      !positiveInteger(record.uid) ||
      !positiveInteger(record.cid) ||
      !positiveInteger(record.exp) ||
      typeof record.fp !== "string" ||
      record.fp.length !== SIGNATURE_LENGTH
    )
      return false;

    const payload: Payload = {
      v: 1,
      uid: record.uid,
      cid: record.cid,
      exp: record.exp,
      fp: record.fp,
    };
    // Only our compact canonical schema is accepted: no duplicate keys,
    // alternative numeric representations, padding, or malformed UTF-8.
    if (!payloadBytes.equals(Buffer.from(JSON.stringify(payload), "utf8")))
      return false;
    const now = currentSeconds();
    if (
      payload.uid !== binding.userId ||
      payload.cid !== binding.contentId ||
      payload.exp <= now ||
      payload.exp > now + EXCLUSIVE_TOKEN_TTL_SECONDS
    )
      return false;

    const actualFingerprint = decodeCanonical(payload.fp);
    const expectedFingerprint = decodeCanonical(fingerprint(secret, binding));
    return (
      !!actualFingerprint &&
      !!expectedFingerprint &&
      actualFingerprint.length === 32 &&
      timingSafeEqual(actualFingerprint, expectedFingerprint)
    );
  } catch {
    // Untrusted tokens, invalid runtime contexts, and missing config fail closed.
    return false;
  }
}
