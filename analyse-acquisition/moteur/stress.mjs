// Scénarios de stress, calculés sur la situation stabilisée (au mois du refinancement, indexation comprise).
import { constanteHypothecaire } from './hypotheque.mjs';

export function stress(sim, ctx) {
  const { r } = ctx;
  const st = sim.stabilise;
  const choc = r.stress;
  const pctVariable = r.depenses.gestion_pct_rbe + r.depenses.autres_pct_rbe;
  const rneDe = (rbp, vacance) => rbp * (1 - vacance) * (1 - pctVariable) - st.depenses_fixes;
  const serviceBase = st.service_annuel;
  const serviceTaux = st.pret_brut * constanteHypothecaire(st.taux_reel + choc.hausse_taux, st.amortissement_ans) + st.service_autres;
  const ligne = (code, etiquette, rne, service) => ({ code, etiquette, rne, service, rcd: service > 0 ? rne / service : 0, flux: rne - service });
  return [
    ligne('base', 'Scénario de base — capture atteinte', st.rne, serviceBase),
    ligne('loyers', `Loyers en baisse de ${Math.round(choc.baisse_loyers * 100)} %`, rneDe(st.rbp * (1 - choc.baisse_loyers), r.depenses.vacance), serviceBase),
    ligne('vacance', `Vacance de crise à ${Math.round(choc.vacance_crise * 100)} %`, rneDe(st.rbp, choc.vacance_crise), serviceBase),
    ligne('taux', `Hausse de taux de ${Math.round(choc.hausse_taux * 100)} points au renouvellement`, st.rne, serviceTaux),
    ligne('capture_echouee', 'Capture échouée — loyers demeurés en place', rneDe(st.rbp_en_place, r.depenses.vacance), serviceBase),
    ligne('combine', 'Combiné — loyers, vacance et taux', rneDe(st.rbp * (1 - choc.baisse_loyers), choc.vacance_crise), serviceTaux),
  ];
}

// Réserve de liquidités suggérée : trois ans du déficit du scénario combiné.
export function reserveStress(lignes) {
  const combine = lignes.find((l) => l.code === 'combine');
  return combine ? Math.max(0, -combine.flux * 3) : 0;
}
