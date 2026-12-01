import test from 'node:test';
import assert from 'node:assert/strict';
import { MODELES_PARTENAIRES, partager, fluxAnnuelsPourPartage, comparerModeles } from '../moteur/partenaires.mjs';
import { analyser } from '../moteur/analyser.mjs';
import { chargerRegles, chargerDemoRachat as chargerDemo, copie, toutFini, sans } from './aide.mjs';

const proche = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} ≠ ${y}`);
const somme = (t) => t.reduce((s, x) => s + x, 0);
// 1 000 000 $ investi à l'an 0, exploitation de 60 000 $ aux ans 1 à 5, vente nette de 1 500 000 $ à l'an 5.
const flux = [{ an: 0, exploitation: 0, capital_sorti: 1_000_000, evenement_capital: 0 },
  ...[1, 2, 3, 4].map((an) => ({ an, exploitation: 60_000, capital_sorti: 0, evenement_capital: 0 })),
  { an: 5, exploitation: 60_000, capital_sorti: 0, evenement_capital: 1_500_000 }];
const zeros = Array(6).fill(0);

test('modèle prioritaire : cas calculé à la main', () => {
  const p = partager(flux, 1_000_000, zeros, MODELES_PARTENAIRES.prioritaire);
  assert.equal(p.passifs.apports, 800_000);
  assert.equal(p.commandite.apports, 200_000);
  // Ans 1 à 4 : prioritaire dû 64 000 $ > exploitation 60 000 $ : tout va aux passifs, 4 000 $ d'impayé par an.
  assert.equal(p.annuel[1].prioritaire_verse, 60_000);
  assert.equal(p.annuel[1].surplus_2l, 0);
  // An 5 : 60 000 $ d'exploitation puis 20 000 $ d'impayé sur la vente.
  assert.equal(p.annuel[5].prioritaire_verse, 80_000);
  assert.equal(p.annuel[5].capital_rendu_passifs, 800_000);
  assert.equal(p.annuel[5].capital_rendu_2l, 200_000);
  assert.equal(p.annuel[5].surplus_passifs, 336_000);
  assert.equal(p.annuel[5].surplus_2l, 144_000);
  proche(p.commandite.promote, 144_000 - 0.2 * 480_000);
});

test('conservation : tout le distribuable est distribué', () => {
  for (const modele of Object.values(MODELES_PARTENAIRES)) {
    const p = partager(flux, 1_000_000, Array(6).fill(100_000), modele);
    // Les honoraires d'acquisition sont financés par des apports additionnels et versés à 2L.
    const honorairesAcquisition = modele.honoraires_acquisition_pct * 1_000_000;
    proche(somme(p.passifs.distributions) + somme(p.commandite.distributions), 5 * 60_000 + 1_500_000 + honorairesAcquisition);
    proche(somme(p.passifs.flux) + somme(p.commandite.flux), 5 * 60_000 + 1_500_000 - 1_000_000);
    assert.ok(toutFini(p));
  }
});

test('modèle au prorata : mêmes rendements pour les deux parties', () => {
  const q = partager(flux, 1_000_000, zeros, MODELES_PARTENAIRES.prorata);
  proche(q.passifs.tri, q.commandite.tri, 1e-9);
  proche(q.passifs.multiple, q.commandite.multiple, 1e-9);
  proche(q.commandite.promote, 0);
});

test('portage par 2L : un flux négatif n’augmente pas les apports des passifs', () => {
  const f = copie(flux);
  f[1].exploitation = -50_000;
  const p = partager(f, 1_000_000, zeros, MODELES_PARTENAIRES.prioritaire);
  assert.equal(p.passifs.apports, 800_000);
  assert.equal(p.commandite.apports, 250_000);
  const q = partager(f, 1_000_000, zeros, MODELES_PARTENAIRES.prorata);
  assert.equal(q.passifs.apports, 840_000);
  assert.equal(q.commandite.apports, 210_000);
});

test('honoraires : versés à 2L, prélevés avant les distributions', () => {
  const p = partager(flux, 1_000_000, Array(6).fill(200_000), MODELES_PARTENAIRES.prioritaire_honoraires);
  // Acquisition : 1 % × 1 000 000 = 10 000, ajouté aux apports au prorata. Gestion d'actifs : 1 % × 200 000 = 2 000 par an.
  assert.equal(p.passifs.apports, 808_000);
  assert.equal(p.commandite.apports, 202_000);
  proche(p.commandite.honoraires, 10_000 + 5 * 2_000);
  assert.equal(p.annuel[1].prioritaire_verse, 58_000);
});

test('refinancement au prorata quand la priorité aux passifs est désactivée', () => {
  const f = [{ an: 0, exploitation: 0, capital_sorti: 1_000_000, evenement_capital: 0 },
    { an: 1, exploitation: 0, capital_sorti: 0, evenement_capital: 500_000 }];
  const params = { ...MODELES_PARTENAIRES.prioritaire, rendement_prioritaire: 0, refinancement_capital_passifs_dabord: false };
  const p = partager(f, 1_000_000, [0, 0], params);
  assert.equal(p.annuel[1].capital_rendu_passifs, 400_000);
  assert.equal(p.annuel[1].capital_rendu_2l, 100_000);
  const q = partager(f, 1_000_000, [0, 0], { ...params, refinancement_capital_passifs_dabord: true });
  assert.equal(q.annuel[1].capital_rendu_passifs, 500_000);
  assert.equal(q.annuel[1].capital_rendu_2l, 0);
});

test('démo : le partage est branché dans les résultats', () => {
  const regles = chargerRegles();
  const res = analyser(chargerDemo(), regles);
  const b = res.scenarios[0];
  assert.ok(b.partenaires.retenu.passifs.apports > 0);
  assert.equal(b.partenaires.comparaison.length, 3);
  assert.deepEqual(b.partenaires.comparaison.map((c) => c.modele), ['prioritaire', 'prorata', 'prioritaire_honoraires']);
  // Les apports des deux parties couvrent toutes les sorties de capital du projet jusqu'à l'horizon.
  const f = fluxAnnuelsPourPartage(b, b.rendement);
  assert.equal(f.length, 6);
  const r = b.partenaires.retenu;
  const sorties = somme(f.map((x) => x.capital_sorti)) + somme(f.map((x) => Math.max(0, -x.exploitation)));
  proche(r.passifs.apports + r.commandite.apports, sorties, 1e-4);
  // La somme des flux des deux parties égale le profit du projet.
  proche(somme(r.passifs.flux) + somme(r.commandite.flux), b.rendement.profit, 1e-4);
  assert.ok(toutFini(res));
  assert.equal(analyser(sans(chargerDemo(), ['partenaires']), regles).scenarios[0].partenaires, null);
});

test('comparerModeles rend les trois modèles', () => {
  const res = analyser(chargerDemo(), chargerRegles());
  const b = res.scenarios[0];
  const c = comparerModeles(b, b.rendement, res.prix_analyse);
  assert.equal(c.length, 3);
  for (const x of c) assert.ok('tri' in x.passifs && 'multiple' in x.commandite);
});
