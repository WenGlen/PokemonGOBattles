import type { ReactNode } from 'react';
import { PokemonIcon, TypeIcon } from '@/components/Icon';
import { teamRoles, type CupPick } from '@/lib/cup';
import { zhName, type MoveData, type PokemonData } from '@/lib/types';

/**
 * 推薦隊伍：互補的三隻，和各自打得贏誰。
 * 「只有牠」是隊友都打不贏的，也就是牠被選進來的理由。
 *
 * @param lead 放在第一隻名字的位置，用來換掉牠
 */
export default function CupTeam({ team, foes, moveById, lead }: {
  team: CupPick[];
  foes: PokemonData[];
  moveById: Map<string, MoveData>;
  lead?: ReactNode;
}) {
  const { each, none } = teamRoles(team);
  const icons = (list: number[]) => list.map((j) => foes[j]).map((p) => (
    <PokemonIcon key={p.id} icon={p.icon} alt={zhName(p)} size={24} shadow={Boolean(p.shadow)} />
  ));
  return (
    <>
      <ul className="cup-team">
        {team.map((x, i) => {
          const types = x.p.types.map((t) => <TypeIcon key={t} type={t} size={15} />);
          const { only, also } = each[i];
          return (
            <li key={x.p.id}>
              <PokemonIcon icon={x.p.icon} alt="" size={44} shadow={Boolean(x.p.shadow)} />
              <div className="cup-foe-txt">
                {lead && i === 0
                  ? <div className="cup-lead">{lead}{types}</div>
                  : <b>{zhName(x.p)} {types}</b>}
                <span>
                  {[x.cfg.fast, ...x.cfg.charged].map((id) => moveById.get(id ?? '')).filter((m) => m !== undefined).map((m) => (
                    <span key={m.id} className="cup-mv"><TypeIcon type={m.type} size={12} />{zhName(m)}</span>
                  ))}
                </span>
                {x.guessed && <small>招式推估</small>}
                {only.length > 0 && (
                  <span className="cup-won only" title="隊上只有牠打得贏：0、1、2 盾三場贏兩場以上"><b>只有牠</b>{icons(only)}</span>
                )}
                {also.length > 0 && (
                  <span className="cup-won" title="隊友也打得贏：0、1、2 盾三場贏兩場以上"><b>也能打</b>{icons(also)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {none.length > 0 && <p className="cup-won cup-hard">三隻都不好打 {icons(none)}</p>}
    </>
  );
}
