// Révision 2 : prêt vivable, hypothèque assumée, prêt à montant fixe, dette à la clôture, TGA de sortie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { capaciteEmprunt } from '../moteur/financement.mjs';
import { constanteHypothecaire, tauxMensuel } from '../moteur/hypotheque.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { chargerRegles, chargerDemo, copie, toutFini } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);
const programme = { rpv: 0.85, taux_test: 0.04, taux_reel: 0.0425, amortissement_ans: 40, rcd_min: 1.10, prime: 0 };
const ASSUME = { type: 'pret_assume', nom: '1er rang assumé', solde: 900_000, taux: 0.0323, paiement_mensuel: 4_200, echeance: '2029-03-01', frais: 1_500 };
const REFI = { type: 'refinancement', mois: 24, programme: 'aph_50', base_rpv: 'valeur_economique', frais: 8_000 };
function avecScenario(etapes, modifier) {
  const d = copie(demo);
  d.scenarios = [{ id: 'H', nom: 'Essai', base: true, etapes }];
  if (modifier) modifier(d);
  return d;
}
const base = (res) => res.scenarios[0];

test('prêt maximal : chiffres de programme du plan de match', () => {
  const c = capaciteEmprunt({ rne: 885_872, valeur: 885_872 / 0.045, programme, rcd_vivable: 1.20 });
  proche(c.pret_brut, 16_136_740, 5);
  assert.equal(c.contrainte, 'RCD');
  proche(c.rcd_reel, 1.06, 0.005);
  // Prêt vivable : celui qui laisse un RCD de 1,20 au taux réel.
  proche(c.pret_vivable, 885_872 / (1.20 * constanteHypothecaire(0.0425, 40)), 1e-6);
  proche(c.rcd_reel_vivable, 1.20, 1e-9);
  assert.ok(c.pret_vivable < c.pret_brut);
});

test('RCD réel visé : troisième plafond', () => {
  const c = capaciteEmprunt({ rne: 885_872, valeur: 885_872 / 0.045, programme, rcd_reel_vise: 1.20, rcd_vivable: 1.20 });
  assert.equal(c.contrainte, 'RCD réel');
  proche(c.pret_brut, 885_872 / (1.20 * constanteHypothecaire(0.0425, 40)), 1e-6);
  proche(c.rcd_reel, 1.20, 1e-9);
  // Un RCD réel visé plus lâche que le test ne change rien.
  const d = capaciteEmprunt({ rne: 885_872, valeur: 885_872 / 0.045, programme, rcd_reel_vise: 1.0, rcd_vivable: 1.20 });
  assert.equal(d.contrainte, 'RCD');
});

test('prêt vivable jamais supérieur au prêt maximal', () => {
  const c = capaciteEmprunt({ rne: 885_872, valeur: 5_000_000, programme, rcd_vivable: 1.20 });
  assert.equal(c.contrainte, 'RPV');
  assert.equal(c.pret_vivable, c.pret_brut);
});

test('hypothèque assumée : mise de fonds, service réel, remboursement au refinancement', () => {
  const comptant = base(analyser(avecScenario([]), regles));
  const res = analyser(avecScenario([ASSUME, REFI]), regles);
  const s = base(res);
  proche(comptant.cloture.mise_de_fonds - s.cloture.mise_de_fonds, 900_000 - 1_500);
  proche(s.mensuel.service_dette[0], 4_200);
  proche(s.mensuel.interets[0], 900_000 * tauxMensuel(0.0323));
  let solde = 900_000;
  for (let m = 0; m < 24; m++) solde -= 4_200 - solde * tauxMensuel(0.0323);
  proche(s.refinancement.soldes_rembourses, solde, 1e-6);
  assert.equal(s.cloture.prets[0].assume, true);
  assert.equal(s.cloture.prets[0].echeance_mois, 24);
  assert.ok(toutFini(res));
});

test('hypothèque assumée sans refinancement : renouvellement au taux donné', () => {
  const s = base(analyser(avecScenario([{ ...ASSUME, taux_renouvellement: 0.06 }]), regles));
  proche(s.mensuel.service_dette[23], 4_200);
  assert.ok(s.mensuel.service_dette[24] > 4_200 * 1.1, 'paiement recalculé à 6 % après l’échéance');
  assert.equal(s.refinancement, null);
  assert.ok(s.mensuel.solde_dette[119] > 0);
});

test('hypothèque assumée : paiement calculé sur l’amortissement restant', () => {
  const e = { type: 'pret_assume', solde: 900_000, taux: 0.0323, amortissement_restant_mois: 300, echeance: '2029-03-01' };
  const s = base(analyser(avecScenario([e, REFI]), regles));
  const i = tauxMensuel(0.0323);
  proche(s.mensuel.service_dette[0], 900_000 * i / (1 - (1 + i) ** -300), 1e-6);
});

test('hypothèque assumée : validations', () => {
  assert.throws(() => analyser(avecScenario([ASSUME]), regles), /Scénario « H » : préciser « taux_renouvellement » ou un refinancement à l’échéance du prêt assumé/);
  assert.throws(() => analyser(avecScenario([{ ...ASSUME, paiement_mensuel: undefined }, REFI]), regles), /prêt assumé : préciser « paiement_mensuel » ou « amortissement_restant_mois »/);
  assert.throws(() => analyser(avecScenario([{ ...ASSUME, echeance: '12/2028' }, REFI]), regles), /prêt assumé : échéance manquante ou mal formée/);
  assert.throws(() => analyser(avecScenario([{ ...ASSUME, solde: 0 }, REFI]), regles), /prêt assumé : solde et taux requis/);
  assert.throws(() => analyser(avecScenario([{ ...ASSUME, paiement_mensuel: 1_000 }, REFI]), regles), /le paiement ne couvre pas les intérêts/);
  // Refinancement avant l'échéance : accepté sans taux de renouvellement, la pénalité s'ajoute aux frais.
  const tot = base(analyser(avecScenario([ASSUME, { ...REFI, mois: 12, penalite: 20_000 }]), regles));
  assert.equal(tot.refinancement.frais, 28_000);
  assert.equal(tot.refinancement.avant_echeance_assume, true);
  // Échéance au-delà des dix ans : aucun renouvellement à préciser.
  assert.ok(base(analyser(avecScenario([{ ...ASSUME, echeance: '2040-01-01' }]), regles)).mensuel.solde_dette[119] > 0);
});

test('prêt à montant fixe par-dessus un prêt assumé', () => {
  const rang2 = { type: 'pret', mois: 0, nom: '2e rang', programme: null, montant: 400_000, taux: 0.0525, amortissement_ans: 0 };
  const sans = base(analyser(avecScenario([ASSUME, REFI]), regles));
  const s = base(analyser(avecScenario([ASSUME, rang2, REFI]), regles));
  proche(sans.cloture.mise_de_fonds - s.cloture.mise_de_fonds, 400_000);
  proche(s.mensuel.service_dette[0], 4_200 + 400_000 * 0.0525 / 12);
  assert.equal(s.cloture.dette_totale, 1_300_000);
  assert.throws(() => analyser(avecScenario([{ type: 'pret', mois: 0, programme: null, taux: 0.05 }]), regles), /préciser « rpv_prix » ou « montant »/);
});

test('dette, RCD et RPV combinés à la clôture', () => {
  const rang2 = { type: 'pret', mois: 0, programme: null, montant: 400_000, taux: 0.0525, amortissement_ans: 0 };
  const res = analyser(avecScenario([ASSUME, rang2, REFI]), regles);
  const s = base(res);
  const service = 4_200 * 12 + 400_000 * 0.0525;
  proche(s.cloture.service_annuel, service);
  proche(s.cloture.rcd, res.niveaux[0].rne / service);
  proche(s.cloture.rpv, 1_300_000 / res.prix_analyse);
  const comptant = base(analyser(avecScenario([]), regles));
  assert.equal(comptant.cloture.dette_totale, 0);
  assert.equal(comptant.cloture.rcd, null);
});

test('refinancement limité par le RCD réel visé; prêt vivable affiché', () => {
  const max = base(analyser(avecScenario([ASSUME, REFI]), regles));
  const prudent = base(analyser(avecScenario([ASSUME, { ...REFI, rcd_reel_vise: 1.20 }]), regles));
  assert.ok(prudent.refinancement.capacite.pret_brut < max.refinancement.capacite.pret_brut);
  proche(prudent.stabilise.rcd, 1.20, 1e-6);
  proche(max.refinancement.capacite.pret_vivable, prudent.refinancement.capacite.pret_brut, 1e-6);
  proche(max.stabilise.pret_vivable, max.refinancement.capacite.pret_vivable);
});

test('la vente se fait au TGA de sortie', () => {
  const a = base(analyser(demo, regles)).rendement.prix_vente;
  const d = copie(demo);
  d.hypotheses.tga_sortie = 0.05;
  const b = base(analyser(d, regles)).rendement.prix_vente;
  proche(b / a, 0.045 / 0.05, 1e-9);
});
