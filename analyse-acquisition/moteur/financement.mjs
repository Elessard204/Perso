// Capacité d'emprunt selon un programme : le moindre du plafond RCD (au taux de test), du plafond RPV
// et, s'il est demandé, du plafond RCD au taux réel.
// Convention : les plafonds s'appliquent au prêt brut, prime d'assurance incluse.
import { constanteHypothecaire } from './hypotheque.mjs';

export function capaciteEmprunt({ rne, valeur, programme, rcd_reel_vise = null, rcd_vivable = null }) {
  const p = programme;
  const constanteTest = constanteHypothecaire(p.taux_test, p.amortissement_ans);
  const constanteReelle = constanteHypothecaire(p.taux_reel, p.amortissement_ans);
  const plafondAu = (ratio, constante) => (rne > 0 && ratio > 0 && constante > 0 ? rne / (ratio * constante) : 0);
  const plafond_rcd = plafondAu(p.rcd_min, constanteTest);
  const plafond_rpv = Math.max(0, valeur) * p.rpv;
  const plafond_rcd_reel = rcd_reel_vise !== null && rcd_reel_vise !== undefined ? plafondAu(rcd_reel_vise, constanteReelle) : null;
  let pret_brut = Math.max(0, Math.min(plafond_rcd, plafond_rpv));
  let contrainte = plafond_rcd <= plafond_rpv ? 'RCD' : 'RPV';
  if (plafond_rcd_reel !== null && plafond_rcd_reel < pret_brut) { pret_brut = plafond_rcd_reel; contrainte = 'RCD réel'; }
  const avance_nette = pret_brut / (1 + p.prime);
  const service_annuel = pret_brut * constanteReelle;
  // Prêt « vivable » : celui qui laisse le RCD repère au taux réel, sans jamais dépasser le prêt retenu.
  const pret_vivable = rcd_vivable !== null && rcd_vivable !== undefined ? Math.min(pret_brut, plafondAu(rcd_vivable, constanteReelle)) : pret_brut;
  const serviceVivable = pret_vivable * constanteReelle;
  return {
    plafond_rcd, plafond_rpv, plafond_rcd_reel, pret_brut,
    prime: pret_brut - avance_nette,
    avance_nette,
    contrainte,
    service_annuel,
    rcd_reel: service_annuel > 0 && rne > 0 ? rne / service_annuel : 0,
    pret_vivable,
    rcd_reel_vivable: serviceVivable > 0 && rne > 0 ? rne / serviceVivable : 0,
  };
}
