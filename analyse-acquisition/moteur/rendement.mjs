// Rendement d'un scénario : sortie à l'horizon, TRI, multiple, sources de rendement.

function valeurActuelle(flux, taux) {
  let total = 0;
  for (let k = 0; k < flux.length; k++) total += flux[k] / Math.pow(1 + taux, k);
  return total;
}

// Taux de rendement interne, annualisé. Retourne null s'il n'est pas calculable.
export function tri(flux, periodesParAn = 12) {
  if (!flux.some((x) => x > 0) || !flux.some((x) => x < 0)) return null;
  let bas = -0.99;
  let haut = 10;
  let vBas = valeurActuelle(flux, bas);
  const vHaut = valeurActuelle(flux, haut);
  if (!Number.isFinite(vBas) || !Number.isFinite(vHaut) || vBas * vHaut > 0) return null;
  for (let iteration = 0; iteration < 200; iteration++) {
    const milieu = (bas + haut) / 2;
    const vMilieu = valeurActuelle(flux, milieu);
    if (vBas * vMilieu <= 0) haut = milieu;
    else { bas = milieu; vBas = vMilieu; }
    if (haut - bas < 1e-13) break;
  }
  const parPeriode = (bas + haut) / 2;
  return Math.pow(1 + parPeriode, periodesParAn) - 1;
}

// Multiple sur l'équité : encaissements ÷ décaissements. null si rien n'est décaissé.
export function multipleSurEquite(flux) {
  const entrees = flux.filter((x) => x > 0).reduce((s, x) => s + x, 0);
  const sorties = -flux.filter((x) => x < 0).reduce((s, x) => s + x, 0);
  return sorties > 0 ? entrees / sorties : null;
}

export function rendement(sim, ctx) {
  const { a, r, projet } = ctx;
  const horizonAns = a.hypotheses.horizon_detention_ans;
  const H = horizonAns * 12;
  const rneSortie = sim.mensuel.rne.slice(H - 12, H).reduce((s, x) => s + x, 0);
  // Vente au TGA de sortie, sur le RNN de valeur de la dernière année.
  const prixVente = Math.max(0, (rneSortie + sim.ajout_valeur_par_an[horizonAns - 1]) / (a.hypotheses.tga_sortie ?? a.hypotheses.tga_evaluation));
  const fraisVente = r.projection.frais_vente * prixVente;
  const soldeDette = sim.mensuel.solde_dette[H];
  const produitNet = prixVente - fraisVente - soldeDette;
  const flux = sim.mensuel.flux_equite.slice(0, H + 1);
  flux[H] += produitNet;
  const profit = flux.reduce((s, x) => s + x, 0);
  const fluxEncaisses = sim.mensuel.flux_exploitation.slice(0, H).reduce((s, x) => s + x, 0);
  const capitalRembourse = sim.mensuel.capital.slice(0, H).reduce((s, x) => s + x, 0);
  const appreciation = prixVente - projet.prix;
  return {
    horizon_ans: horizonAns,
    prix_vente: prixVente, frais_vente: fraisVente, solde_dette: soldeDette, produit_net: produitNet,
    flux_equite_avec_sortie: flux,
    tri: tri(flux, 12),
    multiple: multipleSurEquite(flux),
    profit,
    // Les quatre postes totalisent le profit. « couts » : frais d'acquisition, de financement et de vente, travaux, indemnités.
    sources: { flux_encaisses: fluxEncaisses, capital_rembourse: capitalRembourse, appreciation,
      couts: profit - fluxEncaisses - capitalRembourse - appreciation },
  };
}
