import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const home = fs.readFileSync(
  path.resolve(process.cwd(), "client/src/pages/Home.tsx"),
  "utf8",
).replace(/\s+/g, " ");
const header = home.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? "";
const hero = home.slice(home.indexOf("<section"), home.indexOf("</section>"));
const loginAnchor = (source: string) =>
  source.match(/<a\s+href=\{getLoginUrl\(\)\}[\s\S]*?<\/a>/)?.[0] ?? "";

 describe("public home login entry points", () => {
  it("keeps the header login visible at mobile widths with a primary pill and icon", () => {
    const login = loginAnchor(header);
    const classes = login.match(/className="([^"]*)"/)?.[1] ?? "";

    expect(login).toContain("ログイン");
    expect(login).toContain("<LogIn ");
    expect(classes.split(/\s+/)).not.toContain("hidden");
    expect(classes).not.toMatch(/(?:^|\s)(?:\S+:)?hidden(?:\s|$)/);
    expect(classes).toContain("inline-flex");
    expect(classes).toContain("rounded-full");
    expect(login).toContain('background: "var(--forest-500)"');
    expect(login).toContain('color: "var(--primary-foreground)"');
  });

  it("provides 44px touch targets and a no-wrap compact header for 320px screens", () => {
    const login = loginAnchor(header);
    const entry = header.match(/<Link\s+href=\{entryHref\}[\s\S]*?<\/Link>/)?.[0] ?? "";

    for (const button of [login, entry]) {
      expect(button).toContain("min-h-11");
      expect(button).toContain("w-[100px]");
      expect(button).toContain("shrink-0");
      expect(button).toContain("whitespace-nowrap");
    }
    expect(header).toContain("flex-nowrap items-center gap-2");
    expect(header).toContain('<BrandMark variant="circle" className="h-10 w-10"');
    // Existing px-4 container padding, 40px logo, two 100px buttons, and 8px gap.
    expect(16 * 2 + 40 + 100 * 2 + 8).toBeLessThanOrEqual(320);
  });

  it("waits for resolved auth and only offers header login to signed-out visitors", () => {
    expect(header).toMatch(/\{!loading && \([\s\S]*?\{!isAuthenticated && \(\s*<a\s+href=\{getLoginUrl\(\)\}/);
    expect(home).toContain('const entryHref = isAuthenticated ? "/dashboard" : "/register";');
    expect(header).toContain('{isAuthenticated ? "マイページ" : "会員登録"}');
    expect(header).toContain('background: isAuthenticated ? "var(--forest-500)" : "transparent"');
    expect(header).toContain('color: isAuthenticated ? "var(--primary-foreground)" : "var(--forest-600)"');
  });

  it("shows a signed-out hero login and caption before the secondary registration CTA", () => {
    const login = loginAnchor(hero);

    expect(hero).toMatch(/\{!loading && \([\s\S]*?\{!isAuthenticated && \([\s\S]*?すでに登録済みの方はこちら[\s\S]*?<a\s+href=\{getLoginUrl\(\)\}/);
    expect(login).toContain("ログイン");
    expect(login).toContain("<LogIn ");
    expect(login).toContain("min-h-11");
    expect(login).toContain('background: "var(--forest-500)"');
    expect(login).not.toMatch(/className="[^"]*\bhidden\b/);
    expect(hero.indexOf("すでに登録済みの方はこちら")).toBeLessThan(hero.indexOf("href={getLoginUrl()}"));
    expect(hero.indexOf("href={getLoginUrl()}")).toBeLessThan(hero.indexOf("href={entryHref}"));
    expect(home).toContain('const entryLabel = isAuthenticated ? "マイページへ進む" : "会員登録をはじめる";');
    expect(hero).toContain("{entryLabel}");
    expect(hero).toContain('background: isAuthenticated ? "var(--forest-500)" : "transparent"');
  });

  it("reuses the existing local login URL helper without introducing OAuth widgets", () => {
    expect(home).toContain('import { getLoginUrl } from "@/const";');
    expect(home.match(/href=\{getLoginUrl\(\)\}/g)).toHaveLength(2);
    expect(home).not.toMatch(/OAuth|OAUTH_SERVER_URL|ManusLogin|oauth\/authorize/);
  });
});
