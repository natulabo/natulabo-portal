import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(new URL(`../client/${file}`, import.meta.url));

/** PNG先頭行の最初のピクセルは全フィルタで左・上の予測値が0。文字の描き直しは行わない。 */
function topLeftPixel(png: Buffer) {
  const chunks: Buffer[] = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    const type = png.subarray(offset + 4, offset + 8).toString();
    if (type === "IDAT") chunks.push(png.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  expect(png[24]).toBe(8); // 8bit
  expect(png[25]).toBe(6); // RGBA
  return [...inflateSync(Buffer.concat(chunks)).subarray(1, 5)];
}

describe("NatuLaboのタブアイコン", () => {
  it("タブ・スマホ用に新しい四角いアイコンを指定し、古いキャッシュを避ける", () => {
    const head = read("index.html").toString().split("</head>")[0];
    expect(head).toContain('rel="icon" type="image/png" sizes="96x96" href="/favicon-square.png?v=20261116"');
    expect(head).not.toContain('href="/favicon.ico"');
    expect(head).not.toContain('href="/favicon.png"');
    expect(head).toContain('rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-square.png?v=20261116"');
    expect(head).toContain("NatuLabo Portal");
  });
  it.each([["favicon-square.png", 96], ["apple-touch-icon-square.png", 180], ["favicon.png", 96], ["apple-touch-icon.png", 180]] as const)("%sは角までピンクの正方形PNGとして同梱する", (name, size) => {
    const png = read(`public/${name}`);
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(png.readUInt32BE(16)).toBe(size);
    expect(png.readUInt32BE(20)).toBe(size);
    expect(png.length).toBeLessThan(40_000);
    const [red, green, blue, alpha] = topLeftPixel(png);
    expect(alpha).toBe(255);
    expect(red).toBeGreaterThan(green + 30);
    expect(Math.abs(green - blue)).toBeLessThan(15);
  });
  it("従来のICOにも複数解像度の四角いロゴを同梱する", () => {
    const ico = read("public/favicon.ico");
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(4);
  });
});
