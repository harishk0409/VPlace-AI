// Adds aptitude MCQs to the `mcq` table.
//
//   node scripts/add_questions.js                    -> generate and insert 10,000 original questions
//   node scripts/add_questions.js --count 5000       -> a different amount
//   node scripts/add_questions.js --dry              -> generate only, write scripts/questions_preview.json
//   node scripts/add_questions.js --count 0 --aqua train.jsonl --aqua-limit 5000
//                                                     -> import from the AQuA-RAT dataset (Apache-2.0)
//   --seed N changes the random seed (the same seed always makes the same questions, and
//   questions already in the database are skipped, so re-running is safe).
try { require('dotenv').config({ override: true }); } catch {}
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf('--' + n);
  if (i < 0) return d;
  const v = args[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};

// ---------- helpers ----------
let seed = (+opt('seed', 20261206)) >>> 0;
const rnd = () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = a => a[Math.floor(rnd() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const fmt = n => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));
const fact = n => (n < 2 ? 1 : n * fact(n - 1));
const comb = (n, r) => { let x = 1; for (let i = 1; i <= r; i++) x = (x * (n - r + i)) / i; return Math.round(x); };
const ord = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const modpow = (b, e, m) => { let r = 1; b %= m; while (e > 0) { if (e & 1) r = (r * b) % m; b = (b * b) % m; e >>= 1; } return r; };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Build a numeric-answer question with 3 plausible distractors.
function mk(topic, q, c, expl, hint, o = {}) {
  if (!Number.isFinite(c)) return null;
  if (!Number.isInteger(c) && !o.dec) return null;
  const f = v => (o.pre || '') + fmt(v) + (o.unit || '');
  const base = Number.isInteger(c) ? Math.max(1, Math.round(Math.abs(c) * 0.1)) : Math.max(0.5, Math.round(Math.abs(c) * 0.2) / 2);
  const set = new Map([[fmt(c), c]]);
  for (let t = 1; set.size < 4 && t < 300; t++) {
    const m = ri(1, 3 + Math.floor(t / 10));
    const v = c + (rnd() < 0.5 ? -1 : 1) * m * base;
    if (!o.neg && v <= 0) continue;
    if (!set.has(fmt(v))) set.set(fmt(v), v);
  }
  if (set.size < 4) return null;
  const vals = shuffle([...set.values()]);
  return { topic, q, options: vals.map(f), answer: vals.findIndex(v => fmt(v) === fmt(c)), expl, hint };
}
// Build a text-answer question from a correct string and a list of wrong strings.
function mkText(topic, q, correct, wrong, expl, hint) {
  const w = [...new Set(wrong.filter(x => x !== correct))];
  if (w.length < 3) return null;
  const opts = shuffle([correct, ...shuffle(w).slice(0, 3)]);
  return { topic, q, options: opts, answer: opts.indexOf(correct), expl, hint };
}
const simp = (a, b) => { const g = gcd(a, b) || 1; const n = a / g, d = b / g; return d === 1 ? String(n) : n + '/' + d; };
function mkFrac(topic, q, a, b, expl, hint) {
  const correct = simp(a, b), wrong = new Set([simp(b - a, b)]);
  for (let t = 0; t < 120 && wrong.size < 8; t++) {
    const na = a + ri(-2, 2), nb = b + ri(-2, 3);
    if (nb <= 0 || na < 0 || na > nb) continue;
    wrong.add(simp(na, nb));
  }
  return mkText(topic, q, correct, [...wrong], expl, hint);
}

// ---------- generators ----------
const G = {};

G['Percentages'] = [
  () => { const x = pick([5, 10, 15, 20, 25, 30, 35, 40, 45, 60, 75, 80]), y = 20 * ri(2, 150), a = (x * y) / 100;
    return mk('Percentages', `What is ${x}% of ${y}?`, a, `${x}% of ${y} = ${x}/100 × ${y} = ${a}.`, 'Convert the percentage into a fraction out of 100.'); },
  () => { const a = 10 * ri(1, 6), b = 10 * ri(1, 6), n = a - b - (a * b) / 100;
    return mk('Percentages', `The price of an article is first increased by ${a}% and then decreased by ${b}%. What is the net percentage change? (A positive answer means an increase.)`, n,
      `Net change = a − b − ab/100 = ${a} − ${b} − ${(a * b) / 100} = ${fmt(n)}%.`, 'Use net change = a − b − ab/100 for an increase of a% followed by a decrease of b%.', { unit: '%', neg: true }); },
  () => { const p = pick([5, 10, 15, 20, 25, 30, 40, 50]), o = 20 * ri(2, 100), N = (o * (100 + p)) / 100;
    return mk('Percentages', `After a ${p}% increase, a number becomes ${N}. What was the original number?`, o, `Original × (100 + ${p})/100 = ${N}, so original = ${N} × 100/${100 + p} = ${o}.`, 'The new value is (100 + p)% of the original.'); },
  () => { const p = pick([30, 35, 40, 45, 50, 60]), T = 20 * ri(5, 100), pass = (p * T) / 100, f = ri(1, Math.min(30, pass - 1)), m = pass - f;
    return mk('Percentages', `A student needs ${p}% marks to pass. He scored ${m} marks and failed by ${f} marks. What are the maximum marks?`, T,
      `Passing marks = ${m} + ${f} = ${pass}. This is ${p}% of the total, so total = ${pass} × 100/${p} = ${T}.`, 'Passing marks = marks scored + marks short.'); },
  () => { const r = pick([10, 20, 30, 40]), k = ri(2, 120), P = 100 * k, a = (k * (100 + r) * (100 + r)) / 100;
    return mk('Percentages', `The population of a town is ${P}. It grows by ${r}% every year. What will the population be after 2 years?`, a,
      `After 2 years = ${P} × (1 + ${r}/100)² = ${a}.`, 'Multiply by (1 + r/100) once for each year.'); },
  () => { const p = 5 * ri(1, 19), b = 20 * ri(1, 60), a = (p * b) / 100;
    return mk('Percentages', `${a} is what percent of ${b}?`, p, `(${a}/${b}) × 100 = ${p}%.`, 'Percent = part/whole × 100.', { unit: '%' }); },
  () => { const p = pick([25, 60, 100, 150, 200, 300, 400]), a = (100 * p) / (100 + p);
    return mk('Percentages', `If A's salary is ${p}% more than B's, then B's salary is what percent less than A's?`, a,
      `Reduction = p/(100 + p) × 100 = ${p}/${100 + p} × 100 = ${fmt(a)}%.`, 'Take B = 100, so A = 100 + p. Then compare B with A.', { unit: '%', dec: true }); },
];

G['Profit and Loss'] = [
  () => { const cp = 20 * ri(5, 150), p = 5 * ri(1, 10), sp = (cp * (100 + p)) / 100;
    return mk('Profit and Loss', `An article is bought for ₹${cp} and sold at a profit of ${p}%. What is the selling price?`, sp, `SP = ${cp} × (100 + ${p})/100 = ₹${sp}.`, 'SP = CP × (100 + profit%)/100.', { pre: '₹' }); },
  () => { const cp = 20 * ri(5, 150), p = 5 * ri(1, 9), sp = (cp * (100 + p)) / 100;
    return mk('Profit and Loss', `A trader sells an article for ₹${sp} and earns a profit of ${p}%. What is the cost price?`, cp, `CP = ${sp} × 100/(100 + ${p}) = ₹${cp}.`, 'CP = SP × 100/(100 + profit%).', { pre: '₹' }); },
  () => { const cp = 20 * ri(5, 150), l = 5 * ri(1, 8), sp = (cp * (100 - l)) / 100;
    return mk('Profit and Loss', `An article bought for ₹${cp} is sold at a loss of ${l}%. What is the selling price?`, sp, `SP = ${cp} × (100 − ${l})/100 = ₹${sp}.`, 'SP = CP × (100 − loss%)/100.', { pre: '₹' }); },
  () => { const m = 100 * ri(2, 60), d = 5 * ri(1, 10), sp = (m * (100 - d)) / 100;
    return mk('Profit and Loss', `A shirt has a marked price of ₹${m}. After a discount of ${d}%, what is the selling price?`, sp, `SP = ${m} × (100 − ${d})/100 = ₹${sp}.`, 'Discount is always taken on the marked price.', { pre: '₹' }); },
  () => { const cp = 20 * ri(5, 100), p = 5 * ri(1, 12), sp = (cp * (100 + p)) / 100;
    return mk('Profit and Loss', `An item bought for ₹${cp} is sold for ₹${sp}. Find the profit percent.`, p, `Profit = ${sp} − ${cp} = ${sp - cp}. Profit% = ${sp - cp}/${cp} × 100 = ${p}%.`, 'Profit% = profit/CP × 100.', { unit: '%' }); },
  () => { const c = 400 * ri(1, 30), p1 = pick([10, 20, 25, 50]), p2 = pick([10, 20, 25, 40]), x = (c * (100 + p1) * (100 + p2)) / 10000;
    return mk('Profit and Loss', `A sells an article to B at a profit of ${p1}%, and B sells it to C at a profit of ${p2}%. If C pays ₹${x}, what did A pay for it?`, c,
      `A's cost = ${x} × 100/${100 + p2} × 100/${100 + p1} = ₹${c}.`, 'Work backwards from C to B to A.', { pre: '₹' }); },
  () => { const cp = 50 * ri(4, 80), p = 5 * ri(2, 10), d = 5 * ri(1, 8), mp = (cp * (100 + p)) / 100, sp = (mp * (100 - d)) / 100, pr = sp - cp;
    return mk('Profit and Loss', `A shopkeeper marks an article ${p}% above its cost price of ₹${cp} and then gives a discount of ${d}%. What is his profit or loss in rupees? (A negative answer means loss.)`, pr,
      `Marked price = ₹${mp}. Selling price = ₹${sp}. Result = ${sp} − ${cp} = ${pr}.`, 'Find the marked price first, then the selling price.', { pre: '₹', neg: true, dec: true }); },
];

G['Simple and Compound Interest'] = [
  () => { const P = 100 * ri(5, 300), r = ri(3, 15), t = ri(1, 8), si = (P * r * t) / 100;
    return mk('Simple and Compound Interest', `Find the simple interest on ₹${P} at ${r}% per annum for ${t} years.`, si, `SI = P × r × t/100 = ${P} × ${r} × ${t}/100 = ₹${si}.`, 'SI = Prt/100.', { pre: '₹' }); },
  () => { const P = 100 * ri(5, 300), r = ri(3, 15), t = ri(2, 8), si = (P * r * t) / 100;
    return mk('Simple and Compound Interest', `A sum of ₹${P} earns simple interest of ₹${si} in ${t} years. What is the rate of interest per annum?`, r, `r = SI × 100/(P × t) = ${si} × 100/(${P} × ${t}) = ${r}%.`, 'Rearrange SI = Prt/100 for r.', { unit: '%' }); },
  () => { const P = 100 * ri(5, 300), r = ri(3, 15), t = ri(1, 8), a = P + (P * r * t) / 100;
    return mk('Simple and Compound Interest', `What is the total amount on ₹${P} at ${r}% simple interest per annum after ${t} years?`, a, `Amount = P + SI = ${P} + ${(P * r * t) / 100} = ₹${a}.`, 'Amount = Principal + Interest.', { pre: '₹' }); },
  () => { const P = 100 * ri(5, 300), r = ri(3, 15), t = ri(2, 8), si = (P * r * t) / 100;
    return mk('Simple and Compound Interest', `In how many years will ₹${P} earn ₹${si} as simple interest at ${r}% per annum?`, t, `t = SI × 100/(P × r) = ${si} × 100/(${P} × ${r}) = ${t} years.`, 'Rearrange SI = Prt/100 for t.', { unit: ' years' }); },
  () => { const r = ri(4, 15), t = ri(2, 8), P = 100 * ri(5, 300), si = (P * r * t) / 100;
    return mk('Simple and Compound Interest', `Simple interest of ₹${si} is earned in ${t} years at ${r}% per annum. What is the principal?`, P, `P = SI × 100/(r × t) = ${si} × 100/(${r} × ${t}) = ₹${P}.`, 'Rearrange SI = Prt/100 for P.', { pre: '₹' }); },
  () => { const a = ri(1, 40), b = ri(1, 3), P = 100 * a, r = 10 * b, ci = a * b * (20 + b);
    return mk('Simple and Compound Interest', `Find the compound interest on ₹${P} for 2 years at ${r}% per annum, compounded annually.`, ci,
      `Amount = ${P} × (1 + ${r}/100)² = ${P + ci}. CI = ${P + ci} − ${P} = ₹${ci}.`, 'CI = P(1 + r/100)ⁿ − P.', { pre: '₹' }); },
  () => { const k = 5 * ri(1, 8), m = ri(1, 40), P = 400 * m, d = k * k * m;
    return mk('Simple and Compound Interest', `What is the difference between compound interest and simple interest on ₹${P} for 2 years at ${k}% per annum?`, d,
      `For 2 years, difference = P × (r/100)² = ${P} × (${k}/100)² = ₹${d}.`, 'For 2 years, CI − SI = P(r/100)².', { pre: '₹' }); },
];

G['Ratio and Proportion'] = [
  () => { const a = ri(1, 9), b = ri(1, 9); if (a === b || gcd(a, b) !== 1) return null; const k = ri(2, 80), T = k * (a + b);
    return mk('Ratio and Proportion', `Divide ₹${T} between A and B in the ratio ${a}:${b}. How much does A get?`, k * a, `One part = ${T}/${a + b} = ${k}. A gets ${a} × ${k} = ₹${k * a}.`, 'Divide the total by the sum of the ratio parts.', { pre: '₹' }); },
  () => { const a = ri(1, 6), b = ri(1, 6), c = ri(1, 6); if (a === b || b === c || a === c) return null; const k = ri(2, 60), T = k * (a + b + c);
    return mk('Ratio and Proportion', `₹${T} is divided among A, B and C in the ratio ${a}:${b}:${c}. What is B's share?`, k * b, `One part = ${T}/${a + b + c} = ${k}. B gets ${b} × ${k} = ₹${k * b}.`, 'Find the value of one ratio part first.', { pre: '₹' }); },
  () => { const a = ri(1, 9), b = ri(1, 9); if (a === b || gcd(a, b) !== 1) return null; const k = ri(2, 60), T = k * (a + b);
    return mk('Ratio and Proportion', `Two numbers are in the ratio ${a}:${b} and their sum is ${T}. What is the larger number?`, k * Math.max(a, b), `One part = ${T}/${a + b} = ${k}. Larger = ${Math.max(a, b)} × ${k} = ${k * Math.max(a, b)}.`, 'Sum of parts divides the total.'); },
  () => { const p = ri(2, 50), n = ri(2, 20), m = ri(n + 1, 60);
    return mk('Ratio and Proportion', `If ${n} pens cost ₹${p * n}, how much will ${m} pens cost?`, p * m, `One pen costs ${p * n}/${n} = ₹${p}. ${m} pens cost ₹${p * m}.`, 'Find the unit price first.', { pre: '₹' }); },
  () => { const a = ri(2, 9), b = a * ri(2, 6), c = ri(2, 15), x = (b * c) / a;
    return mk('Ratio and Proportion', `Find the fourth proportional to ${a}, ${b} and ${c}.`, x, `a : b = c : x, so x = b × c/a = ${b} × ${c}/${a} = ${x}.`, 'If a : b = c : x then x = bc/a.'); },
];

G['Time and Work'] = [
  () => { const u = ri(1, 4), v = ri(1, 4), s = ri(1, 3), x = v * (u + v) * s, y = u * (u + v) * s, t = u * v * s;
    return mk('Time and Work', `A can complete a piece of work in ${x} days and B can complete it in ${y} days. Working together, in how many days will they finish it?`, t,
      `Together in 1 day = 1/${x} + 1/${y}. Time = ${x} × ${y}/(${x} + ${y}) = ${t} days.`, 'Add the work done per day.', { unit: ' days' }); },
  () => { const M = pick([4, 5, 6, 8, 10, 12, 15, 20]), D = pick([6, 8, 9, 10, 12, 15, 18, 20, 24, 30]), W = M * D, divs = [];
    for (let n = 2; n <= 60; n++) if (W % n === 0 && n !== M) divs.push(n);
    const N = pick(divs), e = W / N;
    return mk('Time and Work', `${M} men can complete a job in ${D} days. How many days will ${N} men take to complete the same job?`, e, `Total work = ${M} × ${D} = ${W} man-days. Days = ${W}/${N} = ${e}.`, 'Man-days stay constant.', { unit: ' days' }); },
  () => { const r = pick([2, 3, 4]), t = ri(4, 30);
    return mk('Time and Work', `A is ${r} times as efficient as B. Working together they finish a job in ${t} days. How many days will B alone take?`, (r + 1) * t,
      `Together they do ${r + 1} units per day (A = ${r}, B = 1). Total work = ${(r + 1) * t}. B alone takes ${(r + 1) * t} days.`, 'Take B\'s daily work as 1 unit.', { unit: ' days' }); },
  () => { const a = ri(1, 4), b = ri(a + 1, 5), m = ri(1, 4), x = a * (b - a) * m, y = b * (b - a) * m, t = a * b * m;
    return mk('Time and Work', `A pipe can fill a tank in ${x} hours and another pipe can empty it in ${y} hours. If both are opened together, in how many hours will the empty tank be filled?`, t,
      `Net rate = 1/${x} − 1/${y}. Time = ${x} × ${y}/(${y} − ${x}) = ${t} hours.`, 'Net rate = filling rate − emptying rate.', { unit: ' hours' }); },
  () => { const a = ri(1, 4), b = ri(1, 4), s = ri(1, 3), x = b * (a + b) * s, y = a * (a + b) * s, t = a * b * s;
    return mk('Time and Work', `A and B can together finish a job in ${t} days. A alone takes ${x} days. How many days will B alone take?`, y,
      `B's rate = 1/${t} − 1/${x}. So B alone takes ${y} days.`, 'Subtract A\'s daily work from the combined daily work.', { unit: ' days' }); },
];

G['Time Speed Distance'] = [
  () => { const s = 5 * ri(4, 24), t = ri(2, 12), kind = ri(0, 2);
    if (kind === 0) return mk('Time Speed Distance', `A car travels at ${s} km/h for ${t} hours. How far does it travel?`, s * t, `Distance = ${s} × ${t} = ${s * t} km.`, 'Distance = speed × time.', { unit: ' km' });
    if (kind === 1) return mk('Time Speed Distance', `A cyclist covers ${s * t} km in ${t} hours. What is the average speed?`, s, `Speed = ${s * t}/${t} = ${s} km/h.`, 'Speed = distance/time.', { unit: ' km/h' });
    return mk('Time Speed Distance', `How many hours will a bus travelling at ${s} km/h take to cover ${s * t} km?`, t, `Time = ${s * t}/${s} = ${t} hours.`, 'Time = distance/speed.', { unit: ' hours' }); },
  () => { const a = ri(1, 6), b = ri(1, 6); if (a === b) return null; const k = ri(1, 4), v1 = a * (a + b) * k, v2 = b * (a + b) * k, avg = 2 * a * b * k;
    return mk('Time Speed Distance', `A man travels a certain distance at ${v1} km/h and returns the same distance at ${v2} km/h. What is his average speed for the whole journey?`, avg,
      `Average speed = 2 × ${v1} × ${v2}/(${v1} + ${v2}) = ${avg} km/h.`, 'For equal distances, average speed = 2xy/(x + y).', { unit: ' km/h' }); },
  () => { const v = 18 * ri(2, 8), t = ri(3, 30), L = (5 * v * t) / 18;
    return mk('Time Speed Distance', `A train running at ${v} km/h crosses a pole in ${t} seconds. What is the length of the train in metres?`, L,
      `Speed = ${v} × 5/18 = ${(5 * v) / 18} m/s. Length = ${(5 * v) / 18} × ${t} = ${L} m.`, 'Convert km/h to m/s by multiplying by 5/18.', { unit: ' m' }); },
  () => { const w = ri(2, 8), t = ri(3, 15), tot = 5 * w * t, v1 = ri(5, 18 * w - 5), v2 = 18 * w - v1, l1 = ri(10, tot - 10), l2 = tot - l1;
    return mk('Time Speed Distance', `Two trains of lengths ${l1} m and ${l2} m run in opposite directions at ${v1} km/h and ${v2} km/h. In how many seconds will they cross each other completely?`, t,
      `Relative speed = ${v1 + v2} km/h = ${5 * w} m/s. Time = (${l1} + ${l2})/${5 * w} = ${t} s.`, 'Add the speeds for opposite directions and add the lengths.', { unit: ' s' }); },
  () => { const b = ri(5, 20), s = ri(1, b - 1), D = b + s, U = b - s;
    return ri(0, 1)
      ? mk('Time Speed Distance', `A boat goes downstream at ${D} km/h and upstream at ${U} km/h. What is the speed of the boat in still water?`, b, `Still water speed = (${D} + ${U})/2 = ${b} km/h.`, 'Boat speed = (downstream + upstream)/2.', { unit: ' km/h' })
      : mk('Time Speed Distance', `A boat goes downstream at ${D} km/h and upstream at ${U} km/h. What is the speed of the stream?`, s, `Stream speed = (${D} − ${U})/2 = ${s} km/h.`, 'Stream speed = (downstream − upstream)/2.', { unit: ' km/h' }); },
  () => { const a = ri(20, 70), b = ri(20, 70), t = ri(2, 9), d = (a + b) * t;
    return mk('Time Speed Distance', `Two cars start at the same time from places ${d} km apart and drive towards each other at ${a} km/h and ${b} km/h. After how many hours will they meet?`, t,
      `Relative speed = ${a} + ${b} = ${a + b} km/h. Time = ${d}/${a + b} = ${t} hours.`, 'Towards each other: add the speeds.', { unit: ' hours' }); },
  () => { const v = 18 * ri(1, 12);
    return mk('Time Speed Distance', `Convert ${v} km/h into m/s.`, (5 * v) / 18, `${v} × 5/18 = ${(5 * v) / 18} m/s.`, 'Multiply by 5/18.', { unit: ' m/s' }); },
];

G['Averages'] = [
  () => { const n = ri(4, 10), avg = ri(10, 60); for (let t = 0; t < 60; t++) { const x = ri(1, n * avg - 1); if ((n * avg - x) % (n - 1) === 0) { const na = (n * avg - x) / (n - 1);
    return mk('Averages', `The average of ${n} numbers is ${avg}. If one of the numbers, ${x}, is removed, what is the average of the remaining numbers?`, na, `Sum = ${n} × ${avg} = ${n * avg}. Remaining sum = ${n * avg - x}. New average = ${n * avg - x}/${n - 1} = ${na}.`, 'Use sum = average × count.'); } } return null; },
  () => { const n = 2 * ri(2, 50) + 1;
    return mk('Averages', `What is the average of the first ${n} natural numbers?`, (n + 1) / 2, `Average of first n natural numbers = (n + 1)/2 = ${(n + 1) / 2}.`, 'Average = (n + 1)/2.'); },
  () => { const n = ri(5, 60);
    return ri(0, 1)
      ? mk('Averages', `What is the average of the first ${n} even natural numbers?`, n + 1, `Sum of first n even numbers = n(n + 1). Average = n + 1 = ${n + 1}.`, 'Sum of first n even numbers is n(n + 1).')
      : mk('Averages', `What is the average of the first ${n} odd natural numbers?`, n, `Sum of first n odd numbers = n². Average = n = ${n}.`, 'Sum of first n odd numbers is n².'); },
  () => { const n = ri(5, 25), a = ri(20, 60), d = ri(1, 4), x = a + d * (n + 1);
    return mk('Averages', `The average age of ${n} persons is ${a} years. When a new person joins the group, the average increases by ${d} year${d > 1 ? 's' : ''}. What is the age of the new person?`, x,
      `New person's age = old average + increase × (n + 1) = ${a} + ${d} × ${n + 1} = ${x}.`, 'New member\'s age = old average + rise × new count.', { unit: ' years' }); },
  () => { const n1 = ri(5, 20), n2 = ri(5, 20), a1 = ri(20, 80); for (let t = 0; t < 60; t++) { const a2 = ri(20, 80); if ((n1 * a1 + n2 * a2) % (n1 + n2) === 0) { const A = (n1 * a1 + n2 * a2) / (n1 + n2);
    return mk('Averages', `The average marks of ${n1} students is ${a1} and of another ${n2} students is ${a2}. What is the average marks of all ${n1 + n2} students?`, A, `Total = ${n1} × ${a1} + ${n2} × ${a2} = ${n1 * a1 + n2 * a2}. Average = ${n1 * a1 + n2 * a2}/${n1 + n2} = ${A}.`, 'Combine the totals, then divide by the total count.'); } } return null; },
  () => { const avg = ri(10, 60), a = ri(1, 80), b = ri(1, 80), c = ri(1, 80), d = ri(1, 80), x = 5 * avg - (a + b + c + d);
    if (x <= 0) return null;
    return mk('Averages', `The average of five numbers is ${avg}. Four of them are ${a}, ${b}, ${c} and ${d}. What is the fifth number?`, x, `Total = 5 × ${avg} = ${5 * avg}. Fifth = ${5 * avg} − ${a + b + c + d} = ${x}.`, 'Total = average × 5.'); },
];

const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79];
G['Number Series'] = [
  () => { const a = ri(1, 50), d = ri(2, 15), s = [0, 1, 2, 3, 4].map(i => a + i * d);
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, a + 5 * d, `Each term increases by ${d}. Next = ${s[4]} + ${d} = ${a + 5 * d}.`, 'Look at the difference between terms.'); },
  () => { const a = ri(1, 6), r = ri(2, 4), s = [0, 1, 2, 3, 4].map(i => a * r ** i);
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, a * r ** 5, `Each term is multiplied by ${r}. Next = ${s[4]} × ${r} = ${a * r ** 5}.`, 'Check the ratio between terms.'); },
  () => { const n = ri(1, 12), c = ri(0, 5), s = [0, 1, 2, 3, 4].map(i => (n + i) ** 2 + c);
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, (n + 5) ** 2 + c, `The terms are squares${c ? ` plus ${c}` : ''}. Next = ${n + 5}²${c ? ` + ${c}` : ''} = ${(n + 5) ** 2 + c}.`, 'Check whether the terms are squares.'); },
  () => { const n = ri(1, 8), s = [0, 1, 2, 3, 4].map(i => (n + i) ** 3);
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, (n + 5) ** 3, `The terms are cubes of consecutive numbers. Next = ${n + 5}³ = ${(n + 5) ** 3}.`, 'Check whether the terms are cubes.'); },
  () => { const a = ri(1, 40), x = ri(2, 9), y = ri(2, 9); if (x === y) return null; const s = [a]; for (let i = 0; i < 5; i++) s.push(s[i] + (i % 2 ? y : x));
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, s[5] + (5 % 2 ? y : x), `The series alternately adds ${x} and ${y}. Next = ${s[5]} + ${5 % 2 ? y : x} = ${s[5] + (5 % 2 ? y : x)}.`, 'Differences alternate between two values.'); },
  () => { const a = ri(1, 30), d = ri(1, 4), s = [a]; for (let i = 0; i < 5; i++) s.push(s[i] + d * (i + 1)); const nx = s[5] + d * 6;
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, nx, `Differences are ${d}, ${2 * d}, ${3 * d}, ${4 * d}, ${5 * d}, so the next difference is ${6 * d}. Next = ${s[5]} + ${6 * d} = ${nx}.`, 'The differences themselves form a pattern.'); },
  () => { const a = ri(1, 9), b = ri(1, 9), s = [a, b]; for (let i = 2; i < 7; i++) s.push(s[i - 1] + s[i - 2]);
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, s[5] + s[6], `Each term is the sum of the previous two. Next = ${s[5]} + ${s[6]} = ${s[5] + s[6]}.`, 'Try adding consecutive terms.'); },
  () => { const i = ri(0, 14), s = primes.slice(i, i + 5);
    return mk('Number Series', `Find the next number in the series: ${s.join(', ')}, ?`, primes[i + 5], `These are consecutive prime numbers. The next prime is ${primes[i + 5]}.`, 'Think of prime numbers.'); },
  () => { const a = ri(2, 20), d = ri(2, 12), s = [0, 1, 2, 3, 4, 5].map(i => a + i * d), k = ri(1, 4), miss = s[k];
    const shown = s.map((v, i) => (i === k ? '?' : v)).join(', ');
    return mk('Number Series', `Find the missing number in the series: ${shown}`, miss, `The series increases by ${d} each time, so the missing number is ${miss}.`, 'Use the constant difference.'); },
];

G['Number System'] = [
  () => { const g = ri(2, 12), a = ri(2, 12), b = ri(2, 12); if (a === b || gcd(a, b) !== 1) return null;
    return ri(0, 1)
      ? mk('Number System', `Find the HCF of ${g * a} and ${g * b}.`, g, `${g * a} = ${g} × ${a} and ${g * b} = ${g} × ${b}, where ${a} and ${b} share no common factor. HCF = ${g}.`, 'Factor out the largest common factor.')
      : mk('Number System', `Find the LCM of ${g * a} and ${g * b}.`, g * a * b, `${g * a} = ${g} × ${a} and ${g * b} = ${g} × ${b}. LCM = ${g} × ${a} × ${b} = ${g * a * b}.`, 'LCM = product/HCF.'); },
  () => { const x = ri(2, 9), y = ri(10, 400), ans = modpow(x, y, 10);
    return mkText('Number System', `What is the unit digit of ${x}^${y}?`, String(ans), [...Array(10).keys()].map(String), `Unit digits of powers of ${x} repeat in a cycle. ${x}^${y} ends in ${ans}.`, 'Find the cycle of unit digits.'); },
  () => { const N = ri(100, 2000), k = ri(3, 17), a = Math.floor(N / k);
    return mk('Number System', `How many numbers from 1 to ${N} are divisible by ${k}?`, a, `Count = floor(${N}/${k}) = ${a}.`, 'Divide and take the integer part.'); },
  () => { const a = ri(50, 500), b = ri(50, 500), m = ri(5, 13), r = ((a % m) * (b % m)) % m;
    return mkText('Number System', `What is the remainder when ${a} × ${b} is divided by ${m}?`, String(r), [...Array(m).keys()].map(String), `${a} leaves ${a % m} and ${b} leaves ${b % m}. Product of remainders = ${(a % m) * (b % m)}, which leaves ${r} on division by ${m}.`, 'Multiply the individual remainders first.'); },
  () => { const n = ri(10, 200);
    return mk('Number System', `What is the sum of the first ${n} natural numbers?`, (n * (n + 1)) / 2, `Sum = n(n + 1)/2 = ${n} × ${n + 1}/2 = ${(n * (n + 1)) / 2}.`, 'Use n(n + 1)/2.'); },
  () => { const n = ri(5, 30), s = (n * (n + 1) * (2 * n + 1)) / 6;
    return mk('Number System', `What is the sum of the squares of the first ${n} natural numbers?`, s, `Sum = n(n + 1)(2n + 1)/6 = ${n} × ${n + 1} × ${2 * n + 1}/6 = ${s}.`, 'Use n(n + 1)(2n + 1)/6.'); },
  () => { const n = ri(10, 250); let z = 0; for (let p = 5; p <= n; p *= 5) z += Math.floor(n / p);
    return mk('Number System', `How many trailing zeros are there in ${n}! ?`, z, `Count the factors of 5: floor(${n}/5) + floor(${n}/25) + floor(${n}/125) + ... = ${z}.`, 'Each trailing zero needs one factor 2 and one factor 5.'); },
  () => { const m = ri(5, 19); let N = ri(100, 999); if (N % m === 0) N++; const a = m - (N % m);
    return mk('Number System', `What is the smallest number that must be added to ${N} so that the result is divisible by ${m}?`, a, `${N} leaves remainder ${N % m} when divided by ${m}. Add ${m} − ${N % m} = ${a}.`, 'Find the remainder first.'); },
  () => { const A = ri(51, 150), B = ri(10, 49);
    return mk('Number System', `Evaluate ${A}² − ${B}².`, A * A - B * B, `A² − B² = (A + B)(A − B) = ${A + B} × ${A - B} = ${A * A - B * B}.`, 'Use a² − b² = (a + b)(a − b).'); },
];

const WORDS = ['PLANET', 'MOBILE', 'PYTHON', 'ORANGE', 'FLOWER', 'BRIGHT', 'SILVER', 'JUNGLE', 'LEVEL', 'BANANA', 'APPLE', 'BOOK', 'COFFEE', 'SUCCESS', 'COMMITTEE', 'LETTER', 'GARDEN', 'MARKET', 'DOCTOR', 'RANDOM', 'CIRCLE', 'TRIANGLE', 'DAUGHTER', 'MISSISSIPPI', 'PEPPER', 'BALLOON', 'ENGINEER', 'ALGORITHM', 'COMPUTER', 'KEYBOARD'];
G['Permutation and Combination'] = [
  () => { const n = ri(5, 14), r = ri(2, Math.min(5, n - 2)), c = comb(n, r);
    return mk('Permutation and Combination', `In how many ways can a committee of ${r} people be chosen from ${n} people?`, c, `C(${n}, ${r}) = ${n}!/(${r}! × ${n - r}!) = ${c}.`, 'Order does not matter, so use combinations.'); },
  () => { const n = ri(5, 12), r = ri(2, 4); let p = 1; for (let i = 0; i < r; i++) p *= n - i;
    return mk('Permutation and Combination', `In how many ways can ${r} books be arranged on a shelf if they are chosen from ${n} different books?`, p, `P(${n}, ${r}) = ${n} × ${n - 1}${r > 2 ? ' × ...' : ''} = ${p}.`, 'Order matters, so use permutations.'); },
  () => { const w = pick(WORDS), cnt = {}; for (const ch of w) cnt[ch] = (cnt[ch] || 0) + 1;
    let ans = fact(w.length); Object.values(cnt).forEach(c => (ans /= fact(c)));
    const reps = Object.entries(cnt).filter(([, c]) => c > 1).map(([ch, c]) => `${ch} repeats ${c} times`);
    return mk('Permutation and Combination', `How many different arrangements can be made using all the letters of the word ${w}?`, ans, `${w.length}!${reps.length ? ' divided by the factorials of repeated letters (' + reps.join(', ') + ')' : ''} = ${ans}.`, 'Divide by the factorial of each repeated letter count.'); },
  () => { const m = ri(4, 9), w = ri(3, 8), a = ri(1, Math.min(3, m)), b = ri(1, Math.min(3, w)), c = comb(m, a) * comb(w, b);
    const men = a === 1 ? '1 man' : `${a} men`, women = b === 1 ? '1 woman' : `${b} women`;
    return mk('Permutation and Combination', `A team of ${men} and ${women} has to be chosen from ${m} men and ${w} women. In how many ways can this be done?`, c,
      `C(${m}, ${a}) × C(${w}, ${b}) = ${comb(m, a)} × ${comb(w, b)} = ${c}.`, 'Choose the men and the women separately and multiply.'); },
  () => { const n = ri(5, 40);
    return mk('Permutation and Combination', `At a meeting, each of ${n} people shakes hands exactly once with every other person. How many handshakes take place?`, comb(n, 2), `Handshakes = C(${n}, 2) = ${n} × ${n - 1}/2 = ${comb(n, 2)}.`, 'Each pair shakes hands once.'); },
  () => { const n = ri(4, 9);
    return mk('Permutation and Combination', `In how many ways can ${n} people be seated around a circular table?`, fact(n - 1), `Circular arrangements = (n − 1)! = ${n - 1}! = ${fact(n - 1)}.`, 'Fix one person and arrange the rest.'); },
  () => { const k = ri(5, 9), p = k * (k - 1) * (k - 2);
    return mk('Permutation and Combination', `How many 3-digit numbers can be formed using the digits 1 to ${k} without repeating any digit?`, p, `${k} × ${k - 1} × ${k - 2} = ${p}.`, 'Fill the hundreds, tens and units places one by one.'); },
  () => { const n = ri(6, 30);
    return mk('Permutation and Combination', `How many diagonals does a polygon with ${n} sides have?`, (n * (n - 3)) / 2, `Diagonals = n(n − 3)/2 = ${n} × ${n - 3}/2 = ${(n * (n - 3)) / 2}.`, 'Use n(n − 3)/2.'); },
];

G['Probability'] = [
  () => { const s = ri(2, 12), f = 6 - Math.abs(s - 7);
    return mkFrac('Probability', `Two fair dice are rolled. What is the probability that the sum of the numbers is ${s}?`, f, 36, `There are ${f} ways to get a sum of ${s} out of 36 equally likely outcomes. Probability = ${simp(f, 36)}.`, 'Count the favourable pairs out of 36.'); },
  () => { const n = ri(2, 6);
    return mkFrac('Probability', `${n} fair coins are tossed together. What is the probability of getting at least one head?`, 2 ** n - 1, 2 ** n, `P(no head) = 1/${2 ** n}. So P(at least one head) = 1 − 1/${2 ** n} = ${simp(2 ** n - 1, 2 ** n)}.`, 'Use the complement: 1 − P(no head).'); },
  () => { const n = ri(3, 7), k = ri(1, n - 1);
    return mkFrac('Probability', `A fair coin is tossed ${n} times. What is the probability of getting exactly ${k} head${k > 1 ? 's' : ''}?`, comb(n, k), 2 ** n, `P = C(${n}, ${k})/2^${n} = ${comb(n, k)}/${2 ** n} = ${simp(comb(n, k), 2 ** n)}.`, 'Favourable outcomes = C(n, k).'); },
  () => { const r = ri(2, 9), b = ri(2, 9), g = ri(0, 6), T = r + b + g;
    return mkFrac('Probability', `A bag contains ${r} red balls, ${b} blue balls${g ? ` and ${g} green balls` : ''}. One ball is drawn at random. What is the probability that it is red?`, r, T, `Total balls = ${T}. P(red) = ${r}/${T} = ${simp(r, T)}.`, 'Probability = favourable/total.'); },
  () => { const r = ri(2, 8), b = ri(2, 8), T = r + b;
    return mkFrac('Probability', `A bag has ${r} red and ${b} blue balls. Two balls are drawn at random without replacement. What is the probability that both are red?`, comb(r, 2), comb(T, 2), `P = C(${r}, 2)/C(${T}, 2) = ${comb(r, 2)}/${comb(T, 2)} = ${simp(comb(r, 2), comb(T, 2))}.`, 'Use combinations for both numerator and denominator.'); },
  () => { const N = ri(20, 100), k = ri(2, 9), f = Math.floor(N / k);
    return mkFrac('Probability', `A number is chosen at random from 1 to ${N}. What is the probability that it is a multiple of ${k}?`, f, N, `There are ${f} multiples of ${k} up to ${N}. P = ${f}/${N} = ${simp(f, N)}.`, 'Count the multiples first.'); },
  () => { const L = [['a king', 4], ['a heart', 13], ['a red card', 26], ['a face card (J, Q or K)', 12], ['a red ace', 2], ['a king or a queen', 8], ['a spade or an ace', 16], ['not a face card', 40], ['a black queen', 2], ['a diamond or a club', 26]], [t, f] = pick(L);
    return mkFrac('Probability', `One card is drawn at random from a standard pack of 52 cards. What is the probability of getting ${t}?`, f, 52, `There are ${f} favourable cards out of 52. P = ${simp(f, 52)}.`, 'Count the favourable cards out of 52.'); },
];

G['Ages'] = [
  () => { const x = ri(2, 5), s = ri(5, 20);
    return mk('Ages', `A father is ${x} times as old as his son. The sum of their ages is ${(x + 1) * s} years. What is the father's age?`, x * s, `Let son = s. Then s + ${x}s = ${(x + 1) * s}, so s = ${s}. Father = ${x} × ${s} = ${x * s} years.`, 'Write both ages in terms of the son\'s age.', { unit: ' years' }); },
  () => { const d = ri(10, 40), y = ri(2, d - 2);
    return mk('Ages', `A is ${d} years older than B. After ${y} years, A will be twice as old as B. What is B's present age?`, d - y, `A + ${y} = 2(B + ${y}) with A = B + ${d}. So B + ${d + y} = 2B + ${2 * y}, giving B = ${d - y}.`, 'Write A = B + difference and form the equation for the future.', { unit: ' years' }); },
  () => { const a = ri(1, 9), b = ri(1, 9); if (a === b) return null; const k = ri(3, 12);
    return mk('Ages', `The ages of two brothers are in the ratio ${a}:${b} and the sum of their ages is ${k * (a + b)} years. What is the age of the elder brother?`, k * Math.max(a, b), `One part = ${k * (a + b)}/${a + b} = ${k}. Elder = ${Math.max(a, b)} × ${k} = ${k * Math.max(a, b)} years.`, 'Divide the sum by the sum of the ratio parts.', { unit: ' years' }); },
  () => { const B = ri(5, 40), x = ri(2, 15), A = B + x;
    return mk('Ages', `A is ${x} years older than B and the sum of their ages is ${A + B} years. How old is A?`, A, `A = (sum + difference)/2 = (${A + B} + ${x})/2 = ${A} years.`, 'Larger = (sum + difference)/2.', { unit: ' years' }); },
  () => { const s = ri(5, 25), m = ri(3, 5), y = ri(3, 10);
    return mk('Ages', `A mother is ${m} times as old as her daughter, whose present age is ${s} years. What will be the mother's age after ${y} years?`, m * s + y, `Mother now = ${m} × ${s} = ${m * s}. After ${y} years = ${m * s + y} years.`, 'Find the present age first, then add the years.', { unit: ' years' }); },
];

G['Mixtures'] = [
  () => { for (let t = 0; t < 80; t++) { const p = pick([10, 20, 25, 30, 40, 50, 60, 75, 80]), x = ri(10, 80), y = ri(5, 60); if ((p * x) % (x + y) === 0) { const a = (p * x) / (x + y);
    return mk('Mixtures', `A ${x}-litre solution contains ${p}% alcohol. After adding ${y} litres of water, what is the percentage of alcohol in the new solution?`, a, `Alcohol = ${p}% of ${x} = ${(p * x) / 100} L. New volume = ${x + y} L. Percentage = ${(p * x) / 100}/${x + y} × 100 = ${a}%.`, 'The quantity of alcohol does not change.', { unit: '%' }); } } return null; },
  () => { const a = ri(1, 7), b = ri(1, 7); if (a === b) return null; const k = ri(2, 20), T = k * (a + b);
    return mk('Mixtures', `A ${T}-litre mixture contains milk and water in the ratio ${a}:${b}. How many litres of water does it contain?`, k * b, `One part = ${T}/${a + b} = ${k} L. Water = ${b} × ${k} = ${k * b} L.`, 'Divide by the sum of the ratio parts.', { unit: ' L' }); },
  () => { const p1 = ri(10, 40), pm = p1 + ri(2, 12), p2 = pm + ri(2, 12), x = p2 - pm, y = pm - p1, g = gcd(x, y), a = x / g, b = y / g;
    const correct = `${a}:${b}`;
    return mkText('Mixtures', `In what ratio must rice costing ₹${p1}/kg be mixed with rice costing ₹${p2}/kg so that the mixture is worth ₹${pm}/kg?`, correct, [`${b}:${a}`, `${a}:${b + 1}`, `${a + 1}:${b}`, `${a + 1}:${b + 1}`, `${Math.max(1, a - 1)}:${b}`], `By alligation, ratio = (${p2} − ${pm}) : (${pm} − ${p1}) = ${x}:${y}${x === a ? '' : ' = ' + correct}.`, 'Use the alligation rule: (dearer − mean) : (mean − cheaper).'); },
  () => { for (let t = 0; t < 80; t++) { const x = ri(2, 20), y = ri(2, 20), a = ri(10, 60), b = ri(10, 60); if ((x * a + y * b) % (x + y) === 0) { const m = (x * a + y * b) / (x + y);
    return mk('Mixtures', `${x} kg of sugar costing ₹${a}/kg is mixed with ${y} kg of sugar costing ₹${b}/kg. What is the cost per kg of the mixture?`, m, `Total cost = ${x} × ${a} + ${y} × ${b} = ${x * a + y * b}. Per kg = ${x * a + y * b}/${x + y} = ₹${m}.`, 'Total cost divided by total weight.', { pre: '₹' }); } } return null; },
];

const CW = ['CAT', 'DOG', 'BOOK', 'PEN', 'TREE', 'FISH', 'MILK', 'LAMP', 'SAND', 'RAIN', 'BIRD', 'CAKE', 'ROAD', 'STAR', 'MOON', 'GOLD', 'WIND', 'FARM', 'DOOR', 'SHIP'];
const shiftW = (w, k) => [...w].map(c => String.fromCharCode(((c.charCodeAt(0) - 65 + k + 26 * 10) % 26) + 65)).join('');
const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29]];
G['Logical Reasoning'] = [
  () => { const w1 = pick(CW), w2 = pick(CW); if (w1 === w2) return null; const k = ri(2, 6);
    return mkText('Logical Reasoning', `In a certain code language, ${w1} is written as ${shiftW(w1, k)}. How is ${w2} written in that code?`, shiftW(w2, k), [shiftW(w2, -k), shiftW(w2, k + 1), shiftW(w2, k - 1), shiftW(w2, k + 2)], `Each letter is moved ${k} place${k > 1 ? 's' : ''} forward in the alphabet. So ${w2} becomes ${shiftW(w2, k)}.`, 'Compare each letter of the given word with its code.'); },
  () => { const [a, b, c] = pick(triples), k = ri(1, 6), d1 = pick(['north', 'south']), d2 = pick(['east', 'west']);
    return mk('Logical Reasoning', `A man walks ${a * k} km towards the ${d1}, then turns ${d2} and walks ${b * k} km. How far is he from his starting point (in km)?`, c * k, `Distance = √(${a * k}² + ${b * k}²) = ${c * k} km.`, 'The two legs form a right angle. Use Pythagoras.', { unit: ' km' }); },
  () => { const N = ri(20, 80), r = ri(5, N - 5);
    return mk('Logical Reasoning', `In a class of ${N} students, Ravi's rank from the top is ${r}. What is his rank from the bottom?`, N - r + 1, `Rank from bottom = ${N} − ${r} + 1 = ${N - r + 1}.`, 'Rank from bottom = total − rank from top + 1.'); },
  () => { const p = ri(3, 25), q = ri(3, 25);
    return mk('Logical Reasoning', `In a row, Meena is ${ord(p)} from the left end and ${ord(q)} from the right end. How many people are in the row?`, p + q - 1, `Total = ${p} + ${q} − 1 = ${p + q - 1}.`, 'Meena is counted in both positions.'); },
  () => { const w = pick(['CAT', 'DOG', 'BOOK', 'CODE', 'LOGIC', 'EXAM', 'PLACE', 'SKILL', 'RESUME', 'OFFER', 'TEAM', 'GROUP']), s = [...w].reduce((t, c) => t + c.charCodeAt(0) - 64, 0);
    return mk('Logical Reasoning', `If A = 1, B = 2, C = 3, ... and Z = 26, what is the sum of the values of the letters in the word ${w}?`, s, `${[...w].map(c => `${c}=${c.charCodeAt(0) - 64}`).join(', ')}. Sum = ${s}.`, 'Add the alphabet positions of each letter.'); },
];

G['Calendar and Clock'] = [
  () => { const d0 = ri(0, 6), n = ri(10, 500), r = DAYS[(d0 + n) % 7];
    return mkText('Calendar and Clock', `Today is ${DAYS[d0]}. What day of the week will it be after ${n} days?`, r, DAYS.filter(d => d !== r), `${n} days = ${Math.floor(n / 7)} weeks and ${n % 7} odd day${n % 7 === 1 ? '' : 's'}. ${DAYS[d0]} + ${n % 7} = ${r}.`, 'Divide by 7 and use the remainder.'); },
  () => { const d1 = ri(0, 6), n = ri(8, 30), r = DAYS[(d1 + n - 1) % 7];
    return mkText('Calendar and Clock', `If the 1st of a month falls on a ${DAYS[d1]}, on which day does the ${ord(n)} of that month fall?`, r, DAYS.filter(d => d !== r), `${n - 1} days after the 1st leaves ${(n - 1) % 7} odd days. ${DAYS[d1]} + ${(n - 1) % 7} = ${r}.`, 'Count the days after the 1st and take the remainder on division by 7.'); },
  () => { const h = ri(1, 12), m = 5 * ri(0, 11); let a = Math.abs(30 * (h % 12) - 5.5 * m); if (a > 180) a = 360 - a;
    return mk('Calendar and Clock', `What is the smaller angle between the hour hand and the minute hand of a clock at ${h}:${String(m).padStart(2, '0')}?`, a, `Angle = |30 × ${h % 12} − 5.5 × ${m}| = ${fmt(Math.abs(30 * (h % 12) - 5.5 * m))}°${a !== Math.abs(30 * (h % 12) - 5.5 * m) ? `, and the smaller angle is 360 − that = ${fmt(a)}°` : ''}.`, 'Angle = |30H − 5.5M|.', { unit: '°', dec: true }); },
];

G['Algebra'] = [
  () => { const x = ri(2, 25), a = ri(2, 9), b = ri(1, 40), c = a * x + b;
    return mk('Algebra', `If ${a}x + ${b} = ${c}, find x.`, x, `${a}x = ${c} − ${b} = ${c - b}, so x = ${x}.`, 'Isolate x step by step.'); },
  () => { const B = ri(5, 60), A = B + ri(1, 30);
    return mk('Algebra', `The sum of two numbers is ${A + B} and their difference is ${A - B}. What is the larger number?`, A, `Larger = (sum + difference)/2 = (${A + B} + ${A - B})/2 = ${A}.`, 'Add the two equations.'); },
  () => { const x = ri(1, 12), y = ri(1, 12), s = x + y, p = x * y;
    return mk('Algebra', `If x + y = ${s} and xy = ${p}, find x² + y².`, x * x + y * y, `x² + y² = (x + y)² − 2xy = ${s * s} − ${2 * p} = ${x * x + y * y}.`, 'Use (x + y)² = x² + y² + 2xy.'); },
  () => { const r1 = ri(1, 15), r2 = ri(1, 15); if (r1 === r2) return null;
    return mk('Algebra', `Find the larger root of x² − ${r1 + r2}x + ${r1 * r2} = 0.`, Math.max(r1, r2), `The equation factors as (x − ${r1})(x − ${r2}) = 0, so the roots are ${r1} and ${r2}.`, 'Find two numbers with the given sum and product.'); },
  () => { const n = ri(5, 100);
    return mk('Algebra', `The sum of three consecutive integers is ${3 * n}. What is the largest of them?`, n + 1, `The middle number = ${3 * n}/3 = ${n}. The largest = ${n + 1}.`, 'The middle number is the average.'); },
  () => { const a = ri(2, 30), b = ri(2, 30);
    return mk('Algebra', `What is the value of (${a} + ${b})² − (${a} − ${b})²?`, 4 * a * b, `(a + b)² − (a − b)² = 4ab = 4 × ${a} × ${b} = ${4 * a * b}.`, 'Use the identity (a + b)² − (a − b)² = 4ab.'); },
  () => { const a = ri(2, 12), b = ri(2, 12), c = ri(1, a + b - 1), k = pick([2, 3, 5]);
    return mk('Algebra', `Simplify: ${k}^${a} × ${k}^${b} ÷ ${k}^${c} = ${k}^?  What is the missing power?`, a + b - c, `Add the powers when multiplying and subtract when dividing: ${a} + ${b} − ${c} = ${a + b - c}.`, 'Use the laws of exponents.'); },
  () => { const x = ri(2, 30), a = ri(2, 9), b = ri(2, 9); if (a === b) return null;
    return mk('Algebra', `If ${a}x − ${b}x = ${(a - b) * x}, what is x?`, x, `(${a} − ${b})x = ${(a - b) * x}, so x = ${x}.`, 'Combine like terms first.'); },
];

// ---------- generation ----------
function valid(q) {
  return q && q.q && q.options && q.options.length >= 2 && new Set(q.options).size === q.options.length && q.answer >= 0 && q.answer < q.options.length && q.expl;
}
function generate(count, seen) {
  const topics = Object.keys(G), out = [], alive = {};
  topics.forEach(t => (alive[t] = G[t].map(f => ({ f, fail: 0 }))));
  for (let att = 0; out.length < count && att < count * 80; att++) {
    const ts = topics.filter(t => alive[t].length); if (!ts.length) break;
    const t = pick(ts), g = pick(alive[t]); let q;
    try { q = g.f(); } catch { q = null; }
    if (!valid(q) || seen.has(q.q)) { if (++g.fail > 400) alive[t] = alive[t].filter(x => x !== g); continue; }
    g.fail = 0; seen.add(q.q); out.push(q);
  }
  return out;
}

// ---------- AQuA-RAT import ----------
function loadAqua(file, limit, seen) {
  const raw = fs.readFileSync(file, 'utf8').trim();
  let items;
  try { items = JSON.parse(raw); } catch { items = raw.split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }); }
  const out = [];
  for (const it of shuffle(items.filter(Boolean))) {
    if (out.length >= limit) break;
    const opts = (it.options || []).map(o => String(o).replace(/^\s*[A-E]\s*[).:]\s*/, '').trim());
    const ans = 'ABCDE'.indexOf(String(it.correct || '').trim().toUpperCase());
    const q = String(it.question || '').trim(), expl = String(it.rationale || '').trim();
    if (opts.length < 4 || ans < 0 || ans >= opts.length || !q || q.length > 600 || expl.length < 15 || new Set(opts).size !== opts.length || seen.has(q)) continue;
    seen.add(q);
    out.push({ topic: 'Quantitative Reasoning', q, options: opts, answer: ans, expl: expl.slice(0, 1200), hint: 'Set up an equation from the problem, then check each option.' });
  }
  return out;
}

// ---------- database ----------
async function insertRows(db, rows) {
  const col = (await db.query("select data_type from information_schema.columns where table_name='mcq' and column_name='options'")).rows[0];
  const asArray = col && col.data_type === 'ARRAY';
  await db.query('begin');
  try {
    for (let i = 0; i < rows.length; i += 300) {
      const chunk = rows.slice(i, i + 300), ph = [], vals = [];
      chunk.forEach((r, j) => { const b = j * 6; ph.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6})`); vals.push(r.topic, r.q, asArray ? r.options : JSON.stringify(r.options), r.answer, r.expl, r.hint); });
      await db.query(`insert into mcq(topic,q,options,answer,expl,hint) values ${ph.join(',')}`, vals);
    }
    await db.query('commit');
  } catch (e) { await db.query('rollback'); throw e; }
}

(async () => {
  const count = +opt('count', 10000), dry = !!opt('dry', false), aqua = opt('aqua', null), aquaLimit = +opt('aqua-limit', 5000);
  const seen = new Set();
  let db = null;
  if (!dry) {
    const { Pool } = require('pg');
    db = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://placement:placement@localhost:5432/placement' });
    (await db.query('select q from mcq')).rows.forEach(r => seen.add(r.q));
    console.log('Questions already in the database:', seen.size);
  }
  let rows = count > 0 ? generate(count, seen) : [];
  console.log('Generated', rows.length, 'original questions');
  if (aqua && aqua !== true) { const a = loadAqua(aqua, aquaLimit, seen); console.log('Loaded', a.length, 'questions from AQuA-RAT'); rows = rows.concat(a); }
  const by = {}; rows.forEach(r => (by[r.topic] = (by[r.topic] || 0) + 1));
  console.table(by);
  if (dry) {
    const f = path.join(__dirname, 'questions_preview.json');
    fs.writeFileSync(f, JSON.stringify(rows, null, 1));
    console.log('Preview written to', f);
    return;
  }
  await insertRows(db, rows);
  console.log('Inserted', rows.length, 'questions. Total now about', seen.size);
  await db.end();
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
