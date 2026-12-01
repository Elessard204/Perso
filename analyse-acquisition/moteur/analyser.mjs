// Point d'entrée du moteur : analyser(analyse, reglesDefaut) → résultats complets.
import { preparer } from './intrants.mjs';
import { analyserRevenus, calendrierLoyers } from './revenus.mjs';
import { niveauxCapture, sensibiliteValeur, indicateurs } from './exploitation.mjs';
import { compteProjet } from './projet.mjs';
import { planRepositionnement } from './repositionnement.mjs';
import { simulerScenario } from './scenario.mjs';
import { rendement } from './rendement.mjs';
import { stress, reserveStress } from './stress.mjs';
import { score, signaux, echellePrix, reperes, prixCible } from './decision.mjs';
import { partagePourScenario } from './partenaires.mjs';

export function analyser(analyse, reglesDefaut) {
  const { a, r } = preparer(analyse, reglesDefaut);
  const prixAnalyse = a.acquisition.prix_vise ?? a.acquisition.prix_demande;
  const rev = analyserRevenus(a, r);
  const plan = planRepositionnement(rev, a, r);
  const calendrier = calendrierLoyers(rev, a, r, plan);
  const niveaux = niveauxCapture(rev, a, r);

  // Calcul complet d'un scénario à un prix donné.
  const calculer = (scenario, prix) => {
    const projet = compteProjet(prix, rev, a, r, plan);
    const ctx = { a, r, rev, calendrier, projet, plan };
    const sim = simulerScenario(scenario, prix, ctx);
    const rend = rendement(sim, ctx);
    const lignesStress = stress(sim, ctx);
    const ind = indicateurs(niveaux[0], prix, a);
    return { projet, ctx, sim, rend, lignesStress, ind };
  };

  const scenarioBase = a.scenarios.find((s) => s.base === true);
  const memo = new Map();
  const calculerAuPrix = (prix) => {
    if (!memo.has(prix)) memo.set(prix, calculer(scenarioBase, prix));
    return memo.get(prix);
  };

  const scenarios = a.scenarios.map((s) => {
    const c = s === scenarioBase ? calculerAuPrix(prixAnalyse) : calculer(s, prixAnalyse);
    return { ...c.sim, rendement: c.rend, stress: c.lignesStress, reserve_stress: reserveStress(c.lignesStress),
      score: score(c.sim, c.rend, c.lignesStress, rev, c.ind, prixAnalyse, c.ctx),
      partenaires: a.partenaires ? partagePourScenario(c.sim, c.rend, prixAnalyse, a.partenaires) : null };
  });

  const base = calculerAuPrix(prixAnalyse);
  // Règle des 24 mois : écart d'encaisse libérée si la base du RPV devenait le coût d'acquisition.
  let ecartRegle24 = null;
  if (base.sim.refinancement && base.sim.refinancement.base_rpv === 'valeur_economique') {
    const variante = { ...scenarioBase, etapes: scenarioBase.etapes.map((e) => (e.type === 'refinancement' ? { ...e, base_rpv: 'cout_acquisition' } : e)) };
    const v24 = calculer(variante, prixAnalyse);
    ecartRegle24 = v24.sim.refinancement.encaisse_liberee - base.sim.refinancement.encaisse_liberee;
  }

  const rcdSousUn = !base.sim.stabilise.sans_dette && base.sim.stabilise.rcd < 1;
  return {
    version: 1,
    prix_analyse: prixAnalyse,
    immeuble: { nom: a.immeuble.nom ?? '', adresse: a.immeuble.adresse ?? '', municipalite: a.immeuble.municipalite ?? '', logements: a.unites.length },
    revenus: rev,
    repositionnement: plan,
    niveaux,
    sensibilite_valeur: sensibiliteValeur(niveaux, r),
    indicateurs: base.ind,
    projet: base.projet,
    scenarios,
    id_scenario_base: scenarioBase.id,
    echelle_prix: echellePrix(a, r, calculerAuPrix),
    reperes: reperes(a, r, calculerAuPrix, prixAnalyse),
    prix_cible: prixCible(a, r, niveaux, calculerAuPrix),
    signaux: signaux({ sim: base.sim, lignesStress: base.lignesStress, rev, prix: prixAnalyse, ecartRegle24 }, a, r, reglesDefaut),
    garde_fou: {
      favorable_interdit: rcdSousUn,
      raison: rcdSousUn ? 'Le RCD réel après refinancement du scénario de base est sous 1,00 au prix analysé : aucune recommandation favorable à ce prix.' : null,
    },
    regles: r,
  };
}
