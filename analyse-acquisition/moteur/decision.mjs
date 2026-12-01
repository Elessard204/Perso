// Aide à la décision : score 2L, signaux, échelle de prix, repères et prix cible.
import { moisDeCapture } from './revenus.mjs';
import { reglesPerimees } from './intrants.mjs';
import { rendementSurCout, ecartPdb, verdictPrix } from './prix.mjs';
import { capaciteEmprunt } from './financement.mjs';

function entre(x, min, max) {
  return Math.max(min, Math.min(max, x));
}

const VERDICTS = ['ACHAT FORT', 'SOLIDE', 'MARGINAL', 'FAIBLE', 'PASSER'];

// Nombre de baux d'unités louées qui échoient dans l'horizon de capture.
export function bauxEcheantDansHorizon(rev, a) {
  const horizon = a.hypotheses.horizon_capture_mois ?? 0;
  return rev.unites.filter((u) => {
    if (u.vacante) return false;
    const m = moisDeCapture(u.echeance, a.acquisition.date_cloture);
    return m !== null && m <= horizon;
  }).length;
}

// Score 2L sur 100 (pondération du Cruncher de juillet 2026) avec garde-fou sur le RCD.
export function score(sim, rend, lignesStress, rev, ind, prix, ctx) {
  const { a, r } = ctx;
  const max = r.score.max;
  const tga = a.hypotheses.tga_evaluation;
  const rbpEnPlace = rev.accessoires_annuel + rev.loyers_en_place_annuel;
  const rbpPlein = rev.accessoires_annuel + rev.loyers_potentiel_annuel;
  const logements = a.unites.length;
  const ratioDepenses = sim.stabilise.ratio_depenses;
  const combine = lignesStress.find((l) => l.code === 'combine');
  const potentiel = entre(rbpEnPlace > 0 ? (rbpPlein - rbpEnPlace) / rbpEnPlace * 160 : 0, 0, 13)
    + entre(logements > 0 ? bauxEcheantDansHorizon(rev, a) / logements * 7 : 0, 0, 7);
  const criteres = [
    { code: 'prix', etiquette: 'Prix payé contre valeur', max: max.prix,
      points: entre(12.5 + (ind.tga_acquisition - tga) / tga * 100, 0, max.prix),
      lecture: 'TGA d’acquisition comparé au TGA d’évaluation.' },
    { code: 'potentiel', etiquette: 'Potentiel de repositionnement', max: max.potentiel,
      points: entre(potentiel, 0, max.potentiel),
      lecture: 'Écart au marché, pondéré par les baux qui échoient dans l’horizon.' },
    { code: 'rcd', etiquette: 'Couverture de la dette', max: max.rcd,
      points: sim.stabilise.sans_dette ? max.rcd : entre((sim.stabilise.rcd - 0.85) / 0.5 * max.rcd, 0, max.rcd),
      lecture: 'RCD réel après refinancement. Sous 1,00, l’immeuble ne paie pas sa dette.' },
    { code: 'levier', etiquette: 'Levier de financement obtenu', max: max.levier,
      points: entre(prix > 0 ? (sim.stabilise.pret_brut / prix - 0.55) / 0.3 * max.levier : 0, 0, max.levier),
      lecture: 'Prêt stabilisé ÷ prix payé.' },
    { code: 'flux', etiquette: 'Flux de trésorerie', max: max.flux,
      points: entre((sim.stabilise.flux_par_porte_mois + 40) / 140 * max.flux, 0, max.flux),
      lecture: 'Par porte, par mois, une fois stabilisé.' },
    { code: 'efficacite', etiquette: 'Efficacité d’exploitation', max: max.efficacite,
      points: entre((0.42 - ratioDepenses) / 0.18 * max.efficacite, 0, max.efficacite),
      lecture: 'Ratio de dépenses sur le revenu brut effectif.' },
    { code: 'stress', etiquette: 'Résilience au stress', max: max.stress,
      points: sim.stabilise.sans_dette ? max.stress : entre(((combine?.rcd ?? 0) - 0.7) / 0.4 * max.stress, 0, max.stress),
      lecture: 'RCD au scénario combiné.' },
    { code: 'rendement', etiquette: 'Rendement projeté', max: max.rendement,
      points: rend.tri === null ? 0 : entre((rend.tri - 0.06) / 0.16 * max.rendement, 0, max.rendement),
      lecture: 'TRI sur l’horizon de détention.' },
  ];
  const total = criteres.reduce((s, c) => s + c.points, 0);
  const seuils = r.score.seuils_verdict;
  let rang = seuils.findIndex((s) => total >= s);
  if (rang === -1) rang = VERDICTS.length - 1;
  let plafonne = false;
  let raison_plafond = null;
  if (!sim.stabilise.sans_dette && sim.stabilise.rcd < 1 && rang < 2) {
    rang = 2;
    plafonne = true;
    raison_plafond = 'RCD réel après refinancement sous 1,00 : le verdict est plafonné à « MARGINAL ».';
  }
  return { total, max_total: criteres.reduce((t, c) => t + c.max, 0), verdict: VERDICTS[rang], plafonne, raison_plafond, criteres };
}

const RANG_GRAVITE = { critique: 0, eleve: 1, moyen: 2, info: 3 };

// Signaux chiffrés tirés des résultats du scénario de base.
const QUI_TRANCHE = {
  rcd_refinancement_sous_1: 'Courtier hypothécaire', refinancement_deficitaire: 'Courtier hypothécaire',
  echeances_manquantes: 'Vendeur ou courtier immobilier', capture_echouee_sous_1: 'Progim', taux_renouvellement_sous_1: 'Courtier hypothécaire',
  portage_negatif: '2L Capital', valeur_creee_negative: '2L Capital', regle_24_mois: 'Courtier hypothécaire et SCHL',
  anciennete_manquante: 'Vendeur, puis avocat en droit du logement', evaluation_manquante: 'Vendeur', prix_au_dessus_evaluation: 'Municipalité',
  depense_manquante: 'Vendeur', contrainte_rcd: '2L Capital', unites_vacantes: 'Progim', regles_perimees: 'Courtier hypothécaire',
  refinancement_avant_capture: 'Courtier hypothécaire', prix_sous_valeur_en_place: '2L Capital',
  prix_residuel_negatif: '2L Capital', dette_cloture_tendue: 'Courtier hypothécaire', remboursement_anticipe: 'Prêteur en place',
  manque_a_financer: '2L Capital', prix_controle_plus_bas: '2L Capital', ratio_depenses_sous_plancher: 'Souscripteur SCHL, par le courtier',
  entente_a_valider: 'Avocat en droit du logement', acceptation_incertaine: 'Progim',
};

export function signaux({ sim, lignesStress, rev, prix, ecartRegle24, paliers, prixControle, valeurEnPlace = null }, a, r, reglesDefaut) {
  const cibleValeur = paliers ? paliers.find((p) => p.code === 'cible') : null;
  const s = [];
  const ajouter = (code, gravite, message, action, valeur = null, unite = null) => s.push({ code, gravite, message, action, valeur, unite, qui_tranche: QUI_TRANCHE[code] ?? '2L Capital' });
  const approche = a.repositionnement.approche;
  const ligne = (code) => lignesStress.find((l) => l.code === code);
  const louees = rev.unites.filter((u) => !u.vacante);

  const endette = !sim.stabilise.sans_dette;
  if (endette && sim.stabilise.rcd < 1) {
    ajouter('rcd_refinancement_sous_1', 'critique',
      'Le RCD réel après refinancement est sous 1,00 : l’immeuble ne couvre pas son service de dette.',
      'Baisser le prix, réduire le prêt ou revoir le montage avant toute offre.', sim.stabilise.rcd, 'ratio');
  }
  for (const refi of sim.refinancements.filter((x) => x.encaisse_liberee < 0)) {
    ajouter('refinancement_deficitaire', 'critique',
      `Le refinancement du mois ${refi.mois} ne couvre pas la dette à rembourser : il faut réinjecter du capital.`,
      'Prévoir cette injection dans la mise de fonds ou revoir le montage.', refi.encaisse_liberee, 'argent');
  }
  const sansEcheance = louees.filter((u) => !u.echeance).length;
  if (sansEcheance > 0) {
    // Critique quand le calendrier dépend des échéances (rachats de bail, reprise); moyen en gré à gré.
    ajouter('echeances_manquantes', approche === 'rachat_bail' || approche === 'reprise_renovation' ? 'critique' : 'moyen',
      'Des baux n’ont pas de date d’échéance au dossier : le calendrier de capture des loyers n’est pas défendable.',
      'Exiger du courtier l’échéance de chaque bail; d’ici là, retenir un scénario de capture prudent.', sansEcheance, 'unites');
  }
  if (endette && ligne('capture_echouee').rcd < 1) {
    ajouter('capture_echouee_sous_1', 'eleve',
      'Si les loyers restent à leur niveau actuel, l’immeuble ne couvre pas la dette du refinancement.',
      'Le montage dépend entièrement de la capture : valider la faisabilité bail par bail.', ligne('capture_echouee').rcd, 'ratio');
  }
  if (endette && ligne('taux').rcd < 1) {
    ajouter('taux_renouvellement_sous_1', 'eleve',
      'Une hausse de taux au renouvellement fait passer le RCD sous 1,00.',
      'Prévoir une réserve ou un terme plus long; le taux n’est pas fixe sur l’amortissement.', ligne('taux').rcd, 'ratio');
  }
  if (sim.equite.portage_transitoire < 0) {
    ajouter('portage_negatif', 'eleve',
      'Les flux sont négatifs avant le refinancement : il faut financer le portage.',
      'Constituer la réserve de liquidités suggérée à la clôture.', sim.equite.portage_transitoire, 'argent');
  }
  if (sim.equite.valeur_creee < 0) {
    ajouter('valeur_creee_negative', 'eleve',
      'Au refinancement, le projet vaut moins que ce qu’il a coûté (valeur créée négative).',
      'Le prix est le premier levier : voir l’échelle de prix.', sim.equite.valeur_creee, 'argent');
  }
  if (sim.refinancement && sim.refinancement.mois < 24 && sim.refinancement.base_rpv === 'valeur_economique' && ecartRegle24 !== null) {
    ajouter('regle_24_mois', 'eleve',
      'Refinancement à moins de 24 mois : la SCHL peut retenir le coût d’acquisition plutôt que la valeur économique.',
      'Faire confirmer la base d’évaluation par le courtier hypothécaire avant de compter sur l’encaisse libérée.', ecartRegle24, 'argent');
  }
  const sansAnciennete = louees.filter((u) => !u.occupation_depuis).length;
  if (sansAnciennete > 0) {
    ajouter('anciennete_manquante', 'moyen',
      'L’ancienneté de certains locataires est inconnue (art. 1959.1 C.c.Q. : protection de certains locataires de longue date).',
      'Exiger l’ancienneté de chaque locataire; à valider par un conseiller juridique.', sansAnciennete, 'unites');
  }
  const evaluation = a.immeuble.evaluation_municipale ?? null;
  if (evaluation === null) {
    ajouter('evaluation_manquante', 'moyen',
      'L’évaluation municipale est absente : droits de mutation et taxes futures non vérifiables.',
      'Obtenir le rôle d’évaluation; une vente déclenche souvent une réévaluation.');
  } else if (prix > 1.2 * evaluation) {
    ajouter('prix_au_dessus_evaluation', 'moyen',
      'Le prix dépasse de plus de 20 % l’évaluation municipale : hausse de taxes probable au prochain rôle.',
      'Estimer la hausse de taxes après réévaluation et l’intégrer aux dépenses.', prix / evaluation, 'pourcent');
  }
  const postes = { taxes_municipales: 'Taxes municipales', taxes_scolaires: 'Taxes scolaires', assurance: 'Assurance', energie: 'Énergie' };
  for (const [cle, nom] of Object.entries(postes)) {
    if ((a.depenses[cle] ?? null) === null) {
      ajouter('depense_manquante', 'moyen', `${nom} : montant absent du dossier, compté à zéro.`,
        'Obtenir la pièce justificative; le RNE est surévalué tant que ce poste manque.');
    }
  }
  if (endette && sim.stabilise.contrainte === 'RCD') {
    ajouter('contrainte_rcd', 'info',
      'Le prêt est limité par les revenus (RCD), pas par la valeur : seule une hausse du RNN augmente le financement.',
      'Concentrer l’effort sur les revenus et les dépenses, pas sur l’évaluation.');
  }
  const vacantes = rev.unites.filter((u) => u.vacante).length;
  if (vacantes > 0) {
    ajouter('unites_vacantes', 'info', 'Des logements sont vacants au rôle des loyers.',
      'Vérifier leur état et le coût de remise en location.', vacantes, 'unites');
  }
  const perimees = a.meta?.date_analyse ? reglesPerimees(reglesDefaut, a.meta.date_analyse) : [];
  if (perimees.length > 0) {
    ajouter('regles_perimees', 'info', 'Certaines règles par défaut datent de plus de six mois.',
      'Confirmer les taux et les barèmes du jour avec le courtier.', perimees.length, 'nombre');
  }
  // ---- Révision 2 ----
  if (paliers && paliers.some((p) => p.prix <= 0)) {
    ajouter('prix_residuel_negatif', 'critique',
      paliers.every((p) => p.prix <= 0)
        ? 'Les coûts de repositionnement et de travaux dépassent la valeur stabilisée : la règle des écarts ne dégage aucun prix.'
        : 'Les coûts de repositionnement et de travaux absorbent presque toute la valeur stabilisée : au moins un des trois prix de la règle est nul.',
      'Revoir les travaux, la cible de loyers ou le TGA de sortie; à ce stade, l’immeuble ne se justifie pas à vos conditions.');
  }
  if (sim.cloture.rcd !== null && sim.cloture.rcd < r.reperes.rcd_cloture_min) {
    ajouter('dette_cloture_tendue', 'eleve',
      'À la clôture, toutes dettes comprises, les revenus en place couvrent mal le service de la dette : zone critique jusqu’au repositionnement.',
      'Réduire la dette de clôture ou constituer une réserve; faire valider par le courtier.', sim.cloture.rcd, 'ratio');
  }
  if (sim.refinancements.some((x) => x.avant_echeance_assume)) {
    ajouter('remboursement_anticipe', 'eleve',
      'Le refinancement survient avant l’échéance du prêt assumé : une pénalité de remboursement anticipé est à prévoir.',
      'Faire chiffrer la pénalité par le prêteur en place, ou placer le refinancement à l’échéance.');
  }
  const refiTot = sim.refinancement && approche !== 'aucun' && sim.refinancement.mois < (a.hypotheses.horizon_capture_mois ?? 0);
  if (refiTot) {
    ajouter('refinancement_avant_capture', 'moyen',
      'Le refinancement survient avant que la cible de loyers soit atteinte : le prêt est calculé sur des loyers encore partiels.',
      'Repousser le refinancement à la fin de la capture, ou accepter un prêt plus petit; à discuter avec le courtier.', sim.refinancement.mois, 'nombre');
  }
  if (cibleValeur && cibleValeur.prix > 0 && valeurEnPlace !== null && cibleValeur.prix < valeurEnPlace) {
    ajouter('prix_sous_valeur_en_place', 'moyen',
      'Le prix cible de la règle des écarts est inférieur à la valeur de l’immeuble tel quel : le potentiel ne suffit pas à l’écart exigé, et le vendeur a peu de raisons d’accepter ce prix.',
      'Revoir la cible de loyers ou l’écart exigé, ou accepter que ce dossier ne passe pas à vos conditions.', cibleValeur.prix - valeurEnPlace, 'argent');
  }
  const disponible = a.acquisition.equite_disponible ?? null;
  const besoin = sim.equite.equite_totale + Math.max(0, sim.equite.reserve_suggeree);
  if (disponible !== null && besoin > disponible) {
    ajouter('manque_a_financer', 'eleve',
      'L’équité requise, réserve comprise, dépasse l’équité disponible : il reste un montant à financer.',
      'Arrêter la source du complément (partenaires, balance de vente, prix) avant tout engagement ferme.', besoin - disponible, 'argent');
  }
  const cible = paliers ? paliers.find((p) => p.code === 'cible') : null;
  if (cible && cible.prix > 0 && prixControle && !prixControle.sans_limite && (prixControle.prix_max === null || prixControle.prix_max < cible.prix)) {
    ajouter('prix_controle_plus_bas', 'eleve',
      'Aux taux du jour, le prix qui donne le TRI visé est plus bas que le prix cible de la règle des écarts.',
      'Retenir le plus bas des deux prix, ou revoir le montage de financement.', prixControle.prix_max, 'argent');
  }
  const plancher = r.reperes.ratio_depenses_min;
  if (plancher && sim.stabilise.ratio_depenses < plancher) {
    const refi = sim.refinancement;
    const codeProgramme = refi ? refi.programme : (sim.cloture.prets.find((p) => p.programme) ?? {}).programme;
    let ecartPret = null;
    if (codeProgramme && r.financement.programmes[codeProgramme]) {
      const rbe = sim.stabilise.rbp * (1 - r.depenses.vacance);
      const auPlancher = capaciteEmprunt({ rne: rbe * (1 - plancher), valeur: 1e15, programme: r.financement.programmes[codeProgramme] });
      ecartPret = Math.min(auPlancher.plafond_rcd, sim.stabilise.pret_brut) - sim.stabilise.pret_brut;
    }
    ajouter('ratio_depenses_sous_plancher', 'moyen',
      `Le ratio de dépenses stabilisé est sous ${Math.round(plancher * 100)} % : un souscripteur peut imposer ce plancher et réduire le prêt.`,
      'Demander au courtier quel plancher de dépenses le souscripteur applique et à quel taux il indexe les barèmes.', ecartPret, ecartPret === null ? null : 'argent');
  }
  if (approche === 'gre_a_gre') {
    ajouter('entente_a_valider', 'moyen',
      'Les ententes de gré à gré modifient des baux en cours : le gabarit d’entente doit résister à une contestation devant le TAL.',
      'Faire valider le gabarit par un avocat en droit du logement avant la première approche.');
    ajouter('acceptation_incertaine', 'moyen',
      'Le plan suppose un taux d’acceptation des locataires; rien ne le garantit.',
      'Voir le test à 70 %, 85 % et 100 % d’acceptation et prévoir le scénario prudent.', a.repositionnement.taux_acceptation, 'pourcent');
  }
  return s.sort((x, y) => RANG_GRAVITE[x.gravite] - RANG_GRAVITE[y.gravite]);
}

// Rentabilité et risque du scénario de base à chaque prix de l'échelle.
export function echellePrix(prixEchelle, contexte, calculerAuPrix) {
  return prixEchelle.map(({ prix, etiquette, etiquette_secondaire }) => {
    const { sim, rend, lignesStress, ind } = calculerAuPrix(prix);
    const ecart = ecartPdb(prix, contexte);
    return {
      prix, etiquette, etiquette_secondaire: etiquette_secondaire ?? null,
      rendement_sur_cout: rendementSurCout(prix, contexte), ecart_pdb: ecart, verdict: verdictPrix(ecart, contexte.ecarts),
      tri: rend.tri, multiple: rend.multiple, flux_par_porte_mois: sim.stabilise.flux_par_porte_mois,
      valeur_creee: sim.equite.valeur_creee, rcd_refinancement: sim.stabilise.rcd,
      rcd_stress_combine: lignesStress.find((l) => l.code === 'combine').rcd,
      argent_qui_reste: sim.equite.argent_qui_reste, mise_de_fonds: sim.equite.mise_de_fonds,
      equite_totale: sim.equite.equite_totale, tga_acquisition: ind.tga_acquisition,
    };
  });
}

// Prix le plus élevé (à 1 000 $ près) pour lequel `respecte(prix)` est vrai, cherché entre les bornes données.
export function prixMaximum(bornes, respecte) {
  const bas = Math.round(bornes.bas);
  const haut = Math.round(bornes.haut);
  if (!(haut > bas) || !(bas > 0)) return { prix_max: null, sans_limite: false };
  if (respecte(haut)) return { prix_max: haut, sans_limite: true };
  if (!respecte(bas)) return { prix_max: null, sans_limite: false };
  let ok = bas;
  let ko = haut;
  while (ko - ok > 1000) {
    const milieu = Math.round((ok + ko) / 2);
    if (respecte(milieu)) ok = milieu; else ko = milieu;
  }
  return { prix_max: ok, sans_limite: false };
}

// Aucun capital à risque : la dette couvre tout le coût (équité nulle ou négative), ou aucun flux n'est négatif.
// Le rendement est alors sans borne; le lire comme « non atteint » fausserait la recherche du prix.
export function sansCapital(c) {
  return c.sim.equite.equite_totale <= 0 || (!c.rend.flux_equite_avec_sortie.some((x) => x < 0) && c.rend.flux_equite_avec_sortie.some((x) => x > 0));
}

// Repères indicatifs : pour chacun, le prix le plus élevé qui le respecte.
export function reperes(a, r, calculerAuPrix, prixAnalyse, bornes) {
  const triVise = a.hypotheses.tri_vise ?? r.reperes.tri_min;
  const defs = [
    { code: 'valeur_creee', etiquette: 'Valeur créée au refinancement', seuil: r.reperes.valeur_creee_min, unite: 'argent',
      mesure: (c) => c.sim.equite.valeur_creee },
    { code: 'rcd_refinancement', etiquette: 'RCD réel après refinancement', seuil: r.reperes.rcd_refinancement_min, unite: 'ratio',
      mesure: (c) => (c.sim.stabilise.sans_dette ? Infinity : c.sim.stabilise.rcd) },
    { code: 'tri', etiquette: `TRI sur ${a.hypotheses.horizon_detention_ans} ans`, seuil: triVise, unite: 'pourcent',
      mesure: (c) => (sansCapital(c) ? Infinity : c.rend.tri) },
    { code: 'multiple', etiquette: `Multiple sur l’équité sur ${a.hypotheses.horizon_detention_ans} ans`, seuil: r.reperes.multiple_min, unite: 'fois',
      mesure: (c) => (sansCapital(c) ? Infinity : c.rend.multiple) },
  ];
  return defs.map((d) => {
    const respecte = (prix) => { const m = d.mesure(calculerAuPrix(prix)); return m !== null && m >= d.seuil; };
    const { prix_max, sans_limite } = prixMaximum(bornes, respecte);
    const auPrix = d.mesure(calculerAuPrix(prixAnalyse));
    return { code: d.code, etiquette: d.etiquette, seuil: d.seuil, unite: d.unite, prix_max, sans_limite,
      valeur_au_prix_analyse: Number.isFinite(auPrix) ? auPrix : null, respecte_au_prix_analyse: respecte(prixAnalyse) };
  });
}
