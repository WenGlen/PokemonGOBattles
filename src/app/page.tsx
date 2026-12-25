'use client';

import { useEffect, useState } from 'react';
import BoxTab from '@/components/BoxTab';
import ChangelogView from '@/components/Changelog';
import CupTab from '@/components/CupTab';
import Disclaimer from '@/components/Disclaimer';
import Feedback from '@/components/Feedback';
import GuideNav from '@/components/GuideNav';
import Logo, { ballForCp } from '@/components/Logo';
import Simulator from '@/components/Simulator';
import SiteHeader from '@/components/SiteHeader';
import MoveTable from '@/components/MoveTable';
import PokemonTable from '@/components/PokemonTable';
import TeamTable from '@/components/TeamTable';
import TypeTab from '@/components/TypeTab';
import { useAppData } from '@/lib/app-data';
import { useBox } from '@/lib/collection';
import { PRESETS } from '@/lib/cup';
import { LEAGUE_PAGES } from '@/lib/guides';
import { readCp, writeUrl } from '@/lib/share-url';
import { LEAGUES, type LeagueCp } from '@/lib/stats';
import { TABS, type TabId } from '@/lib/tabs';
import { track } from '@/lib/usage';
import type { PokemonData } from '@/lib/types';

/** 沒帶 hash 就開第一個分頁，順序一改就跟著改 */
const FIRST: TabId = TABS[0].id;

/** 網址的 #hash 當分頁狀態，這樣分享連結可以直接開在同一頁 */
function hashTab(): TabId {
  if (typeof window === 'undefined') return FIRST;
  const h = window.location.hash.replace('#', '');
  return TABS.some((t) => t.id === h) ? (h as TabId) : FIRST;
}

export default function Page() {
  const data = useAppData();
  const [tab, setTab] = useState<TabId>(FIRST);
  const [cp, setCp] = useState<LeagueCp>(1500);
  const box = useBox();

  // 開啟時讀網址，之後跟著上一頁／下一頁走
  useEffect(() => {
    setTab(hashTab());
    setCp((prev) => readCp() ?? prev);
    const onHash = () => setTab(hashTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function go(id: TabId) {
    track('tab', id);
    setTab(id);
    // 先清掉上一頁的設定，新分頁有要記的自己會寫上去
    writeUrl(id);
  }

  const guides = (
    <span>
      推薦隊伍
      {LEAGUE_PAGES.map((l) => <span key={l.slug}> · <a href={`/league/${l.slug}`}>{l.name}</a></span>)}
      {PRESETS.map((c) => <span key={c.slug}> · <a href={`/cup/${c.slug}`}>{c.name}</a></span>)}
    </span>
  );

  if (!data) {
    // 建置時產生的 HTML 就是這一段，搜尋引擎不跑程式也讀得到標題和各頁連結
    return (
      <div className="wrap">
        <SiteHeader ball={ballForCp(cp)} />
        <div className="loading">載入資料中…</div>
        <footer className="brand"><div className="brand-txt">{guides}<Disclaimer /></div></footer>
      </div>
    );
  }

  const { meta, log } = data;
  /** 箱子裡那幾隻的完整資料，變動日誌要用它標出「打到你頭上」的那幾版 */
  const owned = box.list.map((o) => data.monById.get(o.id)).filter(Boolean) as PokemonData[];
  const showLeague = TABS.find((t) => t.id === tab)?.league ?? false;

  return (
    <div className="wrap">
      {/* 右下角那顆超大淡色站徽。純裝飾，所以放在 wrap 最前面、不佔版位 */}
      <div className="wm" aria-hidden="true"><Logo size={520} ball={ballForCp(cp)} /></div>

      <SiteHeader ball={ballForCp(cp)} meta={meta} />

      <nav className="navbar">
        <div className="tabs">
          {TABS.map((t) => (
            <button key={t.id} aria-pressed={tab === t.id} onClick={() => go(t.id)}>{t.label}</button>
          ))}
        </div>
        {/* 招式表不分聯盟。整排收掉會讓下面的內容往上跳一層，所以留著變暗 */}
        <div className={`leagues${showLeague ? '' : ' off'}`}>
          {LEAGUES.map((lg) => (
            <button
              key={lg.cp}
              disabled={!showLeague}
              title={showLeague ? lg.name : '招式不分聯盟'}
              aria-pressed={cp === lg.cp}
              onClick={() => setCp(lg.cp)}
            >
              {lg.short}
            </button>
          ))}
        </div>
      </nav>

      {tab === 'sim' && <Simulator data={data} cp={cp} />}
      {tab === 'moves' && <MoveTable data={data} />}
      {tab === 'pokemon' && <PokemonTable data={data} cp={cp} box={box} />}
      {tab === 'types' && <TypeTab data={data} cp={cp} box={box} />}
      {tab === 'team' && <><GuideNav current="/#team" /><TeamTable data={data} cp={cp} /></>}
      {tab === 'cup' && <CupTab data={data} cp={cp} />}
      {tab === 'box' && <BoxTab data={data} cp={cp} box={box} />}

      {log && log.entries.length > 0 && <ChangelogView log={log} owned={owned} />}

      <footer className="brand">
        <Logo size={40} />
        <div className="brand-txt">
          <b>Pokémon GO 對戰表</b>
          {guides}
          <Disclaimer />
          <details>
            <summary>關於本站</summary>
            <span>本網站由 Glen Wen 使用 Claude code 開發</span>
            <span>
              資料源 <a href="https://github.com/pvpoke/pvpoke" target="_blank" rel="noreferrer">pvpoke/pvpoke</a>（MIT）
              · 對戰規則照{' '}
              <a href="https://pokemongo.com/news/pvp-updates2026" target="_blank" rel="noreferrer">官方 2026-06-23 公告</a>
            </span>
            <span>出招決策是 pvpoke 搜尋演算法的簡化版</span>
            <span>會匿名統計使用次數，不記錄個人資料</span>
          </details>
        </div>
        <Feedback
          tabLabel={TABS.find((t) => t.id === tab)?.label ?? ''}
          stamp={meta.gamemasterTimestamp.slice(0, 10)}
        />
      </footer>
    </div>
  );
}
