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
