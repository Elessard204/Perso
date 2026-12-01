// Révision 2 : version du fichier, prix facultatif, défauts par marché et par approche, capture à deux formes, migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { preparer } from '../moteur/intrants.mjs';
import { analyserRevenus } from '../moteur/revenus.mjs';
import { migrer } from '../outils/migrer.mjs';
import { chargerRegles, chargerDemo, lireJson, copie, RACINE } from './aide.mjs';
import { join } from 'node:path';

const regles = chargerRegles();
const demo = chargerDemo();
const v1 = lireJson(join(RACINE, 'tests', 'fixtures', 'demo-v1.json'));
const avec = (f) => { const d = copie(demo); f(d); return d; };

test('un fichier de version 1 est refusé avec la consigne de migration', () => {
  assert.throws(() => preparer(v1, regles), /Fichier de version 1 : lancer « node outils\/migrer\.mjs "<dossier>" »/);
});

test('la démo de version 2 est valide', () => {
  const { a } = preparer(demo, regles);
  assert.equal(a.repositionnement.approche, 'gre_a_gre');
  assert.equal(a.repositionnement.compensation_mois, 24);
  assert.equal(a.repositionnement.cout_thermopompe, 3500);
  assert.equal(a.repositionnement.seuil_vise, 0.95);
  assert.deepEqual(a.hypotheses.ecarts_pdb, { ouverture: 200, cible: 150, plafond: 125 });
  assert.equal(a.hypotheses.tga_sortie, 0.045);
});

test('le prix est facultatif', () => {
  const { a } = preparer(avec((d) => { delete d.acquisition.prix_demande; delete d.acquisition.prix_vise; }), regles);
  assert.equal(a.acquisition.prix_demande ?? null, null);
  assert.throws(() => preparer(avec((d) => { d.acquisition.prix_vise = -5; }), regles), /Prix visé invalide/);
});

test('capture : une seule forme à la fois', () => {
  assert.throws(() => preparer(avec((d) => { d.hypotheses.capture_cible = 0.9; }), regles), /Donner capture_cible ou capture_ecart, pas les deux/);
  assert.throws(() => preparer(avec((d) => { d.hypotheses.capture_ecart = 1.4; }), regles), /capture_ecart doit être entre 0 et 1/);
});

test('les deux formes de capture sont cohérentes', () => {
  const p = preparer(demo, regles);
  const rev = analyserRevenus(p.a, p.r);
  assert.equal(rev.capture_ecart, 0.5);
  assert.ok(Math.abs(rev.capture_cible - (rev.pct_en_place + 0.5 * (1 - rev.pct_en_place))) < 1e-12);
  const q = preparer(avec((d) => { delete d.hypotheses.capture_ecart; d.hypotheses.capture_cible = rev.capture_cible; }), regles);
  assert.ok(Math.abs(analyserRevenus(q.a, q.r).capture_ecart - 0.5) < 1e-12);
});

test('défauts par marché et par approche', () => {
  const nu = avec((d) => { delete d.hypotheses.tga_evaluation; delete d.hypotheses.capture_ecart; delete d.hypotheses.horizon_capture_mois; delete d.repositionnement; delete d.immeuble.marche; });
  const { a } = preparer(nu, regles);
  assert.equal(a.immeuble.marche, 'montreal');
  assert.equal(a.hypotheses.tga_evaluation, 0.045);
  assert.equal(a.hypotheses.capture_ecart, 0.5);
  assert.equal(a.hypotheses.horizon_capture_mois, 24);
  for (const d of ['TGA d’évaluation', 'TGA de sortie', 'cible de loyers', 'délai de capture', 'approche de repositionnement']) assert.ok(a.defauts.includes(d), d);
  const sec = preparer(avec((d) => { delete d.hypotheses.tga_evaluation; d.immeuble.marche = 'secondaire'; }), regles).a;
  assert.equal(sec.hypotheses.tga_evaluation, 0.0475);
  assert.equal(sec.hypotheses.tga_sortie, 0.0525);
  const rb = preparer(avec((d) => { delete d.hypotheses.capture_ecart; delete d.hypotheses.horizon_capture_mois; d.repositionnement = { approche: 'rachat_bail' }; }), regles).a;
  assert.equal(rb.hypotheses.capture_ecart, 0.9);
  assert.equal(rb.hypotheses.horizon_capture_mois, 18);
  assert.equal(rb.repositionnement.compensation_mois, 36);
});

test('TGA de sortie par défaut : celui du marché, sans descendre sous le TGA d’évaluation', () => {
  const sortie = (f) => preparer(avec(f), regles).a.hypotheses.tga_sortie;
  assert.equal(sortie((d) => { d.immeuble.marche = 'secondaire'; d.hypotheses.tga_evaluation = 0.05; }), 0.0525);
  assert.equal(sortie((d) => { d.immeuble.marche = 'secondaire'; d.hypotheses.tga_evaluation = 0.06; }), 0.06);
});

test('marché ou approche inconnus refusés', () => {
  assert.throws(() => preparer(avec((d) => { d.immeuble.marche = 'lune'; }), regles), /Marché inconnu « lune »/);
  assert.throws(() => preparer(avec((d) => { d.repositionnement.approche = 'magie'; }), regles), /Approche de repositionnement inconnue « magie »/);
});

test('migration : fichier valide, conventions de la version 1 épinglées', () => {
  const m = migrer(v1);
  const { a, r } = preparer(m, regles);
  assert.equal(m.version, 2);
  assert.equal(a.repositionnement.approche, 'rachat_bail');
  assert.equal(a.hypotheses.capture_cible, 0.9);
  assert.equal(a.hypotheses.tga_sortie, 0.0425);
  assert.equal(r.financement.programmes.aph_50.taux_test, 0.038);
  assert.equal(r.financement.programmes.schl_standard.rcd_min, 1.10);
  assert.equal(r.projection.indexation_loyers, 0.03);
  assert.equal(migrer(m), m);
  assert.equal(v1.version, 1, 'la source n’est pas modifiée');
});
