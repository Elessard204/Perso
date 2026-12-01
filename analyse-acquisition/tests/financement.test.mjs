import test from 'node:test';
import assert from 'node:assert/strict';
import { preparer } from '../moteur/intrants.mjs';
import { analyserRevenus } from '../moteur/revenus.mjs';
import { compteProjet } from '../moteur/projet.mjs';
import { capaciteEmprunt } from '../moteur/financement.mjs';
import { droitsMutation } from '../moteur/mutation.mjs';
import { chargerRegles, chargerDemoRachat as chargerDemo, toutFini } from './aide.mjs';

const { a, r } = preparer(chargerDemo(), chargerRegles());
const rev = analyserRevenus(a, r);
const aph50 = r.financement.programmes.aph_50;

test('compte de projet de la démo au prix demandé', () => {
  const p = compteProjet(2_300_000, rev, a, r);
  assert.equal(p.prix, 2_300_000);
  assert.equal(p.frais_transaction, 12_000);
  assert.equal(p.courtage, 23_000);
  assert.equal(p.travaux, 60_000);
  assert.equal(p.mutation.droits, droitsMutation(2_300_000, 1_900_000, r.mutation.montreal_2026).droits);
  // Unités non vacantes : cibles − loyers = k × (6 × 200 + 5 × 300).
  assert.ok(Math.abs(p.frais_negociation - 36 * 2_700 * (31_200 / 49_200)) < 1e-6);
  assert.ok(Math.abs(p.cout_total - (2_300_000 + 12_000 + p.mutation.droits + 23_000 + 60_000 + p.frais_negociation)) < 1e-6);
});

test('les droits de mutation prennent l’évaluation municipale quand elle dépasse le prix', () => {
  const p = compteProjet(1_500_000, rev, a, r);
  assert.equal(p.mutation.base, 1_900_000);
});

test('capacité d’emprunt : chiffres du classeur de septembre (RCD qui mord)', () => {
  const c = capaciteEmprunt({ rne: 404_748, valeur: 9_523_474, programme: aph50 });
  assert.equal(c.contrainte, 'RCD');
  assert.ok(Math.abs(c.pret_brut - 7_594_196) < 400);
  assert.ok(Math.abs(c.avance_nette - c.pret_brut / 1.0467) < 0.01);
  assert.ok(Math.abs(c.prime - (c.pret_brut - c.avance_nette)) < 1e-6);
  assert.ok(Math.abs(c.rcd_reel - 1.03) < 0.005);
  assert.ok(Math.abs(c.plafond_rpv - 0.85 * 9_523_474) < 1e-6);
});

test('capacité d’emprunt : RPV qui mord', () => {
  const c = capaciteEmprunt({ rne: 404_748, valeur: 5_000_000, programme: aph50 });
  assert.equal(c.contrainte, 'RPV');
  assert.equal(c.pret_brut, 4_250_000);
});

test('RNE nul ou négatif : prêt nul, aucune valeur non finie', () => {
  for (const rne of [0, -10]) {
    const c = capaciteEmprunt({ rne, valeur: 1_000_000, programme: aph50 });
    assert.equal(c.pret_brut, 0);
    assert.equal(c.rcd_reel, 0);
    assert.ok(toutFini(c));
  }
});

test('programme sans prime : avance nette égale au prêt brut', () => {
  const c = capaciteEmprunt({ rne: 100_000, valeur: 2_000_000, programme: r.financement.programmes.conventionnel });
  assert.equal(c.prime, 0);
  assert.equal(c.avance_nette, c.pret_brut);
});
