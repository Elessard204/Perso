// Rôle des loyers, loyers cibles et calendrier de capture.

function borner(x, min, max) {
  return Math.min(max, Math.max(min, x));
}

// Analyse le rôle des loyers. `capture_cible` est un pourcentage du loyer potentiel plein marché.
export function analyserRevenus(a, r) {
  const brut = a.unites.map((u) => {
    const loyer = u.loyer ?? 0;
    // Règle 2L : le loyer marchand retenu ne descend jamais sous le loyer en place.
    const marche = Math.max(a.loyers_marche[u.type] ?? 0, loyer);
    return { id: String(u.id), type: u.type, loyer, marche, vacante: loyer === 0, echeance: u.echeance ?? null,
      occupation_depuis: u.occupation_depuis ?? null, note: u.note ?? '' };
  });
  const enPlaceMensuel = brut.reduce((s, u) => s + u.loyer, 0);
  const potentielMensuel = brut.reduce((s, u) => s + u.marche, 0);
  const ecartTotal = potentielMensuel - enPlaceMensuel;
  // La cible s'exprime en part du marché (capture_cible) ou en part de l'écart (capture_ecart).
  const parEcart = a.hypotheses.capture_ecart !== null && a.hypotheses.capture_ecart !== undefined;
  const k = ecartTotal <= 0 ? 0
    : parEcart ? borner(a.hypotheses.capture_ecart, 0, 1)
      : borner((a.hypotheses.capture_cible * potentielMensuel - enPlaceMensuel) / ecartTotal, 0, 1);
  const unites = brut.map((u) => ({ ...u, ecart: u.marche - u.loyer, cible: u.loyer + (u.marche - u.loyer) * k }));
  const accessoiresMensuel = a.revenus_accessoires.reduce((s, x) => s + (x.mensuel ?? 0), 0);
  return {
    unites,
    loyers_en_place_annuel: enPlaceMensuel * 12,
    loyers_potentiel_annuel: potentielMensuel * 12,
    loyers_cible_annuel: unites.reduce((s, u) => s + u.cible, 0) * 12,
    accessoires_annuel: accessoiresMensuel * 12,
    pct_en_place: potentielMensuel > 0 ? enPlaceMensuel / potentielMensuel : 0,
    facteur_capture: k,
    capture_ecart: k,
    capture_cible: potentielMensuel > 0 ? (enPlaceMensuel + k * ecartTotal) / potentielMensuel : 0,
  };
}

// Numéro du mois (1 = premier mois après la clôture) où une unité passe à son loyer cible,
// d'après l'échéance de son bail. Une échéance déjà passée reporte au renouvellement suivant.
export function moisDeCapture(echeance, dateCloture) {
  const e = /^(\d{4})-(\d{2})/.exec(echeance ?? '');
  const c = /^(\d{4})-(\d{2})/.exec(dateCloture ?? '');
  if (!e || !c) return null;
  let mois = (Number(e[1]) * 12 + Number(e[2]) + 1) - (Number(c[1]) * 12 + Number(c[2])) + 1;
  while (mois < 1) mois += 12;
  return mois;
}

// Loyer mensuel total (hors accessoires, avant indexation) pour les mois 1 à 120.
// `plan` : plan de repositionnement; sans lui, les loyers cibles du rôle et le blocage par échéance s'appliquent.
export function calendrierLoyers(rev, a, r, plan = null) {
  const horizon = a.hypotheses.horizon_capture_mois ?? 0;
  const delai = r.projet.delai_location_mois ?? 0;
  const approche = plan ? plan.approche : 'rachat_bail';
  const unites = plan ? plan.unites : rev.unites;
  const vacance = plan ? plan.mois_vacance : 0;
  const cal = new Array(120).fill(0);
  for (const u of unites) {
    const moisCapture = u.vacante ? null : moisDeCapture(u.echeance, a.acquisition.date_cloture);
    for (let m = 1; m <= 120; m++) {
      const rampe = horizon <= 0 ? 1 : Math.min(1, m / horizon);
      let loyer;
      if (u.vacante) loyer = m > delai ? u.cible : 0;
      else if (approche === 'gre_a_gre') loyer = u.loyer + (u.cible - u.loyer) * rampe; // entente avec le locataire en place, dès la clôture
      else if (approche === 'reprise_renovation') {
        if (!u.repris || m < u.mois_debut) loyer = u.loyer;
        else loyer = m < u.mois_debut + vacance ? 0 : u.cible; // vide pendant les travaux, puis au marché
      } else if (approche === 'aucun') loyer = u.loyer;
      // Rachats de bail : un bail en cours retarde la hausse jusqu'à son échéance.
      else loyer = moisCapture !== null && m < moisCapture ? u.loyer : u.loyer + (u.cible - u.loyer) * rampe;
      cal[m - 1] += loyer;
    }
  }
  return cal;
}
