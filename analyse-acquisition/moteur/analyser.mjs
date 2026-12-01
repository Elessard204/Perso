// Point d'entrée du moteur : analyser(analyse, reglesDefaut) → résultats complets.
import { preparer } from './intrants.mjs';
import { analyserRevenus, calendrierLoyers } from './revenus.mjs';
import { niveauxCapture, indicateurs } from './exploitation.mjs';
import { compteProjet } from './projet.mjs';
import { planRepositionnement } from './repositionnement.mjs';
import { simulerScenario } from './scenario.mjs';
import { rendement } from './rendement.mjs';
import { stress, reserveStress } from './stress.mjs';
import { contextePrix, paliersDePrix, prixDeLEchelle, sensibilitePrix, tableauCroise } from './prix.mjs';
import { score, signaux, echellePrix, reperes, sansCapital } from './decision.mjs';
import { partagePourScenario } from './partenaires.mjs';

// Tout ce qui dépend des hypothèses de l'analyse, mais pas du prix.
function monter(a, r) {
  const rev = analyserRevenus(a, r);
  const plan = planRepositionnement(rev, a, r);
  const calendrier = calendrierLoyers(rev, a, r, plan);
  const niveaux = niveauxCapture(rev, a, r);
  const contexte = contextePrix(rev, plan, a, r);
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
  return { rev, plan, calendrier, niveaux, contexte, calculer };
}

function copieProfonde(x) {
  return JSON.parse(JSON.stringify(x));
}

export function analyser(analyse, reglesDefaut) {
  const { a, r } = preparer(analyse, reglesDefaut);
  const m = monter(a, r);
  const { rev, plan, niveaux, contexte, calculer } = m;
  const paliers = paliersDePrix(contexte);
  const cible = paliers.find((p) => p.code === 'cible');

  // Prix analysé : le prix visé, sinon le prix demandé, sinon le prix cible proposé par la règle des écarts.
  let prixAnalyse = a.acquisition.prix_vise ?? a.acquisition.prix_demande ?? null;
  let origine = a.acquisition.prix_vise ? 'vise' : a.acquisition.prix_demande ? 'demande' : 'propose';
  if (prixAnalyse === null) {
    if (!(cible.prix > 0)) {
      throw new Error('Aucun prix ne peut être proposé : les coûts de repositionnement et de travaux dépassent la valeur stabilisée. Donner un prix visé ou revoir les hypothèses.');
    }
    prixAnalyse = Math.round(cible.prix);
  }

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

  // Repères et prix de contrôle : cherchés autour des paliers (ou du prix analysé si la règle ne dégage aucun prix).
  const ancreBasse = paliers[0].prix > 0 ? paliers[0].prix : prixAnalyse;
  const ancreHaute = Math.max(paliers[2].prix, prixAnalyse);
  const bornes = { bas: 0.5 * Math.min(ancreBasse, prixAnalyse), haut: 1.3 * ancreHaute };
  const listeReperes = reperes(a, r, calculerAuPrix, prixAnalyse, bornes);
  const repereTri = listeReperes.find((x) => x.code === 'tri');
  const triVise = repereTri.seuil;

  // Chaque palier est passé dans le moteur complet : les taux d'intérêt le qualifient sans le déplacer.
  const paliersComplets = paliers.map((p) => {
    if (!(p.prix > 0)) return { ...p, financier: null, reperes_respectes: { rcd: false, tri: false } };
    const c = calculerAuPrix(Math.round(p.prix));
    const st = c.sim.stabilise;
    return { ...p,
      financier: { mise_de_fonds: c.sim.equite.mise_de_fonds, equite_totale: c.sim.equite.equite_totale, argent_qui_reste: c.sim.equite.argent_qui_reste,
        rcd_reel: st.rcd, valeur_creee: c.sim.equite.valeur_creee, tri: c.rend.tri, multiple: c.rend.multiple, rcd_cloture: c.sim.cloture.rcd },
      reperes_respectes: { rcd: st.sans_dette || st.rcd >= r.reperes.rcd_refinancement_min, tri: sansCapital(c) || (c.rend.tri !== null && c.rend.tri >= triVise) } };
  });

  const contexteAvec = (modifier) => { const b = copieProfonde(a); modifier(b); return monter(b, r).contexte; };

  // Test d'acceptation : même prix, même scénario, à 70 %, 85 % et 100 % de la hausse visée.
  let testAcceptation = null;
  if (a.repositionnement.approche !== 'aucun') {
    testAcceptation = r.repositionnement.acceptations_test.map((taux) => {
      const b = copieProfonde(a);
      b.repositionnement.taux_acceptation = taux;
      const mb = monter(b, r);
      const c = mb.calculer(b.scenarios.find((s) => s.base === true), prixAnalyse);
      return { taux, rnn_stabilise: mb.contexte.rnn_stabilise, prix_cible: paliersDePrix(mb.contexte).find((p) => p.code === 'cible').prix,
        cout_programme: mb.plan.cout.total, rcd_reel: c.sim.stabilise.rcd, tri: c.rend.tri, valeur_creee: c.sim.equite.valeur_creee };
    });
  }

  const rcdSousUn = !base.sim.stabilise.sans_dette && base.sim.stabilise.rcd < 1;
  return {
    version: 2,
    prix_analyse: prixAnalyse,
    immeuble: { nom: a.immeuble.nom ?? '', adresse: a.immeuble.adresse ?? '', municipalite: a.immeuble.municipalite ?? '', logements: a.unites.length,
      marche: a.immeuble.marche },
    hypotheses: { tga_evaluation: a.hypotheses.tga_evaluation, tga_sortie: a.hypotheses.tga_sortie, capture_ecart: rev.capture_ecart,
      // Part du marché réellement visée par le plan (logements vacants, reprises et acceptation compris).
      capture_cible: rev.loyers_potentiel_annuel > 0 ? plan.loyers_cible_annuel / rev.loyers_potentiel_annuel : 0, horizon_capture_mois: a.hypotheses.horizon_capture_mois, horizon_detention_ans: a.hypotheses.horizon_detention_ans,
      ecarts_pdb: a.hypotheses.ecarts_pdb },
    defauts: a.defauts,
    revenus: rev,
    repositionnement: plan,
    niveaux,
    tableau_croise: tableauCroise(rev, plan, a, r),
    indicateurs: base.ind,
    projet: base.projet,
    prix: {
      rnn_stabilise: contexte.rnn_stabilise, rnn_en_place: contexte.rnn_en_place, tga_sortie: contexte.tga_sortie,
      cout_repositionnement: contexte.cout_repositionnement, travaux: contexte.travaux,
      paliers: paliersComplets, origine_prix_analyse: origine,
      tri_vise: triVise, prix_controle_tri: repereTri.sans_limite ? null : repereTri.prix_max, prix_controle_sans_limite: repereTri.sans_limite,
      sensibilite: sensibilitePrix(contexte, plan, r, contexteAvec),
    },
    test_acceptation: testAcceptation,
    scenarios,
    id_scenario_base: scenarioBase.id,
    echelle_prix: echellePrix(prixDeLEchelle(paliers, a, r), contexte, calculerAuPrix),
    reperes: listeReperes,
    signaux: signaux({ sim: base.sim, lignesStress: base.lignesStress, rev, prix: prixAnalyse, ecartRegle24, paliers, prixControle: repereTri, valeurEnPlace: niveaux[0].valeur }, a, r, reglesDefaut),
    garde_fou: {
      favorable_interdit: rcdSousUn,
      raison: rcdSousUn ? 'Le RCD réel après refinancement du scénario de base est sous 1,00 au prix analysé : aucune recommandation favorable à ce prix.' : null,
    },
    regles: r,
  };
}
