// Mode Live Écran : relit le débat toutes les 15 secondes. Une coupure réseau garde la question à l'écran.
(() => {
  const q = document.querySelector('[data-question]'), code = document.querySelector('[data-code]');
  async function lire() {
    try {
      const r = await fetch('/api/live/', { signal: AbortSignal.timeout(10000) });
      if (!r.ok) return;
      const { debat } = await r.json();
      q.textContent = debat ? debat.question.replace(/(\S)-(?=\S)/g, '$1\u2011') : 'Le débat arrive…';
      q.classList.toggle('long', q.textContent.length > 75);
      code.hidden = !debat?.code;
      code.querySelector('b').textContent = debat?.code ? `#TAYRI-${debat.code}` : '';
    } catch { /* on garde l'affichage */ }
  }
  lire(); setInterval(lire, 15000);
})();
