import { describe, it, expect } from "vitest";
import {
  decodeExclusiveThumbnail,
  exclusiveThumbnailInputSchema,
  EXCLUSIVE_THUMBNAIL_MAX_BYTES,
} from "./exclusiveThumbnail";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=",
  "base64"
);
describe("限定コンテンツ画像の検証", () => {
  it("PNGを読み込み拡張子を決定する", () =>
    expect(
      decodeExclusiveThumbnail({
        base64: png.toString("base64"),
        mimeType: "image/png",
      })
    ).toEqual({ buffer: png, extension: "png" }));
  it("画像以外・形式偽装を拒否する", () => {
    expect(() =>
      decodeExclusiveThumbnail({
        base64: Buffer.from('<svg onload="alert(1)">').toString("base64"),
        mimeType: "image/png",
      })
    ).toThrow();
    expect(() =>
      decodeExclusiveThumbnail({
        base64: png.toString("base64"),
        mimeType: "image/jpeg",
      })
    ).toThrow();
  });
  it.each([
    "a@@=",
    "abc",
    "AAAA====",
    "data:image/png;base64,aGVsbG8=",
    "AB==",
  ])("不正Base64を拒否: %s", base64 =>
    expect(() =>
      decodeExclusiveThumbnail({ base64, mimeType: "image/png" })
    ).toThrow()
  );
  it("5MBの画像もスタックオーバーフローなく処理し、それを超える画像は拒否する", () => {
    const buffer = Buffer.alloc(EXCLUSIVE_THUMBNAIL_MAX_BYTES);
    png.copy(buffer, 0, 0, 8);
    expect(
      decodeExclusiveThumbnail({
        base64: buffer.toString("base64"),
        mimeType: "image/png",
      }).buffer.length
    ).toBe(EXCLUSIVE_THUMBNAIL_MAX_BYTES);
    expect(() =>
      decodeExclusiveThumbnail({
        base64: Buffer.concat([buffer, Buffer.from("X")]).toString("base64"),
        mimeType: "image/png",
      })
    ).toThrow();
  });
  it("対応するMIMEタイプだけ受け付ける", () =>
    expect(
      exclusiveThumbnailInputSchema.safeParse({
        base64: "AAAA",
        mimeType: "image/svg+xml",
      }).success
    ).toBe(false));
});
