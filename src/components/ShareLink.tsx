'use client';

import { useEffect, useState } from 'react';
import { CheckIcon, LinkIcon } from '@/components/Icon';
import { track } from '@/lib/usage';

/**
 * 複製目前這個畫面的連結。
 *
 * 設定平常就同步在網址列上，所以這裡只要複製網址；
 * 瀏覽器不給寫剪貼簿時，也能請人直接去複製網址列。
 *
 * @param from 在哪個分頁，使用統計用
 */
export default function ShareLink({ from }: { from: 'sim' | 'team' | 'cup' }) {
  const [state, setState] = useState<'idle' | 'done' | 'fail'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), state === 'done' ? 2000 : 5000);
    return () => clearTimeout(t);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setState('done');
      track('share', from);
    } catch {
      setState('fail');
    }
  }

  return (
    <button type="button" className="share-btn" onClick={copy} title="對方打開會看到一樣的設定">
      {state === 'done' ? <CheckIcon size={14} /> : <LinkIcon size={14} />}
      <span aria-live="polite">
        {state === 'done' ? '已複製' : state === 'fail' ? '複製失敗，請複製網址列' : '複製連結'}
      </span>
    </button>
  );
}

/** 舊連結的內容有一部分已經不在資料裡時，講清楚看到的不是原本那組 */
export function StaleNote() {
  return (
    <p className="share-stale" role="status">
      這個連結裡有寶可夢或招式已經變動，找不到的部分換成了推薦設定，結果可能跟分享的人看到的不同。
    </p>
  );
}
