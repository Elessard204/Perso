// Lecture, écriture et archivage d'un dossier d'analyse.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RACINE_COMPETENCE = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CHEMIN_REGLES = join(RACINE_COMPETENCE, 'regles-2l.json');

function lireJsonNomme(chemin, nom) {
  if (!existsSync(chemin)) throw new Error(`${nom} introuvable dans « ${dirname(chemin)} ».`);
  try {
    return JSON.parse(readFileSync(chemin, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new Error(`${nom} illisible : ${e.message}`);
  }
}

export function lireDossier(chemin) {
  return { analyse: lireJsonNomme(join(chemin, 'analyse.json'), 'analyse.json'), regles: lireJsonNomme(CHEMIN_REGLES, 'regles-2l.json') };
}

export function ecrireAnalyse(chemin, analyse) {
  writeFileSync(join(chemin, 'analyse.json'), `${JSON.stringify(analyse, null, 2)}\n`, 'utf8');
}

// Copie analyse.json dans historique/ avec un horodatage. Retourne le chemin créé.
export function archiver(chemin) {
  const source = join(chemin, 'analyse.json');
  if (!existsSync(source)) return null;
  const dossier = join(chemin, 'historique');
  mkdirSync(dossier, { recursive: true });
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const horodatage = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  let cible = join(dossier, `analyse-${horodatage}.json`);
  for (let k = 2; existsSync(cible); k++) cible = join(dossier, `analyse-${horodatage}-${k}.json`);
  copyFileSync(source, cible);
  return cible;
}

// Découpe « scenarios[A].etapes[1].mois » en segments.
function segments(chemin) {
  const out = [];
  for (const partie of String(chemin).split('.')) {
    const m = /^([^[\]]+)((?:\[[^\]]+\])*)$/.exec(partie);
    if (!m) throw new Error(`Chemin invalide : « ${chemin} ».`);
    out.push({ cle: m[1] });
    for (const c of m[2].matchAll(/\[([^\]]+)\]/g)) out.push({ indice: c[1] });
  }
  return out;
}

// Dans un tableau, [x] désigne d'abord l'élément dont l'« id » vaut x, sinon la position x (à partir de 0).
function positionDans(tableau, indice) {
  const parId = tableau.findIndex((e) => e && typeof e === 'object' && String(e.id) === indice);
  if (parId !== -1) return parId;
  return /^\d+$/.test(indice) && Number(indice) < tableau.length ? Number(indice) : -1;
}

// Applique des modifications { chemin, valeur } à analyse.json, après archivage.
export function appliquerModifications(chemin, modifs) {
  const { analyse } = lireDossier(chemin);
  for (const { chemin: ch, valeur } of modifs) {
    const segs = segments(ch);
    let parent = analyse;
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      const dernier = k === segs.length - 1;
      let cle;
      if (s.indice !== undefined) {
        if (!Array.isArray(parent)) throw new Error(`Chemin introuvable : « ${ch} ».`);
        cle = positionDans(parent, s.indice);
        if (cle === -1) throw new Error(`Chemin introuvable : « ${ch} ».`);
      } else {
        if (parent === null || typeof parent !== 'object' || Array.isArray(parent)) throw new Error(`Chemin introuvable : « ${ch} ».`);
        cle = s.cle;
        if (!dernier && (parent[cle] === undefined || parent[cle] === null)) {
          if (segs[k + 1].indice !== undefined) throw new Error(`Chemin introuvable : « ${ch} ».`);
          parent[cle] = {};
        }
      }
      if (dernier) {
        const actuel = parent[cle];
        if (actuel && typeof actuel === 'object' && !Array.isArray(actuel) && Object.prototype.hasOwnProperty.call(actuel, 'valeur')) {
          actuel.valeur = valeur;
          actuel.etat = 'hypothese';
        } else parent[cle] = valeur;
      } else parent = parent[cle];
    }
  }
  archiver(chemin);
  ecrireAnalyse(chemin, analyse);
}
