// Familieyatzy – brukergrensesnitt og spillflyt.
(() => {
  'use strict';
  const G = window.YatzyGame;
  const Spill = window.Spill || { track() {}, wireFeedback() {}, counting: false };
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const KEY = 'familieyatzy:';
  function load(k, d) { try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : d; } catch { return d; } }
  function store(k, v) { try { v == null ? localStorage.removeItem(KEY + k) : localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* privat modus */ } }

  const AI_LABEL = { lett: 'Data – lett', middels: 'Data – middels', vanskelig: 'Data – vanskelig' };
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  let setup = load('setup', { mode: 'maxi', players: [{ name: 'Spiller 1', ai: null }, { name: 'Datamaskinen', ai: 'middels' }] });
  let S = load('game', null);
  if (S && S.done) S = null;
  let pending = null;
  let aiBusy = false;
  let rulesReturn = 'start';

  const cp = () => S.players[S.cur];
  const mode = () => G.MODES[S.mode];
  const rollsAllowed = () => 3 + (mode().saveRolls ? cp().saved : 0);
  const humans = () => S.players.filter(p => !p.ai).length;
  const persist = () => store('game', S);

  function show(id) {
    for (const s of ['start', 'game', 'end', 'rules']) $('#' + s).hidden = s !== id;
    window.scrollTo(0, 0);
  }

  // ---------------- Start ----------------
  function renderStart() {
    show('start');
    $('#mode-yatzy').setAttribute('aria-pressed', String(setup.mode === 'yatzy'));
    $('#mode-maxi').setAttribute('aria-pressed', String(setup.mode === 'maxi'));
    $('#players').innerHTML = setup.players.map((p, i) => `
      <li class="player-row">
        <input aria-label="Navn på spiller ${i + 1}" value="${esc(p.name)}" data-i="${i}" maxlength="14" autocomplete="off">
        <select aria-label="Type for spiller ${i + 1}" data-i="${i}">
          <option value="">Menneske</option>
          ${Object.entries(AI_LABEL).map(([k, l]) => `<option value="${k}" ${p.ai === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <button class="icon-btn" data-remove="${i}" aria-label="Fjern spiller ${i + 1}" ${setup.players.length <= 1 ? 'disabled' : ''}>✕</button>
      </li>`).join('');
    $('#add-player').disabled = setup.players.length >= 6;
    $('#continue').hidden = !S;
    const stats = load('stats', { played: 0, best: {} });
    const rec = m => stats.best[m] ? `<b>${stats.best[m].score}</b>${esc(stats.best[m].name)}` : '<b>–</b>Ingen ennå';
    $('#records').innerHTML = `<div>Yatzy${rec('yatzy')}</div><div>Maxi Yatzy${rec('maxi')}</div>
      <div style="grid-column:1/-1">Spill fullført: <strong>${stats.played}</strong></div>`;
  }

  $('#players').addEventListener('input', e => {
    const i = +e.target.dataset.i;
    if (e.target.tagName === 'INPUT') setup.players[i].name = e.target.value;
    store('setup', setup);
  });
  $('#players').addEventListener('change', e => {
    if (e.target.tagName !== 'SELECT') return;
    const i = +e.target.dataset.i;
    const p = setup.players[i];
    p.ai = e.target.value || null;
    if (p.ai && /^Spiller \d$/.test(p.name)) p.name = 'Datamaskinen';
    store('setup', setup);
  });
  $('#players').addEventListener('click', e => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    setup.players.splice(+b.dataset.remove, 1);
    store('setup', setup); renderStart();
  });
  $('#add-player').onclick = () => {
    if (setup.players.length >= 6) return;
    setup.players.push({ name: 'Spiller ' + (setup.players.length + 1), ai: null });
    store('setup', setup); renderStart();
    const inputs = document.querySelectorAll('#players input');
    inputs[inputs.length - 1].select();
  };
  $('#mode-yatzy').onclick = () => { setup.mode = 'yatzy'; store('setup', setup); renderStart(); };
  $('#mode-maxi').onclick = () => { setup.mode = 'maxi'; store('setup', setup); renderStart(); };
  $('#start-game').onclick = () => {
    if (S && !confirm('Du har et spill på gang. Vil du starte et nytt?')) return;
    newGame();
  };
  $('#continue').onclick = () => { renderGame(); maybeHandoffOrAI(); };
  $('#show-rules').onclick = () => { rulesReturn = 'start'; renderRules(); };

  // ---------------- Spillflyt ----------------
  function newGame() {
    const n = G.MODES[setup.mode].dice;
    const used = new Set();
    S = {
      mode: setup.mode, cur: 0, turn: 1, rolls: 0, done: false,
      dice: Array(n).fill(0), held: Array(n).fill(false),
      log: [], faces: [0, 0, 0, 0, 0, 0, 0],
      players: setup.players.map((p, i) => {
        let name = (p.name || '').trim() || 'Spiller ' + (i + 1);
        let base = name, k = 2;
        while (used.has(name)) name = `${base} ${k++}`;
        used.add(name);
        return { name, ai: p.ai, scores: {}, saved: 0 };
      }),
    };
    pending = null;
    persist();
    renderGame();
    maybeHandoffOrAI();
  }

  function doRoll() {
    if (!S || S.rolls >= rollsAllowed()) return;
    const rerolled = [];
    S.dice = S.dice.map((d, i) => {
      if (S.rolls > 0 && S.held[i]) return d;
      rerolled.push(i);
      return G.rollDie();
    });
    for (const i of rerolled) S.faces[S.dice[i]]++;
    S.rolls++;
    S.log.push({ t: S.turn, p: cp().name, r: S.rolls, d: S.dice.slice(), rr: rerolled });
    pending = null;
    persist();
    renderGame(rerolled);
  }

  function place(id) {
    const p = cp();
    if (p.scores[id] != null || S.rolls === 0) return;
    const cat = mode().cats.find(c => c.id === id);
    const s = G.score(S.mode, id, S.dice);
    p.scores[id] = s;
    if (mode().saveRolls) p.saved = rollsAllowed() - S.rolls;
    S.log.push({ t: S.turn, p: p.name, place: cat.name, s });
    pending = null;

    if (S.players.every(pl => G.isComplete(S.mode, pl.scores))) return finish();

    S.cur = (S.cur + 1) % S.players.length;
    if (S.cur === 0) S.turn++;
    S.rolls = 0;
    S.dice = S.dice.map(() => 0);
    S.held = S.held.map(() => false);
    persist();
    renderGame();
    maybeHandoffOrAI();
  }

  function maybeHandoffOrAI() {
    if (!S || S.done) return;
    if (cp().ai) { runAI(); return; }
    if (humans() >= 2 && S.rolls === 0) {
      $('#handoff-name').textContent = cp().name;
      $('#handoff').hidden = false;
      $('#handoff-ok').focus();
    }
  }
  $('#handoff-ok').onclick = () => { $('#handoff').hidden = true; };

  async function runAI() {
    if (aiBusy) return;
    aiBusy = true;
    const game = S;
    const alive = () => S === game && !$('#game').hidden;
    let chosen = null;
    try {
      renderGame();
      await wait(700); if (!alive()) return;
      if (S.rolls === 0) doRoll();
      const p = cp();
      while (S.rolls < rollsAllowed()) {
        await wait(650); if (!alive()) return;
        const holds = G.chooseHolds(S.mode, S.dice, p.scores, p.ai);
        if (holds.every(Boolean)) break;
        S.held = holds; renderGame();
        await wait(750); if (!alive()) return;
        doRoll();
      }
      await wait(700); if (!alive()) return;
      pending = G.chooseCategory(S.mode, S.dice, p.scores, p.ai);
      renderGame();
      await wait(1000); if (!alive()) return;
      chosen = pending;
    } finally {
      aiBusy = false;
    }
    // Utenfor try/finally, slik at neste datamotstander kan starte sin egen tur.
    if (chosen) place(chosen);
  }

  // ---------------- Tegning av spillet ----------------
  function renderGame(rolled = []) {
    show('game');
    const m = mode(), p = cp();
    const humanTurn = !p.ai && !aiBusy;
    const left = rollsAllowed() - S.rolls;
    $('#game-title').textContent = `${m.name} · runde ${Math.min(S.turn, m.cats.length)}/${m.cats.length}`;
    $('#turn-name').textContent = p.ai ? `${p.name} tenker …` : `${p.name} sin tur`;
    $('#turn-info').textContent = m.saveRolls && p.saved > 0 ? `${left} kast igjen (${p.saved} spart)` : `${left} kast igjen`;

    // Terninger
    $('#dice').innerHTML = S.dice.map((v, i) => {
      const on = PIPS[v] || [];
      const pips = Array.from({ length: 9 }, (_, k) => `<i class="${on.includes(k) ? 'on' : ''}"></i>`).join('');
      const label = v ? `Terning ${i + 1}: ${v}${S.held[i] ? ', holdt' : ''}` : `Terning ${i + 1}: ikke kastet`;
      return `<button class="die ${v ? '' : 'blank'} ${rolled.includes(i) ? 'rolling' : ''}" data-i="${i}"
        aria-pressed="${!!S.held[i] && S.rolls > 0}" aria-label="${label}" ${humanTurn && S.rolls > 0 && left > 0 ? '' : 'disabled'}>${pips}</button>`;
    }).join('');

    $('#hint').textContent = p.ai ? '' :
      S.rolls === 0 ? 'Trykk «Kast terningene» for å starte turen' :
      left > 0 ? 'Trykk på terninger for å holde dem, eller velg en rad' :
      'Ingen kast igjen – velg en rad i tabellen';

    // Knapper
    const roll = $('#roll');
    roll.textContent = S.rolls === 0 ? 'Kast terningene' : left > 0 ? `Kast igjen (${left})` : 'Velg en rad';
    roll.disabled = !humanTurn || left <= 0;
    const conf = $('#confirm');
    if (pending && !p.ai) {
      const cat = m.cats.find(c => c.id === pending);
      const s = G.score(S.mode, pending, S.dice);
      conf.textContent = s === 0 ? `Stryk ${cat.name} (0 poeng)` : `Sett ${s} poeng på ${cat.name}`;
      conf.hidden = false;
    } else conf.hidden = true;

    renderBoard(humanTurn);
  }

  function renderBoard(humanTurn) {
    const m = mode();
    const head = `<thead><tr><th scope="col" style="text-align:left;padding-left:10px">Rad</th>${S.players.map((pl, i) =>
      `<th scope="col" class="${i === S.cur ? 'cur' : ''}" title="${esc(pl.name)}">${esc(pl.name)}</th>`).join('')}</tr></thead>`;
    const totals = S.players.map(pl => G.totals(S.mode, pl.scores));
    const cell = (cat, pl, i) => {
      const v = pl.scores[cat.id];
      if (v != null) return `<td class="filled">${v === 0 ? '–' : v}</td>`;
      if (i === S.cur && S.rolls > 0) {
        const s = G.score(S.mode, cat.id, S.dice);
        return `<td class="opt ${s === 0 ? 'zero' : ''} ${pending === cat.id ? 'pending' : ''}"><button data-cat="${cat.id}"
          aria-label="${cat.name}: ${s} poeng" ${humanTurn ? '' : 'disabled'}>${s}</button></td>`;
      }
      return '<td></td>';
    };
    const row = cat => `<tr><th scope="row" title="${esc(cat.desc)}">${cat.name}</th>${S.players.map((pl, i) => cell(cat, pl, i)).join('')}</tr>`;
    let body = '<tbody>';
    m.cats.filter(c => c.upper).forEach(c => { body += row(c); });
    body += `<tr class="sum"><th scope="row">Sum</th>${totals.map(t => `<td>${t.upper}</td>`).join('')}</tr>`;
    body += `<tr class="sum"><th scope="row">Bonus (${m.bonusAt}+)</th>${totals.map(t =>
      `<td>${t.bonus ? t.bonus : t.upperLeft ? `<small>−${m.bonusAt - t.upper}</small>` : '–'}</td>`).join('')}</tr>`;
    m.cats.filter(c => !c.upper).forEach(c => { body += row(c); });
    body += `<tr class="total"><th scope="row">Totalt</th>${totals.map(t => `<td>${t.total}</td>`).join('')}</tr></tbody>`;
    $('#board').innerHTML = head + body;
  }

  $('#dice').addEventListener('click', e => {
    const d = e.target.closest('.die');
    if (!d || d.disabled) return;
    const i = +d.dataset.i;
    S.held[i] = !S.held[i];
    persist(); renderGame();
  });
  $('#roll').onclick = () => {
    if (cp().ai || aiBusy) return;
    try { navigator.vibrate && navigator.vibrate(15); } catch { /* ikke støttet */ }
    doRoll();
  };
  $('#board').addEventListener('click', e => {
    const b = e.target.closest('button[data-cat]');
    if (!b || b.disabled) return;
    const id = b.dataset.cat;
    if (pending === id) place(id); // trykk to ganger = bekreft
    else { pending = id; renderGame(); }
  });
  $('#confirm').onclick = () => { if (pending && !cp().ai) place(pending); };
  $('#to-menu').onclick = () => { renderStart(); };

  // ---------------- Kastlogg ----------------
  $('#open-log').onclick = () => {
    const total = S.faces.slice(1).reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...S.faces.slice(1));
    $('#bars').innerHTML = [1, 2, 3, 4, 5, 6].map(v => {
      const n = S.faces[v];
      const pct = total ? Math.round((n / total) * 100) : 0;
      return `<div class="bar"><b>${v}</b><span class="track"><span class="fill" style="width:${(n / max) * 100}%"></span></span><span>${n} (${pct} %)</span></div>`;
    }).join('') + `<p class="muted" style="font-size:13px;margin:4px 0 0">${total} terninger kastet. Forventet er rundt 17 % på hver.</p>`;
    $('#log-list').innerHTML = S.log.slice().reverse().map(e => e.place
      ? `<li><strong>${esc(e.p)}</strong> satte ${e.s} på ${esc(e.place)}</li>`
      : `<li>${esc(e.p)}, kast ${e.r}: ${e.d.map((v, i) => `<span class="face ${e.rr.includes(i) ? 'new' : ''}">${v}</span>`).join('')}</li>`
    ).join('') || '<li class="muted">Ingen kast ennå.</li>';
    $('#log').hidden = false;
  };
  $('#close-log').onclick = () => { $('#log').hidden = true; };
  $('#log').addEventListener('click', e => { if (e.target.id === 'log') $('#log').hidden = true; });

  // ---------------- Slutt ----------------
  function finish() {
    S.done = true;
    const ranked = S.players.map(p => ({ name: p.name, ai: p.ai, total: G.totals(S.mode, p.scores).total }))
      .sort((a, b) => b.total - a.total);
    const stats = load('stats', { played: 0, best: {} });
    stats.played++;
    let newRecord = false;
    for (const r of ranked) {
      if (r.ai) continue;
      if (!stats.best[S.mode] || r.total > stats.best[S.mode].score) { stats.best[S.mode] = { score: r.total, name: r.name }; newRecord = true; }
    }
    store('stats', stats);
    store('game', null);
    const humansN = S.players.filter(p => !p.ai).length;
    Spill.track(`yatzy-ferdig-${S.mode}-${humansN}menneske${humansN === 1 ? '' : 'r'}-${S.players.length - humansN}data`);

    show('end');
    $('#end-sub').textContent = `${mode().name} · ${ranked[0].name} vant!` + (newRecord ? ' Ny rekord! 🎉' : '');
    $('#podium').innerHTML = ranked.map((r, i) => `<li><span>${i + 1}. ${esc(r.name)}</span><span>${r.total}</span></li>`).join('');
    $('#ad').hidden = !!load('adfree', false);
    S = null;
  }
  $('#again').onclick = () => newGame();
  $('#end-menu').onclick = () => renderStart();
  $('#remove-ads').onclick = () => {
    alert('I app-versjonen blir dette et engangskjøp i App Store / Google Play. I denne prototypen skrus reklameplassen bare av.');
    store('adfree', true); $('#ad').hidden = true;
  };

  // ---------------- Regler ----------------
  function renderRules() {
    show('rules');
    const block = m => `<div class="card rules"><h2>${m.name}</h2>
      <p class="muted">${m.dice} terninger og 3 kast per tur. Hold terningene du vil beholde mellom kastene.
      Når turen er ferdig, setter du poeng på én ledig rad, eller stryker en rad med 0.
      Har du ${m.bonusAt} poeng eller mer øverst, får du ${m.bonus} i bonus.
      ${m.saveRolls ? '<br><strong>Spar kast:</strong> Kast du ikke bruker, spares til senere turer.' : ''}</p>
      <dl>${m.cats.map(c => `<dt>${c.name}</dt><dd>${c.desc}</dd>`).join('')}</dl></div>`;
    $('#rules-body').innerHTML = block(G.MODES.yatzy) + block(G.MODES.maxi);
  }
  $('#rules-back').onclick = () => (rulesReturn === 'game' && S ? renderGame() : renderStart());

  // ---------------- Oppstart ----------------
  renderStart();
  Spill.wireFeedback('Familieyatzy', () => `Spillmodus: ${setup.mode === 'maxi' ? 'Maxi Yatzy' : 'Yatzy'}, ${setup.players.length} spillere`);
  $('#privacy-count').hidden = !Spill.counting;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
