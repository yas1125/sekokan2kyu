// スキーマ検証ロジックのテスト。 npm test で実行する。
import test from 'node:test';
import assert from 'node:assert/strict';

import { validateCard, findPlaceholders, SECTIONS } from '../src/schema.js';

const good = {
  id: 'KUT-001', section: '躯体施工', category: '地業工事', term: '床付け', reading: 'とこづけ', priority: 'high',
  meaning: '掘削の底面を所定の高さ・形状に仕上げる作業のこと。',
  detail: 'これはテスト用の詳しい解説です。文字数を確保するためにもう少し書きます。',
  source: [{ exam: 'R7後期', no: 19 }],
};

test('正しいカードはエラー0件', () => {
  assert.deepEqual(validateCard(good, { section: '躯体施工' }), []);
});

test('readingが空だとエラーになる', () => {
  const bad = { ...good, reading: '' };
  const errs = validateCard(bad);
  assert.ok(errs.some((e) => e.includes('reading')));
});

test('readingに漢字が混ざるとエラーになる', () => {
  const bad = { ...good, reading: '床付け' };
  const errs = validateCard(bad);
  assert.ok(errs.some((e) => e.includes('reading')));
});

test('分野が不正だとエラーになる', () => {
  const bad = { ...good, section: '存在しない分野' };
  const errs = validateCard(bad);
  assert.ok(errs.some((e) => e.includes('sectionが不正')));
});

test('detailが短すぎるとエラーになる', () => {
  const bad = { ...good, detail: '短い' };
  const errs = validateCard(bad);
  assert.ok(errs.some((e) => e.includes('detail')));
});

test('sourceが無いとエラーになる', () => {
  const bad = { ...good, source: [] };
  const errs = validateCard(bad);
  assert.ok(errs.some((e) => e.includes('source')));
});

test('ダミーワードを検出できる', () => {
  const hits = findPlaceholders({ meaning: 'これは仮問題です' });
  assert.ok(hits.length > 0);
});

test('SECTIONSは5分野', () => {
  assert.equal(SECTIONS.length, 5);
});
