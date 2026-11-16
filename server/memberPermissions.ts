import { TRPCError } from "@trpc/server";
import type { MembershipType } from "./contentAccess";

export type MemberPermissionState = {
  membershipType: MembershipType;
  wc125Access: boolean;
  mamaAccess: boolean;
  teamId: number | null;
};

/** 呼出し側でadminProcedureを必須とする。コードはクライアントの静的資産に含めない。 */
export function validateMemberPermissions(
  current: MemberPermissionState,
  desired: MemberPermissionState & { wc125Code?: string; mamaCode?: string }
): MemberPermissionState {
  const next = {
    membershipType: desired.membershipType,
    wc125Access: desired.membershipType === "WC" && desired.wc125Access,
    mamaAccess: desired.membershipType === "WC" && desired.mamaAccess,
    teamId: desired.teamId,
  };
  const currentIsWc = current.membershipType === "WC";
  if (
    next.wc125Access &&
    !(currentIsWc && current.wc125Access) &&
    desired.wc125Code?.trim() !== "777"
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "125PV以上の閲覧許可コードが正しくありません",
    });
  }
  if (
    next.mamaAccess &&
    !(currentIsWc && current.mamaAccess) &&
    desired.mamaCode?.trim() !== "888"
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "ママ育講座の閲覧許可コードが正しくありません",
    });
  }
  return next;
}
