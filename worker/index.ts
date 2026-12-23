import { USAGE_KINDS, USAGE_MAX, type UsageEvent } from '../src/lib/usage-kinds';

/**
 * 建議回饋（/api/feedback）與匿名使用統計（/api/usage）的收件端點。
 *
 * 這個站是純靜態的（next.config.ts 設了 output: 'export'），部署走 Workers
 * 靜態資產：Cloudflare 先拿路徑去 out/ 裡對，對得到就直接把檔案送出去，
 * 這支程式不會被叫到。只有對不到的路徑才會進來——也就是 /api/ 底下這兩個。
 *
 * 所以加了這支之後站還是靜態站，每一頁的回應速度不受影響，
 * 只有送出回饋、送出使用次數時會真的執行伺服器端程式。
 *
 * 寄信走 Resend，金鑰用 `wrangler secret put RESEND_API_KEY` 放，不進 repo。
 */

/** D1 只用到這幾個方法 */
interface Db {
  prepare(sql: string): { bind(...args: unknown[]): { run(): Promise<unknown> } };
}

/** 這支用得到的綁定。專案沒裝 @cloudflare/workers-types，型別自己宣告就好 */
interface Env {
  /** out/ 那包靜態檔。不是 API 的路徑原樣交還給它，404 處理也還是它負責 */
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** 同一個 IP 的送出頻率上限，設在 wrangler.jsonc 的 ratelimits */
  FEEDBACK_RATE?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  /** 使用統計的資料庫 */
  DB?: Db;
  /** 同一個 IP 送使用統計的頻率上限 */
  USAGE_RATE?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  /** Resend 的 API key（secret） */
  RESEND_API_KEY?: string;
  /** 寄件人，要是 Resend 驗證過的網域；沒有自己的網域就用 onboarding@resend.dev */
  FEEDBACK_FROM?: string;
  /** 收件人，也就是我的信箱 */
  FEEDBACK_TO?: string;
}

/**
 * 各欄位的長度上限。
 *
 * 超過不報錯，直接截掉——回饋的人沒有義務去數字數，
 * 而這些上限存在的理由是擋灌爆，不是擋人。body 那一道是例外：
 * 整包太大就連 JSON 都不解，那不是人打得出來的東西。
 */
const LIMIT = { name: 60, email: 160, message: 4000, meta: 300, body: 16 * 1024 };

/** 寬鬆的信箱格式檢查。只為了擋手滑，不是在驗證信箱存不存在 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** 取字串欄位。前端是自己寫的，但這裡照樣當成任何人都能送的東西看 */
function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max).trim() : '';
}

/** @param status HTTP 狀態；前端只看 body 裡的 ok，狀態碼是給 log 跟工具看的 */
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * 收一則回饋並寄出。
 *
 * 回傳一律是 `{ ok: true }` 或 `{ ok: false, error: '給人看的中文' }`，
 * error 會原樣顯示在彈窗裡，所以不要塞技術細節進去。
 */
async function handleFeedback(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ ok: false, error: '這個網址只收 POST' }, 405);

  // 先擋頻率再讀 body：被灌的時候連解析都不要做
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  if (env.FEEDBACK_RATE) {
    const { success } = await env.FEEDBACK_RATE.limit({ key: ip });
    if (!success) return json({ ok: false, error: '送太快了，等一分鐘再試一次' }, 429);
  }

  const raw = await request.text();
  if (raw.length > LIMIT.body) return json({ ok: false, error: '內容太長了' }, 413);

  let input: Record<string, unknown>;
  try {
    input = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: '資料格式不對' }, 400);
  }

  // 蜜罐。這個欄位在畫面上是藏起來的，真人不可能填到，填了就是自動填表的程式。
  // 回成功而不是回錯：讓它以為送出去了，才不會換個方式再試一遍
  if (str(input.website, 80)) return json({ ok: true });

  const message = str(input.message, LIMIT.message);
  if (!message) return json({ ok: false, error: '請寫一點內容再送出' }, 400);

  const name = str(input.name, LIMIT.name);
  const email = str(input.email, LIMIT.email);
  if (email && !EMAIL_RE.test(email)) return json({ ok: false, error: '信箱格式看起來不對' }, 400);

  const { RESEND_API_KEY: key, FEEDBACK_FROM: from, FEEDBACK_TO: to } = env;
  if (!key || !from || !to) {
    // 設定沒給齊是我的問題，不是使用者的，所以訊息裡給他備案
    console.error('feedback: 缺 RESEND_API_KEY／FEEDBACK_FROM／FEEDBACK_TO');
    return json({ ok: false, error: '伺服器還沒設定好寄信，請改用下面的信箱寄給我' }, 500);
  }

  // 自動帶上的對照資料。回饋最常漏的就是「在哪一頁看到的」，
  // 問一輪再回一輪太慢，不如送出的當下就一起帶走。
  // 不收 IP：這封信會長期躺在信箱裡，留著沒有用得到的時候
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  const text = [
    message,
    '',
    '——',
    `姓名：${name || '（沒填）'}`,
    `信箱：${email || '（沒填）'}`,
    `分頁：${str(input.tab, LIMIT.meta) || '（不明）'}`,
    `資料版本：${str(input.stamp, LIMIT.meta) || '（不明）'}`,
    `地區：${cf?.country ?? '（不明）'}`,
    `瀏覽器：${str(request.headers.get('user-agent'), LIMIT.meta) || '（不明）'}`,
    `時間：${new Date().toISOString()}`,
  ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `[對戰表回饋] ${name || '匿名'}`,
      text,
      // 有留信箱就設成回覆對象，這樣我在信箱裡直接按「回覆」就是回給他
      ...(email ? { reply_to: [email] } : {}),
    }),
  });

  if (!res.ok) {
    console.error('resend 失敗', res.status, await res.text());
    return json({ ok: false, error: '寄信失敗了，請改用下面的信箱寄給我' }, 502);
  }

  // Resend 收下之後會回一個郵件 id。一定要記下來：
  // 「API 回成功」只代表它收了，不代表收件人真的看到——中間還有可能被退件、
  // 被歸到別的分頁、或被收件端丟掉。那時候唯一查得到下落的東西就是這個 id，
  // 拿去 Resend 後台的 Emails 一搜就知道卡在哪一段。
  // 要在儀表板查得到而不是只能即時 tail，wrangler.jsonc 要開 observability
  const sent = (await res.json().catch(() => null)) as { id?: string } | null;
  console.log('resend 已收下', sent?.id ?? '(沒回 id)');
  return json({ ok: true });
}

/** 使用統計整包的長度上限。40 筆對戰組合大約 3KB */
const USAGE_BODY = 6 * 1024;

/** 不分聯盟是 0，其餘是三個聯盟的 CP 上限 */
const USAGE_CP = [0, 1500, 2500, 10000];

/** 寶可夢 id、分頁 id，或兩隻寶可夢的組合 */
const USAGE_ITEM = /^[a-z0-9_]{1,60}(\|[a-z0-9_]{1,60})?$/;

/** 從外面收到的東西是不是一筆合格的紀錄 */
function isUsage(x: unknown): x is UsageEvent {
  return Array.isArray(x) && x.length === 3
    && (USAGE_KINDS as readonly unknown[]).includes(x[0])
    && USAGE_CP.includes(x[1])
    && typeof x[2] === 'string' && USAGE_ITEM.test(x[2])
    && (x[0] === 'pair') === x[2].includes('|');
}

/**
 * 收一批匿名使用次數，加進當天的總數。
 *
 * 只存「哪一天、什麼項目、幾次」。IP 只拿來限制頻率，不寫進資料庫。
 */
async function handleUsage(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return json({ ok: false }, 405);
  // 擋別的網站拿這個端點來灌。擋不住存心偽造的程式，那靠頻率上限
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ ok: false }, 403);
  if (env.USAGE_RATE) {
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
    if (!(await env.USAGE_RATE.limit({ key: ip })).success) return json({ ok: false }, 429);
  }

  const raw = await request.text();
  if (raw.length > USAGE_BODY) return json({ ok: false }, 413);
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return json({ ok: false }, 400);
  }
  if (!Array.isArray(input) || input.length > USAGE_MAX) return json({ ok: false }, 400);

  // 同一批裡重複的只算一次
  const rows = [...new Set(input.filter(isUsage).map((e) => JSON.stringify(e)))].map((s) => JSON.parse(s));
  if (!rows.length) return json({ ok: false }, 400);
  if (!env.DB) return json({ ok: false }, 500);

  // 日期照台灣時間，不然早上八點前的都會算到前一天
  const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  try {
    // 整批當成一個 JSON 參數，一次寫完。where true 是 SQLite 的規定，少了會跟 on conflict 混淆
    await env.DB.prepare(
      `insert into usage (day, kind, cp, item, n)
       select ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), 1
       from json_each(?2) where true
       on conflict (day, kind, cp, item) do update set n = n + 1`
    ).bind(day, JSON.stringify(rows)).run();
  } catch (e) {
    console.error('usage 寫入失敗', e);
    return json({ ok: false }, 500);
  }
  return json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/feedback') return handleFeedback(request, env);
    if (pathname === '/api/usage') return handleUsage(request, env);
    // 其他都不干這支的事，交回靜態資產（含 not_found_handling 的 404 頁）
    return env.ASSETS.fetch(request);
  },
};
