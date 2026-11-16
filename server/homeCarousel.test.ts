import { describe, expect, it } from "vitest";
import { canAddHomeCarouselItem, HOME_CAROUSEL_MAX_ITEMS } from "./homeCarousel";

describe("home carousel limits", () => {
  it("allows additions until the tenth slide and rejects an eleventh", () => {
    expect(HOME_CAROUSEL_MAX_ITEMS).toBe(10);
    expect(canAddHomeCarouselItem(0)).toBe(true);
    expect(canAddHomeCarouselItem(9)).toBe(true);
    expect(canAddHomeCarouselItem(10)).toBe(false);
  });
});
