import type { ReactNode } from 'react';
import Combo from '@/components/Combo';
import CupTeam from '@/components/CupTeam';
import { teamRoles, type CupPick } from '@/lib/cup';
import type { MoveData, PokemonData } from '@/lib/types';

/**
 * 一支推薦隊伍，第一隻可以換。推薦頁和特別盃分頁共用。
 *
 * @param n 第幾隊，從 1 開始
 * @param list 第一隻可以換成誰；資料還沒載入時只有原本那一隻
 * @param onLead 換掉第一隻
 * @param onTouch 碰到搜尋框，趁這時候先載入資料
 * @param action 放在標題右邊的按鈕
 */
export default function TeamBlock({ n, team, foes, moveById, list, onLead, onTouch, action }: {
  n: number;
  team: CupPick[];
  foes: PokemonData[];
  moveById: Map<string, MoveData>;
  list: PokemonData[] | null;
  onLead: (id: string) => void;
  onTouch?: () => void;
  action?: ReactNode;
}) {
  const won = foes.length - teamRoles(team).none.length;
  return (
    <div className="lg-team">
      <div className="lg-team-head">
        <h3>第 {n} 隊<small>打得贏 <b>{won}</b>／{foes.length} 種對手</small></h3>
        {action}
      </div>
      <CupTeam
        team={team} foes={foes} moveById={moveById}
        lead={(
          <div className="lg-lead" onPointerEnter={onTouch} onFocus={onTouch}>
            <Combo list={list ?? [team[0].p]} value={team[0].p.id} onChange={onLead} showPic={false} />
          </div>
        )}
      />
    </div>
  );
}
