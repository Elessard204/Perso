// Contenu des présentations : une fonction pure qui rend la liste des diapositives.
// La version « partenaires » exclut par construction l'échelle de prix, les repères, le prix cible,
// le prix demandé, le score et la stratégie de négociation.
import { argent, argentCourt, pourcent, ratio, fois, nombre } from './format.mjs';

export const MISE_EN_GARDE = 'Ce document présente des projections établies à partir d\'hypothèses. Il ne constitue ni une offre de valeurs mobilières ni une garantie de rendement. Les rendements passés ou projetés ne préjugent pas des résultats futurs. Document à faire valider par un conseiller juridique avant toute diffusion.';

const NOMS_MODELES = { prioritaire: 'Rendement prioritaire, puis partage du surplus', prorata: 'Partage simple au prorata', prioritaire_honoraires: 'Rendement prioritaire avec honoraires à 2L' };
const RISQUES_EXTERNES = {
  rcd_refinancement_sous_1: 'Après le refinancement, les revenus projetés ne couvrent pas entièrement le service de la dette.',
  refinancement_deficitaire: 'Le refinancement projeté ne rembourse pas toute la dette en place : un apport de capital additionnel serait requis.',
  echeances_manquantes: 'La date d’échéance de certains baux reste à confirmer; le calendrier de hausse des loyers pourrait être plus lent que prévu.',
  capture_echouee_sous_1: 'Si les loyers ne sont pas mis à niveau comme prévu, les revenus ne couvriraient pas la dette du refinancement.',
  taux_renouvellement_sous_1: 'Une hausse de taux au renouvellement du prêt réduirait les flux et pourrait exiger une réserve.',
  portage_negatif: 'Les flux sont négatifs pendant la période de transition, avant le refinancement.',
  valeur_creee_negative: 'Au refinancement, la valeur projetée de l’immeuble est inférieure au coût total du projet.',
  acceptation_incertaine: 'Le plan repose sur des ententes avec les locataires en place; tous peuvent ne pas accepter, ce qui réduirait les revenus visés.',
  dette_cloture_tendue: 'À la clôture, les revenus en place couvrent mal le service de la dette totale, jusqu’à la mise à niveau des loyers.',
  refinancement_avant_capture: 'Le refinancement est prévu avant que les loyers visés soient tous atteints.',
  regle_24_mois: 'L’assureur hypothécaire peut retenir le coût d’acquisition plutôt que la valeur de l’immeuble si le refinancement survient moins de 24 mois après l’achat.',
  anciennete_manquante: 'L’ancienneté de certains locataires reste à confirmer; certains locataires de longue date bénéficient de protections particulières.',
};
const GRAVITES = { critique: 'Critique', eleve: 'Élevé', moyen: 'Moyen', info: 'Info' };
const val = (x) => (x !== null && typeof x === 'object' && !Array.isArray(x) && 'valeur' in x ? x.valeur : (x === undefined ? null : x));

const texte = (t) => ({ genre: 'texte', texte: t });
const puces = (items) => ({ genre: 'puces', items });
const tableau = (entetes, lignes) => ({ genre: 'tableau', entetes, lignes });
const kpi = (items) => ({ genre: 'kpi', items: items.map(([etiquette, valeur]) => ({ etiquette, valeur })) });
const diapo = (titre, blocs) => ({ titre, blocs: blocs.filter(Boolean) });

function parTypologie(res) {
  const types = new Map();
  // Loyers cibles du plan de repositionnement : ce sont ceux que le moteur modélise.
  for (const u of res.repositionnement.unites) {
    const t = types.get(u.type) ?? { n: 0, louees: 0, loyers: 0, marche: u.marche, cible: 0 };
    t.n += 1; t.cible += u.cible; t.marche = Math.max(t.marche, 0);
    if (!u.vacante) { t.louees += 1; t.loyers += u.loyer; }
    types.set(u.type, t);
  }
  return [...types.entries()].map(([type, t]) => ({ type, n: t.n, moyen: t.louees > 0 ? t.loyers / t.louees : null, cible: t.cible / t.n }));
}

function blocImmeuble(analyse, res) {
  const im = analyse.immeuble ?? {};
  return puces([
    [im.adresse, im.municipalite].filter(Boolean).join(', ') || 'Adresse à préciser',
    `${res.immeuble.logements} logements` + (parTypologie(res).length ? ` : ${parTypologie(res).map((t) => `${t.n} × ${t.type}`).join(', ')}` : ''),
    im.annee_construction ? `Année de construction : ${im.annee_construction}` : null,
    im.description || null,
  ].filter(Boolean));
}

function graphiqueFlux(base) {
  return { genre: 'graphique', type: 'barres', titre: 'Flux annuel après service de la dette', categories: base.annuel.map((x) => `An ${x.an}`),
    valeurs: base.annuel.map((x) => Math.round(x.flux)), format: 'argent' };
}

function tableauFlux(base, ans) {
  const sel = base.annuel.filter((x) => ans.includes(x.an));
  return tableau(['Poste'].concat(sel.map((x) => `An ${x.an}`)), [
    ['Revenu net d’exploitation'].concat(sel.map((x) => argent(x.rne))),
    ['Service de la dette'].concat(sel.map((x) => argent(x.service_dette))),
    ['Flux de trésorerie'].concat(sel.map((x) => argent(x.flux))),
    ['RCD'].concat(sel.map((x) => ratio(x.rcd))),
    ['Valeur de l’immeuble'].concat(sel.map((x) => argent(x.valeur))),
  ]);
}

function tableauStress(base) {
  return tableau(['Scénario', 'RNE', 'Service de dette', 'RCD', 'Flux annuel'], base.stress.map((l) => [l.etiquette, argent(l.rne), argent(l.service), ratio(l.rcd), argent(l.flux)]));
}

function planAssocies(analyse, res) {
  const base = res.scenarios.find((s) => s.id === res.id_scenario_base);
  const c = analyse.commentaire ?? {};
  const im = analyse.immeuble ?? {};
  const h = base.rendement.horizon_ans;
  const d = [];
  d.push(diapo(im.nom || im.adresse || 'Analyse d’acquisition', [
    texte([im.adresse, im.municipalite, `${res.immeuble.logements} logements`].filter(Boolean).join(' · ')),
    texte(`Présentation aux associés — document interne et confidentiel${analyse.meta?.date_analyse ? ` — ${analyse.meta.date_analyse}` : ''}`),
  ]));
  d.push(diapo('Recommandation', [
    texte(c.recommandation || 'Recommandation à rédiger.'),
    kpi([['Prix demandé', val(analyse.acquisition.prix_demande) ? argent(val(analyse.acquisition.prix_demande)) : 'Non fourni'], ['Prix analysé', argent(res.prix_analyse)],
      [`Score 2L (sur ${base.score.max_total})`, `${nombre(base.score.total, 1)} · ${base.score.verdict}`], [`TRI ${h} ans`, pourcent(base.rendement.tri, 1)]]),
    c.raisons?.length ? puces(c.raisons) : null,
    res.garde_fou.favorable_interdit ? texte(res.garde_fou.raison) : null,
  ]));
  d.push(diapo('L’immeuble', [blocImmeuble(analyse, res),
    kpi([['Prix par porte', argent(res.indicateurs.prix_par_porte)], ['TGA d’acquisition', pourcent(res.indicateurs.tga_acquisition)], ['RNE en place', argent(res.niveaux[0].rne)], ['MRB', fois(res.indicateurs.mrb)]])]));
  d.push(diapo('Revenus et écart au marché', [
    kpi([['Loyers en place', argent(res.revenus.loyers_en_place_annuel)], ['Potentiel plein marché', argent(res.revenus.loyers_potentiel_annuel)], ['En place ÷ potentiel', pourcent(res.revenus.pct_en_place, 1)], ['RNE stabilisé', argent(base.stabilise.rne)]]),
    tableau(['Typologie', 'Unités', 'Loyer moyen en place', 'Loyer cible moyen'], parTypologie(res).map((t) => [t.type, String(t.n), argent(t.moyen), argent(t.cible)])),
  ]));
  // Prix proposé : les trois paliers de la règle des écarts, qualifiés aux taux du jour.
  const px = res.prix;
  const oui = (b) => (b ? 'Oui' : 'Non');
  d.push(diapo('Prix proposé', [
    tableau(['Palier', 'Écart exigé', 'Prix', 'Par porte', 'Mise de fonds', 'RCD réel', `TRI ${h} ans`, 'RCD et TRI tenus'],
      px.paliers.map((x) => [x.etiquette, `${x.ecart_pdb} pdb`, argent(x.prix), argent(x.par_porte), argent(x.financier?.mise_de_fonds ?? null),
        ratio(x.financier?.rcd_reel ?? null), pourcent(x.financier?.tri ?? null, 1), `${oui(x.reperes_respectes.rcd)} / ${oui(x.reperes_respectes.tri)}`])),
    kpi([['RNN à la cible', argent(px.rnn_stabilise)], ['TGA de sortie', pourcent(px.tga_sortie)],
      ['Repositionnement et travaux', argent(px.cout_repositionnement + px.travaux)],
      [`Prix de contrôle (TRI de ${pourcent(px.tri_vise, 0)})`, px.prix_controle_sans_limite ? 'Au-delà du plafond' : argent(px.prix_controle_tri)]]),
    texte('La règle des écarts ne contient aucun taux d’intérêt : les taux qualifient les trois prix sans les déplacer. Retenir le plus bas du prix cible et du prix de contrôle.'),
  ]));
  const marque = (l) => (l.etiquette ? ` (${[l.etiquette, l.etiquette_secondaire].filter(Boolean).join(', ')})` : '');
  d.push(diapo('Échelle de prix : rentabilité et risque', [
    tableau(['Prix', 'Écart', 'Verdict', 'Mise de fonds', 'Valeur créée', 'RCD stabilisé', `TRI ${h} ans`, 'Multiple'],
      res.echelle_prix.map((l) => [argent(l.prix) + marque(l), `${nombre(l.ecart_pdb)} pdb`, l.verdict, argent(l.mise_de_fonds), argent(l.valeur_creee), ratio(l.rcd_refinancement), pourcent(l.tri, 1), fois(l.multiple)])),
  ]));
  const tc = res.tableau_croise;
  d.push(diapo('Valeur selon le TGA et le niveau des loyers', [
    tableau(['TGA'].concat(tc.colonnes.map((c) => `${c.etiquette}${c.cible ? ' (cible)' : ''}`)),
      tc.tga.map((t, i) => [pourcent(t) + (i === tc.indice_tga_retenu ? ' (retenu)' : '')].concat(tc.valeurs[i].map((v) => argent(v))))),
    texte(`RNN par colonne : ${tc.colonnes.map((c) => `${c.etiquette} ${argent(c.rnn)}`).join(' · ')}.`),
  ]));
  d.push(diapo('Repères aux taux du jour', [
    tableau(['Repère', 'Prix maximum', 'Au prix analysé'], res.reperes.map((x) => [x.etiquette,
      x.prix_max === null ? 'Aucun dans l’intervalle' : x.sans_limite ? 'Respecté partout' : argent(x.prix_max), x.respecte_au_prix_analyse ? 'Respecté' : 'Non respecté'])),
    res.test_acceptation ? tableau(['Acceptation des locataires', 'RNN à la cible', 'Prix cible', 'RCD réel', `TRI ${h} ans`],
      res.test_acceptation.map((x) => [pourcent(x.taux, 0), argent(x.rnn_stabilise), argent(x.prix_cible), ratio(x.rcd_reel), pourcent(x.tri, 1)])) : null,
  ]));
  const p = res.projet;
  d.push(diapo('Compte de projet', [tableau(['Poste', 'Montant'], [['Prix d’achat', argent(p.prix)], ['Frais de transaction', argent(p.frais_transaction)], ['Droits de mutation', argent(p.mutation.droits)],
    ['Courtage', argent(p.courtage)], ['Travaux majeurs', argent(p.travaux)], ['Programme de repositionnement', argent(p.repositionnement)], ['Coût total du projet', argent(p.cout_total)]])]));
  const sc = res.scenarios.slice(0, 4);
  d.push(diapo('Scénarios de financement comparés', [tableau([''].concat(sc.map((x) => `${x.id} — ${x.nom}`)), [
    ['Mise de fonds'].concat(sc.map((x) => argent(x.equite.mise_de_fonds))),
    ['Encaisse libérée au refinancement'].concat(sc.map((x) => argent(x.equite.encaisse_liberee))),
    ['Argent qui reste'].concat(sc.map((x) => argent(x.equite.argent_qui_reste))),
    ['Valeur créée'].concat(sc.map((x) => argent(x.equite.valeur_creee))),
    ['RCD stabilisé'].concat(sc.map((x) => ratio(x.stabilise.rcd))),
    [`TRI ${h} ans`].concat(sc.map((x) => pourcent(x.rendement.tri, 1))),
    ['Multiple'].concat(sc.map((x) => fois(x.rendement.multiple))),
    ['Score 2L'].concat(sc.map((x) => `${nombre(x.score.total, 1)} · ${x.score.verdict}`)),
  ])]));
  d.push(diapo('Flux de trésorerie sur 10 ans', [graphiqueFlux(base), tableauFlux(base, [1, 2, 3, 5, 10])]));
  d.push(diapo('Stress', [tableauStress(base), texte(`Réserve de liquidités suggérée : ${argent(base.reserve_stress)} (trois ans du déficit du scénario combiné).`)]));
  const points = (c.points_attention ?? []).map((x) => `${GRAVITES[x.gravite] ?? 'Moyen'} — ${x.titre}`)
    .concat(res.signaux.filter((s) => s.gravite !== 'info').map((s) => `${GRAVITES[s.gravite]} — ${s.message}`));
  d.push(diapo('Points d’attention', [points.length ? puces(points.slice(0, 9)) : texte('Aucun point d’attention relevé.')]));
  d.push(diapo('Négociation et conditions de l’offre', [
    c.negociation?.length ? puces(c.negociation) : texte('Stratégie de négociation à rédiger.'),
    c.conditions_offre?.length ? puces(c.conditions_offre.map((x) => `Condition : ${x}`)) : null,
  ]));
  if (base.partenaires) {
    d.push(diapo('Partage avec des partenaires passifs', [tableau(['Modèle', 'TRI des passifs', 'Multiple des passifs', 'TRI de 2L', 'Multiple de 2L'],
      base.partenaires.comparaison.map((x) => [NOMS_MODELES[x.modele] ?? x.modele, pourcent(x.passifs.tri, 1), fois(x.passifs.multiple), pourcent(x.commandite.tri, 1), fois(x.commandite.multiple)]))]));
  }
  const manquantes = (analyse.donnees_manquantes ?? []).map((x) => `${x.criticite === 'bloquant' ? 'Bloquant' : 'Important'} — ${x.donnee}`);
  d.push(diapo('Données à obtenir et prochaines étapes', [manquantes.length ? puces(manquantes.slice(0, 10)) : texte('Aucune donnée manquante inscrite au dossier.')]));
  return d;
}

function planPartenaires(analyse, res) {
  const base = res.scenarios.find((s) => s.id === res.id_scenario_base);
  if (!base.partenaires) throw new Error('Présentation aux partenaires impossible : aucune structure de partage n’est définie dans l’analyse (champ « partenaires »).');
  const c = analyse.commentaire ?? {};
  const im = analyse.immeuble ?? {};
  const part = base.partenaires.retenu;
  const pr = part.params;
  const h = base.rendement.horizon_ans;
  const rev = res.revenus;
  const d = [];
  d.push(diapo(im.nom || im.adresse || 'Occasion d’investissement', [
    texte([im.adresse, im.municipalite, `${res.immeuble.logements} logements`].filter(Boolean).join(' · ')),
    texte(`Occasion d’investissement — 2L Capital — document confidentiel${analyse.meta?.date_analyse ? ` — ${analyse.meta.date_analyse}` : ''}`),
  ]));
  const occasion = c.occasion_partenaires?.length ? c.occasion_partenaires : [
    `Immeuble de ${res.immeuble.logements} logements dont les loyers en place représentent ${pourcent(rev.pct_en_place, 0)} du loyer de marché.`,
    `Plan : porter les loyers à ${pourcent(res.hypotheses.capture_cible, 0)} du marché, puis refinancer à long terme.`,
    `Rendement projeté pour le partenaire : ${pourcent(part.passifs.tri, 1)} par an sur ${h} ans, avant impôt.`,
  ];
  d.push(diapo('L’occasion', [puces(occasion.slice(0, 4)),
    kpi([['Prix d’acquisition', argent(res.prix_analyse)], ['Logements', String(res.immeuble.logements)], ['Capital recherché', argent(part.passifs.apports)], [`TRI du partenaire (${h} ans)`, pourcent(part.passifs.tri, 1)]])]));
  d.push(diapo('L’immeuble', [blocImmeuble(analyse, res),
    kpi([['Prix par porte', argent(res.indicateurs.prix_par_porte)], ['RNE en place', argent(res.niveaux[0].rne)], ['RNE visé', argent(base.stabilise.rne)]])]));
  const travaux = (analyse.acquisition.travaux ?? []).map((t) => `${t.nom} : ${argent(val(t.montant))}`);
  d.push(diapo('Plan de repositionnement', [
    kpi([['Loyers en place', argent(rev.loyers_en_place_annuel)], ['Loyers visés', argent(res.repositionnement.loyers_cible_annuel)], ['Horizon', `${res.hypotheses.horizon_capture_mois} mois`], ['Hausse du RNE', pourcent(res.niveaux[0].rne > 0 ? base.stabilise.rne / res.niveaux[0].rne - 1 : null, 0)]]),
    tableau(['Typologie', 'Unités', 'Loyer moyen en place', 'Loyer visé moyen'], parTypologie(res).map((t) => [t.type, String(t.n), argent(t.moyen), argent(t.cible)])),
    travaux.length ? puces(travaux) : null,
  ]));
  const p = res.projet;
  const refi = base.refinancement;
  const primeCloture = base.cloture.prets.reduce((s, x) => s + x.prime, 0);
  // Le prêt est inscrit à son montant engagé; la part des travaux qu'il finance est déboursée plus tard.
  const totalEmplois = p.cout_total + base.cloture.frais_preteurs + primeCloture;
  const dette = base.cloture.prets.reduce((s, x) => s + x.pret_brut, 0) + base.cloture.balance_vente;
  d.push(diapo('Montage financier', [
    tableau(['Emplois', 'Montant'], [['Prix d’acquisition', argent(p.prix)], ['Frais de transaction et droits de mutation', argent(p.frais_transaction + p.mutation.droits + p.courtage)],
      ['Frais de financement', argent(base.cloture.frais_preteurs)]]
      .concat(primeCloture > 0 ? [['Prime d’assurance prêt, incluse au prêt', argent(primeCloture)]] : [])
      .concat([['Travaux', argent(p.travaux)], ['Programme d’amélioration des loyers', argent(p.repositionnement)]])),
    tableau(['Sources', 'Montant'], base.cloture.prets.map((x) => [x.nom, argent(x.pret_brut)])
      .concat(base.cloture.balance_vente > 0 ? [['Balance de vente', argent(base.cloture.balance_vente)]] : [])
      .concat([['Capital des partenaires et de 2L', argent(totalEmplois - dette)]])),
    refi ? texte(`Refinancement prévu au mois ${refi.mois} : prêt de ${argent(refi.capacite.pret_brut)}, qui libère ${argent(refi.encaisse_liberee)}.`) : null,
  ]));
  d.push(diapo('Projections sur 10 ans', [graphiqueFlux(base), tableauFlux(base, [1, 2, 3, 5, 10])]));
  d.push(diapo('Rendements du partenaire', [
    kpi([['Capital investi', argent(part.passifs.apports)], [`TRI sur ${h} ans`, pourcent(part.passifs.tri, 1)], ['Multiple', fois(part.passifs.multiple)], ['Total distribué', argent(part.passifs.distributions.reduce((s, x) => s + x, 0))]]),
    tableau(['An', 'Apport', 'Distribution', 'Dont rendement prioritaire', 'Dont retour de capital'], part.annuel.map((l, i) => [String(l.an),
      argent(Math.max(0, part.passifs.distributions[i] - part.passifs.flux[i])), argent(part.passifs.distributions[i]), argent(l.prioritaire_verse), argent(l.capital_rendu_passifs)])),
  ]));
  d.push(diapo('Structure et honoraires', [puces([
    `Structure : ${NOMS_MODELES[pr.modele] ?? pr.modele}.`,
    `Les partenaires apportent ${pourcent(pr.part_passifs, 0)} du capital; 2L apporte ${pourcent(1 - pr.part_passifs, 0)}.`,
    pr.rendement_prioritaire > 0 ? `Rendement prioritaire de ${pourcent(pr.rendement_prioritaire, 0)} par an, simple, versé aux partenaires avant tout partage.` : 'Aucun rendement prioritaire.',
    `Surplus partagé ${pourcent(pr.partage_surplus_passifs, 0)} aux partenaires, ${pourcent(1 - pr.partage_surplus_passifs, 0)} à 2L.`,
    pr.refinancement_capital_passifs_dabord ? 'L’encaisse libérée au refinancement rembourse d’abord le capital des partenaires.' : 'L’encaisse libérée au refinancement est remise au prorata du capital.',
    pr.portage_par_2l ? 'Les déficits d’exploitation de la période de transition sont assumés par 2L.' : 'Les déficits d’exploitation sont financés au prorata du capital.',
    pr.honoraires_acquisition_pct > 0 || pr.honoraires_gestion_actifs_pct > 0
      ? `Honoraires à 2L : acquisition ${pourcent(pr.honoraires_acquisition_pct, 1)} du prix, gestion d’actifs ${pourcent(pr.honoraires_gestion_actifs_pct, 1)} des revenus.`
      : 'Aucuns honoraires d’acquisition ni de gestion d’actifs versés à 2L.',
    `Gestion immobilière confiée à Progim, société liée à 2L : ${pourcent(res.regles.depenses.gestion_pct_rbe, 0)} des revenus, incluse aux dépenses.`,
  ])]));
  // Les risques tirés du moteur sont reformulés pour un lecteur externe; les signaux critiques passent en premier.
  const duMoteur = res.signaux.filter((s) => RISQUES_EXTERNES[s.code]).map((s) => RISQUES_EXTERNES[s.code]);
  const risques = [...new Set(duMoteur.concat(c.risques_partenaires ?? []))];
  d.push(diapo('Risques', [risques.length ? puces(risques) : texte('Les principaux risques sont illustrés par les tests de résistance qui suivent.')]));
  d.push(diapo('Tests de résistance', [tableauStress(base), texte(`Réserve de liquidités prévue pour traverser un scénario défavorable : ${argent(base.reserve_stress)}.`)]));
  d.push(diapo('Mise en garde', [texte(MISE_EN_GARDE)]));
  return d;
}

export function planPresentation(type, analyse, resultats) {
  if (type === 'associes') return planAssocies(analyse, resultats);
  if (type === 'partenaires') return planPartenaires(analyse, resultats);
  throw new Error('Type de présentation inconnu : utiliser « associes » ou « partenaires ».');
}
