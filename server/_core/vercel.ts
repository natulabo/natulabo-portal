import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "./app";

/**
 * Vercel Serverless Function のエントリ。
 * `scripts/build-vercel.mjs` がこのファイルを 1 本にバンドルして
 * `.vercel/output/functions/api/index.func/index.mjs` に置く。
 *
 * ルーティング（config.json）は /api/* と /manus-storage/* を
 * `/api/index?__orig=<元のパス>` に向ける。環境によっては元の URL が
 * そのまま届くこともあるため、`__orig` があるときだけ復元する。
 */
const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const url = req.url ?? "/";
  if (url.startsWith("/api/index")) {
    const q = url.indexOf("?");
    const params = new URLSearchParams(q >= 0 ? url.slice(q + 1) : "");
    const orig = params.get("__orig");
    if (orig && orig.startsWith("/")) {
      params.delete("__orig");
      const rest = params.toString();
      req.url = rest ? `${orig}${orig.includes("?") ? "&" : "?"}${rest}` : orig;
    }
  }
  return app(req as never, res as never);
}
