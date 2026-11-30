import test from 'node:test';
import assert from 'node:assert/strict';
import { analyser } from '../moteur/analyser.mjs';
import { chargerRegles, chargerDemo, copie, toutFini, sans } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const res = analyser(demo, regles);
const base = res.scenarios.find((s) => s.id === res.id_scenario_base);
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);
const avecPrix = (prix) => { const d = copie(demo); d.acquisition.prix_vise = prix; return analyser(d, regles); };

test('structure des résultats', () => {
  assert.equal(res.version, 1);
  assert.equal(res.prix_analyse, 2_100_000);
  assert.equal(res.scenarios.length, 3);
  assert.equal(res.id_scenario_base, 'A');
  assert.equal(res.immeuble.logements, 12);
  assert.equal(res.projet.prix, 2_100_000);
  assert.equal(res.niveaux.length, 7);
  assert.ok(toutFini(res));
  for (const s of res.scenarios) {
    assert.ok(s.rendement && s.stress.length === 6 && s.score && typeof s.reserve_stress === 'number');
  }
});

test('le prix analysé est le prix demandé quand aucun prix n’est visé', () => {
  const nu = analyser(sans(demo, ['acquisition.prix_vise']), regles);
  assert.equal(nu.prix_analyse, 2_300_000);
});

test('score : huit critères bornés, total sur le maximum des pondérations', () => {
  const s = base.score;
  assert.equal(s.criteres.length, 8);
  // Les pondérations du Cruncher de juillet 2026 totalisent 110, pas 100.
  assert.equal(s.max_total, 110);
  assert.equal(s.criteres.reduce((t, c) => t + c.max, 0), s.max_total);
  proche(s.total, s.criteres.reduce((t, c) => t + c.points, 0), 1e-9);
  s.criteres.forEach((c) => assert.ok(c.points >= 0 && c.points <= c.max, c.code));
  assert.ok(['ACHAT FORT', 'SOLIDE', 'MARGINAL', 'FAIBLE', 'PASSER'].includes(s.verdict));
});

test('score : formules de l’annexe', () => {
  const c = Object.fromEntries(base.score.criteres.map((x) => [x.code, x.points]));
  const borne = (x, max) => Math.max(0, Math.min(max, x));
  proche(c.prix, borne(12.5 + (res.indicateurs.tga_acquisition - 0.0425) / 0.0425 * 100, 25), 1e-9);
  // Potentiel : (183 600 − 134 400) ÷ 134 400 × 160 plafonné à 13, plus 8 baux échéant sur 12 × 7.
  proche(c.potentiel, 13 + 8 / 12 * 7, 1e-9);
  proche(c.rcd, borne((base.stabilise.rcd - 0.85) / 0.5 * 15, 15), 1e-9);
  proche(c.levier, borne((base.stabilise.pret_brut / 2_100_000 - 0.55) / 0.3 * 10, 10), 1e-9);
  proche(c.flux, borne((base.stabilise.flux_par_porte_mois + 40) / 140 * 10, 10), 1e-9);
  proche(c.stress, borne((base.stress[5].rcd - 0.7) / 0.4 * 10, 10), 1e-9);
  proche(c.rendement, base.rendement.tri === null ? 0 : borne((base.rendement.tri - 0.06) / 0.16 * 10, 10), 1e-9);
});

test('garde-fou : un RCD sous 1,00 plafonne le verdict et interdit le favorable', () => {
  const d = copie(demo);
  d.regles = { financement: { programmes: { aph_50: { rcd_min: 0.80 } } } };
  const tendu = analyser(d, regles);
  const b = tendu.scenarios[0];
  assert.ok(b.stabilise.rcd < 1);
  assert.ok(['MARGINAL', 'FAIBLE', 'PASSER'].includes(b.score.verdict));
  assert.equal(tendu.garde_fou.favorable_interdit, true);
  assert.ok(tendu.garde_fou.raison.length > 0);
  assert.ok(tendu.signaux.some((x) => x.code === 'rcd_refinancement_sous_1' && x.gravite === 'critique'));
});

test('garde-fou : un score élevé est ramené à MARGINAL et le dit', () => {
  const d = copie(demo);
  d.regles = { financement: { programmes: { aph_50: { rcd_min: 0.80 } } }, score: { seuils_verdict: [1, 1, 1, 1] } };
  const s = analyser(d, regles).scenarios[0].score;
  assert.equal(s.verdict, 'MARGINAL');
  assert.equal(s.plafonne, true);
  assert.ok(s.raison_plafond.includes('RCD'));
});

test('sans garde-fou : pas de plafonnement', () => {
  assert.equal(base.score.plafonne, false);
  assert.equal(res.garde_fou.favorable_interdit, base.stabilise.rcd < 1);
});

test('échelle de prix : neuf paliers plus le prix visé, du plus élevé au plus bas', () => {
  const e = res.echelle_prix;
  assert.equal(e.length, 10);
  assert.equal(e[0].prix, 2_300_000);
  proche(e.at(-1).prix, 2_300_000 * 0.8, 1);
  assert.equal(e.filter((p) => p.est_prix_vise).length, 1);
  assert.equal(e.find((p) => p.est_prix_vise).prix, 2_100_000);
  for (let k = 1; k < e.length; k++) assert.ok(e[k].prix < e[k - 1].prix);
  assert.ok(e.at(-1).valeur_creee > e[0].valeur_creee);
  assert.ok(e.at(-1).mise_de_fonds < e[0].mise_de_fonds);
  proche(e[0].pct_du_demande, 1, 1e-12);
});

test('échelle de prix : la ligne du prix visé reprend les chiffres du scénario de base', () => {
  const l = res.echelle_prix.find((p) => p.est_prix_vise);
  proche(l.valeur_creee, base.equite.valeur_creee, 1e-6);
  proche(l.argent_qui_reste, base.equite.argent_qui_reste, 1e-6);
  proche(l.rcd_refinancement, base.stabilise.rcd, 1e-12);
  assert.equal(l.tri, base.rendement.tri);
});

test('repères : quatre repères, le prix maximum respecte le seuil', () => {
  assert.deepEqual(res.reperes.map((x) => x.code), ['valeur_creee', 'rcd_refinancement', 'tri', 'multiple']);
  const vc = res.reperes[0];
  if (vc.prix_max !== null && !vc.sans_limite) {
    assert.ok(avecPrix(vc.prix_max).scenarios[0].equite.valeur_creee >= 0);
    assert.ok(avecPrix(vc.prix_max + 2_000).scenarios[0].equite.valeur_creee < 0);
  }
  const t = res.reperes[2];
  if (t.prix_max !== null && !t.sans_limite) {
    assert.ok(avecPrix(t.prix_max).scenarios[0].rendement.tri >= 0.15);
    assert.ok(avecPrix(t.prix_max + 2_000).scenarios[0].rendement.tri < 0.15);
  }
  assert.ok(res.reperes.some((x) => x.prix_max !== null && !x.sans_limite), 'au moins un repère a un prix maximum borné');
  for (const x of res.reperes) assert.equal(typeof x.respecte_au_prix_analyse, 'boolean');
});

test('prix cible par triangulation', () => {
  const p = res.prix_cible;
  proche(p.par_tga, 76_065.92 / 0.045, 0.01);
  assert.ok(p.fourchette[0] <= p.fourchette[1]);
  assert.equal(p.fourchette[0] % 10_000, 0);
  assert.equal(p.fourchette[1] % 10_000, 0);
  const max = Math.max(p.par_tga, p.par_tri ?? 0);
  proche(p.retrait, max * 1.07, 1e-6);
  if (p.par_tri !== null) {
    assert.ok(avecPrix(p.par_tri).scenarios[0].rendement.tri >= 0.15);
  }
});

test('prix cible absent quand aucune cible n’est donnée', () => {
  const nu = analyser(sans(demo, ['hypotheses.tga_vise', 'hypotheses.tri_vise']), regles);
  assert.equal(nu.prix_cible, null);
});

test('signaux de la démo', () => {
  for (const code of ['echeances_manquantes', 'anciennete_manquante', 'unites_vacantes', 'regle_24_mois', 'portage_negatif']) {
    assert.ok(res.signaux.some((x) => x.code === code), code);
  }
  for (const s of res.signaux) {
    assert.ok(['critique', 'eleve', 'moyen', 'info'].includes(s.gravite));
    assert.ok(s.message.length > 10 && s.action.length > 10, s.code);
  }
  const ordre = { critique: 0, eleve: 1, moyen: 2, info: 3 };
  for (let k = 1; k < res.signaux.length; k++) assert.ok(ordre[res.signaux[k].gravite] >= ordre[res.signaux[k - 1].gravite]);
  const r24 = res.signaux.find((x) => x.code === 'regle_24_mois');
  assert.ok(r24.valeur < 0, 'la base « coût d’acquisition » réduit l’encaisse libérée dans la démo');
});

test('données facultatives absentes : le moteur calcule quand même', () => {
  const nu = analyser(sans(demo, ['immeuble.evaluation_municipale', 'acquisition.prix_vise', 'hypotheses.tga_vise',
    'hypotheses.tri_vise', 'partenaires', 'commentaire', 'donnees_manquantes', 'regles', 'revenus_accessoires']), regles);
  assert.equal(nu.prix_cible, null);
  assert.ok(nu.signaux.some((x) => x.code === 'evaluation_manquante'));
  assert.equal(nu.scenarios[0].partenaires, null);
  assert.ok(toutFini(nu));
});

test('dépense manquante : un signal par poste', () => {
  const d = copie(demo);
  d.depenses.energie = { valeur: null, etat: 'manquant' };
  delete d.depenses.assurance;
  const s = analyser(d, regles).signaux.filter((x) => x.code === 'depense_manquante');
  assert.equal(s.length, 2);
});

test('refinancement déficitaire signalé', () => {
  const d = copie(demo);
  d.scenarios[0].etapes[0].rpv_prix = 1.2;
  const x = analyser(d, regles);
  assert.ok(x.signaux.some((s) => s.code === 'refinancement_deficitaire' && s.gravite === 'critique'));
  assert.ok(toutFini(x));
});

test('prix au-dessus de l’évaluation municipale', () => {
  const d = copie(demo);
  d.acquisition.prix_vise = 2_300_000;
  assert.ok(analyser(d, regles).signaux.some((s) => s.code === 'prix_au_dessus_evaluation'));
  assert.ok(!res.signaux.some((s) => s.code === 'prix_au_dessus_evaluation'));
});

test('analyse invalide : erreur lisible', () => {
  assert.throws(() => analyser({ ...demo, unites: [] }, regles), /Aucune unité au rôle des loyers/);
});

test('déterminisme et intrants intacts', () => {
  const avant = JSON.stringify(demo);
  assert.deepEqual(analyser(demo, regles), analyser(demo, regles));
  assert.equal(JSON.stringify(demo), avant);
});

test('immeuble sans potentiel et sans financement utile : aucun plantage', () => {
  const d = copie(demo);
  d.unites.forEach((u) => { u.loyer = u.type === '3½' ? 1_100 : 1_400; });
  d.acquisition.travaux = [];
  assert.ok(toutFini(analyser(d, regles)));
});
