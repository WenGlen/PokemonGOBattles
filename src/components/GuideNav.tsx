'use client';

import { useEffect, useState } from 'react';
import { PRESETS } from '@/lib/cup';
import { activeCup, LEAGUE_PAGES } from '@/lib/guides';

const OWN = { href: '/#team', label: '自己組隊' };
const GUIDES = [
  ...LEAGUE_PAGES.map((l) => ({ href: `/league/${l.slug}`, label: l.name })),
  ...PRESETS.map((c) => ({ href: `/cup/${c.slug}`, label: c.name })),
];

/**
 * 「隊伍」底下的切換列：自己組隊，或看各聯盟、各盃的推薦。
 *
 * @param current 目前這一頁的 href
 */
export default function GuideNav({ current }: { current: string }) {
  // 介紹頁是建置時產生的，哪個盃正在進行要等開啟後照現在的時間算
  const [live, setLive] = useState<string>();
  useEffect(() => {
    const cup = activeCup();
    setLive(cup && `/cup/${cup.slug}`);
  }, []);

  const link = (x: typeof OWN) => (
    <a key={x.href} href={x.href} aria-current={x.href === current ? 'page' : undefined}>
      {x.label}{x.href === live && <small>進行中</small>}
    </a>
  );

  return (
    <nav className="picks" aria-label="隊伍">
      {link(OWN)}
      <span>推薦</span>
      {GUIDES.map(link)}
    </nav>
  );
}
