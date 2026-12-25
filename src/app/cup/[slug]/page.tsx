import type { Metadata } from 'next';
import Disclaimer from '@/components/Disclaimer';
import GuideTeams from '@/components/GuideTeams';
import { PokemonIcon } from '@/components/Icon';
import GuideTop from '@/components/GuideTop';
import PickTable from '@/components/PickTable';
import { MAX_FOES, PRESETS } from '@/lib/cup';
import { CUP_CP, cupReport, teamProps, twDate } from '@/lib/cup-page';
import { encodeCup } from '@/lib/share-url';
import { TYPE_ZH } from '@/lib/typeChart';
import { zhName } from '@/lib/types';

/** 推薦列幾隻 */
const TOP = 30;

interface Props { params: Promise<{ slug: string }> }

export const dynamicParams = false;
export const generateStaticParams = () => PRESETS.map(({ slug }) => ({ slug }));

const find = async (params: Props['params']) => {
  const { slug } = await params;
  return PRESETS.find((c) => c.slug === slug)!;
};

const zhTypes = (list: string[]) => list.map((t) => TYPE_ZH[t]).join('、');

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const cup = await find(params);
  const { picks } = cupReport(cup);
  const [y, m] = twDate(cup.from).split('/');
  const title = `${cup.name}推薦寶可夢與隊伍（${y} 年 ${m} 月）｜Pokémon GO 對戰表`;
  const description = `寶可夢 GO 對戰聯盟${cup.name}（${twDate(cup.from)}–${twDate(cup.to)}）推薦：`
    + `${picks.slice(0, 5).map((x) => zhName(x.p)).join('、')}。附推薦隊伍、招式、參賽規則與模擬勝率。`;
  // 這裡一設 openGraph 就會整組蓋掉上層的，全站預覽圖要自己帶上
  const images = [{ url: '/opengraph-image.png', width: 1200, height: 630 }];
  return {
    title, description,
    alternates: { canonical: `/cup/${cup.slug}` },
    openGraph: { type: 'website', locale: 'zh_TW', siteName: 'Pokémon GO 對戰表', title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** 一個盃的介紹頁：時間、規則、推薦隊伍、推薦名單。內容建置時就算好 */
export default async function CupPage({ params }: Props) {
  const cup = await find(params);
  const { rules } = cup;
  const { field, picks, teams, data } = cupReport(cup);
  const foes = field.map((x) => x.p);
  const query = new URLSearchParams({
    cp: String(CUP_CP),
    ...encodeCup({ rules, foes: field.slice(0, MAX_FOES).map((x) => x.cfg) }),
  });

  return (
    <div className="wrap cup-page">
      <GuideTop ball="great" meta={data.meta} current={`/cup/${cup.slug}`} cp={CUP_CP} locked />

      <main>
        <h1>{cup.name}推薦寶可夢</h1>
        <section className="cup-card">
          <dl className="cup-facts">
            <dt>時間</dt><dd>{twDate(cup.from)}–{twDate(cup.to)}（台灣時間 05:00 起）</dd>
            <dt>CP</dt><dd>{CUP_CP.toLocaleString('en-US')} 以下（超級聯盟）</dd>
            <dt>可參賽</dt><dd>{zhTypes(rules.types)}</dd>
            {rules.noTypes.length > 0 && <><dt>不能有</dt><dd>{zhTypes(rules.noTypes)}</dd></>}
            {rules.banned.length > 0 && (
              <><dt>禁用</dt><dd>{rules.banned.map((id) => zhName(data.monById.get(id)!)).join('、')}</dd></>
            )}
            {rules.mega && <><dt>超級進化</dt><dd>可以用</dd></>}
          </dl>
        </section>

        {teams.length > 0 && <GuideTeams cp={CUP_CP} rules={rules} {...teamProps({ field, picks, teams, data })} />}

        <a className="cup-cta" href={`/?${query}#cup`}>換成你常遇到的對手，重新推薦</a>

        <section>
          <h2>推薦前 {TOP} 名</h2>
          <PickTable
            picks={picks.slice(0, TOP)} foes={foes} moveById={data.moveById}
            scoreLabel="模擬勝率" score={(x) => `${Math.round(x.rate * 100)}%`}
          />
        </section>

        <section>
          <h2>這個盃的熱門對手</h2>
          <ul className="cup-field">
            {foes.map((p) => (
              <li key={p.id}><PokemonIcon icon={p.icon} alt="" size={28} shadow={Boolean(p.shadow)} />{zhName(p)}</li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="brand">
        <div className="brand-txt">
          <span>
            規則出處 <a href="https://pokemongo.com/zh-Hant/news/go-battle-league-daydream-destinations" target="_blank" rel="noreferrer">官網公告</a>
            · 資料源 <a href="https://github.com/pvpoke/pvpoke" target="_blank" rel="noreferrer">pvpoke/pvpoke</a>（MIT）
            · {data.meta.gamemasterTimestamp.slice(0, 10)} 更新
          </span>
          <Disclaimer />
        </div>
      </footer>
    </div>
  );
}
