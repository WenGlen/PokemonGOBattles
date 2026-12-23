'use client';

import { useState } from 'react';
import { pokemonIconUrl, typeIconUrl, TYPE_COLOR } from '@/lib/icons';
import { TYPE_ZH } from '@/lib/typeChart';

/**
 * CDN 失敗時換成 raw.githubusercontent 再試一次，兩邊都掛才放棄。
 * @param primary CDN 網址
 * @param fallback 備援網址
 */
function useFallback(primary: string, fallback: string) {
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  // 換圖時要回到第一階段，所以用 key 讓 React 重建這個元件（見呼叫端）
  return {
    src: stage === 0 ? primary : fallback,
    hidden: stage === 2,
    onError: () => setStage((s) => (s === 0 ? 1 : 2)),
  };
}

/**
 * 寶可夢圖示。
 * @param icon 識別碼
 * @param alt 中文名
 * @param size 邊長 px
 * @param shadow 暗影型態：遊戲裡用的是本體的圖，這裡自己加一圈紫光區別
 */
export function PokemonIcon({ icon, alt, size = 28, shadow = false }: {
  icon: string;
  alt: string;
  size?: number;
  shadow?: boolean;
}) {
  const img = useFallback(pokemonIconUrl(icon), pokemonIconUrl(icon, true));
  return (
    <span className={`pic${shadow ? ' shadow' : ''}`} style={{ width: size, height: size }}>
      {!img.hidden && (
        <img src={img.src} alt={alt} width={size} height={size} loading="lazy" decoding="async" onError={img.onError} />
      )}
    </span>
  );
}

/**
 * 屬性圖示。招式沒有自己的美術，遊戲裡就是用屬性圖示表示，所以招式也用這個。
 * @param type 小寫屬性名
 * @param size 邊長 px
 * @param label true 時圖示後面接中文屬性名
 */
export function TypeIcon({ type, size = 16, label = false }: { type: string; size?: number; label?: boolean }) {
  const img = useFallback(typeIconUrl(type), typeIconUrl(type, true));
  const zh = TYPE_ZH[type] ?? type;
  return (
    <span className="tic" title={zh}>
      <span className="tic-dot" style={{ width: size, height: size, background: TYPE_COLOR[type] ?? 'var(--line)' }}>
        {!img.hidden && <img src={img.src} alt="" width={size} height={size} loading="lazy" decoding="async" onError={img.onError} />}
      </span>
      {label && <span>{zh}</span>}
    </span>
  );
}

/**
 * 盾牌（抵抗）與爆炸（被剋）。
 *
 * 用 currentColor，所以顏色跟著格子的克制色走，不用每一段各畫一份。
 * 畫成 path 而不是抓外部圖檔：這是純靜態站，十八格一次要畫幾十個記號，
 * 多幾十個 request 不划算，而且外部圖檔沒辦法跟著 CSS 變數換色。
 *
 * @param size 邊長 px
 */
export function ShieldIcon({ size = 13 }: { size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2.2 20.2 5.4v6.1c0 4.9-3.4 8.9-8.2 10.3C7.2 20.4 3.8 16.4 3.8 11.5V5.4L12 2.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * 打擊（爆炸）。
 *
 * 八芒星，八根芒一樣長（外半徑 11.7），但**十字那四根比斜的四根寬**。
 *
 * 寬窄不是用半徑調的，是用內頂點的**角度**：內頂點擺在離十字芒 33° 的地方
 * （平分的話是 22.5°），十字芒的底就從 45° 張到 66°、斜芒縮到 24°。
 * 半徑式的星形要嘛整顆變胖、要嘛整顆變瘦，沒辦法只胖一個方向。
 *
 * 33° 是量出來的上限：再往上到 36°，斜芒在 11px 細到快不見，
 * 八芒星看起來就變成一個十字了。
 *
 * 為什麼要胖：八根一樣細的時候，在 11–13px 遠看只剩中間一點，
 * 視覺上比實際尺寸小一號——面積都在細芒上，掃過去收不到。
 *
 * @param size 邊長 px
 */
export function BurstIcon({ size = 13 }: { size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 0.3 L14.8 7.6 L20.3 3.7 L16.4 9.2 L23.7 12 L16.4 14.8 L20.3 20.3 L14.8 16.4 L12 23.7 L9.2 16.4 L3.7 20.3 L7.6 14.8 L0.3 12 L7.6 9.2 L3.7 3.7 L9.2 7.6Z"
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * 閃電（能量）。
 * @param size 邊長 px
 */
export function BoltIcon({ size = 12 }: { size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M13.6 1.2 4.3 13.4h6.1l-1.1 9.4 9.4-12.2h-6.2l1.1-9.4Z" fill="currentColor" />
    </svg>
  );
}

/**
 * 打勾（驗證通過）。
 * @param size 邊長 px
 */
export function CheckIcon({ size = 13 }: { size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4.2 12.6 9.4 18 19.8 6.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 鎖鏈（連結）。
 * @param size 邊長 px
 */
export function LinkIcon({ size = 13 }: { size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M10 14a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 3.9l-1.2 1.2M14 10a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 20.1l1.2-1.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 信封（寄信）。
 * @param size 邊長 px
 */
export function MailIcon({ size = 13 }: { size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 5.8h18v12.4H3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M3.8 6.6 12 13.1l8.2-6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 展開／收合的三角箭頭。
 *
 * 用 SVG 不用 ▸ 這種字元：三角形字元只佔 em 框的一小塊，
 * 字級調到跟旁邊的字一樣大，看起來還是小一號。
 *
 * @param open true 時轉成朝下
 * @param size 邊長 px
 */
export function CaretIcon({ open = false, size = 12 }: { open?: boolean; size?: number }) {
  return (
    <svg
      className="mk caret-ico"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={open ? { transform: 'rotate(90deg)' } : undefined}
    >
      <path d="M8.5 3.8 19 12 8.5 20.2Z" fill="currentColor" />
    </svg>
  );
}
