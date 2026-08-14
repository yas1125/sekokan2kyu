#!/usr/bin/env node
// 品質検査スクリプト。 npm run validate で実行する。
// data/<section>-*.json という名前のファイルを自動的にすべて読み込む。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SECTIONS, SECTION_META, PRIORITIES, validateCard, findPlaceholders,
  QUIZ_SET_SIZE, QUIZ_PATTERNS, validateQuizItem,
} from '../src/schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

function discoverFiles(section) {
  const prefix = SECTION_META[section].file + '-';
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort()
    .map((f) => path.join('data', f));
}

// ---------------------------------------------------------------- 読み込み
const bySection = Object.fromEntries(SECTIONS.map((s) => [s, []]));
const all = [];

for (const s of SECTIONS) {
  const files = discoverFiles(s);
  if (files.length === 0) { warn(`${s}: データファイルが1つも見つからない（data/${SECTION_META[s].file}-*.json）`); continue; }
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    let json;
    try {
      json = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (e) {
      err(`${rel}: JSONとして読み込めない (${e.message})`);
      continue;
    }
    if (!Array.isArray(json)) { err(`${rel}: 配列ではない`); continue; }
    for (const q of json) {
      q.__file = rel;
      bySection[s].push(q);
      all.push(q);
    }
  }
}

// ---------------------------------------------------------------- 件数（参考表示・下限のみ確認）
console.log('■ 件数の確認（目安10件以上／分野）');
for (const s of SECTIONS) {
  const n = bySection[s].length;
  const ok = n >= 5;
  if (!ok) err(`${s}のカードが少なすぎる（${n}件、最低5件は必要）`);
  console.log(`  ${ok ? '✓' : '✗'} ${s}: ${n}件`);
}
console.log(`  合計: ${all.length}件`);
if (all.length === 0) err('カードが1つも読み込めなかった');

// ---------------------------------------------------------------- ID
const seen = new Map();
for (const q of all) {
  if (!q || !q.id) continue;
  if (seen.has(q.id)) err(`IDが重複: ${q.id}（${seen.get(q.id)} と ${q.__file}）`);
  else seen.set(q.id, q.__file);
}

// ---------------------------------------------------------------- 1件ごとの構造検査
console.log('\n■ 各カードの構造検査');
for (const s of SECTIONS) {
  for (const q of bySection[s]) {
    for (const m of validateCard(q, { section: s })) err(`[${q.__file}] ${m}`);
  }
}

// term（覚える用語）の重複チェック
const termCount = new Map();
for (const q of all) {
  if (!q.term) continue;
  termCount.set(q.term, (termCount.get(q.term) || 0) + 1);
}
for (const [term, n] of termCount) {
  if (n > 1) warn(`用語「${term}」が${n}件のカードで使われている（意図的な多義語・重複出題ならOK）`);
}

// ダミー・仮データ
for (const q of all) {
  const copy = { ...q };
  delete copy.__file;
  for (const h of findPlaceholders(copy, q.id)) err(`ダミーデータの疑い ${h}`);
}

// meaning / detail が途中で切れていないか
const ENDINGS = /[。？?！!」）)】］\].:：」]$/;
for (const q of all) {
  if (typeof q.meaning === 'string' && !ENDINGS.test(q.meaning.trim())) {
    err(`${q.id}: meaningが句点等で終わっていない（途中で切れている可能性）`);
  }
  if (typeof q.detail === 'string' && !ENDINGS.test(q.detail.trim())) {
    err(`${q.id}: detailが句点等で終わっていない（途中で切れている可能性）`);
  }
}

// ---------------------------------------------------------------- 出典の年度表記チェック
const KNOWN_EXAMS = ['R7後期', 'R8前期'];
for (const q of all) {
  if (!Array.isArray(q.source)) continue;
  for (const s of q.source) {
    if (s && s.exam && !KNOWN_EXAMS.includes(s.exam)) warn(`${q.id}: source.examが想定外の表記: ${s.exam}`);
    if (s && typeof s.no === 'number' && (s.no < 1 || s.no > 50)) err(`${q.id}: source.noが範囲外(1〜50): ${s.no}`);
  }
}

// ---------------------------------------------------------------- 分野・カテゴリ・優先度の内訳（参考表示）
console.log('\n■ 分野・カテゴリ・優先度の内訳（参考）');
for (const s of SECTIONS) {
  const qs = bySection[s];
  if (qs.length === 0) continue;
  const cat = {};
  const pri = {};
  for (const q of qs) {
    cat[q.category] = (cat[q.category] || 0) + 1;
    if (q.priority) pri[q.priority] = (pri[q.priority] || 0) + 1;
  }
  console.log(`  ${s}: ${JSON.stringify(cat)}`);
  if (Object.keys(pri).length) console.log(`      優先度 ${JSON.stringify(pri)}`);
}

for (const q of all) {
  if (q.priority && !PRIORITIES.includes(q.priority)) err(`${q.id}: priorityが不正: ${q.priority}`);
}

// ---------------------------------------------------------------- 一問一答（○×）
function discoverQuizFiles(section) {
  const prefix = 'quiz-' + SECTION_META[section].file + '-';
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort()
    .map((f) => path.join('data', f));
}

const quizBySection = Object.fromEntries(SECTIONS.map((s) => [s, []]));
const quizAll = [];
for (const s of SECTIONS) {
  const files = discoverQuizFiles(s);
  if (files.length === 0) { warn(`${s}: 一問一答データが1つも見つからない（data/quiz-${SECTION_META[s].file}-*.json）`); continue; }
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    let json;
    try {
      json = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (e) {
      err(`${rel}: JSONとして読み込めない (${e.message})`);
      continue;
    }
    if (!Array.isArray(json)) { err(`${rel}: 配列ではない`); continue; }
    for (const q of json) {
      q.__file = rel;
      quizBySection[s].push(q);
      quizAll.push(q);
    }
  }
}

console.log('\n■ 一問一答（○×）の件数・構造検査');
for (const s of SECTIONS) {
  const qs = quizBySection[s];
  const expected = QUIZ_PATTERNS.length * QUIZ_SET_SIZE;
  const ok = qs.length === expected;
  if (!ok) err(`${s}の一問一答が${expected}問（${QUIZ_PATTERNS.length}パターン×${QUIZ_SET_SIZE}問）ではない（実際: ${qs.length}問）`);
  console.log(`  ${ok ? '✓' : '✗'} ${s}: ${qs.length}問`);
  for (const q of qs) for (const m of validateQuizItem(q, { section: s })) err(`[${q.__file}] ${m}`);
}

// ID重複チェック（一問一答用）
const quizSeen = new Map();
for (const q of quizAll) {
  if (!q || !q.id) continue;
  if (quizSeen.has(q.id)) err(`一問一答IDが重複: ${q.id}（${quizSeen.get(q.id)} と ${q.__file}）`);
  else quizSeen.set(q.id, q.__file);
}

// パターン内でorderが1〜5そろっているか（欠番・重複チェック）
for (const s of SECTIONS) {
  for (const p of QUIZ_PATTERNS) {
    const items = quizBySection[s].filter((q) => q.pattern === p);
    const orders = items.map((q) => q.order).sort((a, b) => a - b);
    const expected = Array.from({ length: QUIZ_SET_SIZE }, (_, i) => i + 1);
    if (JSON.stringify(orders) !== JSON.stringify(expected)) {
      err(`${s} パターン${p}: order が 1〜${QUIZ_SET_SIZE} に過不足なく揃っていない（実際: ${JSON.stringify(orders)}）`);
    }
  }
}

// ダミー・仮データ（一問一答）
for (const q of quizAll) {
  const copy = { ...q };
  delete copy.__file;
  for (const h of findPlaceholders(copy, q.id)) err(`ダミーデータの疑い ${h}`);
}

// statement / explanation が途中で切れていないか
for (const q of quizAll) {
  if (typeof q.statement === 'string' && !ENDINGS.test(q.statement.trim())) {
    err(`${q.id}: statementが句点等で終わっていない（途中で切れている可能性）`);
  }
  if (typeof q.explanation === 'string' && !ENDINGS.test(q.explanation.trim())) {
    err(`${q.id}: explanationが句点等で終わっていない（途中で切れている可能性）`);
  }
}

// relatedTermsが実在の用語カードを指しているか（参考: cards.bundle生成前のためterm一覧で確認）
const knownTerms = new Set(all.map((q) => q.term).filter(Boolean));
for (const q of quizAll) {
  if (!Array.isArray(q.relatedTerms)) continue;
  for (const t of q.relatedTerms) {
    if (!knownTerms.has(t)) warn(`${q.id}: relatedTerms「${t}」に一致する用語カードが無い`);
  }
}

// ---------------------------------------------------------------- 出力
console.log('\n' + '='.repeat(60));
if (warnings.length) {
  console.log(`\n注意 ${warnings.length}件:`);
  for (const w of warnings.slice(0, 30)) console.log('  ! ' + w);
}
if (errors.length) {
  console.log(`\n✗ エラー ${errors.length}件:`);
  for (const e of errors.slice(0, 80)) console.log('  - ' + e);
  if (errors.length > 80) console.log(`  ...ほか ${errors.length - 80}件`);
  console.log('');
  process.exit(1);
} else {
  console.log(`\n✓ すべての検査に合格しました（用語${all.length}件 / 一問一答${quizAll.length}問）`);
}
