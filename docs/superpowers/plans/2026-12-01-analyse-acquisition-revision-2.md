# Analyste d'acquisition 2L — révision 2 — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Faire du prix un résultat de l'outil (trois paliers, tableau croisé), ajouter l'hypothèque assumée, les trois approches de repositionnement, le prêt vivable, le cahier pour le courtier et les questions de départ.

**Architecture:** On étend le moteur existant (`analyse-acquisition/moteur/*.mjs`) sans le rebâtir. Deux modules neufs : `repositionnement.mjs` (approches, coûts, calendrier) et `prix.mjs` (paliers, échelle, sensibilité, tableau croisé). `analyse.json` passe à la version 2; un outil de migration convertit les fichiers de version 1.

**Tech Stack:** Inchangé : Node 20+, modules ES, `node:test`, HTML/CSS/JS sans dépendance, `pptxgenjs`.

**Spec:** `docs/superpowers/specs/2026-12-01-analyse-acquisition-v2-design.md` (complète `2026-11-30-analyse-acquisition-design.md`).

## Global Constraints

- Toutes les contraintes du plan de la version 1 restent en vigueur (moteur pur, assemblage, français, aucune donnée réelle au dépôt, ni `NaN` ni `Infinity`).
- `analyse.json` : `"version": 2`. Une version 1 est refusée avec le message `Fichier de version 1 : lancer « node outils/migrer.mjs "<dossier>" »`.
- Règle des paliers : `prix = RNN stabilisé ÷ (TGA de sortie + écart) − coût du repositionnement − travaux majeurs`. Écarts par défaut 0,0200, 0,0150 et 0,0125. Aucun taux d'intérêt dans cette règle.
- RNN : fonds de remplacement inclus par défaut (`valeur.fonds_remplacement_dans_rnn` = true). À false : exclu de la valeur, déduit au test du prêt.
- Capture : `capture_cible` (part du marché) ou `capture_ecart` (part de l'écart), jamais les deux.
- Un coût n'a qu'un endroit : thermopompes, compensations, indemnités et rénovations de reprise dans `repositionnement`; `acquisition.travaux` pour les travaux majeurs seulement.
- La présentation aux partenaires et le cahier du courtier n'affichent jamais l'offre d'ouverture, le plafond, l'échelle de prix ni la négociation.

## Review Focus

1. **Aucun prix au dossier** (ni demandé ni visé) : tout se calcule au prix cible proposé; aucune sortie ne suppose un prix demandé.
2. **Prix résiduel nul ou négatif** (coûts supérieurs à la valeur) : les paliers valent 0, signal critique `prix_residuel_negatif`, aucun plantage, aucune échelle absurde.
3. **Prêt assumé dont l'échéance tombe hors de l'horizon ou sans refinancement** : renouvellement au taux donné; sans taux ni refinancement, refus clair à la validation.
4. **Taux d'acceptation de 0 ou approche `aucun`** : aucune hausse, coût nul hors thermopompes, résultats finis.
5. **Fichier de version 1** : refusé avec le message de migration; après migration, mêmes résultats qu'avant la révision à la convention près.

---

## Formats ajoutés

```json
"immeuble": { "marche": "montreal" },
"acquisition": { "prix_demande?": null, "prix_vise?": null, "equite_disponible?": 900000, "travaux": [] },
"hypotheses": { "tga_evaluation?": 0.045, "tga_sortie?": 0.045, "capture_ecart?": 0.5, "capture_cible?": null,
                "horizon_capture_mois?": 24, "ecarts_pdb?": { "ouverture": 200, "cible": 150, "plafond": 125 } },
"repositionnement": { "approche": "gre_a_gre", "taux_acceptation": 1, "seuil_vise": 0.95,
                      "compensation_mois?": 24, "thermopompes?": "toutes", "cout_thermopompe?": 3500,
                      "indemnite_par_logement?": 8000, "renovation_par_logement?": 12000, "mois_vacance?": 2 },
"demarrage": { "defauts_utilises": ["prix", "repositionnement"] }
```

Étapes de scénario ajoutées ou étendues :

```json
{ "type": "pret_assume", "nom": "1er rang assumé", "solde": 900000, "taux": 0.0323,
  "paiement_mensuel?": 4200, "amortissement_restant_mois?": 300, "echeance": "2028-12-01",
  "frais?": 0, "taux_renouvellement?": 0.0425 }
{ "type": "pret", "mois": 0, "programme": null, "montant": 400000, "taux": 0.0525, "amortissement_ans": 0 }
{ "type": "refinancement", "mois": 24, "programme": "aph_50", "rcd_reel_vise?": 1.20, "penalite?": 0 }
```

Règles ajoutées à `regles-2l.json` (chacune sourcée et datée) :

```
valeur:        fonds_remplacement_dans_rnn true
tga:           montreal { evaluation 0.045, sortie 0.045 } · secondaire { evaluation 0.0475, sortie 0.0525 }
prix:          ecarts_pdb { ouverture 200, cible 150, plafond 125 } · echelle_marge 0.10 · echelle_paliers 9
               sensibilite { energie_par_porte 100, loyer_marche 25, repositionnement_par_logement 2000, tga_sortie_pdb 25 }
               tga_croise [0.035 … 0.055 par 0.0025] · captures_croisees [0, 0.5, 0.75, 0.9, 1]
repositionnement: approche_defaut "gre_a_gre" · seuil_vise 0.95 · acceptations_test [0.7, 0.85, 1]
               gre_a_gre { compensation_mois 24, cout_thermopompe 3500, thermopompes "toutes", capture_ecart 0.5, horizon_mois 24 }
               rachat_bail { compensation_mois 36, capture_ecart 0.9, horizon_mois 18 }
               reprise_renovation { indemnite_par_logement 8000, renovation_par_logement 12000, mois_vacance 2, capture_ecart 0.9, horizon_mois 18 }
projection:    indexation_loyers 0.025 · inflation_depenses_reelles 0.03 · indexation_baremes 0.03
               (remplacent indexation_revenus et inflation_depenses)
plancher_preteur: { inflation_depenses_reelles 0.05, indexation_baremes 0, indexation_loyers 0 }
reperes:       + rcd_reel_vivable 1.20 · ratio_depenses_min 0.35 · rcd_cloture_min 1.10
financement:   taux_test 0.04 pour les programmes assurés · schl_standard { rcd_min 1.20, amortissement_ans 30 }
```

---

### Task 1 : Version 2, règles, prix facultatif, capture à deux formes

**Files:**
- Modify: `analyse-acquisition/regles-2l.json`, `moteur/intrants.mjs`, `moteur/revenus.mjs`, `demo/Immeuble Démo, Ville (12plex)/analyse.json`
- Create: `outils/migrer.mjs`
- Test: `tests/intrants.test.mjs`, `tests/v2-intrants.test.mjs`

**Interfaces:**
- Produces: `preparer(analyse, reglesDefaut)` complète désormais les hypothèses absentes et les rend dans `a.hypotheses` : `tga_evaluation`, `tga_sortie` (du marché, sinon égal à l'évaluation), `capture_ecart` ET `capture_cible` (l'un déduit de l'autre dans `analyserRevenus`), `horizon_capture_mois`, `ecarts_pdb`; et `a.repositionnement` fusionné avec les défauts de l'approche. `a.defauts` liste les champs comblés par défaut.
- `analyserRevenus` : rend en plus `capture_ecart`, `capture_cible` (les deux, cohérents).
- `migrer(analyse_v1): analyse_v2` et CLI `node outils/migrer.mjs "<dossier>"` (archive, puis écrit) : `version` 2, `repositionnement.approche` = `rachat_bail`, `capture_cible` conservé, règles épinglées dans `regles` (taux de test 0,038, programmes tels qu'en version 1, `projection` à 3 % partout).

- [ ] **Step 1 : tests** — version 1 refusée avec le message exact; démo v2 valide; sans prix, la validation passe; `capture_cible` et `capture_ecart` ensemble refusés (`Donner capture_cible ou capture_ecart, pas les deux`); démo à `capture_ecart` 0,5 donne `capture_cible` = 0,5 × (1 − pct_en_place) + pct_en_place à 1e-12; marché `secondaire` sans TGA donne 0,0475 et 0,0525; marché inconnu refusé; `migrer` d'une copie v1 de la démo donne un fichier valide dont `regles.financement.programmes.aph_50.taux_test` vaut 0,038.
- [ ] **Step 2 : échec constaté.**
- [ ] **Step 3 : implémenter; porter la démo en version 2** (marché `montreal`, `repositionnement.approche` `gre_a_gre`, `capture_ecart` 0,5, horizon 24, prix demandé et visé conservés, équité disponible 900 000).
- [ ] **Step 4 : `npm test`; adapter les tests de la version 1 dont les valeurs changent, en gardant leur intention.**
- [ ] **Step 5 : commit.**

### Task 2 : Repositionnement, indexation par catégorie, RNN à deux conventions

**Files:**
- Create: `moteur/repositionnement.mjs`
- Modify: `moteur/revenus.mjs`, `moteur/exploitation.mjs`, `moteur/projet.mjs`, `moteur/scenario.mjs`, `moteur/stress.mjs`
- Test: `tests/repositionnement.test.mjs`

**Interfaces:**
- `planRepositionnement(rev, a, r): { approche, unites: [{ id, visee, cible, mois_debut, mois_vacance }], logements_vises, logements_repris, hausse_mensuelle, cout: { compensation, thermopompes, indemnites, renovations, total }, sorties: [{ mois, montant }] }`
  - `visee` : louée et loyer < `seuil_vise` × marché.
  - gré à gré et rachat : la hausse visée (de `rev.unites[].cible`) est multipliée par `taux_acceptation`; compensation = `compensation_mois` × hausse mensuelle obtenue des unités louées.
  - reprise : nombre repris = arrondi(logements visés × `capture_ecart` × `taux_acceptation`), les loyers les plus bas d'abord; ces unités passent au loyer de marché, les autres gardent leur loyer.
  - thermopompes (gré à gré seulement) : `toutes` = tous les logements, `visees` = les seuls visés, 0 = aucune; décaissées au mois 0.
- `calendrierLoyers(rev, plan, a, r)` : gré à gré = rampe de 1 à l'horizon, sans égard aux échéances; rachat = comportement actuel; reprise = 0 pendant `mois_vacance` à compter de l'échéance (unités sans échéance réparties également sur l'horizon), puis marché; aucun = loyers en place.
- `exploitation(...)` rend en plus `rnn_hors_fonds`; `rnnValeur(e, r)` = `e.rne` ou `e.rnn_hors_fonds` selon la règle; toutes les valeurs (÷ TGA) passent par `rnnValeur`; le prêt passe toujours par `e.rne`.
- `compteProjet` : `frais_negociation` est remplacé par `repositionnement` (= `plan.cout.total`); `cout_total` l'inclut.
- `scenario.mjs` : trois taux d'indexation; sorties du programme selon `plan.sorties` (compensations et indemnités au rythme de la hausse, thermopompes et rénovations à leur mois); vente et valeurs au TGA voulu (tâche 3).

- [ ] **Step 1 : tests** sur la démo — gré à gré : hausse = somme(cible − loyer des louées) × acceptation; compensation = 24 × hausse; thermopompes = 12 × 3 500; calendrier mois 1 = départ + hausse/24, indépendant des échéances; acceptation 0,7 : hausse et compensation × 0,7, thermopompes inchangées. Rachat : égal au comportement de la version 1 (36 mois, blocage par échéance). Reprise : n repris attendu, loyers au marché pour ces unités, deux mois à 0 après l'échéance, coût = n × 20 000. Aucun : calendrier plat, coût 0. Indexation : loyers du mois 30 = calendrier × 1,025², dépenses fixes réelles × 1,03². Règle fonds à false : valeur = (rne + 190 × logements) ÷ TGA, prêt inchangé. Review Focus 4.
- [ ] **Step 2 à 5 : échec, implémentation, `npm test`, commit.**

### Task 3 : Financement — prêt vivable, hypothèque assumée, montant fixe, dette à la clôture, TGA de sortie

**Files:**
- Modify: `moteur/financement.mjs`, `moteur/scenario.mjs`, `moteur/rendement.mjs`, `moteur/intrants.mjs`
- Test: `tests/v2-financement.test.mjs`

**Interfaces:**
- `capaciteEmprunt({ rne, valeur, programme, rcd_reel_vise?, rcd_vivable })` : ajoute `plafond_rcd_reel` (rne ÷ (rcd_reel_vise × constante au taux réel)) quand il est donné, `contrainte` peut valoir `'RCD réel'`; rend toujours `pret_vivable` (au `rcd_vivable`) et `rcd_reel_vivable`.
- `simulerScenario` : étape `pret_assume` (solde = avance, frais ajoutés à la mise de fonds, paiement réel ou calculé, échéance convertie en mois, renouvellement ou remboursement par le refinancement du même mois, pénalité si refinancement antérieur); `pret` à `montant`; `cloture.dette_totale`, `cloture.rcd` (RNN en place ÷ service annuel de clôture), `cloture.rpv` (dette ÷ prix); refinancement avec `rcd_reel_vise` et `penalite`.
- `rendement` : prix de vente = RNN de sortie ÷ `tga_sortie`.
- Validation : `pret_assume` au mois 0 seulement; `solde` et `taux` requis; `paiement_mensuel` ou `amortissement_restant_mois` requis; `echeance` au format date; sans refinancement à l'échéance ni `taux_renouvellement` → `Scénario « X » : préciser « taux_renouvellement » ou un refinancement à l'échéance du prêt assumé`.

- [ ] **Step 1 : tests** — chiffres du plan de match (non confidentiels : ce sont des paramètres de programme) : RNE 885 872, valeur ÷ 0,045, taux de test 0,04, 1,10, 40 ans, prime 0 → prêt 16 136 740 à 5 $ près, RCD réel 1,06; à `rcd_reel_vise` 1,20 → prêt = 885 872 ÷ (1,20 × constante(0,0425, 40)), contrainte `RCD réel`; `pret_vivable` égal à ce montant. Démo avec prêt assumé de 900 000 à 3,23 %, paiement 4 200, échéance au mois 24 et refinancement au mois 24 : mise de fonds réduite de 900 000 contre l'achat comptant, service mensuel 4 200, solde remboursé au mois 24 = solde amorti; même scénario sans refinancement mais avec `taux_renouvellement` : paiement recalculé au mois 24; sans les deux : refus. Refinancement au mois 12 avant l'échéance : signal (tâche 4) et `penalite` ajoutée aux frais. Prêt à `montant` 400 000. `cloture.rcd` et `cloture.rpv` vérifiés à la main. Vente au `tga_sortie`. Review Focus 3.
- [ ] **Step 2 à 5.**

### Task 4 : Prix — paliers, échelle, sensibilité, tableau croisé, acceptation, signaux

**Files:**
- Create: `moteur/prix.mjs`
- Modify: `moteur/decision.mjs`, `moteur/analyser.mjs`
- Test: `tests/prix.test.mjs`, adapter `tests/analyser.test.mjs`

**Interfaces:**
- `prixResiduel(rnnStabilise, tgaSortie, ecart, couts): number` (borné à 0).
- `paliersDePrix(ctxPrix): { rnn_stabilise, tga_sortie, cout_repositionnement, travaux, paliers: [{ code: 'ouverture'|'cible'|'plafond', ecart_pdb, prix, par_porte, tga_acquisition, rendement_sur_cout }] }`.
- `rendementSurCout(prix, ctxPrix)` et `verdictPrix(ecartPdb, ecarts)` → `'défendable' | 'limite' | 'trop cher'`.
- `echellePrix` (remplace celle de `decision.mjs`) : 9 paliers égaux de plafond × 1,10 à ouverture × 0,90, plus les trois paliers, plus prix demandé et visé; chaque ligne : `prix`, `etiquette` (`ouverture`, `cible`, `plafond`, `demande`, `vise` ou null), `rendement_sur_cout`, `ecart_pdb`, `verdict`, et les champs financiers actuels.
- `sensibilitePrix(ctxPrix, a, r, recalcul): [{ code, etiquette, prix_cible, ecart }]` pour les quatre chocs.
- `tableauCroise(rev, a, r): { tga: number[], colonnes: [{ etiquette, capture_ecart, pct_marche, rnn }], valeurs: number[][], prise_de_valeur: number[][] }` — colonnes : en place, 50 %, 75 %, 90 %, 100 % de l'écart, plus la cible si différente.
- `testAcceptation(a, r, calculerAvec): [{ taux, rnn_stabilise, prix_cible, rcd_reel, tri }]` pour 0,7, 0,85 et 1.
- `Resultats` : `prix_analyse` = visé ?? demandé ?? palier cible; ajoute `prix` (`paliers`, `origine_prix_analyse`: `vise|demande|propose`, `prix_controle_tri`, `sensibilite`), `tableau_croise`, `test_acceptation`, `defauts`; chaque palier porte `financier` (mise de fonds, équité totale, RCD réel, valeur créée, TRI, multiple) et `reperes_respectes`. `prix_cible` (triangulation) est retiré.
- Signaux ajoutés, chacun avec `qui_tranche` : `prix_residuel_negatif` (critique), `dette_cloture_tendue` (élevé, RCD de clôture < 1,10), `remboursement_anticipe` (élevé), `manque_a_financer` (élevé), `prix_controle_plus_bas` (élevé : le prix par le TRI est sous le prix cible), `ratio_depenses_sous_plancher` (moyen, avec le prêt au plancher), `entente_a_valider` (moyen, gré à gré), `acceptation_incertaine` (moyen, gré à gré). `echeances_manquantes` : critique en rachat et reprise, moyen en gré à gré. Tous les signaux existants reçoivent un `qui_tranche`.

- [ ] **Step 1 : tests** — `prixResiduel(759761, 0.0525, 0.015, 140000)` = 11 115 718 à 1 $ près, et 10 339 461 et 11 548 630 pour 200 et 125 pdb (formule du classeur, chiffres de programme); coûts > valeur → 0 et signal (Review Focus 2); démo sans prix : `prix_analyse` = palier cible, `origine` = `propose`, tout fini (Review Focus 1); rendement sur coût du palier cible = TGA de sortie + 0,015 à 1e-9; verdicts aux trois paliers : `défendable` à l'ouverture et à la cible, `limite` au plafond, `trop cher` au-dessus; échelle : contient les trois paliers, triée, écarts croissants quand le prix baisse; sensibilité : chaque choc baisse le prix cible, le choc repositionnement de 2 000 $ × logements visés exactement; tableau croisé : 9 lignes, première 0,035, dernière 0,055, valeur[ligne 4,50 %][en place] = RNN en place ÷ 0,045, prise de valeur nulle en colonne « en place »; test d'acceptation : trois lignes, RNN stabilisé croissant; un taux d'intérêt plus élevé ne change aucun palier mais baisse `prix_controle_tri`.
- [ ] **Step 2 à 5.**

### Task 5 : Rapport

**Files:** Modify `gabarits/rapport-ui.js`, `gabarits/rapport.css`, `gabarits/rapport.html`, `outils/calculer.mjs` (résumé), `tests/rapport.test.mjs`.

Sections (nouveaux `id` : `prix`, `tableau-croise`, `conditions`) dans cet ordre : `entete` (trois prix, prix de contrôle, défauts utilisés), `pourquoi`, `conditions` (tableau sujet / qui tranche / enjeu, remplace `points-attention`), `kpi`, `curseurs` (ajouts : TGA de sortie, écart exigé de la cible, taux d'acceptation; prix borné de 0,7 × ouverture à 1,2 × plafond), `prix` (les quatre étapes, les trois paliers avec leurs chiffres financiers et repères, sensibilité, test d'acceptation), `echelle-prix`, `tableau-croise` (valeur puis prise de valeur, ligne du TGA retenu surlignée), `scenarios` (ajouts : dette, RCD et RPV à la clôture; prêt maximal et prêt vivable), puis les sections existantes; `projet` montre le programme de repositionnement détaillé.

- [ ] **Step 1 : tests** — nouveaux `id` présents; aucune ressource externe; rapport d'une démo sans prix généré sans erreur.
- [ ] **Step 2 à 4 : implémenter, `npm test`.**
- [ ] **Step 5 : vérification au navigateur** (script du scratchpad) : aucune erreur de console, aucun débordement à 1280 et 390 px, curseurs fonctionnels, captures relues.
- [ ] **Step 6 : commit.**

### Task 6 : Présentations et cahier pour le courtier

**Files:** Modify `outils/plan-presentation.mjs`, `tests/presentation.test.mjs`. Create `outils/plan-cahier.mjs`, `outils/cahier.mjs`, `gabarits/cahier.html`, `tests/cahier.test.mjs`.

**Interfaces:**
- Associés : diapositives « Prix proposé » (trois paliers, prix de contrôle), « Tableau croisé », « Conditions et points de vigilance » (trois colonnes).
- Partenaires : inchangée sur le fond; tests anti-fuite étendus aux trois paliers, au prix de contrôle et à l'échelle.
- `planCahier(analyse, resultats): { titre, prix_acquisition, hypotheses: [...], photos: [{ titre, lignes }], prets: [...], dette_assumee, questions: [...] }` — photos : tel quel; à la cible, l'année du refinancement (dépenses indexées aux taux du dossier); plein marché à la fin du terme suivant le refinancement, au plancher du prêteur. Prêt indicatif pour chaque programme des règles, avec RCD réel et prêt vivable. Questions : signaux reformulés (table externe partagée avec la présentation aux partenaires) + `commentaire.questions_courtier`.
- CLI `node outils/cahier.mjs "<dossier>"` → `cahier-courtier.html`, statique, imprimable, sans script.

- [ ] **Step 1 : tests** — le cahier contient le prix d'acquisition retenu; ne contient ni l'ouverture, ni le plafond, ni un palier de l'échelle, ni les marqueurs de négociation; trois photos dont la troisième a un RNN calculé à 5 % / 0 % / 0 %; un prêt par programme; aucune ressource externe ni script.
- [ ] **Step 2 à 5.**

### Task 7 : Consignes, questions de départ, documentation

**Files:** Modify `SKILL.md`, `README.md`.

`SKILL.md` : nouvelle étape 0 « Questions de départ » (les dix questions, préremplissage, « vas-y avec les défauts », consignation dans `demarrage`); prix comme résultat et obligation de recommander le plus bas du prix cible et du prix de contrôle; repositionnement (trois approches, un seul endroit par coût, test d'acceptation); hypothèse assumée (toujours un scénario jumeau avec prêt neuf); prêt maximal contre prêt vivable; cahier du courtier; migration; table des champs mise à jour; règle du RNN à deux conventions.

- [ ] **Step 1 : rédiger. Step 2 : essai à blanc** par un sous-agent neuf sur un dossier fictif sans prix, avec hypothèque à assumer. **Step 3 : corriger, commit.**

### Task 8 : Non-régression et revue

- [ ] **Step 1 :** rapprochements hors dépôt de la spec (Granby et Candiac; prix du classeur Granby aux trois conventions; Beaubien migré), tableau des écarts expliqués dans la réponse à Éric.
- [ ] **Step 2 :** démo complète : calcul, rapport, deux présentations, cahier.
- [ ] **Step 3 :** revue indépendante de la branche; correctifs en une passe, chacun avec son test.
- [ ] **Step 4 :** pousser.
