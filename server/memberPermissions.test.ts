import { describe, expect, it } from "vitest";
import {
  validateMemberPermissions,
  type MemberPermissionState,
} from "./memberPermissions";

const current: MemberPermissionState = {
  membershipType: "unassigned",
  wc125Access: false,
  mamaAccess: false,
  teamId: null,
};

describe("WC admin permission codes", () => {
  it("WA/WC種別だけの付与にはコード不要", () => {
    expect(
      validateMemberPermissions(current, { ...current, membershipType: "WA" })
        .membershipType
    ).toBe("WA");
    expect(
      validateMemberPermissions(current, { ...current, membershipType: "WC" })
        .wc125Access
    ).toBe(false);
  });
  it("125PVは777、ママ育は888でそれぞれ独立して許可する", () => {
    expect(
      validateMemberPermissions(current, {
        ...current,
        membershipType: "WC",
        wc125Access: true,
        wc125Code: "777",
      })
    ).toMatchObject({ wc125Access: true, mamaAccess: false });
    expect(
      validateMemberPermissions(current, {
        ...current,
        membershipType: "WC",
        mamaAccess: true,
        mamaCode: "888",
      })
    ).toMatchObject({ wc125Access: false, mamaAccess: true });
  });
  it("両方を許可する場合は両方の正しいコードが必要", () => {
    expect(
      validateMemberPermissions(current, {
        ...current,
        membershipType: "WC",
        wc125Access: true,
        mamaAccess: true,
        wc125Code: "777",
        mamaCode: "888",
      })
    ).toMatchObject({ wc125Access: true, mamaAccess: true });
    expect(() =>
      validateMemberPermissions(current, {
        ...current,
        membershipType: "WC",
        wc125Access: true,
        mamaAccess: true,
        wc125Code: "777",
      })
    ).toThrow("ママ育");
  });
  it("空欄・誤ったコード・入れ替えたコードでは許可しない", () => {
    for (const wc125Code of [undefined, "", "888", "000"])
      expect(() =>
        validateMemberPermissions(current, {
          ...current,
          membershipType: "WC",
          wc125Access: true,
          wc125Code,
        })
      ).toThrow("125PV");
    expect(() =>
      validateMemberPermissions(current, {
        ...current,
        membershipType: "WC",
        mamaAccess: true,
        mamaCode: "777",
      })
    ).toThrow("ママ育");
  });
  it("既に許可済みのWC会員のチーム変更にはコード再入力不要", () => {
    const approved = {
      ...current,
      membershipType: "WC" as const,
      wc125Access: true,
      mamaAccess: true,
    };
    expect(
      validateMemberPermissions(approved, { ...approved, teamId: 3 })
    ).toEqual({ ...approved, teamId: 3 });
  });
  it("WC以外に変更すると許可を消し、種別を戻す場合には新コードが必要", () => {
    const approved = {
      ...current,
      membershipType: "WC" as const,
      wc125Access: true,
      mamaAccess: true,
    };
    const wa = validateMemberPermissions(approved, {
      ...approved,
      membershipType: "WA",
    });
    expect(wa).toMatchObject({ wc125Access: false, mamaAccess: false });
    expect(() => validateMemberPermissions(wa, { ...approved })).toThrow(
      "125PV"
    );
  });
  it("許可の取り消しにはコード不要で、保存データにコードを含めない", () => {
    const next = validateMemberPermissions(
      { ...current, membershipType: "WC", wc125Access: true },
      { ...current, membershipType: "WC", wc125Code: "777", mamaCode: "888" }
    );
    expect(next.wc125Access).toBe(false);
    expect(next).not.toHaveProperty("wc125Code");
    expect(next).not.toHaveProperty("mamaCode");
  });
});
