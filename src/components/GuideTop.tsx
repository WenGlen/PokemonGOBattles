import GuideNav from '@/components/GuideNav';
import Logo, { type Ball } from '@/components/Logo';
import SiteHeader from '@/components/SiteHeader';
import type { Meta } from '@/lib/app-data';
import { LEAGUE_PAGES } from '@/lib/guides';
import { LEAGUES, type LeagueCp } from '@/lib/stats';
import { TABS } from '@/lib/tabs';

/**
 * 介紹頁的上半部，跟主站同一套頁首與選單。推薦歸在「隊伍」底下。
 *
 * @param locked 盃賽的等級是固定的，聯盟按鈕停在那一級不能切；聯盟頁則切到別的聯盟頁
 */
export default function GuideTop({ ball, meta, current, cp, locked = false }: {
  ball: Ball;
  meta: Meta;
  current: string;
  cp: LeagueCp;
  locked?: boolean;
}) {
  return (
    <>
      <div className="wm" aria-hidden="true"><Logo size={520} ball={ball} /></div>
      <SiteHeader ball={ball} meta={meta} home />
      <nav className="navbar" aria-label="分頁">
        <div className="tabs">
          {TABS.map((t) => (
            <a key={t.id} href={`/#${t.id}`} aria-current={t.id === 'team' ? 'true' : undefined}>{t.label}</a>
          ))}
        </div>
        <div className={`leagues${locked ? ' locked' : ''}`}>
          {LEAGUES.map((lg) => {
            const page = LEAGUE_PAGES.find((x) => x.cp === lg.cp);
            return locked || !page
              ? <button key={lg.cp} disabled aria-pressed={lg.cp === cp} title="這個盃的等級是固定的">{lg.short}</button>
              : <a key={lg.cp} href={`/league/${page.slug}`} title={lg.name} aria-current={lg.cp === cp ? 'page' : undefined}>{lg.short}</a>;
          })}
        </div>
      </nav>
      <GuideNav current={current} />
    </>
  );
}
