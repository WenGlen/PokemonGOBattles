'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import TeamBlock from '@/components/TeamBlock';
import { loadAppData, type AppData, type SideConfig } from '@/lib/app-data';
import { cupDefaults, isEligible, matchup, swapLead, teamsClash, toPick, type CupPick, type CupRules, type Ratings } from '@/lib/cup';
import { encodeSide, LEAD, readParam } from '@/lib/share-url';
import type { LeagueCp } from '@/lib/stats';
import type { Loadout, MoveData, PokemonData } from '@/lib/types';
import { track } from '@/lib/usage';

/** 隊友候選。寶可夢本身的資料換隊時才載入，這裡只帶 id 和建置時算好的對位 */
export interface Mate {
  cfg: SideConfig;
  guessed: boolean;
  vs: Ratings[];
}

/**
 * 介紹頁的推薦隊伍。第一隻可以換成自己有的，後面兩隻跟著重配。
 * 網址帶 lead 就直接把第一隊換成那一隻（詳情卡的「用牠組隊」）。
 *
 * @param foes 熱門對手，順序同 mates 的 vs
 * @param moves 一開始那幾隊用到的招式
 * @param rules 盃賽的參賽規則；一般聯盟不給
 */
export default function GuideTeams({ cp, teams: initial, foes, foeCfgs, mates, moves, rules }: {
  cp: LeagueCp;
  teams: CupPick[][];
  foes: PokemonData[];
  foeCfgs: SideConfig[];
  mates: Mate[];
  moves: MoveData[];
  rules?: CupRules;
}) {
  const [teams, setTeams] = useState(initial);
  const [data, setData] = useState<AppData | null>(null);

  const moveById = useMemo(() => data?.moveById ?? new Map(moves.map((m) => [m.id, m])), [data, moves]);
  const list = useMemo(
    () => data?.listFor(cp).filter((p) => !rules || isEligible(p, rules)) ?? null,
    [data, cp, rules]
  );

  /** 只看推薦的人用不到完整資料，碰到搜尋框才載入。失敗就等下次再試 */
  const prepare = () => {
    if (!data) loadAppData().then(setData, () => {});
  };

  /** 換掉第 i 隊的第一隻，配最合的兩隻。換回一開始那隻就恢復原本的隊伍，除非別隊已經用掉 */
  function changeLead(i: number, id: string) {
    if (!data || id === teams[i][0].p.id) return;
    const put = (team: CupPick[]) => {
      track('team', id, cp);
      setTeams(teams.map((t, j) => (j === i ? team : t)));
    };
    if (id === initial[i][0].p.id && !teams.some((t, j) => j !== i && teamsClash(t, initial[i]))) return put(initial[i]);

    const p = data.monById.get(id)!;
    const { cfg, guessed } = cupDefaults(data, id, cp, new Set(data.rowsFor(cp).map((r) => r.id)));
    const mine = data.toLoadout(cfg, cp, 'optimal');
    const rivals = foeCfgs.map((f) => data.toLoadout(f, cp, 'optimal'));
    if (!mine || rivals.includes(null)) return;
    const lead = toPick({ p, cfg, guessed }, (rivals as Loadout[]).map((f) => matchup(mine, f)));

    const pool = mates.flatMap((m) => {
      const mon = data.monById.get(m.cfg.id);
      return mon ? [toPick({ p: mon, cfg: m.cfg, guessed: m.guessed }, m.vs)] : [];
    });
    const team = swapLead(teams, i, lead, pool, cp);
    if (team) put(team);
  }

  /** 網址指定的那一隻，配好就清掉。建置時產生的 HTML 不知道網址，所以掛載後才讀 */
  const [wanted, setWanted] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const id = readParam(LEAD);
    if (!id) return;
    setWanted(id);
    box.current?.scrollIntoView();
    loadAppData().then(setData, () => setWanted(null));
  }, []);
  useEffect(() => {
    if (!data || !wanted) return;
    if (list?.some((p) => p.id === wanted)) changeLead(0, wanted);
    setWanted(null);
    // changeLead 每次 render 都是新的，這裡只在資料到了的那一刻跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, wanted]);

  /** 把一隊帶到「隊伍」分頁 */
  const teamUrl = (team: CupPick[]) =>
    `/?${new URLSearchParams({ cp: String(cp), ...Object.fromEntries(team.map((x, i) => [`t${i + 1}`, encodeSide(x.cfg)])) })}#team`;

  return (
    <section className={`cup-card${wanted ? ' cup-stale' : ''}`} ref={box} aria-busy={wanted !== null}>
      <h2>推薦隊伍</h2>
      {teams.map((team, i) => (
        <TeamBlock
          key={i} n={i + 1} team={team} foes={foes} moveById={moveById}
          list={list} onLead={(id) => changeLead(i, id)} onTouch={prepare}
          // 那個分頁是拿一般聯盟的對手來算，有參賽限制的盃不適用
          action={!rules && <a className="share-btn" href={teamUrl(team)}>看這隊的弱點</a>}
        />
      ))}
    </section>
  );
}
