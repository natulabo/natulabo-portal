import { and, desc, eq, gte, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  campaigns,
  exclusiveContentAccess,
  exclusiveContents,
  InsertUser,
  InsertTestimonial,
  InsertTopic,
  contactItems,
  events,
  externalLinks,
  invitations,
  loginLogs,
  memberAccessAudits,
  memberSessions,
  managedImages,
  onboardingSettings,
  pageViews,
  passwordResetRequests,
  setupStepCompletions,
  setupSteps,
  teams,
  testimonials,
  topics,
  users,
  videoChannels,
  videoFavorites,
  videoViews,
  videos,
} from "../drizzle/schema";
import { canViewTeamContent, canViewVideo, type MemberContentAccess } from "./contentAccess";
import { ENV } from "./_core/env";
import { validateMemberPermissions, type MemberPermissionState } from "./memberPermissions";
import { toMemberExclusiveContent } from "./exclusivePolicy";

let _db: ReturnType<typeof drizzle> | null = null;
let lastSessionCleanupAt = 0;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ─── Users ───────────────────────────────────────────────────────────────────

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};

  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    const value = user[field];
    if (value === undefined) continue;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  }

  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();

  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getAllUsers() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(desc(users.createdAt));
}

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result[0];
}

export async function updateUserProfile(
  id: number,
  data: { name?: string; address?: string; phone?: string; birthday?: Date; brandRegisteredAt?: Date }
) {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set(data).where(eq(users.id, id));
}

/** メールアドレスで会員を引く。ログイン時の本人特定に使う。 */
export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result[0];
}

/** メール＋パスワードで新規会員を作成する。作成した会員を返す。 */
export async function createUserWithPassword(data: {
  openId: string;
  email: string;
  passwordHash: string;
  name: string;
  phone?: string;
  address?: string;
  birthday?: Date;
  brandRegisteredAt?: Date;
  invitationCode?: string;
  role?: "user" | "admin";
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(users).values({
    openId: data.openId,
    email: data.email,
    passwordHash: data.passwordHash,
    name: data.name,
    phone: data.phone,
    address: data.address,
    birthday: data.birthday,
    brandRegisteredAt: data.brandRegisteredAt,
    invitationCode: data.invitationCode,
    loginMethod: "password",
    role: data.role ?? "user",
    lastSignedIn: new Date(),
  });
  return getUserByEmail(data.email);
}

/** ログイン日時を更新する。 */
export async function touchLastSignedIn(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, id));
}

/** パスワードを設定・変更する。 */
export async function setUserPassword(id: number, passwordHash: string) {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ passwordHash }).where(eq(users.id, id));
}

export async function createPasswordResetRequest(email: string, userId?: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.insert(passwordResetRequests).values({ email, userId });
  return Number(result[0].insertId);
}

/** 同じ会員への自動再設定メールの連続送信を抑制する。 */
export async function hasRecentPasswordResetEmail(userId: number, since: Date): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const result = await db.select({ id: passwordResetRequests.id })
    .from(passwordResetRequests)
    .where(and(
      eq(passwordResetRequests.userId, userId),
      isNotNull(passwordResetRequests.issuedAt),
      isNull(passwordResetRequests.issuedBy),
      isNull(passwordResetRequests.usedAt),
      gte(passwordResetRequests.issuedAt, since),
    ))
    .limit(1);
  return result.length > 0;
}

/** 配信失敗時はトークンを破棄し、会員が再送を試せるようにする。 */
export async function cancelPasswordResetToken(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(passwordResetRequests).set({ tokenHash: null, issuedAt: null, expiresAt: null })
    .where(and(eq(passwordResetRequests.id, id), isNull(passwordResetRequests.issuedBy), isNull(passwordResetRequests.usedAt)));
}

export async function issuePasswordResetToken(id: number, tokenHash: string, expiresAt: Date) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const [result] = await db.update(passwordResetRequests)
    .set({ tokenHash, issuedBy: null, issuedAt: new Date(), expiresAt })
    .where(and(eq(passwordResetRequests.id, id), isNull(passwordResetRequests.usedAt)));
  if (result.affectedRows !== 1) throw new Error("Password reset request no longer available");
}

export async function getPasswordResetByHash(tokenHash: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(passwordResetRequests).where(eq(passwordResetRequests.tokenHash, tokenHash)).limit(1);
  return result[0];
}

/** 使用済み・失効済みのリンクではパスワードを更新せず、同時利用も1回に制限する。 */
export async function resetPasswordWithToken(tokenHash: string, passwordHash: string): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async (tx) => {
    const now = new Date();
    const [request] = await tx.select().from(passwordResetRequests)
      .where(and(
        eq(passwordResetRequests.tokenHash, tokenHash),
        isNull(passwordResetRequests.usedAt),
        gte(passwordResetRequests.expiresAt, now),
      ))
      .limit(1);
    if (!request?.userId) return false;

    const [claimed] = await tx.update(passwordResetRequests).set({ usedAt: now })
      .where(and(
        eq(passwordResetRequests.id, request.id),
        isNull(passwordResetRequests.usedAt),
        gte(passwordResetRequests.expiresAt, now),
      ));
    if (claimed.affectedRows !== 1) return false;

    await tx.update(users).set({ passwordHash }).where(eq(users.id, request.userId));
    await tx.update(passwordResetRequests).set({ usedAt: now })
      .where(and(
        eq(passwordResetRequests.userId, request.userId),
        isNotNull(passwordResetRequests.tokenHash),
        isNull(passwordResetRequests.usedAt),
      ));
    return true;
  });
}

/** 会員が1人も存在しないか。最初の登録者を管理者にするために使う。 */
export async function hasAnyUser() {
  const db = await getDb();
  if (!db) return true;
  const rows = await db.select({ id: users.id }).from(users).limit(1);
  return rows.length > 0;
}

export async function setUserRole(id: number, role: "user" | "admin") {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ role }).where(eq(users.id, id));
}

export async function updateMemberAccess(
  id: number,
  data: {
    contentAccess: "full" | "limited";
    allowedVideoChannelId: number | null;
    teamId: number | null;
  },
) {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set(data).where(eq(users.id, id));
}

export async function getMemberAccess(userId: number): Promise<MemberContentAccess | null> {
  const user = await getUserById(userId);
  if (!user) return null;
  return {
    role: user.role,
    contentAccess: user.contentAccess,
    allowedVideoChannelId: user.allowedVideoChannelId,
    teamId: user.teamId,
    membershipType: user.membershipType,
    wc125Access: user.wc125Access,
    mamaAccess: user.mamaAccess,
  };
}

/** コード検証・権限更新・変更履歴を1トランザクションで保存する。 */
export async function updateMemberPermissions(
  userId: number,
  changedBy: number,
  desired: MemberPermissionState & { wc125Code?: string; mamaCode?: string },
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(users).where(eq(users.id, userId)).limit(1).for("update");
    if (!current) throw new Error("会員が見つかりません");
    const next = validateMemberPermissions(current, desired);
    const previous = { membershipType: current.membershipType, wc125Access: current.wc125Access, mamaAccess: current.mamaAccess, teamId: current.teamId };
    await tx.update(users).set({ ...next, contentAccess: "full", allowedVideoChannelId: null }).where(eq(users.id, userId));
    await tx.insert(memberAccessAudits).values({ userId, changedBy, previousAccess: JSON.stringify(previous), nextAccess: JSON.stringify(next) });
    return next;
  });
}

// ─── Invitations ─────────────────────────────────────────────────────────────

export async function getInvitationByCode(code: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(invitations).where(eq(invitations.code, code)).limit(1);
  return result[0];
}

export async function getAllInvitations() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(invitations).orderBy(desc(invitations.createdAt));
}

export async function createInvitation(data: {
  code: string;
  createdBy?: number;
  maxUses?: number;
  expiresAt?: Date;
  note?: string;
}) {
  const db = await getDb();
  if (!db) return;
  await db.insert(invitations).values(data);
}

export async function useInvitation(code: string, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(invitations)
    .set({ usedBy: userId, usedAt: new Date(), useCount: sql`useCount + 1` })
    .where(eq(invitations.code, code));
}

// ─── Setup Steps ─────────────────────────────────────────────────────────────

export async function getSetupSteps() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(setupSteps).where(eq(setupSteps.isPublished, true)).orderBy(setupSteps.sortOrder);
}

export async function getAllSetupSteps() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(setupSteps).orderBy(setupSteps.sortOrder);
}

export async function upsertSetupStep(data: Partial<typeof setupSteps.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(setupSteps).set(rest).where(eq(setupSteps.id, id));
  } else {
    await db.insert(setupSteps).values(data as typeof setupSteps.$inferInsert);
  }
}

export async function deleteSetupStep(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(setupSteps).where(eq(setupSteps.id, id));
}

export async function getSetupProgress(userId: number) {
  const db = await getDb();
  if (!db) return { completedStepIds: [] as number[], completionMessage: null as string | null };
  const [completed, settings] = await Promise.all([
    db.select({ setupStepId: setupStepCompletions.setupStepId })
      .from(setupStepCompletions)
      .where(eq(setupStepCompletions.userId, userId)),
    db.select().from(onboardingSettings).orderBy(onboardingSettings.id).limit(1),
  ]);
  return {
    completedStepIds: completed.map((row) => row.setupStepId),
    completionMessage: settings[0]?.completionMessage ?? null,
  };
}

export async function toggleSetupStepCompletion(userId: number, setupStepId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const step = await db.select({ id: setupSteps.id, isPublished: setupSteps.isPublished })
    .from(setupSteps)
    .where(eq(setupSteps.id, setupStepId))
    .limit(1);
  if (!step[0]?.isPublished) throw new Error("対象のステップが見つかりません");
  const existing = await db.select({ id: setupStepCompletions.id })
    .from(setupStepCompletions)
    .where(and(eq(setupStepCompletions.userId, userId), eq(setupStepCompletions.setupStepId, setupStepId)))
    .limit(1);
  if (existing[0]) {
    await db.delete(setupStepCompletions).where(eq(setupStepCompletions.id, existing[0].id));
    return { completed: false };
  }
  await db.insert(setupStepCompletions).values({ userId, setupStepId });
  return { completed: true };
}

export async function getOnboardingSettings() {
  const db = await getDb();
  if (!db) return { completionMessage: null as string | null };
  const rows = await db.select().from(onboardingSettings).orderBy(onboardingSettings.id).limit(1);
  return { completionMessage: rows[0]?.completionMessage ?? null };
}

export async function updateOnboardingSettings(completionMessage?: string) {
  const db = await getDb();
  if (!db) return;
  const rows = await db.select({ id: onboardingSettings.id }).from(onboardingSettings).orderBy(onboardingSettings.id).limit(1);
  if (rows[0]) {
    await db.update(onboardingSettings).set({ completionMessage: completionMessage ?? null }).where(eq(onboardingSettings.id, rows[0].id));
  } else {
    await db.insert(onboardingSettings).values({ completionMessage: completionMessage ?? null });
  }
}

// ─── Contact Items ────────────────────────────────────────────────────────────

export async function getContactItems() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(contactItems).where(eq(contactItems.isPublished, true)).orderBy(contactItems.sortOrder);
}

export async function getAllContactItems() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(contactItems).orderBy(contactItems.sortOrder);
}

export async function upsertContactItem(data: Partial<typeof contactItems.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(contactItems).set(rest).where(eq(contactItems.id, id));
  } else {
    await db.insert(contactItems).values(data as typeof contactItems.$inferInsert);
  }
}

export async function deleteContactItem(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(contactItems).where(eq(contactItems.id, id));
}

// ─── Videos ──────────────────────────────────────────────────────────────────

export async function getActiveVideoChannels() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(videoChannels).where(eq(videoChannels.isActive, true)).orderBy(videoChannels.sortOrder, videoChannels.name);
}

export async function getAllVideoChannels() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(videoChannels).orderBy(videoChannels.sortOrder, videoChannels.name);
}

export async function getVideoChannelById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(videoChannels).where(eq(videoChannels.id, id)).limit(1);
  return rows[0];
}

/** 既存のYouTube同期・180本インポートに使う標準の動画ソース。 */
export async function getDefaultVideoChannelId() {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select({ id: videoChannels.id })
    .from(videoChannels)
    .where(and(eq(videoChannels.isActive, true), eq(videoChannels.accessTier, "common")))
    .orderBy(videoChannels.sortOrder, videoChannels.id)
    .limit(1);
  return rows[0]?.id ?? null;
}

export async function upsertVideoChannel(data: {
  id?: number;
  name: string;
  description?: string;
  isActive?: boolean;
  sortOrder?: number;
  accessTier?: "common" | "wa";
}) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(videoChannels).set(rest).where(eq(videoChannels.id, id));
  } else {
    await db.insert(videoChannels).values(data);
  }
}

export async function getVideosForUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const [member, rows] = await Promise.all([
    getMemberAccess(userId),
    db
    .select({ video: videos, sourceAccessTier: videoChannels.accessTier })
    .from(videos)
    .leftJoin(videoChannels, eq(videos.videoChannelId, videoChannels.id))
    .where(eq(videos.isPublished, true))
    .orderBy(desc(videos.publishedAt), videos.sortOrder),
  ]);
  if (!member) return [];
  return rows.map((row) => ({ ...row.video, sourceAccessTier: row.sourceAccessTier })).filter((video) => canViewVideo(member, video));
}

export async function getAllVideos() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(videos).orderBy(videos.category, videos.sortOrder);
}

/** 一覧・直リンク・お気に入りで共通の認可を利用する。 */
export async function getViewableVideo(userId: number, videoId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const [member, rows] = await Promise.all([
    getMemberAccess(userId),
    db.select({ video: videos, sourceAccessTier: videoChannels.accessTier }).from(videos)
      .leftJoin(videoChannels, eq(videos.videoChannelId, videoChannels.id))
      .where(and(eq(videos.id, videoId), eq(videos.isPublished, true))).limit(1),
  ]);
  const video = rows[0] ? { ...rows[0].video, sourceAccessTier: rows[0].sourceAccessTier } : undefined;
  return member && video && canViewVideo(member, video) ? video : undefined;
}

/** 権限変更・非公開化後の動画はお気に入りに残っていてもURLを返さない。 */
export async function getFavoriteVideosForUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const [member, rows] = await Promise.all([
    getMemberAccess(userId),
    db.select({ video: videos, sourceAccessTier: videoChannels.accessTier }).from(videoFavorites)
      .innerJoin(videos, eq(videoFavorites.videoId, videos.id))
      .leftJoin(videoChannels, eq(videos.videoChannelId, videoChannels.id))
      .where(and(eq(videoFavorites.userId, userId), eq(videos.isPublished, true)))
      .orderBy(desc(videoFavorites.createdAt)),
  ]);
  return member ? rows.map((row) => ({ ...row.video, sourceAccessTier: row.sourceAccessTier })).filter((video) => canViewVideo(member, video)) : [];
}

/** 状態指定により、再試行・同時クリックでも重複保存しない。 */
export async function setVideoFavorite(userId: number, videoId: number, favorite: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  if (favorite) {
    await db.insert(videoFavorites).values({ userId, videoId })
      .onDuplicateKeyUpdate({ set: { videoId } });
  } else {
    await db.delete(videoFavorites).where(and(eq(videoFavorites.userId, userId), eq(videoFavorites.videoId, videoId)));
  }
}

export async function upsertVideo(data: Partial<typeof videos.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(videos).set(rest).where(eq(videos.id, id));
  } else {
    await db.insert(videos).values(data as typeof videos.$inferInsert);
  }
}

export async function deleteVideo(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(videoFavorites).where(eq(videoFavorites.videoId, id));
  await db.delete(videos).where(eq(videos.id, id));
}

/** YouTube から取り込んだ動画の件数と、最後に同期した日時を返す（管理画面の表示用）。 */
export async function getYouTubeSyncStatus() {
  const db = await getDb();
  if (!db) return { syncedCount: 0, lastSyncedAt: null as Date | null };
  const rows = await db
    .select({ syncedAt: videos.syncedAt })
    .from(videos)
    .where(sql`${videos.youtubeVideoId} is not null`)
    .orderBy(desc(videos.syncedAt));
  return {
    syncedCount: rows.length,
    lastSyncedAt: rows[0]?.syncedAt ?? null,
  };
}

// ─── Teams and Campaigns ─────────────────────────────────────────────────────

export async function getActiveTeams() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(teams).where(eq(teams.isActive, true)).orderBy(teams.sortOrder, teams.name);
}

export async function getAllTeams() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(teams).orderBy(teams.sortOrder, teams.name);
}

export async function getTeamById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(teams).where(eq(teams.id, id)).limit(1);
  return rows[0];
}

export async function upsertTeam(data: {
  id?: number;
  name: string;
  description?: string;
  isActive?: boolean;
  sortOrder?: number;
}) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(teams).set(rest).where(eq(teams.id, id));
  } else {
    await db.insert(teams).values(data);
  }
}

export async function getCampaignsForUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  const [member, rows] = await Promise.all([
    getMemberAccess(userId),
    db.select().from(campaigns).where(eq(campaigns.isPublished, true)).orderBy(campaigns.sortOrder, desc(campaigns.createdAt)),
  ]);
  if (!member) return [];
  return rows.filter((campaign) => canViewTeamContent(member, campaign));
}

export async function getAllCampaigns() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(campaigns).orderBy(campaigns.sortOrder, desc(campaigns.createdAt));
}

export async function upsertCampaign(data: Partial<typeof campaigns.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(campaigns).set(rest).where(eq(campaigns.id, id));
  } else {
    await db.insert(campaigns).values(data as typeof campaigns.$inferInsert);
  }
}

export async function deleteCampaign(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(campaigns).where(eq(campaigns.id, id));
}

// ─── Events ──────────────────────────────────────────────────────────────────

export async function getEventsForUser(userId: number, from?: Date) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [eq(events.isPublished, true)];
  if (from) conditions.push(gte(events.startAt, from));
  const [member, rows] = await Promise.all([
    getMemberAccess(userId),
    db.select().from(events).where(and(...conditions)).orderBy(events.startAt),
  ]);
  if (!member) return [];
  const teamRows = await getAllTeams();
  const teamNames = new Map(teamRows.map((team) => [team.id, team.name]));
  return rows
    .filter((event) => canViewTeamContent(member, event))
    .map((event) => ({ ...event, teamName: event.teamId ? teamNames.get(event.teamId) ?? null : null }));
}

/**
 * 認証情報を送れない公開カレンダー用のイベント一覧。
 * チーム限定情報はURL共有などによる露出を防ぐため、全会員向けだけを返す。
 */
export async function getEvents(from?: Date) {
  const db = await getDb();
  if (!db) return [];
  const conditions = [eq(events.isPublished, true), eq(events.audienceType, "all")];
  if (from) conditions.push(gte(events.startAt, from));
  return db.select().from(events).where(and(...conditions)).orderBy(events.startAt);
}

export async function getAllEvents() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(events).orderBy(events.startAt);
}

export async function upsertEvent(data: Partial<typeof events.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(events).set(rest).where(eq(events.id, id));
  } else {
    await db.insert(events).values(data as typeof events.$inferInsert);
  }
}

export async function deleteEvent(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(events).where(eq(events.id, id));
}

/** イベントに設定されているグループ名の一覧（カレンダーの絞り込みタブ用）。 */
export async function getEventGroups() {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .selectDistinct({ groupName: events.groupName })
    .from(events)
    .where(and(eq(events.isPublished, true), isNotNull(events.groupName)));
  return rows.map((r) => r.groupName as string).filter(Boolean).sort();
}

/** スプレッドシート同期の状況（管理画面の表示用）。 */
export async function getEventSyncStatus() {
  const db = await getDb();
  if (!db) return { syncedCount: 0, lastSyncedAt: null as Date | null };
  const rows = await db
    .select({ syncedAt: events.syncedAt })
    .from(events)
    .where(isNotNull(events.sourceKey))
    .orderBy(desc(events.syncedAt));
  return { syncedCount: rows.length, lastSyncedAt: rows[0]?.syncedAt ?? null };
}

// ─── External Links ───────────────────────────────────────────────────────────

export async function getExternalLinks() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(externalLinks).where(eq(externalLinks.isPublished, true)).orderBy(externalLinks.category, externalLinks.sortOrder);
}

export async function getAllExternalLinks() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(externalLinks).orderBy(externalLinks.category, externalLinks.sortOrder);
}

export async function upsertExternalLink(data: Partial<typeof externalLinks.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(externalLinks).set(rest).where(eq(externalLinks.id, id));
  } else {
    await db.insert(externalLinks).values(data as typeof externalLinks.$inferInsert);
  }
}

export async function deleteExternalLink(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(externalLinks).where(eq(externalLinks.id, id));
}

// ─── Managed Images ───────────────────────────────────────────────────────────

export async function getManagedImages() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(managedImages);
}

export async function getManagedImageBySlot(slot: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(managedImages).where(eq(managedImages.slot, slot)).limit(1);
  return result[0];
}

export async function upsertManagedImage(slot: string, label: string, imageUrl: string, imageKey?: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .insert(managedImages)
    .values({ slot, label, imageUrl, imageKey })
    .onDuplicateKeyUpdate({ set: { imageUrl, imageKey } });
}

// ─── Exclusive contents ──────────────────────────────────────────────────────

export async function getExclusiveContentsForUser(userId: number, verifyPasscode: (content: typeof exclusiveContents.$inferSelect) => boolean = () => false, isAdmin = false) {
  const db = await getDb();
  if (!db) return [];
  const [contents, accessRows] = await Promise.all([
    db.select().from(exclusiveContents).where(eq(exclusiveContents.isPublished, true)).orderBy(exclusiveContents.sortOrder, desc(exclusiveContents.createdAt)),
    db.select().from(exclusiveContentAccess).where(eq(exclusiveContentAccess.userId, userId)),
  ]);
  const approvedIds = new Set(
    accessRows.filter((row) => row.accessStatus === "approved").map((row) => row.exclusiveContentId),
  );
  return contents.map((content) => toMemberExclusiveContent(content, approvedIds.has(content.id), content.accessMode === "passcode" && verifyPasscode(content), isAdmin));
}

export async function getAllExclusiveContents() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(exclusiveContents).orderBy(exclusiveContents.sortOrder, desc(exclusiveContents.createdAt));
}

export async function getExclusiveContentById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(exclusiveContents).where(eq(exclusiveContents.id, id)).limit(1);
  return rows[0];
}

export async function upsertExclusiveContent(data: Partial<typeof exclusiveContents.$inferInsert> & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.transaction(async (tx) => {
      const [current] = await tx.select().from(exclusiveContents).where(eq(exclusiveContents.id, id)).limit(1).for("update");
      if (!current) throw new Error("限定コンテンツが見つかりません");
      await tx.update(exclusiveContents).set(rest).where(eq(exclusiveContents.id, id));
      if (rest.accessMode && rest.accessMode !== current.accessMode) {
        // パスコード解除の古い記録を、管理者承認へ流用させない。
        await tx.update(exclusiveContentAccess).set({ accessStatus: "revoked" }).where(eq(exclusiveContentAccess.exclusiveContentId, id));
      }
    });
  } else {
    await db.insert(exclusiveContents).values(data as typeof exclusiveContents.$inferInsert);
  }
}

export async function deleteExclusiveContent(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(exclusiveContents).where(eq(exclusiveContents.id, id));
}

export async function grantExclusiveContentAccess(userId: number, exclusiveContentId: number, grantedBy: number) {
  const db = await getDb();
  if (!db) return;
  const now = new Date();
  await db.insert(exclusiveContentAccess).values({
    userId,
    exclusiveContentId,
    accessStatus: "approved",
    grantedBy,
    grantedAt: now,
  }).onDuplicateKeyUpdate({
    set: { accessStatus: "approved", grantedBy, grantedAt: now },
  });
}

export async function revokeExclusiveContentAccess(userId: number, exclusiveContentId: number) {
  const db = await getDb();
  if (!db) return;
  await db.insert(exclusiveContentAccess).values({
    userId,
    exclusiveContentId,
    accessStatus: "revoked",
  }).onDuplicateKeyUpdate({ set: { accessStatus: "revoked" } });
}

export async function hasExclusiveContentAccess(userId: number, exclusiveContentId: number) {
  const db = await getDb();
  if (!db) return false;
  const rows = await db.select({ accessStatus: exclusiveContentAccess.accessStatus })
    .from(exclusiveContentAccess)
    .where(and(eq(exclusiveContentAccess.userId, userId), eq(exclusiveContentAccess.exclusiveContentId, exclusiveContentId)))
    .limit(1);
  return rows[0]?.accessStatus === "approved";
}

// ─── Logs ─────────────────────────────────────────────────────────────────────

export async function recordLoginLog(userId: number, ipAddress?: string, userAgent?: string) {
  const db = await getDb();
  if (!db) return;
  await db.insert(loginLogs).values({ userId, ipAddress, userAgent });
}

export async function recordPageView(userId: number, pageName: string, pageUrl: string) {
  const db = await getDb();
  if (!db) return;
  await db.insert(pageViews).values({ userId, pageName, pageUrl });
}

/** 滞在時間を更新する。ハートビート間の時間は最大30分まで加算する。 */
export async function heartbeatMemberSession(data: {
  sessionId: string;
  userId: number;
  pageName?: string;
  pageUrl?: string;
  userAgent?: string;
}) {
  const db = await getDb();
  if (!db) return;
  const now = new Date();
  if (now.getTime() - lastSessionCleanupAt > 6 * 60 * 60 * 1000) {
    const retentionCutoff = new Date(now);
    retentionCutoff.setUTCMonth(retentionCutoff.getUTCMonth() - 24);
    await db.delete(memberSessions).where(lt(memberSessions.startedAt, retentionCutoff));
    lastSessionCleanupAt = now.getTime();
  }
  const existing = await db
    .select()
    .from(memberSessions)
    .where(eq(memberSessions.sessionId, data.sessionId))
    .limit(1);

  if (!existing[0]) {
    await db.insert(memberSessions).values({
      sessionId: data.sessionId,
      userId: data.userId,
      currentPage: data.pageName,
      currentUrl: data.pageUrl,
      userAgent: data.userAgent,
      startedAt: now,
      lastHeartbeatAt: now,
    });
    return;
  }

  if (existing[0].userId !== data.userId) return;
  const elapsed = Math.max(0, Math.min(30 * 60, Math.floor((now.getTime() - existing[0].lastHeartbeatAt.getTime()) / 1000)));
  await db.update(memberSessions).set({
    durationSeconds: existing[0].durationSeconds + elapsed,
    lastHeartbeatAt: now,
    currentPage: data.pageName,
    currentUrl: data.pageUrl,
  }).where(eq(memberSessions.id, existing[0].id));
}

function tokyoMonthBounds(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new Error("month must be YYYY-MM");
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) throw new Error("month must be YYYY-MM");
  const tokyoOffsetMs = 9 * 60 * 60 * 1000;
  return {
    start: new Date(Date.UTC(year, monthIndex, 1) - tokyoOffsetMs),
    end: new Date(Date.UTC(year, monthIndex + 1, 1) - tokyoOffsetMs),
  };
}

/** 管理者用：日本時間の月単位で会員別滞在時間を集計する。 */
export async function getMonthlyUsageSummary(month: string) {
  const db = await getDb();
  if (!db) return [];
  const { start, end } = tokyoMonthBounds(month);
  const usage = await db.select({
    userId: users.id,
    userName: users.name,
    userEmail: users.email,
    totalSeconds: sql<number>`COALESCE(SUM(${memberSessions.durationSeconds}), 0)`,
    sessionCount: sql<number>`COUNT(${memberSessions.id})`,
    lastActiveAt: sql<Date>`MAX(${memberSessions.lastHeartbeatAt})`,
  }).from(users)
    .leftJoin(memberSessions, and(
      eq(memberSessions.userId, users.id),
      gte(memberSessions.startedAt, start),
      sql`${memberSessions.startedAt} < ${end}`,
    ))
    .groupBy(users.id, users.name, users.email)
    .orderBy(desc(sql`COALESCE(SUM(${memberSessions.durationSeconds}), 0)`));
  // セッションとPVの同時JOINは行数を掛け合わせるため、月間PVは別に集計する。
  const views = await db.select({
    userId: pageViews.userId,
    count: sql<number>`COUNT(${pageViews.id})`,
  }).from(pageViews).where(and(
    gte(pageViews.viewedAt, start),
    lt(pageViews.viewedAt, end),
  )).groupBy(pageViews.userId);
  const counts = new Map(views.map(view => [view.userId, Number(view.count)]));
  return usage.map(member => ({ ...member, pageViewCount: counts.get(member.userId) ?? 0 }));
}

export async function getRecentMemberSessions(limit = 100) {
  const db = await getDb();
  if (!db) return [];
  return db.select({
    id: memberSessions.id,
    userId: memberSessions.userId,
    userName: users.name,
    userEmail: users.email,
    startedAt: memberSessions.startedAt,
    lastHeartbeatAt: memberSessions.lastHeartbeatAt,
    durationSeconds: memberSessions.durationSeconds,
    currentPage: memberSessions.currentPage,
  }).from(memberSessions)
    .leftJoin(users, eq(memberSessions.userId, users.id))
    .orderBy(desc(memberSessions.lastHeartbeatAt))
    .limit(limit);
}

export async function recordVideoView(userId: number, videoId: number) {
  const db = await getDb();
  if (!db) return;
  // 既存レコードがない場合のみ初回記録を挿入
  const existing = await db
    .select({ id: videoViews.id })
    .from(videoViews)
    .where(and(eq(videoViews.userId, userId), eq(videoViews.videoId, videoId)))
    .limit(1);
  if (existing.length === 0) {
    await db.insert(videoViews).values({ userId, videoId, lastPosition: 0, duration: 0, progressPct: 0, completed: "no" });
  }
}

/** 視聴進捗を保存（アップサート） */
export async function saveVideoProgress(
  userId: number,
  videoId: number,
  lastPosition: number,
  duration: number
) {
  const db = await getDb();
  if (!db) return;
  const progressPct = duration > 0 ? Math.min(100, Math.round((lastPosition / duration) * 100)) : 0;
  const completed = progressPct >= 90 ? "yes" : "no";
  const existing = await db
    .select({ id: videoViews.id })
    .from(videoViews)
    .where(and(eq(videoViews.userId, userId), eq(videoViews.videoId, videoId)))
    .limit(1);
  if (existing.length > 0) {
    await db
      .update(videoViews)
      .set({ lastPosition, duration, progressPct, completed, updatedAt: new Date() })
      .where(and(eq(videoViews.userId, userId), eq(videoViews.videoId, videoId)));
  } else {
    await db.insert(videoViews).values({ userId, videoId, lastPosition, duration, progressPct, completed });
  }
}

/** ユーザーの特定動画の視聴進捗を取得 */
export async function getVideoProgress(userId: number, videoId: number) {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select()
    .from(videoViews)
    .where(and(eq(videoViews.userId, userId), eq(videoViews.videoId, videoId)))
    .limit(1);
  return result[0] ?? null;
}

/** ユーザーの全動画の視聴進捗一覧を取得 */
export async function getAllVideoProgressByUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(videoViews)
    .where(eq(videoViews.userId, userId))
    .orderBy(desc(videoViews.updatedAt));
}

/** 管理者用：全会員の視聴進捗一覧 */
export async function getAllVideoProgressAdmin() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({
      id: videoViews.id,
      userId: videoViews.userId,
      videoId: videoViews.videoId,
      lastPosition: videoViews.lastPosition,
      duration: videoViews.duration,
      progressPct: videoViews.progressPct,
      completed: videoViews.completed,
      viewedAt: videoViews.viewedAt,
      updatedAt: videoViews.updatedAt,
      userName: users.name,
      userEmail: users.email,
      videoTitle: videos.title,
    })
    .from(videoViews)
    .leftJoin(users, eq(videoViews.userId, users.id))
    .leftJoin(videos, eq(videoViews.videoId, videos.id))
    .orderBy(desc(videoViews.updatedAt))
    .limit(500);
}

export async function getLoginLogsByUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(loginLogs).where(eq(loginLogs.userId, userId)).orderBy(desc(loginLogs.loginAt)).limit(50);
}

export async function getPageViewsByUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(pageViews).where(eq(pageViews.userId, userId)).orderBy(desc(pageViews.viewedAt)).limit(100);
}

export async function getAllPageViews() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(pageViews).orderBy(desc(pageViews.viewedAt)).limit(500);
}

export async function getPageViewStats() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({ pageName: pageViews.pageName, count: sql<number>`COUNT(*)` })
    .from(pageViews)
    .groupBy(pageViews.pageName)
    .orderBy(desc(sql`COUNT(*)`));
}

export async function getVideoViewStats() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({ videoId: videoViews.videoId, count: sql<number>`COUNT(*)` })
    .from(videoViews)
    .groupBy(videoViews.videoId)
    .orderBy(desc(sql`COUNT(*)`));
}

export async function getDashboardStats() {
  const db = await getDb();
  if (!db) return { totalUsers: 0, totalPageViews: 0, totalVideoViews: 0, totalEvents: 0 };
  const [userCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(users);
  const [pvCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(pageViews);
  const [vvCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(videoViews);
  const [evCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(events);
  return {
    totalUsers: userCount?.count ?? 0,
    totalPageViews: pvCount?.count ?? 0,
    totalVideoViews: vvCount?.count ?? 0,
    totalEvents: evCount?.count ?? 0,
  };
}

export async function deleteInvitation(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(invitations).where(eq(invitations.id, id));
}

// ── Testimonials ──────────────────────────────────────────────────────────
export async function getTestimonials(onlyPublished = true) {
  const db = await getDb();
  if (!db) return [];
  const query = db.select().from(testimonials);
  if (onlyPublished) {
    return query.where(eq(testimonials.isPublished, "published")).orderBy(testimonials.sortOrder, testimonials.createdAt);
  }
  return query.orderBy(testimonials.sortOrder, testimonials.createdAt);
}

export async function upsertTestimonial(data: InsertTestimonial & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(testimonials).set({ ...rest, updatedAt: new Date() }).where(eq(testimonials.id, id));
  } else {
    await db.insert(testimonials).values(data);
  }
}

export async function deleteTestimonial(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(testimonials).where(eq(testimonials.id, id));
}

// ─── Topics ────────────────────────────────────────────────────────────────

export async function getTopics(publishedOnly = true) {
  const db = await getDb();
  if (!db) return [];
  const query = db.select().from(topics);
  if (publishedOnly) {
    return query.where(eq(topics.isPublished, "published")).orderBy(topics.sortOrder, topics.createdAt);
  }
  return query.orderBy(topics.sortOrder, topics.createdAt);
}

export async function upsertTopic(data: InsertTopic & { id?: number }) {
  const db = await getDb();
  if (!db) return;
  if (data.id) {
    const { id, ...rest } = data;
    await db.update(topics).set({ ...rest, updatedAt: new Date() }).where(eq(topics.id, id));
  } else {
    await db.insert(topics).values(data);
  }
}

export async function deleteTopic(id: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(topics).where(eq(topics.id, id));
}
