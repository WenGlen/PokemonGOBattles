'use client';

import { useSyncExternalStore } from 'react';

/** 跟 globals.css 的手機斷點同一個數字，兩邊要一起改 */
const NARROW = '(max-width: 720px)';

function subscribe(cb: () => void): () => void {
  const m = window.matchMedia(NARROW);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}

/** 現在是不是手機寬度。建置時沒有視窗，一律當成不是 */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(NARROW).matches, () => false);
}

/**
 * 打開一個原生彈窗。
 *
 * 捲軸寬度要在鎖捲動之前量：鎖下去捲軸就沒了，那時候量到的是 0。
 * 這個值給 globals.css 的 padding 用，補掉捲軸消失多出來的寬度。
 */
export function openModal(d: HTMLDialogElement): void {
  if (d.open) return;
  const sbw = window.innerWidth - document.documentElement.clientWidth;
  document.documentElement.style.setProperty('--sbw', `${sbw}px`);
  d.showModal();
}
