import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppData } from './app-data';
import {
  byRate, cupDefaults, isEligible, matchup, pickTeams, toPick, type CupPick, type CupPreset,
} from './cup';
import { makeAppData } from './make-app-data';
import type { Loadout, PokemonData } from './types';

/**
 * 盃賽介紹頁的內容。只在建置時跑，算完直接寫進 HTML。
 *
 * 頁面不知道你常遇到誰，所以要先找出這個盃的熱門對手：
 * 一般聯盟的排名不能直接用，換了屬性限制強弱就不同。
 */

/** 目前排定的盃都是超級聯盟 */
export const CUP_CP = 1500;

/** 第一輪的對手：符合規則、一般聯盟排名在前的幾隻 */
const SEEDS = 30;
/** 第一輪留下幾隻進第二輪 */
const KEEP = 150;
/** 第一輪表現最好的幾隻當熱門對手 */
const FIELD = 20;

export interface CupReport {
  /** 符合規則的有幾隻 */
  count: number;
  /** 熱門對手，強的在前 */
  field: CupPick[];
  /** 對熱門對手的推薦，勝率高的在前 */
  picks: CupPick[];
  /** 互補的三人隊，隊與隊之間不重複 */
  teams: CupPick[][];
  data: AppData;
}

let shared: AppData | undefined;
const cache = new Map<string, CupReport>();

/** 建置時直接讀檔案。盃賽頁和聯盟頁共用一份 */
export function loadData(): AppData {
  const json = (f: string) => JSON.parse(readFileSync(join(process.cwd(), 'data', f), 'utf8'));
  return (shared ??= makeAppData(json('gamemaster.json'), json('meta.json'), json('rankings.json'), null));
}

/** 算一個盃。中繼資料和頁面各要一次，所以留著 */
export function cupReport(cup: CupPreset): CupReport {
  const hit = cache.get(cup.slug);
  if (hit) return hit;

  const data = loadData();
  const ranked = new Set(data.rowsFor(CUP_CP).map((r) => r.id));
  const all = data.listFor(CUP_CP).filter((p) => isEligible(p, cup.rules)).map((p) => {
    const { cfg, guessed } = cupDefaults(data, p.id, CUP_CP, ranked);
    return { p, cfg, guessed, loadout: data.toLoadout(cfg, CUP_CP, 'optimal') };
  }).filter((c): c is { p: PokemonData; cfg: typeof c.cfg; guessed: boolean; loadout: Loadout } => c.loadout !== null);

  const run = (list: typeof all, foes: typeof all) =>
    list.map((c) => toPick({ p: c.p, cfg: c.cfg, guessed: c.guessed }, foes.map((f) => matchup(c.loadout, f.loadout)))).sort(byRate);
  const byId = new Map(all.map((c) => [c.p.id, c]));
  const back = (list: CupPick[]) => list.map((x) => byId.get(x.p.id)!);

  const first = run(all, all.slice(0, SEEDS));
  // 同一種（本體、暗影、其他樣子）只留最強的，不然熱門對手會被同一隻佔掉好幾格
  const seen = new Set<number>();
  const field = first.filter((x) => !seen.has(x.p.dex) && seen.add(x.p.dex)).slice(0, FIELD);
  const picks = run(back(first.slice(0, KEEP)), back(field));

  const report = { count: all.length, field, picks, teams: pickTeams(picks, CUP_CP), data };
  cache.set(cup.slug, report);
  return report;
}

/** 台灣時間的日期，例如 2027/1/6 */
export const twDate = (iso: string): string =>
  new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(iso));

/** 推薦隊伍要帶進瀏覽器的部分。只帶用得到的，完整資料留到真的要換隊才載入 */
export function teamProps({ field, picks, teams, data }: Pick<CupReport, 'field' | 'picks' | 'teams' | 'data'>) {
  const used = new Set(teams.flat().flatMap((x) => [x.cfg.fast, ...x.cfg.charged]));
  return {
    teams,
    foes: field.map((x) => x.p),
    foeCfgs: field.map((x) => x.cfg),
    // 評分四捨五入省一半大小。500 是輸贏的分界，不能讓 500.3 變成平手
    mates: [...picks].sort(byRate).map(({ cfg, guessed, vs }) => ({
      cfg, guessed, vs: vs.map((rs) => rs.map((r) => (r > 500 ? Math.ceil(r) : Math.floor(r)))) as CupPick['vs'],
    })),
    moves: [...data.moveById.values()].filter((m) => used.has(m.id)),
  };
}
