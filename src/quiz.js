// Quiz viral (31 déc. 2026) : on partage son résultat sur WhatsApp, avec le lien d'invitation si on est membre.
(function quiz() {
  const box = document.querySelector('[data-quiz]');
  if (!box) return;
  const R = {
    T: { titre: 'Le cœur de la tradition', texte: 'Pour toi, un mariage se construit avec les deux familles, au village comme ici. Tu cherches quelqu’un qui respecte nos racines et qui rêve d’une grande tameɣra, avec les youyous et toute la famille.' },
    P: { titre: 'Le pont entre deux rives', texte: 'Un pied ici, un pied au pays : tu sais vivre entre la France et l’Algérie, ou le Canada. Tu cherches quelqu’un d’ouvert, qui n’a pas peur de la distance ni du mélange des cultures.' },
    R: { titre: 'Le romantique discret', texte: 'Tu crois aux mots doux, aux longues conversations et aux regards qui en disent long. Pudique mais passionné·e, tu cherches une vraie complicité avant tout.' },
    B: { titre: 'Le bâtisseur, la bâtisseuse', texte: 'Sérieux, stabilité, projets : tu veux construire du solide. Tu cherches quelqu’un de fiable, prêt à poser les bases d’une vie à deux dès le départ.' },
  };
  const Q = [
    ['Ton mariage idéal ?', [['Au village, avec toute la famille', 'T'], ['Une fête ici et une au pays', 'P'], ['Petit comité : l’essentiel, c’est nous', 'R'], ['Simple : le plus important, c’est la maison après', 'B']]],
    ['La première rencontre parfaite ?', [['Présenté·e par la famille', 'T'], ['Un appel vidéo entre deux pays', 'P'], ['Un café, puis des heures de messages', 'R'], ['On parle tout de suite de nos projets', 'B']]],
    ['La belle-famille, pour toi…', [['Une deuxième famille', 'T'], ['On fera avec les deux cultures', 'P'], ['On garde notre bulle à deux', 'R'], ['Des règles claires dès le début', 'B']]],
    ['Un week-end parfait ?', [['Un grand repas de famille, couscous', 'T'], ['Un aller-retour à Tizi ou à Béjaïa', 'P'], ['Une balade avec de la musique kabyle', 'R'], ['Visiter des appartements', 'B']]],
    ['Ce qui te fait craquer ?', [['Le respect des traditions', 'T'], ['L’ouverture d’esprit', 'P'], ['La douceur des mots', 'R'], ['Le sérieux et la stabilité', 'B']]],
    ['Dans 5 ans, tu te vois…', [['Des enfants et une grande maison familiale', 'T'], ['Entre ici et là-bas', 'P'], ['Toujours amoureux comme au premier jour', 'R'], ['Propriétaires, avec nos projets réalisés', 'B']]],
  ];
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
  const score = { T: 0, P: 0, R: 0, B: 0 };
  let i = 0;
  const lien = () => { let l = location.origin + '/quiz/'; try { const c = localStorage.getItem('lfb-mon-code'); if (c && /^\d{1,7}$/.test(c)) l += `?invite=${c}`; } catch { /* */ } return l; };
  const montrer = () => {
    if (i < Q.length) {
      const [q, rep] = Q[i];
      box.innerHTML = `<p class="quiz-etape">Question ${i + 1} sur ${Q.length}</p><h2>${esc(q)}</h2><div class="quiz-choix">${rep.map(([t, k]) => `<button type="button" class="btn btn-line" data-r="${k}">${esc(t)}</button>`).join('')}</div>`;
      return;
    }
    const k = Object.keys(score).sort((a, b) => score[b] - score[a])[0];
    const r = R[k];
    box.innerHTML = `<p class="quiz-etape">Ton résultat</p><h2>${esc(r.titre)}</h2><p>${esc(r.texte)}</p><p><button type="button" class="btn btn-privilege" data-quiz-partager="${esc(r.titre)}">Partager mon résultat sur WhatsApp</button></p><p><a class="btn btn-ink" href="/rencontres/#confier">Trouver ma moitié sur TAYRI, gratuitement</a></p><p><button type="button" class="btn btn-line" data-quiz-rejouer>Refaire le quiz</button></p>`;
    try { localStorage.setItem('lfb-quiz', k); } catch { /* */ }
  };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-r]');
    if (b) { score[b.dataset.r]++; i++; montrer(); box.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (e.target.closest('[data-quiz-rejouer]')) { Object.keys(score).forEach((x) => { score[x] = 0; }); i = 0; montrer(); return; }
    const p = e.target.closest('[data-quiz-partager]');
    if (p) {
      const texte = `J’ai fait le quiz « Quel·le futur·e marié·e kabyle es-tu ? » : je suis « ${p.dataset.quizPartager} » 😄 Et toi ? ${lien()}`;
      try { if (navigator.share) { await navigator.share({ title: 'TAYRI', text: texte }); return; } } catch { return; }
      location.href = `https://wa.me/?text=${encodeURIComponent(texte)}`;
    }
  });
  montrer();
})();
