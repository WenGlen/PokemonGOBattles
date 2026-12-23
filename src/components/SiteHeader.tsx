import { CheckIcon } from '@/components/Icon';
import Logo, { type Ball } from '@/components/Logo';
import type { Meta } from '@/lib/app-data';

/**
 * 全站共用的頁首。
 *
 * @param meta 資料還沒載入時不給，更新日期就不顯示
 * @param home 介紹頁用：站名連回首頁，h1 留給那一頁自己的標題
 */
export default function SiteHeader({ ball, meta, home = false }: { ball: Ball; meta?: Meta; home?: boolean }) {
  const okCount = meta?.checks.filter((c) => c.ok).length;
  const logo = <Logo size={36} ball={ball} title="Pokémon GO 對戰表" />;
  return (
    <header className="top">
      {home ? <a href="/" className="logo-link">{logo}</a> : logo}
      <div className="brandtxt">
        {home
          ? <a href="/" className="site-name">Pokémon GO 對戰表</a>
          : <h1 className="site-name">Pokémon GO 對戰表</h1>}
        <p className="tagline">算清楚誰克誰、什麼時候出招</p>
      </div>
      {/* 全過就一個綠勾，沒全過才把數字攤出來——平常沒有人要讀 22/22 */}
      {meta && (
        <span className="meta" title={`資料來自 ${meta.source.repo}，${meta.checks.length} 項檢查`}>
          {meta.gamemasterTimestamp.slice(0, 10)} 更新 ·{' '}
          {okCount === meta.checks.length
            ? <b className="ok" title="驗證通過" aria-label="驗證通過"><CheckIcon size={13} /></b>
            : <b className="bad">驗證 {okCount}/{meta.checks.length}</b>}
        </span>
      )}
    </header>
  );
}
