// Compte de projet : coût de revient de l'acquisition.
import { droitsMutation } from './mutation.mjs';

export function compteProjet(prix, rev, a, r) {
  const logements = a.unites.length;
  const mutation = droitsMutation(prix, a.immeuble.evaluation_municipale ?? null, r.mutation[a.immeuble.bareme_mutation]);
  const frais_transaction = r.projet.frais_transaction_par_porte * logements;
  const courtage = r.projet.courtage_pct * prix;
  const travaux = a.acquisition.travaux.reduce((s, t) => s + (t.montant ?? 0), 0);
  // Rachats de bail et indemnités : seulement sur la hausse des unités louées.
  const hausseMensuelle = rev.unites.filter((u) => !u.vacante).reduce((s, u) => s + (u.cible - u.loyer), 0);
  const frais_negociation = r.projet.facteur_negociation_mois * hausseMensuelle;
  return {
    prix, frais_transaction, mutation, courtage, travaux, frais_negociation,
    cout_total: prix + frais_transaction + mutation.droits + courtage + travaux + frais_negociation,
  };
}
