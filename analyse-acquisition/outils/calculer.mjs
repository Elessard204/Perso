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
    `Prix proposés           ouverture ${argent(res.prix.paliers[0].prix)} · cible ${argent(res.prix.paliers[1].prix)} · plafond ${argent(res.prix.paliers[2].prix)}`,
    `Prix de contrôle (TRI)  ${res.prix.prix_controle_sans_limite ? 'au-delà du plafond' : argent(res.prix.prix_controle_tri)} pour un TRI de ${pourcent(res.prix.tri_vise, 0)}`,
    `Prix analysé            ${argent(res.prix_analyse)} (${{ vise: 'prix visé', demande: 'prix demandé', propose: 'prix cible proposé' }[res.prix.origine_prix_analyse]}; ${argent(res.indicateurs.prix_par_porte)} par porte)`,
    `TGA d’acquisition       ${pourcent(res.indicateurs.tga_acquisition)}`,
    `RNN en place / à la cible ${argent(res.prix.rnn_en_place)} / ${argent(res.prix.rnn_stabilise)} (dollars d’aujourd’hui); au mois ${b.stabilise.mois} : ${argent(b.stabilise.rne)}`,
    `Mise de fonds           ${argent(b.equite.mise_de_fonds)} (équité totale ${argent(b.equite.equite_totale)}; RCD à la clôture ${ratio(b.cloture.rcd)})`,
    `Argent qui reste        ${argent(b.equite.argent_qui_reste)} (encaisse libérée ${argent(b.equite.encaisse_liberee)})`,
    `Valeur créée            ${argent(b.equite.valeur_creee)}`,
    `RCD au mois ${String(b.stabilise.mois).padEnd(12)}${ratio(b.stabilise.rcd)} (stress combiné ${ratio(b.stress.find((l) => l.code === 'combine').rcd)})`,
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
