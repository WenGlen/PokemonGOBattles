import type { AppData } from './app-data';
import { byRate, matchup, pickTeams, toPick, type CupPick } from './cup';
import { loadData } from './cup-page';
import type { LeagueCp } from './stats';

/**
 * 聯盟介紹頁的內容。只在建置時跑，算完直接寫進 HTML。
 *
 * 排名照 pvpoke 的評分，跟首頁的寶可夢表是同一份；
 * 隊伍是拿排名前面的對手模擬出來的。
 */

/** 隊伍從排名前幾隻裡挑 */
const POOL = 100;
/** 排名最前面的幾種當對手 */
const FIELD = 20;

export interface LeagueReport {
  /** 對手，排名高的在前 */
  field: CupPick[];
  /** 照 pvpoke 評分排，score 是評分 */
  picks: (CupPick & { score: number })[];
  /** 互補的三人隊，隊與隊之間不重複 */
  teams: CupPick[][];
  data: AppData;
}

const cache = new Map<LeagueCp, LeagueReport>();

/** 算一個聯盟。中繼資料和頁面各要一次，所以留著 */
export function leagueReport(cp: LeagueCp): LeagueReport {
  const hit = cache.get(cp);
  if (hit) return hit;

  const data = loadData();
  const all = data.rowsFor(cp).slice(0, POOL).flatMap((r) => {
    const p = data.monById.get(r.id);
    if (!p) return [];
    const cfg = data.defaultsFor(r.id, cp);
    const loadout = data.toLoadout(cfg, cp, 'optimal');
    return loadout ? [{ p, cfg, loadout, score: r.score }] : [];
  });

  // 同一種（本體、暗影、其他樣子）只留排名最高的，不然對手會被同一隻佔掉好幾格
  const seen = new Set<number>();
  const foes = all.filter((x) => !seen.has(x.p.dex) && seen.add(x.p.dex)).slice(0, FIELD);
  const picks = all.map((c) => ({
    ...toPick({ p: c.p, cfg: c.cfg, guessed: false }, foes.map((f) => matchup(c.loadout, f.loadout))),
    score: c.score,
  }));

  const teams = pickTeams([...picks].sort(byRate), cp);

  const byId = new Map(picks.map((x) => [x.p.id, x]));
  const report = { field: foes.map((f) => byId.get(f.p.id)!), picks, teams, data };
  cache.set(cp, report);
  return report;
}
