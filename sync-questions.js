#!/usr/bin/env node
// Оновлює питання в index.html з questions-review.md.
//   node sync-questions.js          – застосувати зміни (з копією index.html.bak)
//   node sync-questions.js --check  – лише перевірити файл, нічого не записувати
// Без залежностей. Формат файлу такий самий, як у questions-review.md.
const fs = require('fs'), path = require('path');
const dir = __dirname, mdPath = path.join(dir, 'questions-review.md'), htmlPath = path.join(dir, 'index.html');
const check = process.argv.includes('--check');
const fail = m => { console.error('✖ ' + m); process.exit(1); };

let html = fs.readFileSync(htmlPath, 'utf8');
const md = fs.readFileSync(mdPath, 'utf8').split('\n');

// назви розділів беремо з L в index.html
const L = {};
for (const m of html.matchAll(/(\w+):\['([^']+)',/g)) if (/^(quiz|past|plan|duel|who)$/.test(m[1])) L[m[2]] = m[1];
if (Object.keys(L).length !== 5) fail('Не вдалося прочитати назви режимів (L) з index.html');

const rows = { quiz: [], past: [], plan: [], duel: [], who: [] };
const errs = [];
let key = null, cur = null;
const flush = () => {
  if (!cur) return;
  const q = cur; cur = null;
  const at = `${q.title}, №${q.n}`;
  if (q.k === 'quiz') {
    if (!q.text) errs.push(`${at}: порожнє питання`);
    if (q.ok.length !== 1) errs.push(`${at}: має бути рівно одна правильна відповідь (✅), зараз ${q.ok.length}`);
    if (q.bad.length !== 3) errs.push(`${at}: має бути три хибні відповіді (❌), зараз ${q.bad.length}`);
    if (!q.note) errs.push(`${at}: немає коментаря`);
    const f = [q.text, ...q.ok, ...q.bad, q.note];
    if (f.some(x => !x)) errs.push(`${at}: порожнє поле`);
    if (f.some(x => x && x.includes('|'))) errs.push(`${at}: символ «|» у тексті заборонений`);
    rows.quiz.push([q.text, q.ok[0], ...q.bad, q.note].join(' | '));
  } else if (q.k === 'duel') {
    const p = q.text.split(/\s+\*\*або\*\*\s+/);
    if (p.length !== 2 || !p[0] || !p[1]) errs.push(`${at}: формат «Варіант **або** Варіант»`);
    else if (q.text.includes('|')) errs.push(`${at}: символ «|» у тексті заборонений`);
    else rows.duel.push(p.join(' | '));
  } else {
    if (!q.text) errs.push(`${at}: порожнє питання`);
    else rows[q.k].push(q.text);
  }
};
for (const raw of md) {
  const l = raw.replace(/\s+$/, '');
  let m;
  if ((m = l.match(/^## (.+?)(?: \(\d+\))?$/))) {
    flush();
    key = L[m[1]];
    if (!key) errs.push(`Невідомий розділ «${m[1]}»`);
    continue;
  }
  if (!key) continue;
  if ((m = l.match(/^\s*(\d+)\.\s+(.*)$/))) {
    flush();
    const t = m[2].trim();
    cur = { k: key, n: m[1], title: Object.keys(L).find(x => L[x] === key), ok: [], bad: [], note: '', text: key === 'quiz' ? t.replace(/^\*\*(.*)\*\*$/, '$1') : t };
  } else if (cur && cur.k === 'quiz' && (m = l.match(/^\s*-\s+(✅|❌|Коментар:)\s*(.*)$/))) {
    const v = m[2].trim();
    if (m[1] === '✅') cur.ok.push(v); else if (m[1] === '❌') cur.bad.push(v); else cur.note = v;
  } else if (l.trim() && !/^\s*[-#]/.test(l) || (l.trim() && cur && cur.k !== 'quiz' && /^\s*-/.test(l) && key)) {
    if (/^\s*-\s/.test(l) && !cur) continue; // зведення зверху файлу
    errs.push(`Рядок не розпізнано (${key}): «${l.trim().slice(0, 60)}»`);
  }
}
flush();
for (const k of Object.keys(rows)) if (!rows[k].length) errs.push(`У розділі ${k} немає жодного питання`);
if (errs.length) { console.error(errs.map(e => '✖ ' + e).join('\n')); process.exit(1); }

const esc = s => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
const order = ['quiz', 'past', 'plan', 'duel', 'who'];
const block = 'const D={\n' + order.map(k => `${k}:\`${esc(rows[k].join('\n'))}\``).join(',\n') + '};';
const re = /const D=\{\n[\s\S]*?`\};/;
if (!re.test(html)) fail('Не знайшла блок D в index.html');
let out = html.replace(re, () => block);
// «Спогади» і «Плани» показуємо всі питання
out = out.replace(/(const N=\{[^}]*?past:)\d+(,plan:)\d+/, (_, a, b) => `${a}${rows.past.length}${b}${rows.plan.length}`);

const summary = order.map(k => `${k}: ${rows[k].length}`).join(', ');
if (out === html) { console.log('✔ Змін немає. ' + summary); process.exit(0); }
if (check) { console.log('✔ Файл у порядку, зміни будуть застосовані. ' + summary); process.exit(0); }
try { new Function(out.match(/<script>([\s\S]*)<\/script>/)[1]); } catch (e) { fail('Після оновлення скрипт не збирається: ' + e.message); }
fs.writeFileSync(htmlPath + '.bak', html);
fs.writeFileSync(htmlPath, out);
console.log('✔ index.html оновлено (копія: index.html.bak). ' + summary);
