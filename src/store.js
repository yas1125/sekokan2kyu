// 学習記録の保存（localStorage）。外部には一切送信しない。

const KEY = 'sekokan2kyu:v2';

const EMPTY = {
  version: 2,
  createdAt: null,
  cardStats: {}, // id -> {seen, knownStreak, lastAt, lastKnown}
  quizStats: {}, // 一問一答の問題id -> {seen, correct, lastAt, lastCorrect}
  quizSessions: [], // 一問一答の結果履歴 [{section, pattern, score, total, at}]
};

function clone(o) { return JSON.parse(JSON.stringify(o)); }

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...clone(EMPTY), createdAt: new Date().toISOString() };
    const parsed = JSON.parse(raw);
    return { ...clone(EMPTY), ...parsed };
  } catch (e) {
    console.warn('保存データを読み込めませんでした。新規に開始します。', e);
    return { ...clone(EMPTY), createdAt: new Date().toISOString() };
  }
}

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('保存に失敗しました（容量不足の可能性）', e);
  }
}

export const store = {
  get raw() { return state; },

  /** known=true なら「覚えた」、false なら「もう一度」の自己申告を記録する。 */
  mark(id, known) {
    const s = state.cardStats[id] || { seen: 0, knownStreak: 0, lastAt: null, lastKnown: null };
    s.seen += 1;
    s.knownStreak = known ? s.knownStreak + 1 : 0;
    s.lastAt = new Date().toISOString();
    s.lastKnown = !!known;
    state.cardStats[id] = s;
    persist();
  },

  statsFor(id) { return state.cardStats[id] || null; },

  /** マスター済み＝直近2回連続で「覚えた」と申告した用語。 */
  isMastered(id) {
    const s = state.cardStats[id];
    return !!s && s.knownStreak >= 2;
  },

  masteredCount(cards) {
    return cards.filter((c) => store.isMastered(c.id)).length;
  },

  /** 分野別の学習状況（既習数・マスター数）。 */
  progressBySection(cards) {
    const bySection = new Map();
    for (const c of cards) {
      if (!bySection.has(c.section)) bySection.set(c.section, { section: c.section, total: 0, seen: 0, mastered: 0 });
      const row = bySection.get(c.section);
      row.total += 1;
      if (state.cardStats[c.id]) row.seen += 1;
      if (store.isMastered(c.id)) row.mastered += 1;
    }
    return [...bySection.values()];
  },

  /** 要復習＝一度は見たが、まだマスター（連続2回「覚えた」）していないカードのID一覧。 */
  reviewIds(cards) {
    const idSet = new Set(cards.map((c) => c.id));
    const out = [];
    for (const [id, s] of Object.entries(state.cardStats)) {
      if (!idSet.has(id)) continue;
      if (s.seen > 0 && s.knownStreak < 2) out.push(id);
    }
    return out;
  },

  /** まだ一度も見ていないカードのID一覧。 */
  unseenIds(cards) {
    return cards.filter((c) => !state.cardStats[c.id]).map((c) => c.id);
  },

  overallProgress(cards) {
    const total = cards.length;
    const mastered = store.masteredCount(cards);
    const seen = cards.filter((c) => state.cardStats[c.id]).length;
    return { total, seen, mastered };
  },

  /* ---------------------------------------------------- 一問一答（○×） */

  markQuiz(itemId, correct) {
    const s = state.quizStats[itemId] || { seen: 0, correct: 0, lastAt: null, lastCorrect: null };
    s.seen += 1;
    if (correct) s.correct += 1;
    s.lastAt = new Date().toISOString();
    s.lastCorrect = !!correct;
    state.quizStats[itemId] = s;
    persist();
  },

  quizStatsFor(itemId) { return state.quizStats[itemId] || null; },

  recordQuizSession(section, pattern, score, total) {
    state.quizSessions.push({ section, pattern, score, total, at: new Date().toISOString() });
    persist();
  },

  /** その分野・パターンにおける自己ベストスコアと直近スコア。まだ挑戦していなければ null。 */
  quizBest(section, pattern) {
    const rows = state.quizSessions.filter((s) => s.section === section && s.pattern === pattern);
    if (!rows.length) return null;
    const best = rows.reduce((m, r) => Math.max(m, r.score), 0);
    const last = rows[rows.length - 1];
    return { best, total: last.total, lastScore: last.score, plays: rows.length };
  },

  exportJSON() { return JSON.stringify(state, null, 2); },

  importJSON(text) {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.cardStats !== 'object') {
      throw new Error('学習記録の形式ではありません');
    }
    state = { ...clone(EMPTY), ...parsed };
    persist();
    return true;
  },

  reset() {
    state = { ...clone(EMPTY), createdAt: new Date().toISOString() };
    persist();
  },
};
