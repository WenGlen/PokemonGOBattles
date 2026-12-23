import type { Metadata, Viewport } from 'next';
import './globals.css';

const TITLE = 'Pokémon GO 對戰表';
const DESCRIPTION = '算清楚誰克誰、什麼時候出招。照 2026-06-23 新版對戰系統做的逐回合模擬器與屬性克制表。';

/** Cloudflare Web Analytics 的站台代號。本來就會出現在網頁原始碼裡，不是密鑰 */
const CF_BEACON_TOKEN = '9e483875383e4a85b8d31daaef913093';

export const metadata: Metadata = {
  // 預覽圖一定要是完整網址，換網域時改這裡
  metadataBase: new URL('https://pokemongobattles.glenwen.workers.dev'),
  title: TITLE,
  description: DESCRIPTION,
  // 刻意不設 og:url：設成首頁的話，有些平台會把每一條對戰連結都當成首頁
  openGraph: { type: 'website', locale: 'zh_TW', siteName: TITLE, title: TITLE, description: DESCRIPTION },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  applicationName: 'Pokémon GO 對戰表',
  authors: [{ name: 'Glen Wen' }],
};

/** 瀏覽器工具列跟著站上的米白底走，手機上開起來不會上面一條白、下面一塊米白 */
export const viewport: Viewport = {
  themeColor: '#efe9db',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>
        {children}
        {/* 只在正式建置放，本機開發的瀏覽不算流量 */}
        {process.env.NODE_ENV === 'production' && (
          <script
            type="module"
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: CF_BEACON_TOKEN })}
          />
        )}
      </body>
    </html>
  );
}
