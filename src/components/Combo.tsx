'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { scrollOptionIntoList } from '@/lib/scroll-list';
import { PokemonIcon } from '@/components/Icon';
import { zhName, type PokemonData } from '@/lib/types';

/**
 * 可搜尋的寶可夢選單。支援鍵盤上下選、Enter 確認、Esc 關閉。
 * @param list 候選清單（呼叫端已按排名排序）
 * @param value 目前選到的 id
 * @param onChange 選擇後的回呼
 * @param showPic 選到之後在輸入框裡放一張小圖。
 *   旁邊本來就有大圖的地方（設定面板）要關掉，同一隻擺兩次只是佔位置
 * @param placeholder 還沒選時的提示字
 */
export default function Combo({
  list,
  value,
  onChange,
  showPic = true,
  placeholder = '搜尋寶可夢（中文或英文）…',
}: {
  list: PokemonData[];
  value: string;
  onChange: (id: string) => void;
  showPic?: boolean;
  placeholder?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = list.find((p) => p.id === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return list.slice(0, 60);
    // 畫面上只有中文，但英文名仍然可以搜——查國外攻略時打得出英文比較快
    return list
      .filter((p) => zhName(p).includes(q) || p.name.toLowerCase().includes(q) || String(p.dex) === q)
      .slice(0, 60);
  }, [list, query]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    if (!open) return;
    scrollOptionIntoList(listRef.current, active);
  }, [active, open]);

  /**
   * 選好一隻，順手把焦點收掉。
   *
   * 關起來之後這個框就不是搜尋框了（顯示的是選到的名字），
   * 焦點留著的話接下來打的字會跑進看不見的 query，打了沒反應。
   */
  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  }

  return (
    <div className="combo" ref={boxRef}>
      {showPic && selected && !open && (
        <span className="combo-pic">
          <PokemonIcon key={selected.icon} icon={selected.icon} alt={zhName(selected)} size={30} shadow={Boolean(selected.shadow)} />
        </span>
      )}
      <input
        ref={inputRef}
        type="text"
        value={open ? query : selected ? zhName(selected) : ''}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setQuery(''); setActive(0); }}
        onChange={(e) => {
          // 關起來之後進來的字一律不收，而且要**直接把框寫回去**。
          //
          // 中文輸入法在候選還亮著的時候就已經把字填進框裡了（注音打 ㄍㄨˇ，框裡就是「古」），
          // 那段組字要等你點完選單才真正送出，於是接在名字後面變成「古月鳥古」。
          // 這時候 value 算出來的還是同一個名字，props 沒變 React 就不會去動 DOM，
          // 光是不收字沒有用，得自己寫回去。
          if (!open) {
            e.currentTarget.value = selected ? zhName(selected) : '';
            return;
          }
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          // 組字中的按鍵不算數：注音、拼音都是按 Enter 送出候選字，
          // 那個 Enter 會被下面當成「確認選單上那一隻」，選到的是上一輪過濾的結果
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, filtered.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Enter' && filtered[active]) { e.preventDefault(); pick(filtered[active].id); }
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && (
        <ul ref={listRef}>
          {filtered.map((p, i) => (
            <li key={p.id} data-active={i === active} onMouseEnter={() => setActive(i)} onClick={() => pick(p.id)}>
              <PokemonIcon key={p.icon} icon={p.icon} alt="" size={26} shadow={Boolean(p.shadow)} />
              <span className="dex">#{String(p.dex).padStart(3, '0')}</span>
              <span>{zhName(p)}</span>
            </li>
          ))}
          {filtered.length === 0 && <li style={{ color: 'var(--muted)' }}>找不到</li>}
        </ul>
      )}
    </div>
  );
}
