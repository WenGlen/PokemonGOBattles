import type { Metadata } from 'next';
import Disclaimer from '@/components/Disclaimer';
import GuideTeams from '@/components/GuideTeams';
import GuideTop from '@/components/GuideTop';
import PickTable from '@/components/PickTable';
import { teamProps } from '@/lib/cup-page';
import { LEAGUE_PAGES } from '@/lib/guides';
import { leagueReport } from '@/lib/league-page';
import { zhName } from '@/lib/types';

/** 排名列幾隻 */
const TOP = 50;

interface Props { params: Promise<{ slug: string }> }

export const dynamicParams = false;
export const generateStaticParams = () => LEAGUE_PAGES.map(({ slug }) => ({ slug }));

const find = async (params: Props['params']) => {
  const { slug } = await params;
  return LEAGUE_PAGES.find((l) => l.slug === slug)!;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lg = await find(params);
  const { picks, data } = leagueReport(lg.cp);
  // 月份跟著資料走，不跟著建置日期走：資料沒更新就不該寫成新的月份
  const [y, m] = data.meta.gamemasterTimestamp.split('-').map(Number);
  const title = `Pokémon GO ${lg.name}推薦隊伍與排名（${y} 年 ${m} 月）｜寶可夢GO`;
  const description = `寶可夢GO ${lg.name}推薦陣容、前 ${TOP} 名排名與推薦招式：`
    + `${picks.slice(0, 5).map((x) => zhName(x.p)).join('、')}。每隻列出打不贏的對手。`;
  // 這裡一設 openGraph 就會整組蓋掉上層的，全站預覽圖要自己帶上
  const images = [{ url: '/opengraph-image.png', width: 1200, height: 630 }];
  return {
    title, description,
    alternates: { canonical: `/league/${lg.slug}` },
    openGraph: { type: 'website', locale: 'zh_TW', siteName: 'Pokémon GO 對戰表', title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** 一個聯盟的介紹頁：推薦隊伍、排名。內容建置時就算好 */
export default async function LeaguePage({ params }: Props) {
  const lg = await find(params);
  const { field, picks, teams, data } = leagueReport(lg.cp);
  const foes = field.map((x) => x.p);

  return (
    <div className="wrap cup-page">
      <GuideTop ball={lg.ball} meta={data.meta} current={`/league/${lg.slug}`} cp={lg.cp} />

      <main>
        <h1>{lg.name}推薦隊伍與排名</h1>

        <GuideTeams cp={lg.cp} {...teamProps({ field, picks, teams, data })} />

        <section>
          <h2>{lg.name}排名前 {TOP} 名</h2>
          <PickTable
            picks={picks.slice(0, TOP)} foes={foes} moveById={data.moveById}
            scoreLabel="評分" score={(x) => x.score.toFixed(1)}
          />
        </section>

        <a className="cup-cta lg-cta" href={`/?cp=${lg.cp}#box`}>用你自己的寶可夢，找出最需要擔心的對手</a>
      </main>

      <footer className="brand">
        <div className="brand-txt">
          <span>
            排名、評分與推薦招式來自 <a href="https://github.com/pvpoke/pvpoke" target="_blank" rel="noreferrer">pvpoke/pvpoke</a>（MIT）
            · {data.meta.gamemasterTimestamp.slice(0, 10)} 更新
          </span>
          <Disclaimer />
        </div>
      </footer>
    </div>
  );
}
