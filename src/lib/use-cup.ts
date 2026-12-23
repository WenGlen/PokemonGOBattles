'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ALL_TYPES } from './analysis';
import type { AppData, SideConfig } from './app-data';
import {
  byRate, cupDefaults, matchup, NO_RULES, toPick,
  type CupPick, type CupRules, type Ratings,
} from './cup';
import type { LeagueCp } from './stats';
import type { Loadout, PokemonData } from './types';

/* ── 存在這台裝置 ──────────────────────────────────── */

const KEY = 'pogo-cup-v1';

/** 遭遇名單上限。再多就不是「常」遭遇，表格也放不下那麼多欄 */
export const MAX_FOES = 12;

interface Saved {
  rules: CupRules;
  /** 聯盟 CP → 遭遇名單。每個聯盟會遇到的寶可夢不一樣，所以分開存 */
  foes: Record<string, SideConfig[]>;
}

const strings = (x: unknown): string[] =>
  Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === 'string'))] : [];

/** 一筆遭遇，形狀不對就丟掉，不要讓整頁開不起來 */
function saneFoe(x: unknown): SideConfig | null {
  const o = x as Partial<SideConfig> | null;
  if (!o || typeof o.id !== 'string' || typeof o.fast !== 'string' || !Array.isArray(o.charged)) return null;
  return { id: o.id, fast: o.fast, charged: [String(o.charged[0] ?? ''), o.charged[1] ? String(o.charged[1]) : null], shields: 1 };
}

function read(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    const foes: Saved['foes'] = {};
    for (const [cp, list] of Object.entries(raw.foes ?? {})) {
      if (Array.isArray(list)) foes[cp] = (list.map(saneFoe).filter(Boolean) as SideConfig[]).slice(0, MAX_FOES);
    }
    const types = strings(raw.rules?.types).filter((t) => ALL_TYPES.includes(t));
    return {
      rules: {
        types,
        noTypes: strings(raw.rules?.noTypes).filter((t) => ALL_TYPES.includes(t) && !types.includes(t)),
        banned: strings(raw.rules?.banned),
        mega: raw.rules?.mega === true,
        // 舊存檔沒有這個欄位，當成有打勾
        shadow: raw.rules?.shadow !== false,
      },
      foes,
    };
  } catch {
    // 無痕視窗、關掉網站資料、JSON 壞掉——都當成第一次來
    return { rules: NO_RULES, foes: {} };
  }
}

/**
 * 參賽規則與遭遇名單，存在 localStorage，重新整理不會不見。
 * 只能在資料載好之後才掛載的元件裡用：第一次 render 就會讀 localStorage。
 */
export function useCupStore(cp: LeagueCp) {
  const [saved, setSaved] = useState(read);

  const save = useCallback((next: Saved) => {
    setSaved(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // 存不進去就只有這次有效，畫面照樣能用
    }
  }, []);

  return {
    rules: saved.rules,
    foes: saved.foes[cp] ?? NO_FOES,
    setRules: (rules: CupRules) => save({ ...saved, rules }),
    setFoes: (foes: SideConfig[]) => save({ ...saved, foes: { ...saved.foes, [cp]: foes } }),
  };
}

/** 固定同一個空陣列，不然每次 render 都是新的，會一直重算 */
const NO_FOES: SideConfig[] = [];

/* ── 分批計算 ──────────────────────────────────────── */

/** 每一段最多佔用主執行緒多久（毫秒）。一格畫面是 16ms，要留時間給捲動與點擊 */
const SLICE = 10;

/** 算過的對位留多少筆，超過就整批丟掉重來 */
const CACHE_MAX = 60000;

export interface CupResult {
  picks: CupPick[];
  /** 這份結果是對誰算的。名單剛改、新結果還沒出來時，欄位要照這份畫 */
  foes: SideConfig[];
  cp: LeagueCp;
}

/**
 * 把所有候選對遭遇名單跑一遍，分段算，畫面不會卡住。
 *
 * 算過的對位會留著：加一隻對手只補算那一隻，刪掉或改規則幾乎馬上出來。
 * 還在算的時候 result 是上一份。
 *
 * @param pool 符合規則的候選
 * @param foes 要對的名單（已排除不符合規則的）
 * @returns progress 是 0–1，算完是 null
 */
export function useCupPicks(
  data: AppData, cp: LeagueCp, pool: PokemonData[], foes: SideConfig[]
): { result: CupResult | null; progress: number | null } {
  const [result, setResult] = useState<CupResult | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const cache = useRef(new Map<string, Ratings>());

  useEffect(() => {
    if (!pool.length || !foes.length) {
      setResult(null);
      setProgress(null);
      return;
    }
    if (cache.current.size > CACHE_MAX) cache.current.clear();

    const ranked = new Set(data.rowsFor(cp).map((r) => r.id));
    const rivals = foes
      .map((f) => ({ f, l: data.toLoadout(f, cp, 'optimal'), key: `${cp}|${f.id}|${f.fast}|${f.charged.join('|')}` }))
      .filter((x): x is { f: SideConfig; l: Loadout; key: string } => Boolean(x.l));
    const picks: CupPick[] = [];
    let i = 0;
    let shownAt = performance.now();
    let timer: ReturnType<typeof setTimeout>;

    /** 一次算到時間用完為止，剩下的排到下一輪 */
    function slice() {
      const until = performance.now() + SLICE;
      while (i < pool.length && performance.now() < until) {
        const p = pool[i++];
        const { cfg, guessed } = cupDefaults(data, p.id, cp, ranked);
        const mine = data.toLoadout(cfg, cp, 'optimal');
        if (!mine) continue;
        const vs = rivals.map(({ l, key }) => {
          const k = `${p.id}>${key}`;
          let hit = cache.current.get(k);
          if (!hit) cache.current.set(k, (hit = matchup(mine, l)));
          return hit;
        });
        picks.push(toPick({ p, cfg, guessed }, vs));
      }
      if (i >= pool.length) {
        setResult({ picks: picks.sort(byRate), foes: rivals.map((x) => x.f), cp });
        setProgress(null);
        return;
      }
      // 進度一秒更新十次就夠，每一段都重畫反而拖慢計算
      if (performance.now() - shownAt > 100) {
        shownAt = performance.now();
        setProgress(i / pool.length);
      }
      timer = setTimeout(slice, 0);
    }
    setProgress(0);
    timer = setTimeout(slice, 0);
    // 規則或名單又改了：這一輪作廢，算過的對位還留在 cache
    return () => clearTimeout(timer);
  }, [data, cp, pool, foes]);

  return { result, progress };
}
