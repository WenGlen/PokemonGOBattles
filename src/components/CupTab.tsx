'use client';

import { Fragment, useEffect, useMemo, useState, type UIEvent } from 'react';
import Combo from '@/components/Combo';
import { CaretIcon, PokemonIcon, TypeIcon } from '@/components/Icon';
import MoveNums from '@/components/MoveNums';
import MovePicker from '@/components/MovePicker';
import ShareLink, { StaleNote } from '@/components/ShareLink';
import TypePicker from '@/components/TypePicker';
import { ALL_TYPES } from '@/lib/analysis';
import type { AppData, SideConfig } from '@/lib/app-data';
import {
  baseId, beats, cupDefaults, isCandidate, isEligible, NO_RULES, pickTeam, PRESETS, sameCup, SHIELDS, winsOf, type CupPick, type CupRules,
} from '@/lib/cup';
import { encodeCup, writeUrl } from '@/lib/share-url';
import { LEAGUES, type LeagueCp } from '@/lib/stats';
import { zhName, type MoveData, type PokemonData } from '@/lib/types';
import { track } from '@/lib/usage';
import { MAX_FOES, useCupPicks, useCupStore } from '@/lib/use-cup';

/** 推薦一次接上幾隻 */
const PAGE = 30;

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** 評分對應的勝負：500 是分界，剛好 500 是平手 */
const verdictOf = (r: number) => (r > 500 ? '贏' : r === 500 ? '平' : '輸');

/** 參賽規則：屬性、超級進化、禁用名單 */
function RulesPanel({ data, cp, rules, setRules, count }: {
  data: AppData;
  cp: LeagueCp;
  rules: CupRules;
  setRules: (r: CupRules) => void;
  count: number;
}) {
  const without = (list: string[], t: string) => list.filter((x) => x !== t);
  /** 兩個條件一起生效，但同一種屬性只能在一邊：加進這邊就從另一邊拿掉 */
  const toggle = (t: string) =>
    setRules(rules.types.includes(t)
      ? { ...rules, types: without(rules.types, t) }
      : { ...rules, types: [...rules.types, t], noTypes: without(rules.noTypes, t) });
  const exclude = (t: string) => {
    if (t) setRules({ ...rules, types: without(rules.types, t), noTypes: [...without(rules.noTypes, t), t] });
  };

  /** 暗影跟本體一起禁，所以只列本體；已經禁掉的不用再列 */
  const bannable = useMemo(
    () => data.listFor(cp).filter((p) => !p.shadow && !rules.banned.includes(p.id)),
    [data, cp, rules.banned]
  );
  const clean = !rules.types.length && !rules.noTypes.length && !rules.banned.length && !rules.mega && rules.shadow;

  return (
    <section className="cup-card">
      <div className="blk-head">
        <h3>參賽規則</h3>
        <div className="blk-tools">
          {PRESETS.map((x) => (
            <button key={x.name} aria-pressed={sameCup(rules, x.rules)} title={`套用${x.name}的規則`} onClick={() => setRules({ ...x.rules, shadow: rules.shadow })}>{x.name}</button>
          ))}
          <button disabled={clean} onClick={() => setRules(NO_RULES)}>清除</button>
        </div>
      </div>

      <p className="cup-label">至少包含一種</p>
      <div className="cup-types">
        {ALL_TYPES.map((t) => (
          <button key={t} aria-pressed={rules.types.includes(t)} onClick={() => toggle(t)}>
            <TypeIcon type={t} size={16} label />
          </button>
        ))}
      </div>

      <div className="cup-ban">
        <span className="cup-label">不能有</span>
        <TypePicker value="" onChange={exclude} anyLabel="選屬性" />
        {rules.noTypes.map((t) => (
          <button
            key={t} className="cup-out" title="拿掉這個條件"
            onClick={() => setRules({ ...rules, noTypes: without(rules.noTypes, t) })}
          >
            <TypeIcon type={t} size={16} label /> ×
          </button>
        ))}
      </div>

      <div className="cup-ban">
        <span className="cup-label">禁用</span>
        <div className="cup-pick">
          <Combo list={bannable} value="" onChange={(id) => setRules({ ...rules, banned: [...rules.banned, id] })} />
        </div>
        {rules.banned.map((id) => {
          const p = data.monById.get(id);
          // 資料更新後查不到的那幾隻也要列出來，不然沒有地方可以解除
          const name = p ? zhName(p) : id;
          return (
            <button
              key={id} className="cup-out" title={`解除禁用 ${name}（一般和暗影都算）`}
              onClick={() => setRules({ ...rules, banned: rules.banned.filter((x) => x !== id) })}
            >
              {p && <PokemonIcon key={p.icon} icon={p.icon} alt="" size={20} />}{name} ×
            </button>
          );
        })}
      </div>

      <div className="cup-foot">
        <div className="cup-opts">
          <label title="只影響推薦，遭遇名單裡的暗影照算">
            <input type="checkbox" checked={rules.shadow} onChange={(e) => setRules({ ...rules, shadow: e.target.checked })} />
            包含暗影寶可夢
          </label>
          <label>
            <input type="checkbox" checked={rules.mega} onChange={(e) => setRules({ ...rules, mega: e.target.checked })} />
            可以用超級進化
          </label>
        </div>
        <p className="cup-count" role="status">
          {count
            ? <>符合規則 <b>{count}</b> 隻</>
            : <b className="cup-warn">沒有寶可夢符合規則</b>}
        </p>
      </div>
    </section>
  );
}

/** 遭遇名單的一列，點開可以改招式 */
function FoeRow({ data, p, cfg, ok, guessed, open, onToggle, onChange, onRemove }: {
  data: AppData;
  p: PokemonData;
  cfg: SideConfig;
  /** 符不符合目前的規則 */
  ok: boolean;
  /** 現在這組是推估的招式 */
  guessed: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (c: SideConfig) => void;
  onRemove: () => void;
}) {
  const moves = (ids: (string | null)[]) => ids.map((id) => data.moveById.get(id ?? '')).filter(Boolean) as MoveData[];
  return (
    <li className={ok ? undefined : 'off'}>
      <div className="cup-foe">
        <button className="cup-foe-main" aria-expanded={open} title="改招式" onClick={onToggle}>
          <PokemonIcon key={p.icon} icon={p.icon} alt="" size={34} shadow={Boolean(p.shadow)} />
          <span className="cup-foe-txt">
            <b>{zhName(p)} <CaretIcon open={open} size={11} /></b>
            <span>
              {moves([cfg.fast, ...cfg.charged]).map((m) => (
                <span key={m.id} className="cup-mv"><TypeIcon type={m.type} size={13} />{zhName(m)}</span>
              ))}
            </span>
            {!ok && <small className="cup-warn">不符合規則，未計算</small>}
            {ok && guessed && <small>招式推估</small>}
          </span>
        </button>
        <button className="panel-x" title={`移除${zhName(p)}`} aria-label={`移除${zhName(p)}`} onClick={onRemove}>×</button>
      </div>
      {open && (
        <div className="bx-edit">
          <div className="field">
            <label>快招</label>
            <MovePicker fast moves={moves(p.fast)} value={cfg.fast} onChange={(id) => id && onChange({ ...cfg, fast: id })} />
          </div>
          <div className="field two">
            <label>大招</label>
            <div className="mp-pair">
              {([0, 1] as const).map((slot) => (
                <MovePicker
                  key={slot}
                  allowEmpty={slot === 1}
                  // 另一格已經帶的那招不列，兩格選到同一招沒有意義
                  moves={moves(p.charged.filter((id) => id !== cfg.charged[1 - slot]))}
                  value={cfg.charged[slot]}
                  onChange={(id) => {
                    const next: [string, string | null] = [...cfg.charged];
                    if (slot === 1) next[1] = id;
                    else if (id) next[0] = id;
                    onChange({ ...cfg, charged: next });
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

/** 推薦隊伍：互補的三隻，和各自打得贏誰 */
function TeamCards({ data, team, foes }: { data: AppData; team: CupPick[]; foes: PokemonData[] }) {
  const icons = (list: PokemonData[]) => list.map((p) => (
    <PokemonIcon key={p.id} icon={p.icon} alt={zhName(p)} size={24} shadow={Boolean(p.shadow)} />
  ));
  const hard = foes.filter((_, j) => !team.some((x) => beats(x.vs[j])));
  return (
    <>
      <ul className="cup-team">
        {team.map((x) => {
          const won = foes.filter((_, j) => beats(x.vs[j]));
          return (
            <li key={x.p.id}>
              <PokemonIcon icon={x.p.icon} alt="" size={44} shadow={Boolean(x.p.shadow)} />
              <div className="cup-foe-txt">
                <b>{zhName(x.p)}</b>
                <span>
                  {[x.cfg.fast, ...x.cfg.charged].map((id) => data.moveById.get(id ?? '')).filter((m) => m !== undefined).map((m) => (
                    <span key={m.id} className="cup-mv"><TypeIcon type={m.type} size={12} />{zhName(m)}</span>
                  ))}
                </span>
                {x.guessed && <small>招式推估</small>}
                {won.length > 0 && (
                  <span className="cup-won" title="0、1、2 盾三場贏兩場以上">打得贏 {icons(won)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {hard.length > 0 && <p className="cup-won cup-hard">三隻都不好打 {icons(hard)}</p>}
    </>
  );
}

/** 推薦表 */
function PickTable({ data, picks, foes, rankOf }: {
  data: AppData;
  picks: CupPick[];
  foes: PokemonData[];
  /** 一般聯盟的名次，只在展開時當參考 */
  rankOf: Map<string, number>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [n, setN] = useState(PAGE);
  /** 快捲到底就先接上下一批，不用按按鈕 */
  const more = (e: UIEvent<HTMLDivElement>) => {
    const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
    if (n < picks.length && scrollHeight - scrollTop - clientHeight < 400) setN(n + PAGE);
  };
  const cellClass = (w: number) => (w === 3 ? 'good2' : w >= 2 ? 'good' : w < 1 ? 'bad' : '');

  return (
    <div className="tbl-scroll cup-scroll" onScroll={more}>
      <table className="tbl">
        <thead>
          <tr>
            <th className="num">#</th>
            {/* 放在名字前面：手機上名字一長，後面的欄就被擠出畫面 */}
            <th className="num" title="對名單每一隻各模擬 0、1、2 盾三場，贏的比例；不是真實玩家的勝率">模擬勝率</th>
            <th className="left">寶可夢</th>
            <th className="num" title="所有場次的平均對位評分，滿分 1000，超過 500 是贏">平均評分</th>
            {foes.map((p) => (
              <th key={p.id} className="num" title={`對${zhName(p)}：三種護盾贏幾場`}>
                <PokemonIcon key={p.icon} icon={p.icon} alt={zhName(p)} size={24} shadow={Boolean(p.shadow)} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {picks.slice(0, n).map((x, i) => {
            const on = open === x.p.id;
            const rank = rankOf.get(x.p.id);
            const moves = [x.cfg.fast, ...x.cfg.charged].map((id) => data.moveById.get(id ?? '')).filter(Boolean) as MoveData[];
            return (
              <Fragment key={x.p.id}>
                <tr onClick={() => setOpen(on ? null : x.p.id)} style={{ cursor: 'pointer' }}>
                  <td className="num dim">{i + 1}</td>
                  <td className="num"><b>{pct(x.rate)}</b></td>
                  <td className="left nm nowrap">
                    <PokemonIcon key={x.p.icon} icon={x.p.icon} alt="" size={28} shadow={Boolean(x.p.shadow)} />
                    <span>{zhName(x.p)}</span>
                    <span className="caret"><CaretIcon open={on} size={12} /></span>
                    {x.guessed && <small className="dim" title="pvpoke 沒有這隻的推薦招式，依能量和傷害推估">招式推估</small>}
                  </td>
                  <td className="num dim">{Math.round(x.avg)}</td>
                  {x.vs.map((rs, j) => {
                    const w = winsOf(rs);
                    return (
                      <td
                        key={foes[j].id} className={`num ${cellClass(w)}`}
                        title={rs.map((r, k) => `${SHIELDS[k]} 盾${verdictOf(r)} ${Math.round(r)}`).join('、')}
                      >
                        {w}／3
                      </td>
                    );
                  })}
                </tr>
                {on && (
                  <tr className="detail">
                    <td />
                    <td className="left sm" colSpan={3 + foes.length}>
                      <div className="cup-detail">
                        <div className="mv-line">
                          <span className="mv-label">招式</span>
                          {moves.map((m) => (
                            <span key={m.id} className="mv"><TypeIcon type={m.type} size={12} />{zhName(m)}<MoveNums m={m} ratios={false} /></span>
                          ))}
                        </div>
                        {foes.map((p, j) => (
                          <div key={p.id} className="mv-line">
                            <span className="cup-vs">對 {zhName(p)}</span>
                            {x.vs[j].map((r, k) => (
                              <span key={k} className={`cup-r ${r > 500 ? 'win' : r < 500 ? 'lose' : ''}`}>
                                {SHIELDS[k]} 盾 {verdictOf(r)} {Math.round(r)}
                              </span>
                            ))}
                          </div>
                        ))}
                        {rank && <div className="mv-line dim">一般聯盟第 {rank} 名</div>}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 特別盃。
 *
 * 其他分頁的候選都照一般聯盟的排名取，換到限定屬性的盃就不準了。
 * 這裡不看排名：先照規則篩出誰能參賽，再把每一隻拿去打「你最近常遇到的」那幾隻。
 */
export default function CupTab({ data, cp }: { data: AppData; cp: LeagueCp }) {
  const { rules, foes, setRules, setFoes, shared, keep, leave } = useCupStore(cp);
  const [open, setOpen] = useState<string | null>(null);

  // 設定同步到網址，複製出去就是同一個盃、同一份名單
  useEffect(() => writeUrl('cup', { cp: String(cp), ...encodeCup({ rules, foes }) }), [cp, rules, foes]);

  const rankOf = useMemo(() => new Map(data.rowsFor(cp).map((r, i) => [r.id, i + 1])), [data, cp]);
  const ranked = useMemo(() => new Set(rankOf.keys()), [rankOf]);

  /** 符合規則的全部寶可夢，照一般聯盟排名排（只影響選單順序，不影響推薦） */
  const eligible = useMemo(() => data.listFor(cp).filter((p) => isEligible(p, rules)), [data, cp, rules]);
  /** 會拿去算的候選 */
  const pool = useMemo(() => eligible.filter((p) => isCandidate(p, rules)), [eligible, rules]);

  /** 名單裡還查得到的那幾隻。資料每天更新，學不會的舊招式換回預設 */
  const rows = useMemo(() => foes.flatMap((f) => {
    const p = data.monById.get(f.id);
    if (!p) return [];
    const d = cupDefaults(data, f.id, cp, ranked);
    const valid = p.fast.includes(f.fast) && p.charged.includes(f.charged[0])
      && (f.charged[1] === null || p.charged.includes(f.charged[1]));
    const cfg = valid ? f : d.cfg;
    const same = cfg.fast === d.cfg.fast && cfg.charged.join() === d.cfg.charged.join();
    return [{ p, cfg, valid, ok: isEligible(p, rules), guessed: d.guessed && same }];
  }), [foes, data, cp, ranked, rules]);

  const active = useMemo(() => rows.filter((r) => r.ok).map((r) => r.cfg), [rows]);
  const addable = useMemo(() => {
    const has = new Set(foes.map((f) => f.id));
    return eligible.filter((p) => !has.has(p.id));
  }, [eligible, foes]);

  const { result, progress } = useCupPicks(data, cp, pool, active);

  // 新的一份還在算時先留著上一份，但不符合新規則的馬上拿掉
  const fresh = result?.cp === cp ? result : null;
  const picks = useMemo(() => fresh?.picks.filter((x) => isCandidate(x.p, rules)) ?? [], [fresh, rules]);
  const vsMons = useMemo(() => fresh?.foes.map((f) => data.monById.get(f.id)!) ?? [], [fresh, data]);

  const league = LEAGUES.find((l) => l.cp === cp)!.name;
  const best = picks[0];
  const team = useMemo(() => pickTeam(picks), [picks]);
  /** 連結裡有寶可夢或招式已經不在資料裡 */
  const stale = shared && (rows.length < foes.length || rows.some((r) => !r.valid));

  return (
    <>
      {shared && (
        <div className="cup-card cup-shared" role="status">
          <b>這是連結裡的設定</b>
          <div className="blk-tools">
            <button title="會取代你原本的規則和這個聯盟的名單" onClick={keep}>換成我的</button>
            <button onClick={leave}>看我原本的</button>
          </div>
        </div>
      )}
      {stale && <StaleNote />}

      <RulesPanel data={data} cp={cp} rules={rules} setRules={setRules} count={pool.length} />

      <section className="cup-card">
        <div className="blk-head">
          <h3>最近常遭遇</h3>
          <span className="cup-n">{league} · {rows.length}／{MAX_FOES}</span>
        </div>
        {foes.length < MAX_FOES
          ? (
            <div className="cup-pick">
              <Combo
                list={addable} value=""
                onChange={(id) => {
                  track('foe', id, cp);
                  setFoes([...foes, cupDefaults(data, id, cp, ranked).cfg]);
                }}
              />
            </div>
          )
          : <p className="blk-note">最多放 {MAX_FOES} 隻，要再加請先移除一隻。</p>}
        {rows.length > 0 && (
          <ul className="cup-foes">
            {rows.map(({ p, cfg, ok, guessed }) => (
              <FoeRow
                key={p.id} data={data} p={p} cfg={cfg} ok={ok} guessed={guessed}
                open={open === p.id}
                onToggle={() => setOpen(open === p.id ? null : p.id)}
                onChange={(c) => setFoes(foes.map((f) => (f.id === c.id ? c : f)))}
                onRemove={() => setFoes(foes.filter((f) => f.id !== p.id))}
              />
            ))}
          </ul>
        )}
      </section>

      {active.length > 0 && team && (
        <section className="blk cup-card">
          <div className="blk-head">
            <h3>推薦隊伍</h3>
            <ShareLink from="cup" />
          </div>
          <div className={progress !== null ? 'cup-stale' : undefined}>
            <TeamCards data={data} team={team} foes={vsMons} />
          </div>
        </section>
      )}

      <section className="blk cup-picks" aria-busy={progress !== null}>
        <div className="blk-head">
          <h3>推薦</h3>
          {progress !== null && <span className="cup-n" role="status">計算中 {pct(progress)}</span>}
        </div>

        {!pool.length && <div className="tbl-empty">沒有寶可夢符合規則，請放寬條件</div>}
        {pool.length > 0 && !rows.length && (
          <div className="tbl-empty">先加幾隻常遭遇的寶可夢</div>
        )}
        {pool.length > 0 && rows.length > 0 && !active.length && (
          <div className="tbl-empty">名單裡的寶可夢都不符合規則</div>
        )}

        {active.length > 0 && best && (
          <div className={progress !== null ? 'cup-stale' : undefined}>
            <PickTable
              // 換聯盟或換規則就從頭看，加減對手則留在原地
              key={`${cp}|${JSON.stringify(rules)}`}
              data={data} picks={picks} foes={vsMons} rankOf={rankOf}
            />
          </div>
        )}
      </section>
    </>
  );
}
