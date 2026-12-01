#!/usr/bin/env node
// Convertit un analyse.json de version 1 à la version 2 : node outils/migrer.mjs "<dossier>"
// La migration épingle dans le dossier les règles de la version 1, pour qu'aucun résultat ne change en silence.
import { lireDossier, archiver, ecrireAnalyse } from './dossier.mjs';

const PROGRAMMES_V1 = {
  aph_100: { taux_test: 0.038 }, aph_70: { taux_test: 0.038 }, aph_50: { taux_test: 0.038 },
  schl_standard: { taux_test: 0.038, rcd_min: 1.10, amortissement_ans: 40 },
};

function fusion(base, ajout) {
  if (base === null || typeof base !== 'object' || Array.isArray(base) || ajout === null || typeof ajout !== 'object' || Array.isArray(ajout)) return ajout === undefined ? base : ajout;
  const o = { ...base };
  for (const k of Object.keys(ajout)) o[k] = fusion(base[k], ajout[k]);
  return o;
}

export function migrer(v1) {
  if (v1.version === 2) return v1;
  const a = JSON.parse(JSON.stringify(v1));
  a.version = 2;
  a.immeuble = a.immeuble ?? {};
  a.immeuble.marche = a.immeuble.marche ?? 'montreal';
  a.hypotheses = a.hypotheses ?? {};
  const tga = a.hypotheses.tga_evaluation;
  // La version 1 vendait au TGA d'évaluation.
  if (a.hypotheses.tga_sortie === undefined && tga !== undefined) a.hypotheses.tga_sortie = tga !== null && typeof tga === 'object' ? tga.valeur : tga;
  delete a.hypotheses.tga_vise;
  // La version 1 ne connaissait que les rachats de bail : 36 mois de hausse, blocage jusqu'à l'échéance.
  a.repositionnement = { approche: 'rachat_bail', taux_acceptation: 1, vacants_au_marche: false, ...(a.repositionnement ?? {}) };
  // Clés de règles renommées entre les deux versions : on les traduit pour ne perdre aucune surcharge du dossier.
  const anciennes = a.regles ?? {};
  const brut = (x) => (x !== null && typeof x === 'object' && 'valeur' in x ? x.valeur : x);
  const traduites = { projection: {} };
  if (anciennes.projection?.indexation_revenus !== undefined) traduites.projection.indexation_loyers = brut(anciennes.projection.indexation_revenus);
  if (anciennes.projection?.inflation_depenses !== undefined) {
    traduites.projection.inflation_depenses_reelles = brut(anciennes.projection.inflation_depenses);
    traduites.projection.indexation_baremes = brut(anciennes.projection.inflation_depenses);
  }
  if (anciennes.projet?.facteur_negociation_mois !== undefined && a.repositionnement.compensation_mois === undefined) {
    a.repositionnement.compensation_mois = brut(anciennes.projet.facteur_negociation_mois);
  }
  if (anciennes.projection) { delete anciennes.projection.indexation_revenus; delete anciennes.projection.inflation_depenses; }
  if (anciennes.projet) delete anciennes.projet.facteur_negociation_mois;
  // Règles de la version 1, que le dossier peut encore surcharger.
  const epingle = { financement: { programmes: PROGRAMMES_V1 },
    projection: { indexation_loyers: 0.03, inflation_depenses_reelles: 0.03, indexation_baremes: 0.03 } };
  a.regles = fusion(fusion(epingle, traduites), anciennes);
  a.demarrage = a.demarrage ?? { defauts_utilises: [], note: 'Dossier migré de la version 1 : règles d’origine épinglées.' };
  return a;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  try {
    const dossier = process.argv[2];
    if (!dossier) throw new Error('Usage : node outils/migrer.mjs "<dossier>"');
    const { analyse } = lireDossier(dossier);
    if (analyse.version === 2) { console.log('Déjà en version 2 : rien à faire.'); }
    else {
      const sauvegarde = archiver(dossier);
      ecrireAnalyse(dossier, migrer(analyse));
      console.log(`Dossier migré à la version 2. Ancienne version : ${sauvegarde}`);
    }
  } catch (e) { console.error(e.message); process.exit(1); }
}
