// Simulation mensuelle d'un scénario de financement sur 120 mois.
// Les événements d'un mois (déboursés de travaux, refinancement, renouvellement) surviennent en fin de mois.
import { tauxMensuel, paiementMensuel } from './hypotheque.mjs';
import { moisEntre } from './intrants.mjs';
import { exploitation, depensesReelles, depensesParPorte, rnnValeur } from './exploitation.mjs';
import { planRepositionnement } from './repositionnement.mjs';
import { capaciteEmprunt } from './financement.mjs';

const MOIS_TOTAL = 120;

function somme(tableau) {
  return tableau.reduce((s, x) => s + x, 0);
}

// Crée un prêt actif. `amortissementMois` = 0 : intérêts seulement.
function creerPret({ nom, genre, solde, taux, amortissementMois, termeMois, tauxRenouvellement, rembourseAuRefi, brutOrigine, paiementFixe }) {
  const pret = { nom, genre, solde, taux, amortissementMois, termeMois: termeMois || 0, moisDepuisDebut: 0,
    tauxRenouvellement: tauxRenouvellement ?? null, rembourseAuRefi, brutOrigine, paiement: 0 };
  recalculerPaiement(pret);
  // Prêt assumé : le paiement réel du prêteur l'emporte sur le paiement calculé.
  if (paiementFixe) pret.paiement = paiementFixe;
  return pret;
}

// Nombre de mois qu'il reste à un prêt d'après son paiement réel.
function moisRestants(solde, taux, paiement) {
  const i = tauxMensuel(taux);
  if (i <= 0) return Math.ceil(solde / paiement);
  return Math.ceil(-Math.log(1 - solde * i / paiement) / Math.log(1 + i));
}

function recalculerPaiement(pret) {
  pret.paiement = pret.amortissementMois > 0 ? paiementMensuel(pret.solde, pret.taux, pret.amortissementMois / 12) : 0;
}

// Service d'un mois : met le solde à jour et retourne { interets, capital }.
function servirUnMois(pret) {
  if (pret.solde <= 0) return { interets: 0, capital: 0 };
  if (pret.amortissementMois <= 0) return { interets: pret.solde * pret.taux / 12, capital: 0 };
  const interets = pret.solde * tauxMensuel(pret.taux);
  const capital = Math.max(0, Math.min(pret.solde, pret.paiement - interets));
  pret.solde -= capital;
  pret.amortissementMois = Math.max(1, pret.amortissementMois - 1);
  return { interets, capital };
}

function serviceAnnuelCourant(prets) {
  return somme(prets.map((p) => (p.amortissementMois > 0 ? p.paiement * 12 : p.solde * p.taux)));
}

export function simulerScenario(scenario, prix, ctx) {
  const { a, r, rev, calendrier, projet } = ctx;
  const plan = ctx.plan ?? planRepositionnement(rev, a, r);
  const tga = a.hypotheses.tga_evaluation;
  const logements = a.unites.length;
  const etapes = scenario.etapes ?? [];
  const refis = etapes.filter((e) => e.type === 'refinancement').sort((x, y) => x.mois - y.mois);
  const moisPremierRefi = refis.length > 0 ? refis[0].mois : null;
  const travaux = a.acquisition.travaux.map((t) => ({ montant: t.montant ?? 0, mois: Math.max(0, Math.round(t.mois ?? 0)) }));
  const estFinancable = (t) => moisPremierRefi === null || t.mois < moisPremierRefi;
  const travauxFinancables = somme(travaux.filter(estFinancable).map((t) => t.montant));
  const accessoiresMensuel = rev.accessoires_annuel / 12;
  const exploitationEnPlace = exploitation(rev.accessoires_annuel + rev.loyers_en_place_annuel, a, r);
  const rneEnPlace = exploitationEnPlace.rne;
  const fondsInclus = r.rnn?.fonds_remplacement_inclus !== false;

  // ---- Clôture -------------------------------------------------------------
  const prets = [];
  const pretsCloture = [];
  let balanceVente = 0;
  let fraisPreteurs = 0;
  let avancesCloture = 0;
  let partTravauxFinancee = 0;
  let pretTravaux = null;
  let capaciteCloture = null;
  const rcdVivable = r.reperes?.rcd_reel_vivable ?? null;
  for (const e of etapes.filter((x) => (x.mois ?? 0) === 0)) {
    if (e.type === 'balance_vente') {
      balanceVente += e.montant ?? 0;
      prets.push(creerPret({ nom: e.nom ?? 'Balance de vente', genre: 'balance_vente', solde: e.montant ?? 0, taux: e.taux ?? 0,
        amortissementMois: 0, rembourseAuRefi: e.rembourse_au_refinancement !== false, brutOrigine: e.montant ?? 0 }));
    } else if (e.type === 'pret_assume') {
      // Hypothèque du vendeur assumée : le solde tient lieu d'avance, le service est celui du prêt en place.
      const restant = e.paiement_mensuel ? moisRestants(e.solde, e.taux, e.paiement_mensuel) : e.amortissement_restant_mois;
      const echeanceMois = moisEntre(a.acquisition.date_cloture, e.echeance);
      const frais = e.frais ?? 0;
      fraisPreteurs += frais;
      avancesCloture += e.solde;
      const pret = creerPret({ nom: e.nom ?? 'Prêt assumé', genre: 'assume', solde: e.solde, taux: e.taux, amortissementMois: restant,
        termeMois: echeanceMois, tauxRenouvellement: e.taux_renouvellement, rembourseAuRefi: true, brutOrigine: e.solde,
        paiementFixe: e.paiement_mensuel ?? null });
      pret.echeanceMois = echeanceMois;
      prets.push(pret);
      pretsCloture.push({ nom: pret.nom, programme: null, assume: true, pret_brut: e.solde, avance_nette: e.solde, prime: 0, frais,
        taux: e.taux, amortissement_ans: restant / 12, contrainte: 'assumé', echeance_mois: echeanceMois, paiement_mensuel: pret.paiement });
    } else if (e.type === 'pret' && e.programme) {
      const prog = r.financement.programmes[e.programme];
      const cap = capaciteEmprunt({ rne: rneEnPlace, valeur: Math.min(prix, rnnValeur(exploitationEnPlace, r) / tga), programme: prog,
        rcd_reel_vise: e.rcd_reel_vise ?? null, rcd_vivable: rcdVivable });
      capaciteCloture = capaciteCloture ?? cap;
      avancesCloture += cap.avance_nette;
      prets.push(creerPret({ nom: e.nom ?? prog.nom, genre: 'pret', solde: cap.pret_brut, taux: prog.taux_reel,
        amortissementMois: prog.amortissement_ans * 12, termeMois: (e.terme_ans ?? 0) * 12,
        tauxRenouvellement: e.taux_renouvellement, rembourseAuRefi: true, brutOrigine: cap.pret_brut }));
      pretsCloture.push({ nom: e.nom ?? prog.nom, programme: e.programme, pret_brut: cap.pret_brut, avance_nette: cap.avance_nette,
        prime: cap.prime, frais: 0, taux: prog.taux_reel, amortissement_ans: prog.amortissement_ans, contrainte: cap.contrainte,
        plafond_rcd: cap.plafond_rcd, plafond_rpv: cap.plafond_rpv });
    } else if (e.type === 'pret') {
      const part = e.part_travaux_financee ?? 0;
      const avance = e.montant ?? (e.rpv_prix ?? 0) * prix;
      const engagement = avance + part * travauxFinancables;
      const frais = (e.frais_pct ?? 0) * engagement;
      fraisPreteurs += frais;
      avancesCloture += avance;
      const pret = creerPret({ nom: e.nom ?? 'Prêt d’acquisition', genre: 'pret', solde: avance, taux: e.taux ?? 0,
        amortissementMois: (e.amortissement_ans ?? 0) * 12, termeMois: 0, rembourseAuRefi: true, brutOrigine: engagement });
      prets.push(pret);
      if (part > 0 && pretTravaux === null) { pretTravaux = pret; partTravauxFinancee = part; }
      pretsCloture.push({ nom: pret.nom, programme: null, pret_brut: engagement, avance_nette: avance, prime: 0, frais,
        taux: e.taux ?? 0, amortissement_ans: e.amortissement_ans ?? 0, contrainte: 'RPV' });
    }
  }
  const sortieTravaux = (t) => {
    // Retourne la part payée par l'équité; la part financée augmente le solde du prêt.
    if (pretTravaux !== null && estFinancable(t) && prets.includes(pretTravaux)) {
      pretTravaux.solde += t.montant * partTravauxFinancee;
      recalculerPaiement(pretTravaux);
      return t.montant * (1 - partTravauxFinancee);
    }
    return t.montant;
  };
  // Sorties datées du programme de repositionnement (thermopompes, reprises) : payées par l'équité.
  const sortiesProgramme = (m) => somme(plan.sorties.filter((x) => x.mois === m).map((x) => x.montant));
  const travauxCloture = somme(travaux.filter((t) => t.mois === 0).map(sortieTravaux)) + sortiesProgramme(0);
  const miseDeFonds = prix + projet.frais_transaction + projet.mutation.droits + projet.courtage + fraisPreteurs
    + travauxCloture - avancesCloture - balanceVente;
  // Dette totale à la clôture, toutes dettes comprises : un prêt assumé, une balance de vente ou un 2e rang
  // échappent aux plafonds des programmes.
  const detteCloture = somme(prets.map((p) => p.solde));
  const serviceCloture = serviceAnnuelCourant(prets);

  // ---- Frais de négociation : décaissés au rythme de la hausse des loyers ----
  const loyersDepart = rev.loyers_en_place_annuel / 12;
  const hausses = calendrier.map((x, k) => Math.max(0, x - (k === 0 ? loyersDepart : calendrier[k - 1])));
  const hausseTotale = somme(hausses);
  const negociationDuMois = (m) => (hausseTotale > 0 ? projet.frais_negociation * hausses[m - 1] / hausseTotale
    : (m === 1 ? projet.frais_negociation : 0));

  // ---- Boucle mensuelle ------------------------------------------------------
  const pp = depensesParPorte(a, r);
  const reellesAnnuelles = depensesReelles(a);
  const baremesAnnuels = pp.entretien + pp.conciergerie + pp.fonds_remplacement;
  const P = r.projection;
  const fixesDeLAnnee = (annee) => reellesAnnuelles * Math.pow(1 + P.inflation_depenses_reelles, annee) + baremesAnnuels * Math.pow(1 + P.indexation_baremes, annee);
  // Ajout à la valeur quand le fonds de remplacement est exclu du RNN de valeur.
  const ajoutValeur = (annee) => (fondsInclus ? 0 : pp.fonds_remplacement * Math.pow(1 + P.indexation_baremes, annee));
  const pctVariable = r.depenses.gestion_pct_rbe + r.depenses.autres_pct_rbe;
  const M = { loyers: [], rbp: [], rbe: [], depenses: [], rne: [], service_dette: [], interets: [], capital: [],
    flux_exploitation: [], flux_equite: [-miseDeFonds], solde_dette: [somme(prets.map((p) => p.solde))] };
  const refinancements = [];
  let apportsApresCloture = 0;
  let pretFinal = null;
  let instantane12 = null;
  // Sans refinancement, la situation « stabilisée » se lit après la fin de la capture et après le dernier
  // renouvellement de taux connu dans l'horizon de détention, jamais avant le mois 12.
  const horizonMoisDetention = Math.min(MOIS_TOTAL, a.hypotheses.horizon_detention_ans * 12);
  const renouvellements = prets.filter((p) => p.termeMois > 0 && p.tauxRenouvellement !== null && p.termeMois < horizonMoisDetention).map((p) => p.termeMois + 1);
  const moisInstantane = Math.min(horizonMoisDetention, Math.max(12, Math.round(a.hypotheses.horizon_capture_mois ?? 0), ...renouvellements));

  for (let m = 1; m <= MOIS_TOTAL; m++) {
    const annee = Math.floor((m - 1) / 12);
    const facteurRevenus = Math.pow(1 + P.indexation_loyers, annee);
    const loyers = calendrier[m - 1] * facteurRevenus;
    const rbp = loyers + accessoiresMensuel * facteurRevenus;
    const rbe = rbp * (1 - r.depenses.vacance);
    const depenses = fixesDeLAnnee(annee) / 12 + pctVariable * rbe;
    const rne = rbe - depenses;
    // Rythme annuel du mois : sert au dimensionnement du refinancement et aux tests de stress.
    const instantaneDuMois = () => ({ rbp: rbp * 12, rbp_en_place: (loyersDepart + accessoiresMensuel) * 12 * facteurRevenus,
      depenses_fixes: fixesDeLAnnee(annee), ratio_depenses: rbe > 0 ? depenses / rbe : 0, ajout_valeur: ajoutValeur(annee) });
    let interets = 0;
    let capital = 0;
    for (const p of prets) {
      const s = servirUnMois(p);
      interets += s.interets;
      capital += s.capital;
      p.moisDepuisDebut += 1;
    }
    const service = interets + capital;
    const fluxExploitation = rne - service;

    // Événements de fin de mois.
    let sortiesCapital = negociationDuMois(m) + sortiesProgramme(m);
    for (const t of travaux.filter((x) => x.mois === m)) sortiesCapital += sortieTravaux(t);
    let encaisse = 0;
    for (const e of refis.filter((x) => x.mois === m)) {
      const prog = r.financement.programmes[e.programme];
      const rneRefi = rne * 12; // rythme annuel du mois, indexation comprise
      const base = e.base_rpv === 'cout_acquisition' ? 'cout_acquisition' : 'valeur_economique';
      const valeurEconomique = (rneRefi + ajoutValeur(annee)) / tga;
      const valeur = base === 'cout_acquisition' ? projet.cout_total : valeurEconomique;
      const cap = capaciteEmprunt({ rne: rneRefi, valeur, programme: prog, rcd_reel_vise: e.rcd_reel_vise ?? null, rcd_vivable: rcdVivable });
      const rembourses = prets.filter((p) => p.genre === 'pret' || p.genre === 'assume' || p.rembourseAuRefi);
      const avantEcheance = rembourses.some((p) => p.genre === 'assume' && m < p.echeanceMois);
      const soldes = somme(rembourses.map((p) => p.solde));
      for (const p of rembourses) prets.splice(prets.indexOf(p), 1);
      const frais = (e.frais ?? 0) + (e.penalite ?? 0);
      const encaisseRefi = cap.avance_nette - soldes - frais;
      encaisse += encaisseRefi;
      pretFinal = creerPret({ nom: e.nom ?? prog.nom, genre: 'pret', solde: cap.pret_brut, taux: prog.taux_reel,
        amortissementMois: prog.amortissement_ans * 12, termeMois: (e.terme_ans ?? 0) * 12,
        tauxRenouvellement: e.taux_renouvellement, rembourseAuRefi: true, brutOrigine: cap.pret_brut });
      prets.push(pretFinal);
      refinancements.push({ mois: m, programme: e.programme, nom: e.nom ?? prog.nom, rne: rneRefi, valeur, base_rpv: base,
        valeur_economique: valeurEconomique, capacite: cap, soldes_rembourses: soldes, frais, encaisse_liberee: encaisseRefi,
        taux_reel: prog.taux_reel, amortissement_ans: prog.amortissement_ans, avant_echeance_assume: avantEcheance,
        service_annuel_total: serviceAnnuelCourant(prets), instantane: instantaneDuMois() });
    }
    // Renouvellement de terme : nouveau taux s'il est précisé, paiement recalculé sur le solde.
    for (const p of prets) {
      if (p.termeMois > 0 && p.moisDepuisDebut > 0 && p.moisDepuisDebut % p.termeMois === 0 && p.tauxRenouvellement !== null) {
        p.taux = p.tauxRenouvellement;
        recalculerPaiement(p);
        if (p.genre === 'assume') p.termeMois = 0; // un seul renouvellement modélisé pour le prêt assumé
      }
    }
    apportsApresCloture += sortiesCapital;
    M.loyers.push(loyers); M.rbp.push(rbp); M.rbe.push(rbe); M.depenses.push(depenses); M.rne.push(rne);
    M.service_dette.push(service); M.interets.push(interets); M.capital.push(capital);
    M.flux_exploitation.push(fluxExploitation);
    M.flux_equite.push(fluxExploitation - sortiesCapital + encaisse);
    M.solde_dette.push(somme(prets.map((p) => p.solde)));
    if (m === moisInstantane) {
      const principal = prets.filter((p) => p.genre === 'pret' || p.genre === 'assume');
      instantane12 = { rne: rne * 12, instantane: instantaneDuMois(), service: serviceAnnuelCourant(prets), solde: M.solde_dette[m],
        brut: somme(principal.map((p) => p.brutOrigine)), taux: principal[0]?.taux ?? 0,
        amortissementAns: principal[0] ? Math.round((principal[0].amortissementMois + (principal[0].amortissementMois > 0 ? m : 0)) / 12) : 0,
        serviceAutres: somme(prets.filter((p) => p.genre === 'balance_vente').map((p) => p.solde * p.taux)) };
    }
  }

  // ---- Tableau annuel ---------------------------------------------------------
  const annuel = [];
  let cumul = 0;
  for (let an = 1; an <= MOIS_TOTAL / 12; an++) {
    const de = (an - 1) * 12;
    const tranche = (t) => somme(t.slice(de, de + 12));
    const rne = tranche(M.rne);
    const service = tranche(M.service_dette);
    const flux = rne - service;
    cumul += flux;
    const solde = M.solde_dette[an * 12];
    annuel.push({ an, rbp: tranche(M.rbp), rbe: tranche(M.rbe), depenses: tranche(M.depenses), rne, service_dette: service,
      interets: tranche(M.interets), capital: tranche(M.capital), flux, flux_cumule: cumul, solde_dette: solde,
      rcd: service > 0 ? rne / service : 0, valeur: (rne + ajoutValeur(an - 1)) / tga, equite: (rne + ajoutValeur(an - 1)) / tga - solde });
  }

  // ---- Équité et situation stabilisée ----------------------------------------
  const refi = refinancements[0] ?? null;
  const finPortage = refi ? refi.mois : moisInstantane;
  const portage = somme(M.flux_exploitation.slice(0, finPortage).map((x) => Math.min(0, x)));
  const equiteTotale = miseDeFonds + apportsApresCloture;
  const encaisseLiberee = refi ? refi.encaisse_liberee : 0;
  const rneStab = refi ? refi.rne : instantane12.rne;
  const serviceStab = refi ? refi.service_annuel_total : instantane12.service;
  const valeurRefi = (rneStab + (refi ?? instantane12).instantane.ajout_valeur) / tga;
  const detteRefi = refi ? M.solde_dette[refi.mois] : instantane12.solde;
  const argentQuiReste = equiteTotale - encaisseLiberee;
  const fluxStab = rneStab - serviceStab;

  return {
    id: scenario.id, nom: scenario.nom, base: scenario.base === true,
    cloture: { prets: pretsCloture, balance_vente: balanceVente, frais_preteurs: fraisPreteurs, mise_de_fonds: miseDeFonds,
      dette_totale: detteCloture, service_annuel: serviceCloture,
      rcd: serviceCloture > 0 ? rneEnPlace / serviceCloture : null, rpv: prix > 0 ? detteCloture / prix : null },
    refinancement: refi,
    refinancements,
    ajout_valeur_par_an: Array.from({ length: MOIS_TOTAL / 12 }, (_, k) => ajoutValeur(k)),
    mensuel: M,
    annuel,
    equite: {
      mise_de_fonds: miseDeFonds, apports_apres_cloture: apportsApresCloture, equite_totale: equiteTotale,
      portage_transitoire: portage, reserve_suggeree: -portage * 1.3,
      encaisse_liberee: encaisseLiberee, argent_qui_reste: argentQuiReste,
      valeur_au_refinancement: valeurRefi, equite_au_refinancement: valeurRefi - detteRefi,
      valeur_creee: valeurRefi - detteRefi - argentQuiReste,
    },
    stabilise: {
      rne: rneStab, service_annuel: serviceStab, rcd: serviceStab > 0 ? rneStab / serviceStab : 0, flux: fluxStab,
      flux_par_porte_mois: logements > 0 ? fluxStab / logements / 12 : 0,
      pret_brut: refi ? refi.capacite.pret_brut : instantane12.brut,
      pret_vivable: refi ? refi.capacite.pret_vivable : (capaciteCloture ? capaciteCloture.pret_vivable : null),
      taux_reel: refi ? refi.taux_reel : instantane12.taux,
      amortissement_ans: refi ? refi.amortissement_ans : instantane12.amortissementAns,
      service_autres: refi ? refi.service_annuel_total - refi.capacite.service_annuel : instantane12.serviceAutres,
      rbp: (refi ?? instantane12).instantane.rbp, rbp_en_place: (refi ?? instantane12).instantane.rbp_en_place,
      depenses_fixes: (refi ?? instantane12).instantane.depenses_fixes, ratio_depenses: (refi ?? instantane12).instantane.ratio_depenses,
      sans_dette: serviceStab <= 0,
      contrainte: refi ? refi.capacite.contrainte : (pretsCloture[0]?.contrainte ?? 'RPV'),
      mois: refi ? refi.mois : moisInstantane,
    },
  };
}
