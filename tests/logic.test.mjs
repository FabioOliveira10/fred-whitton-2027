// Run: node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const make = (n, f) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, firstTimer: i < f, prefSize: 3 }));
const spread = (a) => (a.length ? Math.max(...a) - Math.min(...a) : 0);

test('groups are complete, balanced and spread first-timers', () => {
  for (let n = 0; n <= 40; n++) for (let f = 0; f <= n; f++) for (const size of ['auto', 1, 2, 3, 4]) {
    const riders = make(n, f);
    const groups = L.makeGroups(riders, { size });
    const max = size === 'auto' ? 4 : size;
    assert.deepEqual(groups.flatMap((g) => g.ids).sort(), riders.map((r) => r.id).sort());
    assert.ok(groups.every((g) => g.ids.length <= max && g.ids.includes(g.captain)));
    assert.ok(spread(groups.map((g) => g.ids.length)) <= 1);
    assert.ok(spread(groups.map((g) => g.ids.filter((id) => Number(id.slice(1)) < f).length)) <= 1);
    if (size === 'auto' && n > 1) assert.ok(groups.every((g) => g.ids.length > 1));
  }
});

test('solo options keep those riders alone', () => {
  const riders = make(10, 4);
  riders[9].prefSize = 1;
  const groups = L.makeGroups(riders, { size: 4, keepSolo: true, firstTimersSolo: true });
  for (const id of ['r0', 'r1', 'r2', 'r3', 'r9']) assert.deepEqual(groups.find((g) => g.ids.includes(id)).ids, [id]);
});

const good = {
  fullName: ' Alex  Taylor ', email: 'Alex@Example.com', phone: '07700 900000', dob: '1992-04-12', gender: 'Male',
  emergencyName: 'Sam', emergencyPhone: '07700 900111', firstTimer: 'yes', prefSize: '3', consent: true,
};

test('validation', () => {
  const ok = L.cleanRider(good);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.rider.email, 'alex@example.com');
  assert.equal(ok.rider.fullName, 'Alex Taylor');
  assert.equal(L.cleanRider({ ...good, dob: '2012-01-01' }).errors.length, 1);
  assert.equal(L.cleanRider({ ...good, dob: '2011-05-09' }).errors.length, 0);
  assert.ok(L.cleanRider({}).errors.length >= 8);
});

test('summary, captain pack, duplicates and CSV', () => {
  const a = { ...L.cleanRider(good).rider, id: 'a' };
  const b = { ...a, id: 'b', fullName: '=HYPERLINK("x")', phone: '+44 7700 900000', firstTimer: false };
  const res = L.resolveGroups([{ ids: ['a', 'b', 'gone'], captain: 'b' }], [a, b]);
  assert.equal(res[0].lost, 1);
  const msg = L.whatsappSummary(res);
  assert.ok(msg.includes('👑') && msg.includes('🆕') && !msg.includes('1992'));
  assert.ok(L.captainPack(res[0], 1).includes('12/04/1992'));
  assert.equal(L.findDuplicates([a, b]).length, 1);
  const csv = L.toCsv(L.withGroups([a, b], res));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`) && csv.includes('"+44 7700 900000"'));
});
