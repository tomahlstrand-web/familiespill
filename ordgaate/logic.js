// Ordgåte – spillregler uten DOM, slik at de kan testes med Node.
(function (root) {
  'use strict';
  const LEN = 5, TRIES = 6;
  const START = Date.UTC(2026, 10, 28); // Ordgåte nr. 1 = 28. november 2026

  // Dagens dato i norsk tid, uansett hvor telefonen står innstilt.
  function osloDate(now = new Date()) {
    const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const [y, m, d] = s.split('-').map(Number);
    return { y, m, d };
  }
  function dayNumber(now = new Date()) {
    const { y, m, d } = osloDate(now);
    return Math.round((Date.UTC(y, m - 1, d) - START) / 86400000) + 1;
  }
  function answerFor(day, svar) {
    const i = (((day - 1) % svar.length) + svar.length) % svar.length;
    return svar[i];
  }
  // Millisekunder til neste ord (midnatt norsk tid).
  function msToNext(now = new Date()) {
    const t = now.getTime();
    const today = dayNumber(now);
    let lo = t, hi = t + 26 * 3600000;
    while (hi - lo > 1000) { const mid = (lo + hi) / 2; if (dayNumber(new Date(mid)) === today) lo = mid; else hi = mid; }
    return hi - t;
  }

  // Fargelegging med riktig håndtering av doble bokstaver.
  function evaluate(guess, answer) {
    const res = Array(LEN).fill('absent');
    const left = {};
    for (let i = 0; i < LEN; i++) {
      if (guess[i] === answer[i]) res[i] = 'correct';
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < LEN; i++) {
      if (res[i] === 'correct') continue;
      if (left[guess[i]] > 0) { res[i] = 'present'; left[guess[i]]--; }
    }
    return res;
  }

  const RANK = { absent: 1, present: 2, correct: 3 };
  function keyboardState(guesses, answer) {
    const keys = {};
    for (const g of guesses) {
      const r = evaluate(g, answer);
      for (let i = 0; i < LEN; i++) if (!keys[g[i]] || RANK[r[i]] > RANK[keys[g[i]]]) keys[g[i]] = r[i];
    }
    return keys;
  }

  function shareText(title, guesses, answer, won, contrast) {
    const sq = { correct: contrast ? '🟧' : '🟩', present: contrast ? '🟦' : '🟨', absent: '⬜' };
    const rows = guesses.map(g => evaluate(g, answer).map(s => sq[s]).join(''));
    return `${title} ${won ? guesses.length : 'X'}/${TRIES}\n\n${rows.join('\n')}`;
  }

  const api = { LEN, TRIES, dayNumber, answerFor, msToNext, evaluate, keyboardState, shareText };
  root.OrdLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
