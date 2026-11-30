import test from 'node:test';
import assert from 'node:assert/strict';
import { v, fusionnerRegles, valider, preparer, reglesPerimees } from '../moteur/intrants.mjs';
import { chargerRegles, chargerDemo, copie } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const r = fusionnerRegles(regles, {});

test('v déballe les trois formes', () => {
  assert.equal(v(12), 12);
  assert.equal(v({ valeur: 18000, source: 'x', etat: 'confirme' }), 18000);
  assert.equal(v({ valeur: null, etat: 'manquant' }), null);
  assert.equal(v(undefined), null);
  assert.equal(v(null), null);
});

test('fusionnerRegles déballe et applique une surcharge', () => {
  assert.equal(r.depenses.entretien_par_porte, 700);
  assert.equal(r.financement.programmes.aph_50.rpv, 0.85);
  const s = fusionnerRegles(regles, { depenses: { vacance: 0.05 } });
  assert.equal(s.depenses.vacance, 0.05);
  assert.equal(s.depenses.entretien_par_porte, 700);
  const s2 = fusionnerRegles(regles, { depenses: { vacance: { valeur: 0.04, source: 'dossier' } } });
  assert.equal(s2.depenses.vacance, 0.04);
});

test('la démo est valide', () => {
  const { a } = preparer(demo, regles);
  assert.deepEqual(valider(a, r), []);
  assert.equal(a.unites.length, 12);
  assert.equal(a.depenses.taxes_municipales, 18000);
  assert.equal(a.loyers_marche['3½'], 1100);
});

const cas = [
  ['Aucune unité au rôle des loyers', (d) => { d.unites = []; }],
  ["Le nombre d'unités (12) ne correspond pas à immeuble.logements (14)", (d) => { d.immeuble.logements = 14; }],
  ['Typologie « 3½ » sans loyer marchand', (d) => { delete d.loyers_marche['3½']; }],
  ["Loyer négatif à l'unité « 1 »", (d) => { d.unites[0].loyer = -5; }],
  ['Prix demandé manquant', (d) => { delete d.acquisition.prix_demande; }],
  ['Aucun scénario de financement', (d) => { d.scenarios = []; }],
  ['Aucun scénario marqué « base »', (d) => { d.scenarios.forEach((s) => { s.base = false; }); }],
  ['Plusieurs scénarios marqués « base »', (d) => { d.scenarios.forEach((s) => { s.base = true; }); }],
  ['Scénario « C » : programme inconnu « aph_999 »', (d) => { d.scenarios[2].etapes[0].programme = 'aph_999'; }],
  ['Barème de mutation inconnu « laval »', (d) => { d.immeuble.bareme_mutation = 'laval'; }],
  ['capture_cible doit être entre 0 et 1,5', (d) => { d.hypotheses.capture_cible = 90; }],
  ['tga_evaluation doit être supérieur à 0', (d) => { d.hypotheses.tga_evaluation = 0; }],
];
for (const [message, modifier] of cas) {
  test(`validation : ${message}`, () => {
    const d = copie(demo);
    modifier(d);
    assert.throws(() => preparer(d, regles), (e) => e.message.includes(message), message);
  });
}

test('plusieurs erreurs sont toutes rapportées', () => {
  const d = copie(demo);
  d.unites = [];
  delete d.acquisition.prix_demande;
  assert.throws(() => preparer(d, regles), (e) => e.message.includes('Aucune unité') && e.message.includes('Prix demandé'));
});

test('règles périmées après six mois', () => {
  assert.deepEqual(reglesPerimees(regles, '2026-11-30'), []);
  const p = reglesPerimees(regles, '2027-09-01');
  assert.ok(p.length > 0);
  assert.ok(p.every((x) => typeof x.chemin === 'string' && typeof x.date === 'string'));
  assert.ok(p.some((x) => x.chemin === 'financement.programmes.aph_50.taux_reel'));
});
