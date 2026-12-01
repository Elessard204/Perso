// Compte de projet : coût de revient de l'acquisition.
import { droitsMutation } from './mutation.mjs';
import { planRepositionnement } from './repositionnement.mjs';

export function compteProjet(prix, rev, a, r, plan = null) {
  const programme = plan ?? planRepositionnement(rev, a, r);
  const logements = a.unites.length;
  const mutation = droitsMutation(prix, a.immeuble.evaluation_municipale ?? null, r.mutation[a.immeuble.bareme_mutation]);
  const frais_transaction = r.projet.frais_transaction_par_porte * logements;
  const courtage = r.projet.courtage_pct * prix;
  const travaux = a.acquisition.travaux.reduce((s, t) => s + (t.montant ?? 0), 0);
  // Programme de repositionnement : compensations, thermopompes, indemnités et rénovations de reprise.
  // `frais_negociation` en est la part versée au rythme des hausses de loyer.
  return {
    prix, frais_transaction, mutation, courtage, travaux,
    repositionnement: programme.cout.total, frais_negociation: programme.cout.au_rythme,
    cout_total: prix + frais_transaction + mutation.droits + courtage + travaux + programme.cout.total,
  };
}
