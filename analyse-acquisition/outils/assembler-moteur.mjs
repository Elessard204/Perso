// Assemble les modules de moteur/ en un seul script utilisable dans le navigateur.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RACINE_COMPETENCE } from './dossier.mjs';

// Ordre des dépendances.
const MODULES = ['hypotheque', 'mutation', 'intrants', 'revenus', 'exploitation', 'repositionnement', 'projet', 'financement', 'scenario',
  'rendement', 'stress', 'partenaires', 'prix', 'decision', 'analyser'];

// Retire les imports et le mot-clé export d'un module, et vérifie l'absence de noms en double.
export function assemblerFichiers(chemins, nomsVus = new Map()) {
  const morceaux = [];
  for (const chemin of chemins) {
    const lignes = readFileSync(chemin, 'utf8').split('\n');
    const sortie = [];
    for (const ligne of lignes) {
      if (/^import\s.*from\s+'[^']+';\s*$/.test(ligne)) continue;
      if (/^import\s/.test(ligne)) throw new Error(`Import non assemblable dans ${chemin} : ${ligne}`);
      const propre = ligne.replace(/^export\s+(?=(function|const)\s)/, '');
      if (/^export\s/.test(propre)) throw new Error(`Export non assemblable dans ${chemin} : ${ligne}`);
      const nom = /^(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/.exec(propre);
      if (nom) {
        if (nomsVus.has(nom[1])) throw new Error(`Nom en double « ${nom[1]} » : ${nomsVus.get(nom[1])} et ${chemin}`);
        nomsVus.set(nom[1], chemin);
      }
      sortie.push(propre);
    }
    morceaux.push(sortie.join('\n'));
  }
  return morceaux.join('\n');
}

export function assemblerMoteur() {
  const corps = assemblerFichiers(MODULES.map((m) => join(RACINE_COMPETENCE, 'moteur', `${m}.mjs`)));
  return `const Moteur = (() => {\n${corps}\nreturn { analyser, MODELES_PARTENAIRES };\n})();`;
}

export function assemblerFormat() {
  const corps = assemblerFichiers([join(RACINE_COMPETENCE, 'outils', 'format.mjs')]);
  return `const Format = (() => {\n${corps}\nreturn { argent, argentCourt, pourcent, ratio, fois, nombre };\n})();`;
}
