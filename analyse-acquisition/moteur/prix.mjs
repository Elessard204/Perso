// Le prix comme résultat : paliers par la règle des écarts de rendement, échelle, sensibilité, tableau croisé.
// La règle ne contient aucun taux d'intérêt : les taux qualifient les prix, ils ne les déplacent pas.
import { exploitation, rnnValeur } from './exploitation.mjs';

// prix = RNN stabilisé ÷ (TGA de sortie + écart exigé) − coûts (repositionnement et travaux majeurs). Jamais négatif.
export function prixResiduel(rnnStabilise, tgaSortie, ecart, couts) {
  const taux = tgaSortie + ecart;
  if (!(taux > 0) || !(rnnStabilise > 0)) return 0;
  return Math.max(0, rnnStabilise / taux - couts);
}

// Verdict d'un prix d'après son écart de rendement, en points de base.
export function verdictPrix(ecartPdb, ecarts) {
  // Arrondi au centième de point de base : le prix d'un palier est arrondi au dollar, ce qui déplace son écart d'une fraction infime.
  const e = Math.round(ecartPdb * 100) / 100;
  if (e >= ecarts.cible) return 'défendable';
  if (e >= ecarts.plafond) return 'limite';
  return 'trop cher';
}

// Données du prix : RNN stabilisé à la cible (en dollars d'aujourd'hui) et coûts retirés du prix.
export function contextePrix(rev, plan, a, r) {
  const stabilise = exploitation(rev.accessoires_annuel + plan.loyers_cible_annuel, a, r);
  const enPlace = exploitation(rev.accessoires_annuel + rev.loyers_en_place_annuel, a, r);
  const travaux = a.acquisition.travaux.reduce((s, t) => s + (t.montant ?? 0), 0);
  return { rnn_stabilise: rnnValeur(stabilise, r), rnn_en_place: rnnValeur(enPlace, r), tga_sortie: a.hypotheses.tga_sortie,
    cout_repositionnement: plan.cout.total, travaux, logements: a.unites.length, ecarts: a.hypotheses.ecarts_pdb };
}

export function rendementSurCout(prix, c) {
  const cout = prix + c.cout_repositionnement + c.travaux;
  return cout > 0 ? c.rnn_stabilise / cout : 0;
}

export function ecartPdb(prix, c) {
  return (rendementSurCout(prix, c) - c.tga_sortie) * 10000;
}

const ETIQUETTES_PALIERS = { ouverture: 'Offre d’ouverture', cible: 'Prix cible à défendre', plafond: 'Plafond absolu' };

export function paliersDePrix(c) {
  const couts = c.cout_repositionnement + c.travaux;
  return ['ouverture', 'cible', 'plafond'].map((code) => {
    const prix = prixResiduel(c.rnn_stabilise, c.tga_sortie, c.ecarts[code] / 10000, couts);
    return { code, etiquette: ETIQUETTES_PALIERS[code], ecart_pdb: c.ecarts[code], prix,
      par_porte: c.logements > 0 ? prix / c.logements : 0,
      tga_acquisition: prix > 0 ? c.rnn_en_place / prix : null,
      rendement_sur_cout: prix > 0 ? rendementSurCout(prix, c) : null };
  });
}

// Prix de l'échelle : neuf paliers égaux de 10 % au-dessus du plafond à 10 % sous l'ouverture,
// plus les trois paliers de la règle et, s'ils existent, le prix demandé et le prix visé.
export function prixDeLEchelle(paliers, a, r) {
  const parCode = Object.fromEntries(paliers.map((p) => [p.code, Math.round(p.prix)]));
  const marques = [[parCode.plafond, 'plafond'], [parCode.cible, 'cible'], [parCode.ouverture, 'ouverture'],
    [a.acquisition.prix_demande ?? null, 'demandé'], [a.acquisition.prix_vise ?? null, 'visé']].filter(([p]) => p !== null && p > 0);
  const lignes = marques.map(([prix, etiquette]) => ({ prix, etiquette }));
  if (parCode.plafond > 0 && parCode.ouverture > 0) {
    const haut = parCode.plafond * (1 + r.prix.echelle_marge);
    const bas = parCode.ouverture * (1 - r.prix.echelle_marge);
    const n = r.prix.echelle_paliers;
    for (let k = 0; k < n; k++) lignes.push({ prix: Math.round(haut - (haut - bas) * k / (n - 1)), etiquette: null });
  }
  // Un prix marqué l'emporte sur un palier anonyme au même montant; deux marques au même prix se combinent.
  const parPrix = new Map();
  for (const l of lignes) {
    const deja = parPrix.get(l.prix);
    if (!deja) parPrix.set(l.prix, { ...l });
    else if (l.etiquette && !deja.etiquette) deja.etiquette = l.etiquette;
    else if (l.etiquette && deja.etiquette && deja.etiquette !== l.etiquette) deja.etiquette_secondaire = l.etiquette;
  }
  return [...parPrix.values()].sort((x, y) => y.prix - x.prix);
}

// Effet de quatre chocs sur le prix cible. `contexteAvec(modifier)` rend le contexte de prix d'une analyse modifiée.
export function sensibilitePrix(c, plan, r, contexteAvec) {
  const s = r.prix.sensibilite;
  const mille = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, String.fromCharCode(160));
  const couts = c.cout_repositionnement + c.travaux;
  const ecart = c.ecarts.cible / 10000;
  const base = prixResiduel(c.rnn_stabilise, c.tga_sortie, ecart, couts);
  const marche = contexteAvec((a) => { for (const k of Object.keys(a.loyers_marche)) a.loyers_marche[k] = Math.max(0, a.loyers_marche[k] - s.loyer_marche); });
  const cas = [
    ['energie', `+${s.energie_par_porte} $ par porte de dépenses d’énergie`, prixResiduel(c.rnn_stabilise - s.energie_par_porte * c.logements, c.tga_sortie, ecart, couts)],
    ['loyer_marche', `−${s.loyer_marche} $ par mois sur le loyer de marché`, prixResiduel(marche.rnn_stabilise, marche.tga_sortie, ecart, marche.cout_repositionnement + marche.travaux)],
    ['repositionnement', `+${mille(s.repositionnement_par_logement)} $ par logement visé de coût de repositionnement`, prixResiduel(c.rnn_stabilise, c.tga_sortie, ecart, couts + s.repositionnement_par_logement * plan.logements_vises)],
    ['tga_sortie', `+${s.tga_sortie_pdb} points de base sur le TGA de sortie`, prixResiduel(c.rnn_stabilise, c.tga_sortie + s.tga_sortie_pdb / 10000, ecart, couts)],
  ];
  return cas.map(([code, etiquette, prix]) => ({ code, etiquette, prix_cible: prix, ecart: prix - base }));
}

// Tableau croisé : valeur selon le TGA (lignes) et le RNN à différents niveaux de loyers (colonnes).
export function tableauCroise(rev, plan, a, r) {
  const E = rev.loyers_en_place_annuel;
  const P = rev.loyers_potentiel_annuel;
  const cible = P > E ? Math.min(1, Math.max(0, (plan.loyers_cible_annuel - E) / (P - E))) : 0;
  const captures = [...r.prix.captures_croisees];
  if (!captures.some((c) => Math.abs(c - cible) < 1e-9)) captures.push(cible);
  captures.sort((x, y) => x - y);
  const colonnes = captures.map((c) => {
    const loyers = E + c * (P - E);
    const estCible = Math.abs(c - cible) < 1e-9;
    const nom = c === 0 ? 'En place' : c === 1 ? 'Plein marché' : `${Math.round(c * 1000) / 10} % de l’écart`.replace('.', ',');
    return { etiquette: nom, capture_ecart: Math.round(c * 1e9) / 1e9, pct_marche: P > 0 ? loyers / P : 0, cible: estCible,
      rnn: rnnValeur(exploitation(rev.accessoires_annuel + loyers, a, r), r) };
  });
  const tga = r.prix.tga_croise;
  const retenu = a.hypotheses.tga_evaluation;
  let indice = 0;
  tga.forEach((t, i) => { if (Math.abs(t - retenu) < Math.abs(tga[indice] - retenu)) indice = i; });
  return { tga, colonnes, indice_tga_retenu: indice, tga_retenu: retenu,
    valeurs: tga.map((t) => colonnes.map((c) => c.rnn / t)),
    prise_de_valeur: tga.map((t) => colonnes.map((c) => (c.rnn - colonnes[0].rnn) / t)) };
}
