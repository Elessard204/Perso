// Révision 2 : cahier pour le courtier hypothécaire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { planCahier } from '../outils/plan-cahier.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { argent } from '../outils/format.mjs';
import { RACINE, DOSSIER_DEMO, chargerRegles, chargerDemo, copie } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
demo.commentaire = { recommandation: 'MARQUEUR_RECO', raisons: ['MARQUEUR_RAISON'], negociation: ['MARQUEUR_NEGOCIATION'], conditions_offre: ['MARQUEUR_CONDITION'],
  points_attention: [], questions_courtier: ['MARQUEUR_QUESTION Le 2e rang est-il admissible au programme?'] };
const res = analyser(demo, regles);
const plan = planCahier(demo, res, regles);
const texte = JSON.stringify(plan);
const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);

test('le cahier porte le prix d’acquisition retenu, jamais les autres prix', () => {
  assert.equal(plan.prix_acquisition, res.prix_analyse);
  for (const p of res.prix.paliers) assert.ok(!texte.includes(String(Math.round(p.prix))) && !texte.includes(argent(p.prix)), p.code);
  for (const l of res.echelle_prix.filter((x) => x.etiquette !== 'visé')) assert.ok(!texte.includes(argent(l.prix)));
  for (const m of ['MARQUEUR_RECO', 'MARQUEUR_RAISON', 'MARQUEUR_NEGOCIATION', 'MARQUEUR_CONDITION']) assert.ok(!texte.includes(m), m);
  assert.ok(!/\bouverture\b|plafond|prix cible|prix de contrôle|\bpdb\b|score|demandé/i.test(texte));
});

test('trois photos : tel quel, à la cible, plein marché au plancher du prêteur', () => {
  assert.equal(plan.photos.length, 3);
  const [p1, p2, p3] = plan.photos;
  proche(p1.rnn, res.niveaux[0].rne, 1e-6);
  assert.equal(p1.annees, 0);
  assert.equal(p2.annees, 2);       // refinancement au mois 24
  assert.equal(p3.annees, 7);       // fin du terme de 5 ans qui suit
  // Photo 3 : loyers au plein marché d'aujourd'hui, dépenses réelles indexées à 5 % pendant 7 ans, barèmes non indexés.
  const rbe = (180_000 + 3_600) * 0.97;
  const depenses = 31_000 * 1.05 ** 7 + 15_480 + 0.06 * rbe;
  proche(p3.rnn, rbe - depenses, 0.01);
  proche(p3.pct_marche, 1);
  // Photo 2 : cible de loyers, indexation du dossier (2,5 % et 3 %) pendant 2 ans.
  const rbp2 = (res.repositionnement.loyers_cible_annuel + 3_600) * 1.025 ** 2;
  proche(p2.rbp, rbp2, 0.01);
  for (const p of plan.photos) {
    assert.ok(p.lignes.length >= 12);
    proche(p.rbe - p.depenses_total, p.rnn, 1e-6);
  }
});

test('un prêt indicatif par programme et par photo, avec le RCD au taux réel', () => {
  const programmes = Object.keys(res.regles.financement.programmes);
  assert.equal(plan.prets.length, programmes.length);
  for (const pr of plan.prets) {
    assert.equal(pr.par_photo.length, 3);
    for (const x of pr.par_photo) { assert.ok(x.pret >= 0 && Number.isFinite(x.rcd_reel)); assert.ok(x.pret_vivable <= x.pret + 1e-6); }
  }
});

test('questions au courtier : celles du dossier et celles tirées des signaux, reformulées', () => {
  assert.ok(plan.questions.some((q) => q.includes('MARQUEUR_QUESTION')));
  assert.ok(plan.questions.some((q) => /taux réel/i.test(q)));
  const tot = copie(demo);
  tot.scenarios[0].etapes[1].mois = 18;
  assert.ok(planCahier(tot, analyser(tot, regles), regles).questions.some((q) => /24 mois/.test(q)));
  assert.ok(!plan.questions.some((q) => /24 mois/.test(q)), 'refinancement au mois 24 : la question ne se pose pas');
  assert.ok(!texte.includes('défendable'));
});

test('dette assumée décrite quand il y en a une', () => {
  assert.equal(plan.dette_assumee, null);
  const d = copie(demo);
  d.scenarios = [{ id: 'H', nom: 'Assumé', base: true, etapes: [
    { type: 'pret_assume', nom: '1er rang', solde: 900_000, taux: 0.0323, paiement_mensuel: 4_200, echeance: '2029-03-01' },
    { type: 'refinancement', mois: 24, programme: 'aph_50' }] }];
  const p = planCahier(d, analyser(d, regles), regles);
  assert.equal(p.dette_assumee.solde, 900_000);
  assert.equal(p.dette_assumee.echeance, '2029-03-01');
  assert.ok(p.questions.some((q) => /cautions|assum/i.test(q)));
});

test('cahier.mjs : page statique, sans script ni ressource externe', () => {
  const d = mkdtempSync(join(tmpdir(), 'cahier-'));
  cpSync(DOSSIER_DEMO, d, { recursive: true });
  const a = copie(demo);
  a.immeuble.nom = '</title><script>alert(1)</script>';
  writeFileSync(join(d, 'analyse.json'), JSON.stringify(a));
  const r = spawnSync(process.execPath, [join(RACINE, 'outils', 'cahier.mjs'), d], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(join(d, 'cahier-courtier.html'), 'utf8');
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!/<script/i.test(html));
  assert.ok(!/(src|href)\s*=\s*["']?(https?:)?\/\//i.test(html) && !/@import|<link\b/i.test(html));
  assert.ok(html.includes(argent(res.prix_analyse)));
  assert.ok(html.includes('MARQUEUR_QUESTION'));
  assert.ok(!html.includes('MARQUEUR_NEGOCIATION'));
  for (const p of res.prix.paliers) assert.ok(!html.includes(argent(p.prix)));
  assert.ok(!html.includes('__'));
  rmSync(d, { recursive: true });
});
