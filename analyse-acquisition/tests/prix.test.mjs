// Révision 2 : le prix comme résultat — paliers, échelle, sensibilité, tableau croisé, test d'acceptation, signaux.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prixResiduel, verdictPrix } from '../moteur/prix.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { chargerRegles, chargerDemo, copie, toutFini } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);
const avec = (f) => { const d = copie(demo); f(d); return d; };
const sansPrix = avec((d) => { delete d.acquisition.prix_demande; delete d.acquisition.prix_vise; });
const res = analyser(demo, regles);
const palier = (r, code) => r.prix.paliers.find((p) => p.code === code);
const base = (r) => r.scenarios.find((s) => s.id === r.id_scenario_base);

test('règle des paliers : formule du classeur de référence', () => {
  proche(prixResiduel(759_761, 0.0525, 0.0150, 140_000), 11_115_718, 1);
  proche(prixResiduel(759_761, 0.0525, 0.0200, 140_000), 10_339_461, 1.5);
  proche(prixResiduel(759_761, 0.0525, 0.0125, 140_000), 11_548_630, 1);
  assert.equal(prixResiduel(10_000, 0.05, 0.015, 500_000), 0);
});

test('trois paliers, du plus bas au plus haut : ouverture, cible, plafond', () => {
  const p = res.prix;
  assert.deepEqual(p.paliers.map((x) => x.code), ['ouverture', 'cible', 'plafond']);
  assert.deepEqual(p.paliers.map((x) => x.ecart_pdb), [200, 150, 125]);
  assert.ok(p.paliers[0].prix < p.paliers[1].prix && p.paliers[1].prix < p.paliers[2].prix);
  proche(p.tga_sortie, 0.045);
  // Coûts retirés du prix : programme de repositionnement et travaux majeurs.
  proche(p.cout_repositionnement, res.repositionnement.cout.total);
  assert.equal(p.travaux, 60_000);
  proche(palier(res, 'cible').prix, p.rnn_stabilise / (0.045 + 0.015) - p.cout_repositionnement - 60_000);
  proche(palier(res, 'cible').par_porte, palier(res, 'cible').prix / 12);
  proche(palier(res, 'cible').tga_acquisition, res.niveaux[0].rnn_valeur / palier(res, 'cible').prix, 1e-12);
});

test('rendement sur coût : au palier, il dépasse le TGA de sortie de l’écart exigé', () => {
  for (const p of res.prix.paliers) proche(p.rendement_sur_cout, 0.045 + p.ecart_pdb / 10_000, 1e-9);
});

test('verdict d’un prix selon son écart', () => {
  const ec = { ouverture: 200, cible: 150, plafond: 125 };
  assert.equal(verdictPrix(200, ec), 'défendable');
  assert.equal(verdictPrix(150, ec), 'défendable');
  assert.equal(verdictPrix(149, ec), 'limite');
  assert.equal(verdictPrix(125, ec), 'limite');
  assert.equal(verdictPrix(124, ec), 'trop cher');
  assert.equal(verdictPrix(-30, ec), 'trop cher');
});

test('chaque palier est passé dans le moteur complet', () => {
  for (const p of res.prix.paliers) {
    const f = p.financier;
    for (const k of ['mise_de_fonds', 'equite_totale', 'rcd_reel', 'valeur_creee', 'argent_qui_reste']) assert.ok(Number.isFinite(f[k]), k);
    assert.equal(typeof p.reperes_respectes.rcd, 'boolean');
    assert.equal(typeof p.reperes_respectes.tri, 'boolean');
  }
  assert.ok(palier(res, 'ouverture').financier.mise_de_fonds < palier(res, 'plafond').financier.mise_de_fonds);
});

test('prix analysé : visé, sinon demandé, sinon proposé', () => {
  assert.equal(res.prix_analyse, 2_100_000);
  assert.equal(res.prix.origine_prix_analyse, 'vise');
  const d = analyser(avec((x) => { delete x.acquisition.prix_vise; }), regles);
  assert.equal(d.prix_analyse, 2_300_000);
  assert.equal(d.prix.origine_prix_analyse, 'demande');
  const n = analyser(sansPrix, regles);
  proche(n.prix_analyse, Math.round(palier(n, 'cible').prix));
  assert.equal(n.prix.origine_prix_analyse, 'propose');
});

test('aucun prix au dossier : tout se calcule', () => {
  const n = analyser(sansPrix, regles);
  assert.ok(toutFini(n));
  assert.equal(n.scenarios.length, 3);
  assert.ok(n.echelle_prix.length >= 12);
  assert.ok(!n.echelle_prix.some((l) => l.etiquette === 'demandé' || l.etiquette === 'visé'));
  assert.ok(!n.signaux.some((s) => s.code === 'prix_au_dessus_evaluation' && !Number.isFinite(s.valeur)));
});

test('prix résiduel nul : signal critique, erreur lisible sans prix', () => {
  const cher = (d) => { d.acquisition.travaux = [{ nom: 'Tout refaire', montant: 5_000_000, mois: 3 }]; };
  const r = analyser(avec(cher), regles);
  assert.ok(r.prix.paliers.every((p) => p.prix === 0));
  assert.ok(r.signaux.some((s) => s.code === 'prix_residuel_negatif' && s.gravite === 'critique'));
  assert.ok(toutFini(r));
  assert.throws(() => analyser(avec((d) => { cher(d); delete d.acquisition.prix_demande; delete d.acquisition.prix_vise; }), regles), /Aucun prix ne peut être proposé/);
});

test('échelle de prix : ancrée sur les paliers, verdicts cohérents', () => {
  const e = res.echelle_prix;
  for (const et of ['ouverture', 'cible', 'plafond', 'demandé', 'visé']) assert.equal(e.filter((l) => l.etiquette === et).length, 1, et);
  for (let k = 1; k < e.length; k++) {
    assert.ok(e[k].prix < e[k - 1].prix);
    assert.ok(e[k].ecart_pdb > e[k - 1].ecart_pdb);
  }
  assert.equal(e.find((l) => l.etiquette === 'ouverture').verdict, 'défendable');
  assert.equal(e.find((l) => l.etiquette === 'cible').verdict, 'défendable');
  assert.equal(e.find((l) => l.etiquette === 'plafond').verdict, 'limite');
  const n = analyser(sansPrix, regles).echelle_prix;
  assert.equal(n[0].verdict, 'trop cher');
  proche(n[0].prix, Math.round(palier(analyser(sansPrix, regles), 'plafond').prix * 1.10), 1);
  assert.equal(n.at(-1).verdict, 'défendable');
  const v = e.find((l) => l.etiquette === 'visé');
  proche(v.valeur_creee, base(res).equite.valeur_creee);
  assert.equal(v.tri, base(res).rendement.tri);
});

test('sensibilité du prix cible : quatre chocs, tous à la baisse', () => {
  const s = res.prix.sensibilite;
  assert.deepEqual(s.map((x) => x.code), ['energie', 'loyer_marche', 'repositionnement', 'tga_sortie']);
  for (const x of s) { assert.ok(x.ecart < 0, x.code); proche(x.prix_cible - palier(res, 'cible').prix, x.ecart); }
  // +100 $ par porte d'énergie : le RNN baisse de 1 200 $.
  proche(s[0].ecart, -1_200 / 0.06);
  // +2 000 $ par logement visé : dollar pour dollar.
  proche(s[2].ecart, -2_000 * res.repositionnement.logements_vises);
  proche(s[3].prix_cible, res.prix.rnn_stabilise / (0.0475 + 0.015) - res.prix.cout_repositionnement - 60_000);
});

test('tableau croisé : TGA de 3,50 % à 5,50 % par 0,25 %, RNN par niveau de loyers', () => {
  const t = res.tableau_croise;
  assert.equal(t.tga.length, 9);
  proche(t.tga[0], 0.035); proche(t.tga[8], 0.055); proche(t.tga[1] - t.tga[0], 0.0025, 1e-12);
  // Cinq niveaux fixes, plus la cible du dossier (50 % de l'écart des logements loués et le logement vacant reloué au marché).
  assert.deepEqual(t.colonnes.filter((c) => !c.cible).map((c) => c.capture_ecart), [0, 0.5, 0.75, 0.9, 1]);
  assert.equal(t.colonnes.length, 6);
  assert.equal(t.colonnes[0].etiquette, 'En place');
  proche(t.colonnes[0].rnn, res.niveaux[0].rnn_valeur);
  proche(t.colonnes[0].pct_marche, res.revenus.pct_en_place);
  proche(t.colonnes[5].pct_marche, 1);
  proche(t.colonnes.find((c) => c.cible).pct_marche, res.hypotheses.capture_cible);
  proche(t.colonnes.find((c) => c.cible).rnn, res.prix.rnn_stabilise);
  proche(t.valeurs[4][0], res.niveaux[0].rnn_valeur / 0.045);
  proche(t.valeurs[4][5], t.colonnes[5].rnn / 0.045);
  for (const ligne of t.prise_de_valeur) assert.equal(ligne[0], 0);
  proche(t.prise_de_valeur[4][5], (t.colonnes[5].rnn - t.colonnes[0].rnn) / 0.045);
  assert.equal(t.indice_tga_retenu, 4);
  // Une cible hors grille ajoute sa colonne.
  // Sans logement vacant, une cible sur la grille ne crée pas de colonne de plus.
  const c = analyser(avec((d) => { d.unites[11].loyer = 1_100; d.hypotheses.capture_ecart = 0.75; }), regles).tableau_croise;
  assert.deepEqual(c.colonnes.map((x) => x.capture_ecart), [0, 0.5, 0.75, 0.9, 1]);
  assert.equal(c.colonnes[2].cible, true);
});

test('test d’acceptation à 70 %, 85 % et 100 %', () => {
  const t = res.test_acceptation;
  assert.deepEqual(t.map((x) => x.taux), [0.7, 0.85, 1]);
  assert.ok(t[0].rnn_stabilise < t[1].rnn_stabilise && t[1].rnn_stabilise < t[2].rnn_stabilise);
  assert.ok(t[0].prix_cible < t[2].prix_cible);
  proche(t[2].prix_cible, palier(res, 'cible').prix);
  proche(t[2].rcd_reel, base(res).stabilise.rcd, 1e-9);
  assert.equal(analyser(avec((d) => { d.repositionnement = { approche: 'aucun' }; delete d.hypotheses.capture_ecart; delete d.hypotheses.horizon_capture_mois; }), regles).test_acceptation, null);
});

test('les taux d’intérêt ne déplacent pas les paliers, mais baissent le prix de contrôle', () => {
  const cher = analyser(avec((d) => { d.regles = { financement: { programmes: { aph_50: { taux_reel: 0.06, taux_test: 0.055 } } } }; }), regles);
  for (const c of ['ouverture', 'cible', 'plafond']) proche(palier(cher, c).prix, palier(res, c).prix);
  assert.ok(res.prix.prix_controle_tri !== null);
  assert.ok(cher.prix.prix_controle_tri === null || cher.prix.prix_controle_tri < res.prix.prix_controle_tri);
  assert.equal(res.prix.tri_vise, 0.15);
});

test('nouveaux signaux, chacun avec « qui tranche »', () => {
  for (const s of res.signaux) assert.ok(typeof s.qui_tranche === 'string' && s.qui_tranche.length > 2, s.code);
  const codes = (r) => r.signaux.map((s) => s.code);
  assert.ok(codes(res).includes('entente_a_valider'));
  assert.ok(codes(res).includes('acceptation_incertaine'));
  // Gré à gré : les échéances manquantes ne sont plus critiques.
  assert.equal(res.signaux.find((s) => s.code === 'echeances_manquantes').gravite, 'moyen');
  const rachat = analyser(avec((d) => { d.repositionnement = { approche: 'rachat_bail' }; }), regles);
  assert.equal(rachat.signaux.find((s) => s.code === 'echeances_manquantes').gravite, 'critique');
  assert.ok(!codes(rachat).includes('entente_a_valider'));
  // Manque à financer.
  const pauvre = analyser(avec((d) => { d.acquisition.equite_disponible = 100_000; }), regles);
  const m = pauvre.signaux.find((s) => s.code === 'manque_a_financer');
  proche(m.valeur, base(pauvre).equite.equite_totale + Math.max(0, base(pauvre).equite.reserve_suggeree) - 100_000);
  assert.ok(!codes(analyser(avec((d) => { d.acquisition.equite_disponible = 50_000_000; }), regles)).includes('manque_a_financer'));
  // Ratio de dépenses sous le plancher du souscripteur.
  const maigre = analyser(avec((d) => { d.depenses.taxes_municipales = 2_000; d.depenses.assurance = 1_000; }), regles);
  assert.ok(base(maigre).stabilise.ratio_depenses < 0.35);
  const pl = maigre.signaux.find((s) => s.code === 'ratio_depenses_sous_plancher');
  assert.equal(pl.gravite, 'moyen');
  assert.ok(pl.valeur < 0, 'le prêt au plancher est plus petit');
});

test('signaux de dette : clôture tendue, remboursement anticipé', () => {
  const d = avec((x) => {
    x.scenarios = [{ id: 'H', nom: 'Assumé', base: true, etapes: [
      { type: 'pret_assume', solde: 1_400_000, taux: 0.05, paiement_mensuel: 9_000, echeance: '2030-03-01' },
      { type: 'refinancement', mois: 24, programme: 'aph_50', penalite: 15_000 }] }];
  });
  const r = analyser(d, regles);
  assert.ok(base(r).cloture.rcd < 1.10);
  assert.ok(r.signaux.some((s) => s.code === 'dette_cloture_tendue' && s.gravite === 'eleve'));
  assert.ok(r.signaux.some((s) => s.code === 'remboursement_anticipe' && s.gravite === 'eleve'));
});

test('prix de contrôle plus bas que le prix cible : signalé', () => {
  const r = analyser(avec((d) => { d.hypotheses.tri_vise = 0.40; }), regles);
  if (r.prix.prix_controle_tri !== null) assert.ok(r.prix.prix_controle_tri < palier(r, 'cible').prix);
  assert.ok(r.signaux.some((s) => s.code === 'prix_controle_plus_bas'));
});

test('résultats : version 2, défauts utilisés, déterminisme', () => {
  assert.equal(res.version, 2);
  assert.ok(Array.isArray(res.defauts));
  assert.ok(!('prix_cible' in res));
  assert.deepEqual(analyser(demo, regles), analyser(demo, regles));
  assert.ok(toutFini(res));
});
