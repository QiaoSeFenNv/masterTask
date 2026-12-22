const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const env = require('../game/js/env.js');
const draw = require('../game/js/draw.js');
const layout = require('../game/js/layout.js');
const animation = require('../game/js/animation.js');
const cardLevel = require('../game/js/card-level.js');
const parallaxCard = require('../game/js/parallax-card.js');
const roles = require('../game/data/roles.js').roles;

const ROOT = path.resolve(__dirname, '..');

function makeCanvasSetup() {
  const ops = [];
  const stack = [];
  let shadowBlurWrites = 0;
  const win = () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2, safeArea: { top: 44, bottom: 778 } });
  env.setWx({ getWindowInfo: win, getSystemInfoSync: win });
  const target = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    strokeStyle: '#000',
    fillStyle: '#000',
    save() { stack.push(this.globalAlpha); },
    restore() { this.globalAlpha = stack.pop() ?? 1; },
    measureText: s => ({ width: String(s).length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillText: (...args) => ops.push(['text', ...args]),
    drawImage: (...args) => ops.push(['image', ...args]),
    stroke: () => ops.push(['stroke']),
    fill: () => ops.push(['fill']),
  };
  const ctx = new Proxy(target, {
    get(o, k) { return k in o ? o[k] : () => {}; },
    set(o, k, v) {
      if (k === 'shadowBlur' && Number(v) > 0) shadowBlurWrites++;
      o[k] = v;
      return true;
    },
  });
  draw.init({ width: 750, height: 1624, getContext: () => ctx });
  return { vp: env.viewport(), ops, getShadowBlurWrites: () => shadowBlurWrites };
}

test('Server pure quota, holiday calendar expansion, consumption order (base->ad->holiday), and roleLevel', async () => {
  const holidays = await import('../server/src/lib/holidays.ts');
  const quota = await import('../server/src/lib/quota.ts');

  // Holiday list checks: 2026-12-25, 2027-01-01, 2027-02-05..02-11 (7 days), 2027-05-01, 2027-10-01
  assert.equal(holidays.isHoliday('2026-12-25'), true);
  assert.equal(holidays.isHoliday('2027-01-01'), true);
  for (let d = 5; d <= 11; d++) {
    assert.equal(holidays.isHoliday(`2027-02-${String(d).padStart(2, '0')}`), true, `spring festival day ${d}`);
  }
  assert.equal(holidays.isHoliday('2027-02-04'), false);
  assert.equal(holidays.isHoliday('2027-02-12'), false);
  assert.equal(holidays.isHoliday('2027-05-01'), true);
  assert.equal(holidays.isHoliday('2027-10-01'), true);
  assert.equal(holidays.isHoliday('2026-12-22'), false);

  // Normal day: base 1 + up to 2 ads = cap 3
  assert.deepEqual(quota.computeQuota({ localDate: '2026-12-22', adGrants: 0, used: 0 }), {
    base: 1, adGrants: 0, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 1,
  });
  assert.deepEqual(quota.computeQuota({ localDate: '2026-12-22', adGrants: 1, used: 1 }), {
    base: 1, adGrants: 1, adMax: 2, holiday: 0, cap: 3, used: 1, remaining: 1,
  });
  assert.deepEqual(quota.computeQuota({ localDate: '2026-12-22', adGrants: 2, used: 0 }), {
    base: 1, adGrants: 2, adMax: 2, holiday: 0, cap: 3, used: 0, remaining: 3,
  });
  // Clamping above adMax still respects cap=3
  assert.equal(quota.computeQuota({ localDate: '2026-12-22', adGrants: 5, used: 0 }).remaining, 3);
  assert.equal(quota.canGrantAd(0), true);
  assert.equal(quota.canGrantAd(1), true);
  assert.equal(quota.canGrantAd(2), false);

  // Holiday: +1 outside cap=3 -> max 4 draws/day
  assert.deepEqual(quota.computeQuota({ localDate: '2026-12-25', adGrants: 0, used: 0 }), {
    base: 1, adGrants: 0, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 2,
  });
  assert.deepEqual(quota.computeQuota({ localDate: '2026-12-25', adGrants: 2, used: 0 }), {
    base: 1, adGrants: 2, adMax: 2, holiday: 1, cap: 3, used: 0, remaining: 4,
  });

  // Consumption order: base -> ad -> ad -> holiday
  const usedSeq = [];
  for (let i = 0; i < 4; i++) {
    const q = quota.computeQuota({ localDate: '2026-12-25', adGrants: 2, used: usedSeq.length });
    const src = quota.nextDrawSource(q, usedSeq);
    usedSeq.push(src);
  }
  assert.deepEqual(usedSeq, ['base', 'ad', 'ad', 'holiday']);
  const exhausted = quota.computeQuota({ localDate: '2026-12-25', adGrants: 2, used: 4 });
  assert.equal(quota.nextDrawSource(exhausted, usedSeq), null);

  // Holiday interleaved edge case: draw base -> draw holiday (no ad yet) -> grant ad -> draw ad
  const inter = [];
  let q = quota.computeQuota({ localDate: '2026-12-25', adGrants: 0, used: 0 });
  inter.push(quota.nextDrawSource(q, inter)); // base
  q = quota.computeQuota({ localDate: '2026-12-25', adGrants: 0, used: 1 });
  inter.push(quota.nextDrawSource(q, inter)); // holiday
  q = quota.computeQuota({ localDate: '2026-12-25', adGrants: 1, used: 2 });
  inter.push(quota.nextDrawSource(q, inter)); // ad
  assert.deepEqual(inter, ['base', 'holiday', 'ad']);

  // Role level thresholds
  assert.equal(quota.roleLevel(0), 0);
  assert.equal(quota.roleLevel(1), 1);
  assert.equal(quota.roleLevel(2), 2);
  assert.equal(quota.roleLevel(3), 3);
  assert.equal(quota.roleLevel(7), 3);
});

test('Server SQLite services enforce quota, ad limits, holiday +1, extra_draws, stats/calendar merge, and redraw without altering draws schema', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roles-dc-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const script = `
    import assert from 'node:assert/strict';
    import { db, upsertUser, listExtraDraws, findDraw, countQuotaGrants } from './server/src/db/index.ts';
    import { drawForToday, grantAdQuota, getTodayState, redrawToday } from './server/src/services/draw.ts';
    import { calendar, stats } from './server/src/services/stats.ts';

    // 1. draws table schema stays untouched with UNIQUE(user_id, local_date)
    const drawsSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='draws'").get().sql;
    assert.match(drawsSql, /UNIQUE\\s*\\(\\s*user_id\\s*,\\s*local_date\\s*\\)/i);
    assert.ok(!drawsSql.includes('source'), 'draws table structure untouched');

    const user = upsertUser('test-openid-dc');
    const normalDay = '2026-12-22';

    // 2. Normal day: initial state has remaining=1 and 9-slot offer
    const t0 = getTodayState(user.id, normalDay);
    assert.equal(t0.drawn, false);
    assert.equal(t0.draw, null);
    assert.deepEqual(t0.drawsToday, []);
    assert.equal(t0.offer.length, 9);
    assert.equal(t0.quota.remaining, 1);

    // 1st draw writes to draws
    const d1 = drawForToday(user.id, normalDay, 'athena');
    assert.equal(d1.seq, 1);
    assert.equal(d1.source, 'base');
    assert.equal(d1.times, 1);
    assert.equal(d1.level, 1);
    assert.equal(d1.quota.remaining, 0);
    assert.ok(findDraw(user.id, normalDay));
    assert.equal(listExtraDraws(user.id, normalDay).length, 0);

    // 2nd draw without ad fails with QUOTA_EXCEEDED
    assert.throws(() => drawForToday(user.id, normalDay, 'athena'), err => err.code === 'QUOTA_EXCEEDED');

    // Grant 2 ads -> 3rd ad fails with AD_LIMIT
    const g1 = grantAdQuota(user.id, normalDay);
    assert.equal(g1.quota.adGrants, 1);
    assert.equal(g1.quota.remaining, 1);
    const g2 = grantAdQuota(user.id, normalDay);
    assert.equal(g2.quota.adGrants, 2);
    assert.equal(g2.quota.remaining, 2);
    assert.throws(() => grantAdQuota(user.id, normalDay), err => err.code === 'AD_LIMIT');

    // GET /api/draw/today still serves offer while remaining > 0
    const tMid = getTodayState(user.id, normalDay);
    assert.equal(tMid.drawn, true);
    assert.equal(tMid.drawsToday.length, 1);
    assert.equal(tMid.offer.length, 9);

    // 2nd and 3rd draws write to extra_draws and upgrade athena to Lv2 -> Lv3
    const d2 = drawForToday(user.id, normalDay, 'athena');
    assert.equal(d2.seq, 2);
    assert.equal(d2.source, 'ad');
    assert.equal(d2.times, 2);
    assert.equal(d2.level, 2);
    const d3 = drawForToday(user.id, normalDay, 'athena');
    assert.equal(d3.seq, 3);
    assert.equal(d3.source, 'ad');
    assert.equal(d3.times, 3);
    assert.equal(d3.level, 3);
    assert.equal(d3.quota.remaining, 0);
    assert.equal(listExtraDraws(user.id, normalDay).length, 2);

    // 4th draw on normal day fails with QUOTA_EXCEEDED
    assert.throws(() => drawForToday(user.id, normalDay, 'psycheeros'), err => err.code === 'QUOTA_EXCEEDED');
    const tDone = getTodayState(user.id, normalDay);
    assert.equal(tDone.offer.length, 0);
    assert.equal(tDone.drawsToday.length, 3);
    assert.equal(tDone.draw.seed, d3.seed, 'compat draw field equals latest draw');

    // 3. Holiday (2026-12-25): 4 draws total (base, ad, ad, holiday)
    const holDay = '2026-12-25';
    grantAdQuota(user.id, holDay);
    grantAdQuota(user.id, holDay);
    const hSources = [];
    for (let i = 0; i < 4; i++) {
      hSources.push(drawForToday(user.id, holDay, 'psycheeros').source);
    }
    assert.deepEqual(hSources, ['base', 'ad', 'ad', 'holiday']);
    assert.throws(() => drawForToday(user.id, holDay, 'psycheeros'), err => err.code === 'QUOTA_EXCEEDED');

    // 4. calendar & stats merge draws + extra_draws
    const cal = calendar(user.id, '2026-12-01', '2026-12-31', holDay);
    assert.equal(cal.entries.length, 7);
    const st = stats(user.id, holDay);
    assert.equal(st.totalDays, 2, 'totalDays deduplicated by day');
    assert.equal(st.totalDraws, 7);
    const peStat = st.collected.find(c => c.roleId === 'psycheeros');
    const atStat = st.collected.find(c => c.roleId === 'athena');
    assert.equal(peStat.times, 4);
    assert.equal(peStat.level, 3);
    assert.equal(atStat.times, 3);
    assert.equal(atStat.level, 3);

    // 5. redrawToday clears draws + extra_draws + quota_grants
    const rd = redrawToday(user.id, holDay);
    assert.equal(rd.round, 1);
    assert.equal(findDraw(user.id, holDay), undefined);
    assert.equal(listExtraDraws(user.id, holDay).length, 0);
    assert.equal(countQuotaGrants(user.id, holDay, 'ad'), 0);
    assert.equal(getTodayState(user.id, holDay).quota.remaining, 2, 'holiday base+holiday restored');

    db.close();
  `;
  try {
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: ROOT,
      env: { ...process.env, DB_PATH: dbPath, NODE_ENV: 'development', ALLOW_REDRAW: '1' },
      stdio: 'pipe',
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Web preview mock supports multi-draw, ad-grant limit, holiday bonus, sync holidays, old v1 profile migration, and reset', async () => {
  const holidays = await import('../server/src/lib/holidays.ts');
  const preview = await import('../web/preview-api.js');

  // Holiday sets match server exactly
  assert.deepEqual(
    [...preview.expandHolidayDates()].sort(),
    [...holidays.expandHolidayDates()].sort(),
    'web preview and server holiday dates stay in sync',
  );

  // In-memory localStorage mock with legacy v1 single-draw profile
  const mem = new Map();
  const storage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  };
  const legacyProfile = {
    version: 1,
    visitor: 'legacy-visitor-42',
    rounds: { '2026-12-20': 1 },
    draws: {
      '2026-12-20': {
        date: '2026-12-20',
        role: roles[0],
        tasks: roles[0].tasks.slice(0, 3),
        checkins: [{ taskId: roles[0].tasks[0].id, done: true, note: 'kept' }],
        seed: 'legacy-seed-1',
      },
    },
  };
  storage.setItem('roles.web-preview.v1', JSON.stringify(legacyProfile));

  let currentDay = '2026-12-25'; // Holiday!
  const api = preview.createPreviewAPI(roles, { storage, getToday: () => currentDay });

  // Verify legacy record migrated losslessly
  const cal0 = api.request('GET', '/api/calendar?from=2026-12-01&to=2026-12-31').data.data;
  assert.equal(cal0.entries.length, 1);
  assert.equal(cal0.entries[0].date, '2026-12-20');
  assert.equal(cal0.entries[0].roleId, roles[0].id);
  assert.equal(cal0.entries[0].tasksDone, 1);
  const st0 = api.request('GET', '/api/stats').data.data;
  assert.equal(st0.totalDays, 1);
  assert.equal(st0.collected[0].times, 1);

  // On holiday 2026-12-25: remaining=2 initially, grant 2 ads -> remaining=4, 3rd ad -> AD_LIMIT
  const t0 = api.request('GET', '/api/draw/today').data.data;
  assert.equal(t0.quota.holiday, 1);
  assert.equal(t0.quota.remaining, 2);
  assert.equal(t0.offer.length, 9);

  assert.equal(api.request('POST', '/api/draw/ad-grant').statusCode, 200);
  const g2 = api.request('POST', '/api/draw/ad-grant');
  assert.equal(g2.statusCode, 200);
  assert.equal(g2.data.data.quota.remaining, 4);
  const g3 = api.request('POST', '/api/draw/ad-grant');
  assert.equal(g3.statusCode, 400);
  assert.equal(g3.data.error.code, 'AD_LIMIT');

  // Draw 4 times on holiday: consumption order base -> ad -> ad -> holiday
  const sources = [];
  for (let i = 0; i < 4; i++) {
    const res = api.request('POST', '/api/draw', { roleId: roles[0].id });
    assert.equal(res.statusCode, 200);
    sources.push(res.data.data.source);
    assert.equal(res.data.data.times, i + 2); // +1 from migrated 2026-12-20!
    assert.equal(res.data.data.level, i + 2 >= 3 ? 3 : 2);
  }
  assert.deepEqual(sources, ['base', 'ad', 'ad', 'holiday']);

  // 5th draw rejected with QUOTA_EXCEEDED
  const d5 = api.request('POST', '/api/draw', { roleId: roles[0].id });
  assert.equal(d5.statusCode, 400);
  assert.equal(d5.data.error.code, 'QUOTA_EXCEEDED');

  // Calendar returns 5 entries (1 on Dec 20 + 4 on Dec 25), stats totalDays=2
  const cal1 = api.request('GET', '/api/calendar?from=2026-12-01&to=2026-12-31').data.data;
  assert.equal(cal1.entries.length, 5);
  const st1 = api.request('GET', '/api/stats').data.data;
  assert.equal(st1.totalDays, 2);
  assert.equal(st1.collected[0].times, 5);
  assert.equal(st1.collected[0].level, 3);

  // reset() clears everything cleanly
  api.reset();
  const afterReset = api.request('GET', '/api/stats').data.data;
  assert.equal(afterReset.totalDays, 0);
  assert.deepEqual(afterReset.collected, []);
  const todayReset = api.request('GET', '/api/draw/today').data.data;
  assert.equal(todayReset.quota.adGrants, 0);
  assert.equal(todayReset.quota.remaining, 2);
});

test('Card level effects render Lv2/Lv3 rainbow borders & badges with zero shadowBlur and boost Lv3 psycheeros parallax', () => {
  const { vp, ops, getShadowBlurWrites } = makeCanvasSetup();
  assert.equal(cardLevel.levelOf(0), 0);
  assert.equal(cardLevel.levelOf(1), 1);
  assert.equal(cardLevel.levelOf(2), 2);
  assert.equal(cardLevel.levelOf(3), 3);

  assert.equal(cardLevel.paintBorder(20, 40, 160, 240, 14, 1), false);
  assert.equal(cardLevel.paintBorder(20, 40, 160, 240, 14, 2), true);
  assert.equal(cardLevel.paintBorder(20, 40, 160, 240, 14, 3), true);
  cardLevel.paintBadge(170, 50, 2, 2, { align: 'right', showTimes: true });
  cardLevel.paintBadge(170, 50, 3, 4, { align: 'right', showTimes: true });
  assert.equal(getShadowBlurWrites(), 0, 'level effects must never set shadowBlur');
  const texts = ops.filter(op => op[0] === 'text').map(op => op[1]);
  assert.ok(texts.includes('Lv.2 · ×2'));
  assert.ok(texts.includes('Lv.3 · ×4'));

  // Parallax Lv3 boost exceeds base 14px slightly while Lv1/Lv2 stay at 14px
  const baseOff = parallaxCard.computeOffsets(1, 0, 280, 420);
  const lv3Off = parallaxCard.computeOffsets(1, 0, 280, 420, cardLevel.parallaxBoostOf(3));
  assert.equal(baseOff.fgX, 14);
  assert.ok(lv3Off.fgX > baseOff.fgX && lv3Off.fgX <= 18, 'Lv3 psycheeros parallax slightly boosted within safe bounds');

  // Today page with multiple draws exposes mini thumbnail strip + quota buttons + task panel for active card
  const todayCard = require('../game/js/today-card.js');
  todayCard.reset();
  const drawsToday = [
    { date: '2026-12-25', seed: 's1', role: roles[0], tasks: [], times: 2, level: 2, seq: 1, source: 'base' },
    { date: '2026-12-25', seed: 's2', role: roles[1], tasks: [], times: 3, level: 3, seq: 2, source: 'ad' },
  ];
  const state = {
    status: 'ready',
    tab: 'today',
    date: '2026-12-25',
    draw: drawsToday[1],
    drawsToday,
    activeDrawIndex: 1,
    quota: { base: 1, adGrants: 1, adMax: 2, holiday: 1, cap: 3, used: 2, remaining: 1 },
    anim: { kind: '' },
    scroll: 0,
  };
  const res = todayCard.render(vp, state);
  const zoneIds = res.zones.map(z => z.id);
  assert.ok(zoneIds.includes('today-card'));
  assert.equal(res.zones.filter(z => z.id === 'today-thumb').length, 2, 'renders 2 mini thumbnails');
  assert.ok(zoneIds.includes('resume-draw'), 'exposes continue-draw button when remaining > 0');
  assert.ok(zoneIds.includes('watch-ad'), 'exposes watch-ad button when adGrants < 2');
  assert.equal(getShadowBlurWrites(), 0, 'today page renders with zero shadowBlur');
  todayCard.reset();
});

test('Calendar groups multi-draws per day, caps stacked thumbnails at 3 with +N badge, and calendar-card browses & flips all cards of that day', () => {
  const { vp, ops } = makeCanvasSetup();
  const store = require('../game/js/store.js');
  const calendarCard = require('../game/js/calendar-card.js');
  calendarCard.release();

  const entries = [
    { date: '2026-12-22', seq: 1, roleId: 'athena', roleName: roles[0].name, emoji: roles[0].emoji, gradient: roles[0].gradient, times: 1, level: 1 },
    { date: '2026-12-23', seq: 1, roleId: 'athena', roleName: roles[0].name, emoji: roles[0].emoji, gradient: roles[0].gradient, times: 2, level: 2 },
    { date: '2026-12-23', seq: 2, roleId: 'psycheeros', roleName: roles[1].name, emoji: roles[1].emoji, gradient: roles[1].gradient, times: 1, level: 1 },
    { date: '2026-12-25', seq: 1, roleId: 'athena', roleName: roles[0].name, emoji: roles[0].emoji, gradient: roles[0].gradient, times: 3, level: 3 },
    { date: '2026-12-25', seq: 2, roleId: 'psycheeros', roleName: roles[1].name, emoji: roles[1].emoji, gradient: roles[1].gradient, times: 2, level: 2 },
    { date: '2026-12-25', seq: 3, roleId: 'psycheeros', roleName: roles[1].name, emoji: roles[1].emoji, gradient: roles[1].gradient, times: 3, level: 3 },
    { date: '2026-12-25', seq: 4, roleId: 'athena', roleName: roles[0].name, emoji: roles[0].emoji, gradient: roles[0].gradient, times: 4, level: 3 },
  ];

  const cells = store.buildCells(2026, 12, entries, '2026-12-25');
  const day22 = cells.find(c => c.date === '2026-12-22');
  const day23 = cells.find(c => c.date === '2026-12-23');
  const day25 = cells.find(c => c.date === '2026-12-25');
  assert.equal(day22.entries.length, 1);
  assert.equal(day23.entries.length, 2);
  assert.equal(day25.entries.length, 4);

  const cellRect = { x: 20, y: 100, w: 40, h: 60, r: 4 };
  const s1 = cardLevel.calendarStackLayout(day22.entries, cellRect);
  assert.equal(s1.layers.length, 1);
  assert.equal(s1.badge, '');

  const s2 = cardLevel.calendarStackLayout(day23.entries, cellRect);
  assert.equal(s2.layers.length, 2);
  assert.equal(s2.badge, '×2');

  const s3 = cardLevel.calendarStackLayout(day25.entries.slice(0, 3), cellRect);
  assert.equal(s3.layers.length, 3);
  assert.equal(s3.badge, '×3');

  const s4 = cardLevel.calendarStackLayout(day25.entries, cellRect);
  assert.equal(s4.layers.length, 3, 'stack caps visible offset cards at 3');
  assert.equal(s4.badge, '+1', 'overflow count > 3 displays +N');

  // Render calendar & verify day zone carries entries[]
  const render = require('../game/js/render.js');
  const calRes = render.renderCalendar(vp, {
    calendar: { year: 2026, month: 12, cells, streak: 1, loading: false, error: '' },
    scroll: 0,
  });
  const zone25 = calRes.zones.find(z => z.id === 'day' && z.date === '2026-12-25');
  assert.ok(zone25 && zone25.entries.length === 4);
  assert.ok(ops.some(op => op[0] === 'text' && op[1] === '+1'));

  // Open multi-card day in calendar-card, switch between cards, and flip to exclusive card back
  animation.withTime(1000, () => calendarCard.open(zone25, vp));
  assert.equal(calendarCard.snapshot().count, 4);
  assert.equal(calendarCard.snapshot().activeIndex, 0);
  assert.equal(calendarCard.snapshot().roleId, 'athena');

  const opsBeforeCard = ops.length;
  const cardZones = animation.withTime(1300, () => calendarCard.render(vp));
  assert.equal(cardZones.filter(z => z.id === 'calendar-card-item').length, 0);
  assert.ok(cardZones.some(z => z.id === 'calendar-card-next'));
  assert.ok(cardZones.some(z => z.id === 'calendar-card-prev'));
  const cardTexts = ops.slice(opsBeforeCard).filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.ok(!cardTexts.some(t => t.includes('划着转转')), 'calendar lightbox omits rotate/flip hint text');

  calendarCard.next();
  assert.equal(calendarCard.snapshot().activeIndex, 1);
  assert.equal(calendarCard.snapshot().roleId, 'psycheeros');
  animation.withTime(1400, () => calendarCard.flip());
  animation.withTime(1900, () => calendarCard.render(vp));
  assert.equal(calendarCard.snapshot().back, true, 'can flip to exclusive card back');

  calendarCard.select(3);
  assert.equal(calendarCard.snapshot().activeIndex, 3);
  assert.equal(calendarCard.snapshot().back, false, 'switching card resets to front');

  // Swipe gestures on multi-card calendar lightbox (left->next, right->prev, small drag/cancel no-op)
  const app = require('../game/js/app.js');
  const prevTab = store.state.tab;
  const prevCal = store.state.calendar;
  store.state.tab = 'calendar';
  store.state.calendar = { year: 2026, month: 12, cells, streak: 1, loading: false, error: '' };
  calendarCard.select(0);
  app.render(2000);
  const cardRect = calendarCard.rect(vp);
  const cx = cardRect.x + cardRect.w / 2;
  const cy = cardRect.y + cardRect.h / 2;
  const touchEv = (x, y) => ({ touches: [{ identifier: 1, clientX: x, clientY: y }], changedTouches: [{ identifier: 1, clientX: x, clientY: y }] });

  // Small drag stays on current card (left for holo/parallax)
  app.onTouchStart(touchEv(cx, cy));
  app.onTouchMove(touchEv(cx - 28, cy));
  app.onTouchEnd(touchEv(cx - 28, cy));
  assert.equal(calendarCard.snapshot().activeIndex, 0, 'small drag does not switch card');

  // Left swipe >= 56px advances to next card
  app.onTouchStart(touchEv(cx, cy));
  app.onTouchMove(touchEv(cx - 80, cy + 4));
  app.onTouchEnd(touchEv(cx - 80, cy + 4));
  assert.equal(calendarCard.snapshot().activeIndex, 1, 'left swipe switches to next card');

  // Right swipe >= 56px goes to previous card (and wraps around)
  app.onTouchStart(touchEv(cx, cy));
  app.onTouchMove(touchEv(cx + 80, cy - 4));
  app.onTouchEnd(touchEv(cx + 80, cy - 4));
  assert.equal(calendarCard.snapshot().activeIndex, 0, 'right swipe switches to prev card');

  app.onTouchStart(touchEv(cx, cy));
  app.onTouchMove(touchEv(cx + 80, cy));
  app.onTouchEnd(touchEv(cx + 80, cy));
  assert.equal(calendarCard.snapshot().activeIndex, 3, 'right swipe wraps to last card');

  // Touch cancel clears calendarSwipe without switching
  app.onTouchStart(touchEv(cx, cy));
  app.onTouchMove(touchEv(cx - 90, cy));
  app.onTouchEnd(Object.assign({}, touchEv(cx - 90, cy), { canceled: true }));
  assert.equal(calendarCard.snapshot().activeIndex, 3, 'canceled swipe does not switch card');

  // Single-card day also omits hint text and does not trigger swipe
  calendarCard.release();
  const zone22 = calRes.zones.find(z => z.id === 'day' && z.date === '2026-12-22');
  animation.withTime(2100, () => calendarCard.open(zone22, vp));
  const opsBeforeSingle = ops.length;
  app.render(2400);
  const singleTexts = ops.slice(opsBeforeSingle).filter(op => op[0] === 'text').map(op => String(op[1]));
  assert.ok(!singleTexts.some(t => t.includes('划着转转')), 'single-card calendar lightbox omits rotate/flip hint text');
  app.onTouchStart(touchEv(cx, cy));
  app.onTouchMove(touchEv(cx - 90, cy));
  app.onTouchEnd(touchEv(cx - 90, cy));
  assert.equal(calendarCard.snapshot().activeIndex, 0);

  store.state.tab = prevTab;
  store.state.calendar = prevCal;
  calendarCard.release();
});

test('ad.showRewardedAd mocks when adUnitId is empty and enforces wx onClose.isEnded when configured', async () => {
  const config = require('../game/js/config.js');
  const ad = require('../game/js/ad.js');
  ad.resetCache();

  // Default empty adUnitId -> mock mode completes
  assert.equal(config.adUnitId, '');
  const mockRes = await ad.showRewardedAd({ mockDelayMs: 0 });
  assert.deepEqual(mockRes, { completed: true, mode: 'mock', reason: 'mock_ended' });

  // wx environment with adUnitId -> only grants when isEnded === true
  let closeHandler = null;
  const fakeWx = {
    createRewardedVideoAd(opts) {
      assert.equal(opts.adUnitId, 'adunit-test-123');
      return {
        onClose(fn) { closeHandler = fn; },
        offClose() { closeHandler = null; },
        onError() {},
        offError() {},
        show() { return Promise.resolve(); },
        load() { return Promise.resolve(); },
      };
    },
  };
  env.setWx(fakeWx);
  ad.resetCache();

  // Closed early (isEnded: false) -> NOT completed
  const pEarly = ad.showRewardedAd({ adUnitId: 'adunit-test-123' });
  closeHandler({ isEnded: false });
  const rEarly = await pEarly;
  assert.equal(rEarly.completed, false);
  assert.equal(rEarly.mode, 'wx');

  // Watched to completion (isEnded: true) -> completed!
  const pDone = ad.showRewardedAd({ adUnitId: 'adunit-test-123' });
  closeHandler({ isEnded: true });
  const rDone = await pDone;
  assert.equal(rDone.completed, true);
  assert.equal(rDone.mode, 'wx');

  ad.resetCache();
});

test('Client store supports one-tear continuous ring flips, blocks re-flipping same slot, allows duplicate roles on different slots, and supports finish/resume', async () => {
  const preview = await import('../web/preview-api.js');
  const mem = new Map();
  const storage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k),
  };
  const mockApi = preview.createPreviewAPI(roles, { storage, getToday: () => '2026-12-25' });

  // Wire fake wx.request + wx.login to preview API
  env.setWx({
    getWindowInfo: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
    getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
    getStorageSync: () => '',
    setStorageSync: () => {},
    removeStorageSync: () => {},
    login: opts => opts.success({ code: 'test-code' }),
    request: opts => {
      const res = mockApi.request(opts.method || 'GET', opts.url, opts.data);
      opts.success(res);
    },
  });

  // Fresh store instance
  for (const m of ['api', 'store', 'ad']) {
    delete require.cache[require.resolve(`../game/js/${m}.js`)];
  }
  const store = require('../game/js/store.js');

  await store.loadToday();
  // Holiday 2026-12-25 starts with remaining=2; watch 1 ad -> remaining=3
  assert.equal(store.state.quota.remaining, 2);
  assert.equal(store.stage(), 'pack');

  const adRes = await store.watchAdForQuota({ mockDelayMs: 0 });
  assert.equal(adRes.ok, true);
  assert.equal(store.state.quota.remaining, 3);
  assert.equal(store.state.quota.adGrants, 1);

  // Tear once -> enter ring
  store.chooseSeries('joy');
  store.enterTear();
  store.openPack();
  store.enterRing();
  assert.equal(store.stage(), 'ring');
  assert.equal(store.state.offer.length, 9);

  // Find two distinct slots holding the same roleId
  const targetRoleId = store.state.offer[0].id;
  const secondSlot = store.state.offer.findIndex((o, idx) => idx > 0 && o.id === targetRoleId);
  assert.ok(secondSlot > 0, '9-slot Greek ring has duplicate role on another slot');

  // Flip slot 0 -> confirm -> reveal -> finishReveal returns to ring!
  store.flipCard(targetRoleId, 0);
  await store.confirmPick();
  assert.equal(store.stage(), 'reveal');
  assert.equal(store.state.quota.remaining, 2);
  assert.equal(store.state.drawsToday.length, 1);
  assert.ok(store.state.flippedSlots[0], 'slot 0 recorded as flipped');

  store.finishReveal();
  assert.equal(store.stage(), 'ring', 'returns to ring while remaining > 0');

  // Same slot 0 cannot be flipped again
  store.flipCard(targetRoleId, 0);
  assert.equal(store.stage(), 'ring', 'already flipped slot is ignored');

  // Different slot with SAME roleId succeeds as duplicate -> Lv2
  store.flipCard(targetRoleId, secondSlot);
  assert.equal(store.stage(), 'top');
  await store.confirmPick();
  assert.equal(store.state.drawsToday.length, 2);
  assert.equal(store.state.draw.times, 2);
  assert.equal(store.state.draw.level, 2);
  assert.equal(store.state.quota.remaining, 1);
  store.finishReveal();
  assert.equal(store.stage(), 'ring');

  // Finish early -> enters Today page while keeping remaining=1
  store.finishDrawing();
  assert.equal(store.stage(), '');
  assert.equal(store.state.quota.remaining, 1);
  assert.equal(store.state.drawsToday.length, 2);

  // Switch between today's drawn cards
  store.selectTodayDraw(0);
  assert.equal(store.state.activeDrawIndex, 0);
  assert.equal(store.state.draw.seq, 1);

  // Resume draw -> returns straight to ring without re-tearing pack!
  const resumed = await store.resumeDraw();
  assert.equal(resumed, true);
  assert.equal(store.stage(), 'ring');

  // Final draw exhausts quota -> offer cleared, finishReveal enters Today page
  const thirdSlot = store.state.offer.findIndex((_, idx) => idx !== 0 && idx !== secondSlot);
  store.flipCard(store.state.offer[thirdSlot].id, thirdSlot);
  await store.confirmPick();
  assert.equal(store.state.quota.remaining, 0);
  assert.equal(store.state.offer.length, 0);
  assert.equal(store.state.drawsToday.length, 3);
  store.finishReveal();
  assert.equal(store.stage(), '');
});

test('Server HTTP API handles login, /api/draw/today, /api/draw, /api/draw/ad-grant, /api/calendar, /api/stats, and /api/draw/redraw end-to-end', async () => {
  const { spawn } = require('node:child_process');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roles-http-'));
  const dbPath = path.join(tmpDir, 'http.db');
  const port = 34500 + Math.floor(Math.random() * 1000);
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['--experimental-strip-types', 'server/src/index.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), DB_PATH: dbPath, NODE_ENV: 'development', ALLOW_REDRAW: '1', JWT_SECRET: 'test-secret' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    // Wait until server is ready
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server startup timeout')), 5000);
      child.stdout.on('data', chunk => {
        if (String(chunk).includes('Roles API')) { clearTimeout(timer); resolve(); }
      });
      child.on('exit', code => { clearTimeout(timer); reject(new Error(`server exited early: ${code}`)); });
    });

    async function req(method, pathname, body, token) {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = `Bearer ${token}`;
      const r = await fetch(baseUrl + pathname, {
        method,
        headers,
        body: method === 'GET' ? undefined : JSON.stringify(body || {}),
      });
      return { status: r.status, body: await r.json() };
    }

    const login = await req('POST', '/api/auth/login', { code: 'mock-http-user' });
    assert.equal(login.status, 200);
    const token = login.body.data.token;
    assert.ok(token);

    const t0 = await req('GET', '/api/draw/today', null, token);
    assert.equal(t0.status, 200);
    assert.equal(t0.body.data.quota.base, 1);
    assert.equal(t0.body.data.offer.length, 9);
    const firstRole = t0.body.data.offer[0].id;

    // 1st draw succeeds
    const d1 = await req('POST', '/api/draw', { roleId: firstRole }, token);
    assert.equal(d1.status, 200);
    assert.equal(d1.body.data.seq, 1);
    assert.equal(d1.body.data.source, 'base');

    // Grant 2 ads -> 3rd returns AD_LIMIT
    const a1 = await req('POST', '/api/draw/ad-grant', {}, token);
    assert.equal(a1.status, 200);
    assert.equal(a1.body.data.quota.adGrants, 1);
    const a2 = await req('POST', '/api/draw/ad-grant', {}, token);
    assert.equal(a2.status, 200);
    assert.equal(a2.body.data.quota.adGrants, 2);
    const a3 = await req('POST', '/api/draw/ad-grant', {}, token);
    assert.equal(a3.status, 400);
    assert.equal(a3.body.error.code, 'AD_LIMIT');

    // Exhaust remaining draws
    let rem = a2.body.data.quota.remaining;
    while (rem > 0) {
      const dn = await req('POST', '/api/draw', { roleId: firstRole }, token);
      assert.equal(dn.status, 200);
      rem = dn.body.data.quota.remaining;
    }
    const over = await req('POST', '/api/draw', { roleId: firstRole }, token);
    assert.equal(over.status, 400);
    assert.equal(over.body.error.code, 'QUOTA_EXCEEDED');

    // Calendar & stats reflect multiple draws
    const cal = await req('GET', '/api/calendar', null, token);
    assert.equal(cal.status, 200);
    assert.ok(cal.body.data.entries.length >= 3);
    const st = await req('GET', '/api/stats', null, token);
    assert.equal(st.status, 200);
    assert.equal(st.body.data.totalDays, 1);
    assert.ok(st.body.data.collected[0].times >= 3);
    assert.equal(st.body.data.collected[0].level, 3);

    // Redraw clears draws + extra_draws + quota_grants
    const rd = await req('POST', '/api/draw/redraw', {}, token);
    assert.equal(rd.status, 200);
    const tAfter = await req('GET', '/api/draw/today', null, token);
    assert.equal(tAfter.body.data.drawn, false);
    assert.equal(tAfter.body.data.drawsToday.length, 0);
    assert.equal(tAfter.body.data.quota.adGrants, 0);
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
