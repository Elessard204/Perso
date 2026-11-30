import test from 'node:test';
import assert from 'node:assert/strict';
import { droitsMutation } from '../moteur/mutation.mjs';
import { chargerRegles } from './aide.mjs';

const brut = chargerRegles().mutation.montreal_2026;
const mtl = { plafonds: brut.plafonds.valeur, taux: brut.taux.valeur, facteur_comparatif: brut.facteur_comparatif.valeur };

test('Montréal 2026 sur 10,5 M$', () => assert.equal(droitsMutation(10_500_000, 8_396_300, mtl).droits, 372_895.5));
test('Montréal 2026 sur 4 M$', () => assert.equal(droitsMutation(4_000_000, null, mtl).droits, 112_895.5));
test('la base est le plus élevé du prix et de l’évaluation', () =>
  assert.equal(droitsMutation(1_000_000, 1_500_000, mtl).base, 1_500_000));
test('prix nul', () => assert.equal(droitsMutation(0, null, mtl).droits, 0));
test('le détail des tranches totalise les droits', () => {
  const d = droitsMutation(10_500_000, null, mtl);
  assert.equal(d.tranches.length, 7);
  assert.ok(Math.abs(d.tranches.reduce((s, t) => s + t.montant, 0) - d.droits) < 1e-6);
});
