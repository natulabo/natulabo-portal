type ExclusiveRow = {
  id: number;
  title: string;
  description: string | null;
  thumbnailUrl: string | null;
  accessMode: "passcode" | "admin_approval";
  videoUrl: string;
  passcodeHash: string | null;
  sortOrder: number;
  isPublished: boolean;
};
/** 管理者は自動免除。一般会員は利用方式に応じた確認が必要。ハッシュは誰にも返さない。 */
export function toMemberExclusiveContent(
  content: ExclusiveRow,
  approval: boolean,
  verifiedPasscode: boolean,
  isAdmin = false
) {
  const unlocked =
    content.isPublished &&
    (isAdmin ||
      (content.accessMode === "passcode"
        ? Boolean(content.passcodeHash) && verifiedPasscode
        : approval));
  return {
    id: content.id,
    title: content.title,
    description: content.description,
    thumbnailUrl: content.thumbnailUrl,
    accessMode: content.accessMode,
    sortOrder: content.sortOrder,
    isUnlocked: unlocked,
    videoUrl: unlocked ? content.videoUrl : null,
  };
}
