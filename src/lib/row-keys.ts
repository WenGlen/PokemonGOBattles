import type { KeyboardEvent } from 'react';

/**
 * 讓可以點的表格列也能用鍵盤操作，展開在 <tr> 上。
 *
 * Tab 只停在第一列，進去後用上下鍵換列、Enter 或空白鍵等於點一下——
 * 每一列都停的話，要按幾百次 Tab 才走得出整張表。
 *
 * @param i 這一列在畫面上的順序，從 0 開始
 * @param act 點這一列會做的事
 */
export const rowKeys = (i: number, act: () => void) => ({
  'data-row': true,
  tabIndex: i === 0 ? 0 : -1,
  onClick: act,
  onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => {
    // 焦點在列裡面的按鈕上時，按鍵是給那顆按鈕的
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      act();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 'nextElementSibling' : 'previousElementSibling';
    // 展開的明細也是一列，要跳過
    let row = e.currentTarget[step];
    while (row && !row.hasAttribute('data-row')) row = row[step];
    (row as HTMLElement | null)?.focus();
  },
});
