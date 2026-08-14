// 画面制御（簡易ハッシュルーター）と学習の進行。
// 学習記録は端末内（localStorage）にのみ保存し、外部へは一切送信しない。

import { SECTIONS, SECTION_META, PRIORITY_LABEL } from './schema.js';
import { store } from './store.js';

const app = document.getElementById('app');
const titleEl = document.getElementById('appbar-title');
const footEl = document.getElementById('foot-info');
const backBtn = document.getElementById('btn-back');

let CARDS = [];
let META = { total: 0, counts: {} };
const byId = new Map();
const byTerm = new Map();
let termNames = []; // 長い用語から先にマッチさせるため、文字数の降順で並べる

/** 現在の学習セッション（メモリ上のみ）。 */
let session = null; // { cards:[], index:0, label:'', revealed:false }
let listFilter = { section: null, q: '' };

async function boot() {
  try {
    const mod = await import('../data/cards.bundle.js');
    CARDS = mod.CARDS || [];
    META = mod.META || { total: CARDS.length, counts: {} };
  } catch (e) {
    app.innerHTML = `<div class="panel error">
      <p>用語データを読み込めませんでした。</p>
      <p class="muted">先にターミナルで <code>npm run build</code> を実行してから、もう一度開いてください。</p>
      <p class="muted small">${esc(String(e && e.message || e))}</p>
    </div>`;
    return;
  }
  for (const c of CARDS) { byId.set(c.id, c); byTerm.set(c.term, c); }
  termNames = [...byTerm.keys()].sort((a, b) => b.length - a.length);
  window.addEventListener('hashchange', render);
  backBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    location.hash = '#/';
  });
  app.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.term-link');
    if (btn) { ev.preventDefault(); openTermModal(btn.dataset.term); }
  });
  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  render();
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pct(n) { return n == null ? '―' : Math.round(n * 100) + '%'; }

function sourceLabel(card) {
  if (!Array.isArray(card.source)) return '';
  return card.source.map((s) => `${s.exam} No.${s.no}`).join(' / ');
}

/**
 * 本文中に出てくる語のうち、カード化されている用語をタップ可能なリンクに変換する。
 * 「周辺の言葉の解像度が低いまま上滑りする」のを防ぐため、読んでいる最中にその場で意味を確認できるようにする。
 * currentCard が渡された場合、そのカード自身の用語名は二重リンクにならないよう除外する。
 */
function linkify(rawText, currentCard) {
  if (!rawText) return '';
  const skip = currentCard ? currentCard.term : null;
  let out = '';
  let i = 0;
  const n = rawText.length;
  while (i < n) {
    let matched = null;
    for (const term of termNames) {
      if (term === skip) continue;
      if (rawText.startsWith(term, i)) { matched = term; break; }
    }
    if (matched) {
      out += `<button type="button" class="term-link" data-term="${esc(matched)}">${esc(matched)}</button>`;
      i += matched.length;
    } else {
      out += esc(rawText[i]);
      i += 1;
    }
  }
  return out;
}

function relatedTermsHtml(card) {
  if (!Array.isArray(card.relatedTerms) || !card.relatedTerms.length) return '';
  const links = card.relatedTerms
    .map((t) => `<button type="button" class="term-link" data-term="${esc(t)}">${esc(t)}</button>`)
    .join('／');
  return `<p class="related">関連語: ${links}</p>`;
}

/* ============================================================ 用語の即席参照（モーダル） */

function onModalKeydown(ev) {
  if (ev.key === 'Escape') closeTermModal();
}

function closeTermModal() {
  const existing = document.getElementById('term-modal-overlay');
  if (existing) existing.remove();
  document.removeEventListener('keydown', onModalKeydown);
}

function openTermModal(termName) {
  const card = byTerm.get(termName);
  if (!card) return;
  closeTermModal();
  const meta = SECTION_META[card.section];
  const overlay = document.createElement('div');
  overlay.className = 'term-modal-overlay';
  overlay.id = 'term-modal-overlay';
  overlay.innerHTML = `
    <div class="term-modal" role="dialog" aria-modal="true" aria-label="${esc(card.term)}の説明">
      <button type="button" class="term-modal-close" id="term-modal-close" aria-label="閉じる">×</button>
      <div class="quiz-tags">
        <span class="tag" style="--accent:${meta.color}">${esc(card.section)}</span>
        <span class="tag tag-outline">${esc(card.category)}</span>
      </div>
      <p class="term-modal-title">${esc(card.term)}</p>
      <p class="term-modal-reading muted">${esc(card.reading)}</p>
      <p>${linkify(card.meaning, card)}</p>
      <p class="muted">${linkify(card.detail, card)}</p>
      ${relatedTermsHtml(card)}
      <p class="muted small">出典: ${esc(sourceLabel(card))}</p>
    </div>
  `;
  overlay.addEventListener('click', (ev) => {
    if (ev.target === overlay) { closeTermModal(); return; }
    const btn = ev.target.closest('.term-link');
    if (btn) openTermModal(btn.dataset.term);
    if (ev.target.closest('#term-modal-close')) closeTermModal();
  });
  document.body.appendChild(overlay);
  document.addEventListener('keydown', onModalKeydown);
}

/* ============================================================ ルーター */

function render() {
  const hash = location.hash || '#/';
  if (hash.startsWith('#/study') && session) return renderStudy();
  if (hash.startsWith('#/done') && session) return renderDone();
  if (hash.startsWith('#/list')) return renderList();
  location.hash = '#/';
  renderHome();
}

/* ============================================================ ホーム画面 */

function renderHome() {
  titleEl.textContent = '施工管理用語帳';
  const overall = store.overallProgress(CARDS);
  const review = store.reviewIds(CARDS);
  const progress = store.progressBySection(CARDS);

  const sectionCards = SECTIONS.map((s) => {
    const meta = SECTION_META[s];
    const row = progress.find((r) => r.section === s) || { total: 0, seen: 0, mastered: 0 };
    return `
      <div class="section-card" style="--accent:${meta.color}">
        <div class="section-card-head">
          <span class="section-dot" style="background:${meta.color}"></span>
          <h3>${esc(s)}</h3>
        </div>
        <p class="muted small">${esc(meta.note)}</p>
        <div class="section-card-stats">
          <span>${row.total}語</span>
          <span>${row.mastered ? `習得 ${row.mastered}/${row.total}` : '未着手'}</span>
        </div>
        <div class="section-card-actions">
          <button class="btn btn-outline" data-start="section" data-section="${esc(s)}">学習する</button>
          <button class="btn btn-ghost" data-list="section" data-section="${esc(s)}">一覧</button>
        </div>
      </div>`;
  }).join('');

  app.innerHTML = `
    <section class="panel hero">
      <h2>2級建築施工管理技術検定 第一次検定<br>頻出用語帳</h2>
      <p class="muted">令和7年度（後期）・令和8年度（前期）の実際の過去問（全100問）に登場した専門用語を、読み方つきでまとめました。まずは<b>言葉を知る</b>ことが目的なので、四択クイズではなく単語帳形式です。</p>
      <div class="hero-stats">
        <div><b>${META.total}</b><span>収録用語</span></div>
        <div><b>${overall.seen}</b><span>既習</span></div>
        <div><b>${overall.mastered}</b><span>習得済み</span></div>
        <div><b>${review.length}</b><span>要復習</span></div>
      </div>
      <div class="hero-actions">
        <button class="btn btn-primary btn-lg" id="btn-recommended">▶ おすすめの順で学習する（全分野）</button>
        ${review.length ? `<button class="btn btn-warn" id="btn-review">🔁 要復習だけ（${review.length}語）</button>` : ''}
        <button class="btn btn-outline" id="btn-list-all">📖 一覧で全部見る</button>
      </div>
    </section>

    <section class="panel">
      <h3>分野を選ぶ</h3>
      <div class="section-grid">${sectionCards}</div>
    </section>

    <section class="panel">
      <h3>学習記録</h3>
      <p class="muted small">記録はこの端末の中だけに保存されます。外部には送信しません。</p>
      <div class="hero-actions">
        <button class="btn btn-ghost" id="btn-reset">記録をリセット</button>
      </div>
    </section>
  `;

  app.querySelector('#btn-recommended').addEventListener('click', () => startSession(buildRecommendedSession()));
  app.querySelector('#btn-list-all').addEventListener('click', () => { listFilter = { section: null, q: '' }; location.hash = '#/list'; });
  const reviewBtn = app.querySelector('#btn-review');
  if (reviewBtn) reviewBtn.addEventListener('click', () => startSession(buildReviewSession()));
  app.querySelector('#btn-reset').addEventListener('click', () => {
    if (confirm('学習記録（習得状況）をすべて消去します。よろしいですか？')) { store.reset(); renderHome(); }
  });
  app.querySelectorAll('[data-start="section"]').forEach((btn) => {
    btn.addEventListener('click', () => startSession(buildSectionSession(btn.dataset.section)));
  });
  app.querySelectorAll('[data-list="section"]').forEach((btn) => {
    btn.addEventListener('click', () => { listFilter = { section: btn.dataset.section, q: '' }; location.hash = '#/list'; });
  });

  footEl.textContent = `${META.total}語収録（builtAt: ${META.builtAt || '-'}） / 自分専用ローカル利用`;
}

/* ============================================================ セッション組み立て */

function orderByPriorityAndUnseen(cards) {
  const unseenSet = new Set(store.unseenIds(cards));
  const weight = (c) => (c.priority === 'high' ? 0 : 1) * 2 + (unseenSet.has(c.id) ? 0 : 1);
  const groups = new Map();
  for (const c of cards) {
    const w = weight(c);
    if (!groups.has(w)) groups.set(w, []);
    groups.get(w).push(c);
  }
  const out = [];
  for (const w of [...groups.keys()].sort((a, b) => a - b)) out.push(...shuffle(groups.get(w)));
  return out;
}

function buildRecommendedSession(limit = 20) {
  const ordered = orderByPriorityAndUnseen(CARDS);
  return { cards: ordered.slice(0, limit), label: 'おすすめ（全分野・優先度順）' };
}

function buildReviewSession() {
  const ids = new Set(store.reviewIds(CARDS));
  const cards = shuffle(CARDS.filter((c) => ids.has(c.id)));
  return { cards, label: '要復習の用語' };
}

function buildSectionSession(section, limit = 30) {
  const cards = orderByPriorityAndUnseen(CARDS.filter((c) => c.section === section)).slice(0, limit);
  return { cards, label: section };
}

function startSession(built) {
  if (!built.cards.length) { alert('該当する用語がありません。'); return; }
  session = { cards: built.cards, index: 0, label: built.label, revealed: false, knownCount: 0 };
  location.hash = '#/study';
  renderStudy();
}

/* ============================================================ 学習（1問ずつ）画面 */

function renderStudy() {
  const { cards, index } = session;
  const card = cards[index];
  titleEl.textContent = session.label;
  const total = cards.length;
  const meta = SECTION_META[card.section];
  const revealed = session.revealed;

  app.innerHTML = `
    <section class="panel quiz">
      <div class="quiz-progress">
        <div class="quiz-progress-bar"><div style="width:${Math.round((index / total) * 100)}%"></div></div>
        <span class="muted small">${index + 1} / ${total}</span>
      </div>
      <div class="quiz-tags">
        <span class="tag" style="--accent:${meta.color}">${esc(card.section)}</span>
        <span class="tag tag-outline">${esc(card.category)}</span>
        <span class="tag tag-priority">${PRIORITY_LABEL[card.priority] || ''}</span>
      </div>

      <div class="term-face">
        <p class="term-main">${esc(card.term)}</p>
        <p class="term-reading">${esc(card.reading)}</p>
      </div>

      ${revealed ? `
        <div class="answer-panel ok">
          <p class="answer-headline">意味</p>
          <p>${linkify(card.meaning, card)}</p>
          <div class="detail">
            <p>${linkify(card.detail, card)}</p>
            ${relatedTermsHtml(card)}
            <p class="muted small">出典: ${esc(sourceLabel(card))}</p>
          </div>
          <p class="muted small">下線の語をタップすると意味がすぐ確認できます</p>
        </div>
        <div class="answer-actions rate-actions">
          <button class="btn btn-outline" id="btn-again">😵 まだ怪しい</button>
          <button class="btn btn-primary" id="btn-known">👍 覚えた</button>
        </div>
      ` : `
        <div class="answer-actions">
          <button class="btn btn-primary btn-lg" id="btn-reveal">意味を見る</button>
        </div>
      `}
    </section>
  `;

  if (!revealed) {
    app.querySelector('#btn-reveal').addEventListener('click', () => { session.revealed = true; renderStudy(); });
  } else {
    app.querySelector('#btn-again').addEventListener('click', () => onRate(card, false));
    app.querySelector('#btn-known').addEventListener('click', () => onRate(card, true));
  }

  footEl.textContent = session.label;
}

function onRate(card, known) {
  store.mark(card.id, known);
  if (known) session.knownCount += 1;
  session.index += 1;
  session.revealed = false;
  if (session.index >= session.cards.length) {
    if (location.hash === '#/done') renderDone(); else location.hash = '#/done';
  } else if (location.hash === '#/study') {
    renderStudy();
  } else {
    location.hash = '#/study';
  }
}

/* ============================================================ 完了画面 */

function renderDone() {
  titleEl.textContent = '完了';
  const { cards, label, knownCount } = session;
  const total = cards.length;
  const stillWeak = cards.filter((c) => !store.isMastered(c.id));

  app.innerHTML = `
    <section class="panel result-hero">
      <p class="muted">${esc(label)}</p>
      <p class="result-score">${knownCount} / ${total}<span class="result-pct">「覚えた」</span></p>
      <div class="hero-actions">
        ${stillWeak.length ? '<button class="btn btn-warn" id="btn-retry-weak">🔁 まだ怪しい用語だけもう一度</button>' : ''}
        <button class="btn btn-outline" id="btn-home">ホームに戻る</button>
      </div>
    </section>
  `;

  const retryBtn = app.querySelector('#btn-retry-weak');
  if (retryBtn) retryBtn.addEventListener('click', () => startSession({ cards: shuffle(stillWeak), label: `${label}（要復習分）` }));
  app.querySelector('#btn-home').addEventListener('click', () => { session = null; location.hash = '#/'; });

  footEl.textContent = `${knownCount}/${total} 「覚えた」`;
}

/* ============================================================ 一覧画面 */

function renderList() {
  titleEl.textContent = '用語一覧';
  const q = listFilter.q.trim();
  let cards = CARDS.filter((c) => !listFilter.section || c.section === listFilter.section);
  if (q) {
    const needle = q.toLowerCase();
    cards = cards.filter((c) => [c.term, c.reading, c.meaning, c.category].some((v) => String(v).toLowerCase().includes(needle)));
  }

  const groups = new Map();
  for (const c of cards) {
    const key = `${c.section}／${c.category}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }

  const sectionChips = [`<button class="chip ${!listFilter.section ? 'active' : ''}" data-chip="">すべて</button>`]
    .concat(SECTIONS.map((s) => `<button class="chip ${listFilter.section === s ? 'active' : ''}" data-chip="${esc(s)}">${esc(s)}</button>`))
    .join('');

  const groupsHtml = [...groups.entries()].map(([key, items]) => `
    <div class="list-group">
      <h4>${esc(key)}（${items.length}）</h4>
      ${items.map((c) => `
        <details class="list-item">
          <summary>
            <span class="list-term">${esc(c.term)}</span>
            <span class="list-reading muted">${esc(c.reading)}</span>
            ${store.isMastered(c.id) ? '<span class="chip-ok">習得済み</span>' : ''}
          </summary>
          <div class="list-body">
            <p>${linkify(c.meaning, c)}</p>
            <p class="muted">${linkify(c.detail, c)}</p>
            ${relatedTermsHtml(c)}
            <p class="muted small">出典: ${esc(sourceLabel(c))}</p>
          </div>
        </details>
      `).join('')}
    </div>
  `).join('') || '<p class="muted">該当する用語がありません。</p>';

  app.innerHTML = `
    <section class="panel">
      <input type="search" class="search-box" id="search-input" placeholder="用語・読み・意味で検索" value="${esc(listFilter.q)}">
      <div class="chips">${sectionChips}</div>
      <p class="muted small">${cards.length}語 表示中</p>
    </section>
    <section class="panel">${groupsHtml}</section>
  `;

  app.querySelector('#search-input').addEventListener('input', (ev) => { listFilter.q = ev.target.value; renderList(); });
  app.querySelectorAll('[data-chip]').forEach((btn) => {
    btn.addEventListener('click', () => { listFilter.section = btn.dataset.chip || null; renderList(); });
  });

  footEl.textContent = `${cards.length}語 表示中`;
}

boot();
