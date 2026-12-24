'use client';

import { useEffect, useRef, useState } from 'react';
import { ALL_TYPES } from './analysis';
import type { AppData, SideConfig } from './app-data';
import {
  byRate, cupDefaults, matchup, MAX_FOES, NO_RULES, toPick,
  type CupPick, type CupRules, type Ratings,
} from './cup';
import { encodeCup, readCup, type CupLeads } from './share-url';
import type { LeagueCp } from './stats';
import type { Loadout, PokemonData } from './types';

/* ── 存在這台裝置 ──────────────────────────────────── */

const KEY = 'pogo-cup-v1';

interface Saved {
  rules: CupRules;
  /** 聯盟 CP → 遭遇名單。每個聯盟會遇到的寶可夢不一樣，所以分開存 */
  foes: Record<string, SideConfig[]>;
  /** 聯盟 CP → 推薦隊伍裡自己換過的第一隻 */
  leads: Record<string, CupLeads>;
}

const strings = (x: unknown): string[] =>
  Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === 'string'))] : [];

/** 一筆遭遇，形狀不對就丟掉，不要讓整頁開不起來 */
function saneFoe(x: unknown): SideConfig | null {
  const o = x as Partial<SideConfig> | null;
  if (!o || typeof o.id !== 'string' || typeof o.fast !== 'string' || !Array.isArray(o.charged)) return null;
  return { id: o.id, fast: o.fast, charged: [String(o.charged[0] ?? ''), o.charged[1] ? String(o.charged[1]) : null], shields: 1 };
}

/** 規則不管從哪裡讀來都過這一關 */
function saneRules(x: unknown): CupRules {
  const o = (x ?? {}) as Partial<Record<keyof CupRules, unknown>>;
  const types = strings(o.types).filter((t) => ALL_TYPES.includes(t));
  return {
    types,
    noTypes: strings(o.noTypes).filter((t) => ALL_TYPES.includes(t) && !types.includes(t)),
    banned: strings(o.banned),
    mega: o.mega === true,
    // 舊存檔沒有這個欄位，當成有打勾
    shadow: o.shadow !== false,
  };
}

/** 換過的第一隻：位置要是一位數，寶可夢要是文字 */
const saneLeads = (x: unknown): CupLeads =>
  Object.fromEntries(Object.entries(x ?? {}).filter(([i, id]) => /^\d$/.test(i) && typeof id === 'string' && id));

function read(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    const foes: Saved['foes'] = {};
    for (const [cp, list] of Object.entries(raw.foes ?? {})) {
      if (Array.isArray(list)) foes[cp] = (list.map(saneFoe).filter(Boolean) as SideConfig[]).slice(0, MAX_FOES);
    }
    const leads: Saved['leads'] = {};
    for (const [cp, x] of Object.entries(raw.leads ?? {})) leads[cp] = saneLeads(x);
    return { rules: saneRules(raw.rules), foes, leads };
  } catch {
    // 無痕視窗、關掉網站資料、JSON 壞掉——都當成第一次來
    return { rules: NO_RULES, foes: {}, leads: {} };
  }
}

function write(next: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 存不進去就只有這次有效，畫面照樣能用
  }
}

/* ── 從連結打開 ────────────────────────────────────── */

/**
 * 正在看的連結內容。跟自己存的分開放，點開別人的連結才不會蓋掉自己的名單。
 * 放在元件外面，切去別的分頁再回來還在；重新整理則由網址帶回來。
 */
let visiting: Saved | null = null;

const link = (s: Saved, cp: LeagueCp) => JSON.stringify(encodeCup({
  rules: s.rules, foes: s.foes[cp] ?? NO_FOES, leads: s.leads[cp],
}));

/** 一打開要顯示哪一份：連結的，還是自己存的 */
function start(cp: LeagueCp): { saved: Saved; shared: boolean } {
  const own = read();
  const raw = readCup();
  if (!raw) return { saved: visiting ?? own, shared: visiting !== null };

  const linked: Saved = {
    rules: saneRules(raw.rules),
    foes: { [cp]: raw.foes.slice(0, MAX_FOES) },
    leads: { [cp]: saneLeads(raw.leads) },
  };
  // 自己的設定平常就寫在網址上，重新整理讀到的是同一份
  if (link(linked, cp) === link(own, cp)) {
    visiting = null;
    return { saved: own, shared: false };
  }
  // 自己還沒設定過，沒有東西會被蓋掉，直接收下
  if (Object.values(own.foes).every((f) => !f.length) && link({ ...own, foes: {} }, cp) === '{}') {
    write(linked);
    visiting = null;
    return { saved: linked, shared: false };
  }
  visiting = linked;
  return { saved: linked, shared: true };
}

/**
 * 參賽規則、遭遇名單與換過的第一隻，存在 localStorage，重新整理不會不見。
 * 只能在資料載好之後才掛載的元件裡用：第一次 render 就會讀網址和 localStorage。
 */
export function useCupStore(cp: LeagueCp) {
  const [{ saved, shared }, setState] = useState(() => start(cp));

  const save = (next: Saved) => {
    if (shared) visiting = next;
    else write(next);
    setState({ saved: next, shared });
  };

  return {
    rules: saved.rules,
    foes: saved.foes[cp] ?? NO_FOES,
    leads: saved.leads[cp] ?? NO_LEADS,
    setRules: (rules: CupRules) => save({ ...saved, rules }),
    setFoes: (foes: SideConfig[]) => save({ ...saved, foes: { ...saved.foes, [cp]: foes } }),
    setLeads: (leads: CupLeads) => save({ ...saved, leads: { ...saved.leads, [cp]: leads } }),
    /** 現在看的是連結帶來的，改了不會動到自己存的 */
    shared,
  };
}

/** 固定同一個空陣列，不然每次 render 都是新的，會一直重算 */
const NO_FOES: SideConfig[] = [];
const NO_LEADS: CupLeads = {};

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
