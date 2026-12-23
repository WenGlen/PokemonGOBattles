import type { Metadata, Viewport } from 'next';
import { SITE } from '@/lib/site';
import './globals.css';

const NAME = 'Pokémon GO 對戰表';
// 台灣玩家搜「pokemon go」的比「寶可夢go」多，兩種寫法都要有
const TITLE = 'Pokémon GO 對戰排名與推薦隊伍｜寶可夢GO PVP';
const DESCRIPTION = '寶可夢GO 對戰聯盟的排名、推薦隊伍、屬性相剋表與對戰模擬。超級、高級、大師聯盟與特別盃都能查，照 2026-06-23 新版對戰系統計算。';

/** Cloudflare Web Analytics 的站台代號。本來就會出現在網頁原始碼裡，不是密鑰 */
const CF_BEACON_TOKEN = '9e483875383e4a85b8d31daaef913093';

export const metadata: Metadata = {
  // 預覽圖一定要是完整網址
  metadataBase: new URL(SITE),
  title: TITLE,
  description: DESCRIPTION,
  // 刻意不設 og:url：設成首頁的話，有些平台會把每一條對戰連結都當成首頁
  openGraph: { type: 'website', locale: 'zh_TW', siteName: NAME, title: TITLE, description: DESCRIPTION },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  // Google Search Console 的網站擁有者驗證，拿掉就會失去驗證。會公開在原始碼裡，不是密鑰
  // 每個 Google 帳號一組
  verification: { google: ['puutfk5Y_9R3V-BWf5dItrtEM1IFPg4l1x3eaoHsVIE', 'u8gEZ30kAsnsN5T-4MeF-o-KF6l3aNftErOAw77JXy4'] },
  applicationName: NAME,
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
