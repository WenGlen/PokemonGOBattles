import { USAGE_MAX, type UsageEvent, type UsageKind } from './usage-kinds';

/** 停手多久就送出（毫秒） */
const IDLE = 5000;

/** 這次開啟已經記過的。同一個人反覆選同一隻只算一次，排行才不會被灌高 */
const seen = new Set<string>();
let queue: UsageEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function flush() {
  clearTimeout(timer);
  while (queue.length) {
    const body = JSON.stringify(queue.splice(0, USAGE_MAX));
    // 離開網頁時一般的 fetch 會被砍掉，sendBeacon 不會。送不出去就算了，不能影響使用
    navigator.sendBeacon?.('/api/usage', body);
  }
}

/**
 * 記一筆匿名使用次數。只在正式建置送，本機開發不送。
 *
 * @param kind 類別
 * @param item 寶可夢 id、分頁 id 等
 * @param cp 聯盟，不分聯盟就不給
 */
export function track(kind: UsageKind, item: string, cp = 0) {
  if (process.env.NODE_ENV !== 'production') return;
  const key = `${kind}.${cp}.${item}`;
  if (seen.has(key)) return;
  seen.add(key);
  queue.push([kind, cp, item]);

  if (!listening) {
    listening = true;
    // 手機切走 App 常常不會觸發 unload，要看 visibilitychange
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    window.addEventListener('pagehide', flush);
  }
  clearTimeout(timer);
  timer = setTimeout(flush, IDLE);
}
