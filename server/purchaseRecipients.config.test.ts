import { expect, it } from "vitest";
import { z } from "zod";
it.skipIf(process.env.RUN_PURCHASE_RECIPIENTS_CONFIG_TEST !== "1")(
  "購入相談通知先が2名として安全に登録されている",
  () => {
    const recipients = (process.env.PURCHASE_INQUIRY_RECIPIENTS ?? "")
      .split(",")
      .map(s => s.trim());
    expect(
      recipients.length === 2 &&
        recipients.every(s => z.email().safeParse(s).success) &&
        new Set(recipients.map(s => s.toLowerCase())).size === 2,
      "2名の異なるメールアドレスをサーバー設定に登録してください"
    ).toBe(true);
  }
);
