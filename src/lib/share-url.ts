import type { AppData, SideConfig } from './app-data';
import { LEAGUES, type LeagueCp } from './stats';

/**
 * 把畫面上的設定寫進網址、從網址讀回來。
 *
 * 格式：`?cp=1500&a=<隻>.<快招>.<大招1>.<大招2>.<護盾>&b=…#sim`
 * 全用資料源的英文 id，中文譯名改了舊連結也不會壞。
 * 放在 ? 後面不放在 # 後面：# 不會送到伺服器，之後想依對位換預覽圖就沒辦法。
 */

/** 第二招大招留空時的佔位。不能真的留空，連續兩個點有些聊天軟體會認錯連結 */
const NONE = '0';

/** 目前網址的參數；建置時沒有 window，當成沒帶 */
function query(): URLSearchParams {
  return new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
}

/** @param key 參數名稱 */
export function readParam(key: string): string | null {
  return query().get(key);
}

/** 網址指定的聯盟，沒帶或亂填就回 null */
export function readCp(): LeagueCp | null {
  const n = Number(readParam('cp'));
  return LEAGUES.find((l) => l.cp === n)?.cp ?? null;
}

/** 一隻的設定壓成一段文字 */
export function encodeSide(c: SideConfig): string {
  return [c.id, c.fast, c.charged[0], c.charged[1] ?? NONE, c.shields].join('.');
}

/**
 * 從網址讀幾隻寶可夢的設定。
 *
 * 資料每天更新，舊連結裡的招式可能已經被拿掉：
 * 還認得的部分照用，認不得的換成推薦，並回報 stale 讓畫面講清楚。
 *
 * @param keys 要讀的參數名稱，例如 ['a', 'b']
 * @param fallback 沒帶參數、或那一隻已經不存在時用誰
 */
export function readSides(
  keys: string[], fallback: string[], data: AppData, cp: LeagueCp
): { sides: SideConfig[]; stale: boolean } {
  let stale = false;
  const sides = keys.map((key, i) => {
    const raw = readParam(key);
    if (!raw) return data.defaultsFor(fallback[i], cp);

    const [id, fast, c1, c2, shields] = raw.split('.');
    const p = data.monById.get(id);
    if (!p) {
      stale = true;
      return data.defaultsFor(fallback[i], cp);
    }

    const cfg = data.defaultsFor(id, cp);
    if (p.fast.includes(fast)) cfg.fast = fast;
    else stale = true;

    // 兩招大招當一組看：只換掉其中一招，可能會跟另一招重複
    if (p.charged.includes(c1) && (c2 === NONE || p.charged.includes(c2))) {
      cfg.charged = [c1, c2 === NONE ? null : c2];
    } else stale = true;

    if (['0', '1', '2'].includes(shields)) cfg.shields = Number(shields);
    else stale = true;
    return cfg;
  });
  return { sides, stale };
}

/**
 * 用目前的設定換掉網址，不留上一頁紀錄。
 * @param tab 分頁 id
 * @param params 要寫進去的參數；不給就清掉
 */
export function writeUrl(tab: string, params: Record<string, string> = {}) {
  const q = new URLSearchParams(params).toString();
  window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}#${tab}`);
}
