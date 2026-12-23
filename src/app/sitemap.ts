import type { MetadataRoute } from 'next';
import { PRESETS } from '@/lib/cup';
import { LEAGUE_PAGES } from '@/lib/guides';
import { SITE } from '@/lib/site';

export const dynamic = 'force-static';

/** 給搜尋引擎的網頁清單：首頁、聯盟和每個盃 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/` },
    ...LEAGUE_PAGES.map((l) => ({ url: `${SITE}/league/${l.slug}` })),
    ...PRESETS.map((c) => ({ url: `${SITE}/cup/${c.slug}` })),
  ];
}
