import test from 'node:test';
import assert from 'node:assert/strict';
import { tauxMensuel, constanteHypothecaire, paiementMensuel, soldeApres } from '../moteur/hypotheque.mjs';

test('taux mensuel en composition semi-annuelle', () => {
  assert.ok(Math.abs(tauxMensuel(0.038) - 0.003142) < 5e-7);
  assert.ok(Math.abs(tauxMensuel(0.0425) - 0.003511) < 5e-7);
});
test('constantes du montage de référence', () => {
  assert.ok(Math.abs(constanteHypothecaire(0.038, 40) - 0.04845) < 5e-6);
  assert.ok(Math.abs(constanteHypothecaire(0.0425, 40) - 0.05175) < 5e-6);
});
test('intérêts seulement', () => {
  assert.equal(constanteHypothecaire(0.07, 0), 0.07);
  assert.equal(soldeApres(1_000_000, 0.07, 0, 18), 1_000_000);
  assert.ok(Math.abs(paiementMensuel(1_200_000, 0.07, 0) - 7_000) < 1e-9);
});
test('le solde tombe à zéro à la fin de l’amortissement', () => {
  assert.ok(Math.abs(soldeApres(1_000_000, 0.0425, 40, 480)) < 0.01);
});
test('solde après 12 mois conforme au classeur de septembre', () => {
  assert.ok(Math.abs(soldeApres(7_594_196, 0.0425, 40, 12) - 7_519_680) < 5);
});
test('taux nul : paiement linéaire', () => {
  assert.ok(Math.abs(paiementMensuel(120_000, 0, 10) - 1_000) < 1e-9);
});
