// Droits de mutation immobilière (« taxe de bienvenue »), calculés par tranches.

// bareme : { plafonds: number[], taux: number[], facteur_comparatif: number }
// `taux` compte un élément de plus que `plafonds` : le dernier s'applique sans plafond.
export function droitsMutation(prix, evaluationMunicipale, bareme) {
  const evalAjustee = (evaluationMunicipale ?? 0) * (bareme.facteur_comparatif ?? 1);
  const base = Math.max(prix ?? 0, evalAjustee);
  const tranches = [];
  let droits = 0;
  let plancher = 0;
  for (let k = 0; k < bareme.taux.length; k++) {
    const plafond = k < bareme.plafonds.length ? bareme.plafonds[k] : null;
    const haut = plafond === null ? base : Math.min(base, plafond);
    const imposable = Math.max(0, haut - plancher);
    const montant = imposable * bareme.taux[k];
    tranches.push({ de: plancher, a: plafond, taux: bareme.taux[k], imposable, montant });
    droits += montant;
    if (plafond !== null) plancher = plafond;
  }
  return { base, droits, tranches };
}
