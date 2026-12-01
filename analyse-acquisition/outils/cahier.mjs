#!/usr/bin/env node
// Génère le cahier pour le courtier hypothécaire : node outils/cahier.mjs "<dossier>"
// Page statique, sans script, imprimable.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RACINE_COMPETENCE } from './dossier.mjs';
import { calculerDossier } from './calculer.mjs';
import { planCahier } from './plan-cahier.mjs';
import { argent, pourcent, ratio } from './format.mjs';

const e = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const montant = (x) => (typeof x === 'number' ? argent(x) : e(x));

function table(entetes, lignes, texteCols = [0]) {
  const th = entetes.map((h, i) => `<th${texteCols.includes(i) ? ' class="t"' : ''}>${e(h)}</th>`).join('');
  const tr = lignes.map((l) => {
    const cellules = Array.isArray(l) ? l : l.cellules;
    const classe = Array.isArray(l) || !l.total ? '' : ' class="total"';
    return `<tr${classe}>${cellules.map((c, i) => `<td${texteCols.includes(i) ? ' class="t"' : ''}>${e(c)}</td>`).join('')}</tr>`;
  }).join('\n');
  return `<div class="defile"><table><thead><tr>${th}</tr></thead><tbody>\n${tr}\n</tbody></table></div>`;
}

export function rendreCahier(plan) {
  const p = plan;
  const blocs = [];
  blocs.push(`<h1>Cahier de financement — ${e(p.titre)}</h1>`);
  blocs.push(`<p class="note">${e([p.adresse, `${p.logements} logements`, p.date ? `préparé par 2L Capital le ${p.date}` : 'préparé par 2L Capital'].filter(Boolean).join(' · '))} · document de travail</p>`);
  blocs.push(`<div class="faits"><div><span>Prix d’acquisition</span><b>${e(argent(p.prix_acquisition))}</b></div><div><span>Montage envisagé</span><b>${e(p.scenario)}</b></div>${
    p.structure.map((s) => `<div><span>${e(s.nom)}</span><b>${e(argent(s.montant))}${s.taux !== null ? ` à ${e(pourcent(s.taux))}` : ''}</b></div>`).join('')}</div>`);

  blocs.push('<h2>Ce que nous te demandons de confirmer</h2>');
  blocs.push(`<ol>${p.questions.map((q) => `<li>${e(q)}</li>`).join('')}</ol>`);

  blocs.push('<h2>Trois photos de l’immeuble</h2>');
  blocs.push('<p class="note">Revenu net normalisé selon la méthode SCHL. Chaque colonne est une photographie à un moment donné, pas une promesse.</p>');
  const noms = p.photos[0].lignes.map((l) => l[0]);
  const corps = noms.map((nom, i) => ({ total: /^Revenu (brut effectif|net)|^Total/.test(nom), cellules: [nom].concat(p.photos.map((ph) => argent(ph.lignes[i][1]))) }));
  corps.push({ cellules: ['Ratio de dépenses'].concat(p.photos.map((ph) => pourcent(ph.ratio_depenses, 1))) });
  corps.push({ cellules: ['Revenu net par logement'].concat(p.photos.map((ph) => argent(ph.rnn_par_porte))) });
  corps.push({ cellules: ['Loyers en part du marché'].concat(p.photos.map((ph) => pourcent(ph.pct_marche, 1))) });
  blocs.push(table(['Poste'].concat(p.photos.map((ph) => ph.titre)), corps));
  blocs.push(`<p class="note">${p.photos.map((ph) => `<b>${e(ph.titre)}</b> : ${e(ph.note)}`).join(' ')}</p>`);

  blocs.push('<h2>Prêt indicatif par programme</h2>');
  blocs.push('<p class="note">Ordres de grandeur, en composition semestrielle (Loi sur l’intérêt). Le prêt maximal est le moindre du test de couverture au taux de test et du rapport prêt-valeur. Le prêt vivable est celui qui laisse une couverture de 1,20 au taux réel.</p>');
  for (const [i, ph] of p.photos.entries()) {
    blocs.push(`<p><b>${e(ph.titre)}</b> — revenu net de ${e(argent(ph.rnn))}</p>`);
    blocs.push(table(['Programme', 'Couverture exigée', 'Amortissement', 'Taux de test', 'Prêt maximal', 'Limité par', 'Couverture au taux réel', 'Prêt vivable'],
      p.prets.map((pr) => [pr.nom, ratio(pr.rcd_min), `${pr.amortissement_ans} ans`, pourcent(pr.taux_test), argent(pr.par_photo[i].pret), pr.par_photo[i].contrainte,
        ratio(pr.par_photo[i].rcd_reel), argent(pr.par_photo[i].pret_vivable)])));
  }

  if (p.dette_assumee) {
    const da = p.dette_assumee;
    blocs.push('<h2>Dette en place à assumer</h2>');
    blocs.push(table(['Prêt', 'Solde', 'Taux', 'Paiement mensuel', 'Échéance du terme'], [[da.nom, argent(da.solde), pourcent(da.taux), argent(da.paiement_mensuel), da.echeance]]));
  }

  blocs.push('<h2>Hypothèses et sources</h2>');
  blocs.push(table(['Hypothèse', 'Valeur', 'Source'], p.hypotheses.map((h) => [h[0], h[1] === null ? 'À obtenir' : montant(h[1]), h[2]]), [0, 2]));
  blocs.push('<footer>Document de travail préparé à l’interne par 2L Capital. Chiffres avant impôt, à valider. Les loyers de marché et le TGA restent à confirmer par comparables.</footer>');
  return blocs.join('\n');
}

export function genererCahier(dossier) {
  const { analyse, regles, resultats } = calculerDossier(dossier);
  const plan = planCahier(analyse, resultats, regles);
  const gabarit = readFileSync(join(RACINE_COMPETENCE, 'gabarits', 'cahier.html'), 'utf8');
  const html = gabarit.split('§TITRE§').join(e(`${plan.titre} — Cahier de financement`)).split('§CORPS§').join(rendreCahier(plan));
  const chemin = join(dossier, 'cahier-courtier.html');
  writeFileSync(chemin, html, 'utf8');
  return chemin;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  try {
    const dossier = process.argv[2];
    if (!dossier) throw new Error('Usage : node outils/cahier.mjs "<dossier>"');
    console.log(`Cahier écrit : ${genererCahier(dossier)}`);
  } catch (err) { console.error(err.message); process.exit(1); }
}
