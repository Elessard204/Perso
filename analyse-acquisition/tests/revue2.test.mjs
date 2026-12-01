// Tests issus de l'essai à blanc et de la revue de la révision 2 : chaque test reproduit un défaut relevé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { verdictPrix } from '../moteur/prix.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { planCahier } from '../outils/plan-cahier.mjs';
import { RACINE, chargerRegles, chargerDemo, copie } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const avec = (f) => { const d = copie(demo); f(d); return d; };
const sansPrix = (f) => avec((d) => { delete d.acquisition.prix_demande; delete d.acquisition.prix_vise; if (f) f(d); });

test('le verdict d’un palier ne bascule pas à cause de l’arrondi du prix au dollar', () => {
  const ec = { ouverture: 200, cible: 150, plafond: 125 };
  assert.equal(verdictPrix(149.9997, ec), 'défendable');
  assert.equal(verdictPrix(124.9996, ec), 'limite');
  assert.equal(verdictPrix(149.98, ec), 'limite');
  // Sur plusieurs dossiers, la ligne de chaque palier porte toujours le verdict de son palier.
  for (const m of [() => {}, (d) => { d.immeuble.marche = 'secondaire'; delete d.hypotheses.tga_evaluation; },
    (d) => { d.unites.forEach((u, i) => { if (u.loyer > 0) u.loyer += 7 * i + 3; }); }, (d) => { d.acquisition.travaux[0].montant = 85_001; }]) {
    const e = analyser(sansPrix(m), regles).echelle_prix;
    assert.equal(e.find((l) => l.etiquette === 'ouverture').verdict, 'défendable');
    assert.equal(e.find((l) => l.etiquette === 'cible' || l.etiquette_secondaire === 'cible').verdict, 'défendable');
    assert.equal(e.find((l) => l.etiquette === 'plafond').verdict, 'limite');
  }
});

test('refinancement avant la fin de la capture : signalé', () => {
  const r = analyser(avec((d) => { d.scenarios[0].etapes[1].mois = 18; }), regles);
  const s = r.signaux.find((x) => x.code === 'refinancement_avant_capture');
  assert.ok(s && s.gravite === 'moyen');
  assert.ok(!analyser(demo, regles).signaux.some((x) => x.code === 'refinancement_avant_capture'));
});

test('prix cible sous la valeur en place : signalé', () => {
  const r = analyser(demo, regles);
  const cible = r.prix.paliers.find((p) => p.code === 'cible').prix;
  assert.ok(cible < r.niveaux[0].valeur);
  const s = r.signaux.find((x) => x.code === 'prix_sous_valeur_en_place');
  assert.ok(s && Math.abs(s.valeur - (cible - r.niveaux[0].valeur)) < 1e-6);
  // Fort potentiel : le prix cible dépasse la valeur en place, pas de signal.
  const fort = analyser(avec((d) => { d.hypotheses.capture_ecart = 1; d.loyers_marche['3½'].valeur = 1_500; d.loyers_marche['4½'].valeur = 1_900; d.hypotheses.ecarts_pdb = { ouverture: 100, cible: 50, plafond: 25 }; }), regles);
  assert.ok(!fort.signaux.some((x) => x.code === 'prix_sous_valeur_en_place'));
});

test('cahier : le prêt « tel quel » ne dépasse pas le rapport prêt-valeur sur le prix d’acquisition', () => {
  const d = avec((x) => { x.acquisition.prix_vise = 1_000_000; });
  const res = analyser(d, regles);
  const plan = planCahier(d, res, regles);
  for (const pr of plan.prets) assert.ok(pr.par_photo[0].pret <= pr.rpv * 1_000_000 + 1e-6, pr.code);
});

test('rapport : les hypothèses comblées par défaut s’affichent avec leur valeur', () => {
  const ui = readFileSync(join(RACINE, 'gabarits', 'rapport-ui.js'), 'utf8');
  assert.ok(!ui.includes("ajouter('TGA d’évaluation', a.hypotheses.tga_evaluation"), 'le tableau des hypothèses lit la valeur effective');
  assert.ok(ui.includes('const tga = res.hypotheses.tga_evaluation;'), 'l’indicateur lit le TGA effectif');
  assert.ok(ui.includes('RNN ÷ TGA de sortie'));
  assert.ok(ui.includes('RNN au refinancement') && ui.includes('Réserve de portage'));
});

// ---- Revue indépendante de la révision 2 --------------------------------------
import { migrer } from '../outils/migrer.mjs';
import { planPresentation } from '../outils/plan-presentation.mjs';
import { lireJson } from './aide.mjs';
const baseDe = (r) => r.scenarios.find((s) => s.id === r.id_scenario_base);

test('prix de contrôle : une équité nulle ou négative ne passe pas pour un TRI non atteint', () => {
  const d = sansPrix((x) => {
    x.scenarios = [{ id: 'H', nom: 'Assumé', base: true, etapes: [
      { type: 'pret_assume', solde: 1_200_000, taux: 0.0323, paiement_mensuel: 5_574, echeance: '2028-12-01', taux_renouvellement: 0.05 }] }];
  });
  const r = analyser(d, regles);
  const cible = r.prix.paliers.find((p) => p.code === 'cible').prix;
  assert.ok(r.prix.prix_controle_tri !== null || r.prix.prix_controle_sans_limite, 'le prix de contrôle existe');
  if (!r.prix.prix_controle_sans_limite) assert.ok(r.prix.prix_controle_tri > cible, `contrôle ${r.prix.prix_controle_tri} > cible ${cible}`);
  assert.ok(!r.signaux.some((s) => s.code === 'prix_controle_plus_bas'));
  const tri = r.reperes.find((x) => x.code === 'tri');
  assert.ok(tri.prix_max !== null);
  for (const p of r.prix.paliers) assert.equal(p.reperes_respectes.tri, true, p.code);
});

test('sans refinancement, la situation stabilisée est prise après le renouvellement connu et la fin de la capture', () => {
  const d = avec((x) => {
    x.acquisition.prix_vise = 1_900_000;
    x.repositionnement = { approche: 'aucun' }; delete x.hypotheses.capture_ecart; delete x.hypotheses.horizon_capture_mois;
    x.scenarios = [{ id: 'H', nom: 'Assumé', base: true, etapes: [
      { type: 'pret_assume', solde: 1_500_000, taux: 0.02, amortissement_restant_mois: 300, echeance: '2028-04-01', taux_renouvellement: 0.065 }] }];
  });
  const r = analyser(d, regles);
  const b = baseDe(r);
  assert.equal(b.stabilise.mois, 14); // échéance au mois 13, nouveau paiement dès le mois 14
  assert.ok(Math.abs(b.stabilise.rcd - b.annuel[2].rcd) < 0.05, `RCD stabilisé ${b.stabilise.rcd} proche de celui de l’an 3 ${b.annuel[2].rcd}`);
  assert.ok(b.stabilise.rcd < 1);
  assert.equal(r.garde_fou.favorable_interdit, true);
  // Gré à gré sans refinancement : pas avant la fin du délai de capture.
  const g = baseDe(analyser(avec((x) => { x.scenarios.forEach((s) => { s.base = s.id === 'C'; }); }), regles));
  assert.equal(g.stabilise.mois, 24);
});

test('migration : les surcharges de règles de la version 1 sont traduites, pas perdues', () => {
  const v1 = lireJson(join(RACINE, 'tests', 'fixtures', 'demo-v1.json'));
  v1.regles = { projection: { indexation_revenus: 0.02, inflation_depenses: 0.025 }, projet: { facteur_negociation_mois: 12 } };
  const m = migrer(v1);
  assert.equal(m.regles.projection.indexation_loyers, 0.02);
  assert.equal(m.regles.projection.inflation_depenses_reelles, 0.025);
  assert.equal(m.regles.projection.indexation_baremes, 0.025);
  assert.equal(m.repositionnement.compensation_mois, 12);
  const r = analyser(m, regles);
  assert.equal(r.regles.projection.indexation_loyers, 0.02);
  assert.ok(Math.abs(r.repositionnement.cout.compensation - 12 * r.repositionnement.hausse_mensuelle) < 1e-6);
});

test('TGA de sortie par défaut : celui du marché, jamais sous le TGA d’évaluation', () => {
  const tga = (f) => analyser(avec(f), regles).hypotheses.tga_sortie;
  assert.equal(tga((d) => { d.hypotheses.tga_evaluation = 0.0425; }), 0.045);
  assert.equal(tga((d) => { d.hypotheses.tga_evaluation = 0.05; }), 0.05);
  assert.equal(tga((d) => { d.immeuble.marche = 'secondaire'; d.hypotheses.tga_evaluation = 0.05; }), 0.0525);
  assert.equal(tga((d) => { d.hypotheses.tga_evaluation = 0.0425; d.hypotheses.tga_sortie = 0.04; }), 0.04);
});

test('logement vacant : reloué au marché, quelle que soit la cible des logements loués', () => {
  const r = analyser(demo, regles);
  const vacant = r.repositionnement.unites.find((u) => u.vacante);
  assert.equal(vacant.cible, 1_400);
  // La cible de 50 % de l'écart porte sur les logements loués.
  assert.ok(Math.abs(r.repositionnement.hausse_mensuelle - 0.5 * (6 * 200 + 5 * 300)) < 1e-9);
  // À acceptation nulle, le gré à gré ne coûte que les thermopompes par rapport à « aucun ».
  const zero = analyser(sansPrix((d) => { d.repositionnement.taux_acceptation = 0; }), regles);
  const aucun = analyser(sansPrix((d) => { d.repositionnement = { approche: 'aucun' }; delete d.hypotheses.capture_ecart; delete d.hypotheses.horizon_capture_mois; }), regles);
  const cible = (x) => x.prix.paliers.find((p) => p.code === 'cible').prix;
  assert.ok(Math.abs((cible(aucun) - cible(zero)) - 42_000) < 1e-6, `${cible(aucun) - cible(zero)}`);
  // Un dossier migré de la version 1 garde l'ancien comportement.
  const v1 = analyser(migrer(lireJson(join(RACINE, 'tests', 'fixtures', 'demo-v1.json'))), regles);
  assert.ok(v1.repositionnement.unites.find((u) => u.vacante).cible < 1_400);
});

test('les loyers cibles affichés sont ceux que le moteur modélise', () => {
  const d = avec((x) => { x.repositionnement = { approche: 'reprise_renovation' }; x.hypotheses.capture_ecart = 0.5; x.hypotheses.horizon_capture_mois = 18; });
  const r = analyser(d, regles);
  const total = r.repositionnement.unites.reduce((s, u) => s + u.cible, 0) * 12;
  assert.ok(Math.abs(total - r.repositionnement.loyers_cible_annuel) < 1e-6);
  assert.ok(Math.abs(r.hypotheses.capture_cible - total / r.revenus.loyers_potentiel_annuel) < 1e-12, 'la part du marché affichée vient du plan');
  const ui = readFileSync(join(RACINE, 'gabarits', 'rapport-ui.js'), 'utf8');
  assert.ok(ui.includes('R.unites.map((u) => [u.id, u.type') && !ui.includes('rv.unites.map((u) => [u.id, u.type'), 'le rôle des loyers du rapport lit le plan');
  const pp = JSON.stringify(planPresentation('partenaires', d, r));
  assert.ok(!pp.includes('null mois') && !pp.includes('n. d. du marché'));
});

test('présentation aux partenaires avec les seuls défauts : aucune valeur vide', () => {
  const d = avec((x) => { delete x.hypotheses.horizon_capture_mois; delete x.hypotheses.capture_ecart; delete x.commentaire.occasion_partenaires; });
  const t = JSON.stringify(planPresentation('partenaires', d, analyser(d, regles)));
  assert.ok(!/null|n\. d\. du marché|undefined/.test(t), t.match(/.{40}(null|n\. d\. du marché|undefined).{20}/)?.[0]);
  assert.ok(t.includes('24 mois'));
});

test('thermopompes : valeur inconnue refusée', () => {
  assert.throws(() => analyser(avec((d) => { d.repositionnement.thermopompes = 'oui'; }), regles), /thermopompes : attendu « toutes », « visees » ou « aucune »/);
});
