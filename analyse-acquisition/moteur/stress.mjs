// Scénarios de stress, calculés sur la situation stabilisée (après refinancement).
import { exploitation } from './exploitation.mjs';
import { constanteHypothecaire } from './hypotheque.mjs';

export function stress(sim, ctx) {
  const { a, r, rev } = ctx;
  const st = sim.stabilise;
  const choc = r.stress;
  const serviceBase = st.service_annuel;
  const serviceTaux = st.pret_brut * constanteHypothecaire(st.taux_reel + choc.hausse_taux, st.amortissement_ans) + st.service_autres;
  const rneLoyers = exploitation(st.rbp * (1 - choc.baisse_loyers), a, r).rne;
  const rneVacance = exploitation(st.rbp, a, r, choc.vacance_crise).rne;
  const rneEnPlace = exploitation(rev.accessoires_annuel + rev.loyers_en_place_annuel, a, r).rne;
  const rneCombine = exploitation(st.rbp * (1 - choc.baisse_loyers), a, r, choc.vacance_crise).rne;
  const ligne = (code, etiquette, rne, service) => ({ code, etiquette, rne, service, rcd: service > 0 ? rne / service : 0, flux: rne - service });
  return [
    ligne('base', 'Scénario de base — capture atteinte', st.rne, serviceBase),
    ligne('loyers', `Loyers en baisse de ${Math.round(choc.baisse_loyers * 100)} %`, rneLoyers, serviceBase),
    ligne('vacance', `Vacance de crise à ${Math.round(choc.vacance_crise * 100)} %`, rneVacance, serviceBase),
    ligne('taux', `Hausse de taux de ${Math.round(choc.hausse_taux * 100)} points au renouvellement`, st.rne, serviceTaux),
    ligne('capture_echouee', 'Capture échouée — loyers demeurés en place', rneEnPlace, serviceBase),
    ligne('combine', 'Combiné — loyers, vacance et taux', rneCombine, serviceTaux),
  ];
}

// Réserve de liquidités suggérée : trois ans du déficit du scénario combiné.
export function reserveStress(lignes) {
  const combine = lignes.find((l) => l.code === 'combine');
  return combine ? Math.max(0, -combine.flux * 3) : 0;
}
