import { z } from "zod";
export function isSafeSetupUrl(value: string) {
  if (value.startsWith("/"))
    return !value.startsWith("//") && !/[\\\x00-\x20\x7f]/.test(value);
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !/[\x00-\x20\x7f]/.test(value)
    );
  } catch {
    return false;
  }
}
export const setupActionSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    url: z
      .string()
      .trim()
      .max(2048)
      .refine(
        isSafeSetupUrl,
        "サイト内のパスまたはhttpsのURLを入力してください"
      ),
    icon: z
      .enum([
        "profile",
        "chat",
        "instagram",
        "apple",
        "android",
        "video",
        "heart",
        "ranking",
        "link",
      ])
      .default("link"),
  })
  .strict();
export const setupActionsSchema = z.array(setupActionSchema).max(6);
export type SetupAction = z.infer<typeof setupActionSchema>;
export function parseSetupActions(
  raw: string | null | undefined
): SetupAction[] {
  if (!raw) return [];
  try {
    const result = setupActionsSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}
