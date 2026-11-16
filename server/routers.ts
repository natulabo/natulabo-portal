import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { storagePut } from "./storage";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH } from "./auth/password";
import { sdk } from "./_core/sdk";
import { ONE_YEAR_MS } from "@shared/const";
import { getYouTubeConfig, syncYouTubeVideos } from "./youtube";
import { importSeedVideos } from "./seed/importSeed";
import { getEventSheetSources, syncEventSheets } from "./eventSheetSync";
import { canAddHomeCarouselItem, HOME_CAROUSEL_MAX_ITEMS } from "./homeCarousel";
import { buildPasswordResetUrl, getResetEmailConfig, sendPasswordResetEmail } from "./resetEmail";
import * as db from "./db";
import { usageColorRouter } from "./usageColors";
import { videoCategoryRouter, upsertVideoWithCategory } from "./videoCategories";
import { submissionRouter } from "./submissions";
import { videoRankingProcedure, videoPlaybackProcedure } from "./videoRanking";
import { memberContentLogsProcedure } from "./memberContentLogs";
import { purchaseInquiryRouter } from "./purchaseInquiries";
import { setupActionsSchema } from "../shared/setupActions";
import { decodeExclusiveThumbnail, exclusiveThumbnailInputSchema } from "./exclusiveThumbnail";
import { issueExclusiveToken, verifyExclusiveToken } from "./exclusiveTokens";
import { parse as parseCookieHeader } from "cookie";

// Admin guard middleware
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "管理者権限が必要です" });
  }
  return next({ ctx });
});
export const appRouter = router({
  system: systemRouter,
  usageColor: usageColorRouter,
  videoCategory: videoCategoryRouter,
  submission: submissionRouter,
  purchaseInquiry: purchaseInquiryRouter,
  // ─── Auth ────────────────────────────────────────────────────────────────
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),

    /**
     * メール＋パスワードでログインする。
     * Manus の OAuth を廃止したため、本人確認を自前で行う。
     * セッションの発行は従来と同じ仕組み(自前のJWT)をそのまま使う。
     */
    login: publicProcedure
      .input(z.object({
        email: z.string().email(),
        password: z.string().min(1),
      }))
      .mutation(async ({ ctx, input }) => {
        const email = input.email.trim().toLowerCase();
        const user = await db.getUserByEmail(email);
        const ok = await verifyPassword(input.password, user?.passwordHash);

        // 「メールが存在しない」と「パスワードが違う」を区別しない。
        // 区別すると、どのメールが登録済みかを外部から探れてしまう。
        if (!user || !ok) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "メールアドレスまたはパスワードが正しくありません",
          });
        }

        await db.touchLastSignedIn(user.id);
        try {
          await db.recordLoginLog(
            user.id,
            String(ctx.req.headers["x-forwarded-for"] ?? ctx.req.socket?.remoteAddress ?? "") || undefined,
            String(ctx.req.headers["user-agent"] ?? "") || undefined,
          );
        } catch (error) {
          console.warn("[Usage] ログイン履歴の保存に失敗しました:", error);
        }
        const token = await sdk.createSessionToken(user.openId, {
          name: user.name ?? "",
          expiresInMs: ONE_YEAR_MS,
        });
        const cookieOptions = getSessionCookieOptions(ctx.req);
        ctx.res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: ONE_YEAR_MS });
        return { success: true as const };
      }),

    /** ログイン中の会員が自分のパスワードを変更する。 */
    changePassword: protectedProcedure
      .input(z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(MIN_PASSWORD_LENGTH),
      }))
      .mutation(async ({ ctx, input }) => {
        const user = await db.getUserById(ctx.user.id);
        const ok = await verifyPassword(input.currentPassword, user?.passwordHash);
        if (!ok) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "現在のパスワードが正しくありません" });
        }
        await db.setUserPassword(ctx.user.id, await hashPassword(input.newPassword));
        return { success: true as const };
      }),
    passwordResetDeliveryMode: publicProcedure.query(() =>
      getResetEmailConfig() ? "email" as const : "unavailable" as const
    ),
    requestPasswordReset: publicProcedure
      .input(z.object({ email: z.string().trim().email().max(320) }))
      .mutation(async ({ input }) => {
        const config = getResetEmailConfig();
        if (!config) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "現在メール送信を利用できません。時間をおいて再度お試しください。" });
        const email = input.email.trim().toLowerCase();
        const user = await db.getUserByEmail(email);
        // 存在しないメールにも同じ応答を返して、会員情報の列挙を防止する。
        if (!user) return { success: true as const };
        const recipient = user.email;
        if (!recipient) return { success: true as const };

        // 直近の発行済みリンクがある場合は再送しない。
        if (await db.hasRecentPasswordResetEmail(user.id, new Date(Date.now() - 10 * 60 * 1000))) {
          return { success: true as const };
        }

        const token = randomBytes(32).toString("hex");
        const requestId = await db.createPasswordResetRequest(recipient, user.id);
        if (!requestId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "再設定申請を処理できませんでした" });
        await db.issuePasswordResetToken(requestId, createHash("sha256").update(token).digest("hex"), new Date(Date.now() + 24 * 60 * 60 * 1000));
        try {
          await sendPasswordResetEmail({ config, to: recipient, resetUrl: buildPasswordResetUrl(config.baseUrl, token) });
        } catch (error) {
          await db.cancelPasswordResetToken(requestId);
          // 外部APIや入力由来の秘密情報をログへ出さない。
          console.warn("[Password Reset] メール送信を受け付けられませんでした。");
          throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "現在メール送信を利用できません。時間をおいて再度お試しください。" });
        }
        return { success: true as const };
      }),
    resetPassword: publicProcedure
      .input(z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), newPassword: z.string().min(MIN_PASSWORD_LENGTH) }))
      .mutation(async ({ input }) => {
        const tokenHash = createHash("sha256").update(input.token).digest("hex");
        const request = await db.getPasswordResetByHash(tokenHash);
        if (!request || !request.userId || request.usedAt || !request.expiresAt || request.expiresAt < new Date()) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "再設定リンクが無効または期限切れです" });
        }
        if (!(await db.resetPasswordWithToken(tokenHash, await hashPassword(input.newPassword)))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "再設定リンクが無効または期限切れです" });
        }
        return { success: true as const };
      }),
  }),

  // ─── Invitations ─────────────────────────────────────────────────────────
  invitation: router({
    validate: publicProcedure
      .input(z.object({ code: z.string() }))
      .query(async ({ input }) => {
        const inv = await db.getInvitationByCode(input.code);
        if (!inv) return { valid: false, reason: "招待コードが見つかりません" };
        if (inv.expiresAt && inv.expiresAt < new Date()) return { valid: false, reason: "招待コードの有効期限が切れています" };
        const maxUses = inv.maxUses ?? 1;
        const useCount = inv.useCount ?? 0;
        if (useCount >= maxUses) return { valid: false, reason: "招待コードの使用回数上限に達しています" };
        return { valid: true };
      }),
    list: adminProcedure.query(() => db.getAllInvitations()),
    create: adminProcedure
      .input(z.object({
        code: z.string().min(4),
        maxUses: z.number().optional(),
        expiresAt: z.date().optional(),
        note: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.createInvitation({ ...input, createdBy: ctx.user.id });
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteInvitation(input.id);
        return { success: true };
      }),
  }),

  // ─── Member Registration ──────────────────────────────────────────────────
  member: router({
    /**
     * 招待コード＋メール＋パスワードで会員を作成し、そのままログイン状態にする。
     *
     * 以前は Manus でログインした後にプロフィールを紐付ける流れだったが、
     * Manus を廃止したため、ここで会員の作成まで行う。
     */
    register: publicProcedure
      .input(z.object({
        invitationCode: z.string(),
        name: z.string().min(1),
        email: z.string().email(),
        password: z.string().min(MIN_PASSWORD_LENGTH, `パスワードは${MIN_PASSWORD_LENGTH}文字以上にしてください`),
        phone: z.string().optional(),
        address: z.string().optional(),
        birthday: z.string().optional(),
        brandRegisteredAt: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const inv = await db.getInvitationByCode(input.invitationCode);
        if (!inv) throw new TRPCError({ code: "BAD_REQUEST", message: "招待コードが無効です" });
        if (inv.expiresAt && inv.expiresAt < new Date()) throw new TRPCError({ code: "BAD_REQUEST", message: "招待コードの有効期限が切れています" });
        const maxUses = inv.maxUses ?? 1;
        const useCount = inv.useCount ?? 0;
        if (useCount >= maxUses) throw new TRPCError({ code: "BAD_REQUEST", message: "招待コードの使用回数上限に達しています" });

        const email = input.email.trim().toLowerCase();
        if (await db.getUserByEmail(email)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "このメールアドレスは既に登録されています" });
        }

        // 最初の登録者は管理者にする。そうしないと誰も管理画面に入れず、
        // 招待コードの発行もできなくなるため。
        const isFirstUser = !(await db.hasAnyUser());

        const user = await db.createUserWithPassword({
          openId: `local:${randomUUID()}`,
          email,
          passwordHash: await hashPassword(input.password),
          name: input.name,
          phone: input.phone,
          address: input.address,
          birthday: input.birthday ? new Date(input.birthday) : undefined,
          brandRegisteredAt: input.brandRegisteredAt ? new Date(input.brandRegisteredAt) : undefined,
          invitationCode: input.invitationCode,
          role: isFirstUser ? "admin" : "user",
        });
        if (!user) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "会員の作成に失敗しました" });

        await db.useInvitation(input.invitationCode, user.id);

        const token = await sdk.createSessionToken(user.openId, {
          name: user.name ?? "",
          expiresInMs: ONE_YEAR_MS,
        });
        const cookieOptions = getSessionCookieOptions(ctx.req);
        ctx.res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: ONE_YEAR_MS });

        return { success: true as const, isAdmin: isFirstUser };
      }),
    updateProfile: protectedProcedure
      .input(z.object({
        name: z.string().optional(),
        address: z.string().optional(),
        phone: z.string().optional(),
        brandRegisteredAt: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.updateUserProfile(ctx.user.id, {
          name: input.name,
          address: input.address,
          phone: input.phone,
          brandRegisteredAt: input.brandRegisteredAt ? new Date(input.brandRegisteredAt) : undefined,
        });
        return { success: true };
      }),
  }),

  // ─── Logs ─────────────────────────────────────────────────────────────────
  log: router({
    pageView: protectedProcedure
      .input(z.object({ pageName: z.string(), pageUrl: z.string() }))
      .mutation(async ({ ctx, input }) => {
        await db.recordPageView(ctx.user.id, input.pageName, input.pageUrl);
        return { success: true };
      }),
    videoView: protectedProcedure
      .input(z.object({ videoId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.getViewableVideo(ctx.user.id, input.videoId))) throw new TRPCError({ code: "FORBIDDEN", message: "この動画を閲覧する権限がありません" });
        await db.recordVideoView(ctx.user.id, input.videoId);
        return { success: true };
      }),
    heartbeat: protectedProcedure
      .input(z.object({
        sessionId: z.string().min(16).max(128),
        pageName: z.string().max(128).optional(),
        pageUrl: z.string().max(512).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await db.heartbeatMemberSession({
          sessionId: input.sessionId,
          userId: ctx.user.id,
          pageName: input.pageName,
          pageUrl: input.pageUrl,
          userAgent: String(ctx.req.headers["user-agent"] ?? "") || undefined,
        });
        return { success: true };
      }),
  }),

  // ─── Setup Steps ──────────────────────────────────────────────────────────
  setup: router({
    list: protectedProcedure.query(() => db.getSetupSteps()),
    adminList: adminProcedure.query(() => db.getAllSetupSteps()),
    myProgress: protectedProcedure.query(({ ctx }) => db.getSetupProgress(ctx.user.id)),
    toggleCompletion: protectedProcedure
      .input(z.object({ setupStepId: z.number().int().positive() }))
      .mutation(async ({ ctx, input }) => db.toggleSetupStepCompletion(ctx.user.id, input.setupStepId)),
    settings: adminProcedure.query(() => db.getOnboardingSettings()),
    updateSettings: adminProcedure
      .input(z.object({ completionMessage: z.string().max(2000).optional() }))
      .mutation(async ({ input }) => {
        await db.updateOnboardingSettings(input.completionMessage);
        return { success: true as const };
      }),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().optional(),
        sortOrder: z.number().optional(),
        title: z.string(),
        description: z.string().optional(),
        videoUrl: z.string().optional(),
        imageUrl: z.string().optional(),
        imageKey: z.string().optional(),
        linkUrl: z.string().optional(),
        linkLabel: z.string().optional(),
        actions: setupActionsSchema.optional(),
        accessCode: z.string().trim().max(64).optional(),
        actionStyle: z.enum(["buttons", "icons"]).optional(),
        isPublished: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        const { actions, accessCode, ...rest } = input;
        await db.upsertSetupStep({
          ...rest,
          ...(actions !== undefined ? { actions: JSON.stringify(actions) } : {}),
          ...(accessCode !== undefined ? { accessCode: accessCode || null } : {}),
        });
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteSetupStep(input.id);
        return { success: true };
      }),
  }),

  // ─── Contact Items ────────────────────────────────────────────────────────
  contact: router({
    list: protectedProcedure.query(() => db.getContactItems()),
    adminList: adminProcedure.query(() => db.getAllContactItems()),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().optional(),
        sortOrder: z.number().optional(),
        category: z.string(),
        title: z.string(),
        description: z.string().optional(),
        linkUrl: z.string().optional(),
        linkLabel: z.string().optional(),
        iconName: z.string().optional(),
        isPublished: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        await db.upsertContactItem(input);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteContactItem(input.id);
        return { success: true };
      }),
  }),

  // ─── Videos ───────────────────────────────────────────────────────────────
  video: router({
    list: protectedProcedure.query(({ ctx }) => db.getVideosForUser(ctx.user.id)),
    ranking: videoRankingProcedure,
    recordPlayback: videoPlaybackProcedure,
    favorites: protectedProcedure.query(({ ctx }) => db.getFavoriteVideosForUser(ctx.user.id)),
    setFavorite: protectedProcedure
      .input(z.object({ videoId: z.number().int().positive(), favorite: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        if (input.favorite && !(await db.getViewableVideo(ctx.user.id, input.videoId))) {
          throw new TRPCError({ code: "FORBIDDEN", message: "この動画を閲覧する権限がありません" });
        }
        await db.setVideoFavorite(ctx.user.id, input.videoId, input.favorite);
        return { success: true as const };
      }),
    adminList: adminProcedure.query(() => db.getAllVideos()),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().optional(),
        category: z.string().trim().min(1).max(128),
        title: z.string(),
        description: z.string().optional(),
        videoUrl: z.string(),
        thumbnailUrl: z.string().optional(),
        isLatest: z.boolean().optional(),
        isPublished: z.boolean().optional(),
        sortOrder: z.number().optional(),
        videoChannelId: z.number().int().positive().optional(),
        accessTier: z.enum(["common", "wa", "wc125", "mama"]).optional(),
      }))
      .mutation(async ({ input }) => {
        const channel = input.videoChannelId ? await db.getVideoChannelById(input.videoChannelId) : undefined;
        if (input.videoChannelId && !channel) throw new TRPCError({ code: "BAD_REQUEST", message: "動画ソースが見つかりません" });
        if (channel?.accessTier === "wa" && (input.accessTier === "wc125" || input.accessTier === "mama")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "WA専用ソースにはWC限定動画を登録できません" });
        }
        await upsertVideoWithCategory(input);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteVideo(input.id);
        return { success: true };
      }),
    // 視聴進捗を保存（プレイヤーかず5秒ごとに呼び出す）
    saveProgress: protectedProcedure
      .input(z.object({
        videoId: z.number(),
        lastPosition: z.number(), // 秒
        duration: z.number(),     // 秒
      }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.getViewableVideo(ctx.user.id, input.videoId))) throw new TRPCError({ code: "FORBIDDEN", message: "この動画を閲覧する権限がありません" });
        await db.saveVideoProgress(ctx.user.id, input.videoId, input.lastPosition, input.duration);
        return { success: true };
      }),
    // 特定動画の視聴進捗を取得（再生開始位置の後読み用）
    getProgress: protectedProcedure
      .input(z.object({ videoId: z.number() }))
      .query(async ({ ctx, input }) => {
        if (!(await db.getViewableVideo(ctx.user.id, input.videoId))) throw new TRPCError({ code: "FORBIDDEN", message: "この動画を閲覧する権限がありません" });
        return db.getVideoProgress(ctx.user.id, input.videoId);
      }),
    // 自分の全動画視聴進捗一覧
    myProgress: protectedProcedure.query(({ ctx }) => db.getAllVideoProgressByUser(ctx.user.id)),
    // 管理者：全会員の視聴進捗一覧
    allProgress: adminProcedure.query(() => db.getAllVideoProgressAdmin()),
    // 管理者：YouTube再生リストを今すぐ同期する（cronと同じ処理を手動実行）
    syncNow: adminProcedure.mutation(async () => {
      try {
        const result = await syncYouTubeVideos();
        return { success: true as const, ...result };
      } catch (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: (error as Error).message,
        });
      }
    }),
    // 管理者：限定公開動画180本を一括インポート（APIキー不要・何度実行しても安全）
    importSeed: adminProcedure.mutation(async () => {
      try {
        const result = await importSeedVideos();
        return { success: true as const, ...result };
      } catch (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: (error as Error).message,
        });
      }
    }),
    // 管理者：YouTube連携の設定状況と最終同期日時
    syncStatus: adminProcedure.query(async () => {
      const status = await db.getYouTubeSyncStatus();
      return { configured: getYouTubeConfig() !== null, ...status };
    }),
  }),

  // ─── Video Channels (動画ソース) ───────────────────────────────────────────
  videoChannel: router({
    list: adminProcedure.query(() => db.getAllVideoChannels()),
    activeList: protectedProcedure.query(async ({ ctx }) => {
      const member = await db.getMemberAccess(ctx.user.id);
      return (await db.getActiveVideoChannels()).filter((channel) => channel.accessTier === "common" || member?.membershipType === "WA" || ctx.user.role === "admin");
    }),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().int().positive().optional(),
        name: z.string().min(1).max(128),
        description: z.string().max(1000).optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().int().min(0).optional(),
        accessTier: z.enum(["common", "wa"]).optional(),
      }))
      .mutation(async ({ input }) => {
        await db.upsertVideoChannel(input);
        return { success: true as const };
      }),
  }),

  // ─── Teams ─────────────────────────────────────────────────────────────────
  team: router({
    list: adminProcedure.query(() => db.getAllTeams()),
    activeList: protectedProcedure.query(() => db.getActiveTeams()),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().int().positive().optional(),
        name: z.string().min(1).max(128),
        description: z.string().max(1000).optional(),
        isActive: z.boolean().optional(),
        sortOrder: z.number().int().min(0).optional(),
      }))
      .mutation(async ({ input }) => {
        await db.upsertTeam(input);
        return { success: true as const };
      }),
  }),

  // ─── Campaigns (チーム別告知) ──────────────────────────────────────────────
  campaign: router({
    list: protectedProcedure.query(({ ctx }) => db.getCampaignsForUser(ctx.user.id)),
    adminList: adminProcedure.query(() => db.getAllCampaigns()),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().int().positive().optional(),
        title: z.string().min(1).max(255),
        description: z.string().max(5000).optional(),
        imageUrl: z.string().optional(),
        imageKey: z.string().optional(),
        ctaUrl: z.string().optional(),
        ctaLabel: z.string().max(128).optional(),
        audienceType: z.enum(["all", "team"]),
        teamId: z.number().int().positive().nullable().optional(),
        isPublished: z.boolean().optional(),
        sortOrder: z.number().int().min(0).optional(),
      }))
      .mutation(async ({ input }) => {
        if (input.audienceType === "team" && !input.teamId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "チーム限定の場合は対象チームを選択してください" });
        }
        if (input.teamId && !(await db.getTeamById(input.teamId))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "対象チームが見つかりません" });
        }
        await db.upsertCampaign({ ...input, teamId: input.audienceType === "team" ? input.teamId ?? null : null });
        return { success: true as const };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        await db.deleteCampaign(input.id);
        return { success: true as const };
      }),
  }),

  // ─── Events ───────────────────────────────────────────────────────────────
  event: router({
    list: protectedProcedure
      .input(z.object({ from: z.date().optional() }).optional())
      .query(({ ctx, input }) => db.getEventsForUser(ctx.user.id, input?.from)),
    adminList: adminProcedure.query(() => db.getAllEvents()),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().optional(),
        title: z.string(),
        description: z.string().optional(),
        category: z.string(),
        startAt: z.date(),
        endAt: z.date().optional(),
        location: z.string().optional(),
        formUrl: z.string().optional(),
        audienceType: z.enum(["all", "team"]).optional(),
        teamId: z.number().int().positive().nullable().optional(),
        isPublished: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
        if (input.audienceType === "team" && !input.teamId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "チーム限定の場合は対象チームを選択してください" });
        }
        if (input.teamId && !(await db.getTeamById(input.teamId))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "対象チームが見つかりません" });
        }
        await db.upsertEvent({ ...input, teamId: input.audienceType === "team" ? input.teamId ?? null : null });
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteEvent(input.id);
        return { success: true };
      }),
    // カレンダーの絞り込みタブに出すグループ名一覧
    groups: protectedProcedure.query(() => db.getEventGroups()),
    // 管理者：スプレッドシートを今すぐ同期する（cronと同じ処理を手動実行）
    syncNow: adminProcedure.mutation(async () => {
      try {
        const result = await syncEventSheets();
        return { success: true as const, ...result };
      } catch (error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: (error as Error).message,
        });
      }
    }),
    // 管理者：連携の設定状況と最終同期日時
    syncStatus: adminProcedure.query(async () => {
      const status = await db.getEventSyncStatus();
      const sources = getEventSheetSources();
      return {
        configured: sources.length > 0,
        sheetLabels: sources.map((s) => s.label),
        ...status,
      };
    }),
  }),

  // ─── External Links ───────────────────────────────────────────────────────
  link: router({
    list: protectedProcedure.query(() => db.getExternalLinks()),
    adminList: adminProcedure.query(() => db.getAllExternalLinks()),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().optional(),
        category: z.string(),
        title: z.string(),
        description: z.string().optional(),
        url: z.string(),
        isPublished: z.boolean().optional(),
        sortOrder: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        await db.upsertExternalLink(input);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteExternalLink(input.id);
        return { success: true };
      }),
  }),

  // ─── Managed Images ───────────────────────────────────────────────────────
  image: router({
    list: protectedProcedure.query(() => db.getManagedImages()),
    upload: adminProcedure
      .input(z.object({
        slot: z.string(),
        label: z.string(),
        base64: z.string(),
        mimeType: z.string(),
      }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.base64, "base64");
        const key = `images/${input.slot}-${Date.now()}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        await db.upsertManagedImage(input.slot, input.label, url, key);
        return { success: true, url };
      }),
    updateUrl: adminProcedure
      .input(z.object({ slot: z.string(), label: z.string(), imageUrl: z.string() }))
      .mutation(async ({ input }) => {
        await db.upsertManagedImage(input.slot, input.label, input.imageUrl);
        return { success: true };
      }),
  }),

  // ─── Testimonials ──────────────────────────────────────────────────────────
  testimonial: router({
    list: publicProcedure.query(() => db.getTestimonials(true)),
    adminList: adminProcedure.query(() => db.getTestimonials(false)),
    upsert: adminProcedure
      .input(
        z.object({
          id: z.number().optional(),
          title: z.string().min(1),
          authorName: z.string().min(1),
          authorLabel: z.string().optional(),
          content: z.string().min(1),
          category: z.string().default("健康"),
          oilsUsed: z.string().optional(),
          imageUrl: z.string().optional(),
          isPublished: z.enum(["published", "draft"]).default("draft"),
          sortOrder: z.number().default(0),
        })
      )
      .mutation(async ({ input }) => {
        await db.upsertTestimonial(input);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteTestimonial(input.id);
        return { success: true };
      }),
    uploadImage: adminProcedure
      .input(z.object({ base64: z.string().min(1), mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]) }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.base64, "base64");
        if (buffer.length > 8 * 1024 * 1024) {
          throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "画像は8MB以下にしてください" });
        }
        const extension = input.mimeType === "image/png" ? "png" : input.mimeType === "image/webp" ? "webp" : "jpg";
        const { url } = await storagePut(`testimonials/${Date.now()}.${extension}`, buffer, input.mimeType);
        return { success: true as const, url };
      }),
  }),

  // ─── Exclusive contents (限定コンテンツ) ────────────────────────────────────
  exclusiveContent: router({
    list: protectedProcedure
      .input(z.object({ viewerId: z.number().int().positive().optional(), accessTokens: z.record(z.string().regex(/^\d+$/), z.string().max(512)).refine((tokens) => Object.keys(tokens).length <= 20).optional() }).optional())
      .query(({ ctx, input }) => {
        if (input?.viewerId && input.viewerId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "本人のコンテンツだけ閲覧できます" });
        const sessionCookie = parseCookieHeader(ctx.req.headers.cookie ?? "")[COOKIE_NAME] ?? "";
        return db.getExclusiveContentsForUser(ctx.user.id, (content) => verifyExclusiveToken(input?.accessTokens?.[String(content.id)], { userId: ctx.user.id, contentId: content.id, passcodeHash: content.passcodeHash ?? "", sessionCookie }), ctx.user.role === "admin");
      }),
    adminList: adminProcedure.query(() => db.getAllExclusiveContents()),
    uploadThumbnail: adminProcedure
      .input(exclusiveThumbnailInputSchema)
      .mutation(async ({ input }) => {
        const { buffer, extension } = decodeExclusiveThumbnail(input);
        const { key, url } = await storagePut(`exclusive-thumbnails/${randomUUID()}.${extension}`, buffer, input.mimeType);
        return { success: true as const, key, url };
      }),
    upsert: adminProcedure
      .input(z.object({
        id: z.number().int().positive().optional(),
        title: z.string().min(1).max(255),
        description: z.string().max(5000).optional(),
        videoUrl: z.string().url(),
        thumbnailUrl: z.string().max(2048).nullable().optional(),
        accessMode: z.enum(["passcode", "admin_approval"]),
        passcode: z.string().min(8).max(200).optional(),
        isPublished: z.boolean().optional(),
        sortOrder: z.number().int().min(0).optional(),
      }))
      .mutation(async ({ input }) => {
        const current = input.id ? await db.getExclusiveContentById(input.id) : undefined;
        if (input.id && !current) {
          throw new TRPCError({ code: "NOT_FOUND", message: "限定コンテンツが見つかりません" });
        }
        let passcodeHash: string | null = null;
        if (input.accessMode === "passcode") {
          if (input.passcode) {
            passcodeHash = await hashPassword(input.passcode);
          } else if (current?.accessMode === "passcode" && current.passcodeHash) {
            passcodeHash = current.passcodeHash;
          } else {
            throw new TRPCError({ code: "BAD_REQUEST", message: "パスコードを8文字以上で設定してください" });
          }
        }
        const { passcode: _passcode, ...payload } = input;
        await db.upsertExclusiveContent({ ...payload, passcodeHash });
        return { success: true as const };
      }),
    unlock: protectedProcedure
      .input(z.object({ contentId: z.number().int().positive(), passcode: z.string().min(8).max(200) }))
      .mutation(async ({ ctx, input }) => {
        const content = await db.getExclusiveContentById(input.contentId);
        if (!content || !content.isPublished || content.accessMode !== "passcode" || !(await verifyPassword(input.passcode, content.passcodeHash))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "パスコードが正しくないか、コンテンツを利用できません" });
        }
        const sessionCookie = parseCookieHeader(ctx.req.headers.cookie ?? "")[COOKIE_NAME] ?? "";
        if (!sessionCookie || !content.passcodeHash) throw new TRPCError({ code: "UNAUTHORIZED", message: "もう一度ログインしてください" });
        const accessToken = issueExclusiveToken({ userId: ctx.user.id, contentId: content.id, passcodeHash: content.passcodeHash, sessionCookie });
        return { success: true as const, contentId: content.id, accessToken };
      }),
    setAccess: adminProcedure
      .input(z.object({ userId: z.number().int().positive(), contentId: z.number().int().positive(), approved: z.boolean() }))
      .mutation(async ({ ctx, input }) => {
        const content = await db.getExclusiveContentById(input.contentId);
        if (!(await db.getUserById(input.userId)) || !content) {
          throw new TRPCError({ code: "NOT_FOUND", message: "会員または限定コンテンツが見つかりません" });
        }
        if (content.accessMode !== "admin_approval") throw new TRPCError({ code: "BAD_REQUEST", message: "パスコード式のコンテンツはパスコードの入力が必要です" });
        if (input.approved) await db.grantExclusiveContentAccess(input.userId, input.contentId, ctx.user.id);
        else await db.revokeExclusiveContentAccess(input.userId, input.contentId);
        return { success: true as const };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        await db.deleteExclusiveContent(input.id);
        return { success: true as const };
      }),
  }),
  // ─── Topics ──────────────────────────────────────────────────────────────
  topic: router({
    list: protectedProcedure.query(() => db.getTopics(true)),
    adminList: adminProcedure.query(() => db.getTopics(false)),
    upsert: adminProcedure
      .input(
        z.object({
          id: z.number().optional(),
          title: z.string().min(1).max(200),
          body: z.string().optional(),
          imageUrl: z.string().optional(),
          buttonText: z.string().optional(),
          buttonUrl: z.string().optional(),
          sortOrder: z.number().default(0),
          isPublished: z.enum(["published", "draft"]).default("published"),
        })
      )
      .mutation(async ({ input }) => {
        if (!input.id) {
          const currentTopics = await db.getTopics(false);
          if (!canAddHomeCarouselItem(currentTopics.length)) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: `ホームのスライドは最大${HOME_CAROUSEL_MAX_ITEMS}件までです。追加する場合は既存のスライドを削除してください。`,
            });
          }
        }
        await db.upsertTopic(input);
        return { success: true };
      }),
    uploadImage: adminProcedure
      .input(z.object({ base64: z.string().min(1), mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]) }))
      .mutation(async ({ input }) => {
        const buffer = Buffer.from(input.base64, "base64");
        if (buffer.length > 8 * 1024 * 1024) {
          throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "画像は8MB以下にしてください" });
        }
        const extension = input.mimeType === "image/png" ? "png" : input.mimeType === "image/webp" ? "webp" : "jpg";
        const { url } = await storagePut(`home-carousel/${Date.now()}.${extension}`, buffer, input.mimeType);
        return { success: true as const, url };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteTopic(input.id);
        return { success: true };
      }),
  }),

  // ─── Admin ────────────────────────────────────────────────────────────────
  admin: router({
    stats: adminProcedure.query(() => db.getDashboardStats()),
    users: adminProcedure.query(() => db.getAllUsers()),
    memberContentLogs: memberContentLogsProcedure,
    updateMemberPermissions: adminProcedure
      .input(z.object({
        userId: z.number().int().positive(),
        membershipType: z.enum(["WA", "WC"]),
        wc125Access: z.boolean(),
        mamaAccess: z.boolean(),
        wc125Code: z.string().max(32).optional(),
        mamaCode: z.string().max(32).optional(),
        teamId: z.number().int().positive().nullable(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (!(await db.getUserById(input.userId))) throw new TRPCError({ code: "NOT_FOUND", message: "会員が見つかりません" });
        if (input.teamId && !(await db.getTeamById(input.teamId))) throw new TRPCError({ code: "BAD_REQUEST", message: "所属チームが見つかりません" });
        const { userId, ...desired } = input;
        await db.updateMemberPermissions(userId, ctx.user.id, desired);
        return { success: true as const };
      }),
    userDetail: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const user = await db.getUserById(input.id);
        const loginHistory = await db.getLoginLogsByUser(input.id);
        const pageHistory = await db.getPageViewsByUser(input.id);
        return { user, loginHistory, pageHistory };
      }),
    setRole: adminProcedure
      .input(z.object({ userId: z.number(), role: z.enum(["user", "admin"]) }))
      .mutation(async ({ input }) => {
        await db.setUserRole(input.userId, input.role);
        return { success: true };
      }),
    updateMemberAccess: adminProcedure
      .input(z.object({
        userId: z.number().int().positive(),
        contentAccess: z.enum(["full", "limited"]),
        allowedVideoChannelId: z.number().int().positive().nullable(),
        teamId: z.number().int().positive().nullable(),
      }))
      .mutation(async ({ input }) => {
        if (!(await db.getUserById(input.userId))) {
          throw new TRPCError({ code: "NOT_FOUND", message: "会員が見つかりません" });
        }
        if (input.contentAccess === "limited" && !input.allowedVideoChannelId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "一部閲覧権限では閲覧可能な動画ソースを1つ選択してください" });
        }
        if (input.allowedVideoChannelId && !(await db.getVideoChannelById(input.allowedVideoChannelId))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "動画ソースが見つかりません" });
        }
        if (input.teamId && !(await db.getTeamById(input.teamId))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "チームが見つかりません" });
        }
        await db.updateMemberAccess(input.userId, {
          contentAccess: input.contentAccess,
          allowedVideoChannelId: input.contentAccess === "limited" ? input.allowedVideoChannelId : null,
          teamId: input.teamId,
        });
        return { success: true as const };
      }),
    pageViewStats: adminProcedure.query(() => db.getPageViewStats()),
    videoViewStats: adminProcedure.query(() => db.getVideoViewStats()),
    allPageViews: adminProcedure.query(() => db.getAllPageViews()),
    monthlyUsage: adminProcedure
      .input(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }))
      .query(({ input }) => db.getMonthlyUsageSummary(input.month)),
    recentSessions: adminProcedure.query(() => db.getRecentMemberSessions()),
  }),
});

export type AppRouter = typeof appRouter;
