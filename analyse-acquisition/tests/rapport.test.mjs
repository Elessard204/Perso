import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { genererRapport } from '../outils/rapport.mjs';
import { RACINE, DOSSIER_DEMO, chargerDemo, lireJson } from './aide.mjs';

function copieDemo(modifier) {
  const d = mkdtempSync(join(tmpdir(), 'rapport-'));
  cpSync(DOSSIER_DEMO, d, { recursive: true });
  if (modifier) {
    const a = lireJson(join(d, 'analyse.json'));
    modifier(a);
    writeFileSync(join(d, 'analyse.json'), JSON.stringify(a));
  }
  return d;
}
const bloc = (html, id) => new RegExp(`<script type="application/json" id="${id}">([\\s\\S]*?)</script>`).exec(html)[1];

test('le rapport de la démo est un fichier unique avec toutes les sections', () => {
  const d = copieDemo();
  const chemin = genererRapport(d);
  assert.equal(chemin, join(d, 'rapport.html'));
  const html = readFileSync(chemin, 'utf8');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  for (const id of ['entete', 'pourquoi', 'conditions', 'kpi', 'curseurs', 'prix', 'echelle-prix', 'tableau-croise', 'scenarios', 'flux', 'stress',
    'partenaires', 'valeur', 'revenus', 'projet', 'donnees-manquantes', 'hypotheses']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  assert.ok(html.includes('<title>Immeuble Démo — Analyse d’acquisition</title>'));
  assert.ok(html.includes('const Moteur = (() => {'));
  assert.ok(html.includes('const Format = (() => {'));
  assert.ok(!html.includes('__'), 'aucun marqueur de gabarit restant');
  rmSync(d, { recursive: true });
});

test('aucune ressource externe', () => {
  const d = copieDemo();
  const html = readFileSync(genererRapport(d), 'utf8');
  assert.ok(!/(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html));
  assert.ok(!/url\(\s*["']?(https?:)?\/\//i.test(html));
  assert.ok(!/@import/i.test(html));
  assert.ok(!/<link\b/i.test(html));
  rmSync(d, { recursive: true });
});

test('les données embarquées se relisent à l’identique', () => {
  const d = copieDemo();
  const html = readFileSync(genererRapport(d), 'utf8');
  assert.deepEqual(JSON.parse(bloc(html, 'donnees-analyse')), chargerDemo());
  assert.equal(JSON.parse(bloc(html, 'donnees-regles')).depenses.vacance.valeur, 0.03);
  rmSync(d, { recursive: true });
});

test('un texte hostile dans l’analyse ne casse pas la page', () => {
  const mechant = '</script><b id="injection">x</b><!--';
  const d = copieDemo((a) => { a.immeuble.nom = mechant; a.commentaire.recommandation = mechant; });
  const html = readFileSync(genererRapport(d), 'utf8');
  assert.ok(!html.includes('<b id="injection">'));
  assert.equal(JSON.parse(bloc(html, 'donnees-analyse')).immeuble.nom, mechant);
  assert.equal((html.match(/<\/script>/g) || []).length, (html.match(/<script\b/g) || []).length);
  rmSync(d, { recursive: true });
});

test('le code de l’interface n’utilise jamais innerHTML', () => {
  const ui = readFileSync(join(RACINE, 'gabarits', 'rapport-ui.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(ui));
});

test('rapport.mjs en ligne de commande : succès et erreur lisible', () => {
  const d = copieDemo();
  const r = spawnSync(process.execPath, [join(RACINE, 'outils', 'rapport.mjs'), d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(d, 'rapport.html')));
  assert.ok(existsSync(join(d, 'resultats.json')));
  const mauvais = copieDemo((a) => { a.unites = []; });
  const r2 = spawnSync(process.execPath, [join(RACINE, 'outils', 'rapport.mjs'), mauvais], { encoding: 'utf8' });
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /Aucune unité au rôle des loyers/);
  rmSync(d, { recursive: true }); rmSync(mauvais, { recursive: true });
});
