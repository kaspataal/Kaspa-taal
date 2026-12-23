/* Kaspa Taal — local learning memory, version 2 */
(function () {
  'use strict';
  const KEY = 'kaspa-taal-memory-v2';
  const LEGACY_KEY = 'kaspa-taal-progress-v1';
  const DAY = 24 * 60 * 60 * 1000;
  const DEFAULT_ITEM = 'a0-origin-ukraine';
  let state = { version: 2, items: {}, history: [], totals: { checks: 0, correct: 0, wrong: 0 }, legacyImported: false };
  let storageAvailable = true;

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); }
    catch (_) { storageAvailable = false; return null; }
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageAvailable = true; return true; }
    catch (_) { storageAvailable = false; return false; }
  }
  function ensureItem(itemId) {
    if (!state.items[itemId]) state.items[itemId] = {
      skills: {}, reviews: 0, correctStreak: 0, intervalDays: 0,
      ease: 2.3, dueAt: 0, lastReviewedAt: 0, mastered: false
    };
    return state.items[itemId];
  }
  function migrate() {
    const saved = read(KEY);
    if (saved && saved.version === 2) {
      state = { ...state, ...saved, items: saved.items || {}, history: saved.history || [],
        totals: saved.totals || { checks: 0, correct: 0, wrong: 0 } };
      return;
    }
    const old = read(LEGACY_KEY);
    if (old && !state.legacyImported) {
      state.totals = {
        checks: Number(old.checks) || 0,
        correct: Number(old.correct) || 0,
        wrong: Number(old.wrong) || 0
      };
      state.history = Array.isArray(old.history) ? old.history.slice(-500) : [];
      const item = ensureItem(DEFAULT_ITEM);
      const oldDue = Array.isArray(old.due) ? old.due : [];
      const latest = oldDue.reduce((max, entry) => Math.max(max, Number(entry.next) || 0), 0);
      if (latest) item.dueAt = latest;
      const correctCount = state.totals.correct;
      item.reviews = state.totals.checks;
      item.correctStreak = correctCount > 0 ? 1 : 0;
      item.intervalDays = correctCount > 0 ? 1 : 0;
      item.skills.recognition = { reviews: state.totals.checks, correct: correctCount,
        status: correctCount >= 3 ? 'developing' : 'learning' };
      if (!item.dueAt && state.totals.checks) item.dueAt = Date.now() + (correctCount ? DAY : 10 * 60 * 1000);
      state.legacyImported = true;
      state.history.push({ type: 'migration', at: Date.now(), note: 'Imported previous local progress' });
    }
    persist();
  }

  function recordReview(itemId, skill, correct) {
    const now = Date.now();
    const item = ensureItem(itemId);
    const skillName = skill || 'recognition';
    const skillData = item.skills[skillName] || { reviews: 0, correct: 0, status: 'learning' };
    skillData.reviews += 1;
    if (correct) skillData.correct += 1;
    skillData.status = skillData.reviews >= 5 && skillData.correct / skillData.reviews >= 0.8 ? 'developing' : 'learning';
    item.skills[skillName] = skillData;
    item.reviews += 1;
    item.lastReviewedAt = now;

    if (correct) {
      item.correctStreak += 1;
      const schedule = [1, 3, 7, 30, 90, 180];
      item.intervalDays = schedule[Math.min(item.correctStreak - 1, schedule.length - 1)];
      item.ease = Math.min(3.0, item.ease + 0.05);
      item.mastered = item.correctStreak >= 4 && skillData.reviews >= 5;
    } else {
      item.correctStreak = 0;
      item.intervalDays = 0;
      item.ease = Math.max(1.3, item.ease - 0.2);
    }
    // Even mature knowledge remains in the review cycle; intervals are capped at six months.
    item.dueAt = now + (correct ? item.intervalDays * DAY : 10 * 60 * 1000);
    state.totals.checks += 1;
    if (correct) state.totals.correct += 1; else state.totals.wrong += 1;
    state.history.push({ itemId, skill: skillName, correct: !!correct, at: now, dueAt: item.dueAt });
    if (state.history.length > 1000) state.history = state.history.slice(-1000);
    persist();
    return { ...item };
  }

  function getDueItems(now) {
    const time = typeof now === 'number' ? now : Date.now();
    return Object.keys(state.items).filter(id => state.items[id].dueAt && state.items[id].dueAt <= time)
      .map(id => ({ itemId: id, ...state.items[id] }));
  }
  function getItem(itemId) { return state.items[itemId] ? { ...state.items[itemId] } : null; }
  function getStats() {
    const items = Object.values(state.items);
    return {
      checks: state.totals.checks, correct: state.totals.correct, wrong: state.totals.wrong,
      due: getDueItems().length, trackedItems: items.length,
      mastered: items.filter(item => item.mastered).length,
      localOnly: true, storageAvailable
    };
  }
  migrate();
  window.KaspaMemory = { recordReview, getDueItems, getStats, getItem };
})();