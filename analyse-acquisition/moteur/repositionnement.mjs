// Programme de repositionnement des loyers : approche, loyers visés, coûts et dates de décaissement.
import { moisDeCapture } from './revenus.mjs';

// Plan du programme. Les loyers cibles tiennent compte de l'approche et du taux d'acceptation.
export function planRepositionnement(rev, a, r) {
  const rp = a.repositionnement;
  const approche = rp.approche;
  const acceptation = rp.taux_acceptation;
  const horizon = a.hypotheses.horizon_capture_mois ?? 0;
  const unites = rev.unites.map((u) => ({ id: u.id, type: u.type, loyer: u.loyer, marche: u.marche, vacante: u.vacante, echeance: u.echeance,
    visee: !u.vacante && u.loyer < rp.seuil_vise * u.marche, repris: false, cible: u.loyer, mois_debut: null }));
  const visees = unites.filter((u) => u.visee);
  const cout = { compensation: 0, thermopompes: 0, indemnites: 0, renovations: 0, au_rythme: 0, total: 0 };
  const sorties = [];

  if (approche === 'gre_a_gre' || approche === 'rachat_bail') {
    // Hausse négociée avec le locataire en place : la part acceptée de la hausse visée.
    unites.forEach((u, i) => {
      const visee = rev.unites[i].cible;
      // Un logement vacant se reloue au marché; `vacants_au_marche: false` garde le comportement de la version 1.
      u.cible = u.vacante ? (rp.vacants_au_marche === false ? visee : u.marche) : u.loyer + (visee - u.loyer) * acceptation;
    });
  } else if (approche === 'reprise_renovation') {
    // Les logements visés les moins chers sont repris et reloués au marché; les autres ne bougent pas.
    const n = Math.min(visees.length, Math.round(visees.length * rev.capture_ecart * acceptation));
    const choisis = [...visees].sort((x, y) => x.loyer - y.loyer || String(x.id).localeCompare(String(y.id), 'fr', { numeric: true })).slice(0, n);
    const sansEcheance = choisis.filter((u) => moisDeCapture(u.echeance, a.acquisition.date_cloture) === null);
    choisis.forEach((u) => {
      u.repris = true;
      u.cible = u.marche;
      const m = moisDeCapture(u.echeance, a.acquisition.date_cloture);
      // Sans échéance connue, les reprises sont réparties également sur l'horizon.
      u.mois_debut = m !== null ? m : Math.max(1, Math.round((sansEcheance.indexOf(u) + 1) * Math.max(1, horizon) / (sansEcheance.length + 1)));
    });
    unites.filter((u) => u.vacante).forEach((u) => { u.cible = u.marche; });
  } else {
    unites.filter((u) => u.vacante).forEach((u) => { u.cible = u.marche; });
  }

  const hausse = unites.filter((u) => !u.vacante).reduce((s, u) => s + (u.cible - u.loyer), 0);
  if (approche === 'gre_a_gre' || approche === 'rachat_bail') {
    cout.compensation = (rp.compensation_mois ?? 0) * hausse;
    cout.au_rythme = cout.compensation;
  }
  if (approche === 'gre_a_gre') {
    const nombre = rp.thermopompes === 'toutes' ? unites.length : rp.thermopompes === 'visees' ? visees.length : 0;
    cout.thermopompes = nombre * (rp.cout_thermopompe ?? 0);
    if (cout.thermopompes > 0) sorties.push({ mois: Math.max(0, Math.round(rp.mois_thermopompes ?? 0)), montant: cout.thermopompes, nature: 'thermopompes' });
  }
  if (approche === 'reprise_renovation') {
    const repris = unites.filter((u) => u.repris);
    cout.indemnites = repris.length * (rp.indemnite_par_logement ?? 0);
    cout.renovations = repris.length * (rp.renovation_par_logement ?? 0);
    const parMois = new Map();
    for (const u of repris) parMois.set(u.mois_debut, (parMois.get(u.mois_debut) ?? 0) + (rp.indemnite_par_logement ?? 0) + (rp.renovation_par_logement ?? 0));
    for (const [mois, montant] of [...parMois.entries()].sort((x, y) => x[0] - y[0])) sorties.push({ mois, montant, nature: 'reprise' });
  }
  cout.total = cout.compensation + cout.thermopompes + cout.indemnites + cout.renovations;
  return {
    approche, taux_acceptation: acceptation, unites,
    logements_vises: visees.length, logements_repris: unites.filter((u) => u.repris).length,
    hausse_mensuelle: hausse, hausse_moyenne_par_logement_vise: visees.length > 0 ? hausse / visees.length : 0,
    loyers_cible_annuel: unites.reduce((s, u) => s + u.cible, 0) * 12,
    mois_vacance: rp.mois_vacance ?? 0,
    cout, sorties,
  };
}
