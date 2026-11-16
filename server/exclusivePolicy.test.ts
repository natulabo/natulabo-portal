import { describe, it, expect } from "vitest";
import { toMemberExclusiveContent } from "./exclusivePolicy";
const content = {
  id: 1,
  title: "限定動画",
  description: "特典",
  thumbnailUrl: "/manus-storage/thumbnail.png",
  accessMode: "passcode" as const,
  videoUrl: "https://www.youtube.com/watch?v=private",
  passcodeHash: "secret-hash",
  sortOrder: 1,
  isPublished: true,
};
describe("限定コンテンツの会員向け安全表示", () => {
  it("未解除なら動画URLを返さずハッシュも返さない", () => {
    const result = toMemberExclusiveContent(content, false, false);
    expect(result.isUnlocked).toBe(false);
    expect(result.videoUrl).toBeNull();
    expect(result).not.toHaveProperty("passcodeHash");
  });
  it("過去の永続的な承認があってもパスコード式は解除しない", () =>
    expect(toMemberExclusiveContent(content, true, false).isUnlocked).toBe(
      false
    ));
  it("現在のパスコード確認済みの場合だけ動画URLを返す", () =>
    expect(toMemberExclusiveContent(content, false, true)).toMatchObject({
      isUnlocked: true,
      videoUrl: content.videoUrl,
    }));
  it("パスコード未設定は確認済みフラグでも解除しない", () =>
    expect(
      toMemberExclusiveContent({ ...content, passcodeHash: null }, true, true)
        .isUnlocked
    ).toBe(false));
  it("非公開コンテンツは動画URLを返さない", () =>
    expect(
      toMemberExclusiveContent({ ...content, isPublished: false }, true, true)
        .videoUrl
    ).toBeNull());
  it("管理者承認式は承認だけを参照する", () => {
    const row = {
      ...content,
      accessMode: "admin_approval" as const,
      passcodeHash: null,
    };
    expect(toMemberExclusiveContent(row, false, true).isUnlocked).toBe(false);
    expect(toMemberExclusiveContent(row, true, false).isUnlocked).toBe(true);
  });
  it.each(["passcode", "admin_approval"] as const)(
    "管理者は%sの確認を免除するがハッシュは返さない",
    accessMode => {
      const result = toMemberExclusiveContent(
        { ...content, accessMode },
        false,
        false,
        true
      );
      expect(result).toMatchObject({
        isUnlocked: true,
        videoUrl: content.videoUrl,
      });
      expect(result).not.toHaveProperty("passcodeHash");
    }
  );
  it("管理者でも非公開コンテンツは会員向けに公開しない", () => {
    expect(
      toMemberExclusiveContent(
        { ...content, isPublished: false },
        false,
        false,
        true
      )
    ).toMatchObject({ isUnlocked: false, videoUrl: null });
  });
});
