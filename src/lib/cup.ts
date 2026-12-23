/**
 * 特別盃：參賽規則、候選招式、對遭遇名單的模擬勝率。
 *
 * 這裡全是純函式，分批計算與存檔在 use-cup.ts。
 */

import type { AppData, SideConfig } from './app-data';
import { simulate } from './battle';
import type { LeagueCp } from './stats';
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
  /** 推薦要不要包含暗影。只管推薦，遭遇名單裡的暗影照算 */
  shadow: boolean;
}

export const NO_RULES: CupRules = { types: [], noTypes: [], banned: [], mega: false, shadow: true };

/**
 * 現成的規則，點一下就套用，套完照樣可以改。照賽程先後排。
 * 出處：https://pokemongo.com/zh-Hant/news/go-battle-league-daydream-destinations
 */
export const PRESETS: { name: string; rules: CupRules }[] = [
  {
    name: '假日盃',
    rules: { types: ['electric', 'flying', 'ghost', 'grass', 'ice', 'normal'], noTypes: [], banned: [], mega: false, shadow: true },
  },
  {
    name: '格鬥盃',
    rules: { types: ['fighting'], noTypes: ['flying', 'psychic', 'ghost'], banned: [], mega: false, shadow: true },
  },
  {
    name: '叢林盃',
    rules: {
      types: ['normal', 'grass', 'electric', 'bug', 'flying', 'poison', 'ground', 'dark'],
      noTypes: [], banned: [], mega: false, shadow: true,
    },
  },
  {
    name: 'GO Championship 盃',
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
 * 勾選的先後不影響；要不要推薦暗影是個人選擇，不算盃的規則。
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

/** 這一隻能不能參加這個盃 */
export function isEligible(p: PokemonData, rules: CupRules): boolean {
  if (!rules.mega && isMega(p)) return false;
  if (rules.types.length && !p.types.some((t) => rules.types.includes(t))) return false;
  if (p.types.some((t) => rules.noTypes.includes(t))) return false;
  return !rules.banned.includes(baseId(p.id));
}

/** 這一隻能不能被推薦：符合規則，而且沒有被「不含暗影」排除 */
export const isCandidate = (p: PokemonData, rules: CupRules): boolean =>
  isEligible(p, rules) && (rules.shadow || !p.shadow);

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
