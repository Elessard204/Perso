import test from 'node:test';
import assert from 'node:assert/strict';
import { preparer } from '../moteur/intrants.mjs';
import { analyserRevenus, calendrierLoyers } from '../moteur/revenus.mjs';
import { compteProjet } from '../moteur/projet.mjs';
import { simulerScenario } from '../moteur/scenario.mjs';
import { chargerRegles, chargerDemoRachat as chargerDemo, copie, toutFini } from './aide.mjs';

const PRIX = 2_300_000;
const { a, r } = preparer(chargerDemo(), chargerRegles());
const rev = analyserRevenus(a, r);
const ctx = { a, r, rev, calendrier: calendrierLoyers(rev, a, r), projet: compteProjet(PRIX, rev, a, r) };
const sc = (id) => copie(a.scenarios.find((s) => s.id === id));
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);

const A = simulerScenario(sc('A'), PRIX, ctx);
const B = simulerScenario(sc('B'), PRIX, ctx);
const C = simulerScenario(sc('C'), PRIX, ctx);

test('clôture du scénario A : prêt transitoire et mise de fonds', () => {
  assert.equal(A.cloture.prets[0].pret_brut, 0.75 * PRIX + 0.75 * 60_000);
  assert.equal(A.cloture.prets[0].avance_nette, 0.75 * PRIX);
  proche(A.cloture.prets[0].frais, 0.015 * 1_770_000);
  proche(A.cloture.mise_de_fonds, PRIX + 12_000 + ctx.projet.mutation.droits + 23_000 + 0.015 * 1_770_000 - 1_725_000);
  assert.equal(A.mensuel.flux_equite[0], -A.cloture.mise_de_fonds);
  assert.equal(A.mensuel.solde_dette[0], 1_725_000);
});

test('phase transitoire : intérêts seulement, travaux déboursés au mois 6', () => {
  proche(A.mensuel.service_dette[0], 1_725_000 * 0.07 / 12);
  assert.equal(A.mensuel.solde_dette[5], 1_725_000);
  assert.equal(A.mensuel.solde_dette[6], 1_770_000);
  assert.equal(A.mensuel.solde_dette[17], 1_770_000);
  proche(A.mensuel.service_dette[9], 1_770_000 * 0.07 / 12);
  assert.equal(A.mensuel.capital[3], 0);
});

test('refinancement au mois 18 sur le RNE du mois, à 90 % du potentiel', () => {
  assert.equal(A.refinancement.mois, 18);
  assert.equal(A.refinancement.programme, 'aph_50');
  // Rythme annuel du mois 18 : revenus et dépenses indexés une fois de 3 %.
  proche(A.refinancement.rne, 104_514.08 * 1.03, 0.01);
  proche(A.refinancement.valeur, 104_514.08 * 1.03 / 0.0425, 0.5);
  assert.equal(A.refinancement.soldes_rembourses, 1_770_000);
  proche(A.refinancement.encaisse_liberee, A.refinancement.capacite.avance_nette - 1_770_000 - 8_000);
  proche(A.mensuel.solde_dette[18], A.refinancement.capacite.pret_brut);
});

test('identités de l’équité', () => {
  const e = A.equite;
  proche(e.apports_apres_cloture, 0.25 * 60_000 + ctx.projet.frais_negociation);
  proche(e.equite_totale, e.mise_de_fonds + e.apports_apres_cloture);
  proche(e.argent_qui_reste, e.equite_totale - e.encaisse_liberee);
  proche(e.equite_au_refinancement, e.valeur_au_refinancement - A.refinancement.capacite.pret_brut);
  proche(e.valeur_creee, e.equite_au_refinancement - e.argent_qui_reste);
  assert.ok(e.portage_transitoire <= 0);
  proche(e.reserve_suggeree, -e.portage_transitoire * 1.3);
});

test('le flux d’équité de chaque mois se décompose', () => {
  // Mois 6 : exploitation − part non financée des travaux − part des frais de négociation.
  const m = 6;
  assert.ok(A.mensuel.flux_equite[m] < A.mensuel.flux_exploitation[m - 1] - 14_999);
  // Mois 18 : l'encaisse libérée s'ajoute.
  const partNegociation = A.mensuel.flux_exploitation[17] + A.refinancement.encaisse_liberee - A.mensuel.flux_equite[18];
  assert.ok(partNegociation >= 0 && partNegociation < ctx.projet.frais_negociation);
  // Somme de toutes les sorties de capital après la clôture.
  let sorties = 0;
  for (let k = 1; k <= 120; k++) {
    sorties += A.mensuel.flux_exploitation[k - 1] - A.mensuel.flux_equite[k] + (k === 18 ? A.refinancement.encaisse_liberee : 0);
  }
  proche(sorties, A.equite.apports_apres_cloture, 1e-5);
});

test('tableau annuel sur 10 ans', () => {
  assert.equal(A.annuel.length, 10);
  assert.deepEqual(A.annuel.map((x) => x.an), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(A.annuel[9].solde_dette < A.annuel[2].solde_dette);
  assert.ok(A.annuel[9].rne > A.annuel[2].rne);
  proche(A.annuel[2].flux, A.annuel[2].rne - A.annuel[2].service_dette);
  proche(A.annuel[2].rcd, A.annuel[2].rne / A.annuel[2].service_dette);
  proche(A.annuel[2].service_dette, A.annuel[2].interets + A.annuel[2].capital);
  proche(A.annuel[4].flux_cumule, A.annuel.slice(0, 5).reduce((s, x) => s + x.flux, 0));
  proche(A.annuel[2].equite, A.annuel[2].valeur - A.annuel[2].solde_dette);
});

test('indexation : les loyers de l’an 3 dépassent de 3 % ceux d’un calendrier non indexé de l’an 2 stabilisé', () => {
  // Mois 25 à 36 : calendrier stabilisé à 13 500 $, indexé deux fois.
  proche(A.mensuel.loyers[30], 13_500 * 1.03 ** 2, 1e-6);
  proche(A.mensuel.loyers[119], 13_500 * 1.03 ** 9, 1e-6);
});

test('stabilisé : RNE du refinancement et service du nouveau prêt', () => {
  proche(A.stabilise.rne, A.refinancement.rne);
  proche(A.stabilise.service_annuel, A.refinancement.capacite.service_annuel, 1e-5);
  proche(A.stabilise.rcd, A.refinancement.capacite.rcd_reel);
  proche(A.stabilise.flux_par_porte_mois, (A.stabilise.rne - A.stabilise.service_annuel) / 12 / 12);
  assert.equal(A.stabilise.pret_brut, A.refinancement.capacite.pret_brut);
});

test('B : la balance de vente réduit la mise de fonds et est remboursée au refinancement', () => {
  proche(A.cloture.mise_de_fonds - B.cloture.mise_de_fonds, 200_000);
  proche(A.refinancement.encaisse_liberee - B.refinancement.encaisse_liberee, 200_000);
  proche(B.mensuel.service_dette[0] - A.mensuel.service_dette[0], 200_000 * 0.05 / 12);
  assert.equal(B.cloture.balance_vente, 200_000);
});

test('C : scénario sans refinancement', () => {
  assert.equal(C.refinancement, null);
  assert.equal(C.equite.encaisse_liberee, 0);
  assert.ok(C.stabilise.rcd > 0);
  assert.equal(C.cloture.prets[0].contrainte, 'RCD');
  proche(C.equite.argent_qui_reste, C.equite.equite_totale);
  // Sans refinancement, la situation stabilisée se lit à la fin de la capture (mois 18 ici).
  assert.equal(C.stabilise.mois, 18);
  proche(C.equite.equite_au_refinancement, C.equite.valeur_au_refinancement - C.mensuel.solde_dette[18]);
  assert.ok(C.mensuel.capital[0] > 0);
});

test('refinancement déficitaire : injection de capital, pas de plantage', () => {
  const s = sc('A');
  s.etapes[0].rpv_prix = 1.2;
  const D = simulerScenario(s, PRIX, ctx);
  assert.ok(D.refinancement.encaisse_liberee < 0);
  assert.ok(D.mensuel.flux_equite[18] < 0);
  assert.ok(toutFini(D));
});

test('base « coût d’acquisition » : la valeur retenue est le coût total du projet', () => {
  const s = sc('A');
  s.etapes[1].base_rpv = 'cout_acquisition';
  const E = simulerScenario(s, PRIX, ctx);
  assert.equal(E.refinancement.valeur, ctx.projet.cout_total);
  assert.equal(E.refinancement.base_rpv, 'cout_acquisition');
});

test('renouvellement à un taux plus élevé : le service de dette augmente', () => {
  const s = sc('A');
  s.etapes[1].taux_renouvellement = 0.0625;
  const F = simulerScenario(s, PRIX, ctx);
  assert.ok(F.annuel[7].service_dette > F.annuel[2].service_dette * 1.1);
  proche(A.annuel[7].service_dette, A.annuel[2].service_dette, 1e-5);
});

test('travaux après le refinancement : entièrement payés par l’équité', () => {
  const p = preparer((() => { const d = chargerDemo(); d.acquisition.travaux = [{ nom: 'Toiture', montant: 100_000, mois: 30 }]; return d; })(), chargerRegles());
  const rv = analyserRevenus(p.a, p.r);
  const c2 = { a: p.a, r: p.r, rev: rv, calendrier: calendrierLoyers(rv, p.a, p.r), projet: compteProjet(PRIX, rv, p.a, p.r) };
  const G = simulerScenario(copie(p.a.scenarios[0]), PRIX, c2);
  proche(G.equite.apports_apres_cloture, 100_000 + c2.projet.frais_negociation);
  assert.equal(G.cloture.prets[0].pret_brut, 0.75 * PRIX);
});

test('aucune valeur non finie', () => {
  assert.ok(toutFini(A) && toutFini(B) && toutFini(C));
});

test('la simulation ne modifie pas le scénario reçu', () => {
  const s = sc('A');
  const avant = JSON.stringify(s);
  simulerScenario(s, PRIX, ctx);
  assert.equal(JSON.stringify(s), avant);
});
