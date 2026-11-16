import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("メール再設定専用の画面", () => {
  it("パスワード入力直下、ログインボタンの前に指定リンクを表示する", () => {
    const login = source("client/src/pages/Login.tsx");
    const password = login.indexOf('id="password"');
    const link = login.indexOf("パスワードを忘れた方へ");
    const submit = login.indexOf('type="submit"');
    expect(password).toBeGreaterThan(-1);
    expect(link).toBeGreaterThan(password);
    expect(submit).toBeGreaterThan(link);
    expect(login).toContain('href="/password-reset"');
  });
  it("管理者発行のメニュー・ルート・画面が残っていない", () => {
    expect(source("client/src/App.tsx")).not.toContain("AdminPasswordResets");
    expect(source("client/src/components/AdminLayout.tsx")).not.toContain("/admin/password-resets");
    expect(existsSync(new URL("../client/src/pages/admin/AdminPasswordResets.tsx", import.meta.url))).toBe(false);
  });
  it("申請はメール方式だけで、送信停止・再送・有効期限を案内する", () => {
    const request = source("client/src/pages/PasswordResetRequest.tsx");
    expect(request).toContain("再設定リンクを送信する");
    expect(request).toContain("24時間有効・1回限り");
    expect(request).toContain("10分");
    expect(request).toContain('deliveryMode !== "email"');
    expect(request).not.toContain("管理者が");
    expect(request).not.toContain("リンクは管理者から");
  });
});
