// Innstillinger for tilbakemelding og anonym besøkstelling.
// Tomt felt = funksjonen er skrudd av. Samme fil finnes i ordgaate/config.js og familieyatzy/config.js.
window.SPILL_CONFIG = {
  // Koden fra GoatCounter, f.eks. 'familiespill' hvis adressen er familiespill.goatcounter.com
  goatcounter: '',
  // E-postadresse eller lenke til et skjema (f.eks. Google Forms)
  tilbakemelding: '',
};

// Felles hjelpefunksjoner – brukes av begge spillene.
window.Spill = (() => {
  const CFG = window.SPILL_CONFIG || {};
  const code = /^[a-z0-9-]+$/.test(CFG.goatcounter || '') ? CFG.goatcounter : '';
  const live = location.protocol === 'https:' && !/^(localhost|127\.|\[::1\])/.test(location.hostname);

  // Anonym telling: ingen informasjonskapsler, ingen persondata (GoatCounter).
  if (code && live) {
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://gc.zgo.at/count.js';
    s.dataset.goatcounter = `https://${code}.goatcounter.com/count`;
    document.head.appendChild(s);
  }
  function track(name) {
    try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path: name, title: name, event: true }); } catch { /* ikke viktig */ }
  }

  // Lenke for tilbakemelding: skjema-URL eller ferdig utfylt e-post.
  function feedbackHref(game, extra) {
    const f = (CFG.tilbakemelding || '').trim();
    if (!f) return null;
    if (/^https:\/\//.test(f)) return f;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f)) return null;
    const body = `Skriv tilbakemeldingen din her:\n\n\n---\nSpill: ${game}${extra ? '\n' + extra : ''}\nEnhet: ${navigator.userAgent}`;
    return `mailto:${f}?subject=${encodeURIComponent('Tilbakemelding: ' + game)}&body=${encodeURIComponent(body)}`;
  }
  // Viser alle .fb-link-elementer når tilbakemelding er satt opp.
  function wireFeedback(game, extraFn) {
    document.querySelectorAll('.fb-link').forEach(a => {
      const href = feedbackHref(game, extraFn ? extraFn() : '');
      a.hidden = !href;
      if (!href) return;
      a.href = href;
      if (href.startsWith('https')) { a.target = '_blank'; a.rel = 'noopener'; }
      a.onclick = () => { a.href = feedbackHref(game, extraFn ? extraFn() : '') || a.href; track(`${game.toLowerCase()}-tilbakemelding`); };
    });
  }
  return { track, wireFeedback, counting: !!(code && live) };
})();
