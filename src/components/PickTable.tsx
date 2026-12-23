import { PokemonIcon, TypeIcon } from '@/components/Icon';
import { beats, type CupPick } from '@/lib/cup';
import { zhName, type MoveData, type PokemonData } from '@/lib/types';

/** 介紹頁的推薦名單：名次、分數、招式、打不贏誰 */
export default function PickTable<T extends CupPick>({ picks, foes, moveById, scoreLabel, score }: {
  picks: T[];
  foes: PokemonData[];
  moveById: Map<string, MoveData>;
  /** 分數那一欄的標題 */
  scoreLabel: string;
  score: (x: T) => string;
}) {
  return (
    <div className="tbl-scroll full cup-list">
      <table className="tbl">
        <thead>
          <tr>
            <th className="num">#</th><th className="num">{scoreLabel}</th><th className="left">寶可夢</th>
            <th className="left">招式</th><th className="left">打不贏</th>
          </tr>
        </thead>
        <tbody>
          {picks.map((x, i) => (
            <tr key={x.p.id}>
              <td className="num dim pk-no">{i + 1}</td>
              <td className="num pk-score" data-label={scoreLabel}><b>{score(x)}</b></td>
              <td className="left nm pk-name">
                <PokemonIcon icon={x.p.icon} alt="" size={28} shadow={Boolean(x.p.shadow)} />
                <span>{zhName(x.p)}</span>
                <span className="cup-tys">{x.p.types.map((t) => <TypeIcon key={t} type={t} size={16} />)}</span>
              </td>
              <td className="left pk-moves">
                <span className="cup-moves">
                  {[x.cfg.fast, ...x.cfg.charged].map((id) => moveById.get(id ?? '')).filter((m) => m !== undefined).map((m) => (
                    <span key={m.id} className="cup-mv"><TypeIcon type={m.type} size={12} />{zhName(m)}</span>
                  ))}
                  {x.guessed && <small className="dim">推估</small>}
                </span>
              </td>
              <td className="left pk-lose">
                <span className="cup-moves">
                  {/* 自己打自己一定是平手，列出來只會讓人看不懂 */}
                  {foes.filter((p, j) => p.id !== x.p.id && !beats(x.vs[j])).map((p) => (
                    <PokemonIcon key={p.id} icon={p.icon} alt={zhName(p)} size={24} shadow={Boolean(p.shadow)} />
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
