const assert = require('node:assert/strict');
const E = require('../src/engine.js');

const base = { name: '林一', gender: '男', origin: '普通家庭', city: '新一线', track: '创作',
  edu: '本科', startYear: 2026, rngSeed: 7133, payRoll: 0.5, freedom: '写实人生' };
const open = overrides => E.prepareOpening({ ...base, ...overrides });
const rng = E.mkRng(17);

const original = E.newState(base);
assert.deepEqual(open({ career: 'graduate', family: '未婚' }).state, original);
for (const [id, career] of Object.entries(E.START_CAREERS)) {
  if (!career.track) continue;
  const { errors, state } = open({ career: id, housing: 'rent', car: 'no' });
  assert.deepEqual(errors, []);
  assert.equal(state.player.track, career.track);
  assert.equal(state.player.age0, career.age);
  assert.equal(E.jobTitle(state), career.rank);
  assert(state.player.资历天 > 0);
  assert(E.jobTenure(state) >= 365);
}

const choice = { career: 'vp', family: '已婚二孩', spouseName: '许宁', spouseJob: '教师',
  kids: [{ name: '林安', gender: '男', age: 7 }, { name: '林禾', gender: '女', age: 2 }],
  car: 'yes', allocation: 'custom', fixed: 50000, fund: 10000 };
const opening = open({ ...choice, housing: 'mortgage' });
assert.deepEqual(opening.errors, []);
const S = opening.state;
assert.equal(S.player.age, 36);
assert.deepEqual(S.family.kids.map(({ name, gender, age }) => ({ name, gender, age })), choice.kids);
assert.equal(E.partnerOf(S).stage, '结婚');
assert.equal(S.npcs.find(n => n.name === '许宁').job, '教师');
assert.equal(S.ledger.rent, 0);
const mortgage = S.home.loan;
assert(mortgage.left > 0 && mortgage.paid > 0);
assert.equal(E.homeWorth(S), S.home.price - mortgage.left);
assert.equal(E.bankOf(S).fixed[0].amount, 50000);
assert.equal(E.fundValue(S), 10000);
assert.equal(S.bag.filter(i => i.id === 'car').length, 1);

const rent = open({ ...choice, housing: 'rent', allocation: 'cash', car: 'no' }).state;
assert.equal(E.homeTier(rent), '整租两居');
assert.equal(rent.ledger.rent, E.rentFor(rent, '整租两居'));
assert.equal(rent.player.money, S.player.money + 60000 + E.homeWorth(S) + E.itemOf('car').price);
const own = open({ ...choice, career: 'gm', housing: 'owned', allocation: 'cash' });
assert.deepEqual(own.errors, []);
assert.equal(own.state.home.kind, '买');
assert.equal(E.homePayment(own.state), 0);
assert.equal(E.homeWorth(own.state), own.state.home.price);

const pending = E.migrate(JSON.parse(JSON.stringify(S)));
const costs = E.householdCosts(pending);
const cash = pending.player.money;
E.advance(pending, { maxDays: 1, rng });
const month = pending.acct['2026-07'];
assert.equal(month.open, cash);
assert.deepEqual(month.rows.map(r => [r.item, r.amt]), [['房贷月供', -costs.loan], ['吃穿用度', -costs.living], ['养孩子', -costs.kid]]);
assert.equal(pending.player.money, cash - costs.total);
assert.equal(pending.home.loan.paid, mortgage.paid + 1);
const restored = E.migrate(JSON.parse(JSON.stringify(pending)));
E.advance(restored, { maxDays: 1, rng });
assert.equal(restored.acct['2026-07'].rows.length, 3);
const birthday = E.kidBirthday(restored.family.kids[0]);
restored.date = { ...birthday, y: birthday.y + 8 };
E.kidsGrow(restored);
assert.equal(restored.family.kids[0].age, 8);

assert.equal(open({ ...choice, origin: '拆二代', housing: 'mortgage' }).housing.mode, 'inherited');
assert.equal(open({ ...choice, origin: '富二代' }).state.bag.filter(i => i.id === 'car').length, 1);
assert(open({ career: 'clerk', origin: '刑二代' }).errors.length);
assert.equal(open({ career: 'clerk', origin: '刑二代', freedom: '心想事成' }).errors.length, 0);
assert(open({ housing: 'owned' }).errors.length);
assert(open({ car: 'yes' }).errors.length);
assert(open({ allocation: 'custom', fixed: 9000 }).errors.length);
assert(open({ ...choice, spouseName: '林一' }).errors.length);
assert(open({ ...choice, kids: [{ age: 18 }] }).errors.length);

const sandboxFirst = open({ ...choice, housing: 'mortgage', freedom: '心想事成' }).state;
const untouched = sandboxFirst.player.money;
E.advance(sandboxFirst, { maxDays: 0, rng });
assert.equal(sandboxFirst.flags.openingBills, true);
sandboxFirst.freedom = '写实人生';
E.advance(sandboxFirst, { maxDays: 1, rng });
assert.equal(sandboxFirst.player.money, untouched - E.householdCosts(sandboxFirst).total);

const skipped = open({ ...choice, housing: 'mortgage' }).state;
const beforeSandbox = skipped.player.money;
skipped.freedom = '心想事成';
E.advance(skipped, { maxDays: 30, rng });
assert.equal(skipped.flags.openingBills, undefined);
assert.equal(skipped.player.money, beforeSandbox);
const oldPeriods = skipped.home.loan.paid;
skipped.freedom = '写实人生';
E.advance(skipped, { maxDays: 1, rng });
assert.equal(skipped.home.loan.paid, oldPeriods + 1);
assert.equal(skipped.acct['2026-07'], undefined);
assert.equal(skipped.acct['2026-08'].rows.filter(r => r.item === '房贷月供').length, 1);

console.log('PASS：在职起点、家庭名册、可选住房、资产对账、首月结算、模式切换、存档恢复和校验。');
