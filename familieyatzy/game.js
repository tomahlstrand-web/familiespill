// Familieyatzy – spillregler, poengberegning og datamotstander.
// Ren logikk uten DOM, slik at den kan testes med Node og gjenbrukes i neste spill.
(function (root) {
  'use strict';

  const UPPER_NAMES = ['Enere', 'Toere', 'Treere', 'Firere', 'Femmere', 'Seksere'];
  const upper = UPPER_NAMES.map((name, i) => ({
    id: 'u' + (i + 1), name, upper: i + 1, desc: `Summen av alle ${name.toLowerCase()}`,
  }));
  const c = (id, name, desc) => ({ id, name, desc });

  const MODES = {
    yatzy: {
      id: 'yatzy', name: 'Yatzy', dice: 5, bonusAt: 63, bonus: 50, yatzy: 50, saveRolls: false,
      cats: [
        ...upper,
        c('p1', 'Ett par', 'Det høyeste paret'),
        c('p2', 'To par', 'To ulike par'),
        c('k3', 'Tre like', 'Tre like terninger'),
        c('k4', 'Fire like', 'Fire like terninger'),
        c('s5', 'Liten straight', '1-2-3-4-5 gir 15 poeng'),
        c('s6', 'Stor straight', '2-3-4-5-6 gir 20 poeng'),
        c('h32', 'Hus', 'Tre like og to like'),
        c('ch', 'Sjanse', 'Summen av alle terningene'),
        c('y', 'Yatzy', 'Fem like gir 50 poeng'),
      ],
      // Forventet «normalscore» per rad – brukes av datamotstanderen.
      par: 3,
      base: { p1: 8, p2: 15, k3: 12, k4: 9, s5: 7, s6: 7, h32: 13, ch: 22, y: 14 },
    },
    maxi: {
      id: 'maxi', name: 'Maxi Yatzy', dice: 6, bonusAt: 84, bonus: 100, yatzy: 100, saveRolls: true,
      cats: [
        ...upper,
        c('p1', 'Ett par', 'Det høyeste paret'),
        c('p2', 'To par', 'To ulike par'),
        c('p3', 'Tre par', 'Tre ulike par'),
        c('k3', 'Tre like', 'Tre like terninger'),
        c('k4', 'Fire like', 'Fire like terninger'),
        c('k5', 'Fem like', 'Fem like terninger'),
        c('s5', 'Liten straight', '1-2-3-4-5 gir 15 poeng'),
        c('s6', 'Stor straight', '2-3-4-5-6 gir 20 poeng'),
        c('s16', 'Full straight', '1-2-3-4-5-6 gir 21 poeng'),
        c('h32', 'Hytte', 'Tre like og to like'),
        c('h33', 'Hus', 'To ganger tre like'),
        c('h42', 'Tårn', 'Fire like og to like'),
        c('ch', 'Sjanse', 'Summen av alle terningene'),
        c('y', 'Maxi Yatzy', 'Seks like gir 100 poeng'),
      ],
      par: 4,
      base: { p1: 10, p2: 18, p3: 18, k3: 14, k4: 12, k5: 8, s5: 9, s6: 9, s16: 9, h32: 18, h33: 16, h42: 15, ch: 27, y: 12 },
    },
  };

  // ---------- Tilfeldighet ----------
  // Ekte kast bruker kryptografisk tilfeldighet med forkastning (ingen skjevhet mot noen øyne).
  const LIMIT = Math.floor(0x100000000 / 6) * 6;
  const buf = new Uint32Array(1);
  function rollDie() {
    let x;
    do { root.crypto.getRandomValues(buf); x = buf[0]; } while (x >= LIMIT);
    return (x % 6) + 1;
  }

  // ---------- Poeng ----------
  function counts(dice) {
    const n = [0, 0, 0, 0, 0, 0, 0];
    for (const d of dice) if (d >= 1 && d <= 6) n[d]++;
    return n;
  }
  function ofKind(n, m) {
    for (let v = 6; v >= 1; v--) if (n[v] >= m) return v * m;
    return 0;
  }
  function pairs(n, want) {
    let sum = 0, found = 0;
    for (let v = 6; v >= 1 && found < want; v--) if (n[v] >= 2) { sum += 2 * v; found++; }
    return found === want ? sum : 0;
  }
  // a like av én verdi + b like av en annen verdi, høyest mulig sum.
  function combo(n, a, b) {
    let best = 0;
    for (let x = 6; x >= 1; x--) {
      if (n[x] < a) continue;
      for (let y = 6; y >= 1; y--) if (y !== x && n[y] >= b) best = Math.max(best, a * x + b * y);
    }
    return best;
  }
  function straight(n, from, to, pts) {
    for (let v = from; v <= to; v++) if (!n[v]) return 0;
    return pts;
  }

  function score(mode, id, dice) {
    if (!dice.length || dice.some(d => !d)) return 0;
    const n = counts(dice);
    if (id[0] === 'u') { const v = +id.slice(1); return v * n[v]; }
    switch (id) {
      case 'p1': return pairs(n, 1);
      case 'p2': return pairs(n, 2);
      case 'p3': return pairs(n, 3);
      case 'k3': return ofKind(n, 3);
      case 'k4': return ofKind(n, 4);
      case 'k5': return ofKind(n, 5);
      case 's5': return straight(n, 1, 5, 15);
      case 's6': return straight(n, 2, 6, 20);
      case 's16': return straight(n, 1, 6, 21);
      case 'h32': return combo(n, 3, 2);
      case 'h33': return combo(n, 3, 3);
      case 'h42': return combo(n, 4, 2);
      case 'ch': return dice.reduce((a, b) => a + b, 0);
      case 'y': return n.includes(dice.length) ? MODES[mode].yatzy : 0;
      default: return 0;
    }
  }

  function totals(mode, scores) {
    const m = MODES[mode];
    let up = 0, low = 0, upperLeft = 0;
    for (const cat of m.cats) {
      const s = scores[cat.id];
      if (s == null) { if (cat.upper) upperLeft++; continue; }
      if (cat.upper) up += s; else low += s;
    }
    const bonus = up >= m.bonusAt ? m.bonus : 0;
    return { upper: up, bonus, lower: low, total: up + bonus + low, upperLeft };
  }

  function isComplete(mode, scores) {
    return MODES[mode].cats.every(cat => scores[cat.id] != null);
  }

  // ---------- Datamotstander ----------
  function openCats(mode, scores) {
    return MODES[mode].cats.filter(cat => scores[cat.id] == null);
  }
  // Hvor «bra» det er å sette s poeng i en rad, sammenlignet med en normal score.
  function catValue(m, cat, s) {
    if (cat.upper) return (s - m.par * cat.upper) * 1.3 + s * 0.1;
    let v = s - m.base[cat.id];
    if (cat.id === 'y' && s > 0) v += 40;
    return v;
  }
  function bestValue(mode, dice, open) {
    const m = MODES[mode];
    let best = -1e9;
    for (const cat of open) {
      const v = catValue(m, cat, score(mode, cat.id, dice));
      if (v > best) best = v;
    }
    return best;
  }

  function chooseCategory(mode, dice, scores, level) {
    const m = MODES[mode];
    const open = openCats(mode, scores);
    let best = open[0], bestV = -1e9;
    for (const cat of open) {
      const s = score(mode, cat.id, dice);
      const v = level === 'lett' ? s : catValue(m, cat, s);
      if (v > bestV) { bestV = v; best = cat; }
    }
    return best.id;
  }

  // Returnerer hvilke terninger som skal holdes. Alle holdt = stopp å kaste.
  function chooseHolds(mode, dice, scores, level, rng) {
    rng = rng || Math.random;
    const n = dice.length;
    if (level === 'lett') {
      const cnt = counts(dice);
      let keep = 6;
      for (let v = 6; v >= 1; v--) if (cnt[v] > cnt[keep]) keep = v;
      return dice.map(d => d === keep);
    }
    const open = openCats(mode, scores);
    const samples = level === 'vanskelig' ? 240 : 30;
    const seen = new Set();
    let bestMask = (1 << n) - 1, bestVal = -1e9;
    for (let mask = 0; mask < (1 << n); mask++) {
      const kept = [];
      for (let i = 0; i < n; i++) if (mask & (1 << i)) kept.push(dice[i]);
      const key = kept.slice().sort().join('');
      if (seen.has(key)) continue;
      seen.add(key);
      let val;
      if (kept.length === n) {
        val = bestValue(mode, dice, open);
      } else {
        let sum = 0;
        const tmp = kept.slice();
        for (let s = 0; s < samples; s++) {
          tmp.length = kept.length;
          while (tmp.length < n) tmp.push(1 + Math.floor(rng() * 6));
          sum += bestValue(mode, tmp, open);
        }
        val = sum / samples;
      }
      if (val > bestVal) { bestVal = val; bestMask = mask; }
    }
    return dice.map((_, i) => !!(bestMask & (1 << i)));
  }

  const api = { MODES, rollDie, score, totals, isComplete, chooseCategory, chooseHolds };
  root.YatzyGame = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
