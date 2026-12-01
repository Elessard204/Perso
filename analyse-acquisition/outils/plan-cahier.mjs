// Contenu du cahier pour le courtier hypothécaire : fonction pure.
// Il porte le prix d'acquisition retenu, jamais l'offre d'ouverture, le plafond, l'échelle de prix ni la négociation.
import { preparer } from '../moteur/intrants.mjs';
import { analyserRevenus } from '../moteur/revenus.mjs';
import { depensesParPorte } from '../moteur/exploitation.mjs';
import { capaciteEmprunt } from '../moteur/financement.mjs';

const val = (x) => (x !== null && typeof x === 'object' && !Array.isArray(x) && 'valeur' in x ? x.valeur : (x === undefined ? null : x));
const source = (x, defaut) => (x !== null && typeof x === 'object' && !Array.isArray(x) && x.source ? x.source : defaut);

// Questions tirées des signaux du moteur, formulées pour le courtier.
const QUESTIONS_SIGNAUX = {
  regle_24_mois: 'Refinancement à moins de 24 mois de l’achat : la SCHL retiendra-t-elle la valeur économique ou le coût d’acquisition comme base du rapport prêt-valeur?',
  rcd_refinancement_sous_1: 'Au prêt maximal, le ratio de couverture au taux réel passe sous 1,00 : quel montant de prêt recommandes-tu?',
  refinancement_deficitaire: 'Le refinancement projeté ne rembourse pas toute la dette en place : quelles options de financement complémentaire?',
  dette_cloture_tendue: 'À la clôture, la couverture de la dette totale est faible : un prêteur acceptera-t-il ce montage, et à quelles conditions (réserve d’intérêts, cautions)?',
  remboursement_anticipe: 'Quelle est la pénalité exacte si le prêt assumé est remboursé avant son échéance?',
  ratio_depenses_sous_plancher: 'Le souscripteur applique-t-il un plancher de dépenses? À quel taux indexe-t-il les barèmes par porte?',
  taux_renouvellement_sous_1: 'Quel terme recommandes-tu pour limiter le risque de taux au renouvellement?',
  portage_negatif: 'Pendant la période de transition, les flux sont négatifs : le prêteur exigera-t-il une réserve d’intérêts?',
};

// Pro forma d'une « photo » : loyers donnés, dépenses indexées pendant `annees` aux taux fournis.
function photo(titre, note, loyersAnnuels, annees, taux, base) {
  const { a, r, accessoires, potentiel } = base;
  const fl = Math.pow(1 + taux.indexation_loyers, annees);
  const fr = Math.pow(1 + taux.inflation_depenses_reelles, annees);
  const fb = Math.pow(1 + taux.indexation_baremes, annees);
  const pp = depensesParPorte(a, r);
  const d = a.depenses;
  const rbp = (loyersAnnuels + accessoires) * fl;
  const vacance = rbp * r.depenses.vacance;
  const rbe = rbp - vacance;
  const autresReelles = (d.autres_reelles ?? []).reduce((s, x) => s + (x.annuel ?? 0), 0);
  const postes = [
    ['Taxes municipales', (d.taxes_municipales ?? 0) * fr], ['Taxes scolaires', (d.taxes_scolaires ?? 0) * fr],
    ['Assurance', (d.assurance ?? 0) * fr], ['Énergie', (d.energie ?? 0) * fr],
    ...(autresReelles > 0 ? [['Autres dépenses réelles', autresReelles * fr]] : []),
    ['Entretien et réparations', pp.entretien * fb], ['Salaires et conciergerie', pp.conciergerie * fb],
    ['Fonds de remplacement', pp.fonds_remplacement * fb],
    ['Gestion', rbe * r.depenses.gestion_pct_rbe], ['Autres dépenses', rbe * r.depenses.autres_pct_rbe],
  ];
  const depenses = postes.reduce((s, x) => s + x[1], 0);
  const rnn = rbe - depenses;
  const lignes = [['Revenu brut potentiel', rbp], ['Vacance et mauvaises créances', -vacance], ['Revenu brut effectif', rbe],
    ...postes, ['Total des dépenses', depenses], ['Revenu net normalisé', rnn]];
  return { titre, note, annees, rbp, rbe, depenses_total: depenses, ratio_depenses: rbe > 0 ? depenses / rbe : 0, rnn,
    rnn_par_porte: a.unites.length > 0 ? rnn / a.unites.length : 0, pct_marche: potentiel > 0 ? loyersAnnuels / potentiel : 0, lignes };
}

export function planCahier(analyse, resultats, reglesDefaut) {
  const { a, r } = preparer(analyse, reglesDefaut);
  const rev = analyserRevenus(a, r);
  const sc = resultats.scenarios.find((s) => s.id === resultats.id_scenario_base);
  const etapeRefi = (a.scenarios.find((s) => s.base === true).etapes ?? []).find((e) => e.type === 'refinancement');
  const anRefi = Math.max(1, Math.ceil((sc.refinancement ? sc.refinancement.mois : a.hypotheses.horizon_capture_mois || 12) / 12));
  const anLong = anRefi + (etapeRefi?.terme_ans ?? 5);
  const base = { a, r, accessoires: rev.accessoires_annuel, potentiel: rev.loyers_potentiel_annuel };
  const P = r.projection;
  const sansIndexation = { indexation_loyers: 0, inflation_depenses_reelles: 0, indexation_baremes: 0 };
  const photos = [
    photo('Tel quel', 'Loyers au rôle, dépenses courantes. Aucune intervention.', rev.loyers_en_place_annuel, 0, sansIndexation, base),
    photo(`À la cible, an ${anRefi}`, `Loyers à ${Math.round(resultats.hypotheses.capture_cible * 1000) / 10} % du marché; loyers indexés à ${P.indexation_loyers * 100} % et dépenses à ${P.inflation_depenses_reelles * 100} % par an.`.replace(/\./g, (m, i, t) => (/\d/.test(t[i - 1]) && /\d/.test(t[i + 1]) ? ',' : m)),
      resultats.repositionnement.loyers_cible_annuel, anRefi, P, base),
    photo(`Plein marché, an ${anLong}`, 'Plancher volontairement prudent : loyers de marché d’aujourd’hui, dépenses réelles indexées, barèmes selon le prêteur.',
      rev.loyers_potentiel_annuel, anLong, r.plancher_preteur, base),
  ];
  const fondsInclus = r.rnn?.fonds_remplacement_inclus !== false;
  const fonds = depensesParPorte(a, r).fonds_remplacement;
  const tga = a.hypotheses.tga_evaluation;
  const prets = Object.entries(r.financement.programmes).map(([code, prog]) => ({
    code, nom: prog.nom, rcd_min: prog.rcd_min, rpv: prog.rpv, amortissement_ans: prog.amortissement_ans, taux_test: prog.taux_test, taux_reel: prog.taux_reel,
    par_photo: photos.map((ph, i) => {
      // À l'achat (photo « tel quel »), le prêteur retient le moindre du prix et de la valeur.
      const economique = (ph.rnn + (fondsInclus ? 0 : fonds)) / tga;
      const valeur = i === 0 ? Math.min(resultats.prix_analyse, economique) : economique;
      const c = capaciteEmprunt({ rne: ph.rnn, valeur, programme: prog, rcd_vivable: r.reperes.rcd_reel_vivable });
      return { pret: c.pret_brut, contrainte: c.contrainte, rcd_reel: c.rcd_reel, pret_vivable: c.pret_vivable, valeur };
    }),
  }));
  const etapeAssume = (a.scenarios.find((s) => s.base === true).etapes ?? []).find((e) => e.type === 'pret_assume');
  const dette_assumee = etapeAssume ? { nom: etapeAssume.nom ?? 'Prêt assumé', solde: etapeAssume.solde, taux: etapeAssume.taux,
    paiement_mensuel: sc.cloture.prets.find((p) => p.assume)?.paiement_mensuel ?? null, echeance: etapeAssume.echeance } : null;

  const d = analyse.depenses ?? {};
  const hypotheses = [
    ['Logements', String(a.unites.length), 'Rôle des loyers'],
    ['Loyers annualisés au bail', rev.loyers_en_place_annuel, 'Rôle des loyers'],
    ...Object.entries(analyse.loyers_marche ?? {}).map(([type, x]) => [`Loyer de marché ${type} (par mois)`, val(x), source(x, 'À valider par comparables')]),
    ['Revenus accessoires (par an)', rev.accessoires_annuel, 'Dossier'],
    ['Vacance et mauvaises créances', `${r.depenses.vacance * 100} %`.replace('.', ','), 'Norme SCHL'],
    ['Taxes municipales', val(d.taxes_municipales), source(d.taxes_municipales, 'Dossier')], ['Taxes scolaires', val(d.taxes_scolaires), source(d.taxes_scolaires, 'Dossier')],
    ['Assurance', val(d.assurance), source(d.assurance, 'Dossier')], ['Énergie', val(d.energie), source(d.energie, 'Dossier')],
    ['Entretien et réparations (par porte)', r.depenses.entretien_par_porte, 'Barème SCHL'], ['Salaires et conciergerie (par porte)', r.depenses.conciergerie_par_porte, 'Barème SCHL'],
    ['Fonds de remplacement (par porte)', r.depenses.fonds_remplacement_par_porte, 'Barème APH'],
    ['Gestion', `${r.depenses.gestion_pct_rbe * 100} % du revenu brut effectif`.replace('.', ','), 'Gestion par Progim'],
    ['TGA d’évaluation retenu', `${Math.round(tga * 10000) / 100} %`.replace('.', ','), 'À confirmer par comparables'],
  ];

  const questions = [
    'Pour chaque programme, quel est le prêt maximal, et surtout le service de dette et le ratio de couverture au taux réel, pas au taux de test?',
    'Taux de test, ratio de couverture, amortissement et rapport prêt-valeur en vigueur pour chaque programme : nos hypothèses sont-elles à jour?',
    ...resultats.signaux.filter((s) => QUESTIONS_SIGNAUX[s.code]).map((s) => QUESTIONS_SIGNAUX[s.code]),
    ...(dette_assumee ? ['Le prêt en place peut-il être assumé? À quelles conditions (frais, approbation, cautions personnelles à maintenir ou à remplacer)?'] : []),
    ...(resultats.repositionnement.approche === 'gre_a_gre' ? ['Les engagements d’abordabilité du programme visé sont-ils compatibles avec les loyers prévus après les ententes avec les locataires?'] : []),
    ...((analyse.commentaire ?? {}).questions_courtier ?? []),
  ];

  const im = analyse.immeuble ?? {};
  return {
    titre: im.nom || im.adresse || 'Immeuble', adresse: [im.adresse, im.municipalite].filter(Boolean).join(', '),
    date: analyse.meta?.date_analyse ?? null, logements: a.unites.length,
    prix_acquisition: resultats.prix_analyse, scenario: sc.nom,
    structure: sc.cloture.prets.map((p) => ({ nom: p.nom, montant: p.pret_brut, taux: p.taux }))
      .concat(sc.cloture.balance_vente > 0 ? [{ nom: 'Balance de vente', montant: sc.cloture.balance_vente, taux: null }] : []),
    hypotheses, photos, prets, dette_assumee, questions: [...new Set(questions)],
  };
}
