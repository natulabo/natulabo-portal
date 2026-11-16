export type MembershipType = "unassigned" | "WA" | "WC";
export type VideoAccessTier = "common" | "wa" | "wc125" | "mama";

export type MemberContentAccess = {
  role: "user" | "admin";
  contentAccess: "full" | "limited";
  allowedVideoChannelId: number | null;
  teamId: number | null;
  membershipType?: MembershipType;
  wc125Access?: boolean;
  mamaAccess?: boolean;
};

export type VideoAudience = {
  videoChannelId: number | null;
  accessTier?: VideoAccessTier;
  sourceAccessTier?: "common" | "wa" | null;
};

export type TeamAudience = {
  audienceType: "all" | "team";
  teamId: number | null;
};

/** 新制度はWA/WC未設定でも共通動画のみ可。旧full指定で限定動画を迂回できない。 */
export function canViewVideo(
  member: MemberContentAccess,
  video: VideoAudience
): boolean {
  if (member.role === "admin") return true;
  // WA専用アカウントのすべての動画にソース側の制限を強制する。
  if (video.sourceAccessTier === "wa" && member.membershipType !== "WA")
    return false;
  switch (video.accessTier ?? "common") {
    case "wa":
      return member.membershipType === "WA";
    case "wc125":
      return member.membershipType === "WC" && member.wc125Access === true;
    case "mama":
      return member.membershipType === "WC" && member.mamaAccess === true;
    case "common":
      return true;
    default:
      return false;
  }
}

/** チーム限定のイベント・キャンペーンは所属チームの会員と管理者にだけ返す。 */
export function canViewTeamContent(
  member: MemberContentAccess,
  content: TeamAudience
): boolean {
  if (member.role === "admin" || content.audienceType === "all") return true;
  return Boolean(
    content.teamId && member.teamId && content.teamId === member.teamId
  );
}
