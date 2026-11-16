import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (relativePath: string) =>
  fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");

describe("home layout and role confirmation", () => {
  it("prioritizes setup progress before home slides and page guides", () => {
    const dashboard = readProjectFile("client/src/pages/Dashboard.tsx");

    const progressIndex = dashboard.indexOf('title="はじめての準備"');
    const carouselIndex = dashboard.indexOf("<TopicsCarousel />");
    const guideIndex = dashboard.indexOf('title="各ページの使い方"');
    expect(progressIndex).toBeGreaterThan(-1);
    expect(carouselIndex).toBeGreaterThan(progressIndex);
    expect(guideIndex).toBeGreaterThan(carouselIndex);
    expect(dashboard).toContain("HOME_CAROUSEL_MAX_ITEMS = 10");
    expect(dashboard).toContain('aria-label="前のスライド"');
    expect(dashboard).toContain('aria-label="次のスライド"');
  });

  it("moves page usage guidance out of the setup page", () => {
    const setup = readProjectFile("client/src/pages/Setup.tsx");
    const dashboard = readProjectFile("client/src/pages/Dashboard.tsx");

    expect(setup).not.toContain("pageGuideCards");
    expect(setup).not.toContain("各ページの使い方");
    expect(dashboard).toContain("各ページの使い方");
  });

  it("replaces the greeting copy with current-month event information", () => {
    const dashboard = readProjectFile("client/src/pages/Dashboard.tsx");
    const adminEvents = readProjectFile("client/src/pages/admin/AdminEvents.tsx");

    expect(dashboard).not.toContain("今日も、自然とともに。");
    expect(dashboard).not.toContain("小さな心地よさを積み重ねる一日へ。");
    expect(dashboard).toContain("selectTokyoMonthlyEvents(events ?? [], now)");
    expect(dashboard).toContain("MONTHLY EVENTS");
    expect(dashboard).toContain("{currentMonthLabel}のイベント");
    expect(dashboard).toContain("monthlyEvents.map");
    expect(adminEvents).toContain("開始日時が当月の公開イベントは、会員ホーム上部へ自動表示されます。");
  });

  it("requires explicit confirmation for member-admin role changes", () => {
    const adminUsers = readProjectFile("client/src/pages/admin/AdminUsers.tsx");

    expect(adminUsers).toContain("roleConfirmTarget");
    expect(adminUsers).toContain("requestRoleChange");
    expect(adminUsers).toContain("会員を管理者に変更しますか？");
    expect(adminUsers).toContain("管理者を会員に変更しますか？");
    expect(adminUsers).toContain("はい、変更する");
  });
});
