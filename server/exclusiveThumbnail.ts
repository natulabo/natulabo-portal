import { TRPCError } from "@trpc/server";
import { z } from "zod";
export const EXCLUSIVE_THUMBNAIL_MAX_BYTES = 5 * 1024 * 1024;
export const exclusiveThumbnailInputSchema = z.object({
  base64: z
    .string()
    .min(1)
    .max(4 * Math.ceil(EXCLUSIVE_THUMBNAIL_MAX_BYTES / 3)),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
export function decodeExclusiveThumbnail(
  input: z.infer<typeof exclusiveThumbnailInputSchema>
) {
  if (
    input.base64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(input.base64)
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "画像ファイルを読み込めませんでした",
    });
  const buffer = Buffer.from(input.base64, "base64");
  if (buffer.toString("base64") !== input.base64)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "画像ファイルを読み込めませんでした",
    });
  if (!buffer.length || buffer.length > EXCLUSIVE_THUMBNAIL_MAX_BYTES)
    throw new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: "画像は5MB以下にしてください",
    });
  const valid =
    input.mimeType === "image/jpeg"
      ? buffer.length >= 3 &&
        buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
      : input.mimeType === "image/png"
        ? buffer.length >= 8 &&
          buffer
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : buffer.length >= 12 &&
          buffer.toString("ascii", 0, 4) === "RIFF" &&
          buffer.toString("ascii", 8, 12) === "WEBP";
  if (!valid)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "画像の内容が形式と一致しません。JPEG・PNG・WebPの画像を選択してください",
    });
  return {
    buffer,
    extension:
      input.mimeType === "image/png"
        ? "png"
        : input.mimeType === "image/webp"
          ? "webp"
          : "jpg",
  };
}
