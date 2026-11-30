// Ordgåte – brukergrensesnitt og spillflyt.
(() => {
  'use strict';
  const L = window.OrdLogic;
  const SVAR = window.ORD.svar;
  const GYLDIGE = new Set(window.ORD.gyldige.split(' '));
  for (const w of SVAR) GYLDIGE.add(w);
  const Spill = window.Spill || { track() {}, wireFeedback() {}, counting: false };

  const $ = s => document.querySelector(s);
  const KEY = 'ordgaate:';
  const load = (k, d) => { try { const v = localStorage.getItem(KEY + k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* privat modus */ } };

  const ROWS = [['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', 'å'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ø', 'æ'], ['enter', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'back']];
  const PRAISE = ['Genialt!', 'Strålende!', 'Imponerende!', 'Flott!', 'Bra!', 'Puh, det holdt!'];
  const LETTER = /^[a-zæøå]$/;

  let settings = load('settings', { contrast: false, hard: false });
  let stats = load('stats', { played: 0, wins: 0, streak: 0, maxStreak: 0, lastDay: 0, dist: [0, 0, 0, 0, 0, 0] });
  const today = L.dayNumber();
  let daily = load('daily', null);
  if (!daily || daily.day !== today) daily = { day: today, answer: L.answerFor(today, SVAR), guesses: [], done: false, won: false };
  daily.answer = L.answerFor(today, SVAR); // tål endringer i ordlista
  let practice = load('practice', null);
  let mode = 'daily';
  let current = '';
  let busy = false;

  const game = () => (mode === 'daily' ? daily : practice);
  const save = () => { store('daily', daily); if (practice) store('practice', practice); };

  function newPractice() {
    let w;
    do { w = SVAR[Math.floor(Math.random() * SVAR.length)]; } while (w === daily.answer && SVAR.length > 1);
    practice = { answer: w, guesses: [], done: false, won: false };
    save();
  }

  // ---------- Tegning ----------
  function renderBoard() {
    const g = game();
    let html = '';
    for (let r = 0; r < L.TRIES; r++) {
      const word = g.guesses[r] ?? (r === g.guesses.length && !g.done ? current : '');
      const res = g.guesses[r] ? L.evaluate(g.guesses[r], g.answer) : null;
      html += `<div class="row" role="row" data-row="${r}">`;
      for (let i = 0; i < L.LEN; i++) {
        const ch = word[i] || '';
        const cls = res ? res[i] : ch ? 'filled' : '';
        const label = ch ? `${ch.toUpperCase()}${res ? ', ' + { correct: 'riktig plass', present: 'feil plass', absent: 'ikke i ordet' }[res[i]] : ''}` : 'tom';
        html += `<div class="tile ${cls}" role="gridcell" aria-label="${label}">${ch}</div>`;
      }
      html += '</div>';
    }
    $('#board').innerHTML = html;
  }
  function renderRow() {
    const row = $(`#board [data-row="${game().guesses.length}"]`);
    if (!row) return;
    [...row.children].forEach((t, i) => {
      const ch = current[i] || '';
      t.textContent = ch;
      t.className = 'tile' + (ch ? ' filled' : '');
      t.setAttribute('aria-label', ch ? ch.toUpperCase() : 'tom');
    });
  }
  function renderKeyboard() {
    const g = game();
    const ks = L.keyboardState(g.guesses, g.answer);
    $('#keyboard').innerHTML = ROWS.map(row => `<div class="krow">${row.map(k => {
      if (k === 'enter') return '<button class="key wide" data-key="enter">Gjett</button>';
      if (k === 'back') return '<button class="key wide" data-key="back" aria-label="Slett"><svg viewBox="0 0 24 24"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><path d="M18 9l-6 6M12 9l6 6"/></svg></button>';
      return `<button class="key ${ks[k] || ''}" data-key="${k}">${k}</button>`;
    }).join('')}</div>`).join('');
  }
  function renderHeader() {
    $('#subtitle').textContent = mode === 'daily' ? `Dagens ord nr. ${today}` : 'Øvingsmodus – ubegrenset';
    $('#btn-mode').setAttribute('aria-pressed', String(mode === 'practice'));
    $('#btn-mode').textContent = mode === 'practice' ? 'Dagens' : 'Øv';
  }
  function renderAll() { renderHeader(); renderBoard(); renderKeyboard(); }

  let toastTimer;
  function toast(msg, ms = 1600) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms);
  }
  function shake() {
    const row = $(`#board [data-row="${game().guesses.length}"]`);
    if (!row) return;
    row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
  }

  // ---------- Input ----------
  function press(k) {
    const g = game();
    if (busy || g.done) return;
    if (k === 'enter') return submit();
    if (k === 'back') { current = current.slice(0, -1); return renderRow(); }
    if (LETTER.test(k) && current.length < L.LEN) { current += k; renderRow(); }
  }

  function hardModeError(guess, g) {
    for (const prev of g.guesses) {
      const res = L.evaluate(prev, g.answer);
      for (let i = 0; i < L.LEN; i++) if (res[i] === 'correct' && guess[i] !== prev[i]) return `${i + 1}. bokstav må være ${prev[i].toUpperCase()}`;
      const need = {};
      for (let i = 0; i < L.LEN; i++) if (res[i] !== 'absent') need[prev[i]] = (need[prev[i]] || 0) + 1;
      for (const [ch, n] of Object.entries(need)) if ([...guess].filter(c => c === ch).length < n) return `Ordet må inneholde ${ch.toUpperCase()}`;
    }
    return null;
  }

  function submit() {
    const g = game();
    if (current.length < L.LEN) { toast('For få bokstaver'); return shake(); }
    if (!GYLDIGE.has(current)) { toast('Finner ikke ordet i ordlista'); return shake(); }
    if (settings.hard) { const err = hardModeError(current, g); if (err) { toast(err); return shake(); } }

    const guess = current;
    const rowIdx = g.guesses.length;
    g.guesses.push(guess);
    current = '';
    const won = guess === g.answer;
    const lost = !won && g.guesses.length >= L.TRIES;
    if (won || lost) {
      g.done = true; g.won = won;
      if (mode === 'daily') recordStats(won, g.guesses.length);
      Spill.track(mode === 'daily' ? (won ? `ordgaate-vunnet-${g.guesses.length}` : 'ordgaate-tapt') : 'ordgaate-ovingsrunde');
    }
    save();

    // Avsløring med flipp, én rute om gangen
    busy = true;
    const res = L.evaluate(guess, g.answer);
    const tiles = [...$(`#board [data-row="${rowIdx}"]`).children];
    tiles.forEach((t, i) => setTimeout(() => {
      t.classList.add('flip');
      setTimeout(() => { t.classList.remove('filled'); t.classList.add(res[i]); }, 250);
    }, i * 280));
    setTimeout(() => {
      busy = false;
      renderKeyboard();
      if (won) {
        $(`#board [data-row="${rowIdx}"]`).classList.add('win');
        toast(PRAISE[rowIdx]);
        setTimeout(openStats, 1800);
      } else if (lost) {
        toast(`Ordet var ${g.answer.toUpperCase()}`, 3000);
        setTimeout(openStats, 2200);
      }
    }, L.LEN * 280 + 300);
  }

  function recordStats(won, tries) {
    if (stats.lastDay === today) return; // allerede telt
    stats.played++;
    if (won) {
      stats.wins++;
      stats.dist[tries - 1]++;
      stats.streak = stats.lastWinDay === today - 1 ? stats.streak + 1 : 1;
      stats.lastWinDay = today;
      stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
    } else stats.streak = 0;
    stats.lastDay = today;
    store('stats', stats);
  }

  // ---------- Modaler ----------
  function open(id) { $(id).hidden = false; const c = $(id).querySelector('[data-close]'); if (c) c.focus(); }
  function closeAll() { document.querySelectorAll('.overlay').forEach(o => { o.hidden = true; }); clearInterval(countdown); }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]') || e.target.classList.contains('overlay')) closeAll();
  });

  let countdown;
  function openStats() {
    const g = game();
    const pct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
    $('#stats').innerHTML = [[stats.played, 'Spilt'], [pct, 'Vunnet %'], [stats.streak, 'På rad'], [stats.maxStreak, 'Beste rekke']]
      .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
    const max = Math.max(1, ...stats.dist);
    const mine = mode === 'daily' && daily.won ? daily.guesses.length : 0;
    $('#dist').innerHTML = stats.dist.map((n, i) =>
      `<div><b>${i + 1}</b><span class="${mine === i + 1 ? 'me' : ''}" style="width:${Math.max(8, (n / max) * 100)}%">${n}</span></div>`).join('');

    $('#result').innerHTML = g.done
      ? `<p class="answer">${g.won ? `Du klarte det på ${g.guesses.length} forsøk!` : 'Ikke i dag.'} Ordet var <b>${g.answer}</b></p>`
      : '';
    $('#h-stats').textContent = mode === 'practice' ? 'Øvingsrunde' : 'Statistikk';

    const acts = $('#stats-actions');
    if (mode === 'daily' && g.done) {
      acts.innerHTML = '<div class="next">Neste ord om<b id="cd"></b></div><button class="btn" id="share">Del</button>';
      const tick = () => {
        const s = Math.max(0, Math.floor(L.msToNext() / 1000));
        const el = $('#cd'); if (!el) return;
        el.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
        if (s === 0) location.reload();
      };
      tick(); clearInterval(countdown); countdown = setInterval(tick, 1000);
    } else if (mode === 'practice' && g.done) {
      acts.innerHTML = '<button class="btn secondary" id="share">Del</button><button class="btn" id="again">Nytt ord</button>';
    } else {
      acts.innerHTML = mode === 'daily' && !daily.done ? '<p class="muted" style="margin:0;text-align:center;flex:1">Statistikken oppdateres når dagens ord er løst.</p>' : '';
    }
    open('#m-stats');
  }
  $('#stats-actions').addEventListener('click', async e => {
    if (e.target.id === 'again') { closeAll(); newPractice(); current = ''; renderAll(); }
    if (e.target.id === 'share') {
      const g = game();
      const title = mode === 'daily' ? `Ordgåte #${today}` : 'Ordgåte (øving)';
      const text = L.shareText(title, g.guesses, g.answer, g.won, settings.contrast);
      Spill.track('ordgaate-delt');
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
        else { await navigator.clipboard.writeText(text); toast('Kopiert! Lim inn i chatten'); }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        toast('Kunne ikke dele – prøv igjen');
      }
    }
  });

  function renderSettings() {
    document.documentElement.dataset.contrast = String(settings.contrast);
    $('#sw-contrast').setAttribute('aria-checked', String(settings.contrast));
    $('#sw-hard').setAttribute('aria-checked', String(settings.hard));
  }
  $('#sw-contrast').onclick = () => { settings.contrast = !settings.contrast; store('settings', settings); renderSettings(); };
  $('#sw-hard').onclick = () => {
    const g = game();
    if (!settings.hard && g.guesses.length && !g.done) return toast('Kan bare slås på før første forsøk');
    settings.hard = !settings.hard; store('settings', settings); renderSettings();
  };

  $('#btn-help').onclick = () => open('#m-help');
  $('#btn-stats').onclick = openStats;
  $('#btn-settings').onclick = () => open('#m-settings');
  $('#btn-mode').onclick = () => {
    if (busy) return;
    mode = mode === 'daily' ? 'practice' : 'daily';
    if (mode === 'practice' && (!practice || practice.done)) newPractice();
    current = '';
    renderAll();
    toast(mode === 'practice' ? 'Øvingsmodus: teller ikke i statistikken' : 'Tilbake til dagens ord');
  };

  $('#keyboard').addEventListener('click', e => {
    const b = e.target.closest('[data-key]');
    if (b) { press(b.dataset.key); b.blur(); }
  });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') return closeAll();
    if (document.querySelector('.overlay:not([hidden])')) return; // en dialog er åpen
    const k = e.key === 'Enter' ? 'enter' : e.key === 'Backspace' ? 'back' : e.key.toLowerCase();
    if (k === 'enter' || k === 'back' || LETTER.test(k)) { e.preventDefault(); press(k); }
  });

  // ---------- Oppstart ----------
  save();
  renderSettings();
  renderAll();
  Spill.wireFeedback('Ordgåte', () => {
    const g = game();
    return `Dagens ord nr. ${today}${mode === 'practice' ? ' (øving)' : ''}\nMine forsøk: ${g.guesses.join(', ') || 'ingen ennå'}`;
  });
  $('#privacy-count').hidden = !Spill.counting;
  if (!load('seenHelp', false)) { open('#m-help'); store('seenHelp', true); }
  else if (daily.done) setTimeout(openStats, 400);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
