# Analyste d'acquisition 2L — volet 1 — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une compétence Claude `analyse-acquisition` qui, à partir d'un fichier `analyse.json` par immeuble, calcule tout le dossier avec un moteur fixe et produit un rapport HTML interactif et deux présentations PowerPoint.

**Architecture:** Un moteur de calcul en modules JavaScript purs (`moteur/*.mjs`), sans dépendance, dont le point d'entrée est `analyser(analyse, regles)`. Des outils en ligne de commande (`outils/*.mjs`) lisent un dossier d'analyse, appellent le moteur et écrivent les livrables. Le rapport embarque une copie assemblée du même moteur pour recalculer dans le navigateur.

**Tech Stack:** Node 20+ (modules ES, `node:test`, `node:assert/strict`), HTML/CSS/JS sans cadre ni CDN pour le rapport, `pptxgenjs` 4.x pour les présentations (seule dépendance).

**Spec:** `docs/superpowers/specs/2026-11-30-analyse-acquisition-design.md`

## Global Constraints

- Tout le code vit sous `analyse-acquisition/`. Ne pas toucher à `rapports-clients/`.
- `moteur/` : aucune dépendance, aucun accès au disque, au réseau ni à l'horloge. Fonctions pures. Mêmes intrants, mêmes résultats.
- Contrainte d'assemblage : dans `moteur/`, chaque import tient sur une ligne de la forme `import { a, b } from './x.mjs';` et chaque export est `export function` ou `export const` au premier niveau. Aucun `export default`, aucun nom de premier niveau en double entre modules.
- Noms de champs, messages, textes d'interface et commentaires en français. Montants en dollars canadiens; taux en décimales (0,0425 s'écrit `0.0425`).
- Le moteur garde la pleine précision; seul l'affichage arrondit. Format d'affichage : `1 234 567 $`, `4,25 %`, `1,03` (espace insécable comme séparateur de milliers, virgule décimale).
- Aucune donnée de dossier réel dans le dépôt. Le seul dossier versé est le dossier fictif `demo/`.
- Une valeur manquante reste `null` et ressort comme signal; jamais de valeur inventée, jamais de `NaN` ni d'`Infinity` dans les résultats.
- Convention de dette (classeurs de septembre 2026) : les plafonds RCD et RPV s'appliquent au prêt brut, prime incluse. Avance nette = prêt brut ÷ (1 + prime). Service de dette = paiement sur le prêt brut au taux réel.
- Capture : `capture_cible` est un pourcentage du loyer potentiel plein marché (pas de l'écart).
- Chaque commit se termine par les deux lignes d'attribution de la session.

## Review Focus

1. **Unité vacante ou typologie sans loyer marchand.** Une unité à 0 $ est traitée comme vacante (aucuns frais de négociation, louée au loyer cible après le délai de location). Une typologie absente de `loyers_marche` fait échouer la validation avec un message qui nomme la typologie. → tâches 2 et 3.
2. **Refinancement qui ne couvre pas la dette à rembourser.** L'encaisse libérée est négative : le moteur l'inscrit comme une injection de capital, ne plante pas, et lève le signal `refinancement_deficitaire`. → tâches 5 et 7.
3. **Scénario sans refinancement** (un seul prêt assuré à l'achat). Tous les indicateurs « après refinancement » se rapportent alors au prêt en vigueur au mois 12; l'encaisse libérée vaut 0. → tâche 5.
4. **TRI incalculable** (aucun changement de signe dans les flux). Le résultat est `null`, affiché « n. d. », et le critère de score correspondant vaut 0. → tâches 6, 7 et 10.
5. **Données facultatives absentes** (évaluation municipale, échéances de baux, prix visé, TGA ou TRI visés, partenaires). Le moteur calcule quand même; chaque absence lève son signal ou met la sortie concernée à `null`. → tâches 2 et 7.

---

## Structure des fichiers

```
analyse-acquisition/
  SKILL.md                  consignes de l'analyste (tâche 12)
  README.md                 installation, commandes, structure (tâche 12)
  package.json              "type": "module", script "test", dépendance pptxgenjs
  regles-2l.json            valeurs par défaut, chacune sourcée et datée
  moteur/
    hypotheque.mjs          taux mensuel, constante, paiement, solde
    mutation.mjs            droits de mutation par tranches
    intrants.mjs            lecture des valeurs sourcées, fusion des règles, validation
    revenus.mjs             rôle des loyers, loyers cibles, niveaux de capture, calendrier
    exploitation.mjs        dépenses normalisées, RNE, valeur, indicateurs
    projet.mjs              compte de projet
    financement.mjs         capacité d'emprunt d'un programme
    scenario.mjs            simulation mensuelle sur 120 mois d'un scénario
    rendement.mjs           TRI, multiple, sources de rendement
    stress.mjs              scénarios de stress
    partenaires.mjs         partage 2L / partenaires passifs
    decision.mjs            score, signaux, échelle de prix, repères, prix cible
    analyser.mjs            point d'entrée
  outils/
    dossier.mjs             lire / écrire / archiver un dossier d'analyse
    calculer.mjs            CLI : resultats.json
    assembler-moteur.mjs    assemble moteur/ en un seul script pour le navigateur
    rapport.mjs             CLI : rapport.html
    presentation.mjs        CLI : presentation-associes.pptx / presentation-partenaires.pptx
    plan-presentation.mjs   contenu des diapositives (pur, testable)
    format.mjs              formatage des montants, taux, ratios
  gabarits/
    rapport.html            squelette
    rapport.css
    rapport-ui.js           rendu et curseurs (navigateur)
  demo/Immeuble Démo, Ville (12plex)/analyse.json
  tests/*.test.mjs
```

## Formats partagés

**Valeur sourcée.** Partout où `analyse.json` attend un nombre, il accepte soit un nombre, soit `{ "valeur": 18000, "source": "Compte de taxes 2026", "etat": "confirme" }`. États : `confirme`, `declare`, `hypothese`, `manquant` (valeur `null`).

**`analyse.json`** (champs facultatifs marqués `?`) :

```json
{
  "version": 1,
  "meta": { "date_analyse": "2026-11-30", "analyste": "Éric Lessard", "sources": ["Fiche du courtier"] },
  "immeuble": { "nom": "Immeuble Démo", "adresse": "100 rue Fictive", "municipalite": "Ville",
                "logements": 12, "annee_construction?": 1975, "description?": "",
                "evaluation_municipale?": 1900000, "bareme_mutation": "montreal_2026" },
  "unites": [ { "id": "1", "type": "3½", "loyer": 900, "echeance?": "2027-06-30",
                "occupation_depuis?": "2015-07-01", "note?": "" } ],
  "loyers_marche": { "3½": { "valeur": 1100, "source": "Comparables", "etat": "hypothese" } },
  "revenus_accessoires": [ { "nom": "Stationnement", "mensuel": 300 } ],
  "depenses": { "taxes_municipales": 18000, "taxes_scolaires": 1500, "assurance": 9000,
                "energie": 2500, "autres_reelles?": [ { "nom": "Déneigement", "annuel": 0 } ] },
  "acquisition": { "prix_demande": 2300000, "prix_vise?": 2100000, "date_cloture": "2027-03-01",
                   "travaux": [ { "nom": "Rénovations", "montant": 60000, "mois": 6 } ] },
  "hypotheses": { "tga_evaluation": 0.0425, "capture_cible": 0.90, "horizon_capture_mois": 18,
                  "horizon_detention_ans": 5, "tga_vise?": 0.045, "tri_vise?": 0.15 },
  "scenarios": [ { "id": "A", "nom": "Transitoire puis APH 50", "base": true, "etapes": [] } ],
  "partenaires?": { "modele": "prioritaire", "part_passifs": 0.8, "rendement_prioritaire": 0.08,
                    "partage_surplus_passifs": 0.7, "refinancement_capital_passifs_dabord": true,
                    "portage_par_2l": true, "honoraires_acquisition_pct": 0, "honoraires_gestion_actifs_pct": 0 },
  "regles?": {},
  "donnees_manquantes": [ { "donnee": "Échéances des baux", "criticite": "bloquant", "pourquoi": "…" } ],
  "commentaire?": { "recommandation": "", "raisons": [], "conditions_offre": [], "negociation": [],
                    "points_attention": [ { "gravite": "eleve", "titre": "", "detail": "", "action": "" } ] }
}
```

Le prix analysé est `prix_vise` s'il existe, sinon `prix_demande`.

**Étapes d'un scénario** (`mois` compté depuis la clôture, 0 = clôture) :

```json
{ "type": "pret", "mois": 0, "nom": "Prêt transitoire", "programme": null,
  "rpv_prix": 0.75, "taux": 0.07, "amortissement_ans": 0, "frais_pct": 0.015,
  "part_travaux_financee": 0.75, "terme_ans": 2 }
{ "type": "pret", "mois": 0, "nom": "APH 50 à l'achat", "programme": "aph_50", "terme_ans": 5 }
{ "type": "balance_vente", "mois": 0, "montant": 500000, "taux": 0.05, "rembourse_au_refinancement": true }
{ "type": "refinancement", "mois": 18, "programme": "aph_50", "base_rpv": "valeur_economique",
  "frais": 8000, "terme_ans": 5, "taux_renouvellement?": 0.0425 }
```

`amortissement_ans: 0` = intérêts seulement. `base_rpv` : `valeur_economique` ou `cout_acquisition` (règle des 24 mois). Un prêt avec `programme` tire ses paramètres de `regles.financement.programmes[programme]`; un prêt sans programme utilise `rpv_prix` et n'a pas de prime. Un `refinancement` rembourse tous les prêts de type `pret` en cours, et les balances de vente marquées `rembourse_au_refinancement`.

---

### Task 1 : Socle, hypothèque et droits de mutation

**Files:**
- Create: `analyse-acquisition/package.json`, `analyse-acquisition/regles-2l.json`, `analyse-acquisition/moteur/hypotheque.mjs`, `analyse-acquisition/moteur/mutation.mjs`
- Test: `analyse-acquisition/tests/hypotheque.test.mjs`, `analyse-acquisition/tests/mutation.test.mjs`
- Modify: `.gitignore` (ajouter `analyse-acquisition/node_modules/` et `resultats.json`)

**Interfaces:**
- Produces:
  - `tauxMensuel(tauxNominal: number): number` — `(1 + t/2)^(1/6) − 1`
  - `constanteHypothecaire(tauxNominal: number, annees: number): number` — annuelle; si `annees` = 0, retourne `tauxNominal` (intérêts seulement, 12 versements de `t/12`)
  - `paiementMensuel(capital, tauxNominal, annees): number`
  - `soldeApres(capital, tauxNominal, annees, moisEcoules): number` — capital inchangé si `annees` = 0
  - `droitsMutation(prix: number, evaluationMunicipale: number|null, bareme: {plafonds: number[], taux: number[], facteur_comparatif: number}): {base: number, droits: number, tranches: Array<{de, a, taux, montant}>}`
  - `regles-2l.json` : structure ci-dessous, lue par toutes les tâches suivantes.

`regles-2l.json` — chaque feuille est `{ "valeur": …, "source": "…", "date": "AAAA-MM-JJ" }`; les valeurs viennent de l'annexe de la spec :

```
depenses:    entretien_par_porte 700 · conciergerie_par_porte 400 · fonds_remplacement_par_porte 190 ·
             gestion_pct_rbe 0.05 · autres_pct_rbe 0.01 · vacance 0.03
projet:      frais_transaction_par_porte 1000 · courtage_pct 0.01 · facteur_negociation_mois 36 ·
             delai_location_mois 2
projection:  indexation_revenus 0.03 · inflation_depenses 0.03 · frais_vente 0.03 · horizon_detention_ans 5
financement: programmes { aph_100, aph_70, aph_50, schl_standard, conventionnel } chacun avec
             rpv · taux_test · taux_reel · amortissement_ans · rcd_min · prime
             (aph_100 et aph_70 : rpv 0.95; aph_50 et schl_standard : 0.85; conventionnel : 0.75, prime 0;
              les autres : taux_test 0.038, taux_reel 0.0425, amortissement 40, rcd_min 1.10, prime 0.0467;
              conventionnel : taux_test et taux_reel 0.055, amortissement 25, rcd_min 1.20)
mutation:    montreal_2026 · palier_3 · provincial — plafonds et taux de l'annexe, facteur_comparatif 1
stress:      baisse_loyers 0.10 · vacance_crise 0.10 · hausse_taux 0.02
reperes:     valeur_creee_min 0 · rcd_refinancement_min 1.00 · tri_min 0.15 · multiple_min 2.0
decision:    echelle_prix_etendue 0.20 · echelle_prix_pas 0.025 · marge_retrait 0.07 · tga_sensibilite [0.0375,0.04,0.0425,0.045,0.0475,0.05]
score:       ponderations et bornes de l'annexe · seuils_verdict [78,64,50,36]
```

Les paramètres du programme `conventionnel` ne figurent pas dans les classeurs : source « hypothèse Claude, à confirmer avec le courtier ».

- [ ] **Step 1 : Écrire les tests**

```js
// hypotheque.test.mjs
test('taux mensuel en composition semi-annuelle', () => {
  assert.ok(Math.abs(tauxMensuel(0.038) - 0.003142) < 5e-7);
  assert.ok(Math.abs(tauxMensuel(0.0425) - 0.003511) < 5e-7);
});
test('constantes du montage de référence', () => {
  assert.ok(Math.abs(constanteHypothecaire(0.038, 40) - 0.04845) < 5e-6);
  assert.ok(Math.abs(constanteHypothecaire(0.0425, 40) - 0.05175) < 5e-6);
});
test('intérêts seulement', () => {
  assert.equal(constanteHypothecaire(0.07, 0), 0.07);
  assert.equal(soldeApres(1_000_000, 0.07, 0, 18), 1_000_000);
});
test('le solde tombe à zéro à la fin de l’amortissement', () => {
  assert.ok(Math.abs(soldeApres(1_000_000, 0.0425, 40, 480)) < 0.01);
});
test('solde après 12 mois = capital − capital remboursé', () => {
  // 7 594 196 $ à 4,25 % sur 40 ans : solde de fin d'an 1 = 7 519 680 $ (classeur de septembre)
  assert.ok(Math.abs(soldeApres(7_594_196, 0.0425, 40, 12) - 7_519_680) < 5);
});

// mutation.test.mjs  (bareme = regles.mutation.montreal_2026 déballé)
test('Montréal 2026 sur 10,5 M$', () => assert.equal(droitsMutation(10_500_000, 8_396_300, mtl).droits, 372_895.5));
test('Montréal 2026 sur 4 M$', () => assert.equal(droitsMutation(4_000_000, null, mtl).droits, 112_895.5));
test('la base est le plus élevé du prix et de l’évaluation', () =>
  assert.equal(droitsMutation(1_000_000, 1_500_000, mtl).base, 1_500_000));
test('prix nul', () => assert.equal(droitsMutation(0, null, mtl).droits, 0));
```

- [ ] **Step 2 : Lancer `cd analyse-acquisition && node --test tests/` — échec attendu (modules absents).**
- [ ] **Step 3 : Écrire `package.json` (`"type": "module"`, `"scripts": {"test": "node --test tests/"}`, `"engines": {"node": ">=20"}`), `regles-2l.json`, `hypotheque.mjs`, `mutation.mjs`.**
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : socle, hypothèque et droits de mutation`.**

---

### Task 2 : Intrants — valeurs sourcées, règles, validation, dossier de démonstration

**Files:**
- Create: `analyse-acquisition/moteur/intrants.mjs`, `analyse-acquisition/demo/Immeuble Démo, Ville (12plex)/analyse.json`
- Test: `analyse-acquisition/tests/intrants.test.mjs`

**Interfaces:**
- Produces:
  - `v(x): number|null` — déballe une valeur sourcée (nombre, objet, `null`/`undefined` → `null`).
  - `fusionnerRegles(reglesDefaut, surcharges): object` — fusion en profondeur; le résultat est déballé (chaque feuille devient sa valeur brute).
  - `valider(analyse, regles): string[]` — liste d'erreurs en français, vide si valide.
  - `preparer(analyse, reglesDefaut): {a: object, r: object}` — lance `valider` (lève `Error` avec toutes les erreurs jointes par `\n`), retourne l'analyse avec valeurs déballées et les règles fusionnées. Toutes les tâches suivantes travaillent sur `a` et `r`.
  - `reglesPerimees(reglesDefaut, dateAnalyse: string, moisMax = 6): Array<{chemin, date}>`.

Erreurs que `valider` doit produire (texte exact du début de message) : `Aucune unité au rôle des loyers`; `Le nombre d'unités (N) ne correspond pas à immeuble.logements (M)`; `Typologie « X » sans loyer marchand`; `Loyer négatif à l'unité « id »`; `Prix demandé manquant`; `Aucun scénario de financement`; `Aucun scénario marqué « base »` (et `Plusieurs scénarios marqués « base »`); `Scénario « id » : programme inconnu « p »`; `Barème de mutation inconnu « b »`; `capture_cible doit être entre 0 et 1,5`.

Dossier de démonstration : 12 logements — unités 1 à 6 en 3½ à 900 $, 7 à 11 en 4½ à 1 100 $, 12 en 4½ vacante (0 $). Échéances : unités 1 à 8 au `2027-06-30`, 9 à 11 sans échéance. Loyers marchands 3½ = 1 100 $, 4½ = 1 400 $. Accessoires : stationnement 300 $/mois. Dépenses : taxes municipales 18 000, scolaires 1 500, assurance 9 000, énergie 2 500. Prix demandé 2 300 000, prix visé 2 100 000, évaluation municipale 1 900 000, barème `montreal_2026`, clôture `2027-03-01`, travaux 60 000 au mois 6. Hypothèses : TGA 0,0425, capture 0,90, horizon 18 mois, détention 5 ans, TGA visé 0,045, TRI visé 0,15. Trois scénarios : **A** (base) prêt transitoire `rpv_prix` 0,75 à 7 % intérêts seulement, frais 1,5 %, 75 % des travaux financés, puis refinancement `aph_50` au mois 18 sur valeur économique, frais 8 000; **B** comme A plus une balance de vente de 200 000 à 5 % remboursée au refinancement; **C** un seul prêt `aph_50` à l'achat, sans refinancement. Partenaires : modèle `prioritaire` aux valeurs du format ci-dessus.

- [ ] **Step 1 : Écrire les tests** — `v` sur les trois formes; `fusionnerRegles` (une surcharge `{depenses:{vacance:0.05}}` change `r.depenses.vacance` et laisse `r.depenses.entretien_par_porte` à 700); la démo est valide (`valider` → `[]`); chaque erreur de la liste ci-dessus est produite par une copie modifiée de la démo (retirer une typologie de `loyers_marche`, changer `logements`, etc.); `reglesPerimees` retourne des entrées quand `dateAnalyse` dépasse de plus de six mois la date d'une règle.
- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `intrants.mjs` et le `analyse.json` de démonstration.**
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : intrants, validation et dossier de démonstration`.**

---

### Task 3 : Revenus, exploitation et valeur

**Files:**
- Create: `analyse-acquisition/moteur/revenus.mjs`, `analyse-acquisition/moteur/exploitation.mjs`
- Test: `analyse-acquisition/tests/exploitation.test.mjs`

**Interfaces:**
- Consumes: `preparer` (tâche 2).
- Produces:
  - `analyserRevenus(a, r): { unites: Array<{id, type, loyer, marche, cible, ecart, vacante, echeance}>, loyers_en_place_annuel, loyers_potentiel_annuel, accessoires_annuel, pct_en_place, facteur_capture }`
    - `marche` = max(loyer marchand de la typologie, loyer en place) — règle 2L du plancher.
    - `facteur_capture` k = borné entre 0 et 1 de `(capture_cible × potentiel − en_place) ÷ (potentiel − en_place)`; `cible` = `loyer + (marche − loyer) × k`.
  - `calendrierLoyers(rev, a, r): number[]` — 120 valeurs, loyer mensuel total (hors accessoires, avant indexation) pour les mois 1 à 120. Une unité avec échéance passe à sa cible le mois qui suit l'échéance (échéance déjà passée à la clôture : mois 1 + 12, soit au renouvellement suivant). Une unité sans échéance suit une rampe linéaire de son loyer à sa cible sur `horizon_capture_mois` (horizon 0 : cible dès le mois 1). Une unité vacante vaut 0 jusqu'à `delai_location_mois`, puis sa cible.
  - `exploitation(rbp: number, a, r): { rbp, vacance, rbe, depenses: {reelles, entretien, conciergerie, fonds_remplacement, gestion, autres, total}, ratio_depenses, rne }`
  - `niveauxCapture(rev, a, r): Array<{etiquette, pct, rbp, rbe, depenses_total, ratio_depenses, rne, valeur}>` — lignes : « En place », puis 75 % à 100 % par pas de 5 %. `rbp` = accessoires + pct × potentiel. `valeur` = rne ÷ `tga_evaluation`.
  - `sensibiliteValeur(niveaux, r): Array<{tga, valeurs: number[]}>` sur `r.decision.tga_sensibilite`.
  - `indicateurs(niveauEnPlace, prix, a): { tga_acquisition, mrb, mrn, prix_par_porte }`.

- [ ] **Step 1 : Écrire les tests (valeurs de la démo calculées à la main)**

```js
const { a, r } = preparer(demo, regles);
const rev = analyserRevenus(a, r);
assert.equal(rev.loyers_en_place_annuel, 130_800);
assert.equal(rev.loyers_potentiel_annuel, 180_000);
assert.equal(rev.accessoires_annuel, 3_600);
assert.ok(Math.abs(rev.facteur_capture - 31_200 / 49_200) < 1e-12);
const n = niveauxCapture(rev, a, r);
const enPlace = n[0], n90 = n.find(x => x.pct === 0.90);
assert.equal(enPlace.rbp, 134_400);
assert.ok(Math.abs(enPlace.rne - 76_065.92) < 0.005);
assert.equal(n90.rbp, 165_600);
assert.ok(Math.abs(n90.rne - 104_514.08) < 0.005);
assert.ok(Math.abs(n90.valeur - 104_514.08 / 0.0425) < 0.01);
// plancher : une unité déjà au-dessus du marché garde un écart nul
// (copie de la démo avec l'unité 1 à 1 300 $) → rev.unites[0].marche === 1300, ecart === 0
// calendrier : mois 1 → unités 9-11 en rampe, unité 12 à 0; mois 3 → unité 12 à sa cible;
// mois 5 (juillet 2027) → unités 1 à 8 à leur cible; mois 18 et suivants → somme des cibles = 0,9 × 180 000 ÷ 12
const cal = calendrierLoyers(rev, a, r);
assert.equal(cal.length, 120);
assert.ok(Math.abs(cal[17] - 13_500) < 1e-6);
assert.ok(Math.abs(cal[119] - 13_500) < 1e-6);
assert.ok(cal[0] < cal[4] && cal[4] < cal[17]);
const ind = indicateurs(enPlace, 2_300_000, a);
assert.ok(Math.abs(ind.tga_acquisition - 76_065.92 / 2_300_000) < 1e-9);
assert.ok(Math.abs(ind.prix_par_porte - 2_300_000 / 12) < 1e-6);
```

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `revenus.mjs` et `exploitation.mjs`.** Dépenses réelles = taxes municipales + scolaires + assurance + énergie + `autres_reelles`; une dépense réelle `null` compte pour 0 (le signal est levé à la tâche 7).
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : revenus, exploitation et valeur`.**

---

### Task 4 : Compte de projet et capacité d'emprunt

**Files:**
- Create: `analyse-acquisition/moteur/projet.mjs`, `analyse-acquisition/moteur/financement.mjs`
- Test: `analyse-acquisition/tests/financement.test.mjs`

**Interfaces:**
- Consumes: `droitsMutation`, `constanteHypothecaire`, `analyserRevenus`.
- Produces:
  - `compteProjet(prix, rev, a, r): { prix, frais_transaction, mutation: {base, droits, tranches}, courtage, travaux, frais_negociation, cout_total }`
    - `frais_negociation` = `facteur_negociation_mois` × Σ (cible − loyer) sur les unités **non vacantes**.
  - `capaciteEmprunt({ rne, valeur, programme }): { plafond_rcd, plafond_rpv, pret_brut, prime, avance_nette, contrainte: 'RCD'|'RPV', service_annuel, rcd_reel }`
    - `plafond_rcd` = rne ÷ (rcd_min × constante au taux de test); `plafond_rpv` = valeur × rpv; `pret_brut` = le moindre; `avance_nette` = brut ÷ (1 + prime); `service_annuel` = brut × constante au taux réel; `rcd_reel` = rne ÷ service_annuel (0 si service nul).

- [ ] **Step 1 : Écrire les tests**

```js
// compte de projet de la démo au prix de 2 300 000
const p = compteProjet(2_300_000, rev, a, r);
assert.equal(p.frais_transaction, 12_000);
assert.equal(p.courtage, 23_000);
assert.equal(p.travaux, 60_000);
// unités non vacantes : cibles − loyers = k × (6×200 + 5×300) = k × 2 700
assert.ok(Math.abs(p.frais_negociation - 36 * 2_700 * (31_200 / 49_200)) < 1e-6);
assert.ok(Math.abs(p.cout_total - (2_300_000 + 12_000 + p.mutation.droits + 23_000 + 60_000 + p.frais_negociation)) < 1e-6);

// capacité : chiffres du classeur de septembre (RNE 404 748 $, valeur 9 523 474 $, APH 50)
const c = capaciteEmprunt({ rne: 404_748, valeur: 9_523_474, programme: r.financement.programmes.aph_50 });
assert.equal(c.contrainte, 'RCD');
assert.ok(Math.abs(c.pret_brut - 7_594_196) < 400);          // écart d'arrondi de la constante
assert.ok(Math.abs(c.avance_nette - c.pret_brut / 1.0467) < 0.01);
assert.ok(Math.abs(c.rcd_reel - 1.03) < 0.005);
// RPV qui mord
const c2 = capaciteEmprunt({ rne: 404_748, valeur: 5_000_000, programme: r.financement.programmes.aph_50 });
assert.equal(c2.contrainte, 'RPV'); assert.equal(c2.pret_brut, 4_250_000);
// RNE nul ou négatif → prêt 0, pas de NaN
assert.equal(capaciteEmprunt({ rne: -10, valeur: 1e6, programme: r.financement.programmes.aph_50 }).pret_brut, 0);
```

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `projet.mjs` et `financement.mjs`.**
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : compte de projet et capacité d'emprunt`.**

---

### Task 5 : Simulation mensuelle d'un scénario

**Files:**
- Create: `analyse-acquisition/moteur/scenario.mjs`
- Test: `analyse-acquisition/tests/scenario.test.mjs`

**Interfaces:**
- Consumes: tâches 1, 3, 4.
- Produces: `simulerScenario(scenario, prix, ctx): SimulationScenario` où `ctx = { a, r, rev, calendrier, projet }` (`projet` = `compteProjet(prix, …)`).

```
SimulationScenario = {
  id, nom, base,
  cloture: { prets: [{nom, pret_brut, avance_nette, prime, frais, taux, amortissement_ans, contrainte}],
             balance_vente, mise_de_fonds },
  refinancement: null | { mois, programme, rne, valeur, base_rpv, capacite (tâche 4), soldes_rembourses,
                          frais, encaisse_liberee },
  mensuel: { loyers[120], rbe[120], depenses[120], rne[120], service_dette[120], interets[120],
             capital[120], flux_exploitation[120], flux_equite[121], solde_dette[121] },
  annuel: [10 × { an, rbp, rbe, depenses, rne, service_dette, interets, capital, flux, flux_cumule,
                  solde_dette, rcd, valeur, equite }],
  equite: { mise_de_fonds, apports_apres_cloture, equite_totale, portage_transitoire, reserve_suggeree,
            encaisse_liberee, argent_qui_reste, valeur_au_refinancement, equite_au_refinancement, valeur_creee },
  stabilise: { rne, service_annuel, rcd, flux, flux_par_porte_mois, pret_brut, taux_reel, amortissement_ans }
}
```

Règles de calcul (elles ne se déduisent pas des signatures) :

1. **Clôture (mois 0).** Prêt sans programme : `pret_brut` = `rpv_prix` × prix + `part_travaux_financee` × travaux; frais = `frais_pct` × prêt; pas de prime. Prêt avec programme : `capaciteEmprunt` sur le RNE normalisé en place et la valeur = min(prix, RNE en place ÷ TGA). `mise_de_fonds` = prix + frais de transaction + mutation + courtage + frais des prêteurs − avances nettes − balance de vente. `flux_equite[0]` = −`mise_de_fonds`.
2. **Chaque mois m (1 à 120).** Loyers = `calendrier[m−1]` × `(1 + indexation_revenus)^floor((m−1)/12)`; accessoires indexés de la même façon. RBE = (loyers + accessoires) × (1 − vacance). Dépenses = (réelles + barèmes par porte) ÷ 12 × `(1 + inflation_depenses)^floor((m−1)/12)` + (gestion + autres) × RBE. Service de dette = somme des paiements des prêts en cours et des intérêts de la balance de vente.
3. **Sorties de capital après la clôture.** Chaque `travaux[i]` est décaissé à son `mois` (part non financée seulement; `mois` 0 = dans la mise de fonds). Les frais de négociation sont décaissés au prorata de la hausse du calendrier de loyers (part de `calendrier[m−1] − calendrier[m−2]` dans la hausse totale). Ces sorties forment `apports_apres_cloture`. `equite_totale` = `mise_de_fonds` + `apports_apres_cloture`. Le portage (flux d'exploitation négatifs avant refinancement) va dans `flux_equite` mais reste hors de `equite_totale`; son cumul est `portage_transitoire` (≤ 0) et `reserve_suggeree` = −`portage_transitoire` × 1,3.
4. **Refinancement au mois N.** RNE = `exploitation(accessoires + calendrier[N−1] × 12, …).rne`, sans indexation. Valeur = RNE ÷ TGA si `base_rpv` = `valeur_economique`, sinon `projet.cout_total`. `encaisse_liberee` = avance nette − soldes remboursés − frais. Elle s'ajoute à `flux_equite[N]`; négative, c'est une injection. Le nouveau prêt porte le taux réel du programme.
5. **Renouvellement.** Tous les `terme_ans`, le taux du prêt devient `taux_renouvellement` s'il est donné (sinon inchangé); le paiement est recalculé sur le solde et l'amortissement restant.
6. **`flux_equite[m]`** = flux d'exploitation du mois − sorties de capital du mois + encaisse libérée du mois. Aucune vente ici (tâche 6).
7. **Équité.** `argent_qui_reste` = `equite_totale` − `encaisse_liberee`. `valeur_au_refinancement` = RNE du refinancement ÷ TGA. `equite_au_refinancement` = valeur − prêt brut du refinancement. `valeur_creee` = équité − argent qui reste. Sans refinancement : mêmes formules au mois 12 avec le prêt en vigueur, `encaisse_liberee` = 0, `refinancement` = `null`.
8. **Stabilisé.** RNE du refinancement (ou du mois 12 sans refinancement), service annuel du prêt final, `flux_par_porte_mois` = flux ÷ logements ÷ 12.
9. **Annuel.** Sommes des 12 mois; `rcd` = rne ÷ service (0 si service nul); `valeur` = RNE de l'année ÷ TGA; `equite` = valeur − solde de la dette en fin d'année.

- [ ] **Step 1 : Écrire les tests** (démo, prix 2 300 000)

```js
const A = simulerScenario(sc('A'), 2_300_000, ctx);
// clôture
assert.equal(A.cloture.prets[0].pret_brut, 0.75 * 2_300_000 + 0.75 * 60_000);
assert.ok(Math.abs(A.cloture.mise_de_fonds -
  (2_300_000 + 12_000 + ctx.projet.mutation.droits + 23_000 + 0.015 * 1_770_000 - 1_770_000)) < 1e-6);
assert.equal(A.mensuel.flux_equite[0], -A.cloture.mise_de_fonds);
// refinancement au mois 18 sur le RNE à 90 %
assert.equal(A.refinancement.mois, 18);
assert.ok(Math.abs(A.refinancement.rne - 104_514.08) < 0.01);
assert.ok(Math.abs(A.refinancement.encaisse_liberee -
  (A.refinancement.capacite.avance_nette - 1_770_000 - 8_000)) < 1e-6);
// identités
assert.ok(Math.abs(A.equite.equite_totale - (A.equite.mise_de_fonds + A.equite.apports_apres_cloture)) < 1e-6);
assert.ok(Math.abs(A.equite.argent_qui_reste - (A.equite.equite_totale - A.equite.encaisse_liberee)) < 1e-6);
assert.ok(Math.abs(A.equite.valeur_creee - (A.equite.equite_au_refinancement - A.equite.argent_qui_reste)) < 1e-6);
assert.ok(Math.abs(A.equite.apports_apres_cloture - (0.25 * 60_000 + ctx.projet.frais_negociation)) < 1e-6);
// phase transitoire : intérêts seulement, solde constant
assert.equal(A.mensuel.solde_dette[17], 1_770_000);
assert.ok(Math.abs(A.mensuel.service_dette[0] - 1_770_000 * 0.07 / 12) < 1e-6);
// après refinancement : la dette s'amortit, le RNE annuel croît
assert.ok(A.annuel[9].solde_dette < A.annuel[2].solde_dette);
assert.ok(A.annuel[9].rne > A.annuel[2].rne);
assert.equal(A.annuel.length, 10);
// B : la balance de vente réduit la mise de fonds de 200 000 et est remboursée au refinancement
const B = simulerScenario(sc('B'), 2_300_000, ctx);
assert.ok(Math.abs((A.cloture.mise_de_fonds - B.cloture.mise_de_fonds) - 200_000) < 1e-6);
assert.ok(Math.abs((A.refinancement.encaisse_liberee - B.refinancement.encaisse_liberee) - 200_000) < 1e-6);
// C : sans refinancement (Review Focus 3)
const C = simulerScenario(sc('C'), 2_300_000, ctx);
assert.equal(C.refinancement, null); assert.equal(C.equite.encaisse_liberee, 0);
assert.ok(C.stabilise.rcd > 0);
// refinancement déficitaire (Review Focus 2) : scénario A avec un transitoire à rpv_prix 1,2
const D = simulerScenario(deficitaire, 2_300_000, ctx);
assert.ok(D.refinancement.encaisse_liberee < 0);
assert.equal(D.mensuel.flux_equite[18] < 0, true);
// base cout_acquisition : la valeur retenue est le coût total du projet
const E = simulerScenario(avecBase('cout_acquisition'), 2_300_000, ctx);
assert.equal(E.refinancement.valeur, ctx.projet.cout_total);
// aucune valeur non finie nulle part
assert.ok(toutFini(A) && toutFini(B) && toutFini(C) && toutFini(D));
// renouvellement : avec taux_renouvellement 0.0625 au terme de 5 ans, le service de l'an 8 > celui de l'an 3
```

`toutFini(obj)` : aide de test qui parcourt l'objet et vérifie que chaque nombre est fini.

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `scenario.mjs`.** Tenir un tableau de prêts actifs `{solde, taux, amortissement_restant_mois, paiement, type}`; traiter les événements du mois avant le calcul du service.
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : simulation mensuelle des scénarios`.**

---

### Task 6 : Rendement et stress

**Files:**
- Create: `analyse-acquisition/moteur/rendement.mjs`, `analyse-acquisition/moteur/stress.mjs`
- Test: `analyse-acquisition/tests/rendement.test.mjs`

**Interfaces:**
- Consumes: `SimulationScenario` (tâche 5), `exploitation`, `constanteHypothecaire`.
- Produces:
  - `tri(flux: number[], periodesParAn = 12): number|null` — annualisé `(1 + i)^periodesParAn − 1`; `null` s'il n'y a pas de changement de signe ou pas de convergence. Bissection sur i ∈ [−0,99; 10].
  - `rendement(sim, ctx): { horizon_ans, prix_vente, frais_vente, solde_dette, produit_net, flux_equite_avec_sortie: number[], tri, multiple, profit, sources: { flux_encaisses, capital_rembourse, appreciation } }`
    - Sortie au mois H = `horizon_detention_ans` × 12 : `prix_vente` = RNE des mois H−11 à H ÷ TGA; `produit_net` = prix − frais de vente − solde de la dette. `flux_equite_avec_sortie` = `flux_equite[0..H]` avec le produit net ajouté au mois H. `multiple` = somme des flux positifs ÷ somme des flux négatifs en valeur absolue (`null` si dénominateur nul). `profit` = somme des flux. `capital_rembourse` = prêt brut du refinancement (ou de clôture) − solde au mois H; `appreciation` = prix de vente − prix payé; `flux_encaisses` = somme des flux d'exploitation des mois 1 à H.
  - `stress(sim, ctx): Array<{code, etiquette, rne, service, rcd, flux}>` — codes `base`, `loyers`, `vacance`, `taux`, `capture_echouee`, `combine`. Calcul statique sur le stabilisé : `loyers` applique `(1 − baisse_loyers)` au RBP du refinancement; `vacance` remplace la vacance par `vacance_crise`; `taux` recalcule le service à taux réel + `hausse_taux` sur le prêt brut et l'amortissement d'origine; `capture_echouee` prend le RNE en place; `combine` cumule loyers, vacance et taux. Plus `reserveStress(lignes): number` = max(0, −flux du combiné × 3).

- [ ] **Step 1 : Écrire les tests**

```js
assert.ok(Math.abs(tri([-100, 110], 1) - 0.10) < 1e-9);
assert.ok(Math.abs(tri([-100, 0, 121], 1) - 0.10) < 1e-9);
assert.ok(Math.abs(tri([-1000, ...Array(11).fill(0), 1120]) - 0.12) < 1e-6);   // 12 périodes mensuelles = 12 % annualisé
assert.equal(tri([-100, -50]), null);                                          // Review Focus 4
assert.equal(tri([100, 50]), null);
const R = rendement(A, ctx);
assert.equal(R.flux_equite_avec_sortie.length, 61);
assert.ok(Math.abs(R.produit_net - (R.prix_vente - R.frais_vente - R.solde_dette)) < 1e-6);
assert.ok(Math.abs(R.frais_vente - 0.03 * R.prix_vente) < 1e-6);
assert.ok(Math.abs(R.profit - R.flux_equite_avec_sortie.reduce((s, x) => s + x, 0)) < 1e-6);
assert.ok(R.tri === null || Number.isFinite(R.tri));
const S = stress(A, ctx);
assert.deepEqual(S.map(l => l.code), ['base', 'loyers', 'vacance', 'taux', 'capture_echouee', 'combine']);
assert.ok(Math.abs(S[0].rcd - A.stabilise.rcd) < 1e-9);
assert.ok(S[5].rcd < S[1].rcd && S[5].rcd < S[2].rcd && S[5].rcd < S[3].rcd);
assert.ok(Math.abs(S[4].rne - 76_065.92) < 0.01);
assert.ok(S[3].service > S[0].service);
```

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `rendement.mjs` et `stress.mjs`.**
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : rendement et stress`.**

---

### Task 7 : Décision et point d'entrée

**Files:**
- Create: `analyse-acquisition/moteur/decision.mjs`, `analyse-acquisition/moteur/analyser.mjs`
- Test: `analyse-acquisition/tests/analyser.test.mjs`

**Interfaces:**
- Consumes: toutes les tâches précédentes; `partager` (tâche 8) est branché à la tâche 8.
- Produces:
  - `score(sim, rend, lignesStress, niveaux, ind, a, r): { total, verdict, plafonne: boolean, raison_plafond: string|null, criteres: Array<{code, etiquette, points, max, lecture}> }` — formules et seuils de l'annexe de la spec. « Baux échéant dans l'horizon » = unités dont l'échéance tombe dans `horizon_capture_mois` après la clôture. « Levier obtenu » = prêt brut stabilisé ÷ prix. Un TRI `null` donne 0 point. Si `sim.stabilise.rcd` < 1, le verdict est ramené au plus à `MARGINAL`, `plafonne` = true.
  - `signaux(resultatsPartiels, a, r, reglesDefaut): Array<{code, gravite: 'critique'|'eleve'|'moyen'|'info', message, valeur}>` — codes et déclencheurs :

    | Code | Gravité | Déclencheur |
    |---|---|---|
    | `rcd_refinancement_sous_1` | critique | `stabilise.rcd` < 1 (scénario de base) |
    | `refinancement_deficitaire` | critique | encaisse libérée < 0 |
    | `echeances_manquantes` | critique | au moins une unité louée sans `echeance` |
    | `capture_echouee_sous_1` | eleve | RCD de la ligne `capture_echouee` < 1 |
    | `taux_renouvellement_sous_1` | eleve | RCD de la ligne `taux` < 1 |
    | `portage_negatif` | eleve | `portage_transitoire` < 0 |
    | `valeur_creee_negative` | eleve | `valeur_creee` < 0 |
    | `regle_24_mois` | eleve | refinancement avant le mois 24 sur `valeur_economique`; `valeur` = écart d'encaisse libérée si la base devenait `cout_acquisition` |
    | `anciennete_manquante` | moyen | au moins une unité louée sans `occupation_depuis` |
    | `prix_au_dessus_evaluation` | moyen | prix > 1,2 × évaluation municipale |
    | `evaluation_manquante` | moyen | `evaluation_municipale` absente |
    | `depense_manquante` | moyen | une dépense réelle `null` (un signal par poste) |
    | `contrainte_rcd` | info | contrainte du prêt final = RCD |
    | `unites_vacantes` | info | nombre d'unités vacantes > 0 |
    | `regles_perimees` | info | `reglesPerimees` non vide |

  - `echellePrix(a, r, calculerAuPrix): Array<{prix, pct_du_demande, est_prix_vise, tri, multiple, flux_par_porte_mois, valeur_creee, rcd_refinancement, rcd_stress_combine, argent_qui_reste, mise_de_fonds, tga_acquisition}>` — paliers du prix demandé jusqu'à −`echelle_prix_etendue` par pas de `echelle_prix_pas` (9 paliers par défaut), plus le prix visé s'il n'y figure pas, triés du plus élevé au plus bas. `calculerAuPrix(prix)` rend `{sim, rend, lignesStress, ind}` pour le scénario de base.
  - `reperes(a, r, calculerAuPrix): Array<{code, etiquette, seuil, prix_max: number|null, respecte_au_prix_analyse: boolean}>` — codes `valeur_creee`, `rcd_refinancement`, `tri`, `multiple`. Bissection sur le prix entre 0,5× et 1,2× le prix demandé, à 1 000 $ près; `null` si le seuil n'est atteint nulle part dans l'intervalle.
  - `prixCible(a, r, niveaux, calculerAuPrix): null | { par_tga: number|null, par_tri: number|null, fourchette: [number, number], retrait }` — `par_tga` = RNE en place ÷ `tga_vise`; `par_tri` = bissection sur `tri_vise`; `fourchette` = [min, max] arrondis au 10 000 $ inférieur et supérieur; `retrait` = max × (1 + `marge_retrait`). `null` si ni `tga_vise` ni `tri_vise`.
  - `analyser(analyse, reglesDefaut): Resultats` :

```
Resultats = { version: 1, prix_analyse, immeuble: {nom, adresse, municipalite, logements},
  revenus, niveaux, sensibilite_valeur, indicateurs, projet,
  scenarios: [{ ...SimulationScenario, rendement, stress, reserve_stress, score, partenaires: null }],
  id_scenario_base, echelle_prix, reperes, prix_cible, signaux,
  garde_fou: { favorable_interdit: boolean, raison: string|null },
  regles: r }
```

- [ ] **Step 1 : Écrire les tests**

```js
const res = analyser(demo, regles);
assert.equal(res.prix_analyse, 2_100_000);                       // prix visé
assert.equal(res.scenarios.length, 3);
assert.equal(res.id_scenario_base, 'A');
assert.ok(toutFiniOuNull(res));                                  // ni NaN ni Infinity
// score
const s = res.scenarios[0].score;
assert.equal(s.criteres.length, 8);
assert.equal(s.criteres.reduce((t, c) => t + c.max, 0), 100);
assert.ok(Math.abs(s.total - s.criteres.reduce((t, c) => t + c.points, 0)) < 1e-9);
s.criteres.forEach(c => assert.ok(c.points >= 0 && c.points <= c.max));
// garde-fou : un scénario forcé à RCD < 1 ne dépasse pas MARGINAL
const tendu = analyser(avecProgrammeRcdMin(demo, 0.80), regles);  // surcharge regles : rcd_min 0.80
assert.ok(tendu.scenarios[0].stabilise.rcd < 1);
assert.ok(['MARGINAL', 'FAIBLE', 'PASSER'].includes(tendu.scenarios[0].score.verdict));
assert.equal(tendu.garde_fou.favorable_interdit, true);
assert.ok(tendu.signaux.some(x => x.code === 'rcd_refinancement_sous_1' && x.gravite === 'critique'));
// échelle de prix : 9 paliers + prix visé, décroissante, le rendement monte quand le prix baisse
assert.equal(res.echelle_prix.length, 10);
assert.equal(res.echelle_prix[0].prix, 2_300_000);
assert.equal(res.echelle_prix.filter(p => p.est_prix_vise).length, 1);
assert.ok(res.echelle_prix.at(-1).valeur_creee > res.echelle_prix[0].valeur_creee);
// repères : le prix maximum d'un repère le respecte, 2 000 $ au-dessus ne le respecte plus
// prix cible
assert.ok(Math.abs(res.prix_cible.par_tga - 76_065.92 / 0.045) < 0.01);
assert.ok(res.prix_cible.fourchette[0] <= res.prix_cible.fourchette[1]);
// signaux de la démo : échéances manquantes (unités 9 à 11), ancienneté manquante, unités vacantes, règle des 24 mois
for (const code of ['echeances_manquantes', 'anciennete_manquante', 'unites_vacantes', 'regle_24_mois'])
  assert.ok(res.signaux.some(x => x.code === code), code);
// données facultatives absentes (Review Focus 5)
const nu = analyser(sans(demo, ['immeuble.evaluation_municipale', 'acquisition.prix_vise',
                                'hypotheses.tga_vise', 'hypotheses.tri_vise', 'partenaires']), regles);
assert.equal(nu.prix_analyse, 2_300_000);
assert.equal(nu.prix_cible, null);
assert.ok(nu.signaux.some(x => x.code === 'evaluation_manquante'));
// validation : une analyse invalide lève une erreur lisible
assert.throws(() => analyser({ ...demo, unites: [] }, regles), /Aucune unité au rôle des loyers/);
// déterminisme
assert.deepEqual(analyser(demo, regles), analyser(demo, regles));
```

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `decision.mjs` et `analyser.mjs`.** `analyser` construit une fermeture `calculerAuPrix(prix)` qui refait compte de projet, simulation, rendement et stress du scénario de base, et la passe à `echellePrix`, `reperes` et `prixCible`.
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : score, signaux, échelle de prix et point d'entrée`.**

---

### Task 8 : Partage avec les partenaires passifs

**Files:**
- Create: `analyse-acquisition/moteur/partenaires.mjs`
- Modify: `analyse-acquisition/moteur/analyser.mjs` (remplir `scenarios[i].partenaires` quand `a.partenaires` existe)
- Test: `analyse-acquisition/tests/partenaires.test.mjs`

**Interfaces:**
- Consumes: `rendement().flux_equite_avec_sortie`, `sim.refinancement`, `tri`.
- Produces:
  - `MODELES_PARTENAIRES: { prioritaire, prorata, prioritaire_honoraires }` — paramètres par défaut. `prioritaire` : part_passifs 0,8, rendement_prioritaire 0,08, partage_surplus_passifs 0,7, refinancement_capital_passifs_dabord true, portage_par_2l true, honoraires 0. `prorata` : rendement_prioritaire 0, partage_surplus_passifs = part_passifs, portage_par_2l false. `prioritaire_honoraires` : comme `prioritaire` avec honoraires_acquisition_pct 0,01 et honoraires_gestion_actifs_pct 0,01.
  - `partager(fluxAnnuels: Array<{an, exploitation, capital_sorti, evenement_capital}>, prixPaye, rbeAnnuels, params): { params, passifs: {apports, distributions: number[], flux: number[], tri, multiple}, commandite: {…mêmes champs, plus honoraires, promote}, annuel: Array<{an, prioritaire_verse, capital_rendu_passifs, capital_rendu_2l, surplus_passifs, surplus_2l}> }`
  - `fluxAnnuelsPourPartage(sim, rend): …` — agrège le mensuel en années 0 à H : `capital_sorti` (mise de fonds et apports), `exploitation` (flux d'exploitation), `evenement_capital` (encaisse libérée positive et produit net de la vente).
  - `comparerModeles(sim, rend, prix): Array<{modele, passifs: {tri, multiple}, commandite: {tri, multiple}}>` pour les trois modèles.

Ordre de distribution (chaque année) :
1. **Apports** : `capital_sorti` réparti selon `part_passifs`. Un flux d'exploitation négatif est financé par 2L seul si `portage_par_2l`, sinon au prorata; il s'ajoute au capital de celui qui le finance.
2. **Honoraires** à 2L : acquisition = pct × prix payé à l'an 0 (ajouté aux apports, au prorata); gestion d'actifs = pct × RBE de l'année, prélevée sur l'exploitation positive avant toute distribution.
3. **Rendement prioritaire** : simple, non composé, sur le capital non rendu des passifs en début d'année; l'impayé s'accumule.
4. **Exploitation positive** : prioritaire accumulé aux passifs, puis le reste selon `partage_surplus_passifs`.
5. **Événement de capital** : prioritaire accumulé, puis capital des passifs, puis capital de 2L, puis le reste selon `partage_surplus_passifs`. Si `refinancement_capital_passifs_dabord` est faux, capital rendu au prorata.
6. `promote` = distributions de surplus à 2L au-delà de sa part au prorata du capital.

- [ ] **Step 1 : Écrire les tests** (cas calculable à la main)

```js
// 1 000 000 investi à l'an 0, exploitation 60 000 aux ans 1 à 5, vente nette 1 500 000 à l'an 5, modèle prioritaire
const flux = [{ an: 0, exploitation: 0, capital_sorti: 1_000_000, evenement_capital: 0 },
  ...[1, 2, 3, 4].map(an => ({ an, exploitation: 60_000, capital_sorti: 0, evenement_capital: 0 })),
  { an: 5, exploitation: 60_000, capital_sorti: 0, evenement_capital: 1_500_000 }];
const p = partager(flux, 1_000_000, Array(6).fill(0), MODELES_PARTENAIRES.prioritaire);
assert.equal(p.passifs.apports, 800_000); assert.equal(p.commandite.apports, 200_000);
// ans 1 à 5 : prioritaire dû 64 000 > exploitation 60 000 → tout aux passifs, 4 000 d'impayé par an
assert.equal(p.annuel[1].prioritaire_verse, 60_000);
// an 5 : impayé 20 000, capital passifs 800 000, capital 2L 200 000, reste 480 000 → 336 000 / 144 000
assert.equal(p.annuel[5].capital_rendu_passifs, 800_000);
assert.equal(p.annuel[5].surplus_passifs, 336_000);
assert.equal(p.annuel[5].surplus_2l, 144_000);
// conservation : tout ce qui est distribuable est distribué
const total = p.passifs.distributions.reduce((s, x) => s + x, 0) + p.commandite.distributions.reduce((s, x) => s + x, 0);
assert.equal(total, 5 * 60_000 + 1_500_000);
// prorata : mêmes TRI pour les deux parties
const q = partager(flux, 1_000_000, Array(6).fill(0), MODELES_PARTENAIRES.prorata);
assert.ok(Math.abs(q.passifs.tri - q.commandite.tri) < 1e-9);
// portage par 2L : une exploitation négative n'augmente pas les apports des passifs
// démo : analyser(demo).scenarios[0].partenaires non nul; sans a.partenaires → null
```

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire `partenaires.mjs` et brancher dans `analyser.mjs`** (`scenarios[i].partenaires = { retenu: partager(...), comparaison: comparerModeles(...) }`).
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : partage avec les partenaires passifs`.**

---

### Task 9 : Outils de dossier, calcul en ligne de commande et assemblage du moteur

**Files:**
- Create: `analyse-acquisition/outils/dossier.mjs`, `analyse-acquisition/outils/calculer.mjs`, `analyse-acquisition/outils/assembler-moteur.mjs`, `analyse-acquisition/outils/format.mjs`
- Test: `analyse-acquisition/tests/outils.test.mjs`

**Interfaces:**
- Consumes: `analyser`.
- Produces:
  - `lireDossier(chemin): { analyse, regles }` — lit `analyse.json` du dossier et `regles-2l.json` de la compétence. Erreur lisible si le fichier manque ou si le JSON est invalide (`analyse.json illisible : <détail>`).
  - `archiver(chemin): string|null` — copie `analyse.json` vers `historique/analyse-AAAAMMJJ-HHMMSS.json`; retourne le chemin créé.
  - `appliquerModifications(chemin, modifs: Array<{chemin: string, valeur: any}>): void` — archive, applique chaque `chemin` pointé (`acquisition.prix_vise`, `hypotheses.capture_cible`, `scenarios[A].etapes[1].mois`) et réécrit `analyse.json`. Une valeur sourcée garde sa source et passe à l'état `hypothese`.
  - CLI `node outils/calculer.mjs "<dossier>"` — écrit `resultats.json`, imprime un résumé de dix lignes (prix analysé, TGA d'acquisition, RNE en place et stabilisé, mise de fonds, argent qui reste, valeur créée, RCD stabilisé, TRI, score et verdict, nombre de signaux par gravité). Code de sortie 1 et message sur stderr en cas d'erreur de validation.
  - CLI `node outils/calculer.mjs "<dossier>" --modifier '<json des modifs>'` — applique puis recalcule.
  - `assemblerMoteur(): string` — script unique `const Moteur = (() => { … return { analyser, MODELES_PARTENAIRES }; })();` obtenu en concaténant les modules de `moteur/` dans l'ordre des dépendances, lignes `import` retirées et mot-clé `export` retiré.
  - `format.mjs` : `argent(x)`, `pourcent(x, decimales = 2)`, `ratio(x)`, `fois(x)`; `null` → `n. d.`.

- [ ] **Step 1 : Écrire les tests** — `argent(1234567.4)` → `1 234 567 $` (espaces insécables U+00A0), `argent(-3575)` → `(3 575 $)`, `pourcent(0.0425)` → `4,25 %`, `ratio(1.034)` → `1,03`, `fois(2.11)` → `2,11×`, `argent(null)` → `n. d.`; `calculer` sur une copie temporaire de la démo crée `resultats.json` identique à `analyser(demo, regles)`; `--modifier` avec `[{"chemin":"acquisition.prix_vise","valeur":2000000}]` change `prix_analyse` et crée un fichier dans `historique/`; un dossier sans `analyse.json` sort en code 1; le moteur assemblé, évalué avec `new Function`, rend pour la démo un résultat `deepEqual` à celui des modules.
- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire les quatre fichiers.**
- [ ] **Step 4 : `npm test` — tout passe. Lancer `node outils/calculer.mjs "demo/Immeuble Démo, Ville (12plex)"` et lire le résumé : chaque chiffre est plausible.**
- [ ] **Step 5 : Commit `Analyse d'acquisition : outils de dossier et assemblage du moteur`.**

---

### Task 10 : Rapport HTML interactif

**Files:**
- Create: `analyse-acquisition/gabarits/rapport.html`, `analyse-acquisition/gabarits/rapport.css`, `analyse-acquisition/gabarits/rapport-ui.js`, `analyse-acquisition/outils/rapport.mjs`
- Test: `analyse-acquisition/tests/rapport.test.mjs`

**Interfaces:**
- Consumes: `assemblerMoteur`, `lireDossier`, `format.mjs`, `Resultats`.
- Produces: CLI `node outils/rapport.mjs "<dossier>"` → `rapport.html` dans le dossier. Un seul fichier, aucune ressource externe. Il contient : le CSS, le moteur assemblé, `format.mjs` assemblé de la même façon, `rapport-ui.js`, et deux blocs `<script type="application/json" id="donnees-analyse">` et `id="donnees-regles"`.

Avant d'écrire le gabarit, charger les compétences `artifact-design` et `dataviz` et suivre leurs règles (jetons de couleur, thème clair et sombre, largeur téléphone, graphiques).

Sections, dans cet ordre (identifiants `id` exacts, utilisés par les tests) :

| `id` | Contenu |
|---|---|
| `entete` | Nom, adresse, logements, date. Recommandation (`commentaire.recommandation`, sinon « Analyse à commenter »). Score et verdict du scénario de base. Prix demandé, prix analysé, fourchette du prix cible. Bandeau rouge si `garde_fou.favorable_interdit`. |
| `pourquoi` | `commentaire.raisons`, `conditions_offre`, `negociation`. |
| `points-attention` | Fusion de `commentaire.points_attention` et de `signaux`, triés par gravité, chacun avec son action. |
| `kpi` | TGA d'acquisition, prix par porte, MRB, RNE en place et stabilisé, RCD stabilisé, mise de fonds, argent qui reste, valeur créée, TRI, multiple. |
| `curseurs` | Prix, TGA d'évaluation, capture cible, horizon de capture, taux réel du programme du scénario de base, choix du scénario de base. Bouton « Revenir à la base ». Bouton « Copier mes modifications ». |
| `echelle-prix` | Tableau de l'échelle; ligne du prix visé marquée; cellules colorées selon les repères; repères et leur prix maximum sous le tableau. |
| `scenarios` | Tableau comparatif (jusqu'à quatre colonnes) : structure, mise de fonds, encaisse libérée, argent qui reste, valeur créée, RCD, flux par porte, TRI, multiple, score. Graphique à barres groupées TRI / argent qui reste. |
| `flux` | Graphique 10 ans (barres : flux annuel; ligne : RCD) et tableau annuel du scénario de base. |
| `stress` | Tableau des six lignes; RCD sous 1 en rouge; réserve suggérée. |
| `partenaires` | Présent seulement si `scenarios[base].partenaires` : comparaison des trois modèles, distributions annuelles du modèle retenu. |
| `valeur` | Niveaux de capture et sensibilité au TGA. |
| `revenus` | Rôle des loyers : loyer, marché, cible, écart, échéance. |
| `projet` | Compte de projet et détail des droits de mutation. |
| `donnees-manquantes` | `donnees_manquantes` par criticité. |
| `hypotheses` | Chaque intrant avec sa source et son état; règles surchargées; mention : outil d'aide à la décision, avant impôt, à valider par le courtier hypothécaire, le notaire et le fiscaliste. |

Comportement des curseurs : toute modification construit une copie de l'analyse, relance `Moteur.analyser`, redessine toutes les sections sauf `pourquoi`, et affiche le bandeau « Chiffres modifiés : le commentaire décrit le scénario de base ». « Copier mes modifications » met dans le presse-papiers un texte de la forme `Modifications à appliquer à l'analyse : [{"chemin":"acquisition.prix_vise","valeur":2000000}]` (même format que `--modifier`). Tout texte venu de `analyse.json` est inséré par `textContent`, jamais par `innerHTML`.

- [ ] **Step 1 : Écrire les tests** — `rapport.mjs` sur la démo crée `rapport.html`; le fichier contient les quinze `id` attendus sauf conditions; aucune occurrence de `http://` ni `https://` hors du texte de l'analyse; `</script>` présent dans une valeur de l'analyse est échappé (injecter un nom d'immeuble `</script><b>x` et vérifier que le HTML généré ne ferme pas le bloc); le bloc `donnees-analyse` se relit en JSON identique à `analyse.json`.
- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : Écrire le gabarit, le CSS, `rapport-ui.js` et `rapport.mjs`.** Graphiques en SVG produits par `rapport-ui.js`.
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Vérification visuelle avec Playwright.** Ouvrir `rapport.html` de la démo en `file://`; vérifier l'absence d'erreur dans la console; capturer la page en 1280 px et en 390 px, thème clair et sombre; lire les captures. Déplacer le curseur de prix à 2 000 000 et vérifier que le KPI « Mise de fonds » change et que le bandeau apparaît; cliquer « Revenir à la base » et vérifier le retour aux valeurs d'origine. Vérifier l'aperçu d'impression (`page.pdf`). Corriger ce qui cloche.
- [ ] **Step 6 : Commit `Analyse d'acquisition : rapport interactif`.**

---

### Task 11 : Présentations PowerPoint

**Files:**
- Create: `analyse-acquisition/outils/plan-presentation.mjs`, `analyse-acquisition/outils/presentation.mjs`
- Modify: `analyse-acquisition/package.json` (dépendance `pptxgenjs`)
- Test: `analyse-acquisition/tests/presentation.test.mjs`

**Interfaces:**
- Consumes: `Resultats`, `format.mjs`, `lireDossier`.
- Produces:
  - `planPresentation(type: 'associes'|'partenaires', analyse, resultats): Array<{ titre, blocs: Array<{genre: 'texte'|'puces'|'tableau'|'kpi'|'graphique', …}> }>` — fonction pure.
  - CLI `node outils/presentation.mjs "<dossier>" --type associes|partenaires` → `presentation-associes.pptx` ou `presentation-partenaires.pptx`, format 16:9.

Diapositives **associés** : titre; recommandation et raisons; l'immeuble; revenus et écart au marché; valeur et prix (échelle de prix, repères, prix cible, fourchette et retrait); compte de projet; scénarios de financement comparés; flux 10 ans; stress; points d'attention; stratégie de négociation et conditions de l'offre; partenaires (si présents); données manquantes et prochaines étapes.

Diapositives **partenaires** : titre; l'occasion (trois phrases tirées de `commentaire.raisons`); l'immeuble; plan de repositionnement (loyers en place, cible, horizon, travaux); montage financier du scénario de base (sources et emplois, sans le prix visé ni le prix demandé séparés : seul le prix d'acquisition retenu); projections 10 ans; rendements vus du partenaire (TRI, multiple, distributions annuelles); structure et honoraires; risques et stress; mise en garde.

Texte exact de la mise en garde (diapositive finale, partenaires) : « Ce document présente des projections établies à partir d'hypothèses. Il ne constitue ni une offre de valeurs mobilières ni une garantie de rendement. Les rendements passés ou projetés ne préjugent pas des résultats futurs. Document à faire valider par un conseiller juridique avant toute diffusion. »

Exclusions de la version partenaires, garanties par `planPresentation` : aucune diapositive ni bloc tiré de `echelle_prix`, `reperes`, `prix_cible`, `commentaire.negociation`, `commentaire.conditions_offre`, `acquisition.prix_demande`, `score`.

- [ ] **Step 1 : Écrire les tests**

```js
const pa = planPresentation('associes', demoCommentee, res);
const pp = planPresentation('partenaires', demoCommentee, res);
assert.ok(pa.some(d => /prix/i.test(d.titre)));
const texte = JSON.stringify(pp);
// la démo commentée porte des marqueurs uniques dans les champs interdits
assert.ok(!texte.includes('MARQUEUR_NEGOCIATION'));
assert.ok(!texte.includes('MARQUEUR_CONDITION'));
assert.ok(!texte.includes(argent(res.prix_cible.retrait)));
assert.ok(!texte.includes(argent(demo.acquisition.prix_demande)));
assert.ok(!/score/i.test(texte));
assert.ok(texte.includes('ni une offre de valeurs mobilières'));
// sans partenaires dans l'analyse : la version partenaires est refusée avec un message clair
assert.throws(() => planPresentation('partenaires', sansPartenaires, resSans), /structure de partage/);
// le fichier produit est un zip valide contenant autant de diapositives que le plan
```

- [ ] **Step 2 : `npm test` — échec.**
- [ ] **Step 3 : `npm install pptxgenjs@4`; écrire `plan-presentation.mjs` et `presentation.mjs`.** Graphiques natifs PowerPoint (barres pour le flux 10 ans). Gabarit sobre : fond blanc, une couleur d'accent définie en un seul endroit, nom « 2L Capital » en pied de page, emplacement de logo facultatif (`gabarits/logo.png` s'il existe).
- [ ] **Step 4 : `npm test` — tout passe.**
- [ ] **Step 5 : Vérification visuelle.** Générer les deux fichiers de la démo, les convertir en images (LibreOffice s'il est présent; sinon relire la structure par `python-pptx`) et vérifier : aucun texte qui déborde, tableaux lisibles, graphiques présents.
- [ ] **Step 6 : Commit `Analyse d'acquisition : présentations associés et partenaires`.**

---

### Task 12 : Consignes de l'analyste et documentation

**Files:**
- Create: `analyse-acquisition/SKILL.md`, `analyse-acquisition/README.md`

**Interfaces:**
- Consumes: toutes les commandes des tâches 9 à 11.

Charger d'abord la compétence `superpowers:writing-skills` et la suivre.

`SKILL.md` — en-tête `name: analyse-acquisition`, `description:` qui déclenche sur l'analyse d'un immeuble à revenus avant une offre d'achat (multilogement, Québec, 2L Capital). Contenu, dans cet ordre :
1. Rôle : directeur financier de 2L Capital; ton direct, français québécois, tutoiement.
2. Les trois règles absolues : ne jamais calculer un chiffre soi-même (tout montant cité vient de `resultats.json`); ne jamais inventer une donnée manquante (état `manquant`, entrée dans `donnees_manquantes`); ne rien envoyer à l'extérieur.
3. Déroulement en sept étapes (spec, « Déroulement d'une analyse ») avec la commande de chaque étape.
4. Extraction : contrôles obligatoires (somme des lignes du rôle contre le total affiché; unités vacantes à 0 $; postes de dépenses absents; liste type des dix données à exiger du courtier avec leur criticité, tirée du classeur de septembre).
5. Règles 2L à expliquer à Éric quand elles jouent : TGA d'acquisition = indicateur; repères de TGA d'évaluation; la capture dépend des échéances et de l'ancienneté (art. 1959.1 C.c.Q.), scénario prudent 65 % sur 36 mois quand elles manquent; prix d'achat levier n° 1, vitesse de capture levier n° 2; règle des 24 mois.
6. Avant de calculer : signaler les règles datées de plus de six mois et demander les taux du jour.
7. Rédiger le commentaire : structure de `commentaire`, lien avec `signaux`, interdiction d'une recommandation favorable si `garde_fou.favorable_interdit`.
8. Présentations : quand produire chacune; rappel de la validation juridique avant le premier envoi de la version partenaires.
9. Où ranger : `Immeubles en prospection/Immeubles/<Adresse, Ville (Nplex)>/`, sous-dossier `sources/`.
10. Limites : avant impôt; pas de construction neuve ni de rachat d'actions (traités à part); validation par le courtier, le notaire, le fiscaliste.

`README.md` : installation dans Cowork et dans Claude Code, `npm install`, commandes, structure des fichiers, comment modifier `regles-2l.json`, comment lancer les tests.

- [ ] **Step 1 : Écrire `SKILL.md` et `README.md`.**
- [ ] **Step 2 : Essai à blanc.** Confier à un sous-agent neuf le seul `SKILL.md`, le dossier `demo/` et la consigne « Analyse cet immeuble et prépare le rapport »; vérifier qu'il lance les bonnes commandes sans calculer lui-même et qu'il remplit `commentaire`. Corriger `SKILL.md` là où il a hésité.
- [ ] **Step 3 : Commit `Analyse d'acquisition : consignes de l'analyste et documentation`.**

---

### Task 13 : Validation de bout en bout

**Files:**
- Aucun fichier versé pour la partie Beaubien (données réelles, hors dépôt).

- [ ] **Step 1 : Démo complète.** Depuis une copie propre de `demo/` : `calculer`, `rapport`, `presentation --type associes`, `presentation --type partenaires`. Les quatre livrables existent; `npm test` passe.
- [ ] **Step 2 : Rapprochement Beaubien (dans le dossier temporaire de la session, jamais dans le dépôt).** Monter un `analyse.json` à partir du classeur de septembre (rôle des 40 unités, loyers marchands 1 260 $ et 1 495 $, accessoires 16 140 $/an, dépenses réelles 98 649 $, prix 10 500 000 $, évaluation 8 396 300 $, APH 50 à l'achat puis refinancement à 90 %). Comparer : RNE normalisé en place 341 128 $; RNE à 90 % 404 748 $; droits de mutation 372 896 $; prêt maximal sous RCD à 90 % 7 594 196 $; valeur à 90 % 9 523 474 $.
- [ ] **Step 3 : Expliquer chaque écart.** Écarts attendus et acceptés : frais de négociation (l'outil exclut les unités vacantes et les revenus accessoires de la hausse, le classeur les incluait); prêt d'acquisition plafonné par min(prix, valeur); calcul mensuel avec capture graduelle. Tout autre écart est un défaut à corriger.
- [ ] **Step 4 : Consigner le rapprochement** dans la réponse à Éric (tableau outil / classeur / écart / explication), pas dans le dépôt.
- [ ] **Step 5 : Pousser la branche.**
