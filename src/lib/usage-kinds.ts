/**
 * 匿名使用統計的類別。網站、Worker、`npm run usage` 三邊共用這一份。
 *
 * 只收「使用者自己選的」：一打開就出現的預設值不算，不然它們會永遠排第一。
 */
export const USAGE_KINDS = [
  /** 切到哪個分頁 */
  'tab',
  /** 寶可夢表點開哪一隻 */
  'view',
  /** 對戰模擬選了哪一隻 */
  'sim',
  /** 隊伍選了哪一隻 */
  'team',
  /** 特別盃把哪一隻加進常遭遇 */
  'foe',
  /** 箱子裡查了哪個對手的對策 */
  'counter',
  /** 對戰模擬的組合，兩隻都是自己選的才算 */
  'pair',
  /** 在哪個分頁複製了連結 */
  'share',
] as const;

export type UsageKind = (typeof USAGE_KINDS)[number];

/** 一筆紀錄：類別、聯盟（不分聯盟給 0）、項目 */
export type UsageEvent = [kind: UsageKind, cp: number, item: string];

/** 一次最多送幾筆 */
export const USAGE_MAX = 40;
