'use client';

import { useEffect, useMemo, useState } from 'react';
import ShareLink, { StaleNote } from '@/components/ShareLink';
import SidePanel from '@/components/SidePanel';
import TimelineView from '@/components/Timeline';
import { simulate } from '@/lib/battle';
import type { AppData, SideConfig } from '@/lib/app-data';
import { encodeSide, readParam, readSides, writeUrl } from '@/lib/share-url';
import { battleStats, type LeagueCp } from '@/lib/stats';
import { zhName } from '@/lib/types';
import { track } from '@/lib/usage';

/** 兩隻對位的逐回合模擬 */
export default function Simulator({ data, cp }: { data: AppData; cp: LeagueCp }) {
  const [strategy, setStrategy] = useState<'optimal' | 'energy'>(
    () => (readParam('s') === 'energy' ? 'energy' : 'optimal')
  );
  // 第一次進來照網址，沒帶就用這個聯盟的前兩名
  const [init] = useState(() =>
    readSides(['a', 'b'], data.listFor(cp).slice(0, 2).map((p) => p.id), data, cp)
  );
  const [a, setA] = useState<SideConfig>(init.sides[0]);
  const [b, setB] = useState<SideConfig>(init.sides[1]);
  const [stale, setStale] = useState(init.stale);

  // 換聯盟時保留選的是誰，重算推薦招式
  const [builtFor, setBuiltFor] = useState(cp);
  if (builtFor !== cp) {
    setBuiltFor(cp);
    setA(data.defaultsFor(a.id, cp));
    setB(data.defaultsFor(b.id, cp));
    setStale(false);
  }

  // 設定一改網址就跟著改，複製網址列、重新整理都是同一場
  useEffect(() => {
    writeUrl('sim', {
      cp: String(cp), a: encodeSide(a), b: encodeSide(b),
      ...(strategy === 'energy' ? { s: strategy } : {}),
    });
  }, [cp, a, b, strategy]);

  /** 哪幾邊是使用者自己選的。預設值和連結帶進來的不算進統計 */
  const [chosen, setChosen] = useState([false, false]);

  function pick(i: 0 | 1, c: SideConfig) {
    if (c.id !== (i === 0 ? a : b).id) {
      track('sim', c.id, cp);
      setChosen((x) => x.map((v, j) => v || j === i));
    }
    (i === 0 ? setA : setB)(c);
  }

  // 兩邊都選好、停下來看結果才算一組，挑選途中經過的不算；不分誰是我方
  const pair = chosen.every(Boolean) ? [a.id, b.id].sort().join('|') : null;
  useEffect(() => {
    if (!pair) return;
    const t = setTimeout(() => track('pair', pair, cp), 3000);
    return () => clearTimeout(t);
  }, [pair, cp]);

  const la = data.toLoadout(a, cp, strategy);
  const lb = data.toLoadout(b, cp, strategy);
  const result = useMemo(() => (la && lb ? simulate(la, lb) : null), [la, lb]);

  return (
    // 收窄並置中：下面的逐回合明細自己會捲，整排撐滿的話整頁就捲不動
    <div className="narrow">
      <div className="leagues sub center">
        {([['optimal', '最佳出招'], ['energy', '能量一滿就丟']] as const).map(([k, label]) => (
          <button key={k} aria-pressed={strategy === k} onClick={() => setStrategy(k)}>{label}</button>
        ))}
      </div>

      {stale && <StaleNote />}

      <div className="sides">
        <SidePanel title="我方" cls="you" cfg={a} set={(c) => pick(0, c)} data={data} cp={cp} />
        <SidePanel title="對手" cls="foe" cfg={b} set={(c) => pick(1, c)} data={data} cp={cp} />
      </div>

      {result && la && lb && (
        <>
          <div className="verdict">
            <span className={`big ${result.winner === 'a' ? 'win' : result.winner === 'b' ? 'lose' : ''}`}>
              {result.winner === 'a' ? '你贏' : result.winner === 'b' ? '你輸' : '平手'}
            </span>
            <span className="sub">
              第 {result.endTurn} 回合結束（{((result.endTurn * 500) / 1000).toFixed(1)} 秒）· 我方剩 {result.analysis.hpLeft.a}／{battleStats(la.pokemon.stats, la.ivs, la.level, la.shadow).hp} HP · 對手剩 {result.analysis.hpLeft.b}／{battleStats(lb.pokemon.stats, lb.ivs, lb.level, lb.shadow).hp} HP
            </span>
            <span className="sub rate">評分 {result.analysis.rating.a}／1000</span>
            <ShareLink from="sim" />
          </div>

          <div className="cards">
            <div className="card">
              <div className="k">我方第一發大招</div>
              <div className="v">
                {result.analysis.firstChargedTurn.a
                  ? <>第 {result.analysis.firstChargedTurn.a.turn} 回合 <small>· {result.analysis.firstChargedTurn.a.fastNeeded} 次快招</small></>
                  : '—'}
              </div>
            </div>
            <div className="card">
              <div className="k">對手第一發大招</div>
              <div className="v">
                {result.analysis.firstChargedTurn.b
                  ? <>第 {result.analysis.firstChargedTurn.b.turn} 回合 <small>· {result.analysis.firstChargedTurn.b.fastNeeded} 次快招</small></>
                  : '—'}
              </div>
            </div>
            <div className="card">
              <div className="k">CMP（同回合誰先出手）</div>
              <div className="v">
                {result.analysis.cmpWinner === 'a' ? '我方搶先' : result.analysis.cmpWinner === 'b' ? '對手搶先' : '同時'}{' '}
                <small>攻擊 {result.analysis.cmpAtk.a.toFixed(1)} vs {result.analysis.cmpAtk.b.toFixed(1)}</small>
              </div>
            </div>
            <div className="card">
              <div className="k">一次快招傷害</div>
              <div className="v">
                {result.analysis.fastDamage.a} <small>vs</small> {result.analysis.fastDamage.b}
              </div>
            </div>
          </div>

          <TimelineView
            result={result}
            names={[zhName(la.pokemon), zhName(lb.pokemon)]}
            mons={[la.pokemon, lb.pokemon]}
          />
        </>
      )}
    </div>
  );
}
