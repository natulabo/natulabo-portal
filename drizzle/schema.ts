import {
  boolean,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

// ─────────────────────────────────────────────
// Users
// ─────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  // メール＋パスワードでのログイン用。scrypt のハッシュを保存する。
  // Manus の OAuth を廃止したため、本人確認は自前で行う。
  passwordHash: varchar("passwordHash", { length: 255 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  membershipType: mysqlEnum("membershipType", ["unassigned", "WA", "WC"]).default("unassigned").notNull(),
  wc125Access: boolean("wc125Access").default(false).notNull(),
  mamaAccess: boolean("mamaAccess").default(false).notNull(),
  // Extended member fields
  address: text("address"),
  phone: varchar("phone", { length: 32 }),
  birthday: timestamp("birthday"),
  brandRegisteredAt: timestamp("brandRegisteredAt"),
  // 会員向け学習動画の閲覧種別。既存会員は安全のため全項目閲覧可能として扱う。
  contentAccess: mysqlEnum("contentAccess", ["full", "limited"]).default("full").notNull(),
  // 一部閲覧権限の会員が閲覧できる、1つの動画ソース。
  allowedVideoChannelId: int("allowedVideoChannelId"),
  // チーム限定イベント・キャンペーンの出し分けに使う所属チーム。
  teamId: int("teamId"),
  siteRegisteredAt: timestamp("siteRegisteredAt").defaultNow(),
  invitationCode: varchar("invitationCode", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─────────────────────────────────────────────
// Invitations
// ─────────────────────────────────────────────
export const invitations = mysqlTable("invitations", {
  id: int("id").autoincrement().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  createdBy: int("createdBy"), // admin user id
  usedBy: int("usedBy"),       // user id who used it
  usedAt: timestamp("usedAt"),
  expiresAt: timestamp("expiresAt"),
  maxUses: int("maxUses").default(1),
  useCount: int("useCount").default(0),
  note: text("note"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Invitation = typeof invitations.$inferSelect;

// ─────────────────────────────────────────────
// Setup Steps (初期設定フロー)
// ─────────────────────────────────────────────
export const setupSteps = mysqlTable("setup_steps", {
  id: int("id").autoincrement().primaryKey(),
  sortOrder: int("sortOrder").default(0).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  videoUrl: text("videoUrl"),
  imageKey: text("imageKey"),   // S3 key
  imageUrl: text("imageUrl"),   // display URL
  linkUrl: text("linkUrl"),
  linkLabel: varchar("linkLabel", { length: 128 }),
  stepKey: varchar("stepKey", { length: 64 }).unique(),
  actions: text("actions"), // validated link actions as JSON
  accessCode: varchar("accessCode", { length: 64 }),
  actionStyle: mysqlEnum("actionStyle", ["buttons", "icons"]).default("buttons").notNull(),
  isPublished: boolean("isPublished").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SetupStep = typeof setupSteps.$inferSelect;

// ─────────────────────────────────────────────
// Setup Step Completions (初期設定の会員別進捗)
// ─────────────────────────────────────────────
export const setupStepCompletions = mysqlTable(
  "setup_step_completions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    setupStepId: int("setupStepId").notNull(),
    completedAt: timestamp("completedAt").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("setup_step_completions_user_step_unique").on(table.userId, table.setupStepId)],
);

export type SetupStepCompletion = typeof setupStepCompletions.$inferSelect;

// ─────────────────────────────────────────────
// Onboarding Settings (初期設定の完了メッセージ)
// ─────────────────────────────────────────────
export const onboardingSettings = mysqlTable("onboarding_settings", {
  id: int("id").autoincrement().primaryKey(),
  completionMessage: text("completionMessage"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type OnboardingSettings = typeof onboardingSettings.$inferSelect;

// ─────────────────────────────────────────────
// Contact Items (問い合わせ窓口)
// ─────────────────────────────────────────────
export const contactItems = mysqlTable("contact_items", {
  id: int("id").autoincrement().primaryKey(),
  sortOrder: int("sortOrder").default(0).notNull(),
  category: varchar("category", { length: 64 }).notNull(), // LINE / medical / app / other
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  linkUrl: text("linkUrl"),
  linkLabel: varchar("linkLabel", { length: 128 }),
  iconName: varchar("iconName", { length: 64 }), // lucide icon name
  isPublished: boolean("isPublished").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ContactItem = typeof contactItems.$inferSelect;

// ─────────────────────────────────────────────
// Video Channels (動画ソース / YouTubeチャンネル)
// ─────────────────────────────────────────────
export const videoChannels = mysqlTable("video_channels", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull().unique(),
  description: text("description"),
  accessTier: mysqlEnum("accessTier", ["common", "wa"]).default("common").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type VideoChannel = typeof videoChannels.$inferSelect;

// ─────────────────────────────────────────────
// Videos (学習動画ライブラリ)
// ─────────────────────────────────────────────
export const videos = mysqlTable("videos", {
  id: int("id").autoincrement().primaryKey(),
  category: varchar("category", { length: 128 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  videoUrl: text("videoUrl").notNull(), // Google Drive / YouTube / etc.
  thumbnailUrl: text("thumbnailUrl"),
  isLatest: boolean("isLatest").default(false).notNull(),
  isPublished: boolean("isPublished").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  // どのYouTubeアカウント / 動画ソースの動画かを識別し、会員種別で出し分ける。
  videoChannelId: int("videoChannelId"),
  accessTier: mysqlEnum("accessTier", ["common", "wa", "wc125", "mama"]).default("common").notNull(),
  // YouTube 自動同期用。手動登録した動画では null のまま。
  youtubeVideoId: varchar("youtubeVideoId", { length: 32 }).unique(),
  publishedAt: timestamp("publishedAt"), // YouTube 上の公開日時
  syncedAt: timestamp("syncedAt"),       // 最後に同期した日時
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Video = typeof videos.$inferSelect;

export const memberAccessAudits = mysqlTable("member_access_audits", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  changedBy: int("changedBy").notNull(),
  previousAccess: text("previousAccess").notNull(),
  nextAccess: text("nextAccess").notNull(),
  changedAt: timestamp("changedAt").defaultNow().notNull(),
});

export const videoFavorites = mysqlTable(
  "video_favorites",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    videoId: int("videoId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("video_favorites_user_video_unique").on(table.userId, table.videoId)],
);

// ─────────────────────────────────────────────
// Teams (チーム)
// ─────────────────────────────────────────────
export const teams = mysqlTable("teams", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull().unique(),
  description: text("description"),
  isActive: boolean("isActive").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Team = typeof teams.$inferSelect;

// ─────────────────────────────────────────────
// Campaigns (チーム別キャンペーン)
// ─────────────────────────────────────────────
export const campaigns = mysqlTable("campaigns", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  imageKey: text("imageKey"),
  imageUrl: text("imageUrl"),
  ctaUrl: text("ctaUrl"),
  ctaLabel: varchar("ctaLabel", { length: 128 }),
  audienceType: mysqlEnum("audienceType", ["all", "team"]).default("all").notNull(),
  teamId: int("teamId"),
  isPublished: boolean("isPublished").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Campaign = typeof campaigns.$inferSelect;

// ─────────────────────────────────────────────
// Events (イベント・講座カレンダー)
// ─────────────────────────────────────────────
export const events = mysqlTable("events", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  category: varchar("category", { length: 64 }).notNull(), // company / team / online / workshop / seminar / business / user
  startAt: timestamp("startAt").notNull(),
  endAt: timestamp("endAt"),
  location: varchar("location", { length: 255 }),
  formUrl: text("formUrl"), // Google Form URL
  // チーム限定の場合、所属チームの会員と管理者だけに表示する。
  audienceType: mysqlEnum("audienceType", ["all", "team"]).default("all").notNull(),
  teamId: int("teamId"),
  // 複数グループ（なちゅらぼ公式 / 樹里エリー限定 など）の出し分け用。
  // 未設定なら全会員向けとして扱う。
  groupName: varchar("groupName", { length: 64 }),
  // スプレッドシート同期用。手動登録したイベントでは null のまま。
  // 「シート名:フォーム送信日時」で一意になる。
  sourceKey: varchar("sourceKey", { length: 191 }).unique(),
  syncedAt: timestamp("syncedAt"),
  isPublished: boolean("isPublished").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Event = typeof events.$inferSelect;

// ─────────────────────────────────────────────
// External Links (外部リンク集)
// ─────────────────────────────────────────────
export const externalLinks = mysqlTable("external_links", {
  id: int("id").autoincrement().primaryKey(),
  category: varchar("category", { length: 128 }).notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  url: text("url").notNull(),
  isPublished: boolean("isPublished").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ExternalLink = typeof externalLinks.$inferSelect;

// ─────────────────────────────────────────────
// Managed Images (画像管理)
// ─────────────────────────────────────────────
export const managedImages = mysqlTable("managed_images", {
  id: int("id").autoincrement().primaryKey(),
  slot: varchar("slot", { length: 128 }).notNull().unique(), // e.g. "oil_dictionary", "prohibited_use"
  label: varchar("label", { length: 255 }).notNull(),
  imageKey: text("imageKey"),
  imageUrl: text("imageUrl"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ManagedImage = typeof managedImages.$inferSelect;

// ─────────────────────────────────────────────
// Exclusive Contents (限定コンテンツ)
// ─────────────────────────────────────────────
export const exclusiveContents = mysqlTable("exclusive_contents", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  videoUrl: text("videoUrl").notNull(),
  thumbnailUrl: text("thumbnailUrl"),
  accessMode: mysqlEnum("accessMode", ["passcode", "admin_approval"]).notNull(),
  passcodeHash: varchar("passcodeHash", { length: 512 }),
  isPublished: boolean("isPublished").default(true).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ExclusiveContent = typeof exclusiveContents.$inferSelect;

export const exclusiveContentAccess = mysqlTable(
  "exclusive_content_access",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    exclusiveContentId: int("exclusiveContentId").notNull(),
    accessStatus: mysqlEnum("accessStatus", ["approved", "revoked"]).default("approved").notNull(),
    grantedBy: int("grantedBy"),
    grantedAt: timestamp("grantedAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [uniqueIndex("exclusive_content_access_user_content_unique").on(table.userId, table.exclusiveContentId)],
);

export type ExclusiveContentAccess = typeof exclusiveContentAccess.$inferSelect;

// ─────────────────────────────────────────────
// Login Logs (ログイン履歴)
// ─────────────────────────────────────────────
export const loginLogs = mysqlTable("login_logs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  loginAt: timestamp("loginAt").defaultNow().notNull(),
  ipAddress: varchar("ipAddress", { length: 64 }),
  userAgent: text("userAgent"),
});

export type LoginLog = typeof loginLogs.$inferSelect;

// ─────────────────────────────────────────────
// Page View Logs (閲覧ログ)
// ─────────────────────────────────────────────
export const pageViews = mysqlTable("page_views", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  pageName: varchar("pageName", { length: 128 }).notNull(),
  pageUrl: varchar("pageUrl", { length: 512 }).notNull(),
  viewedAt: timestamp("viewedAt").defaultNow().notNull(),
});

export type PageView = typeof pageViews.$inferSelect;

// ─────────────────────────────────────────────
// Member Sessions (滞在時間セッション)
// ─────────────────────────────────────────────
export const memberSessions = mysqlTable("member_sessions", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: varchar("sessionId", { length: 128 }).notNull().unique(),
  userId: int("userId").notNull(),
  startedAt: timestamp("startedAt").defaultNow().notNull(),
  lastHeartbeatAt: timestamp("lastHeartbeatAt").defaultNow().notNull(),
  durationSeconds: int("durationSeconds").default(0).notNull(),
  currentPage: varchar("currentPage", { length: 128 }),
  currentUrl: varchar("currentUrl", { length: 512 }),
  userAgent: text("userAgent"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type MemberSession = typeof memberSessions.$inferSelect;

// ─────────────────────────────────────────────
// Video View Logs (動画視聴ログ)
// ─────────────────────────────────────────────
export const videoViews = mysqlTable("video_views", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  videoId: int("videoId").notNull(),
  lastPosition: int("lastPosition").default(0).notNull(), // 最後に視聴した位置（秒）
  duration: int("duration").default(0).notNull(),         // 動画の総尺（秒）
  progressPct: int("progressPct").default(0).notNull(),   // 視聴率（0〜100%）
  completed: mysqlEnum("completed", ["yes", "no"]).default("no").notNull(), // 90%以上で完了
  viewedAt: timestamp("viewedAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type VideoView = typeof videoViews.$inferSelect;
export type InsertVideoView = typeof videoViews.$inferInsert;

// 再生開始のイベント。5秒ごとの進捗更新ではなく、1回の再生選択につき1件保存する。
export const videoPlaybackEvents = mysqlTable(
  "video_playback_events",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    videoId: int("videoId").notNull(),
    playbackId: varchar("playbackId", { length: 36 }).notNull(),
    startedAt: timestamp("startedAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("video_playback_user_session_unique").on(table.userId, table.playbackId),
    index("video_playback_period_video_index").on(table.startedAt, table.videoId),
    index("video_playback_user_video_index").on(table.userId, table.videoId, table.startedAt),
  ],
);

// 体験談テーブル
export const testimonials = mysqlTable("testimonials", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  authorName: varchar("authorName", { length: 100 }).notNull(),
  authorLabel: varchar("authorLabel", { length: 100 }), // 例: "2児の母 / 愛用歴3年"
  category: varchar("category", { length: 50 }).notNull().default("健康"), // 健康・美容・メンタル・家族・その他
  content: text("content").notNull(),
  oilsUsed: text("oilsUsed"), // 使用したオイル（カンマ区切り）
  imageUrl: text("imageUrl"), // アイコン画像URL（任意）
  isPublished: mysqlEnum("isPublished", ["published", "draft"]).default("published").notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Testimonial = typeof testimonials.$inferSelect;
export type InsertTestimonial = typeof testimonials.$inferInsert;

// トピックスカルーセルテーブル（ダッシュボード上部のお知らせスライダー）
export const topics = mysqlTable("topics", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  body: text("body"),                                          // 本文（任意）
  imageUrl: text("imageUrl"),                                  // 背景画像URL（任意）
  buttonText: varchar("buttonText", { length: 100 }),         // ボタンラベル（任意）
  buttonUrl: text("buttonUrl"),                               // ボタンリンク先（任意）
  sortOrder: int("sortOrder").default(0).notNull(),
  isPublished: mysqlEnum("isPublished", ["published", "draft"]).default("published").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Topic = typeof topics.$inferSelect;
export type InsertTopic = typeof topics.$inferInsert;

// ─────────────────────────────────────────────
// Password Reset Requests (管理者発行方式)
// ─────────────────────────────────────────────
export const passwordResetRequests = mysqlTable("password_reset_requests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  email: varchar("email", { length: 320 }).notNull(),
  tokenHash: varchar("tokenHash", { length: 64 }).unique(),
  requestedAt: timestamp("requestedAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt"),
  issuedAt: timestamp("issuedAt"),
  usedAt: timestamp("usedAt"),
  issuedBy: int("issuedBy"),
});

export type PasswordResetRequest = typeof passwordResetRequests.$inferSelect;

// 管理者が管理する動画カテゴリ。既存動画のcategory文字列は保持する。
export const videoCategories = mysqlTable("video_categories", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull().unique(),
  sortOrder: int("sortOrder").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// 会員の掲載申請。承認前は本人と管理者にだけ返す。
export const contentSubmissions = mysqlTable("content_submissions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  kind: mysqlEnum("kind", ["testimonial", "recipe"]).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  authorName: varchar("authorName", { length: 100 }).notNull(),
  authorLabel: varchar("authorLabel", { length: 100 }),
  content: text("content").notNull(),
  oilsUsed: text("oilsUsed"),
  ingredients: text("ingredients"),
  steps: text("steps"),
  tips: text("tips"),
  imageUrl: text("imageUrl"),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  reviewNote: text("reviewNote"),
  reviewedBy: int("reviewedBy"),
  reviewedAt: timestamp("reviewedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// サイト全体の管理者向け色分け設定（id=1）。個別会員の権限には影響しない。
export const usageColorSettings = mysqlTable("usage_color_settings", {
  id: int("id").primaryKey(),
  bands: text("bands").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

// ログイン前の購入相談申請。個人情報は管理者だけが閲覧する。
export const purchaseInquiries = mysqlTable("purchase_inquiries", {
  id: int("id").autoincrement().primaryKey(),
  requestId: varchar("requestId", { length: 36 }).notNull().unique(),
  payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
  lastName: varchar("lastName", { length: 100 }).notNull(),
  firstName: varchar("firstName", { length: 100 }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  phone: varchar("phone", { length: 40 }),
  prefecture: varchar("prefecture", { length: 16 }),
  topics: text("topics").notNull(),
  message: text("message").notNull(),
  privacyConsentAt: timestamp("privacyConsentAt").notNull(),
  status: mysqlEnum("status", ["new", "handled"]).default("new").notNull(),
  notificationStatus: mysqlEnum("notificationStatus", ["pending", "sending", "sent", "failed"]).default("pending").notNull(),
  notificationError: varchar("notificationError", { length: 128 }),
  notificationId: varchar("notificationId", { length: 128 }),
  notifiedAt: timestamp("notifiedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
