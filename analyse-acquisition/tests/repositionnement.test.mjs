// Révision 2 : approches de repositionnement, indexation par catégorie, RNN à deux conventions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { preparer } from '../moteur/intrants.mjs';
import { analyserRevenus, calendrierLoyers } from '../moteur/revenus.mjs';
import { planRepositionnement } from '../moteur/repositionnement.mjs';
import { compteProjet } from '../moteur/projet.mjs';
import { niveauxCapture, exploitation, rnnValeur } from '../moteur/exploitation.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { chargerRegles, chargerDemo, copie, toutFini } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);
function monter(modifier) {
  const d = copie(demo);
  if (modifier) modifier(d);
  const { a, r } = preparer(d, regles);
  const rev = analyserRevenus(a, r);
  const plan = planRepositionnement(rev, a, r);
  return { a, r, rev, plan, cal: calendrierLoyers(rev, a, r, plan), d };
}
// Démo : 6 × 3½ à 900 $ (marché 1 100), 5 × 4½ à 1 100 $ (marché 1 400), 1 × 4½ vacant. Capture de 50 % de l'écart.

test('gré à gré : hausse, compensation de 24 mois et thermopompes sur tout le parc', () => {
  const { plan, rev } = monter();
  assert.equal(plan.approche, 'gre_a_gre');
  assert.equal(plan.logements_vises, 11);
  proche(plan.hausse_mensuelle, 0.5 * (6 * 200 + 5 * 300));
  proche(plan.cout.compensation, 24 * 1_350);
  assert.equal(plan.cout.thermopompes, 12 * 3_500);
  proche(plan.cout.total, 24 * 1_350 + 42_000);
  assert.deepEqual(plan.sorties, [{ mois: 0, montant: 42_000, nature: 'thermopompes' }]);
  proche(plan.cout.au_rythme, 24 * 1_350);
  // Logements loués à mi-chemin du marché, logement vacant reloué au plein marché.
  proche(plan.loyers_cible_annuel, (10_900 + 1_350 + 1_400) * 12);
  assert.ok(plan.loyers_cible_annuel > rev.loyers_cible_annuel);
});

test('gré à gré : la hausse démarre à la clôture, sans attendre les échéances', () => {
  const { cal, plan } = monter();
  // Mois 1 : 11 logements loués à 1/24 de leur hausse, logement vacant à 0.
  proche(cal[0], 10_900 + 1_350 / 24);
  proche(cal[3] - cal[2], 1_350 / 24);
  // Mois 24 et suivants : tous à la cible (vacant reloué à sa cible).
  proche(cal[23], plan.loyers_cible_annuel / 12);
  proche(cal[119], cal[23]);
});

test('taux d’acceptation : la hausse et la compensation suivent, pas les thermopompes', () => {
  const { plan } = monter((d) => { d.repositionnement.taux_acceptation = 0.7; });
  proche(plan.hausse_mensuelle, 0.7 * 1_350);
  proche(plan.cout.compensation, 24 * 0.7 * 1_350);
  assert.equal(plan.cout.thermopompes, 42_000);
});

test('thermopompes : logements visés seulement, ou aucune', () => {
  assert.equal(monter((d) => { d.repositionnement.thermopompes = 'visees'; }).plan.cout.thermopompes, 11 * 3_500);
  assert.equal(monter((d) => { d.repositionnement.thermopompes = 'aucune'; }).plan.cout.thermopompes, 0);
});

test('logements visés : loués sous 95 % du marché', () => {
  const { plan } = monter((d) => { d.unites[0].loyer = 1_060; d.unites[1].loyer = 1_040; });
  // 1 060 ÷ 1 100 = 96 % : non visé. 1 040 ÷ 1 100 = 94,5 % : visé.
  assert.equal(plan.unites[0].visee, false);
  assert.equal(plan.unites[1].visee, true);
  assert.equal(plan.logements_vises, 10);
});

test('rachats de bail : 36 mois de hausse, blocage jusqu’à l’échéance', () => {
  const { plan, cal } = monter((d) => { d.repositionnement = { approche: 'rachat_bail' }; d.hypotheses.capture_ecart = 0.5; d.hypotheses.horizon_capture_mois = 24; });
  proche(plan.cout.compensation, 36 * 1_350);
  assert.equal(plan.cout.thermopompes, 0);
  // Unités 1 à 8 : bail jusqu'au 30 juin 2027, donc aucune hausse avant le mois 5. Unités 9 à 11 : rampe dès le mois 1.
  proche(cal[0], 10_900 + 3 * 150 / 24);
  proche(cal[4] - cal[3], (6 * 100 + 2 * 150) * 5 / 24 + 3 * 150 / 24);
});

test('reprise et rénovation : logements les plus bas repris, vides deux mois, puis au marché', () => {
  const { plan, cal } = monter((d) => { d.repositionnement = { approche: 'reprise_renovation' }; d.hypotheses.capture_ecart = 0.5; d.hypotheses.horizon_capture_mois = 18; });
  // 11 logements visés × 50 % = 5,5 → 6 repris : les six 3½ à 900 $, dont le bail échoit au mois 4.
  assert.equal(plan.logements_repris, 6);
  assert.deepEqual(plan.unites.filter((u) => u.repris).map((u) => u.id), ['1', '2', '3', '4', '5', '6']);
  assert.equal(plan.cout.indemnites, 6 * 8_000);
  assert.equal(plan.cout.renovations, 6 * 12_000);
  assert.equal(plan.cout.total, 120_000);
  assert.equal(plan.sorties.reduce((s, x) => s + x.montant, 0), 120_000);
  assert.ok(plan.sorties.every((x) => x.mois === 5));
  // Mois 5 et 6 : les six logements repris sont vides. Mois 7 : au marché.
  proche(cal[3], 10_900 + 1_400); // mois 4 : rien de repris encore; le logement vacant est reloué au marché depuis le mois 3
  proche(cal[4], 5 * 1_100 + 1_400);
  proche(cal[6], 6 * 1_100 + 5 * 1_100 + 1_400);
});

test('reprise sans échéances : logements répartis sur l’horizon', () => {
  const { plan } = monter((d) => { d.repositionnement = { approche: 'reprise_renovation' }; d.unites.forEach((u) => { delete u.echeance; }); d.hypotheses.capture_ecart = 0.5; d.hypotheses.horizon_capture_mois = 18; });
  const mois = plan.unites.filter((u) => u.repris).map((u) => u.mois_debut);
  assert.equal(mois.length, 6);
  assert.ok(mois.every((m) => m >= 1 && m <= 18));
  assert.ok(new Set(mois).size > 1);
});

test('aucun repositionnement : loyers en place, coût nul', () => {
  const { plan, cal } = monter((d) => { d.repositionnement = { approche: 'aucun' }; delete d.hypotheses.capture_ecart; delete d.hypotheses.horizon_capture_mois; });
  assert.equal(plan.cout.total, 0);
  assert.equal(plan.hausse_mensuelle, 0);
  proche(cal[0], 10_900);
  proche(cal[5], 10_900 + 1_400); // le logement vacant est reloué au marché après le délai de location
});

test('acceptation nulle : aucune hausse, résultats finis', () => {
  const d = copie(demo);
  d.repositionnement.taux_acceptation = 0;
  const res = analyser(d, regles);
  assert.ok(toutFini(res));
  proche(res.repositionnement.hausse_mensuelle, 0);
  proche(res.repositionnement.cout.compensation, 0);
});

test('compte de projet : le programme remplace les frais de négociation', () => {
  const { a, r, rev, plan } = monter();
  const p = compteProjet(2_100_000, rev, a, r, plan);
  proche(p.repositionnement, plan.cout.total);
  proche(p.cout_total, 2_100_000 + p.frais_transaction + p.mutation.droits + p.courtage + 60_000 + plan.cout.total);
});

test('indexation par catégorie', () => {
  const res = analyser(demo, regles);
  const b = res.scenarios[0];
  // Mois 30 : calendrier stabilisé, loyers indexés deux fois de 2,5 %.
  proche(b.mensuel.loyers[29], (res.repositionnement.loyers_cible_annuel / 12) * 1.025 ** 2);
  const d = copie(demo);
  d.regles = { projection: { indexation_loyers: 0, inflation_depenses_reelles: 0.05, indexation_baremes: 0 } };
  const p = analyser(d, regles).scenarios[0];
  proche(p.mensuel.loyers[29], res.repositionnement.loyers_cible_annuel / 12);
  // Dépenses fixes du mois 30 : réelles (31 000) indexées deux fois de 5 %, barèmes (15 480) non indexés.
  const fixes = (31_000 * 1.05 ** 2 + 15_480) / 12;
  proche(p.mensuel.depenses[29] - 0.06 * p.mensuel.rbe[29], fixes, 1e-6);
});

test('RNN à deux conventions : fonds de remplacement inclus ou non', () => {
  const { a, r, rev } = monter();
  const e = exploitation(134_400, a, r);
  proche(e.rnn_hors_fonds, e.rne + 2_280);
  assert.equal(rnnValeur(e, r), e.rne);
  const hors = monter((d) => { d.regles = { rnn: { fonds_remplacement_inclus: false } }; });
  const e2 = exploitation(134_400, hors.a, hors.r);
  proche(rnnValeur(e2, hors.r), e.rne + 2_280);
  proche(niveauxCapture(hors.rev, hors.a, hors.r)[0].valeur, (e.rne + 2_280) / 0.045);
  proche(niveauxCapture(rev, a, r)[0].valeur, e.rne / 0.045);
  // Le prêt, lui, reste calculé sur le RNN après fonds de remplacement.
  const avecFonds = analyser(demo, regles).scenarios[2].cloture.prets[0];
  const sansFonds = analyser(hors.d, regles).scenarios[2].cloture.prets[0];
  proche(avecFonds.plafond_rcd, sansFonds.plafond_rcd);
});
