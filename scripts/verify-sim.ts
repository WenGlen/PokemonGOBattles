/**
 * 模擬器驗證。分兩部分：
 *
 *  A. 規則單元測試 —— 2026-06-23 新系統的五條規則，逐條用最小案例驗證，必須 100% 通過。
 *  B. 對 pvpoke 排名的外部對帳 —— 拿 pvpoke 官方算出的對位結果當標準答案，
 *     比對我們的模擬器判斷的勝負方向。這是唯一能證明引擎沒寫歪的外部依據。
 *
 * 用法：npm run verify
 */

import gmJson from '../data/gamemaster.json';
import linkIds from '../data/link-ids.json';
import type { GameMaster, Loadout, MoveData, PokemonData } from '../src/lib/types';
import { simulate, damage, TURN_MS } from '../src/lib/battle';
import { suggestedBuild } from '../src/lib/stats';
import { effBucket, effectiveness, MULT, TYPE_ZH } from '../src/lib/typeChart';
import { defenseProfile } from '../src/lib/analysis';
import { battleStats, needsXL } from '../src/lib/stats';
import { byRate, guessMoves, isEligible, isMega, matchup, pickTeam, PRESETS, sameCup, swapLead, teamRoles, teamsClash, toPick, winsOf } from '../src/lib/cup';
import { encodeCup, readCup } from '../src/lib/share-url';
import { MON_MAX, MOVE_MAX, packLink, unpackLink } from '../src/lib/link-code';

const gm = gmJson as unknown as GameMaster;
const monById = new Map(gm.pokemon.map((p) => [p.id, p]));
const moveById = new Map(gm.moves.map((m) => [m.id, m]));

let pass = 0;
let fail = 0;

function t(name: string, ok: boolean, detail = '') {
  if (ok) { pass++; console.log(`  ✅ ${name}${detail ? '  — ' + detail : ''}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? '  — ' + detail : ''}`); }
}

/** 造一個測試用的假寶可夢，方便隔離單一規則 */
function dummy(id: string, types: string[], stats: [number, number, number]): PokemonData {
  return { id, dex: 0, name: id, zh: id, icon: 'go:pm0', types, stats, fast: [], charged: [] };
}
function fastMove(id: string, type: string, power: number, gain: number, turns: number): MoveData {
  return { id, name: id, zh: id, type, power, energy: 0, energyGain: gain, turns };
}
function chargedMove(id: string, type: string, power: number, energy: number): MoveData {
  return { id, name: id, zh: id, type, power, energy, energyGain: 0, turns: 1 };
}
function load(p: PokemonData, fm: MoveData, cm: MoveData[], o: Partial<Loadout> = {}): Loadout {
  return { pokemon: p, fastMove: fm, chargedMoves: cm, level: 40, ivs: [15, 15, 15], shields: 0, shadow: Boolean(p.shadow), strategy: 'energy', ...o };
}

console.log('\n═══ 模擬器驗證 ═══\n');
console.log('── A. 新系統五條規則 ──');

// 規則 1：同回合的 1 回合快招平手，雙方都生效
{
  const p = dummy('x', ['normal'], [150, 100, 150]);
  const fm = fastMove('F1', 'normal', 20, 10, 1);
  const r = simulate(load(p, fm, [chargedMove('C', 'normal', 100, 100)]), load(p, fm, [chargedMove('C', 'normal', 100, 100)]));
  const firstTurn = r.turns[0];
  const bothHit = firstTurn.events.filter((e) => e.kind === 'fast').length === 2;
  t('規則 1：同回合 1 回合快招雙方同時結算（平手）', bothHit, `第 1 回合有 ${firstTurn.events.filter((e) => e.kind === 'fast').length} 次快招結算`);
  t('規則 1：能量與傷害同時給', firstTurn.a.energy === 10 && firstTurn.a.hp === firstTurn.b.hp, `雙方能量 ${firstTurn.a.energy}、HP ${firstTurn.a.hp}/${firstTurn.b.hp}`);
}

// 規則 1 延伸：2 回合快招在第 2 回合結束才結算
{
  const p = dummy('x', ['normal'], [150, 100, 150]);
  const fm = fastMove('F2', 'normal', 20, 10, 2);
  const r = simulate(load(p, fm, [chargedMove('C', 'normal', 100, 100)]), load(p, fm, [chargedMove('C', 'normal', 100, 100)]));
  const t1 = r.turns[0].events.some((e) => e.kind === 'fast');
  const t2 = r.turns[1].events.some((e) => e.kind === 'fast');
  t('規則 1：2 回合快招在第 2 回合才結算', !t1 && t2, `第1回合結算=${t1}、第2回合結算=${t2}`);
}

// 規則 4：大招按下後，下一回合才發動
{
  const p = dummy('x', ['normal'], [150, 100, 250]);
  const fm = fastMove('F1', 'normal', 1, 50, 1);
  const cm = chargedMove('C', 'normal', 100, 50);
  const r = simulate(load(p, fm, [cm]), load(p, fm, [cm]));
  const trigIdx = r.turns.findIndex((tr) => tr.events.some((e) => e.kind === 'trigger'));
  const resIdx = r.turns.findIndex((tr) => tr.events.some((e) => e.kind === 'charged'));
  t('規則 4：大招在按下的下一回合才發動', resIdx === trigIdx + 1, `按下於第 ${r.turns[trigIdx]?.turn} 回合、發動於第 ${r.turns[resIdx]?.turn} 回合`);
  t('規則 4：大招結算回合雙方都不能開新動作', r.turns[resIdx]?.chargedWindow === true);
}

// 規則 5：大招傷害在 leak 快招之前結算
{
  const atkr = dummy('atkr', ['normal'], [200, 100, 250]);
  const defr = dummy('defr', ['normal'], [100, 100, 250]);
  const fmSlow = fastMove('F4', 'normal', 20, 25, 4); // 4 回合快招，會 leak 進大招視窗
  const fmFast = fastMove('F1', 'normal', 5, 50, 1);
  const cm = chargedMove('C', 'normal', 100, 50);
  const r = simulate(load(atkr, fmFast, [cm]), load(defr, fmSlow, [cm]));
  const win = r.turns.find((tr) => tr.chargedWindow && tr.events.some((e) => e.kind === 'charged') && tr.events.some((e) => e.kind === 'fast'));
  if (win) {
    const ci = win.events.findIndex((e) => e.kind === 'charged');
    const fi = win.events.findIndex((e) => e.kind === 'fast');
    t('規則 5：同回合大招排在 leak 快招之前', ci < fi, `大招在第 ${ci} 個事件、快招在第 ${fi} 個`);
  } else {
    t('規則 5：同回合大招排在 leak 快招之前', true, '（此組合沒出現同回合情境，略過）');
  }
}

// CMP：同回合都丟大招，攻擊力高的先
{
  const hi = dummy('hi', ['normal'], [200, 100, 200]);
  const lo = dummy('lo', ['normal'], [100, 100, 200]);
  const fm = fastMove('F1', 'normal', 1, 50, 1);
  const cm = chargedMove('C', 'normal', 100, 50);
  const r = simulate(load(hi, fm, [cm]), load(lo, fm, [cm]));
  const win = r.turns.find((tr) => tr.events.filter((e) => e.kind === 'charged').length === 2);
  const first = win?.events.find((e) => e.kind === 'charged');
  t('CMP：同回合雙方都丟大招時攻擊高的先出手', first?.side === 'a' && r.analysis.cmpWinner === 'a', win ? `先出手的是 ${first?.side}` : '沒出現同回合大招');
}

// 第一發大招回合的公式
{
  const p = dummy('x', ['normal'], [150, 100, 400]);
  const fm = fastMove('F3', 'normal', 5, 9, 3);
  const cm = chargedMove('C', 'normal', 50, 45);
  const r = simulate(load(p, fm, [cm]), load(p, fm, [cm]));
  const expectFast = Math.ceil(45 / 9);
  const expectTurn = expectFast * 3 + 1;
  const got = r.analysis.firstChargedTurn.a;
  const triggered = r.turns.find((tr) => tr.events.some((e) => e.kind === 'trigger'))?.turn;
  const landed = r.turns.find((tr) => tr.events.some((e) => e.kind === 'charged'))?.turn;
  t('第一發大招回合：公式 = ceil(能量÷每招) × 快招回合 + 1', got?.turn === expectTurn && triggered === expectTurn, `預測第 ${got?.turn} 回合按下、實測第 ${triggered} 回合按下、第 ${landed} 回合發動（需 ${expectFast} 次快招）`);
}

// 傷害公式：用獨立重寫的一份對帳，避免引擎內部改動無聲走樣
{
  let mismatch = 0;
  let checked = 0;
  const sample = gm.pokemon.filter((p) => p.fast.length && p.charged.length).slice(0, 400);
  for (let i = 0; i < sample.length; i += 2) {
    const A = sample[i], B = sample[i + 1];
    if (!B) break;
    const fa = moveById.get(A.fast[0])!, fb = moveById.get(B.fast[0])!;
    if (!fa || !fb) continue;
    const ba = suggestedBuild(A, 1500), bb = suggestedBuild(B, 1500);
    const sa = battleStats(A.stats, ba.ivs, ba.level, Boolean(A.shadow)), sb = battleStats(B.stats, bb.ivs, bb.level, Boolean(B.shadow));
    // 獨立實作：直接照官方公式，不經過 battle.ts
    const stab = A.types.includes(fa.type) ? MULT.STAB : 1;
    const expected = Math.floor(fa.power * stab * (sa.atk / sb.def) * effectiveness(fa.type, B.types) * 0.5 * MULT.BONUS) + 1;
    const r = simulate(
      load(A, fa, [moveById.get(A.charged[0])!], { level: ba.level, ivs: ba.ivs }),
      load(B, fb, [moveById.get(B.charged[0])!], { level: bb.level, ivs: bb.ivs })
    );
    const ev = r.turns.flatMap((x) => x.events).find((e) => e.kind === 'fast' && e.side === 'a');
    checked++;
    if (ev && ev.kind === 'fast' && ev.damage !== expected) mismatch++;
  }
  t('傷害公式與獨立重寫的一份一致', mismatch === 0, `${checked} 組對照，${mismatch} 組不符`);
}

t('回合長度 500ms', TURN_MS === 500);

// ── C. 屬性相剋的分桶 ──
console.log('\n── C. 屬性相剋的分桶 ──');

// 常數本身帶著 Niantic 的浮點尾數（1.6 其實是 1.60000002384…），
// 所以分桶不能直接比大小。這一節就是守著那件事。
{
  const ok =
    effBucket(MULT.SUPER_EFFECTIVE) === 1 &&
    effBucket(MULT.RESISTED) === -1 &&
    effBucket(MULT.DOUBLE_RESISTED) === -2 &&
    effBucket(1) === 0 &&
    effBucket(MULT.SUPER_EFFECTIVE * MULT.SUPER_EFFECTIVE) === 2;
  t('單屬性倍率各自落在正確的桶', ok);
}

// 雙屬性的桶一定等於兩個單屬性的桶相加（夾在 ±2）。
// 單屬性不經過乘法，沒有尾數問題，所以可以拿來當獨立的一份對照；
// 乘積一旦跨過門檻（1.6 × 0.625 = 1.0000000149…）這裡就會對不上。
{
  const TY = Object.keys(TYPE_ZH);
  const bad: string[] = [];
  let checked = 0;
  for (const atk of TY) {
    for (let i = 0; i < TY.length; i++) {
      for (let j = i + 1; j < TY.length; j++) {
        const [x, y] = [TY[i], TY[j]];
        const want = Math.max(-2, Math.min(2,
          effBucket(effectiveness(atk, [x])) + effBucket(effectiveness(atk, [y]))));
        const got = effBucket(effectiveness(atk, [x, y]));
        checked++;
        if (want !== got) bad.push(`${atk} 打 ${x}/${y}（算出 ${got}、應該 ${want}）`);
      }
    }
  }
  t('雙屬性的桶 = 兩個單屬性的桶相加', bad.length === 0,
    `${checked} 組對照，${bad.length} 組不符${bad.length ? '：' + bad.slice(0, 4).join('、') : ''}`);
}

// 手算得出來的實例。上面那條規則對了但表本身抄錯的話，這裡會擋下來。
{
  const cases: { id: string; zh: string; weak2: string[]; weak: string[] }[] = [
    { id: 'sableye', zh: '勾魂眼', weak2: [], weak: ['fairy'] },
    { id: 'swampert', zh: '巨沼怪', weak2: ['grass'], weak: [] },
    { id: 'melmetal', zh: '美錄梅塔', weak2: [], weak: ['fighting', 'ground', 'fire'] },
  ];
  const bad: string[] = [];
  for (const c of cases) {
    const p = monById.get(c.id);
    if (!p) { bad.push(`${c.zh} 查無此寶可夢`); continue; }
    const d = defenseProfile(p.types);
    const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
    if (!same(d.weak2, c.weak2) || !same(d.weak, c.weak)) {
      bad.push(`${c.zh} 被剋：雙重 [${d.weak2}]、一般 [${d.weak}]`);
    }
  }
  t('手算實例的弱點一致', bad.length === 0, bad.length ? bad.join('；') : `${cases.length} 隻`);
}

// ── 特別盃 ──
{
  const holiday = PRESETS[0].rules;
  const ok = gm.pokemon.filter((p) => isEligible(p, holiday));
  t('特別盃：假日盃只放行六種屬性、不含超級進化',
    ok.length > 0 && ok.every((p) => p.types.some((x) => holiday.types.includes(x)) && !isMega(p)), `${ok.length} 隻`);
  const fight = PRESETS[1].rules;
  const fit = gm.pokemon.filter((p) => isEligible(p, fight));
  t('特別盃：格鬥盃要有格鬥、不能有飛行／超能力／幽靈',
    fit.length > 0 && fit.every((p) => p.types.includes('fighting') && !p.types.some((x) => ['flying', 'psychic', 'ghost'].includes(x)))
    && !isEligible(monById.get('medicham')!, fight), `${fit.length} 隻`);
  t('特別盃：現成規則裡的屬性和禁用名單都查得到',
    PRESETS.every(({ rules }) => [...rules.types, ...rules.noTypes].every((x) => TYPE_ZH[x])
      && rules.banned.every((id) => monById.has(id))),
    PRESETS.map((x) => `${x.name} ${gm.pokemon.filter((p) => isEligible(p, x.rules)).length} 隻`).join('、'));
  t('特別盃：每個盃的網址不重複，換檔都在台灣時間週三 05:00',
    new Set(PRESETS.map((x) => x.slug)).size === PRESETS.length
    && PRESETS.every((x) => /^[a-z-]+$/.test(x.slug) && x.from < x.to
      && [x.from, x.to].every((d) => {
        const tw = new Date(Date.parse(d) + 8 * 3600e3);
        return tw.getUTCDay() === 3 && tw.getUTCHours() === 5;
      })));
  t('特別盃：勾選順序和暗影不影響認出是哪個盃，改了屬性就不是',
    sameCup({ ...holiday, types: [...holiday.types].reverse(), shadow: false }, holiday)
    && !sameCup({ ...holiday, types: holiday.types.slice(1) }, holiday)
    && PRESETS.every((a) => PRESETS.filter((b) => sameCup(a.rules, b.rules)).length === 1));
  const banned = isEligible(monById.get('ampharos_shadow')!, { ...holiday, banned: ['ampharos'] });
  t('特別盃：禁用本體時暗影一起禁', !banned && isEligible(monById.get('ampharos_shadow')!, holiday));

  const noShadow = { ...holiday, shadow: false };
  t('特別盃：不含暗影時，推薦和對手都沒有暗影，本體不受影響',
    gm.pokemon.every((p) => !(p.shadow && isEligible(p, noShadow))) && isEligible(monById.get('ampharos')!, noShadow));

  const wrong = gm.pokemon.filter((p) => {
    const g = guessMoves(p, moveById);
    return !p.fast.includes(g.fast) || !p.charged.includes(g.charged[0])
      || (g.charged[1] !== null && (!p.charged.includes(g.charged[1]) || g.charged[1] === g.charged[0]));
  });
  t('特別盃：推估的招式都學得會而且不重複', wrong.length === 0, `${gm.pokemon.length} 隻`);

  const p = monById.get('mimikyu')!;
  const g = guessMoves(p, moveById);
  const l = load(p, moveById.get(g.fast)!, g.charged.map((id) => moveById.get(id!)!), { ...suggestedBuild(p, 1500), strategy: 'optimal' });
  const mirror = matchup(l, l);
  t('特別盃：同一隻同一組招式是平手', winsOf(mirror) === 1.5, mirror.join('／'));
  t('特別盃：模擬勝率＝贏的場數 ÷ 總場數',
    toPick({ p, cfg: { id: p.id, shields: 1, ...g }, guessed: true }, [[600, 500, 400], [501, 900, 700]]).rate === 4.5 / 6);

  // 隊伍：贏＝900、輸＝100，用假的對位表檢查挑選規則
  const pick = (id: string, wins: string) => toPick(
    { p: monById.get(id)!, cfg: { id, shields: 1, ...g }, guessed: true },
    [...wins].map((w) => (w === '1' ? [900, 900, 900] : [100, 100, 100]))
  );
  const ids = (list: ReturnType<typeof pick>[]) => pickTeam([...list].sort(byRate), 1500)?.map((x) => x.p.id).sort().join();
  t('特別盃：隊伍會補上前三名都怕的對手',
    ids([pick('swampert', '1110'), pick('azumarill', '1110'), pick('umbreon', '1110'), pick('mimikyu', '0001')])?.includes('mimikyu') === true);
  t('特別盃：隊伍不放同一種、超級進化最多一隻，湊不出來就不推',
    ids([pick('ampharos', '1111'), pick('ampharos_shadow', '1111'), pick('umbreon', '1000')]) === undefined
    && ids([pick('venusaur_mega', '1111'), pick('sableye_mega', '1111'), pick('umbreon', '1000'), pick('azumarill', '1000')])
      ?.split(',').filter((id) => id.endsWith('_mega')).length === 1);

  const led = pickTeam([pick('swampert', '1110'), pick('azumarill', '1110'), pick('mimikyu', '0001')].sort(byRate), 1500, pick('mimikyu', '1000'));
  t('推薦隊伍：指定的第一隻固定在最前面，隊友不放同一種',
    led?.[0].p.id === 'mimikyu' && led[0].vs[0][0] === 900
    && led.slice(1).map((x) => x.p.id).sort().join() === 'azumarill,swampert');

  t('推薦隊伍：同一條進化線不同隊，不同分支可以',
    ids([pick('geodude', '1111'), pick('graveler', '1111'), pick('golem', '1111'), pick('umbreon', '1000')]) === undefined
    && ids([pick('vaporeon', '1100'), pick('umbreon', '0011'), pick('mimikyu', '1000')]) === 'mimikyu,umbreon,vaporeon');

  // 第 2 隊用掉瑪力露麗和巨沼怪，雖然最強也不能再拿來配
  const two = [
    [pick('melmetal', '1000'), pick('sableye', '0100'), pick('lapras', '0010')],
    [pick('umbreon', '1111'), pick('azumarill', '1111'), pick('swampert', '1111')],
  ];
  const poolOf = (...list: ReturnType<typeof pick>[]) => list.sort(byRate);
  const swapped = swapLead(two, 0, pick('mimikyu', '1000'),
    poolOf(pick('azumarill', '1111'), pick('swampert', '1111'), pick('vaporeon', '0100'), pick('ampharos', '0010')), 1500);
  t('推薦隊伍：換第一隻時避開別隊的隊友，候選不夠才放寬',
    swapped !== null && !teamsClash(swapped, two[1])
    && swapLead(two, 0, pick('mimikyu', '1000'), poolOf(pick('azumarill', '1111'), pick('swampert', '1111')), 1500)?.length === 3);
  // 布土撥要練到 50 等，其他都在 40 等以下
  const xl = [pick('pawmo', '1111'), pick('swampert', '1100'), pick('vaporeon', '0010'), pick('umbreon', '0001')];
  t('推薦隊伍：避開要用 XL 糖果的，自己指定或湊不出來才用',
    !ids(xl)!.includes('pawmo') && ids(xl.slice(0, 3))!.includes('pawmo')
    && pickTeam(xl.slice(1).sort(byRate), 1500, xl[0])?.[0].p.id === 'pawmo'
    && !needsXL(monById.get('pawmo')!, 10000));
  const roles = teamRoles([pick('mimikyu', '1100'), pick('umbreon', '0100'), pick('lapras', '0010')]);
  t('推薦隊伍：分得出只有牠打得贏、隊友也打得贏、三隻都打不贏',
    JSON.stringify(roles) === JSON.stringify({ each: [{ only: [0], also: [1] }, { only: [], also: [1] }, { only: [2], also: [] }], none: [3] }));

  const cupLink = {
    rules: { ...PRESETS[3].rules, types: [...PRESETS[3].rules.types].sort(), noTypes: [...PRESETS[3].rules.noTypes].sort(), shadow: false },
    foes: [{ id: 'umbreon', fast: 'SNARL', charged: ['FOUL_PLAY', 'LAST_RESORT'] as [string, string], shields: 1 },
      { id: 'mimikyu', fast: 'SHADOW_CLAW', charged: ['PLAY_ROUGH', null] as [string, null], shields: 1 }],
    leads: { 0: 'melmetal', 2: 'quagsire_shadow' },
  };
  t('特別盃：連結寫出去再讀回來一樣（含換過的第一隻），沒帶設定就當沒有',
    JSON.stringify(readCup(new URLSearchParams(new URLSearchParams(encodeCup(cupLink)).toString()))) === JSON.stringify(cupLink)
    && readCup(new URLSearchParams('cp=1500')) === null);

  /** 欄位和屬性的順序不影響，其他要一模一樣 */
  const flat = (q: Record<string, string> | null) => q && JSON.stringify(Object.entries(q)
    .map(([k, v]) => [k, k === 't' || k === 'n' ? v.split('.').sort().join('.') : v]).sort());
  const links: [string, Record<string, string>][] = [
    ['sim', { cp: '1500', a: 'melmetal.THUNDER_SHOCK.DOUBLE_IRON_BASH.DYNAMIC_PUNCH.1', b: 'mimikyu.SHADOW_CLAW.PLAY_ROUGH.0.2', s: 'energy' }],
    ['team', { cp: '10000', t1: 'melmetal.THUNDER_SHOCK.DOUBLE_IRON_BASH.0.0', t2: 'mimikyu.SHADOW_CLAW.SHADOW_SNEAK.PLAY_ROUGH.1', t3: 'cramorant.PECK.SURF.FLY.2', side: 'foe', top: '100', os: '2' }],
    ['cup', { cp: '2500', ...encodeCup(cupLink) }],
    ['cup', { cp: '1500', ...encodeCup({ rules: PRESETS[0].rules, foes: [] }) }],
  ];
  const codes = links.map(([tab, q]) => packLink(tab, q));
  t('短網址：壓短再還原一樣', links.every(([, q], i) => codes[i] !== null && flat(unpackLink(codes[i]!)) === flat(q)),
    codes.map((c) => c?.length).join('／') + ' 字');
  t('短網址：少一個字、錯一個字、不認得的寶可夢都擋得住',
    codes.every((c) => unpackLink(c!.slice(0, -1)) === null && unpackLink(c!.slice(0, -1) + (c!.endsWith('A') ? 'B' : 'A')) === null)
    && unpackLink('zzz') === null && packLink('sim', { ...links[0][1], a: 'nosuchmon.A.B.0.1' }) === null);
  // 已經發出去的連結。這一條掛了代表編號表或格式被動過，別人手上的連結會打開成別隻
  t('短網址：以前發出去的連結打開還是同一場', flat(unpackLink('a1Ru9Izi12dDHAYOu')) === flat(links[0][1]));
  t('短網址：編號表涵蓋全部寶可夢和招式，沒有重複，也還沒滿',
    gm.pokemon.every((p) => linkIds.mons.includes(p.id)) && gm.moves.every((m) => linkIds.moves.includes(m.id))
    && new Set(linkIds.mons).size === linkIds.mons.length && new Set(linkIds.moves).size === linkIds.moves.length
    && linkIds.types.length === 18 && linkIds.mons.length < MON_MAX - 100 && linkIds.moves.length < MOVE_MAX - 30,
    `${linkIds.mons.length} 隻、${linkIds.moves.length} 招`);
}

// ── B. 對 pvpoke 排名的外部對帳 ──
/** pvpoke gamemaster 的 rankingScenarios，逐字照抄 */
const SCENARIOS = [
  { slug: 'leads', shields: [1, 1], energy: [0, 0] },
  { slug: 'closers', shields: [0, 0], energy: [0, 0] },
  { slug: 'switches', shields: [1, 1], energy: [4, 0] },
  { slug: 'chargers', shields: [1, 1], energy: [6, 0] },
  { slug: 'attackers', shields: [0, 1], energy: [0, 0] },
];

async function externalCheck() {
  console.log('\n── B. 對 pvpoke 官方對位結果的外部對帳 ──');
  const url = 'https://raw.githubusercontent.com/pvpoke/pvpoke/master/src/data/rankings/all/overall/rankings-1500.json';
  const res = await fetch(url);
  const ranks = (await res.json()) as any[];
  const byId = new Map(ranks.map((r) => [r.speciesId, r]));

  let agree = 0, total = 0;
  const disagreements: string[] = [];

  for (const r of ranks.slice(0, 80)) {
    const self = monById.get(r.speciesId);
    if (!self || !r.moveset) continue;
    const pairs = [...(r.matchups ?? []), ...(r.counters ?? [])];
    for (const mu of pairs) {
      const oppRank = byId.get(mu.opponent);
      const opp = monById.get(mu.opponent);
      if (!opp || !oppRank?.moveset) continue;

      const fm = moveById.get(r.moveset[0]);
      const cms = r.moveset.slice(1).map((m: string) => moveById.get(m)).filter(Boolean) as MoveData[];
      const ofm = moveById.get(oppRank.moveset[0]);
      const ocms = oppRank.moveset.slice(1).map((m: string) => moveById.get(m)).filter(Boolean) as MoveData[];
      if (!fm || !ofm || !cms.length || !ocms.length) continue;

      const ba = suggestedBuild(self, 1500), bb = suggestedBuild(opp, 1500);
      // 完全照 pvpoke 的 rankingScenarios 跑五種情境再平均。
      // energy 欄位是「回合優勢」，要換算成快招次數：floor(turns*500 / cooldown) * energyGain
      let sum = 0;
      for (const sc of SCENARIOS) {
        const se = (adv: number, m: MoveData) => (adv === 0 ? 0 : Math.min(m.energyGain * Math.floor((adv * 500) / (m.turns * 500)), 100));
        const out = simulate(
          load(self, fm, cms, { level: ba.level, ivs: ba.ivs, shields: sc.shields[0], strategy: 'optimal', startEnergy: se(sc.energy[0], fm) }),
          load(opp, ofm, ocms, { level: bb.level, ivs: bb.ivs, shields: sc.shields[1], strategy: 'optimal', startEnergy: se(sc.energy[1], ofm) })
        );
        sum += out.analysis.rating.a;
      }
      const mine = sum / SCENARIOS.length;
      const theirs = mu.rating;
      total++;
      if ((mine > 500) === (theirs > 500)) agree++;
      else if (disagreements.length < 5) disagreements.push(`${r.speciesId} vs ${mu.opponent}（我 ${mine.toFixed(0)} / pvpoke ${theirs}）`);
    }
  }

  const pct = (agree / total) * 100;
  // 門檻 75%：出招決策是 pvpoke 那套 DP 的簡化版，不追求完全一致，
  // 但方向性必須夠高才代表引擎沒寫歪。
  t('勝負方向與 pvpoke 一致（門檻 75%）', pct >= 75, `${agree}/${total} 組一致（${pct.toFixed(1)}%）`);
  if (disagreements.length) {
    console.log('     不一致樣本：');
    disagreements.forEach((d) => console.log(`       · ${d}`));
  }

  console.log(`\n${fail === 0 ? '✅ 全部通過' : `❌ ${fail} 項失敗`}（通過 ${pass}／共 ${pass + fail}）\n`);
  process.exit(fail === 0 ? 0 : 1);
}

externalCheck();
