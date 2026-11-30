// Partage des flux entre 2L (commandité) et les partenaires passifs.
import { tri, multipleSurEquite } from './rendement.mjs';

export const MODELES_PARTENAIRES = {
  prioritaire: { modele: 'prioritaire', part_passifs: 0.8, rendement_prioritaire: 0.08, partage_surplus_passifs: 0.7,
    refinancement_capital_passifs_dabord: true, portage_par_2l: true, honoraires_acquisition_pct: 0, honoraires_gestion_actifs_pct: 0 },
  prorata: { modele: 'prorata', part_passifs: 0.8, rendement_prioritaire: 0, partage_surplus_passifs: 0.8,
    refinancement_capital_passifs_dabord: false, portage_par_2l: false, honoraires_acquisition_pct: 0, honoraires_gestion_actifs_pct: 0 },
  prioritaire_honoraires: { modele: 'prioritaire_honoraires', part_passifs: 0.8, rendement_prioritaire: 0.08, partage_surplus_passifs: 0.7,
    refinancement_capital_passifs_dabord: true, portage_par_2l: true, honoraires_acquisition_pct: 0.01, honoraires_gestion_actifs_pct: 0.01 },
};

// Paramètres effectifs : le modèle nommé, surchargé par les champs fournis.
export function parametresPartenaires(p) {
  const base = MODELES_PARTENAIRES[p?.modele] ?? MODELES_PARTENAIRES.prioritaire;
  const out = { ...base };
  for (const k of Object.keys(base)) if (p && p[k] !== undefined && p[k] !== null) out[k] = p[k];
  return out;
}

// fluxAnnuels : [{ an, exploitation, capital_sorti, evenement_capital }], an 0 = clôture.
export function partager(fluxAnnuels, prixPaye, rbeAnnuels, params) {
  const p = params;
  const partP = p.part_passifs;
  let capitalP = 0; // capital non rendu des passifs
  let capital2L = 0;
  let impaye = 0; // rendement prioritaire accumulé et non versé
  const passifs = { apports: 0, distributions: [], flux: [] };
  const commandite = { apports: 0, distributions: [], flux: [], honoraires: 0, promote: 0 };
  const annuel = [];
  let surplusTotal = 0;
  let surplus2LTotal = 0;

  for (let k = 0; k < fluxAnnuels.length; k++) {
    const f = fluxAnnuels[k];
    const ligne = { an: f.an, prioritaire_verse: 0, capital_rendu_passifs: 0, capital_rendu_2l: 0, surplus_passifs: 0, surplus_2l: 0, honoraires_2l: 0 };
    let apportP = 0;
    let apport2L = 0;
    let distP = 0;
    let dist2L = 0;
    let honoraires = 0;

    // Rendement prioritaire de l'année, sur le capital non rendu en début d'année.
    impaye += capitalP * p.rendement_prioritaire;

    // 1. Apports de capital, au prorata.
    let aApporter = f.capital_sorti;
    if (k === 0 && p.honoraires_acquisition_pct > 0) {
      const h = p.honoraires_acquisition_pct * prixPaye;
      aApporter += h;
      honoraires += h;
    }
    apportP += aApporter * partP;
    apport2L += aApporter - aApporter * partP;

    // 2. Exploitation de l'année.
    if (f.exploitation < 0) {
      const manque = -f.exploitation;
      if (p.portage_par_2l) apport2L += manque;
      else { apportP += manque * partP; apport2L += manque - manque * partP; }
    }
    capitalP += apportP;
    capital2L += apport2L;

    const verserSurplus = (montant) => {
      const aP = montant * p.partage_surplus_passifs;
      ligne.surplus_passifs += aP; ligne.surplus_2l += montant - aP;
      distP += aP; dist2L += montant - aP;
      surplusTotal += montant; surplus2LTotal += montant - aP;
    };
    const verserPrioritaire = (disponible) => {
      const x = Math.min(disponible, impaye);
      impaye -= x; distP += x; ligne.prioritaire_verse += x;
      return disponible - x;
    };

    if (f.exploitation > 0) {
      let dispo = f.exploitation;
      const h = Math.min(dispo, p.honoraires_gestion_actifs_pct * (rbeAnnuels[k] ?? 0));
      dispo -= h; honoraires += h;
      dispo = verserPrioritaire(dispo);
      if (dispo > 0) verserSurplus(dispo);
    }

    // 3. Événement de capital (encaisse du refinancement, produit de la vente).
    if (f.evenement_capital > 0) {
      let dispo = verserPrioritaire(f.evenement_capital);
      if (p.refinancement_capital_passifs_dabord) {
        const x = Math.min(dispo, capitalP);
        capitalP -= x; dispo -= x; distP += x; ligne.capital_rendu_passifs += x;
        const y = Math.min(dispo, capital2L);
        capital2L -= y; dispo -= y; dist2L += y; ligne.capital_rendu_2l += y;
      } else {
        const total = capitalP + capital2L;
        const rendu = Math.min(dispo, total);
        const x = total > 0 ? rendu * capitalP / total : 0;
        capitalP -= x; capital2L -= rendu - x; dispo -= rendu;
        distP += x; dist2L += rendu - x;
        ligne.capital_rendu_passifs += x; ligne.capital_rendu_2l += rendu - x;
      }
      if (dispo > 0) verserSurplus(dispo);
    }

    ligne.honoraires_2l = honoraires;
    passifs.apports += apportP; commandite.apports += apport2L; commandite.honoraires += honoraires;
    passifs.distributions.push(distP); commandite.distributions.push(dist2L + honoraires);
    passifs.flux.push(distP - apportP); commandite.flux.push(dist2L + honoraires - apport2L);
    annuel.push(ligne);
  }
  commandite.promote = surplus2LTotal - (1 - partP) * surplusTotal;
  passifs.tri = tri(passifs.flux, 1); passifs.multiple = multipleSurEquite(passifs.flux);
  commandite.tri = tri(commandite.flux, 1); commandite.multiple = multipleSurEquite(commandite.flux);
  return { params: p, passifs, commandite, annuel };
}

// Agrège la simulation mensuelle en flux annuels (an 0 = clôture, jusqu'à l'horizon de détention).
export function fluxAnnuelsPourPartage(sim, rend) {
  const H = rend.horizon_ans;
  const encaisseParMois = new Map(sim.refinancements.map((x) => [x.mois, x.encaisse_liberee]));
  const mdf = sim.cloture.mise_de_fonds;
  const lignes = [{ an: 0, exploitation: 0, capital_sorti: Math.max(0, mdf), evenement_capital: Math.max(0, -mdf) }];
  for (let an = 1; an <= H; an++) {
    const l = { an, exploitation: 0, capital_sorti: 0, evenement_capital: 0 };
    for (let m = (an - 1) * 12 + 1; m <= an * 12; m++) {
      const expl = sim.mensuel.flux_exploitation[m - 1];
      const encaisse = encaisseParMois.get(m) ?? 0;
      l.exploitation += expl;
      l.capital_sorti += expl - sim.mensuel.flux_equite[m] + encaisse; // travaux et frais de négociation
      if (encaisse >= 0) l.evenement_capital += encaisse; else l.capital_sorti += -encaisse;
    }
    if (an === H) {
      if (rend.produit_net >= 0) l.evenement_capital += rend.produit_net; else l.capital_sorti += -rend.produit_net;
    }
    lignes.push(l);
  }
  return lignes;
}

function rbeParAn(sim, rend) {
  return [0, ...sim.annuel.slice(0, rend.horizon_ans).map((x) => x.rbe)];
}

// Les trois modèles de départ, côte à côte.
export function comparerModeles(sim, rend, prix) {
  const flux = fluxAnnuelsPourPartage(sim, rend);
  const rbe = rbeParAn(sim, rend);
  return Object.values(MODELES_PARTENAIRES).map((m) => {
    const x = partager(flux, prix, rbe, m);
    return { modele: m.modele, params: m,
      passifs: { apports: x.passifs.apports, tri: x.passifs.tri, multiple: x.passifs.multiple },
      commandite: { apports: x.commandite.apports, tri: x.commandite.tri, multiple: x.commandite.multiple, honoraires: x.commandite.honoraires, promote: x.commandite.promote } };
  });
}

// Partage retenu pour le dossier et comparaison des modèles.
export function partagePourScenario(sim, rend, prix, parametres) {
  const params = parametresPartenaires(parametres);
  return { retenu: partager(fluxAnnuelsPourPartage(sim, rend), prix, rbeParAn(sim, rend), params),
    comparaison: comparerModeles(sim, rend, prix) };
}
