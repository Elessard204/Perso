#!/usr/bin/env node
// Génère une présentation PowerPoint : node outils/presentation.mjs "<dossier>" --type associes|partenaires
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RACINE_COMPETENCE } from './dossier.mjs';
import { calculerDossier } from './calculer.mjs';
import { planPresentation } from './plan-presentation.mjs';

// Identité visuelle : sobre, une seule couleur d'accent, définie ici.
const STYLE = { accent: '0F4A96', encre: '16202B', discret: '55626F', trait: 'D9DEE5', fondDoux: 'EEF1F5', police: 'Calibri' };
const L = 13.333; // largeur 16:9 en pouces
const H = 7.5;
const MARGE = 0.6;

function hauteurBloc(b) {
  if (b.genre === 'kpi') return 1.25;
  if (b.genre === 'texte') return 0.35 + 0.3 * Math.ceil(b.texte.length / 110);
  if (b.genre === 'puces') return 0.2 + b.items.reduce((s, t) => s + 0.34 * Math.ceil(String(t).length / 105), 0);
  if (b.genre === 'tableau') return 0.34 * (b.lignes.length + 1) + 0.1;
  return 2.9; // graphique
}

function poserBloc(pptx, diapo, b, y, h, echelle) {
  const largeur = L - 2 * MARGE;
  const taille = (pt) => Math.max(8, Math.round(pt * echelle));
  if (b.genre === 'texte') {
    diapo.addText(b.texte, { x: MARGE, y, w: largeur, h, fontSize: taille(16), color: STYLE.encre, fontFace: STYLE.police, valign: 'top', fit: 'shrink' });
  } else if (b.genre === 'puces') {
    diapo.addText(b.items.map((t) => ({ text: String(t), options: { bullet: { indent: 16 }, breakLine: true, paraSpaceAfter: 5 } })),
      { x: MARGE, y, w: largeur, h, fontSize: taille(15), color: STYLE.encre, fontFace: STYLE.police, valign: 'top', fit: 'shrink' });
  } else if (b.genre === 'kpi') {
    const n = b.items.length;
    const ecart = 0.2;
    const w = (largeur - ecart * (n - 1)) / n;
    b.items.forEach((k, i) => {
      const x = MARGE + i * (w + ecart);
      diapo.addShape(pptx.ShapeType.rect, { x, y, w, h: h - 0.15, fill: { color: STYLE.fondDoux }, line: { color: STYLE.fondDoux } });
      diapo.addText(k.etiquette, { x: x + 0.15, y: y + 0.08, w: w - 0.3, h: 0.35, fontSize: taille(11), color: STYLE.discret, fontFace: STYLE.police, fit: 'shrink' });
      diapo.addText(k.valeur, { x: x + 0.15, y: y + 0.42, w: w - 0.3, h: h - 0.65, fontSize: taille(20), bold: true, color: STYLE.encre, fontFace: STYLE.police, valign: 'top', fit: 'shrink' });
    });
  } else if (b.genre === 'tableau') {
    const nCol = b.entetes.length;
    const premiere = Math.min(largeur * 0.36, Math.max(2.4, largeur / nCol * 1.6));
    const autres = nCol > 1 ? (largeur - premiere) / (nCol - 1) : 0;
    const taillePolice = taille(nCol > 6 ? 10 : 11.5);
    const cellule = (t, i, entete) => ({ text: String(t), options: { align: i === 0 ? 'left' : 'right', bold: entete, color: entete ? 'FFFFFF' : STYLE.encre,
      fill: entete ? { color: STYLE.accent } : undefined, fontSize: taillePolice, fontFace: STYLE.police } });
    const lignes = [b.entetes.map((t, i) => cellule(t, i, true))].concat(b.lignes.map((l) => l.map((t, i) => cellule(t, i, false))));
    diapo.addTable(lignes, { x: MARGE, y, w: largeur, colW: nCol > 1 ? [premiere].concat(Array(nCol - 1).fill(autres)) : [largeur],
      rowH: (h - 0.1) / lignes.length, border: { type: 'solid', pt: 0.5, color: STYLE.trait }, margin: [0.03, 0.08, 0.03, 0.08], valign: 'middle' });
  } else if (b.genre === 'graphique') {
    diapo.addChart(pptx.ChartType.bar, [{ name: b.titre, labels: b.categories, values: b.valeurs }], { x: MARGE, y, w: largeur, h,
      barDir: 'col', chartColors: [STYLE.accent], showLegend: false, showTitle: true, title: b.titre, titleFontSize: 12, titleColor: STYLE.discret,
      catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, valAxisLabelFormatCode: '#,##0 $', valGridLine: { color: STYLE.trait, size: 0.5 },
      showValue: false, catAxisLabelColor: STYLE.discret, valAxisLabelColor: STYLE.discret });
  }
}

export async function genererPresentation(dossier, type) {
  const { default: PptxGenJS } = await import('pptxgenjs');
  const { analyse, resultats } = calculerDossier(dossier);
  const plan = planPresentation(type, analyse, resultats);
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: 'LARGE', width: L, height: H });
  pptx.layout = 'LARGE';
  pptx.title = `${resultats.immeuble.nom || 'Immeuble'} — ${type === 'associes' ? 'présentation aux associés' : 'occasion d’investissement'}`;
  pptx.company = '2L Capital';
  const logo = join(RACINE_COMPETENCE, 'gabarits', 'logo.png');
  const pied = type === 'associes' ? '2L Capital · interne et confidentiel' : '2L Capital · confidentiel · projections, sans garantie de rendement';

  plan.forEach((d, index) => {
    const diapo = pptx.addSlide();
    diapo.background = { color: 'FFFFFF' };
    const couverture = index === 0;
    diapo.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: L, h: 0.12, fill: { color: STYLE.accent }, line: { color: STYLE.accent } });
    if (existsSync(logo)) diapo.addImage({ path: logo, x: L - MARGE - 1.6, y: 0.3, w: 1.6, h: 0.6, sizing: { type: 'contain', w: 1.6, h: 0.6 } });
    const yTitre = couverture ? 2.4 : 0.4;
    diapo.addText(d.titre, { x: MARGE, y: yTitre, w: L - 2 * MARGE - 1.8, h: couverture ? 1.3 : 0.8, fontSize: couverture ? 38 : 26, bold: true, color: STYLE.encre, fontFace: STYLE.police, valign: 'middle', fit: 'shrink' });
    diapo.addText(pied, { x: MARGE, y: H - 0.45, w: L - 2 * MARGE - 1, h: 0.3, fontSize: 9, color: STYLE.discret, fontFace: STYLE.police });
    diapo.addText(String(index + 1), { x: L - MARGE - 0.8, y: H - 0.45, w: 0.8, h: 0.3, fontSize: 9, color: STYLE.discret, fontFace: STYLE.police, align: 'right' });
    // Répartition verticale : hauteur estimée de chaque bloc, réduite proportionnellement si la diapositive déborde.
    const haut = couverture ? 3.8 : 1.35;
    const disponible = H - 0.6 - haut;
    const ecart = 0.2;
    const voulues = d.blocs.map(hauteurBloc);
    const total = voulues.reduce((s, x) => s + x, 0) + ecart * Math.max(0, d.blocs.length - 1);
    const echelle = total > disponible ? Math.max(0.6, disponible / total) : 1;
    let y = haut;
    d.blocs.forEach((b, i) => {
      const h = voulues[i] * (total > disponible ? disponible / total : 1);
      poserBloc(pptx, diapo, b, y, h, echelle);
      y += h + ecart * (total > disponible ? disponible / total : 1);
    });
  });
  const chemin = join(dossier, `presentation-${type}.pptx`);
  await pptx.writeFile({ fileName: chemin });
  return { chemin, diapositives: plan.length };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const dossier = process.argv[2];
  const i = process.argv.indexOf('--type');
  const type = i !== -1 ? process.argv[i + 1] : null;
  if (!dossier || !['associes', 'partenaires'].includes(type)) {
    console.error('Usage : node outils/presentation.mjs "<dossier>" --type associes|partenaires');
    process.exit(1);
  }
  genererPresentation(dossier, type).then(
    (r) => console.log(`Présentation écrite : ${r.chemin} (${r.diapositives} diapositives)`),
    (e) => { console.error(e.message); process.exit(1); },
  );
}
