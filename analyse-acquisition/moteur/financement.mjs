// Capacité d'emprunt selon un programme : le moindre du plafond RCD et du plafond RPV.
// Convention : les deux plafonds s'appliquent au prêt brut, prime d'assurance incluse.
import { constanteHypothecaire } from './hypotheque.mjs';

export function capaciteEmprunt({ rne, valeur, programme }) {
  const p = programme;
  const constanteTest = constanteHypothecaire(p.taux_test, p.amortissement_ans);
  const plafond_rcd = rne > 0 && constanteTest > 0 ? rne / (p.rcd_min * constanteTest) : 0;
  const plafond_rpv = Math.max(0, valeur) * p.rpv;
  const pret_brut = Math.max(0, Math.min(plafond_rcd, plafond_rpv));
  const avance_nette = pret_brut / (1 + p.prime);
  const service_annuel = pret_brut * constanteHypothecaire(p.taux_reel, p.amortissement_ans);
  return {
    plafond_rcd, plafond_rpv, pret_brut,
    prime: pret_brut - avance_nette,
    avance_nette,
    contrainte: plafond_rcd <= plafond_rpv ? 'RCD' : 'RPV',
    service_annuel,
    rcd_reel: service_annuel > 0 && rne > 0 ? rne / service_annuel : 0,
  };
}
