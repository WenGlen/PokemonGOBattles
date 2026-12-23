import type { Metadata } from 'next';
import CupTeam from '@/components/CupTeam';
import { PokemonIcon, TypeIcon } from '@/components/Icon';
import Logo from '@/components/Logo';
import { beats, MAX_FOES, PRESETS } from '@/lib/cup';
import { CUP_CP, cupReport, twDate } from '@/lib/cup-page';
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
  const { count, field, picks, team, data } = cupReport(cup);
  const foes = field.map((x) => x.p);
  const query = new URLSearchParams({
    cp: String(CUP_CP),
    ...encodeCup({ rules, foes: field.slice(0, MAX_FOES).map((x) => x.cfg) }),
  });

  return (
    <div className="wrap cup-page">
      <div className="wm" aria-hidden="true"><Logo size={520} ball="great" /></div>
      <header className="top">
        <a href="/" className="cup-home"><Logo size={36} ball="great" /><b>Pokémon GO 對戰表</b></a>
      </header>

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

        {team && (
          <section className="cup-card">
            <h2>推薦隊伍</h2>
            <CupTeam team={team} foes={foes} moveById={data.moveById} />
          </section>
        )}

        <a className="cup-cta" href={`/?${query}#cup`}>換成你常遇到的對手，重新推薦</a>

        <section>
          <h2>推薦前 {TOP} 名</h2>
          <p className="cup-label">{count} 隻符合規則，對 {field.length} 隻熱門對手模擬 0、1、2 盾的結果，不是真實玩家勝率</p>
          <div className="tbl-scroll full cup-list">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="num">#</th><th className="num">模擬勝率</th><th className="left">寶可夢</th>
                  <th className="left">招式</th><th className="left">打不贏</th>
                </tr>
              </thead>
              <tbody>
                {picks.slice(0, TOP).map((x, i) => (
                  <tr key={x.p.id}>
                    <td className="num dim">{i + 1}</td>
                    <td className="num"><b>{Math.round(x.rate * 100)}%</b></td>
                    <td className="left nm nowrap">
                      <PokemonIcon icon={x.p.icon} alt="" size={28} shadow={Boolean(x.p.shadow)} />
                      <span>{zhName(x.p)}</span>
                    </td>
                    <td className="left nowrap">
                      <span className="cup-moves">
                        {[x.cfg.fast, ...x.cfg.charged].map((id) => data.moveById.get(id ?? '')).filter((m) => m !== undefined).map((m) => (
                          <span key={m.id} className="cup-mv"><TypeIcon type={m.type} size={12} />{zhName(m)}</span>
                        ))}
                        {x.guessed && <small className="dim">推估</small>}
                      </span>
                    </td>
                    <td className="left nowrap">
                      <span className="cup-moves">
                        {foes.filter((_, j) => !beats(x.vs[j])).map((p) => (
                          <PokemonIcon key={p.id} icon={p.icon} alt={zhName(p)} size={24} shadow={Boolean(p.shadow)} />
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2>這個盃的熱門對手</h2>
          <ul className="cup-field">
            {foes.map((p) => (
              <li key={p.id}><PokemonIcon icon={p.icon} alt="" size={28} shadow={Boolean(p.shadow)} />{zhName(p)}</li>
            ))}
          </ul>
        </section>

        <nav className="cup-more" aria-label="其他盃賽">
          <h2>其他盃賽</h2>
          {PRESETS.filter((c) => c.slug !== cup.slug).map((c) => (
            <a key={c.slug} href={`/cup/${c.slug}`}>{c.name} <small>{twDate(c.from)} 起</small></a>
          ))}
        </nav>
      </main>

      <footer className="brand">
        <div className="brand-txt">
          <span>
            規則出處 <a href="https://pokemongo.com/zh-Hant/news/go-battle-league-daydream-destinations" target="_blank" rel="noreferrer">官網公告</a>
            · 資料源 <a href="https://github.com/pvpoke/pvpoke" target="_blank" rel="noreferrer">pvpoke/pvpoke</a>（MIT）
            · {data.meta.gamemasterTimestamp.slice(0, 10)} 更新
          </span>
        </div>
      </footer>
    </div>
  );
}
