#!/usr/bin/env node
// data/<section>-*.json をすべて読み込んで1つのファイルにまとめる。
// classic script として出力するため、file:// で直接開いても動作する（CORS制約を受けない）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SECTIONS, SECTION_META } from '../src/schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');

function discoverFiles(section) {
  const prefix = SECTION_META[section].file + '-';
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort()
    .map((f) => path.join('data', f));
}

const cards = [];

for (const section of SECTIONS) {
  const files = discoverFiles(section);
  if (files.length === 0) {
    console.warn(`  ! ${section}: データファイルが見つからない (data/${SECTION_META[section].file}-*.json)`);
    continue;
  }
  let count = 0;
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    const json = JSON.parse(fs.readFileSync(abs, 'utf8'));
    if (!Array.isArray(json)) throw new Error(`${rel} は配列ではありません`);
    for (const q of json) {
      if (q.section !== section) throw new Error(`${rel} の ${q.id} の分野が不正です`);
      cards.push(q);
      count++;
    }
  }
  console.log(`  ✓ ${section}: ${files.length}ファイル / ${count}件`);
}

cards.sort((a, b) => String(a.id).localeCompare(String(b.id)));

const counts = Object.fromEntries(SECTIONS.map((s) => [s, cards.filter((q) => q.section === s).length]));
const meta = { builtAt: new Date().toISOString().slice(0, 10), total: cards.length, counts };
const out = `/* 自動生成ファイル。編集しないでください。 npm run build で data/*.json から生成されます。 */
export const META = ${JSON.stringify(meta)};
export const CARDS = ${JSON.stringify(cards)};
if (typeof window !== 'undefined') { window.__CARDS__ = CARDS; window.__CARDS_META__ = META; }
`;

fs.writeFileSync(path.join(ROOT, 'data', 'cards.bundle.js'), out, 'utf8');

const kb = Math.round(Buffer.byteLength(out, 'utf8') / 1024);
console.log(`\nビルド完了: data/cards.bundle.js (${cards.length}件 / ${kb} KB)`);
console.log(`  内訳: ${SECTIONS.map((s) => `${s} ${counts[s]}`).join(' / ')}`);

// ---------------------------------------------------------------- 一問一答（○×）
function discoverQuizFiles(section) {
  const prefix = 'quiz-' + SECTION_META[section].file + '-';
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.json'))
    .sort()
    .map((f) => path.join('data', f));
}

const quizItems = [];
for (const section of SECTIONS) {
  const files = discoverQuizFiles(section);
  if (files.length === 0) {
    console.warn(`  ! ${section}: 一問一答データが見つからない (data/quiz-${SECTION_META[section].file}-*.json)`);
    continue;
  }
  for (const rel of files) {
    const abs = path.join(ROOT, rel);
    const json = JSON.parse(fs.readFileSync(abs, 'utf8'));
    if (!Array.isArray(json)) throw new Error(`${rel} は配列ではありません`);
    for (const q of json) {
      if (q.section !== section) throw new Error(`${rel} の ${q.id} の分野が不正です`);
      quizItems.push(q);
    }
  }
}

quizItems.sort((a, b) => String(a.id).localeCompare(String(b.id)));

const quizCounts = Object.fromEntries(SECTIONS.map((s) => [s, quizItems.filter((q) => q.section === s).length]));
const quizMeta = { builtAt: new Date().toISOString().slice(0, 10), total: quizItems.length, counts: quizCounts };
const quizOut = `/* 自動生成ファイル。編集しないでください。 npm run build で data/quiz-*.json から生成されます。 */
export const QUIZ_META = ${JSON.stringify(quizMeta)};
export const QUIZ_ITEMS = ${JSON.stringify(quizItems)};
if (typeof window !== 'undefined') { window.__QUIZ_ITEMS__ = QUIZ_ITEMS; window.__QUIZ_META__ = QUIZ_META; }
`;

fs.writeFileSync(path.join(ROOT, 'data', 'quiz.bundle.js'), quizOut, 'utf8');

const quizKb = Math.round(Buffer.byteLength(quizOut, 'utf8') / 1024);
console.log(`\nビルド完了: data/quiz.bundle.js (${quizItems.length}問 / ${quizKb} KB)`);
console.log(`  内訳: ${SECTIONS.map((s) => `${s} ${quizCounts[s]}`).join(' / ')}`);
