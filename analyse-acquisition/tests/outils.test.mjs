import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, readdirSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { argent, pourcent, ratio, fois, nombre } from '../outils/format.mjs';
import { lireDossier, archiver, appliquerModifications } from '../outils/dossier.mjs';
import { assemblerMoteur } from '../outils/assembler-moteur.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { RACINE, DOSSIER_DEMO, chargerRegles, chargerDemo, lireJson } from './aide.mjs';

const ESP = ' ';
function copieDemo() {
  const d = mkdtempSync(join(tmpdir(), 'analyse-'));
  cpSync(DOSSIER_DEMO, d, { recursive: true });
  return d;
}
const calculer = (...args) => spawnSync(process.execPath, [join(RACINE, 'outils', 'calculer.mjs'), ...args], { encoding: 'utf8' });

test('formatage français', () => {
  assert.equal(argent(1234567.4), `1${ESP}234${ESP}567${ESP}$`);
  assert.equal(argent(-3575), `(3${ESP}575${ESP}$)`);
  assert.equal(argent(0), `0${ESP}$`);
  assert.equal(argent(999.6), `1${ESP}000${ESP}$`);
  assert.equal(pourcent(0.0425), `4,25${ESP}%`);
  assert.equal(pourcent(0.9, 0), `90${ESP}%`);
  assert.equal(pourcent(-0.013, 1), `-1,3${ESP}%`);
  assert.equal(ratio(1.034), '1,03');
  assert.equal(fois(2.11), '2,11×');
  assert.equal(nombre(12), '12');
  for (const f of [argent, pourcent, ratio, fois, nombre]) {
    assert.equal(f(null), 'n. d.');
    assert.equal(f(undefined), 'n. d.');
    assert.equal(f(NaN), 'n. d.');
  }
});

test('lireDossier lit l’analyse et les règles', () => {
  const { analyse, regles } = lireDossier(DOSSIER_DEMO);
  assert.equal(analyse.immeuble.nom, 'Immeuble Démo');
  assert.equal(regles.depenses.vacance.valeur, 0.03);
});

test('lireDossier : erreurs lisibles', () => {
  const vide = mkdtempSync(join(tmpdir(), 'analyse-'));
  assert.throws(() => lireDossier(vide), /analyse\.json introuvable/);
  writeFileSync(join(vide, 'analyse.json'), '{ pas du json');
  assert.throws(() => lireDossier(vide), /analyse\.json illisible/);
  rmSync(vide, { recursive: true });
});

test('archiver copie l’analyse dans historique/', () => {
  const d = copieDemo();
  const chemin = archiver(d);
  assert.ok(existsSync(chemin));
  assert.match(chemin, /historique[\\/]analyse-\d{8}-\d{6}(-\d+)?\.json$/);
  assert.equal(readFileSync(chemin, 'utf8'), readFileSync(join(d, 'analyse.json'), 'utf8'));
  rmSync(d, { recursive: true });
});

test('appliquerModifications : chemins pointés, identifiants et valeurs sourcées', () => {
  const d = copieDemo();
  appliquerModifications(d, [
    { chemin: 'acquisition.prix_vise', valeur: 2_000_000 },
    { chemin: 'hypotheses.capture_cible', valeur: 0.85 },
    { chemin: 'scenarios[A].etapes[1].mois', valeur: 30 },
    { chemin: 'hypotheses.tga_evaluation', valeur: 0.0475 },
    { chemin: 'unites[12].loyer', valeur: 1_250 },
    { chemin: 'regles.financement.programmes.aph_50.taux_reel', valeur: 0.045 },
  ]);
  const a = lireJson(join(d, 'analyse.json'));
  assert.equal(a.acquisition.prix_vise, 2_000_000);
  assert.equal(a.hypotheses.capture_cible, 0.85);
  assert.equal(a.scenarios[0].etapes[1].mois, 30);
  assert.equal(a.hypotheses.tga_evaluation.valeur, 0.0475);
  assert.equal(a.hypotheses.tga_evaluation.etat, 'hypothese');
  assert.equal(a.hypotheses.tga_evaluation.source, 'Repère 2L : Montréal et couronnes, septembre 2026');
  assert.equal(a.unites[11].loyer, 1_250);
  assert.equal(a.regles.financement.programmes.aph_50.taux_reel, 0.045);
  assert.equal(readdirSync(join(d, 'historique')).length, 1);
  assert.throws(() => appliquerModifications(d, [{ chemin: 'scenarios[Z].nom', valeur: 'x' }]), /Chemin introuvable/);
  rmSync(d, { recursive: true });
});

test('calculer : écrit resultats.json identique au moteur et imprime un résumé', () => {
  const d = copieDemo();
  const r = calculer(d);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(lireJson(join(d, 'resultats.json')), JSON.parse(JSON.stringify(analyser(chargerDemo(), chargerRegles()))));
  for (const mot of ['Prix proposés', 'Prix de contrôle', 'Prix analysé', 'TGA d’acquisition', 'RNN', 'Mise de fonds', 'Argent qui reste', 'Valeur créée', 'RCD', 'TRI', 'Score', 'Signaux']) {
    assert.ok(r.stdout.includes(mot), mot);
  }
  rmSync(d, { recursive: true });
});

test('calculer --modifier applique, archive et recalcule', () => {
  const d = copieDemo();
  const r = calculer(d, '--modifier', '[{"chemin":"acquisition.prix_vise","valeur":2000000}]');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(lireJson(join(d, 'resultats.json')).prix_analyse, 2_000_000);
  assert.equal(readdirSync(join(d, 'historique')).length, 1);
  rmSync(d, { recursive: true });
});

test('calculer : code 1 et message clair sur un dossier invalide', () => {
  const vide = mkdtempSync(join(tmpdir(), 'analyse-'));
  const r = calculer(vide);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /analyse\.json introuvable/);
  const d = copieDemo();
  const a = lireJson(join(d, 'analyse.json'));
  a.unites = [];
  writeFileSync(join(d, 'analyse.json'), JSON.stringify(a));
  const r2 = calculer(d);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /Aucune unité au rôle des loyers/);
  assert.ok(!r2.stderr.includes('    at '), 'pas de trace technique');
  assert.equal(calculer().status, 1);
  rmSync(vide, { recursive: true }); rmSync(d, { recursive: true });
});

test('le moteur assemblé donne les mêmes résultats que les modules', () => {
  const code = assemblerMoteur();
  assert.ok(!/^\s*import\s/m.test(code));
  assert.ok(!/^\s*export\s/m.test(code));
  const Moteur = new Function(`${code}\nreturn Moteur;`)();
  assert.equal(typeof Moteur.analyser, 'function');
  assert.ok(Moteur.MODELES_PARTENAIRES.prioritaire);
  assert.deepEqual(JSON.parse(JSON.stringify(Moteur.analyser(chargerDemo(), chargerRegles()))),
    JSON.parse(JSON.stringify(analyser(chargerDemo(), chargerRegles()))));
});
