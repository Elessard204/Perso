#!/usr/bin/env node
// Calcule un dossier d'analyse : node outils/calculer.mjs "<dossier>" [--modifier '<json>']
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lireDossier, appliquerModifications } from './dossier.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { argent, pourcent, ratio, fois, nombre } from './format.mjs';

export function calculerDossier(chemin) {
  const { analyse, regles } = lireDossier(chemin);
  const resultats = analyser(analyse, regles);
  writeFileSync(join(chemin, 'resultats.json'), `${JSON.stringify(resultats)}\n`, 'utf8');
  return { analyse, regles, resultats };
}

export function resume(res) {
  const b = res.scenarios.find((s) => s.id === res.id_scenario_base);
  const parGravite = (g) => res.signaux.filter((s) => s.gravite === g).length;
  return [
    `${res.immeuble.nom} — ${res.immeuble.logements} logements — scénario de base : ${b.nom}`,
    `Prix analysé            ${argent(res.prix_analyse)} (${argent(res.indicateurs.prix_par_porte)} par porte)`,
    `TGA d’acquisition       ${pourcent(res.indicateurs.tga_acquisition)}`,
    `RNE en place / stabilisé ${argent(res.niveaux[0].rne)} / ${argent(b.stabilise.rne)}`,
    `Mise de fonds           ${argent(b.equite.mise_de_fonds)} (équité totale ${argent(b.equite.equite_totale)})`,
    `Argent qui reste        ${argent(b.equite.argent_qui_reste)} (encaisse libérée ${argent(b.equite.encaisse_liberee)})`,
    `Valeur créée            ${argent(b.equite.valeur_creee)}`,
    `RCD stabilisé           ${ratio(b.stabilise.rcd)} (stress combiné ${ratio(b.stress.find((l) => l.code === 'combine').rcd)})`,
    `TRI / multiple          ${pourcent(b.rendement.tri, 1)} / ${fois(b.rendement.multiple)} sur ${b.rendement.horizon_ans} ans`,
    `Score                   ${nombre(b.score.total, 1)} sur ${b.score.max_total} — ${b.score.verdict}${b.score.plafonne ? ' (plafonné)' : ''}`,
    `Signaux                 ${parGravite('critique')} critique(s), ${parGravite('eleve')} élevé(s), ${parGravite('moyen')} moyen(s), ${parGravite('info')} info`,
    res.garde_fou.favorable_interdit ? `GARDE-FOU : ${res.garde_fou.raison}` : null,
  ].filter(Boolean).join('\n');
}

function principal(argv) {
  const dossier = argv[0];
  if (!dossier || dossier.startsWith('--')) throw new Error('Usage : node outils/calculer.mjs "<dossier>" [--modifier \'[{"chemin":"…","valeur":…}]\']');
  const i = argv.indexOf('--modifier');
  if (i !== -1) {
    let modifs;
    try { modifs = JSON.parse(argv[i + 1]); } catch (e) { throw new Error(`--modifier : JSON invalide (${e.message}).`); }
    if (!Array.isArray(modifs)) throw new Error('--modifier attend un tableau de { chemin, valeur }.');
    appliquerModifications(dossier, modifs);
  }
  const { resultats } = calculerDossier(dossier);
  console.log(resume(resultats));
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  try { principal(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
