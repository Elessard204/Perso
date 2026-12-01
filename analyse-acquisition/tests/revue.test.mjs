// Tests issus de la revue finale : chaque test reproduit un défaut relevé.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyser } from '../moteur/analyser.mjs';
import { planPresentation } from '../outils/plan-presentation.mjs';
import { chargerRegles, chargerDemoRachat as chargerDemo, copie, toutFini } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);
const avec = (modifier) => { const d = copie(demo); modifier(d); return d; };
const base = (res) => res.scenarios.find((s) => s.id === res.id_scenario_base);

test('un prêt ou une balance de vente hors du mois 0 est refusé', () => {
  assert.throws(() => analyser(avec((d) => { d.scenarios[0].etapes[0].mois = 3; }), regles), /Scénario « A » : un prêt d’acquisition doit être au mois 0/);
  assert.throws(() => analyser(avec((d) => { d.scenarios[1].etapes[1].mois = 6; }), regles), /Scénario « B » : une balance de vente doit être au mois 0/);
});

test('un prêt sans programme doit préciser son RPV sur le prix', () => {
  assert.throws(() => analyser(avec((d) => { delete d.scenarios[0].etapes[0].rpv_prix; }), regles), /Scénario « A » : un prêt sans programme doit préciser « rpv_prix »/);
});

test('un refinancement après l’horizon de détention est refusé', () => {
  assert.throws(() => analyser(avec((d) => { d.scenarios[0].etapes[1].mois = 84; }), regles), /Scénario « A » : le refinancement du mois 84 survient après l’horizon de détention \(60 mois\)/);
});

test('date de clôture et échéances mal formées sont refusées', () => {
  assert.throws(() => analyser(avec((d) => { delete d.acquisition.date_cloture; }), regles), /date_cloture manquante ou mal formée/);
  assert.throws(() => analyser(avec((d) => { d.unites[0].echeance = '30/06/2027'; }), regles), /Échéance mal formée à l’unité « 1 »/);
});

test('l’horizon de capture agit même quand toutes les échéances sont connues', () => {
  const tout = (h) => analyser(avec((d) => { d.unites.forEach((u) => { if (u.loyer > 0) u.echeance = '2027-06-30'; }); d.hypotheses.horizon_capture_mois = h; d.scenarios.forEach((s) => s.etapes.forEach((e) => { if (e.type === 'refinancement') e.mois = 40; })); }), regles);
  const court = base(tout(6));
  const long = base(tout(36));
  assert.ok(court.annuel[0].rbp > long.annuel[0].rbp, 'une capture plus lente réduit les revenus de l’an 1');
  assert.ok(court.rendement.tri > long.rendement.tri);
  // Avant l'échéance (mois 1 à 4), aucun loyer loué ne bouge.
  proche(long.mensuel.loyers[3], long.mensuel.loyers[2]);
});

test('le refinancement est dimensionné sur le RNE du mois, indexation comprise', () => {
  const b = base(analyser(demo, regles));
  // Mois 18 : deuxième année, revenus et dépenses indexés une fois de 3 %.
  proche(b.refinancement.rne, 104_514.08 * 1.03, 0.01);
  proche(b.refinancement.rne, 12 * b.mensuel.rne[17], 1e-6);
  proche(b.stabilise.rne, b.refinancement.rne);
});

test('un second refinancement profite de la hausse des revenus et tout déficit est signalé', () => {
  const d = avec((x) => { x.scenarios[0].etapes.push({ type: 'refinancement', mois: 48, programme: 'aph_50', base_rpv: 'valeur_economique', frais: 0, terme_ans: 5 }); });
  const res = analyser(d, regles);
  const b = base(res);
  assert.equal(b.refinancements.length, 2);
  assert.ok(b.refinancements[1].rne > b.refinancements[0].rne * 1.05);
  assert.ok(b.refinancements[1].capacite.pret_brut > b.refinancements[0].capacite.pret_brut);
  proche(b.refinancements[1].rne, 12 * b.mensuel.rne[47], 1e-6);
  const deficit = b.refinancements.some((r) => r.encaisse_liberee < 0);
  assert.equal(res.signaux.some((s) => s.code === 'refinancement_deficitaire'), deficit);
  assert.ok(toutFini(res));
});

test('le signal de refinancement déficitaire couvre aussi le second refinancement', () => {
  const d = avec((x) => { x.scenarios[0].etapes.push({ type: 'refinancement', mois: 20, programme: 'conventionnel', base_rpv: 'valeur_economique', frais: 0 }); });
  const res = analyser(d, regles);
  assert.ok(base(res).refinancements[1].encaisse_liberee < 0);
  assert.ok(res.signaux.some((s) => s.code === 'refinancement_deficitaire'));
});

test('les sources du rendement totalisent le profit', () => {
  for (const modifier of [() => {}, (d) => { d.scenarios[1].base = true; d.scenarios[0].base = false; d.scenarios[1].etapes[1].rembourse_au_refinancement = false; }, (d) => { d.scenarios[2].base = true; d.scenarios[0].base = false; }]) {
    const b = base(analyser(avec(modifier), regles));
    const s = b.rendement.sources;
    proche(s.flux_encaisses + s.capital_rembourse + s.appreciation + s.couts, b.rendement.profit, 1e-4);
    proche(s.capital_rembourse, b.mensuel.capital.slice(0, 60).reduce((t, x) => t + x, 0), 1e-6);
    assert.ok(s.capital_rembourse >= 0);
    assert.ok(s.couts < 0);
  }
});

test('achat sans dette : pas de garde-fou ni de signal de couverture de dette', () => {
  const d = avec((x) => { x.scenarios = [{ id: 'X', nom: 'Achat comptant', base: true, etapes: [] }]; });
  const res = analyser(d, regles);
  assert.equal(res.garde_fou.favorable_interdit, false);
  assert.ok(!res.signaux.some((s) => ['rcd_refinancement_sous_1', 'capture_echouee_sous_1', 'taux_renouvellement_sous_1'].includes(s.code)));
  assert.equal(base(res).score.plafonne, false);
  assert.ok(toutFini(res));
});

test('présentation partenaires : sources = emplois, avec ou sans prime d’assurance', () => {
  const montant = (t) => Number(t.replace(/[^\d]/g, ''));
  for (const id of ['A', 'B', 'C']) {
    const d = avec((x) => { x.scenarios.forEach((s) => { s.base = s.id === id; }); });
    const plan = planPresentation('partenaires', d, analyser(d, regles));
    const blocs = plan.find((p) => p.titre === 'Montage financier').blocs.filter((b) => b.genre === 'tableau');
    const total = (b) => b.lignes.reduce((t, l) => t + montant(l[1]), 0);
    assert.ok(Math.abs(total(blocs[0]) - total(blocs[1])) <= 4, `scénario ${id} : emplois ${total(blocs[0])} ≠ sources ${total(blocs[1])}`);
  }
});

test('présentation partenaires : risques reformulés pour l’externe, aucun signal critique perdu', () => {
  const d = avec((x) => { x.commentaire.risques_partenaires = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6']; });
  const res = analyser(d, regles);
  const t = JSON.stringify(planPresentation('partenaires', d, res));
  assert.ok(!t.includes('défendable'));
  assert.ok(t.includes('R6'));
  assert.ok(t.includes('échéance'), 'le risque critique sur les échéances de baux figure encore');
});
