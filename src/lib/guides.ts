import { PRESETS, type CupPreset } from './cup';
import { LEAD } from './share-url';
import type { LeagueCp } from './stats';

/**
 * 有介紹頁的聯盟。slug 上線後不要改，搜尋引擎和別人貼的連結都認這個。
 * ball 是站徽配色，跟首頁切到那個聯盟時一樣
 */
export const LEAGUE_PAGES: { slug: string; cp: LeagueCp; name: string; ball: 'great' | 'ultra' | 'master' }[] = [
  { slug: 'great', cp: 1500, name: '超級聯盟', ball: 'great' },
  { slug: 'ultra', cp: 2500, name: '高級聯盟', ball: 'ultra' },
  { slug: 'master', cp: 10000, name: '大師聯盟', ball: 'master' },
];

/** 某聯盟的推薦頁，第一隊的第一隻直接換成指定的那一隻 */
export const teamPageUrl = (cp: LeagueCp, id: string): string =>
  `/league/${LEAGUE_PAGES.find((l) => l.cp === cp)!.slug}?${LEAD}=${id}`;

/** 現在正在進行的盃，沒有就回 undefined */
export function activeCup(now = Date.now()): CupPreset | undefined {
  return PRESETS.find((c) => now >= Date.parse(c.from) && now < Date.parse(c.to));
}
