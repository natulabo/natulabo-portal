import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  isSafeSetupUrl,
  parseSetupActions,
  setupActionsSchema,
} from "../shared/setupActions";
describe("初期設定の複数リンク", () => {
  it("サイト内・外部httpsへのリンクを保存できる", () => {
    expect(
      setupActionsSchema.parse([
        { label: "プロフィール", url: "/profile", icon: "profile" },
        {
          label: "iOS",
          url: "https://apps.apple.com/jp/app/d%C5%8Dterra-shopping/id1396773831",
          icon: "apple",
        },
      ])
    ).toHaveLength(2);
  });
  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "//evil.example",
    "/\\evil.example",
    "https://user:pass@example.com",
    "https://a.example/\nhi",
    "https://a.example/a b",
  ])("不正URLを表示できない: %s", value =>
    expect(isSafeSetupUrl(value)).toBe(false)
  );
  it("壊れた保存データはリンクを表示しない", () => {
    expect(parseSetupActions("{bad")).toEqual([]);
    expect(parseSetupActions('[{"label":"X","url":"javascript:1"}]')).toEqual(
      []
    );
  });
  it("リンク6件上限・不明なアイコンを拒否する", () => {
    expect(
      setupActionsSchema.safeParse(
        Array(7).fill({ label: "X", url: "/profile", icon: "profile" })
      ).success
    ).toBe(false);
    expect(
      setupActionsSchema.safeParse([
        { label: "X", url: "/profile", icon: "html" },
      ]).success
    ).toBe(false);
  });
  it("編集は管理者だけで、既存の進捗APIはそのまま残る", () => {
    const source = readFileSync(
      new URL("./routers.ts", import.meta.url),
      "utf8"
    );
    expect(source).toMatch(
      /upsert: adminProcedure[\s\S]*?actions: setupActionsSchema/
    );
    expect(source).toContain("JSON.stringify(actions)");
    expect(source).toContain(
      "toggleSetupStepCompletion(ctx.user.id, input.setupStepId)"
    );
  });
});
