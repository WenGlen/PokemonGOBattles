/**
 * 看大家在查什麼：`npm run usage`（最近 7 天）、`npm run usage 30`。
 * 讀正式站的統計，要先登入過 wrangler。加 --local 讀本機測試用的資料庫。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const days = Number(args.find((a) => /^\d+$/.test(a)) ?? 7);
const local = args.includes('--local');
const since = new Date(Date.now() + 8 * 3600e3 - (days - 1) * 864e5).toISOString().slice(0, 10);

const out = execFileSync('npx', [
  'wrangler', 'd1', 'execute', 'pokemongobattles', local ? '--local' : '--remote', '--json',
  '--command', `select kind, cp, item, sum(n) as n from usage where day >= '${since}' group by kind, cp, item`,
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const rows = JSON.parse(out)[0].results;

const gm = JSON.parse(readFileSync(new URL('../data/gamemaster.json', import.meta.url), 'utf8'));
const mons = new Map(gm.pokemon.map((p) => [p.id, (p.zh ?? p.name)]));
const LEAGUE = { 0: '', 1500: '超級', 2500: '高級', 10000: '大師' };
const TAB = { pokemon: '寶可夢', types: '屬性', moves: '招式', team: '隊伍', cup: '特別盃', sim: '對戰模擬', box: '箱子' };

/**
 * 印一張排行。查不到名字的不列：可能是亂送的，或已經從資料裡拿掉的。
 * @param title 標題
 * @param kinds 要加總的類別
 * @param nameOf 項目怎麼顯示，回 undefined 就跳過
 */
function top(title, kinds, nameOf) {
  const sum = new Map();
  for (const r of rows) {
    if (!kinds.includes(r.kind)) continue;
    const name = nameOf(r.item);
    if (!name) continue;
    const key = [LEAGUE[r.cp], name].filter(Boolean).join(' ');
    sum.set(key, (sum.get(key) ?? 0) + r.n);
  }
  console.log(`\n${title}`);
  const list = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 15);
  if (!list.length) console.log('  （還沒有資料）');
  list.forEach(([k, n], i) => console.log(`  ${String(i + 1).padStart(2)}. ${k}  ${n}`));
}

const mon = (id) => mons.get(id);
console.log(`${since} 起，最近 ${days} 天${local ? '（本機測試資料）' : ''}`);
top('被選最多的寶可夢（全部分頁）', ['view', 'sim', 'team', 'foe', 'counter'], mon);
top('最常模擬的對戰組合', ['pair'], (x) => {
  const [a, b] = x.split('|').map(mon);
  return a && b && `${a} vs ${b}`;
});
top('特別盃最常遭遇', ['foe'], mon);
top('分頁點擊', ['tab'], (x) => TAB[x]);
top('複製連結', ['share'], (x) => TAB[x]);
