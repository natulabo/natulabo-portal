import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (relativePath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("admin member birthday display", () => {
  it("shows registered birthdays in desktop, mobile, and member detail views", () => {
    const adminUsers = readProjectFile("client/src/pages/admin/AdminUsers.tsx");

    expect(adminUsers).toContain("const formatBirthday");
    expect(adminUsers).toContain('timeZone: "UTC"');
    expect(adminUsers).toMatch(/<th[^>]*>誕生日<\/th>/);
    expect(adminUsers).toContain("formatBirthday(user.birthday)");
    expect(adminUsers).toContain("誕生日：{formatBirthday(selectedUser.birthday)}");
    expect(adminUsers).toContain('if (!birthday) return "未登録"');
  });
});
