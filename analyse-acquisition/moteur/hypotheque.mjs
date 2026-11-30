// Mathématiques hypothécaires canadiennes : composition semi-annuelle (Loi sur l'intérêt).

// Taux mensuel équivalent à un taux nominal composé semi-annuellement.
export function tauxMensuel(tauxNominal) {
  return Math.pow(1 + tauxNominal / 2, 1 / 6) - 1;
}

// Paiement mensuel. `annees` = 0 : intérêts seulement (un douzième du taux nominal par mois).
export function paiementMensuel(capital, tauxNominal, annees) {
  if (annees <= 0) return capital * tauxNominal / 12;
  const n = annees * 12;
  const i = tauxMensuel(tauxNominal);
  if (i === 0) return capital / n;
  return capital * i / (1 - Math.pow(1 + i, -n));
}

// Constante hypothécaire annuelle : service de dette annuel par dollar emprunté.
export function constanteHypothecaire(tauxNominal, annees) {
  if (annees <= 0) return tauxNominal;
  return 12 * paiementMensuel(1, tauxNominal, annees);
}

// Solde après un nombre de mois écoulés.
export function soldeApres(capital, tauxNominal, annees, moisEcoules) {
  if (annees <= 0) return capital;
  const i = tauxMensuel(tauxNominal);
  const p = paiementMensuel(capital, tauxNominal, annees);
  if (i === 0) return Math.max(0, capital - p * moisEcoules);
  const f = Math.pow(1 + i, moisEcoules);
  return Math.max(0, capital * f - p * (f - 1) / i);
}
