import ids from '../../data/link-ids.json';

/**
 * 把網址參數壓成一小段英數字，再還原回一模一樣的參數。
 *
 * 寶可夢和招式換成 data/link-ids.json 裡的編號，全部的編號併成一個大數字，
 * 再用 62 進位（數字＋大小寫字母）寫出來。什麼都沒存在伺服器上，連結自己就是內容。
 *
 * 第一個字是分頁兼版本（見 LAYOUT）。連結發出去就收不回來，所以**已有的格式不能改**：
 * 欄位、順序、下面的選項與上限都算格式。要改就另開一個新字母，舊的留著讀。
 */

export type Params = Record<string, string>;

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = BigInt(DIGITS.length);

/** 寶可夢與招式的編號上限。快到的時候 npm run verify 會擋 */
export const MON_MAX = 3000;
export const MOVE_MAX = 600;
/** 檢查碼。貼漏字或打錯字時認得出來，不會默默打開成別隊 */
const CHECK = BigInt(59);

const MON = new Map(ids.mons.map((id, i) => [id, i]));
/** 0 留給「沒有第二招」 */
const MOVES = ['0', ...ids.moves];
const MOVE = new Map(MOVES.map((id, i) => [id, i]));

/** 裝不進短碼（編號表沒有、選項認不得）。呼叫端會退回長網址 */
class NoCode extends Error {}

/** 依序寫進數字，或依序讀出來 */
interface Io {
  /** 讀的時候忽略 v、回傳讀到的；寫的時候寫入 v 並原樣回傳 */
  num(v: number, size: number): number;
}

/** 固定選項裡的一個，undefined 是沒帶這個參數 */
function choice(io: Io, q: Params, key: string, options: (string | undefined)[]) {
  const v = options[io.num(options.indexOf(q[key]), options.length)];
  if (v !== undefined) q[key] = v;
}

/** 一張表裡的一個 id */
function entry(io: Io, id: string, index: Map<string, number>, list: string[], max: number): string {
  const got = list[io.num(index.get(id) ?? -1, max)];
  if (got === undefined) throw new NoCode();
  return got;
}
const mon = (io: Io, id = '') => entry(io, id, MON, ids.mons, MON_MAX);
const move = (io: Io, id = '') => entry(io, id, MOVE, MOVES, MOVE_MAX);

/** 「隻.快招.大招1.大招2」 */
function build(io: Io, raw = ''): string {
  const [id, ...moves] = raw.split('.');
  return [mon(io, id), move(io, moves[0]), move(io, moves[1]), move(io, moves[2])].join('.');
}

/** build 再加上護盾數 */
function side(io: Io, q: Params, key: string) {
  const raw = q[key] ?? '';
  q[key] = `${build(io, raw)}.${io.num(Number(raw.split('.')[4]), 3)}`;
}

/** 一串東西，先寫有幾個。空的就不帶這個參數 */
function many(io: Io, q: Params, key: string, sep: string, max: number, each: (raw?: string) => string) {
  const list = q[key] ? q[key].split(sep) : [];
  const n = io.num(list.length, max);
  const out = Array.from({ length: n }, (_, i) => each(list[i]));
  if (n) q[key] = out.join(sep);
}

/** 屬性勾選，十八個各佔一個位元 */
function types(io: Io, q: Params, key: string) {
  const list = q[key] ? q[key].split('.') : [];
  if (list.some((t) => !ids.types.includes(t))) throw new NoCode();
  const mask = io.num(list.reduce((m, t) => m | (1 << ids.types.indexOf(t)), 0), 1 << 18);
  const on = ids.types.filter((_, i) => mask & (1 << i));
  if (on.length) q[key] = on.join('.');
}

const cp = (io: Io, q: Params) => choice(io, q, 'cp', ['1500', '2500', '10000']);

/** 各分頁有哪些欄位。讀和寫共用同一份，兩邊不會對不起來 */
const LAYOUT: Record<string, { tab: string; fields: (io: Io, q: Params) => void }> = {
  a: {
    tab: 'sim',
    fields(io, q) {
      cp(io, q);
      side(io, q, 'a');
      side(io, q, 'b');
      choice(io, q, 's', [undefined, 'energy']);
    },
  },
  b: {
    tab: 'team',
    fields(io, q) {
      cp(io, q);
      for (const k of ['t1', 't2', 't3']) side(io, q, k);
      choice(io, q, 'side', ['mine', 'foe']);
      choice(io, q, 'top', ['30', '50', '100']);
      choice(io, q, 'os', ['0', '1', '2']);
    },
  },
  // 通常是空的放後面：尾端的 0 不佔長度
  c: {
    tab: 'cup',
    fields(io, q) {
      cp(io, q);
      many(io, q, 'f', '-', 13, (raw) => build(io, raw));
      types(io, q, 't');
      types(io, q, 'n');
      choice(io, q, 's', [undefined, '0']);
      choice(io, q, 'm', [undefined, '1']);
      many(io, q, 'x', '.', MON_MAX, (raw) => mon(io, raw));
      many(io, q, 'l', '-', 10, (raw = '') => {
        const [i, id] = raw.split('.');
        return `${io.num(Number(i), 10)}.${mon(io, id)}`;
      });
    },
  },
};

/**
 * 參數壓成短碼。
 * @param tab 分頁 id
 * @returns 沒有對應格式、或有東西不在編號表裡，就回 null
 */
export function packLink(tab: string, params: Params): string | null {
  const kind = Object.keys(LAYOUT).find((k) => LAYOUT[k].tab === tab);
  if (!kind) return null;
  const digits: [number, number][] = [];
  const io: Io = {
    num(v, size) {
      if (!Number.isInteger(v) || v < 0 || v >= size) throw new NoCode();
      digits.push([v, size]);
      return v;
    },
  };
  try {
    LAYOUT[kind].fields(io, { ...params });
  } catch (e) {
    if (e instanceof NoCode) return null;
    throw e;
  }
  // 倒著疊，讀的時候才會照順序先拿到第一個
  let n = digits.reduceRight((sum, [v, size]) => sum * BigInt(size) + BigInt(v), BigInt(0));
  n = n * CHECK + (n % CHECK);
  let code = '';
  for (; n > BigInt(0); n /= BASE) code = DIGITS[Number(n % BASE)] + code;
  return kind + code;
}

/** 短碼還原成參數；壞掉的連結回 null */
export function unpackLink(code: string): Params | null {
  const layout = LAYOUT[code[0]];
  // 長度先擋，不然亂塞一大串會算很久
  if (!layout || code.length > 2000 || !/^[0-9A-Za-z]+$/.test(code)) return null;
  let n = BigInt(0);
  for (const c of code.slice(1)) n = n * BASE + BigInt(DIGITS.indexOf(c));
  const check = n % CHECK;
  n /= CHECK;
  if (n % CHECK !== check) return null;

  const q: Params = {};
  const io: Io = {
    num(_, size) {
      const v = Number(n % BigInt(size));
      n /= BigInt(size);
      return v;
    },
  };
  try {
    layout.fields(io, q);
  } catch (e) {
    if (e instanceof NoCode) return null;
    throw e;
  }
  return n === BigInt(0) ? q : null;
}
