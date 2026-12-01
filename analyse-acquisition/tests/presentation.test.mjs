import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { planPresentation, MISE_EN_GARDE } from '../outils/plan-presentation.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { argent } from '../outils/format.mjs';
import { RACINE, DOSSIER_DEMO, chargerRegles, chargerDemo, lireJson, sans } from './aide.mjs';

const regles = chargerRegles();
const demo = chargerDemo();
demo.commentaire = {
  recommandation: 'Offrir autour de 2,0 M$, sous conditions.',
  raisons: ['MARQUEUR_RAISON le prix demandé est trop élevé.'],
  conditions_offre: ['MARQUEUR_CONDITION inspection complète.'],
  negociation: ['MARQUEUR_NEGOCIATION le vendeur est pressé.'],
  points_attention: [{ gravite: 'eleve', titre: 'MARQUEUR_POINT_INTERNE', detail: '', action: 'Vérifier.' }],
  occasion_partenaires: ['MARQUEUR_OCCASION Immeuble bien situé avec loyers sous le marché.'],
  risques_partenaires: ['MARQUEUR_RISQUE Le calendrier de capture dépend des échéances de baux.'],
};
const res = analyser(demo, regles);
const pa = planPresentation('associes', demo, res);
const pp = planPresentation('partenaires', demo, res);
const texteDe = (plan) => JSON.stringify(plan);

test('version associés : tout le raisonnement interne', () => {
  const t = texteDe(pa);
  assert.ok(pa.length >= 12);
  assert.ok(pa.some((d) => /prix/i.test(d.titre)));
  for (const m of ['MARQUEUR_RAISON', 'MARQUEUR_CONDITION', 'MARQUEUR_NEGOCIATION', 'MARQUEUR_POINT_INTERNE']) assert.ok(t.includes(m), m);
  assert.ok(t.includes(argent(demo.acquisition.prix_demande)));
  for (const x of res.prix.paliers) assert.ok(t.includes(argent(x.prix)), x.code);
  assert.ok(pa.some((d) => d.titre === 'Prix proposé') && pa.some((d) => /TGA et le niveau des loyers/.test(d.titre)));
  assert.ok(/score/i.test(t));
});

test('version partenaires : aucune fuite de l’interne', () => {
  const t = texteDe(pp);
  for (const m of ['MARQUEUR_RAISON', 'MARQUEUR_CONDITION', 'MARQUEUR_NEGOCIATION', 'MARQUEUR_POINT_INTERNE']) assert.ok(!t.includes(m), m);
  for (const x of res.prix.paliers) assert.ok(!t.includes(argent(x.prix)), `palier ${x.code}`);
  if (res.prix.prix_controle_tri !== null) assert.ok(!t.includes(argent(res.prix.prix_controle_tri)), 'prix de contrôle');
  assert.ok(!/\bouverture\b|plafond|prix cible|prix de contrôle|\bpdb\b/i.test(t));
  assert.ok(!t.includes(argent(demo.acquisition.prix_demande)));
  assert.ok(!/score/i.test(t));
  assert.ok(!/demandé/i.test(t));
  assert.ok(!/retrait|contre-offre|négociation|rep[èe]re/i.test(t));
  for (const p of res.echelle_prix.filter((l) => l.etiquette !== 'visé')) assert.ok(!t.includes(argent(p.prix)), 'palier de prix');
});

test('version partenaires : contenu attendu', () => {
  const t = texteDe(pp);
  assert.ok(t.includes('MARQUEUR_OCCASION'));
  assert.ok(t.includes('MARQUEUR_RISQUE'));
  assert.ok(t.includes(argent(res.prix_analyse)));
  assert.equal(pp.at(-1).blocs[0].texte, MISE_EN_GARDE);
  assert.ok(pp.some((d) => d.titre === 'Risques') && pp.some((d) => d.titre === 'Tests de résistance'));
  assert.equal(MISE_EN_GARDE, 'Ce document présente des projections établies à partir d\'hypothèses. Il ne constitue ni une offre de valeurs mobilières ni une garantie de rendement. Les rendements passés ou projetés ne préjugent pas des résultats futurs. Document à faire valider par un conseiller juridique avant toute diffusion.');
  assert.ok(pp.some((d) => /rendement/i.test(d.titre)));
  assert.ok(pp.some((d) => /structure/i.test(d.titre)));
});

test('version partenaires sans texte dédié : texte neutre, toujours sans fuite', () => {
  const d = JSON.parse(JSON.stringify(demo));
  delete d.commentaire.occasion_partenaires;
  delete d.commentaire.risques_partenaires;
  const t = texteDe(planPresentation('partenaires', d, analyser(d, regles)));
  assert.ok(!t.includes('MARQUEUR_'));
  assert.ok(t.includes('12 logements'));
});

test('version partenaires refusée sans structure de partage', () => {
  const d = sans(demo, ['partenaires']);
  assert.throws(() => planPresentation('partenaires', d, analyser(d, regles)), /structure de partage/);
  assert.ok(planPresentation('associes', d, analyser(d, regles)).length >= 11);
});

test('type inconnu refusé', () => {
  assert.throws(() => planPresentation('banquier', demo, res), /associes.*partenaires/);
});

test('chaque bloc a un genre connu et aucune valeur vide', () => {
  for (const plan of [pa, pp]) {
    for (const d of plan) {
      assert.ok(d.titre.length > 0);
      for (const b of d.blocs) {
        assert.ok(['texte', 'puces', 'tableau', 'kpi', 'graphique'].includes(b.genre), b.genre);
        assert.ok(!JSON.stringify(b).includes('undefined') && !JSON.stringify(b).includes('NaN'));
        if (b.genre === 'tableau') for (const l of b.lignes) assert.equal(l.length, b.entetes.length);
      }
    }
  }
});

test('presentation.mjs produit deux fichiers PowerPoint valides', () => {
  const d = mkdtempSync(join(tmpdir(), 'pres-'));
  cpSync(DOSSIER_DEMO, d, { recursive: true });
  writeFileSync(join(d, 'analyse.json'), JSON.stringify(demo));
  for (const [type, plan] of [['associes', pa], ['partenaires', pp]]) {
    const r = spawnSync(process.execPath, [join(RACINE, 'outils', 'presentation.mjs'), d, '--type', type], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const buf = readFileSync(join(d, `presentation-${type}.pptx`));
    assert.equal(buf.subarray(0, 2).toString('latin1'), 'PK');
    const diapos = new Set(buf.toString('latin1').match(/ppt\/slides\/slide\d+\.xml/g));
    assert.equal(diapos.size, plan.length);
  }
  const r = spawnSync(process.execPath, [join(RACINE, 'outils', 'presentation.mjs'), d], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /--type/);
  rmSync(d, { recursive: true });
});
