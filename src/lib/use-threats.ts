'use client';

import { useEffect, useRef, useState } from 'react';
import type { AppData } from './app-data';
import type { OwnedMon } from './collection';
import { matchup, SHIELDS, winsOf, type Ratings } from './cup';
import type { LeagueCp } from './stats';
import type { Loadout, PokemonData } from './types';

/** 拿排名前幾名當「可能遇到的對手」 */
export const THREAT_POOL = 50;

/** 每一段最多佔用主執行緒多久（毫秒），留時間給捲動與點擊 */
const SLICE = 10;

/** 算過的對位留多少筆，超過就整批丟掉重來 */
const CACHE_MAX = 20000;

/** 你的箱子不好應付的一隻 */
export interface BoxThreat {
  p: PokemonData;
  /** 箱子裡打得贏牠的（三種護盾贏兩種以上），表現好的在前 */
  answers: PokemonData[];
  /** 打不贏、但某種盾數能贏的，表現好的在前 */
  partial: { p: PokemonData; shields: number[] }[];
}

/** 箱子裡的一隻轉成模擬器吃的設定，用你自己的等級、IV 與招式 */
export const ownLoadout = (data: AppData, o: OwnedMon, cp: LeagueCp): Loadout | null =>
  data.toLoadout({ id: o.id, fast: o.fast, charged: o.charged, shields: 1 }, cp, 'optimal', { level: o.level, ivs: o.ivs });

/**
 * 找出你的箱子最不好應付的對手，分段算，畫面不會卡住。
 *
 * 能打贏牠的越少越前面；一樣少就先列排名高的，因為比較可能遇到。
 *
 * @param owned 箱子裡進得去這個聯盟的
 * @returns 還沒算出這個聯盟的結果時是 null；箱子有改、還在重算時是上一份
 */
export function useThreats(data: AppData, cp: LeagueCp, owned: OwnedMon[], count: number): BoxThreat[] | null {
  const [result, setResult] = useState<{ cp: LeagueCp; list: BoxThreat[] } | null>(null);
  const cache = useRef(new Map<string, Ratings>());

  useEffect(() => {
    if (!owned.length) {
      setResult(null);
      return;
    }
    if (cache.current.size > CACHE_MAX) cache.current.clear();

    const mine = owned
      .map((o) => ({ l: ownLoadout(data, o, cp), key: `${cp}|${o.id}|${o.level}|${o.ivs}|${o.fast}|${o.charged}` }))
      .filter((x): x is { l: Loadout; key: string } => Boolean(x.l));
    const foes = data.rowsFor(cp).slice(0, THREAT_POOL)
      .map((r) => data.toLoadout(data.defaultsFor(r.id, cp), cp, 'optimal'))
      .filter(Boolean) as Loadout[];
    const runs = foes.map(() => [] as { p: PokemonData; rs: Ratings; wins: number; sum: number }[]);
    const total = foes.length * mine.length;
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;

    function slice() {
      const until = performance.now() + SLICE;
      while (i < total && performance.now() < until) {
        const f = Math.floor(i / mine.length);
        const m = mine[i % mine.length];
        i++;
        const key = `${m.key}>${foes[f].pokemon.id}`;
        let rs = cache.current.get(key);
        if (!rs) cache.current.set(key, (rs = matchup(m.l, foes[f])));
        runs[f].push({ p: m.l.pokemon, rs, wins: winsOf(rs), sum: rs.reduce((a, b) => a + b, 0) });
      }
      if (i < total) {
        timer = setTimeout(slice, 0);
        return;
      }
      // foes 本來就照排名排，sort 是穩定的，同分會維持名次順序
      const list = foes
        .map((l, j) => {
          const best = runs[j].sort((a, b) => b.wins - a.wins || b.sum - a.sum);
          return {
            p: l.pokemon,
            answers: best.filter((x) => x.wins >= 2).map((x) => x.p),
            partial: best
              .filter((x) => x.wins < 2 && x.rs.some((r) => r > 500))
              .map((x) => ({ p: x.p, shields: SHIELDS.filter((_, k) => x.rs[k] > 500) })),
          };
        })
        .sort((a, b) => a.answers.length - b.answers.length)
        .slice(0, count);
      setResult({ cp, list });
    }
    timer = setTimeout(slice, 0);
    return () => clearTimeout(timer);
  }, [data, cp, owned, count]);

  return result?.cp === cp ? result.list : null;
}
