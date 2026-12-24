'use client';

import { Fragment, useMemo, useState } from 'react';
import Combo from '@/components/Combo';
import { PokemonIcon, TypeIcon } from '@/components/Icon';
import MovePicker from '@/components/MovePicker';
import type { AppData } from '@/lib/app-data';
import { clampIv, clampLevel, fitsLeague, parseIvs, type Box, type OwnedMon } from '@/lib/collection';
import { matchup, SHIELDS, winsOf } from '@/lib/cup';
import { rowKeys } from '@/lib/row-keys';
import { battleStats, suggestedBuild, type LeagueCp } from '@/lib/stats';
import { zhName, type MoveData, type PokemonData } from '@/lib/types';
import { track } from '@/lib/usage';
import { ownLoadout, THREAT_POOL, useThreats, type BoxThreat } from '@/lib/use-threats';

/**
 * 一隻的三圍輸入：等級與 IV。
 * @param cpText 要附在後面的 CP。展開那一區不用給——同一列左邊就有一欄 CP，
 *   而且它跟著這裡的輸入即時變，再寫一次只是重複。
 */
function BuildFields({ level, ivs, onLevel, onIvs, cpText }: {
  level: number;
  ivs: [number, number, number];
  onLevel: (n: number) => void;
  onIvs: (v: [number, number, number]) => void;
  cpText?: string;
}) {
  return (
    <>
      <label className="bx-f">
        <span>等級</span>
        <input
          type="number" min={1} max={51} step={0.5} value={level}
          onChange={(e) => onLevel(clampLevel(Number(e.target.value)))}
        />
      </label>
      <label className="bx-f bx-iv">
        <span>IV 攻/防/HP</span>
        <input
          type="text" inputMode="numeric" value={ivs.join('/')} placeholder="15/15/15"
          // 檢定結果直接貼進來就好，斜線、空白、逗號都讀得出來
          onChange={(e) => { const v = parseIvs(e.target.value); if (v) onIvs(v); }}
          onBlur={(e) => { const v = parseIvs(e.target.value); onIvs(v ?? ivs.map(clampIv) as [number, number, number]); }}
        />
      </label>
      {cpText && <span className="bx-cp">{cpText}</span>}
    </>
  );
}

/** 加一隻進箱子 */
function AddForm({ data, cp, box }: { data: AppData; cp: LeagueCp; box: Box }) {
  const list = data.listFor(cp);
  const [id, setId] = useState('');
  const [level, setLevel] = useState(40);
  const [ivs, setIvs] = useState<[number, number, number]>([15, 15, 15]);

  const p = id ? data.monById.get(id) : null;
  const st = p ? battleStats(p.stats, ivs, level, Boolean(p.shadow)) : null;

  function pickMon(next: string) {
    setId(next);
    const mon = data.monById.get(next);
    if (!mon) return;
    // 先帶這個聯盟的建議個體當起點，改成自己的只要動兩個欄位
    const b = suggestedBuild(mon, cp);
    setLevel(b.level);
    setIvs(b.ivs);
  }

  function submit() {
    if (!p) return;
    const d = data.defaultsFor(p.id, cp);
    box.add({ id: p.id, level, ivs, fast: d.fast, charged: d.charged, added: Date.now() });
    setId('');
  }

  return (
    <div className="bx-add">
      <div className="bx-pick">
        <Combo list={list} value={id} onChange={pickMon} />
      </div>
      <BuildFields
        level={level} ivs={ivs} onLevel={setLevel} onIvs={setIvs}
        cpText={st ? `CP ${st.cp}` : ''}
      />
      <button className="bx-go" title="只存在這台裝置" disabled={!p} onClick={submit}>
        {p && box.has(p.id) ? '更新' : '加進箱子'}
      </button>
    </div>
  );
}

/** 箱子裡的一列，展開可以改等級、IV 與招式 */
function BoxRow({ i, o, p, data, cp, box, open, onToggle }: {
  /** 第幾列，從 0 開始 */
  i: number;
  o: OwnedMon;
  p: PokemonData;
  data: AppData;
  cp: LeagueCp;
  box: Box;
  open: boolean;
  onToggle: () => void;
}) {
  const st = battleStats(p.stats, o.ivs, o.level, Boolean(p.shadow));
  const fits = fitsLeague(p, o, cp);
  const moves = [o.fast, ...o.charged].filter(Boolean).map((id) => data.moveById.get(id!)).filter(Boolean) as MoveData[];

  return (
    <>
      <tr className={fits ? undefined : 'quiet'} aria-expanded={open} {...rowKeys(i, onToggle)}>
        <td className="left nm">
          <PokemonIcon key={p.icon} icon={p.icon} alt="" size={28} shadow={Boolean(p.shadow)} />
          <span>{zhName(p)}</span>
          <small className="dim">{open ? '▾' : '▸'}</small>
        </td>
        {/* 等級一律一位小數、IV 的個位數補一個數字寬的空白，欄位才不會一列一個位置 */}
        <td className="num" data-label="Lv">{o.level.toFixed(1)}</td>
        <td className="num" data-label="IV">{o.ivs.map((v) => String(v).padStart(2, '\u2007')).join('/')}</td>
        <td className={`num${fits ? '' : ' bad'}`} data-label="CP">
          {st.cp}
          {!fits && <small className="dim"> 超過</small>}
        </td>
        <td className="num" data-label="攻">{st.atk.toFixed(1)}</td>
        <td className="num" data-label="防">{st.def.toFixed(1)}</td>
        <td className="num" data-label="HP">{st.hp}</td>
        <td className="left sm mvs">
          {moves.map((m) => (
            <span key={m.id} className="mv"><TypeIcon type={m.type} size={12} />{zhName(m)}</span>
          ))}
        </td>
        <td className="num del">
          <button
            className="panel-x"
            aria-label={`從箱子移除${zhName(p)}`}
            title="從箱子移除"
            onClick={(e) => { e.stopPropagation(); box.remove(o.id); }}
          >×</button>
        </td>
      </tr>
      {open && (
        <tr className="detail">
          <td colSpan={9}>
            {/* 整排編輯：等級、IV、快招、兩個大招擠在同一行。
                兩個大招共用一個標籤，省掉「大招 1」「大招 2」兩次字 */}
            <div className="bx-edit">
              <BuildFields
                level={o.level}
                ivs={o.ivs}
                onLevel={(n) => box.update(o.id, { level: n })}
                onIvs={(v) => box.update(o.id, { ivs: v })}
              />
              <div className="field">
                <label>快招</label>
                <MovePicker
                  fast
                  moves={p.fast.map((id) => data.moveById.get(id)).filter(Boolean) as MoveData[]}
                  value={o.fast}
                  onChange={(id) => id && box.update(o.id, { fast: id })}
                />
              </div>
              <div className="field two">
                <label>大招</label>
                <div className="mp-pair">
                  {[0, 1].map((slot) => (
                    <MovePicker
                      key={slot}
                      allowEmpty={slot === 1}
                      moves={p.charged.map((id) => data.moveById.get(id)).filter(Boolean) as MoveData[]}
                      value={o.charged[slot]}
                      onChange={(id) => {
                        const next: [string, string | null] = [...o.charged] as [string, string | null];
                        next[slot] = id;
                        box.update(o.id, { charged: next });
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

type OwnedRow = { o: OwnedMon; p: PokemonData };

/** 對上某一隻時，箱子裡誰能對付：能贏的排前面 */
function Answers({ data, cp, owned, foe }: { data: AppData; cp: LeagueCp; owned: OwnedRow[]; foe: PokemonData }) {
  const rows = useMemo(() => {
    const theirs = data.toLoadout(data.defaultsFor(foe.id, cp), cp, 'optimal');
    if (!theirs) return [];
    return owned
      .flatMap(({ o, p }) => {
        const mine = ownLoadout(data, o, cp);
        if (!mine) return [];
        const runs = matchup(mine, theirs);
        return [{ o, p, runs, wins: winsOf(runs), total: runs.reduce((n, r) => n + r, 0) }];
      })
      .sort((a, b) => b.wins - a.wins || b.total - a.total);
  }, [data, cp, foe, owned]);

  return (
    <>
      <div className="bx-foe">
        <span>對上</span>
        <PokemonIcon key={foe.icon} icon={foe.icon} alt="" size={30} shadow={Boolean(foe.shadow)} />
        <b>{zhName(foe)}</b>
        {foe.types.map((t) => <span key={t} className="chip type"><TypeIcon type={t} size={14} label /></span>)}
      </div>
      <div className="tbl-scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th className="left">我的寶可夢</th>
              {SHIELDS.map((s) => <th key={s} className="num">{s} 盾</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ o, p, runs }) => (
              <tr key={o.id}>
                <td className="left nm">
                  <PokemonIcon key={p.icon} icon={p.icon} alt="" size={28} shadow={Boolean(p.shadow)} />
                  <span>{zhName(p)}</span>
                </td>
                {runs.map((r, i) => (
                  <td key={SHIELDS[i]} className={`num ${r > 500 ? 'good2' : r < 500 ? 'bad' : ''}`} title="對位評分，滿分 1000，超過 500 是贏">
                    {r > 500 ? '贏' : r < 500 ? '輸' : '平'}<small className="dim"> {Math.round(r)}</small>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** 列幾隻最需要擔心的 */
const THREATS = 6;

/** 補充最多點名幾隻，再多格子會塞滿字 */
const NAMED = 2;

/** 結論下面那一句：誰打得贏；都打不贏就說哪一種盾數還有機會 */
function hint({ answers, partial }: BoxThreat): string {
  const more = (n: number) => (n > NAMED ? '等' : '');
  if (answers.length) return answers.slice(0, NAMED).map(zhName).join('、') + more(answers.length);
  if (!partial.length) return '';
  const names = partial.slice(0, NAMED).map((x) => `${zhName(x.p)} ${x.shields.join('、')}\u00a0盾`);
  return `僅${names.join('、')}${more(partial.length)}能贏`;
}

/** 自動找出箱子最不好應付的對手 */
function ThreatCard({ data, cp, owned }: { data: AppData; cp: LeagueCp; owned: OwnedRow[] }) {
  const mons = useMemo(() => owned.map((x) => x.o), [owned]);
  const threats = useThreats(data, cp, mons, THREATS);

  return (
    <section className="bx-card">
      <h3 title={`從前 ${THREAT_POOL} 名裡挑；0、1、2 盾贏兩種以上才算打得贏`}>最需要擔心的對手</h3>
      {threats
        ? (
          <ul className="bx-threats">
            {threats.map((t) => {
              const n = t.answers.length;
              const note = hint(t);
              return (
                <li key={t.p.id}>
                  <PokemonIcon key={t.p.icon} icon={t.p.icon} alt="" size={48} shadow={Boolean(t.p.shadow)} />
                  <b>{zhName(t.p)}</b>
                  <span className="bx-types">{t.p.types.map((x) => <TypeIcon key={x} type={x} size={14} label />)}</span>
                  <span className={n ? 'bx-ok' : 'bx-none'}>{n ? `${n} 隻打得贏` : '沒有能贏的'}</span>
                  {note && <small>{note}</small>}
                </li>
              );
            })}
          </ul>
        )
        : <div className="tbl-empty" role="status">計算中…</div>}
    </section>
  );
}

/** 自己挑一隻對手，看箱子裡誰能對付 */
function PickFoeCard({ data, cp, owned }: { data: AppData; cp: LeagueCp; owned: OwnedRow[] }) {
  const [id, setId] = useState('');
  const foe = data.monById.get(id);

  return (
    <section className="bx-card">
      <h3>自選對手</h3>
      <div className="bx-search">
        <Combo
          list={data.listFor(cp)} value="" placeholder="搜尋對手（中文或英文）…"
          onChange={(next) => { track('counter', next, cp); setId(next); }}
        />
      </div>
      {foe && <Answers data={data} cp={cp} owned={owned} foe={foe} />}
    </section>
  );
}

/**
 * 我的箱子。
 *
 * 其他分頁算的都是「理論上最好的那個個體」，但你手上就是沒有那一隻。
 * 這一頁存你實際擁有的等級、IV 與招式，下面的對策只拿這些去跑。
 * 資料只存在這台裝置（localStorage），不會上傳。
 */
export default function BoxTab({ data, cp, box }: { data: AppData; cp: LeagueCp; box: Box }) {
  const [open, setOpen] = useState<string | null>(null);

  /** 箱子裡還查得到資料的那幾隻；下架的寶可夢會查不到 */
  const rows = useMemo(
    () =>
      box.list
        .map((o) => ({ o, p: data.monById.get(o.id) }))
        .filter((x): x is { o: OwnedMon; p: PokemonData } => Boolean(x.p))
        .sort((a, b) => a.o.added - b.o.added),
    [box.list, data]
  );

  const usable = useMemo(() => rows.filter(({ o, p }) => fitsLeague(p, o, cp)), [rows, cp]);

  return (
    <>
      <div className="tbl-wrap">
        <div className="tbl-bar">
          <AddForm data={data} cp={cp} box={box} />
        </div>

        {box.ready && rows.length === 0 && (
          <div className="tbl-empty">箱子是空的，先加一隻你有的寶可夢</div>
        )}

        {rows.length > 0 && (
          <div className="tbl-scroll">
            <table className="tbl m-rows box">
              <thead>
                <tr>
                  <th className="left">寶可夢</th>
                  <th className="num">等級</th>
                  <th className="num">IV</th>
                  <th className="num">CP</th>
                  <th className="num">攻擊</th>
                  <th className="num">防禦</th>
                  <th className="num">HP</th>
                  <th className="left">招式</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ o, p }, i) => (
                  <Fragment key={o.id}>
                    <BoxRow
                      i={i}
                      o={o} p={p} data={data} cp={cp} box={box}
                      open={open === o.id}
                      onToggle={() => setOpen(open === o.id ? null : o.id)}
                    />
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 換聯盟就從頭來，不要停在上個聯盟查的那一隻 */}
      {usable.length > 0 && (
        <Fragment key={cp}>
          <ThreatCard data={data} cp={cp} owned={usable} />
          <PickFoeCard data={data} cp={cp} owned={usable} />
        </Fragment>
      )}
      {rows.length > 0 && !usable.length && <div className="tbl-empty">箱子裡沒有能進這個聯盟的寶可夢</div>}
    </>
  );
}
