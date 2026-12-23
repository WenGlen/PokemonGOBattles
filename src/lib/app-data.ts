'use client';

import { useEffect, useMemo, useState } from 'react';
import type { RankRow } from './analysis';
import { makeAppData } from './make-app-data';
import type { LeagueCp } from './stats';
import type { Changelog, GameMaster, Loadout, MoveData, PokemonData } from './types';

export interface Meta {
  gamemasterTimestamp: string;
  source: { repo: string; license: string };
  counts: { pokemon: number; moves: number };
  checks: { name: string; ok: boolean; detail: string }[];
}

/** 一隻寶可夢的使用者設定：選了什麼招、帶幾個盾 */
export interface SideConfig {
  id: string;
  fast: string;
  charged: [string, string | null];
  shields: number;
}

export interface AppData {
  gm: GameMaster;
  meta: Meta;
  ranks: Record<string, RankRow[]>;
  log: Changelog | null;
  monById: Map<string, PokemonData>;
  moveById: Map<string, MoveData>;
  /** 某個聯盟的排名列 */
  rowsFor: (cp: LeagueCp) => RankRow[];
  /** 某個聯盟的候選清單，照排名排序，沒上榜的排後面 */
  listFor: (cp: LeagueCp) => PokemonData[];
  /** 用 pvpoke 推薦的招式組當預設 */
  defaultsFor: (id: string, cp: LeagueCp) => SideConfig;
  /**
   * 設定轉成模擬器吃的 Loadout，資料不全時回 null。
   * @param build 指定等級與 IV；不給就用 pvpoke 在這個聯盟的建議個體。
   *   箱子裡的那幾隻要用你自己的數值，所以要帶這個。
   */
  toLoadout: (
    cfg: SideConfig,
    cp: LeagueCp,
    strategy: 'optimal' | 'energy',
    build?: { level: number; ivs: [number, number, number] }
  ) => Loadout | null;
}

/**
 * 載入四份資料並備好查表。
 *
 * 四個分頁共用同一份，所以只抓一次；
 * 變動日誌是附加資訊，抓不到也不該讓整頁掛掉。
 */
export function useAppData(): AppData | null {
  const [gm, setGm] = useState<GameMaster | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [ranks, setRanks] = useState<Record<string, RankRow[]>>({});
  const [log, setLog] = useState<Changelog | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('data/gamemaster.json').then((r) => r.json()),
      fetch('data/rankings.json').then((r) => r.json()),
      fetch('data/meta.json').then((r) => r.json()),
      fetch('data/changelog.json').then((r) => r.json()).catch(() => ({ entries: [] })),
    ]).then(([g, rk, m, cl]) => {
      setGm(g);
      setRanks(rk);
      setMeta(m);
      setLog(cl);
    });
  }, []);

  return useMemo(() => (gm && meta ? makeAppData(gm, meta, ranks, log) : null), [gm, meta, ranks, log]);
}
