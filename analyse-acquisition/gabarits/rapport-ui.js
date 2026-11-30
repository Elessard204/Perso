// Interface du rapport : dessine chaque section à partir des résultats du moteur et gère les curseurs.
// Tout texte venu de l'analyse est inséré par textContent.
(function () {
  'use strict';
  const F = Format;
  const SVG = 'http://www.w3.org/2000/svg';
  const analyseBase = JSON.parse(document.getElementById('donnees-analyse').textContent);
  const regles = JSON.parse(document.getElementById('donnees-regles').textContent);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const val = (x) => (x !== null && typeof x === 'object' && !Array.isArray(x) && 'valeur' in x ? x.valeur : (x === undefined ? null : x));
  const $ = (id) => document.getElementById(id);

  // ---- Petits outils de construction du DOM ---------------------------------
  function el(balise, attrs, enfants) {
    const n = document.createElement(balise);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
    }
    for (const e of [].concat(enfants || [])) if (e !== null && e !== undefined) n.append(e);
    return n;
  }
  function svg(balise, attrs, texte) {
    const n = document.createElementNS(SVG, balise);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (texte !== undefined) n.textContent = texte;
    return n;
  }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function titre(section, texte, note) {
    section.append(el('h2', { text: texte }));
    if (note) section.append(el('p', { class: 'note prose', text: note, style: 'margin:-6px 0 12px' }));
  }
  function liste(items) { return el('ul', {}, items.map((t) => el('li', { text: t }))); }
  function tableau(entetes, lignes, options) {
    const o = options || {};
    const thead = el('thead', {}, el('tr', {}, entetes.map((h, i) => el('th', { text: h, class: (o.texte || []).includes(i) ? 'texte' : null }))));
    const tbody = el('tbody', {}, lignes.map((l) => {
      const cellules = Array.isArray(l) ? l : l.cellules;
      const tr = el('tr', { class: Array.isArray(l) ? null : l.classe });
      cellules.forEach((c, i) => {
        const objet = c !== null && typeof c === 'object' && !(c instanceof Node);
        const td = el('td', { class: [(o.texte || []).includes(i) ? 'texte' : '', objet ? (c.classe || '') : ''].join(' ').trim() || null });
        const contenu = objet ? c.texte : c;
        if (contenu instanceof Node) td.append(contenu); else td.textContent = contenu === null || contenu === undefined ? '' : String(contenu);
        tr.append(td);
      });
      return tr;
    }));
    return el('div', { class: 'defile' }, el('table', {}, [thead, tbody]));
  }
  const neg = (x, texte) => ({ texte, classe: typeof x === 'number' && x < 0 ? 'neg' : '' });
  const argentNeg = (x) => neg(x, F.argent(x));
  const GRAVITES = { critique: ['critique', 'Critique'], eleve: ['attention', 'Élevé'], moyen: ['neutre', 'Moyen'], info: ['neutre', 'Info'], bloquant: ['critique', 'Bloquant'], important: ['attention', 'Important'] };
  function pastille(gravite) {
    const g = GRAVITES[gravite] || ['neutre', gravite];
    return el('span', { class: 'pastille ' + g[0], text: g[1] });
  }
  const ETATS = { confirme: 'Confirmé', declare: 'Déclaré par le vendeur', hypothese: 'Hypothèse', manquant: 'Manquant' };

  // ---- Infobulle des graphiques ------------------------------------------------
  const bulle = $('infobulle');
  function survol(cible, texte) {
    cible.addEventListener('mousemove', (e) => {
      bulle.textContent = texte; bulle.hidden = false;
      const l = Math.min(e.clientX + 14, window.innerWidth - bulle.offsetWidth - 8);
      bulle.style.left = Math.max(8, l) + 'px'; bulle.style.top = (e.clientY + 16) + 'px';
    });
    cible.addEventListener('mouseleave', () => { bulle.hidden = true; });
    cible.append(svg('title', {}, texte));
  }

  // ---- Graphiques ---------------------------------------------------------------
  function graduations(min, max, n) {
    const brut = (max - min) / n || 1;
    const p = Math.pow(10, Math.floor(Math.log10(brut)));
    const pas = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= brut) || brut;
    const t = [];
    for (let x = Math.floor(min / pas) * pas; x <= max + pas * 1e-9; x += pas) t.push(Math.abs(x) < pas * 1e-9 ? 0 : x);
    return t;
  }
  // Barres verticales, une série. donnees : [{ etiquette, valeur, bulle }]
  function barres(titreGraphique, donnees, formatAxe, formatValeur) {
    const L = 520, H = 240, g = { h: 36, d: 12, b: 26, g: 58 };
    const valeurs = donnees.map((d) => d.valeur ?? 0);
    const ticks = graduations(Math.min(0, ...valeurs), Math.max(0, ...valeurs, 1e-9), 4);
    const min = ticks[0], max = ticks[ticks.length - 1];
    const y = (v) => g.h + (H - g.h - g.b) * (1 - (v - min) / (max - min || 1));
    const pas = (L - g.g - g.d) / donnees.length;
    const largeur = Math.min(34, pas * 0.62);
    const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, role: 'img', 'aria-label': titreGraphique });
    for (const t of ticks) {
      s.append(svg('line', { class: t === 0 ? 'axe' : 'grille', x1: g.g, x2: L - g.d, y1: y(t), y2: y(t) }));
      s.append(svg('text', { x: g.g - 8, y: y(t) + 4, 'text-anchor': 'end' }, formatAxe(t)));
    }
    donnees.forEach((d, i) => {
      const cx = g.g + pas * (i + 0.5);
      const v = d.valeur ?? 0;
      const haut = Math.min(y(v), y(0)), hBarre = Math.max(1, Math.abs(y(v) - y(0)));
      const r = Math.min(4, hBarre, largeur / 2);
      const x0 = cx - largeur / 2, x1 = cx + largeur / 2;
      // Extrémité de donnée arrondie, base carrée ancrée à l'axe.
      const chemin = v >= 0
        ? `M${x0},${haut + hBarre}V${haut + r}Q${x0},${haut} ${x0 + r},${haut}H${x1 - r}Q${x1},${haut} ${x1},${haut + r}V${haut + hBarre}Z`
        : `M${x0},${haut}V${haut + hBarre - r}Q${x0},${haut + hBarre} ${x0 + r},${haut + hBarre}H${x1 - r}Q${x1},${haut + hBarre} ${x1},${haut + hBarre - r}V${haut}Z`;
      const barre = svg('path', { class: 'barre' + (v < 0 ? ' neg' : ''), d: chemin });
      const zone = svg('rect', { class: 'zone', x: cx - pas / 2, y: g.h, width: pas, height: H - g.h - g.b });
      zone.addEventListener('mouseenter', () => barre.classList.add('survol'));
      zone.addEventListener('mouseleave', () => barre.classList.remove('survol'));
      survol(zone, d.bulle || `${d.etiquette} : ${formatValeur(d.valeur)}`);
      s.append(barre, zone);
      s.append(svg('text', { x: cx, y: H - 8, 'text-anchor': 'middle' }, d.etiquette));
      if (donnees.length <= 6) s.append(svg('text', { class: 'valeur', x: cx, y: (v >= 0 ? haut - 6 : haut + hBarre + 13), 'text-anchor': 'middle' }, formatValeur(d.valeur)));
    });
    return el('div', { class: 'graphique' }, [el('h3', { text: titreGraphique }), s]);
  }
  // Ligne, une série, avec seuil horizontal facultatif.
  function ligne(titreGraphique, donnees, formatValeur, seuil) {
    const L = 520, H = 240, g = { h: 36, d: 40, b: 26, g: 58 };
    const valeurs = donnees.map((d) => d.valeur ?? 0);
    const ticks = graduations(Math.min(...valeurs, seuil ? seuil.valeur : Infinity, 0.9) - 0.02, Math.max(...valeurs, seuil ? seuil.valeur : -Infinity) + 0.02, 4);
    const min = ticks[0], max = ticks[ticks.length - 1];
    const y = (v) => g.h + (H - g.h - g.b) * (1 - (v - min) / (max - min || 1));
    const pas = (L - g.g - g.d) / Math.max(1, donnees.length - 1);
    const x = (i) => g.g + pas * i;
    const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, role: 'img', 'aria-label': titreGraphique });
    for (const t of ticks) {
      s.append(svg('line', { class: 'grille', x1: g.g, x2: L - g.d, y1: y(t), y2: y(t) }));
      s.append(svg('text', { x: g.g - 8, y: y(t) + 4, 'text-anchor': 'end' }, formatValeur(t)));
    }
    if (seuil) {
      s.append(svg('line', { class: 'seuil', x1: g.g, x2: L - g.d, y1: y(seuil.valeur), y2: y(seuil.valeur) }));
      s.append(svg('text', { x: L - g.d + 4, y: y(seuil.valeur) + 4 }, seuil.etiquette));
    }
    s.append(svg('path', { class: 'ligne', d: donnees.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.valeur ?? 0)}`).join('') }));
    donnees.forEach((d, i) => {
      s.append(svg('circle', { class: 'point-ligne', cx: x(i), cy: y(d.valeur ?? 0), r: 4 }));
      s.append(svg('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, d.etiquette));
      const zone = svg('rect', { class: 'zone', x: x(i) - pas / 2, y: g.h, width: pas, height: H - g.h - g.b });
      survol(zone, d.bulle || `${d.etiquette} : ${formatValeur(d.valeur)}`);
      s.append(zone);
    });
    const dernier = donnees[donnees.length - 1];
    s.append(svg('text', { class: 'valeur', x: x(donnees.length - 1), y: y(dernier.valeur ?? 0) - 10, 'text-anchor': 'middle' }, formatValeur(dernier.valeur)));
    return el('div', { class: 'graphique' }, [el('h3', { text: titreGraphique }), s]);
  }

  // ---- État : analyse de travail et curseurs ---------------------------------
  let analyse = clone(analyseBase);
  const resBase = Moteur.analyser(analyseBase, regles);
  let res = resBase;
  let modifie = false;
  const baseDe = (r) => r.scenarios.find((s) => s.id === r.id_scenario_base);
  function poser(objet, cle, valeur) {
    const actuel = objet[cle];
    if (actuel !== null && typeof actuel === 'object' && !Array.isArray(actuel) && 'valeur' in actuel) actuel.valeur = valeur; else objet[cle] = valeur;
  }
  function programmeDuScenario(a) {
    const s = a.scenarios.find((x) => x.base === true);
    const refis = s.etapes.filter((e) => e.type === 'refinancement' && e.programme);
    if (refis.length) return refis[0].programme;
    const p = s.etapes.find((e) => e.type === 'pret' && e.programme);
    return p ? p.programme : null;
  }
  function tauxReel(a, programme) {
    if (!programme) return null;
    const sur = a.regles && a.regles.financement && a.regles.financement.programmes && a.regles.financement.programmes[programme];
    const s = sur ? val(sur.taux_reel) : null;
    return s !== null && s !== undefined ? s : val(regles.financement.programmes[programme].taux_reel);
  }
  function poserTaux(a, programme, taux) {
    a.regles = a.regles || {};
    a.regles.financement = a.regles.financement || {};
    a.regles.financement.programmes = a.regles.financement.programmes || {};
    a.regles.financement.programmes[programme] = a.regles.financement.programmes[programme] || {};
    a.regles.financement.programmes[programme].taux_reel = taux;
  }
  // Modifications par rapport à l'analyse d'origine, au format de « calculer.mjs --modifier ».
  function modifications() {
    const m = [];
    const prixBase = val(analyseBase.acquisition.prix_vise) ?? val(analyseBase.acquisition.prix_demande);
    const prix = val(analyse.acquisition.prix_vise) ?? val(analyse.acquisition.prix_demande);
    if (prix !== prixBase) m.push({ chemin: 'acquisition.prix_vise', valeur: prix });
    for (const cle of ['tga_evaluation', 'capture_cible', 'horizon_capture_mois']) {
      if (val(analyse.hypotheses[cle]) !== val(analyseBase.hypotheses[cle])) m.push({ chemin: 'hypotheses.' + cle, valeur: val(analyse.hypotheses[cle]) });
    }
    const idBase = analyseBase.scenarios.find((s) => s.base === true).id;
    const idActuel = analyse.scenarios.find((s) => s.base === true).id;
    if (idBase !== idActuel) {
      m.push({ chemin: `scenarios[${idBase}].base`, valeur: false });
      m.push({ chemin: `scenarios[${idActuel}].base`, valeur: true });
    }
    const prog = programmeDuScenario(analyse);
    if (prog && tauxReel(analyse, prog) !== tauxReel(analyseBase, prog)) {
      m.push({ chemin: `regles.financement.programmes.${prog}.taux_reel`, valeur: tauxReel(analyse, prog) });
    }
    return m;
  }

  // ---- Sections -------------------------------------------------------------------
  function dessinerEntete() {
    const s = vider($('entete'));
    const b = baseDe(res);
    const im = analyse.immeuble;
    const c = analyseBase.commentaire || {};
    s.append(el('div', {}, [
      el('h3', { text: 'Analyse d’acquisition · 2L Capital' }),
      el('h1', { text: im.nom || im.adresse || 'Immeuble' }),
      el('p', { class: 'sous-titre', text: [im.adresse, im.municipalite, `${res.immeuble.logements} logements`, analyse.meta && analyse.meta.date_analyse ? `analyse du ${analyse.meta.date_analyse}` : null].filter(Boolean).join(' · ') }),
    ]));
    if (res.garde_fou.favorable_interdit) s.append(el('div', { class: 'bandeau critique', role: 'alert', text: res.garde_fou.raison }));
    if (modifie) {
      const retour = el('button', { class: 'secondaire sans-impression', type: 'button', text: 'Revenir à la base' });
      retour.addEventListener('click', reinitialiser);
      s.append(el('div', { class: 'bandeau info', id: 'bandeau-modifie' }, [el('span', { text: 'Chiffres modifiés : le commentaire décrit le scénario de base.' }), retour]));
    }
    s.append(el('p', { class: 'recommandation', text: c.recommandation || 'Analyse à commenter : la recommandation du directeur financier n’est pas encore rédigée.' }));
    const verdict = b.score.verdict;
    const ton = verdict === 'ACHAT FORT' || verdict === 'SOLIDE' ? 'bon' : verdict === 'MARGINAL' ? 'attention' : 'critique';
    const fait = (etiquette, valeur, extra) => el('div', { class: 'fait' }, [el('h3', { text: etiquette }), el('span', { class: 'valeur', text: valeur }), extra || null]);
    const pc = res.prix_cible;
    s.append(el('div', { class: 'entete-faits' }, [
      fait('Prix demandé', F.argent(val(analyse.acquisition.prix_demande))),
      fait('Prix analysé', F.argent(res.prix_analyse), el('span', { class: 'note', text: F.argent(res.indicateurs.prix_par_porte) + ' par porte' })),
      pc ? fait('Fourchette du prix cible', `${F.argentCourt(pc.fourchette[0])} à ${F.argentCourt(pc.fourchette[1])}`, el('span', { class: 'note', text: 'Prix de retrait : ' + F.argent(pc.retrait) })) : null,
      fait('Scénario de base', b.nom),
      fait(`Score 2L (sur ${b.score.max_total})`, F.nombre(b.score.total, 1), el('span', { class: 'pastille ' + ton, text: verdict + (b.score.plafonne ? ' (plafonné)' : '') })),
    ]));
  }

  function dessinerPourquoi() {
    const s = vider($('pourquoi'));
    const c = analyseBase.commentaire || {};
    titre(s, 'Pourquoi');
    const blocs = [['Raisons', c.raisons], ['Conditions à mettre dans l’offre', c.conditions_offre], ['Points de négociation', c.negociation]].filter((b) => b[1] && b[1].length);
    if (!blocs.length) { s.append(el('p', { class: 'note', text: 'Le commentaire du directeur financier n’est pas encore rédigé pour ce dossier.' })); return; }
    s.append(el('div', { class: 'colonnes' }, blocs.map((b) => el('div', {}, [el('h3', { text: b[0] }), liste(b[1])]))));
  }

  function dessinerPoints() {
    const s = vider($('points-attention'));
    titre(s, 'Points d’attention', 'Classés par gravité. Les signaux chiffrés viennent du moteur de calcul; les autres, de la lecture du dossier.');
    const ordre = { critique: 0, eleve: 1, moyen: 2, info: 3 };
    const unite = (x) => (x.valeur === null || x.valeur === undefined ? '' : x.unite === 'argent' ? F.argent(x.valeur) : x.unite === 'ratio' ? F.ratio(x.valeur)
      : x.unite === 'pourcent' ? F.pourcent(x.valeur, 0) : x.unite === 'unites' ? `${x.valeur} logement(s)` : F.nombre(x.valeur));
    const dossier = ((analyseBase.commentaire || {}).points_attention || []).map((p) => ({ gravite: p.gravite || 'moyen', titre: p.titre, detail: p.detail, action: p.action }));
    const moteur = res.signaux.map((x) => ({ gravite: x.gravite, titre: x.message, detail: unite(x), action: x.action }));
    const tous = dossier.concat(moteur).sort((x, y) => (ordre[x.gravite] ?? 2) - (ordre[y.gravite] ?? 2));
    if (!tous.length) { s.append(el('p', { class: 'note', text: 'Aucun point d’attention relevé.' })); return; }
    s.append(el('div', { class: 'points' }, tous.map((p) => el('div', { class: 'point' }, [
      el('div', {}, pastille(p.gravite)),
      el('div', {}, [el('div', { class: 'titre' }, [p.titre, p.detail ? el('span', { class: 'mesure', text: p.detail }) : null]), p.action ? el('div', { class: 'action', text: p.action }) : null]),
    ]))));
  }

  function dessinerKpi() {
    const s = vider($('kpi'));
    const b = baseDe(res);
    titre(s, 'Indicateurs clés', `Scénario de base : ${b.nom}.`);
    const k = (etiquette, valeur, repere, alerte) => el('div', { class: 'kpi' + (alerte ? ' alerte' : '') }, [
      el('div', { class: 'etiquette', text: etiquette }), el('div', { class: 'valeur', text: valeur }), el('div', { class: 'repere', text: repere || '' })]);
    const tga = val(analyse.hypotheses.tga_evaluation);
    s.append(el('div', { class: 'kpis' }, [
      k('TGA d’acquisition', F.pourcent(res.indicateurs.tga_acquisition), 'Indicateur du prix payé · TGA d’évaluation ' + F.pourcent(tga)),
      k('Prix par porte', F.argent(res.indicateurs.prix_par_porte), 'MRB ' + F.fois(res.indicateurs.mrb)),
      k('RNE en place', F.argent(res.niveaux[0].rne), 'Normalisé aux barèmes 2L'),
      k('RNE stabilisé', F.argent(b.stabilise.rne), `Rythme annuel du mois ${b.stabilise.mois}, indexation comprise`),
      k('RCD stabilisé', b.stabilise.sans_dette ? 'Sans dette' : F.ratio(b.stabilise.rcd), 'Sous 1,00 : la dette n’est pas couverte', !b.stabilise.sans_dette && b.stabilise.rcd < 1),
      k('Mise de fonds', F.argent(b.equite.mise_de_fonds), 'Équité totale ' + F.argent(b.equite.equite_totale)),
      k('Argent qui reste', F.argent(b.equite.argent_qui_reste), 'Encaisse libérée ' + F.argent(b.equite.encaisse_liberee)),
      k('Valeur créée', F.argent(b.equite.valeur_creee), b.refinancement ? 'Au refinancement' : 'Au mois 12, sans refinancement', b.equite.valeur_creee < 0),
      k(`TRI sur ${b.rendement.horizon_ans} ans`, F.pourcent(b.rendement.tri, 1), 'Avant impôt'),
      k('Multiple sur l’équité', F.fois(b.rendement.multiple), 'Profit ' + F.argent(b.rendement.profit)),
      k('Flux par porte', F.argent(b.stabilise.flux_par_porte_mois), 'Par mois, stabilisé', b.stabilise.flux_par_porte_mois < 0),
      k('Réserve suggérée', F.argent(Math.max(b.equite.reserve_suggeree, 0)), 'Portage transitoire majoré de 30 %'),
    ]));
  }

  function construireCurseurs() {
    const s = vider($('curseurs'));
    titre(s, 'Tester une hypothèse', 'Déplacer un curseur recalcule tout le rapport. Le commentaire, lui, reste celui du scénario de base.');
    const demande = val(analyseBase.acquisition.prix_demande);
    const prog = programmeDuScenario(analyseBase);
    const defs = [
      { id: 'c-prix', nom: 'Prix d’achat', min: Math.round(demande * 0.7 / 5000) * 5000, max: Math.round(demande * 1.1 / 5000) * 5000, pas: 5000,
        lire: (a) => val(a.acquisition.prix_vise) ?? val(a.acquisition.prix_demande), ecrire: (a, v) => poser(a.acquisition, 'prix_vise', v), fmt: F.argent },
      { id: 'c-tga', nom: 'TGA d’évaluation', min: 0.03, max: 0.065, pas: 0.0005,
        lire: (a) => val(a.hypotheses.tga_evaluation), ecrire: (a, v) => poser(a.hypotheses, 'tga_evaluation', v), fmt: (v) => F.pourcent(v) },
      { id: 'c-capture', nom: 'Capture cible (du potentiel)', min: Math.floor(resBase.revenus.pct_en_place * 100) / 100, max: 1, pas: 0.01,
        lire: (a) => val(a.hypotheses.capture_cible), ecrire: (a, v) => poser(a.hypotheses, 'capture_cible', v), fmt: (v) => F.pourcent(v, 0) },
      { id: 'c-horizon', nom: 'Horizon de capture', min: 0, max: 48, pas: 1,
        lire: (a) => val(a.hypotheses.horizon_capture_mois), ecrire: (a, v) => poser(a.hypotheses, 'horizon_capture_mois', v), fmt: (v) => `${v} mois` },
    ];
    if (prog) defs.push({ id: 'c-taux', nom: 'Taux réel du prêt', min: 0.02, max: 0.08, pas: 0.0005,
      lire: (a) => tauxReel(a, programmeDuScenario(a) || prog), ecrire: (a, v) => poserTaux(a, programmeDuScenario(a) || prog, v), fmt: (v) => F.pourcent(v) });
    const grille = el('div', { class: 'curseurs' });
    const arrondir = (v, pas) => Math.round(v / pas) * pas;
    for (const d of defs) {
      const sortie = el('output', { for: d.id, text: d.fmt(d.lire(analyse)) });
      const entree = el('input', { type: 'range', id: d.id, min: d.min, max: d.max, step: d.pas, value: d.lire(analyse) });
      entree.addEventListener('input', () => {
        const v = Number(arrondir(Number(entree.value), d.pas).toFixed(6));
        d.ecrire(analyse, v); sortie.textContent = d.fmt(v); recalculer();
      });
      d.entree = entree; d.sortie = sortie;
      grille.append(el('div', { class: 'curseur' }, [el('label', { for: d.id }, [el('span', { text: d.nom }), sortie]), entree]));
    }
    const choix = el('select', { id: 'c-scenario' }, analyseBase.scenarios.map((x) => el('option', { value: x.id, text: `${x.id} — ${x.nom}` })));
    choix.value = analyse.scenarios.find((x) => x.base === true).id;
    choix.addEventListener('change', () => { analyse.scenarios.forEach((x) => { x.base = x.id === choix.value; }); synchroniser(); recalculer(); });
    grille.append(el('div', { class: 'curseur' }, [el('label', { for: 'c-scenario' }, el('span', { text: 'Scénario de base' })), choix]));
    s.append(grille);
    const retour = el('button', { class: 'secondaire', type: 'button', text: 'Revenir à la base' });
    retour.addEventListener('click', reinitialiser);
    const copier = el('button', { type: 'button', text: 'Copier mes modifications' });
    const etat = el('span', { class: 'note', id: 'etat-copie', role: 'status' });
    const zone = el('textarea', { id: 'texte-modifications', readonly: true, hidden: true, 'aria-label': 'Modifications à transmettre à Claude' });
    copier.addEventListener('click', () => {
      const m = modifications();
      if (!m.length) { etat.textContent = 'Aucune modification à copier.'; zone.hidden = true; return; }
      const texte = 'Modifications à appliquer à l’analyse : ' + JSON.stringify(m);
      zone.value = texte; zone.hidden = false;
      const repli = () => { zone.focus(); zone.select(); etat.textContent = 'Copie le texte ci-dessous et colle-le à Claude.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texte).then(() => { etat.textContent = 'Copié. Colle ce texte à Claude pour mettre le dossier à jour.'; }, repli); else repli();
    });
    s.append(el('div', { class: 'actions' }, [copier, retour, etat]), zone);
    synchroniser = () => { for (const d of defs) { const v = d.lire(analyse); if (v !== null) { d.entree.value = v; d.sortie.textContent = d.fmt(v); } } choix.value = analyse.scenarios.find((x) => x.base === true).id; };
  }
  let synchroniser = () => {};

  function dessinerEchelle() {
    const s = vider($('echelle-prix'));
    const h = baseDe(res).rendement.horizon_ans;
    titre(s, 'Échelle de prix', 'Rentabilité et risque du scénario de base à chaque palier de prix. Les repères sont indicatifs : ✓ respecté, ✗ non respecté.');
    const rep = Object.fromEntries(res.reperes.map((x) => [x.code, x.seuil]));
    const marque = (v, seuil, texte) => (v === null || v === undefined ? { texte, classe: '' } : v >= seuil ? { texte: '✓ ' + texte, classe: 'ok' } : { texte: '✗ ' + texte, classe: 'ko' });
    s.append(tableau(['Prix', '% du demandé', 'TGA d’acq.', 'Mise de fonds', 'Argent qui reste', 'Valeur créée', 'RCD stabilisé', 'RCD au stress', `TRI ${h} ans`, 'Multiple', 'Flux / porte / mois'],
      res.echelle_prix.map((l) => ({ classe: l.est_prix_vise ? 'accent' : null, cellules: [
        F.argent(l.prix) + (l.est_prix_vise ? ' ◄ visé' : ''), F.pourcent(l.pct_du_demande, 1), F.pourcent(l.tga_acquisition), F.argent(l.mise_de_fonds), F.argent(l.argent_qui_reste),
        marque(l.valeur_creee, rep.valeur_creee, F.argent(l.valeur_creee)), marque(l.rcd_refinancement, rep.rcd_refinancement, F.ratio(l.rcd_refinancement)),
        { texte: F.ratio(l.rcd_stress_combine), classe: l.rcd_stress_combine < 1 ? 'neg' : '' },
        marque(l.tri, rep.tri, F.pourcent(l.tri, 1)), marque(l.multiple, rep.multiple, F.fois(l.multiple)), argentNeg(l.flux_par_porte_mois)] }))));
    const fmtSeuil = (x) => (x.unite === 'argent' ? F.argent(x.seuil) : x.unite === 'pourcent' ? F.pourcent(x.seuil, 0) : x.unite === 'fois' ? F.fois(x.seuil) : F.ratio(x.seuil));
    s.append(el('div', { class: 'sous-section', style: 'margin-top:16px' }, [el('h3', { text: 'Repères : prix le plus élevé qui respecte chacun' }),
      tableau(['Repère', 'Seuil', 'Prix maximum', 'Au prix analysé'], res.reperes.map((x) => [x.etiquette, '≥ ' + fmtSeuil(x),
        x.prix_max === null ? 'Aucun dans l’intervalle étudié' : x.sans_limite ? 'Respecté à tous les prix étudiés' : F.argent(x.prix_max),
        x.respecte_au_prix_analyse ? { texte: '✓ respecté', classe: 'ok' } : { texte: '✗ non respecté', classe: 'ko' }]), { texte: [0] })]));
    const pc = res.prix_cible;
    if (pc) {
      s.append(el('div', { class: 'sous-section' }, [el('h3', { text: 'Prix cible par triangulation' }), tableau(['Méthode', 'Cible', 'Prix'], [
        ['Ancrage sur le TGA d’acquisition visé', F.pourcent(pc.tga_vise), F.argent(pc.par_tga)],
        [`Calcul à rebours du TRI visé`, F.pourcent(pc.tri_vise, 0), pc.par_tri === null && pc.tri_vise !== null ? 'Inatteignable dans l’intervalle' : F.argent(pc.par_tri)],
        { classe: 'total', cellules: ['Fourchette de contre-offre', '', `${F.argent(pc.fourchette[0])} à ${F.argent(pc.fourchette[1])}`] },
        ['Prix de retrait', '', F.argent(pc.retrait)]], { texte: [0] })]));
    }
  }

  function structureScenario(sc) {
    const parts = sc.cloture.prets.map((p) => `${p.nom} ${F.argentCourt(p.pret_brut)} à ${F.pourcent(p.taux)}`);
    if (sc.cloture.balance_vente > 0) parts.push(`balance de vente ${F.argentCourt(sc.cloture.balance_vente)}`);
    for (const r of sc.refinancements) parts.push(`refinancement au mois ${r.mois} (${F.argentCourt(r.capacite.pret_brut)}, limité par ${r.capacite.contrainte})`);
    return parts.join(' · ');
  }
  function dessinerScenarios() {
    const s = vider($('scenarios'));
    titre(s, 'Scénarios de financement comparés', 'Chaque scénario est calculé au prix analysé, mois par mois sur dix ans.');
    const sc = res.scenarios.slice(0, 4);
    const h = sc[0].rendement.horizon_ans;
    if (sc.length > 1) {
      s.append(el('div', { class: 'graphiques' }, [
        barres(`TRI sur ${h} ans`, sc.map((x) => ({ etiquette: x.id, valeur: x.rendement.tri, bulle: `${x.nom}\nTRI : ${F.pourcent(x.rendement.tri, 1)}` })), (v) => F.pourcent(v, 0), (v) => F.pourcent(v, 1)),
        barres('Argent qui reste dans le projet', sc.map((x) => ({ etiquette: x.id, valeur: x.equite.argent_qui_reste, bulle: `${x.nom}\nArgent qui reste : ${F.argent(x.equite.argent_qui_reste)}` })), F.argentCourt, F.argentCourt),
      ]));
    }
    const ligneT = (nom, f) => [nom].concat(sc.map(f));
    s.append(tableau([''].concat(sc.map((x) => `${x.id}${x.id === res.id_scenario_base ? ' (base)' : ''}`)), [
      { cellules: ligneT('Montage', (x) => x.nom) },
      ligneT('Mise de fonds à la clôture', (x) => F.argent(x.equite.mise_de_fonds)),
      ligneT('Équité totale déployée', (x) => F.argent(x.equite.equite_totale)),
      ligneT('Portage avant refinancement', (x) => argentNeg(x.equite.portage_transitoire)),
      ligneT('Encaisse libérée au refinancement', (x) => argentNeg(x.equite.encaisse_liberee)),
      ligneT('Argent qui reste', (x) => F.argent(x.equite.argent_qui_reste)),
      ligneT('Valeur créée', (x) => argentNeg(x.equite.valeur_creee)),
      ligneT('RCD stabilisé', (x) => ({ texte: F.ratio(x.stabilise.rcd), classe: x.stabilise.rcd < 1 ? 'ko' : '' })),
      ligneT('RCD au stress combiné', (x) => ({ texte: F.ratio(x.stress[5].rcd), classe: x.stress[5].rcd < 1 ? 'neg' : '' })),
      ligneT('Flux par porte, par mois', (x) => argentNeg(x.stabilise.flux_par_porte_mois)),
      ligneT(`TRI sur ${h} ans`, (x) => F.pourcent(x.rendement.tri, 1)),
      ligneT('Multiple sur l’équité', (x) => F.fois(x.rendement.multiple)),
      ligneT(`Score 2L (sur ${sc[0].score.max_total})`, (x) => `${F.nombre(x.score.total, 1)} · ${x.score.verdict}`),
    ]));
    s.append(el('details', {}, [el('summary', { text: 'Structure de chaque scénario' }), el('ul', { style: 'margin-top:8px' }, sc.map((x) => el('li', { text: `${x.id} — ${structureScenario(x)}` })))]));
    const b = baseDe(res);
    s.append(el('details', {}, [el('summary', { text: `Détail du score du scénario de base (${F.nombre(b.score.total, 1)} sur ${b.score.max_total})` }),
      tableau(['Critère', 'Points', 'Maximum', 'Lecture'], b.score.criteres.map((c) => [c.etiquette, F.nombre(c.points, 1), String(c.max), c.lecture]), { texte: [0, 3] }),
      b.score.plafonne ? el('p', { class: 'note', text: b.score.raison_plafond }) : null]));
  }

  function dessinerFlux() {
    const s = vider($('flux'));
    const b = baseDe(res);
    titre(s, 'Flux de trésorerie sur 10 ans', `Scénario de base : ${b.nom}. Flux après service de la dette, avant impôt; hors mise de fonds, travaux et encaisse du refinancement.`);
    s.append(el('div', { class: 'graphiques' }, [
      barres('Flux annuel après dette', b.annuel.map((x) => ({ etiquette: 'An ' + x.an, valeur: x.flux, bulle: `An ${x.an}\nRNE : ${F.argent(x.rne)}\nService de dette : ${F.argent(x.service_dette)}\nFlux : ${F.argent(x.flux)}` })), F.argentCourt, F.argentCourt),
      ligne('RCD de l’année', b.annuel.map((x) => ({ etiquette: 'An ' + x.an, valeur: x.rcd, bulle: `An ${x.an}\nRCD : ${F.ratio(x.rcd)}` })), F.ratio, { valeur: 1, etiquette: '1,00' }),
    ]));
    const col = (nom, f, classe) => ({ classe, cellules: [nom].concat(b.annuel.map(f)) });
    s.append(tableau(['Poste'].concat(b.annuel.map((x) => 'An ' + x.an)), [
      col('Revenu brut potentiel', (x) => F.argent(x.rbp)), col('Revenu brut effectif', (x) => F.argent(x.rbe)), col('Dépenses', (x) => F.argent(x.depenses)),
      col('Revenu net d’exploitation', (x) => F.argent(x.rne), 'total'), col('Service de la dette', (x) => F.argent(x.service_dette)),
      col('  dont intérêts', (x) => F.argent(x.interets)), col('  dont capital remboursé', (x) => F.argent(x.capital)),
      col('Flux de trésorerie', (x) => argentNeg(x.flux), 'total'), col('Flux cumulé', (x) => argentNeg(x.flux_cumule)),
      col('RCD', (x) => ({ texte: F.ratio(x.rcd), classe: x.rcd < 1 ? 'ko' : '' })), col('Solde de la dette', (x) => F.argent(x.solde_dette)),
      col('Valeur de l’immeuble', (x) => F.argent(x.valeur)), col('Équité (valeur − dette)', (x) => argentNeg(x.equite)),
    ]));
    const r = b.rendement;
    s.append(el('details', {}, [el('summary', { text: `Sortie à l’an ${r.horizon_ans} et sources du rendement` }), tableau(['Poste', 'Montant', 'Nature'], [
      ['Prix de vente (RNE ÷ TGA d’évaluation)', F.argent(r.prix_vente), ''], ['Frais de vente', argentNeg(-r.frais_vente), ''], ['Solde de la dette', argentNeg(-r.solde_dette), ''],
      { classe: 'total', cellules: ['Produit net de la vente', argentNeg(r.produit_net), ''] },
      ['Flux d’exploitation encaissés', argentNeg(r.sources.flux_encaisses), 'Réalisé au fil des ans'],
      ['Capital remboursé aux prêteurs', argentNeg(r.sources.capital_rembourse), 'Réalisé à la vente'],
      ['Appréciation depuis le prix payé', argentNeg(r.sources.appreciation), 'Réalisé à la vente'],
      ['Frais d’acquisition, de financement et de vente, travaux, indemnités', argentNeg(r.sources.couts), 'Coûts du projet'],
      { classe: 'total', cellules: ['Profit total avant impôt', argentNeg(r.profit), ''] }], { texte: [0, 2] })]));
  }

  function dessinerStress() {
    const s = vider($('stress'));
    const b = baseDe(res);
    titre(s, 'Stress', `Chocs appliqués à la situation stabilisée du mois ${b.stabilise.mois}. Un immeuble qui reste au-dessus de 1,00 de RCD au scénario combiné traverse une récession sans injection de capital.`);
    s.append(tableau(['Scénario', 'RNE', 'Service de dette', 'RCD', 'Flux annuel'], b.stress.map((l) => ({ classe: l.code === 'combine' ? 'total' : null,
      cellules: [l.etiquette, F.argent(l.rne), F.argent(l.service), { texte: (l.rcd < 1 ? '✗ ' : '') + F.ratio(l.rcd), classe: l.rcd < 1 ? 'ko' : '' }, argentNeg(l.flux)] })), { texte: [0] }));
    s.append(el('p', { class: 'note', style: 'margin-top:10px', text: `Réserve de liquidités suggérée : ${F.argent(b.reserve_stress)} (trois ans du déficit du scénario combiné).` }));
    const r24 = res.signaux.find((x) => x.code === 'regle_24_mois');
    if (r24) s.append(el('p', { class: 'note', text: `Règle des 24 mois : si la SCHL retient le coût d’acquisition plutôt que la valeur économique, l’encaisse libérée change de ${F.argent(r24.valeur)}.` }));
  }

  const NOMS_MODELES = { prioritaire: 'Rendement prioritaire, puis partage du surplus', prorata: 'Partage simple au prorata', prioritaire_honoraires: 'Rendement prioritaire avec honoraires à 2L' };
  function dessinerPartenaires() {
    const s = vider($('partenaires'));
    const b = baseDe(res);
    s.hidden = !b.partenaires;
    if (!b.partenaires) return;
    const p = b.partenaires.retenu;
    titre(s, 'Partage avec les partenaires passifs', `Structure retenue : ${NOMS_MODELES[p.params.modele] || p.params.modele}. Passifs ${F.pourcent(p.params.part_passifs, 0)} du capital, rendement prioritaire ${F.pourcent(p.params.rendement_prioritaire, 0)}, surplus ${F.pourcent(p.params.partage_surplus_passifs, 0)} aux passifs.`);
    s.append(tableau(['Modèle', 'Apports des passifs', 'TRI des passifs', 'Multiple des passifs', 'Apports de 2L', 'TRI de 2L', 'Multiple de 2L', 'Honoraires à 2L'],
      b.partenaires.comparaison.map((c) => ({ classe: c.modele === p.params.modele ? 'accent' : null, cellules: [NOMS_MODELES[c.modele] || c.modele, F.argent(c.passifs.apports), F.pourcent(c.passifs.tri, 1), F.fois(c.passifs.multiple),
        F.argent(c.commandite.apports), F.pourcent(c.commandite.tri, 1), F.fois(c.commandite.multiple), F.argent(c.commandite.honoraires)] })), { texte: [0] }));
    s.append(el('details', {}, [el('summary', { text: 'Distributions annuelles de la structure retenue' }), tableau(['An', 'Flux des passifs', 'Flux de 2L', 'Prioritaire versé', 'Capital rendu aux passifs', 'Capital rendu à 2L', 'Surplus aux passifs', 'Surplus à 2L'],
      p.annuel.map((l, i) => [String(l.an), argentNeg(p.passifs.flux[i]), argentNeg(p.commandite.flux[i]), F.argent(l.prioritaire_verse), F.argent(l.capital_rendu_passifs), F.argent(l.capital_rendu_2l), F.argent(l.surplus_passifs), F.argent(l.surplus_2l)]))]));
    s.append(el('p', { class: 'note', style: 'margin-top:10px', text: 'Projections avant impôt, sans garantie de rendement. Toute présentation à des investisseurs doit être validée par un conseiller juridique.' }));
  }

  function dessinerValeur() {
    const s = vider($('valeur'));
    const tga = val(analyse.hypotheses.tga_evaluation);
    titre(s, 'Valeur selon le niveau de capture', `Valeur = RNE normalisé ÷ TGA d’évaluation (${F.pourcent(tga)}). Le TGA d’acquisition est un indicateur du prix payé, jamais un intrant.`);
    s.append(tableau(['Niveau de revenus', '% du potentiel', 'Revenu brut potentiel', 'Revenu brut effectif', 'Dépenses', 'Ratio de dépenses', 'RNE normalisé', 'Valeur', 'Écart au prix analysé'],
      res.niveaux.map((n) => [n.etiquette, F.pourcent(n.pct, 1), F.argent(n.rbp), F.argent(n.rbe), F.argent(n.depenses_total), F.pourcent(n.ratio_depenses, 1), F.argent(n.rne), F.argent(n.valeur), argentNeg(n.valeur - res.prix_analyse)]), { texte: [0] }));
    s.append(el('details', {}, [el('summary', { text: 'Sensibilité de la valeur au TGA' }), tableau(['TGA'].concat(res.niveaux.map((n) => n.etiquette)),
      res.sensibilite_valeur.map((l) => [F.pourcent(l.tga)].concat(l.valeurs.map((v) => ({ texte: F.argent(v), classe: v >= res.prix_analyse ? 'ok' : 'neg' }))))),
    el('p', { class: 'note', text: 'Vert : la valeur atteint le prix analysé. Rouge : elle est en dessous.' })]));
  }

  function dessinerRevenus() {
    const s = vider($('revenus'));
    const rv = res.revenus;
    titre(s, 'Revenus et écart au marché', `Loyers en place : ${F.argent(rv.loyers_en_place_annuel)} par an, soit ${F.pourcent(rv.pct_en_place, 1)} du potentiel de ${F.argent(rv.loyers_potentiel_annuel)}. Revenus accessoires : ${F.argent(rv.accessoires_annuel)}. Le loyer marchand d’une unité ne descend jamais sous son loyer en place.`);
    s.append(el('details', { open: rv.unites.length <= 16 ? true : null }, [el('summary', { text: `Rôle des loyers (${rv.unites.length} unités)` }), tableau(['Unité', 'Type', 'Loyer en place', 'Loyer marchand', 'Loyer cible', 'Écart mensuel', 'Échéance du bail', 'Note'],
      rv.unites.map((u) => [u.id, u.type, u.vacante ? 'Vacant' : F.argent(u.loyer), F.argent(u.marche), F.argent(u.cible), F.argent(u.ecart), u.vacante ? '—' : (u.echeance || { texte: 'Non fournie', classe: 'ko' }), u.note || '']).concat([
        { classe: 'total', cellules: ['Total mensuel', '', F.argent(rv.loyers_en_place_annuel / 12), F.argent(rv.loyers_potentiel_annuel / 12), F.argent(rv.loyers_cible_annuel / 12), F.argent((rv.loyers_potentiel_annuel - rv.loyers_en_place_annuel) / 12), '', ''] }]), { texte: [7] })]));
  }

  function dessinerProjet() {
    const s = vider($('projet'));
    const p = res.projet;
    titre(s, 'Compte de projet');
    s.append(tableau(['Poste', 'Montant', 'Par porte'], [['Prix d’achat', p.prix], ['Frais de transaction', p.frais_transaction], ['Droits de mutation', p.mutation.droits], ['Courtage', p.courtage],
      ['Travaux', p.travaux], ['Frais de négociation (rachats de bail, indemnités)', p.frais_negociation]].map((l) => [l[0], F.argent(l[1]), F.argent(l[1] / res.immeuble.logements)])
      .concat([{ classe: 'total', cellules: ['Coût total du projet', F.argent(p.cout_total), F.argent(p.cout_total / res.immeuble.logements)] }]), { texte: [0] }));
    s.append(el('details', {}, [el('summary', { text: `Détail des droits de mutation (base d’imposition ${F.argent(p.mutation.base)})` }), tableau(['De', 'À', 'Taux', 'Montant imposable', 'Droits'],
      p.mutation.tranches.map((t) => [F.argent(t.de), t.a === null ? 'sans plafond' : F.argent(t.a), F.pourcent(t.taux, 1), F.argent(t.imposable), F.argent(t.montant)])),
    el('p', { class: 'note', text: 'Barème à valider pour la municipalité. La base est le plus élevé du prix et de l’évaluation municipale ajustée.' })]));
  }

  function dessinerManquantes() {
    const s = vider($('donnees-manquantes'));
    titre(s, 'Données à exiger du courtier');
    const d = (analyseBase.donnees_manquantes || []).slice().sort((x, y) => (x.criticite === 'bloquant' ? 0 : 1) - (y.criticite === 'bloquant' ? 0 : 1));
    if (!d.length) { s.append(el('p', { class: 'note', text: 'Aucune donnée manquante inscrite au dossier.' })); return; }
    s.append(el('div', { class: 'points' }, d.map((x) => el('div', { class: 'point' }, [el('div', {}, pastille(x.criticite)),
      el('div', {}, [el('div', { class: 'titre', text: x.donnee }), el('div', { class: 'action', text: x.pourquoi || '' })])]))));
  }

  function dessinerHypotheses() {
    const s = vider($('hypotheses'));
    titre(s, 'Hypothèses et sources');
    const lignes = [];
    const ajouter = (nom, brut, fmt) => {
      const sourcee = brut !== null && typeof brut === 'object' && 'valeur' in brut;
      const v = val(brut);
      lignes.push([nom, v === null ? { texte: 'Manquant', classe: 'ko' } : fmt(v), sourcee ? (brut.source || '') : '', sourcee ? (ETATS[brut.etat] || brut.etat || '') : '']);
    };
    const a = analyse;
    ajouter('Prix demandé', a.acquisition.prix_demande, F.argent);
    ajouter('Prix visé', a.acquisition.prix_vise, F.argent);
    ajouter('Évaluation municipale', a.immeuble.evaluation_municipale, F.argent);
    ajouter('TGA d’évaluation', a.hypotheses.tga_evaluation, (v) => F.pourcent(v));
    ajouter('Capture cible (du potentiel)', a.hypotheses.capture_cible, (v) => F.pourcent(v, 0));
    ajouter('Horizon de capture', a.hypotheses.horizon_capture_mois, (v) => `${v} mois`);
    ajouter('Horizon de détention', a.hypotheses.horizon_detention_ans, (v) => `${v} ans`);
    for (const [type, brut] of Object.entries(a.loyers_marche || {})) ajouter(`Loyer marchand ${type}`, brut, F.argent);
    for (const [cle, nom] of [['taxes_municipales', 'Taxes municipales'], ['taxes_scolaires', 'Taxes scolaires'], ['assurance', 'Assurance'], ['energie', 'Énergie']]) ajouter(nom, (a.depenses || {})[cle], F.argent);
    s.append(tableau(['Intrant', 'Valeur', 'Source', 'État'], lignes, { texte: [0, 2, 3] }));
    const r = res.regles;
    const prog = programmeDuScenario(a);
    const regl = [['Vacance et mauvaises créances', F.pourcent(r.depenses.vacance, 1)], ['Entretien', F.argent(r.depenses.entretien_par_porte) + ' / porte'], ['Conciergerie', F.argent(r.depenses.conciergerie_par_porte) + ' / porte'],
      ['Fonds de remplacement', F.argent(r.depenses.fonds_remplacement_par_porte) + ' / porte'], ['Gestion', F.pourcent(r.depenses.gestion_pct_rbe, 1) + ' du RBE'], ['Autres coûts', F.pourcent(r.depenses.autres_pct_rbe, 1) + ' du RBE'],
      ['Indexation des revenus', F.pourcent(r.projection.indexation_revenus, 1) + ' par an'], ['Inflation des dépenses', F.pourcent(r.projection.inflation_depenses, 1) + ' par an'], ['Frais de vente', F.pourcent(r.projection.frais_vente, 1)]];
    if (prog) {
      const pg = r.financement.programmes[prog];
      regl.push([`Programme ${pg.nom}`, `RPV ${F.pourcent(pg.rpv, 0)} · RCD ${F.ratio(pg.rcd_min)} · test ${F.pourcent(pg.taux_test)} · réel ${F.pourcent(pg.taux_reel)} · ${pg.amortissement_ans} ans · prime ${F.pourcent(pg.prime)}`]);
    }
    s.append(el('details', {}, [el('summary', { text: 'Règles 2L appliquées' }), tableau(['Règle', 'Valeur'], regl, { texte: [0, 1] }),
      el('p', { class: 'note', text: 'Hypothèques en composition semi-annuelle (Loi sur l’intérêt). Les plafonds RCD et RPV s’appliquent au prêt brut, prime incluse.' })]));
    vider($('pied')).append(el('p', { text: 'Outil d’aide à la décision. Tous les chiffres sont avant impôt et reposent sur les hypothèses ci-dessus. Il ne remplace ni une vérification diligente, ni une évaluation agréée, ni l’avis d’un courtier hypothécaire, d’un notaire ou d’un fiscaliste. Les paramètres des programmes SCHL changent : les faire confirmer avant toute offre.' }));
  }

  function dessinerTout() {
    dessinerEntete(); dessinerPoints(); dessinerKpi(); dessinerEchelle(); dessinerScenarios(); dessinerFlux(); dessinerStress();
    dessinerPartenaires(); dessinerValeur(); dessinerRevenus(); dessinerProjet(); dessinerHypotheses();
  }
  function recalculer() {
    try {
      res = Moteur.analyser(analyse, regles);
      modifie = modifications().length > 0;
      dessinerTout();
    } catch (e) {
      const s = vider($('entete'));
      s.append(el('div', { class: 'bandeau critique', role: 'alert', text: 'Calcul impossible avec ces valeurs : ' + e.message }));
    }
  }
  function reinitialiser() {
    analyse = clone(analyseBase); res = resBase; modifie = false;
    synchroniser(); dessinerTout();
    const z = $('texte-modifications'); if (z) z.hidden = true;
    const e = $('etat-copie'); if (e) e.textContent = '';
  }

  dessinerPourquoi(); dessinerManquantes(); construireCurseurs(); dessinerTout();
})();
