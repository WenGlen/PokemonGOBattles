/**
 * 特別盃：參賽規則、候選招式、對遭遇名單的模擬勝率。
 *
 * 這裡全是純函式，分批計算與存檔在 use-cup.ts。
 */

import type { AppData, SideConfig } from './app-data';
import { simulate } from './battle';
import { needsXL, type LeagueCp } from './stats';
import { MULT } from './typeChart';
import type { Loadout, MoveData, PokemonData } from './types';

/** 一個盃的參賽規則。CP 上限不在這裡，用頁面上方的聯盟切換 */
export interface CupRules {
  /** 至少要包含其中一種屬性；空陣列代表不限 */
  types: string[];
  /** 不能有的屬性，雙屬性裡中一個就不行 */
  noTypes: string[];
  /** 禁用的寶可夢，存本體的 id，暗影型態一起算 */
  banned: string[];
  /** 能不能用超級進化 */
  mega: boolean;
  /** 要不要包含暗影，推薦和遭遇名單都算 */
  shadow: boolean;
}

/** 遭遇名單上限。再多就不是「常」遭遇，表格也放不下那麼多欄 */
export const MAX_FOES = 12;

export const NO_RULES: CupRules = { types: [], noTypes: [], banned: [], mega: false, shadow: true };

/** 官方排定的一個盃 */
export interface CupPreset {
  /** 介紹頁的網址：/cup/<slug>。上線後不要改，搜尋引擎和別人貼的連結都認這個 */
  slug: string;
  name: string;
  /** 開始與結束，官網寫的太平洋時間 13:00 */
  from: string;
  to: string;
  rules: CupRules;
}

/**
 * 現成的規則，點一下就套用，套完照樣可以改。照賽程先後排。
 * 出處：https://pokemongo.com/zh-Hant/news/go-battle-league-daydream-destinations
 */
export const PRESETS: CupPreset[] = [
  {
    slug: 'holiday', name: '假日盃', from: '2026-12-15T13:00-08:00', to: '2026-12-29T13:00-08:00',
    rules: { types: ['electric', 'flying', 'ghost', 'grass', 'ice', 'normal'], noTypes: [], banned: [], mega: false, shadow: true },
  },
  {
    slug: 'fighting', name: '格鬥盃', from: '2027-01-05T13:00-08:00', to: '2027-01-12T13:00-08:00',
    rules: { types: ['fighting'], noTypes: ['flying', 'psychic', 'ghost'], banned: [], mega: false, shadow: true },
  },
  {
    slug: 'jungle', name: '叢林盃', from: '2027-01-12T13:00-08:00', to: '2027-01-19T13:00-08:00',
    rules: {
      types: ['normal', 'grass', 'electric', 'bug', 'flying', 'poison', 'ground', 'dark'],
      noTypes: [], banned: [], mega: false, shadow: true,
    },
  },
  {
    slug: 'go-championship', name: 'GO Championship 盃', from: '2027-02-09T13:00-08:00', to: '2027-02-23T13:00-08:00',
    rules: {
      types: ['electric', 'rock', 'poison', 'ice', 'dark'],
      noTypes: ['grass', 'ground', 'fighting', 'steel', 'fairy'],
      // 官網把超級進化另外列名，只寫「臭泥」就是一般的，不含阿羅拉
      banned: [
        'nidorina', 'grimer', 'lanturn', 'magcargo', 'sableye', 'sableye_mega', 'pachirisu', 'drapion',
        'crustle', 'malamar', 'malamar_mega', 'dragalge', 'charjabug', 'minior_core', 'carkol', 'coalossal',
      ],
      mega: true, shadow: true,
    },
  },
];

/**
 * 兩組規則是不是同一個盃。
 * 勾選的先後不影響；要不要包含暗影是個人選擇，不算盃的規則。
 */
export function sameCup(a: CupRules, b: CupRules): boolean {
  const key = (r: CupRules) => [r.types, r.noTypes, r.banned].map((x) => [...x].sort().join()).join('|') + r.mega;
  return key(a) === key(b);
}

/** 暗影型態對回本體的 id */
export const baseId = (id: string): string => id.replace(/_shadow$/, '');

/** 是不是超級進化（含原始回歸，資料源把兩種標在一起） */
export const isMega = (p: PokemonData): boolean =>
  Boolean(p.tags?.some((t) => t === 'mega' || t === 'supermega'));

/**
 * 是不是同一種，或在同一條進化線上（小拳石和隆隆岩）。
 * 同一隻進化出來的不同分支不算，水伊布和月亮伊布可以同隊。
 */
export const isKin = (a: PokemonData, b: PokemonData): boolean =>
  a.dex === b.dex || Boolean(a.pre?.includes(b.dex) || b.pre?.includes(a.dex));

/** 這一隻能不能參加這個盃 */
export function isEligible(p: PokemonData, rules: CupRules): boolean {
  if (!rules.mega && isMega(p)) return false;
  if (!rules.shadow && p.shadow) return false;
  if (rules.types.length && !p.types.some((t) => rules.types.includes(t))) return false;
  if (p.types.some((t) => rules.noTypes.includes(t))) return false;
  return !rules.banned.includes(baseId(p.id));
}

/* ── 招式 ──────────────────────────────────────────── */

/**
 * 沒上榜的寶可夢沒有 pvpoke 推薦招式，用能量與傷害推一組。
 *
 * 權重是拿三個聯盟有推薦招式的 900 筆調出來的：
 * 快招約 86%、大招約 69% 跟 pvpoke 推薦的一樣（直接拿清單前幾招只有約 35%）。
 * 終究是推估，畫面上要標出來。
 *
 * @returns 快招與一到兩招大招
 */
export function guessMoves(
  p: PokemonData, moveById: Map<string, MoveData>
): Pick<SideConfig, 'fast' | 'charged'> {
  const find = (ids: string[]) => ids.map((id) => moveById.get(id)).filter(Boolean) as MoveData[];
  const stab = (m: MoveData) => (p.types.includes(m.type) ? MULT.STAB : 1);

  /** 充能比傷害重要：大招丟得出來才有壓力 */
  const fastScore = (m: MoveData) => (m.power * stab(m) + 2.5 * m.energyGain) / Math.max(1, m.turns);
  const fast = find(p.fast).reduce((a, b) => (fastScore(b) > fastScore(a) ? b : a));

  /** 每點能量的傷害；會降自己能力的打個折 */
  const value = (m: MoveData) => {
    const drops = m.buffTarget === 'self' && m.buffs && (m.buffs[0] < 0 || m.buffs[1] < 0);
    return ((m.power * stab(m)) / Math.max(1, m.energy)) * (drops ? 0.85 : 1);
  };
  const cs = find(p.charged);
  let pair: [string, string | null] = [cs[0].id, null];
  let top = -Infinity;
  cs.forEach((a, i) => cs.slice(i + 1).forEach((b) => {
    const score =
      Math.max(value(a), value(b)) + 0.3 * Math.min(value(a), value(b))
      + (a.type !== b.type ? 0.2 : 0)
      + 50 / Math.max(1, Math.min(a.energy, b.energy));
    if (score > top) { top = score; pair = [a.id, b.id]; }
  }));
  return { fast: fast.id, charged: pair };
}

/** 有 pvpoke 推薦就用推薦的，沒有就推估 */
export function cupDefaults(
  data: AppData, id: string, cp: LeagueCp, ranked: Set<string>
): { cfg: SideConfig; guessed: boolean } {
  if (ranked.has(id)) return { cfg: data.defaultsFor(id, cp), guessed: false };
  const p = data.monById.get(id)!;
  return { cfg: { id, shields: 1, ...guessMoves(p, data.moveById) }, guessed: true };
}

/* ── 對位 ──────────────────────────────────────────── */

/** 雙方同盾數，0、1、2 盾各打一場：同一組對位換個盾數常常就換邊 */
export const SHIELDS = [0, 1, 2] as const;

/** 三場的對位評分，順序同 SHIELDS；超過 500 是贏、剛好 500 是平手 */
export type Ratings = [number, number, number];

/**
 * 候選對一隻對手的三場。
 *
 * 兩邊是同一隻的時候攻擊力一樣，模擬器會讓先放進去的那一方佔便宜，
 * 所以對調再打一次取平均——招式也一樣的話就會剛好是平手。
 */
export function matchup(mine: Loadout, foe: Loadout): Ratings {
  const same = mine.pokemon.id === foe.pokemon.id;
  return SHIELDS.map((shields) => {
    const a = { ...mine, shields };
    const b = { ...foe, shields };
    const r = simulate(a, b).analysis.rating.a;
    return same ? (r + 1000 - simulate(b, a).analysis.rating.a) / 2 : r;
  }) as Ratings;
}

/** 這三場算贏幾場，平手算半場 */
export const winsOf = (rs: Ratings): number =>
  rs.reduce((n, r) => n + (r > 500 ? 1 : r === 500 ? 0.5 : 0), 0);

/** 一隻推薦的寶可夢 */
export interface CupPick {
  p: PokemonData;
  cfg: SideConfig;
  /** 招式是推估的，不是 pvpoke 推薦的 */
  guessed: boolean;
  /** 對每一隻對手的三場，順序同遭遇名單 */
  vs: Ratings[];
  /** 模擬勝率 0–1：贏的場數 ÷ 總場數 */
  rate: number;
  /** 所有場次的平均對位評分，同勝率時用來分高下 */
  avg: number;
}

/** 把一隻候選的所有對位結果收成一列 */
export function toPick(c: Pick<CupPick, 'p' | 'cfg' | 'guessed'>, vs: Ratings[]): CupPick {
  const games = vs.length * SHIELDS.length;
  return {
    ...c, vs,
    rate: vs.reduce((n, rs) => n + winsOf(rs), 0) / games,
    avg: vs.flat().reduce((n, r) => n + r, 0) / games,
  };
}

/** 勝率高的在前，同勝率看平均評分 */
export const byRate = (a: CupPick, b: CupPick): number => b.rate - a.rate || b.avg - a.avg;

/* ── 隊伍 ──────────────────────────────────────────── */

/** 三場贏兩場以上才算打得贏 */
export const beats = (rs: Ratings): boolean => winsOf(rs) >= 2;

/** 排隊伍時，總排名取前幾隻、對每個對手再各取前幾隻 */
const TEAM_TOP = 30;
const TEAM_PER_FOE = 4;

/**
 * 從推薦裡挑互補的三隻。
 *
 * 只取勝率前三名的話，三隻常常怕同一個對手。這裡看的是整隊：
 * 1. 每個對手派最會打牠的那隻上，加起來贏最多場
 * 2. 一樣多就看第二會打的，主力倒了還有人能接
 * 3. 再一樣就看三隻的平均評分
 *
 * 同一種或同一條進化線不重複；超級進化最多一隻。
 * 要用 XL 糖果才練得起來的先不挑，湊不出一隊才放寬。
 *
 * @param picks 已照勝率排好的推薦
 * @param cp 哪個聯盟，決定要練到幾等
 * @param lead 指定第一隻，只挑另外兩隻。使用者自己選的，難不難練都照用
 * @returns 三隻，照勝率排（有指定的話指定的在最前面）；湊不出來就 null
 */
export function pickTeam(picks: CupPick[], cp: LeagueCp, lead?: CupPick): CupPick[] | null {
  return bestTrio(picks.filter((x) => !needsXL(x.p, cp)), lead) ?? bestTrio(picks, lead);
}

/** pickTeam 的挑法，不管難不難練 */
function bestTrio(picks: CupPick[], lead?: CupPick): CupPick[] | null {
  if (!picks.length) return null;
  const pool = new Set(picks.slice(0, TEAM_TOP));
  picks[0].vs.forEach((_, j) => {
    const strength = (x: CupPick) => winsOf(x.vs[j]) * 10000 + x.vs[j][0] + x.vs[j][1] + x.vs[j][2];
    picks.map((x) => ({ x, v: strength(x) }))
      .sort((a, b) => b.v - a.v)
      .slice(0, TEAM_PER_FOE)
      .forEach(({ x }) => pool.add(x));
  });

  const rest = [...pool].sort(byRate);
  const list = lead ? [lead, ...rest.filter((x) => !isKin(x.p, lead.p))] : rest;
  const wins = list.map((x) => x.vs.map(winsOf));
  const mega = list.map((x) => isMega(x.p));
  const clash = (a: number, b: number) => isKin(list[a].p, list[b].p) || (mega[a] && mega[b]);

  let best: [number, number, number] | null = null;
  let top = -Infinity;
  for (let a = 0; a < (lead ? 1 : list.length); a++) {
    for (let b = a + 1; b < list.length; b++) {
      if (clash(a, b)) continue;
      for (let c = b + 1; c < list.length; c++) {
        if (clash(a, c) || clash(b, c)) continue;
        let first = 0;
        let second = 0;
        for (let j = 0; j < wins[a].length; j++) {
          const x = wins[a][j], y = wins[b][j], z = wins[c][j];
          const hi = Math.max(x, y, z);
          first += hi;
          second += x + y + z - hi - Math.min(x, y, z);
        }
        // 評分加總最多 3000，乘 10000 才不會蓋過前兩項；second 最多 36，再乘 100
        const score = (first * 100 + second) * 10000 + list[a].avg + list[b].avg + list[c].avg;
        if (score > top) { top = score; best = [a, b, c]; }
      }
    }
  }
  return best && best.map((i) => list[i]);
}

/** 介紹頁給幾隊。第一隻可以自己換，不用靠多給幾隊來湊 */
export const TEAMS = 3;

/**
 * 連挑幾隊，隊與隊之間不重複（同一種、同一條進化線也不行）。
 *
 * @param picks 已照勝率排好的推薦
 * @returns 強的在前；剩下的湊不出一隊就提早停
 */
export function pickTeams(picks: CupPick[], cp: LeagueCp, count = TEAMS): CupPick[][] {
  const teams: CupPick[][] = [];
  let left = picks;
  while (teams.length < count) {
    const team = pickTeam(left, cp);
    if (!team) break;
    teams.push(team);
    left = left.filter((x) => !team.some((y) => isKin(x.p, y.p)));
  }
  return teams;
}

/** 兩隊有沒有用到同一種或同一條進化線的 */
export const teamsClash = (a: CupPick[], b: CupPick[]): boolean =>
  a.some((x) => b.some((y) => isKin(x.p, y.p)));

/**
 * 換掉第 i 隊的第一隻，配最合的兩隻。
 *
 * 隊友避開別隊用掉的，三隊才是三種選擇。第一隻是使用者指定的，跟別隊重複也照給。
 *
 * @param teams 目前的幾隊
 * @param pool 隊友候選，已照勝率排好
 * @param cp 哪個聯盟
 * @returns 湊不出來就 null
 */
export function swapLead(teams: CupPick[][], i: number, lead: CupPick, pool: CupPick[], cp: LeagueCp): CupPick[] | null {
  const others = teams.filter((_, j) => j !== i);
  const without = (used: CupPick[][]) => pickTeam(pool.filter((x) => !teamsClash([x], used.flat())), cp, lead);
  // 能參賽的太少時放寬，只避開第一隻一樣的那隊，至少兩隊不會一模一樣
  return without(others) ?? without(others.filter((t) => t[0].p.dex === lead.p.dex));
}

/** 隊伍對每一隻對手的分工 */
export interface TeamRoles {
  /** 每一隻：隊上只有牠打得贏的、隊友也打得贏的，存對手的位置 */
  each: { only: number[]; also: number[] }[];
  /** 三隻都打不贏的對手 */
  none: number[];
}

/** 算出一隊的分工，用來說明為什麼挑這三隻 */
export function teamRoles(team: CupPick[]): TeamRoles {
  const each = team.map(() => ({ only: [] as number[], also: [] as number[] }));
  const none: number[] = [];
  team[0].vs.forEach((_, j) => {
    const won = team.flatMap((x, i) => (beats(x.vs[j]) ? [i] : []));
    if (!won.length) none.push(j);
    won.forEach((i) => each[i][won.length === 1 ? 'only' : 'also'].push(j));
  });
  return { each, none };
}
