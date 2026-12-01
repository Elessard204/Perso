import test from 'node:test';
import assert from 'node:assert/strict';
import { preparer } from '../moteur/intrants.mjs';
import { analyserRevenus, calendrierLoyers } from '../moteur/revenus.mjs';
import { compteProjet } from '../moteur/projet.mjs';
import { simulerScenario } from '../moteur/scenario.mjs';
import { tri, rendement } from '../moteur/rendement.mjs';
import { stress, reserveStress } from '../moteur/stress.mjs';
import { constanteHypothecaire } from '../moteur/hypotheque.mjs';
import { chargerRegles, chargerDemoRachat as chargerDemo, copie, toutFini } from './aide.mjs';

const PRIX = 2_300_000;
const { a, r } = preparer(chargerDemo(), chargerRegles());
const rev = analyserRevenus(a, r);
const ctx = { a, r, rev, calendrier: calendrierLoyers(rev, a, r), projet: compteProjet(PRIX, rev, a, r) };
const A = simulerScenario(copie(a.scenarios[0]), PRIX, ctx);
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);

test('TRI sur des cas calculables à la main', () => {
  proche(tri([-100, 110], 1), 0.10, 1e-9);
  proche(tri([-100, 0, 121], 1), 0.10, 1e-9);
  proche(tri([-1000, ...Array(11).fill(0), 1120]), 0.12, 1e-6);
  proche(tri([-100, 50], 1), -0.5, 1e-9);
});

test('TRI incalculable : null', () => {
  assert.equal(tri([-100, -50]), null);
  assert.equal(tri([100, 50]), null);
  assert.equal(tri([]), null);
  assert.equal(tri([0, 0, 0]), null);
});

test('sortie à l’horizon de détention', () => {
  const R = rendement(A, ctx);
  assert.equal(R.horizon_ans, 5);
  assert.equal(R.flux_equite_avec_sortie.length, 61);
  proche(R.prix_vente, A.annuel[4].rne / 0.0425, 1e-4);
  proche(R.frais_vente, 0.03 * R.prix_vente);
  proche(R.solde_dette, A.mensuel.solde_dette[60]);
  proche(R.produit_net, R.prix_vente - R.frais_vente - R.solde_dette);
  proche(R.flux_equite_avec_sortie[60], A.mensuel.flux_equite[60] + R.produit_net);
  proche(R.profit, R.flux_equite_avec_sortie.reduce((s, x) => s + x, 0), 1e-5);
  assert.ok(R.tri === null || Number.isFinite(R.tri));
  assert.ok(R.multiple > 0);
});

test('multiple = encaissements ÷ décaissements', () => {
  const R = rendement(A, ctx);
  const pos = R.flux_equite_avec_sortie.filter((x) => x > 0).reduce((s, x) => s + x, 0);
  const neg = -R.flux_equite_avec_sortie.filter((x) => x < 0).reduce((s, x) => s + x, 0);
  proche(R.multiple, pos / neg, 1e-9);
});

test('trois sources de rendement', () => {
  const R = rendement(A, ctx);
  proche(R.sources.appreciation, R.prix_vente - PRIX);
  proche(R.sources.flux_encaisses, A.mensuel.flux_exploitation.slice(0, 60).reduce((s, x) => s + x, 0), 1e-5);
  proche(R.sources.capital_rembourse, A.stabilise.pret_brut - A.mensuel.solde_dette[60]);
  assert.ok(R.sources.capital_rembourse > 0);
});

test('horizon de 10 ans', () => {
  const p = preparer((() => { const d = chargerDemo(); d.hypotheses.horizon_detention_ans = 10; return d; })(), chargerRegles());
  const R = rendement(A, { ...ctx, a: p.a });
  assert.equal(R.flux_equite_avec_sortie.length, 121);
});

test('stress : six lignes dans l’ordre', () => {
  const S = stress(A, ctx);
  assert.deepEqual(S.map((l) => l.code), ['base', 'loyers', 'vacance', 'taux', 'capture_echouee', 'combine']);
  proche(S[0].rcd, A.stabilise.rcd, 1e-9);
  proche(S[0].flux, A.stabilise.flux, 1e-6);
  assert.ok(S[5].rcd < S[1].rcd && S[5].rcd < S[2].rcd && S[5].rcd < S[3].rcd);
  proche(S[4].rne, 76_065.92 * 1.03, 0.01); // loyers en place, au rythme du mois 18 (indexé une fois)
  assert.ok(S[3].service > S[0].service);
  assert.ok(toutFini(S));
});

test('stress : valeurs des chocs', () => {
  const S = stress(A, ctx);
  // Au mois 18, revenus et dépenses fixes sont indexés une fois de 3 % : RBP 165 600 × 1,03, dépenses fixes 46 480 × 1,03.
  const rbp = 165_600 * 1.03;
  const fixes = 46_480 * 1.03;
  // Loyers −10 %, vacance normale de 3 %, 6 % de dépenses variables.
  proche(S[1].rne, rbp * 0.9 * 0.97 * 0.94 - fixes, 0.01);
  // Vacance de crise de 10 %.
  proche(S[2].rne, rbp * 0.9 * 0.94 - fixes, 0.01);
  proche(S[5].rne, rbp * 0.9 * 0.9 * 0.94 - fixes, 0.01);
  // Hausse de taux de 2 points sur le prêt brut, amortissement d'origine.
  proche(S[3].service, A.stabilise.pret_brut * constanteHypothecaire(0.0625, 40), 1e-5);
  proche(S[5].service, S[3].service);
});

test('réserve de liquidités : trois ans du déficit du scénario combiné', () => {
  const S = stress(A, ctx);
  proche(reserveStress(S), Math.max(0, -S[5].flux * 3));
  assert.equal(reserveStress([{ code: 'combine', flux: 5 }]), 0);
});
