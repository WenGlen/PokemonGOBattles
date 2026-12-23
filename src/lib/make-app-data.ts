import type { RankRow } from './analysis';
import type { AppData, Meta, SideConfig } from './app-data';
import { suggestedBuild, type LeagueCp } from './stats';
import type { Changelog, GameMaster, Loadout, MoveData, PokemonData } from './types';

/**
 * 把原始資料備好查表。
 * 跟 useAppData 分開，建置時產生盃賽頁才用得到（那邊不能跑 hook）。
 */
export function makeAppData(
  gm: GameMaster, meta: Meta, ranks: Record<string, RankRow[]>, log: Changelog | null
): AppData {
  const monById = new Map(gm.pokemon.map((p) => [p.id, p]));
  const moveById = new Map(gm.moves.map((m) => [m.id, m]));
  /** 每個聯盟的排序只算一次 */
  const listCache = new Map<number, PokemonData[]>();

  const rowsFor = (cp: LeagueCp) => ranks[String(cp)] ?? [];

  const listFor = (cp: LeagueCp) => {
    const hit = listCache.get(cp);
    if (hit) return hit;
    const order = new Map(rowsFor(cp).map((r, i) => [r.id, i]));
    const sorted = [...gm.pokemon].sort(
      (x, y) => (order.get(x.id) ?? 9999) - (order.get(y.id) ?? 9999) || x.dex - y.dex
    );
    listCache.set(cp, sorted);
    return sorted;
  };

  const defaultsFor = (id: string, cp: LeagueCp): SideConfig => {
    const p = monById.get(id)!;
    const rec = rowsFor(cp).find((r) => r.id === id)?.moveset;
    const fast = rec?.[0] && p.fast.includes(rec[0]) ? rec[0] : p.fast[0];
    const c1 = rec?.[1] && p.charged.includes(rec[1]) ? rec[1] : p.charged[0];
    const c2 = rec?.[2] && p.charged.includes(rec[2]) ? rec[2] : p.charged.find((m) => m !== c1) ?? null;
    return { id, fast, charged: [c1, c2], shields: 1 };
  };

  const toLoadout = (
    cfg: SideConfig,
    cp: LeagueCp,
    strategy: 'optimal' | 'energy',
    build?: { level: number; ivs: [number, number, number] }
  ): Loadout | null => {
    const p = monById.get(cfg.id);
    const fm = moveById.get(cfg.fast);
    if (!p || !fm) return null;
    const cms = cfg.charged.map((id) => (id ? moveById.get(id) : null)).filter(Boolean) as MoveData[];
    if (!cms.length) return null;
    const b = build ?? suggestedBuild(p, cp);
    return {
      pokemon: p, fastMove: fm, chargedMoves: cms,
      level: b.level, ivs: b.ivs, shields: cfg.shields,
      shadow: Boolean(p.shadow), strategy,
    };
  };

  return { gm, meta, ranks, log, monById, moveById, rowsFor, listFor, defaultsFor, toLoadout };
}
