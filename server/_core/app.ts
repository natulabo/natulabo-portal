import express, { type Express } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { syncYoutubeHandler } from "../scheduled/syncYoutube";
import { syncEventsHandler } from "../scheduled/syncEvents";
import { getNatuLaboCalendarIcs, getNatuLaboEventIcs } from "../calendarFeed";

/**
 * HTTP アプリ本体（API・定期処理・カレンダー配信）。
 * 静的ファイルの配信とポート待ち受けは含めない。
 *  - ローカル/Docker: `index.ts` が Vite または dist/public の配信を足して listen する
 *  - Vercel:        `vercel.ts` がそのまま Serverless Function のハンドラとして使う
 */
export function createApp(): Express {
  const app = express();
  // Vercel / リバースプロキシ配下では X-Forwarded-* を信頼して https 判定・IP取得を行う
  app.set("trust proxy", true);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Scheduled (cron) callbacks — /api/scheduled/* は自動登録されないので明示的に生やす。
  // Vercel Cron は GET、旧 Manus Heartbeat は POST で叩くため両方受ける。
  app.get("/api/scheduled/syncYoutube", syncYoutubeHandler);
  app.post("/api/scheduled/syncYoutube", syncYoutubeHandler);
  app.get("/api/scheduled/syncEvents", syncEventsHandler);
  app.post("/api/scheduled/syncEvents", syncEventsHandler);
  // 会員がGoogle・Apple・Outlookカレンダーで購読できる公開イベントフィード。
  // 外部カレンダーはセッション認証を送れないため、公開済みイベントのみを返す。
  app.get("/api/calendar/natulabo.ics", async (_req, res) => {
    const ics = await getNatuLaboCalendarIcs();
    res.set({
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": "inline; filename=natulabo-events.ics",
      "Cache-Control": "no-store",
    });
    res.send(ics);
  });
  app.get("/api/calendar/events/:id.ics", async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) {
      res.status(400).send("Invalid event id");
      return;
    }
    const ics = await getNatuLaboEventIcs(id);
    if (!ics) {
      res.status(404).send("Event not found");
      return;
    }
    res.set({
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename=natulabo-event-${id}.ics`,
      "Cache-Control": "no-store",
    });
    res.send(ics);
  });
  return app;
}
