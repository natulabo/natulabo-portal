import { describe, expect, it } from "vitest";
import {
  canViewTeamContent,
  canViewVideo,
  type MemberContentAccess,
  type VideoAccessTier,
} from "./contentAccess";

const base: MemberContentAccess = {
  role: "user",
  contentAccess: "full",
  allowedVideoChannelId: null,
  teamId: 20,
  membershipType: "unassigned",
  wc125Access: false,
  mamaAccess: false,
};

describe("WA/WC content access", () => {
  it.each([
    ["unassigned", false, false, [true, false, false, false]],
    ["WA", false, false, [true, true, false, false]],
    ["WC", false, false, [true, false, false, false]],
    ["WC", true, false, [true, false, true, false]],
    ["WC", false, true, [true, false, false, true]],
    ["WC", true, true, [true, false, true, true]],
  ] as const)(
    "種別=%s 許可=%s/%sで4種類の動画を出し分ける",
    (membershipType, wc125Access, mamaAccess, expected) => {
      const member = { ...base, membershipType, wc125Access, mamaAccess };
      const tiers: VideoAccessTier[] = ["common", "wa", "wc125", "mama"];
      expect(
        tiers.map(accessTier =>
          canViewVideo(member, { videoChannelId: 1, accessTier })
        )
      ).toEqual(expected);
    }
  );
  it("WA専用ソースは動画がcommon設定でもWC・未設定にURLを返さない", () => {
    const video = {
      videoChannelId: 2,
      accessTier: "common" as const,
      sourceAccessTier: "wa" as const,
    };
    expect(canViewVideo(base, video)).toBe(false);
    expect(
      canViewVideo(
        { ...base, membershipType: "WC", wc125Access: true, mamaAccess: true },
        video
      )
    ).toBe(false);
    expect(canViewVideo({ ...base, membershipType: "WA" }, video)).toBe(true);
  });
  it("古い全項目閲覧・ソース割当ではWA・WC限定を迂回できない", () => {
    expect(
      canViewVideo(
        { ...base, allowedVideoChannelId: 1 },
        { videoChannelId: 1, accessTier: "wa" }
      )
    ).toBe(false);
    expect(
      canViewVideo(
        { ...base, contentAccess: "limited", membershipType: "WA" },
        { videoChannelId: 2, accessTier: "wa" }
      )
    ).toBe(true);
    expect(
      canViewVideo(
        { ...base, membershipType: "WA", wc125Access: true, mamaAccess: true },
        { videoChannelId: 1, accessTier: "wc125" }
      )
    ).toBe(false);
  });
  it("管理者は全種類の公開動画を確認できる", () => {
    for (const accessTier of ["common", "wa", "wc125", "mama"] as const)
      expect(
        canViewVideo(
          { ...base, role: "admin" },
          { videoChannelId: 2, accessTier, sourceAccessTier: "wa" }
        )
      ).toBe(true);
  });
  it("共通動画は登録直後でも閲覧でき、不明な制限は拒否する", () => {
    expect(canViewVideo(base, { videoChannelId: null })).toBe(true);
    expect(
      canViewVideo(base, { videoChannelId: 1, accessTier: "unknown" as any })
    ).toBe(false);
  });
  it("チームイベント・キャンペーンの既存制限を維持する", () => {
    expect(
      canViewTeamContent(base, { audienceType: "all", teamId: null })
    ).toBe(true);
    expect(canViewTeamContent(base, { audienceType: "team", teamId: 20 })).toBe(
      true
    );
    expect(canViewTeamContent(base, { audienceType: "team", teamId: 21 })).toBe(
      false
    );
    expect(
      canViewTeamContent(
        { ...base, role: "admin", teamId: null },
        { audienceType: "team", teamId: 21 }
      )
    ).toBe(true);
  });
});
