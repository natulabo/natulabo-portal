import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const source = readFileSync(
  new URL("../client/src/pages/admin/AdminLogs.tsx", import.meta.url),
  "utf8"
);
describe("会員別ログ詳細への移動", () => {
  it("タブをメンバー別ログ詳細にし、操作で視聴進捗へ切り替える", () => {
    expect(source).toMatch(/value="usage"[\s\S]*?メンバー別ログ詳細/);
    expect(source).toContain(
      "<Tabs value={activeTab} onValueChange={setActiveTab}>"
    );
    expect(source).toContain("setSelectedMemberId(userId)");
    expect(source).toContain('setActiveTab("progress")');
  });
  it("PC行とスマホカードはクリックとキーボードで詳細を開く", () => {
    expect(
      source.match(/onClick=\{\(\) => openMemberDetails\(member\.userId\)\}/g)
    ).toHaveLength(2);
    expect(
      source.match(/event\.key === "Enter" \|\| event\.key === " "/g)
    ).toHaveLength(2);
    expect(source.match(/tabIndex=\{0\}/g)).toHaveLength(2);
    expect(source).toContain("のログ詳細を表示");
  });
  it("選択した会員IDと対象月を詳細へ渡し、戻る操作で選択を解除する", () => {
    expect(source).toContain("userId={selectedMemberId}");
    expect(source).toContain("month={month}");
    expect(source).toContain("key={`${selectedMemberId}:${month}`}");
    expect(source).toContain("onBack={backToMembers}");
    expect(source).toContain("setSelectedMemberId(null)");
    expect(source).toContain('setActiveTab("usage")');
  });
});
