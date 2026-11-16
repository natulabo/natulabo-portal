import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("production server Vite loading", () => {
  it("keeps Vite and its config out of the eager server import graph", () => {
    const source = readFileSync(
      new URL("./_core/vite.ts", import.meta.url),
      "utf8"
    );

    expect(source).not.toMatch(/from\s+["']vite["']/);
    expect(source).not.toMatch(/from\s+["']\.\.\/\.\.\/vite\.config["']/);
    expect(source).toContain('import("vite")');
    expect(source).toContain("pathToFileURL");
    expect(source).toContain("await import(viteConfigPath)");
  });
});
