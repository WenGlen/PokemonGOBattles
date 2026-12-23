import type { MetadataRoute } from 'next';
import { PRESETS } from '@/lib/cup';
import { SITE } from '@/lib/site';

export const dynamic = 'force-static';

/** 給搜尋引擎的網頁清單：首頁和每個盃 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE}/` }, ...PRESETS.map((c) => ({ url: `${SITE}/cup/${c.slug}` }))];
}
