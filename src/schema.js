// 用語カードのスキーマ定義と共通定数。
// ブラウザ（src/app.js）と Node の検証スクリプト（scripts/validate.mjs）の両方から読み込む。
//
// このアプリは「過去問を四択で解く」ものではなく、2級建築施工管理技術検定
// 第一次検定の実際の過去問（令和7年度後期・令和8年度前期）に登場した専門用語を、
// 読み仮名つきで意味・詳しい解説とセットで覚えるための単語帳。

export const SECTIONS = ['建築学等', '躯体施工', '仕上施工', '施工管理法', '法規'];

export const SECTION_META = {
  建築学等: { prefix: 'KEN', file: 'kenchikugaku', color: '#1f6fb2', note: '環境工学・構造・構造力学・建築材料・建築設備（No.1〜17）' },
  躯体施工: { prefix: 'KUT', file: 'kutai', color: '#b8860b', note: '測量・地業・鉄筋・型枠・コンクリート・鉄骨・木工事（No.18〜22, 28〜39）' },
  仕上施工: { prefix: 'SHI', file: 'shiage', color: '#2e8b57', note: '防水・タイル・建具・床・ガラス・改修（No.23〜27, 40〜41）' },
  施工管理法: { prefix: 'KAN', file: 'kanri', color: '#7d3c98', note: '仮設・工程・品質・安全管理（No.28〜37, 42）' },
  法規: { prefix: 'HOU', file: 'hoki', color: '#555555', note: '建築基準法・建設業法・労働基準法・労働安全衛生法・その他法規（No.43〜50）' },
};

/** 出題頻度の目安。high＝令和7年度後期・令和8年度前期の両方、または頻出分野の核となる語。mid＝どちらか一方に出た語。 */
export const PRIORITIES = ['high', 'mid'];
export const PRIORITY_LABEL = { high: 'よく出る', mid: '出ることがある' };

/** ダミー・仮データ検出用のNGワード */
export const PLACEHOLDER_PATTERNS = [
  /後で追加/, /仮問題/, /仮の問題/, /ダミーデータ/, /placeholder/i, /TODO/i, /TBD/i, /FIXME/i,
  /lorem ipsum/i, /サンプル問題/, /ここに.{0,8}を入れる/, /未作成/, /準備中/, /\bxxx\b/i, /……$/,
];

export function findPlaceholders(obj, path = '') {
  const hits = [];
  const walk = (v, p) => {
    if (typeof v === 'string') {
      for (const re of PLACEHOLDER_PATTERNS) if (re.test(v)) hits.push(`${p}: 「${v.slice(0, 40)}」が ${re} に一致`);
    } else if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${p}[${i}]`));
    } else if (v && typeof v === 'object') {
      for (const k of Object.keys(v)) walk(v[k], `${p}.${k}`);
    }
  };
  walk(obj, path);
  return hits;
}

/**
 * 1件分のデータを検査して、問題点の配列を返す（空配列なら合格）。
 * ブラウザ側でも同じ関数を使えるよう、Node固有APIは使わない。
 */
export function validateCard(q, ctx = {}) {
  const e = [];
  const at = (m) => e.push(`${q && q.id ? q.id : '(id不明)'}: ${m}`);

  if (!q || typeof q !== 'object') return ['カードオブジェクトが不正です'];
  if (typeof q.id !== 'string' || !/^[A-Z]{3}-\d{3}$/.test(q.id)) at('idの形式が不正（例: KUT-001）');
  if (!SECTIONS.includes(q.section)) at(`sectionが不正: ${q.section}`);
  if (ctx.section && q.section !== ctx.section) at('ファイルの分野とsectionが不一致');
  if (typeof q.category !== 'string' || !q.category.trim()) at('category（中分類）が空');
  if (typeof q.term !== 'string' || !q.term.trim()) at('term（覚える用語）が空');
  if (typeof q.reading !== 'string' || !q.reading.trim()) at('reading（読み仮名）が空');
  if (q.reading && !/^[ぁ-んー・（）()A-Za-z0-9\s]+$/.test(q.reading)) at(`readingがひらがな等以外を含む: ${q.reading}`);
  if (!PRIORITIES.includes(q.priority)) at(`priorityが不正: ${q.priority}`);

  if (typeof q.meaning !== 'string' || q.meaning.trim().length < 6) at('meaning（一言の意味）が空または短すぎる');
  if (typeof q.detail !== 'string' || q.detail.trim().length < 30) at('detail（詳しめの解説）が空または短すぎる（30文字以上）');

  if (!Array.isArray(q.source) || q.source.length === 0) {
    at('source（出典＝どの過去問の何番か）が無い');
  } else {
    for (const s of q.source) {
      if (!s || typeof s.exam !== 'string' || !s.exam.trim()) at('source.examが空');
      if (!s || typeof s.no !== 'number') at('source.noが数値でない');
    }
  }

  if (q.relatedTerms && !Array.isArray(q.relatedTerms)) at('relatedTermsは配列である必要がある');

  return e;
}

/* ================================================================ 一問一答（○×） */

/** 1セット＝5問。1分野につきパターン1〜3の3セットを用意する。 */
export const QUIZ_SET_SIZE = 5;
export const QUIZ_PATTERNS = [1, 2, 3];

/**
 * 一問一答（○×）1問分のデータを検査して、問題点の配列を返す。
 */
export function validateQuizItem(q, ctx = {}) {
  const e = [];
  const at = (m) => e.push(`${q && q.id ? q.id : '(id不明)'}: ${m}`);

  if (!q || typeof q !== 'object') return ['一問一答オブジェクトが不正です'];
  if (typeof q.id !== 'string' || !/^Q[A-Z]{3}-\d-\d{2}$/.test(q.id)) at('idの形式が不正（例: QKEN-1-01）');
  if (!SECTIONS.includes(q.section)) at(`sectionが不正: ${q.section}`);
  if (ctx.section && q.section !== ctx.section) at('ファイルの分野とsectionが不一致');
  if (!QUIZ_PATTERNS.includes(q.pattern)) at(`patternが不正: ${q.pattern}`);
  if (typeof q.order !== 'number' || q.order < 1 || q.order > QUIZ_SET_SIZE) at(`orderが不正（1〜${QUIZ_SET_SIZE}）: ${q.order}`);
  if (typeof q.category !== 'string' || !q.category.trim()) at('category（中分類）が空');

  if (typeof q.statement !== 'string' || q.statement.trim().length < 8) at('statement（判定させる文）が短すぎる');
  if (typeof q.isTrue !== 'boolean') at('isTrueがtrue/falseでない');
  if (typeof q.explanation !== 'string' || q.explanation.trim().length < 20) at('explanation（解説）が短すぎる（20文字以上）');

  if (!Array.isArray(q.source) || q.source.length === 0) {
    at('source（出典＝参考にした過去問の何番か）が無い');
  } else {
    for (const s of q.source) {
      if (!s || typeof s.exam !== 'string' || !s.exam.trim()) at('source.examが空');
      if (!s || typeof s.no !== 'number') at('source.noが数値でない');
    }
  }

  if (q.relatedTerms && !Array.isArray(q.relatedTerms)) at('relatedTermsは配列である必要がある');

  return e;
}
