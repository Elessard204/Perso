// Lecture des intrants : valeurs sourcées, fusion des règles, validation.

function estObjet(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

function estSourcee(x) {
  return estObjet(x) && Object.prototype.hasOwnProperty.call(x, 'valeur');
}

// Déballe une valeur sourcée : nombre, { valeur, source, etat } ou absent.
export function v(x) {
  if (x === undefined || x === null) return null;
  if (estSourcee(x)) return x.valeur === undefined ? null : x.valeur;
  return x;
}

// Copie profonde où chaque valeur sourcée est remplacée par sa valeur brute.
export function deballer(x) {
  if (estSourcee(x)) return deballer(v(x));
  if (Array.isArray(x)) return x.map(deballer);
  if (estObjet(x)) {
    const o = {};
    for (const k of Object.keys(x)) if (!k.startsWith('_')) o[k] = deballer(x[k]);
    return o;
  }
  return x === undefined ? null : x;
}

function fusionProfonde(base, ajout) {
  if (!estObjet(base) || !estObjet(ajout)) return ajout === undefined ? base : ajout;
  const o = { ...base };
  for (const k of Object.keys(ajout)) o[k] = fusionProfonde(base[k], ajout[k]);
  return o;
}

// Règles par défaut + surcharges du dossier, le tout déballé.
export function fusionnerRegles(reglesDefaut, surcharges) {
  return fusionProfonde(deballer(reglesDefaut), deballer(surcharges ?? {}));
}

function nombre(x) {
  return typeof x === 'number' && Number.isFinite(x);
}

// Valide une analyse déjà déballée. Retourne la liste des erreurs (vide si valide).
export function valider(a, r) {
  const e = [];
  const unites = Array.isArray(a.unites) ? a.unites : [];
  if (unites.length === 0) e.push('Aucune unité au rôle des loyers.');
  const logements = a.immeuble?.logements;
  if (unites.length > 0 && nombre(logements) && logements !== unites.length) {
    e.push(`Le nombre d'unités (${unites.length}) ne correspond pas à immeuble.logements (${logements}).`);
  }
  const marche = a.loyers_marche ?? {};
  const typesSignales = new Set();
  for (const u of unites) {
    if (!nombre(u.loyer)) e.push(`Loyer manquant à l'unité « ${u.id} » (inscrire 0 pour une unité vacante).`);
    else if (u.loyer < 0) e.push(`Loyer négatif à l'unité « ${u.id} ».`);
    if (!nombre(marche[u.type]) && !typesSignales.has(u.type)) {
      typesSignales.add(u.type);
      e.push(`Typologie « ${u.type} » sans loyer marchand.`);
    }
  }
  // Le prix est facultatif : sans prix visé ni demandé, l'outil propose le sien.
  for (const [cle, nom] of [['prix_demande', 'Prix demandé'], ['prix_vise', 'Prix visé'], ['equite_disponible', 'Équité disponible']]) {
    const x = a.acquisition?.[cle];
    if (x !== null && x !== undefined && (!nombre(x) || x <= 0)) e.push(`${nom} invalide.`);
  }
  const h = a.hypotheses ?? {};
  if (!nombre(h.tga_evaluation) || h.tga_evaluation <= 0) e.push('tga_evaluation doit être supérieur à 0.');
  if (!nombre(h.tga_sortie) || h.tga_sortie <= 0) e.push('tga_sortie doit être supérieur à 0.');
  const aCible = h.capture_cible !== null && h.capture_cible !== undefined;
  const aEcart = h.capture_ecart !== null && h.capture_ecart !== undefined;
  if (aCible && aEcart) e.push('Donner capture_cible ou capture_ecart, pas les deux.');
  if (aCible && (!nombre(h.capture_cible) || h.capture_cible < 0 || h.capture_cible > 1.5)) e.push('capture_cible doit être entre 0 et 1,5.');
  if (aEcart && (!nombre(h.capture_ecart) || h.capture_ecart < 0 || h.capture_ecart > 1)) e.push('capture_ecart doit être entre 0 et 1.');
  if (!nombre(h.horizon_capture_mois) || h.horizon_capture_mois < 0) e.push('horizon_capture_mois doit être un nombre de mois positif ou nul.');
  const ec = h.ecarts_pdb ?? {};
  if (![ec.ouverture, ec.cible, ec.plafond].every(nombre) || !(ec.ouverture >= ec.cible && ec.cible >= ec.plafond && ec.plafond >= 0)) {
    e.push('ecarts_pdb : attendu ouverture ≥ cible ≥ plafond ≥ 0, en points de base.');
  }
  const rp = a.repositionnement ?? {};
  if (!nombre(rp.taux_acceptation) || rp.taux_acceptation < 0 || rp.taux_acceptation > 1) e.push('repositionnement.taux_acceptation doit être entre 0 et 1.');
  if (!nombre(rp.seuil_vise) || rp.seuil_vise <= 0) e.push('repositionnement.seuil_vise doit être supérieur à 0.');
  if (rp.approche === 'gre_a_gre' && !['toutes', 'visees', 'aucune'].includes(rp.thermopompes)) e.push('repositionnement.thermopompes : attendu « toutes », « visees » ou « aucune ».');
  const bareme = a.immeuble?.bareme_mutation;
  if (!r.mutation?.[bareme]) e.push(`Barème de mutation inconnu « ${bareme} ».`);
  const scenarios = Array.isArray(a.scenarios) ? a.scenarios : [];
  if (scenarios.length === 0) e.push('Aucun scénario de financement.');
  else {
    const bases = scenarios.filter((s) => s.base === true).length;
    if (bases === 0) e.push('Aucun scénario marqué « base ».');
    if (bases > 1) e.push('Plusieurs scénarios marqués « base ».');
  }
  const formatDate = /^\d{4}-\d{2}-\d{2}$/;
  if (typeof a.acquisition?.date_cloture !== 'string' || !formatDate.test(a.acquisition.date_cloture)) {
    e.push('date_cloture manquante ou mal formée (attendu : AAAA-MM-JJ).');
  }
  for (const u of unites) {
    if (u.echeance !== null && u.echeance !== undefined && (typeof u.echeance !== 'string' || !formatDate.test(u.echeance))) {
      e.push(`Échéance mal formée à l’unité « ${u.id} » (attendu : AAAA-MM-JJ).`);
    }
  }
  const horizonMois = Math.min(10, Math.max(1, Math.round(nombre(h.horizon_detention_ans) ? h.horizon_detention_ans : r.projection.horizon_detention_ans))) * 12;
  const typesEtape = ['pret', 'balance_vente', 'refinancement', 'pret_assume'];
  for (const s of scenarios) {
    for (const et of s.etapes ?? []) {
      if (et.type === 'pret' && (et.mois ?? 0) !== 0) e.push(`Scénario « ${s.id} » : un prêt d’acquisition doit être au mois 0 (clôture); un financement ultérieur est un refinancement.`);
      if (et.type === 'balance_vente' && (et.mois ?? 0) !== 0) e.push(`Scénario « ${s.id} » : une balance de vente doit être au mois 0 (clôture).`);
      if (et.type === 'pret' && !et.programme && !nombre(et.rpv_prix) && !nombre(et.montant)) e.push(`Scénario « ${s.id} » : un prêt sans programme doit préciser « rpv_prix » ou « montant ».`);
      if (et.type === 'pret_assume') {
        const refis = (s.etapes ?? []).filter((x) => x.type === 'refinancement' && nombre(x.mois));
        const ech = moisEntre(a.acquisition?.date_cloture, et.echeance);
        if ((et.mois ?? 0) !== 0) e.push(`Scénario « ${s.id} » : un prêt assumé doit être au mois 0 (clôture).`);
        if (!nombre(et.solde) || et.solde <= 0 || !nombre(et.taux) || et.taux < 0) e.push(`Scénario « ${s.id} », prêt assumé : solde et taux requis.`);
        else if (!nombre(et.paiement_mensuel) && !(nombre(et.amortissement_restant_mois) && et.amortissement_restant_mois > 0)) {
          e.push(`Scénario « ${s.id} », prêt assumé : préciser « paiement_mensuel » ou « amortissement_restant_mois ».`);
        } else if (nombre(et.paiement_mensuel) && et.paiement_mensuel <= et.solde * (Math.pow(1 + et.taux / 2, 1 / 6) - 1)) {
          e.push(`Scénario « ${s.id} », prêt assumé : le paiement ne couvre pas les intérêts.`);
        }
        if (ech === null || ech < 1) e.push(`Scénario « ${s.id} », prêt assumé : échéance manquante ou mal formée (attendu : AAAA-MM-JJ, après la clôture).`);
        else if (ech <= 120 && !nombre(et.taux_renouvellement) && !refis.some((x) => x.mois <= ech)) {
          e.push(`Scénario « ${s.id} » : préciser « taux_renouvellement » ou un refinancement à l’échéance du prêt assumé (mois ${ech}).`);
        }
      }
      if (et.type === 'refinancement' && nombre(et.mois) && et.mois <= 120 && et.mois > horizonMois) {
        e.push(`Scénario « ${s.id} » : le refinancement du mois ${et.mois} survient après l’horizon de détention (${horizonMois} mois).`);
      }
      if (!typesEtape.includes(et.type)) e.push(`Scénario « ${s.id} » : type d'étape inconnu « ${et.type} ».`);
      if (et.programme !== null && et.programme !== undefined && !r.financement?.programmes?.[et.programme]) {
        e.push(`Scénario « ${s.id} » : programme inconnu « ${et.programme} ».`);
      }
      if (et.type === 'refinancement' && !et.programme) e.push(`Scénario « ${s.id} » : le refinancement doit nommer un programme.`);
      if (et.type === 'refinancement' && (!nombre(et.mois) || et.mois < 1 || et.mois > 120)) {
        e.push(`Scénario « ${s.id} » : le mois du refinancement doit être entre 1 et 120.`);
      }
    }
    if ((s.etapes ?? []).filter((et) => et.type === 'refinancement').length > 2) {
      e.push(`Scénario « ${s.id} » : au plus deux refinancements.`);
    }
  }
  return e;
}

// Déballe l'analyse, fusionne les règles et valide. Lève une erreur lisible si l'analyse est invalide.
// Nombre de mois entre deux dates AAAA-MM-JJ (0 si même mois). null si une date est mal formée.
export function moisEntre(debut, fin) {
  const d = /^(\d{4})-(\d{2})-\d{2}$/.exec(debut ?? '');
  const f = /^(\d{4})-(\d{2})-\d{2}$/.exec(fin ?? '');
  if (!d || !f) return null;
  return (Number(f[1]) * 12 + Number(f[2])) - (Number(d[1]) * 12 + Number(d[2]));
}

export const APPROCHES = ['gre_a_gre', 'rachat_bail', 'reprise_renovation', 'aucun'];

// Complète les hypothèses absentes à partir des règles. Retourne la liste des défauts utilisés et des erreurs bloquantes.
function completerDefauts(a, r) {
  const defauts = [];
  const erreurs = [];
  const h = a.hypotheses;
  const absent = (x) => x === null || x === undefined;
  if (absent(a.immeuble.marche)) { a.immeuble.marche = 'montreal'; defauts.push('marché (Montréal et couronnes)'); }
  const tga = r.tga?.[a.immeuble.marche];
  if (!tga) erreurs.push(`Marché inconnu « ${a.immeuble.marche} » (attendu : ${Object.keys(r.tga ?? {}).join(', ')}).`);
  else {
    const evaluationDonnee = !absent(h.tga_evaluation);
    if (!evaluationDonnee) { h.tga_evaluation = tga.evaluation; defauts.push('TGA d’évaluation'); }
    if (absent(h.tga_sortie)) {
      // TGA de sortie du marché, sans jamais descendre sous le TGA d'évaluation du dossier.
      h.tga_sortie = nombre(h.tga_evaluation) ? Math.max(h.tga_evaluation, tga.sortie) : tga.sortie;
      defauts.push('TGA de sortie');
    }
  }
  const rp = a.repositionnement = a.repositionnement ?? {};
  if (absent(rp.approche)) { rp.approche = r.repositionnement.approche_defaut; defauts.push('approche de repositionnement'); }
  if (!APPROCHES.includes(rp.approche)) erreurs.push(`Approche de repositionnement inconnue « ${rp.approche} » (attendu : ${APPROCHES.join(', ')}).`);
  else {
    const base = r.repositionnement[rp.approche] ?? {};
    for (const [k, x] of Object.entries(base)) if (k !== 'capture_ecart' && k !== 'horizon_mois' && absent(rp[k])) rp[k] = x;
    if (absent(rp.taux_acceptation)) rp.taux_acceptation = 1;
    if (absent(rp.seuil_vise)) rp.seuil_vise = r.repositionnement.seuil_vise;
    if (absent(h.capture_cible) && absent(h.capture_ecart)) { h.capture_ecart = base.capture_ecart ?? 0; defauts.push('cible de loyers'); }
    if (absent(h.horizon_capture_mois)) { h.horizon_capture_mois = base.horizon_mois ?? 0; defauts.push('délai de capture'); }
  }
  if (absent(h.ecarts_pdb)) h.ecarts_pdb = { ...r.prix.ecarts_pdb };
  return { defauts, erreurs };
}

export function preparer(analyse, reglesDefaut) {
  if (analyse?.version === 1 || (analyse && analyse.version === undefined && analyse.unites)) {
    throw new Error('Fichier de version 1 : lancer « node outils/migrer.mjs "<dossier>" » pour le convertir à la version 2.');
  }
  const a = deballer(analyse);
  const r = fusionnerRegles(reglesDefaut, analyse?.regles);
  a.unites = Array.isArray(a.unites) ? a.unites : [];
  a.revenus_accessoires = Array.isArray(a.revenus_accessoires) ? a.revenus_accessoires : [];
  a.depenses = a.depenses ?? {};
  a.acquisition = a.acquisition ?? {};
  a.acquisition.travaux = Array.isArray(a.acquisition.travaux) ? a.acquisition.travaux : [];
  a.hypotheses = a.hypotheses ?? {};
  a.immeuble = a.immeuble ?? {};
  const complement = completerDefauts(a, r);
  a.defauts = complement.defauts;
  const erreurs = complement.erreurs.concat(valider(a, r));
  if (erreurs.length > 0) throw new Error(`Analyse invalide :\n- ${erreurs.join('\n- ')}`);
  if (!nombre(a.hypotheses.horizon_detention_ans)) a.hypotheses.horizon_detention_ans = r.projection.horizon_detention_ans;
  a.hypotheses.horizon_detention_ans = Math.min(10, Math.max(1, Math.round(a.hypotheses.horizon_detention_ans)));
  return { a, r };
}

// Règles dont la date dépasse `moisMax` mois avant la date de l'analyse.
export function reglesPerimees(reglesDefaut, dateAnalyse, moisMax = 6) {
  const ref = new Date(`${dateAnalyse}T00:00:00Z`);
  if (Number.isNaN(ref.getTime())) return [];
  const limite = new Date(ref);
  limite.setUTCMonth(limite.getUTCMonth() - moisMax);
  const sortie = [];
  const parcourir = (x, chemin) => {
    if (estSourcee(x)) {
      if (typeof x.date === 'string') {
        const d = new Date(`${x.date}T00:00:00Z`);
        if (!Number.isNaN(d.getTime()) && d < limite) sortie.push({ chemin, date: x.date });
      }
      return;
    }
    if (estObjet(x)) for (const k of Object.keys(x)) if (!k.startsWith('_')) parcourir(x[k], chemin ? `${chemin}.${k}` : k);
  };
  parcourir(reglesDefaut, '');
  return sortie;
}
