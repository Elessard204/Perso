// Aides partagées par les tests.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DOSSIER_DEMO = join(RACINE, 'demo', 'Immeuble Démo, Ville (12plex)');
export const lireJson = (chemin) => JSON.parse(readFileSync(chemin, 'utf8'));
export const chargerRegles = () => lireJson(join(RACINE, 'regles-2l.json'));
export const chargerDemo = () => lireJson(join(DOSSIER_DEMO, 'analyse.json'));
export const copie = (x) => JSON.parse(JSON.stringify(x));
// Démo de la version 1 migrée : conventions d'origine (rachats de bail, capture de 90 % du marché en 18 mois, règles épinglées).
import { migrer } from '../outils/migrer.mjs';
export const chargerDemoRachat = () => migrer(lireJson(join(RACINE, 'tests', 'fixtures', 'demo-v1.json')));

// Vrai si tous les nombres de l'objet sont finis (null accepté).
export function toutFini(obj, chemin = '') {
  if (obj === null || obj === undefined) return true;
  if (typeof obj === 'number') {
    if (!Number.isFinite(obj)) throw new Error(`Valeur non finie à ${chemin} : ${obj}`);
    return true;
  }
  if (Array.isArray(obj)) return obj.every((x, i) => toutFini(x, `${chemin}[${i}]`));
  if (typeof obj === 'object') return Object.entries(obj).every(([k, x]) => toutFini(x, `${chemin}.${k}`));
  return true;
}

// Retire des champs par chemin pointé (« a.b.c »).
export function sans(obj, chemins) {
  const c = copie(obj);
  for (const ch of chemins) {
    const parts = ch.split('.');
    let o = c;
    for (const p of parts.slice(0, -1)) o = o?.[p];
    if (o) delete o[parts.at(-1)];
  }
  return c;
}
