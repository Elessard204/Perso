#!/usr/bin/env node
// Génère le rapport interactif d'un dossier : node outils/rapport.mjs "<dossier>"
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RACINE_COMPETENCE } from './dossier.mjs';
import { calculerDossier, resume } from './calculer.mjs';
import { assemblerMoteur, assemblerFormat } from './assembler-moteur.mjs';

// JSON sûr à l'intérieur d'une balise <script> : aucun « < » littéral.
function jsonEmbarque(x) {
  const separateurs = new RegExp('[' + String.fromCharCode(0x2028) + String.fromCharCode(0x2029) + ']', 'g');
  return JSON.stringify(x).replace(/</g, '\\u003c').replace(separateurs, (c) => '\\u' + c.charCodeAt(0).toString(16));
}

function echapperHtml(texte) {
  return String(texte).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Écrit rapport.html (et resultats.json) dans le dossier. Retourne le chemin du rapport.
export function genererRapport(dossier) {
  const { analyse, regles } = calculerDossier(dossier); // valide l'analyse avant de produire la page
  const lire = (nom) => readFileSync(join(RACINE_COMPETENCE, 'gabarits', nom), 'utf8');
  const nom = (analyse.immeuble && (analyse.immeuble.nom || analyse.immeuble.adresse)) || 'Immeuble';
  const morceaux = {
    '__TITRE__': echapperHtml(`${nom} — Analyse d’acquisition`),
    '/*__CSS__*/': lire('rapport.css'),
    '__DONNEES_ANALYSE__': jsonEmbarque(analyse),
    '__DONNEES_REGLES__': jsonEmbarque(regles),
    '/*__MOTEUR__*/': assemblerMoteur(),
    '/*__FORMAT__*/': assemblerFormat(),
    '/*__UI__*/': lire('rapport-ui.js'),
  };
  let html = lire('rapport.html');
  for (const [marqueur, contenu] of Object.entries(morceaux)) html = html.split(marqueur).join(contenu);
  const chemin = join(dossier, 'rapport.html');
  writeFileSync(chemin, html, 'utf8');
  return chemin;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  try {
    const dossier = process.argv[2];
    if (!dossier) throw new Error('Usage : node outils/rapport.mjs "<dossier>"');
    const chemin = genererRapport(dossier);
    console.log(`Rapport écrit : ${chemin}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
