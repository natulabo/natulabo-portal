/**
 * 会員ホームの「おすすめ・お知らせ」カルーセル。
 * スライドが多すぎると目的の情報に辿り着きにくくなるため、管理上限を10件に固定する。
 */
export const HOME_CAROUSEL_MAX_ITEMS = 10;

export function canAddHomeCarouselItem(currentCount: number): boolean {
  return currentCount < HOME_CAROUSEL_MAX_ITEMS;
}
