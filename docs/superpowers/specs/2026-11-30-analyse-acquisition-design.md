# Analyste d'acquisition 2L — document de conception

Date : 30 novembre 2026. Statut : en attente d'approbation. Réponses d'Éric aux questions ouvertes intégrées le 30 novembre 2026.

## Intention

Éric analyse des immeubles multilogements avant de déposer une offre d'achat. Il le fait aujourd'hui dans Claude Cowork avec des classeurs Excel (le « Cruncher 2L » de juillet 2026, en versions Excel et HTML, puis les « Analyse complète v1 » à neuf onglets de septembre 2026). Les conventions du projet sont consignées dans `CONTEXTE_PROJET.md` (SharePoint, « Immeubles en prospection/Immeubles/Analyse Claude.IA »), qui reste la référence de méthode. Les calculs sont bons, mais le reste est lourd : la saisie est longue, la mise en page se lit mal, les analyses sont dispersées, et rien ne sert directement à présenter le dossier à ses associés ou à des partenaires passifs.

L'outil doit se comporter comme un directeur financier interne : on lui remet les documents d'un immeuble et quelques paramètres, il rend une analyse qui mène à une décision (offrir ou non, à quel prix, avec quel montage), puis les présentations tirées de cette même analyse.

## Place dans l'ensemble : un outil, trois volets

Éric analyse trois types de dossiers (précision du 30 novembre 2026). Décision proposée par Claude : un seul outil avec un socle commun et des volets, plutôt que trois outils séparés.

- **Socle commun** : règles 2L, moteur de financement (hypothèque, RCD, RPV, prime, refinancement), flux de trésorerie, partage avec les partenaires, rapport, présentations, dossier par analyse.
- **Volet 1 — acquisition d'un immeuble existant.** Objet du présent document. Construit en premier.
- **Volet 2 — développement et construction neuve de multilogement.** Fera l'objet de son propre document de conception après la livraison du volet 1. Il ajoutera le budget de projet, l'échéancier, le prêt de construction par déboursés, la période de location et le financement de sortie. Le socle doit donc rester indépendant du type de dossier : rien dans le moteur de financement ou de flux ne doit supposer un immeuble déjà loué.
- **Volet 3 — transactions particulières** (rachat d'actions, rachat d'un associé). Rare : pas de module dédié. Claude les traite sur mesure en réutilisant le socle, avec une note de dossier.

## Buts

1. Passer des documents du courtier à une analyse complète en une séance, sans retaper les chiffres.
2. Produire un rapport qui éclaire la décision : verdict, rentabilité et risque selon le prix offert, montage recommandé, points d'attention, données à exiger.
3. Comparer côte à côte plusieurs scénarios de financement et de refinancement, avec les flux de trésorerie sur 10 ans.
4. Garder chaque analyse regroupée dans un seul dossier, avec ses intrants, ses sources et ses livrables.
5. Générer deux présentations à partir de l'analyse : une pour les associés, une pour des partenaires passifs.
6. Rester simple : Éric parle à Claude en langage courant, il ne remplit pas de grille.

## Hors périmètre (version 1)

- Le suivi d'un immeuble après l'achat (budget, réel contre prévu).
- La construction neuve et les projets d'agrandissement (volet 2, document distinct).
- Les rachats d'actions et autres transactions particulières (volet 3, sur mesure).
- L'impôt : tout est avant impôt, comme dans les classeurs actuels.
- La recherche automatique de comparables de marché. Le loyer marchand et le TGA restent des intrants justifiés par l'analyste.
- Un logiciel autonome utilisable sans Claude.
- Un export Excel du modèle. À ajouter plus tard si un prêteur le demande.

## Ce qui ferait de l'outil un échec

- Un chiffre du rapport qui ne vient pas du moteur de calcul, ou deux livrables qui affichent des chiffres différents pour le même dossier.
- Un verdict favorable sur un immeuble qui ne couvre pas sa dette. Le Cruncher actuel classe « SOLIDE » (67/100) un dossier dont le RCD après refinancement est de 0,98 et le flux négatif.
- Une donnée inventée pour combler un trou du listing. Ce qui manque doit apparaître comme manquant.
- Une présentation aux partenaires qui laisse fuir l'échelle de prix ou la stratégie de négociation.
- Des données de dossiers réels versées dans le dépôt Git.

## Contraintes

- Contexte québécois : droits de mutation par barème municipal, hypothèques en composition semi-annuelle (Loi sur l'intérêt), programmes SCHL, règles du Code civil sur le maintien dans les lieux.
- Les paramètres des programmes SCHL (points, RPV, amortissement, prime, taux de test) changent. L'outil les traite comme des intrants datés et sourcés, jamais comme des vérités codées en dur. Il ne se prononce pas sur l'admissibilité à un programme.
- Les rubriques juridiques (TAL, art. 1959.1 C.c.Q.), fiscales et de financement portent une mention : à valider par le courtier hypothécaire, le notaire ou le fiscaliste. L'outil aide à décider, il ne remplace ni la vérification diligente ni une évaluation agréée.
- Le dépôt `Perso` ne contient aucune donnée réelle (règle déjà inscrite dans `.gitignore`). Les analyses vivent hors du dépôt.
- Aucun envoi externe par l'outil. Les présentations sont des fichiers qu'Éric envoie lui-même.

## Approches considérées

1. **Classeur Excel refait.** Le moins de travail, mais ne règle ni la saisie, ni la convivialité, ni les présentations. Écartée.
2. **Application autonome à formulaires**, sur le modèle de `rapports-clients`. Simple à lancer, mais saisie manuelle complète et analyse écrite limitée à des règles fixes. Écartée.
3. **Analyste Claude appuyé sur un moteur de calcul fixe.** Claude extrait les données, rédige l'analyse et monte les présentations; un moteur programmé et testé fait tous les calculs. **Retenue par Éric le 30 novembre 2026.** Compromis accepté : l'outil roule dans Claude (Cowork ou Claude Code); les livrables, eux, se partagent sans Claude.

## Conception

### Vue d'ensemble

L'outil est une compétence Claude (« skill ») nommée `analyse-acquisition`, rangée dans le dépôt sous `analyse-acquisition/` et installable dans Cowork. Elle contient quatre pièces.

1. **Les consignes de l'analyste** (`SKILL.md`) : le déroulement d'une analyse, les règles 2L, ce que Claude a le droit de faire et de ne pas faire.
2. **Le moteur de calcul** : un module sans dépendance qui prend un fichier d'intrants et rend tous les résultats. Même intrants, mêmes résultats, toujours.
3. **Le gabarit du rapport** : une page HTML autonome, interactive, qui embarque le moteur et les intrants du dossier.
4. **Le générateur de présentations** : produit les deux présentations à partir du même fichier d'analyse.

Décision de construction (choix de Claude, à corriger au besoin) : le moteur est écrit en JavaScript pur. C'est le seul langage qui tourne à la fois en ligne de commande, pour la compétence, et dans le navigateur, pour le rapport interactif. Il n'y a ainsi qu'un seul moteur, donc aucun écart possible entre le rapport et l'analyse.

### Le dossier d'une analyse

Une analyse = un dossier, nommé selon la convention déjà utilisée dans le site SharePoint « Immeubles en prospection » : `Adresse, Ville (Nplex)`.

```
5430-5440 Beaubien Est, Montréal (40plex)/
  sources/                         fiche du courtier, rôle des loyers, dépenses, photos
  analyse.json                     intrants, sources de chaque chiffre, scénarios, commentaires
  rapport.html                     rapport interactif (un seul fichier, fonctionne hors ligne)
  presentation-associes.pptx
  presentation-partenaires.pptx
  historique/                      versions précédentes d'analyse.json, datées
```

`analyse.json` est la seule source de vérité du dossier. Chaque intrant y porte sa valeur, sa source (document et page, ou « hypothèse 2L », ou « barème SCHL ») et un état : confirmé, déclaré par le vendeur, hypothèse, manquant.

### Déroulement d'une analyse

1. **Dépôt.** Éric dépose les documents et dit ce qu'il sait (« prix visé 9,8 M$, capture 90 % en 18 mois, balance de vente possible »).
2. **Extraction et contrôle.** Claude extrait le rôle des loyers unité par unité, les dépenses déclarées et les données de l'immeuble. Il contrôle la cohérence (somme des lignes contre total affiché, unités vacantes inscrites à 0 $, postes de dépenses absents) et montre un résumé de ce qu'il a compris.
3. **Données manquantes.** Claude dresse la liste des données à exiger du courtier, classées « bloquant » ou « important », comme dans l'onglet 01 actuel. Les trous sont comblés par les barèmes 2L, marqués comme hypothèses.
4. **Calcul.** Claude lance le moteur sur `analyse.json`.
5. **Analyse.** Claude rédige le commentaire du directeur financier à partir des résultats du moteur : verdict, raisons, risques, recommandations, points de négociation.
6. **Livrables.** Le rapport est généré, puis les présentations sur demande.
7. **Itération.** Éric change une hypothèse en une phrase (« teste à 9,5 M$ avec une balance de vente de 500 k$ ») ou directement dans le rapport avec les curseurs. Une modification retenue est réécrite dans `analyse.json`, l'ancienne version va dans `historique/`.

### Ce que le moteur calcule

La méthode fusionne les deux générations de classeurs. Quand elles divergent, la plus récente (septembre 2026) l'emporte.

**Revenus.** Rôle des loyers par unité. Loyer marchand par typologie, avec la règle 2L : le loyer marchand d'une unité ne descend jamais sous son loyer en place. Revenus accessoires (stationnement, buanderie, rangement). Niveaux de capture du potentiel : en place, puis 75 % à 100 % par pas de 5 %.

**Dépenses normalisées.** Les dépenses réelles déclarées (taxes, assurance, énergie) sont gardées. Les postes absents ou sous-évalués sont remplacés par les barèmes 2L : entretien 700 $/porte, conciergerie 400 $/porte, fonds de remplacement 190 $/porte, gestion 5 % du RBE, autres coûts 1 % du RBE, vacance 3 %. Ces barèmes sont des valeurs par défaut modifiables par dossier.

**Valeur.** Valeur marchande = RNE normalisé ÷ TGA, avec tableau de sensibilité. Règle 2L : le TGA d'acquisition (RNE en place ÷ prix payé) est un indicateur du prix payé, jamais un intrant. Le TGA d'évaluation est un intrant justifié (repères : 4,50 % actif optimisé, 4,25 % semi-optimisé, plus bas si fort potentiel). MRB, MRN, prix par porte.

**Compte de projet.** Prix, frais de transaction, droits de mutation par tranches selon le barème de la municipalité (base = le plus élevé du prix et de l'évaluation municipale × facteur comparatif), courtage, travaux, frais de négociation (par défaut 36 mois × la hausse mensuelle brute de loyer visée).

**Financement.** Constantes hypothécaires en composition semi-annuelle. Prêt maximal = le moindre du plafond RCD (au taux de test) et du plafond RPV. Prime SCHL capitalisée. Service de dette au taux réel. Convention retenue (celle de septembre) : le plafond RCD s'applique au prêt brut, prime incluse. Le Cruncher de juillet l'appliquait au prêt net puis ajoutait la prime, ce qui gonfle le prêt et explique en partie le RCD de 0,98 de Saint-Zotique.

**Base du refinancement (choix de Claude, conforme aux classeurs de septembre).** Le prêt de refinancement est calculé sur le RNE normalisé 2L au rythme annuel du mois du refinancement, indexation des loyers et des dépenses comprise (révisé après la revue finale : les classeurs de septembre raisonnaient en dollars constants, le montage final du 4210 Saint-Zotique en dollars du mois 18). La valeur créée et l'argent qui reste sont mesurés à ce même moment; l'horizon de détention sert au TRI et au multiple.

**Scénarios de financement.** Chaque scénario a ses propres résultats complets, y compris son score. Un des scénarios est désigné « scénario de base » dans `analyse.json` : Claude le recommande, Éric le confirme. L'en-tête du rapport, le verdict et le commentaire portent sur lui. Un scénario est une suite d'étapes datées en mois : prêt d'acquisition (conventionnel, transitoire, assuré), balance de vente optionnelle, refinancement au mois N sous un programme donné, renouvellement de terme (aux 5 ans par défaut, avec un taux de renouvellement), second refinancement optionnel. Le rapport en compare jusqu'à quatre côte à côte. Modèles de départ fournis : achat assuré direct; transitoire puis refinancement APH; conventionnel puis refinancement; avec ou sans balance de vente. La règle des 24 mois (la SCHL peut retenir le coût d'acquisition plutôt que la valeur économique si le refinancement survient trop tôt) est un interrupteur du scénario, et le rapport montre l'effet des deux cas.

**Flux de trésorerie.** Le moteur calcule mois par mois sur 120 mois (capture graduelle des loyers, portage de la phase transitoire, indexation des revenus et des dépenses, amortissement réel, événements de refinancement) et présente les résultats par année. Le Cruncher approximait l'année 1 par une formule; le calcul mensuel la remplace.

Leçon inscrite par Éric : la vitesse de capture dépend de la fenêtre d'échéance des baux et de l'ancienneté des locataires, pas du potentiel de loyer; elle ne se transfère pas d'un dossier à l'autre. Si les échéances ou l'ancienneté manquent, l'outil le signale comme donnée bloquante et Claude propose un scénario prudent (repère du dossier Grande-Allée : 65 % sur 36 mois) à côté du scénario visé.

Déroulement de la capture (choix de Claude, révisé après la revue finale) : les loyers montent en ligne droite vers leur cible jusqu'à l'horizon de capture; un bail en cours bloque la hausse de son unité jusqu'à son échéance, après quoi l'unité rejoint la rampe. Les échéances ne peuvent donc que retarder la capture. Les frais de négociation sont décaissés au rythme de la capture. Après l'horizon, les revenus suivent l'indexation.

**Équité et rendement.** Mise de fonds initiale, encaisse libérée au refinancement, argent qui reste dans le projet, équité, valeur créée (équité moins argent qui reste). Trois sources de rendement distinguées, réalisé contre non réalisé : flux encaissés, capital remboursé, appréciation. TRI, multiple sur l'équité et profit avant impôt à l'horizon de détention choisi, avec hypothèse de sortie (vente au TGA de référence moins frais de vente).

**Stress.** Baisse des loyers, vacance de crise, hausse de taux au renouvellement, capture échouée, et les trois premiers combinés. Réserve de liquidités suggérée.

**Décision.** Éric n'a pas de seuils d'achat fixes (réponse du 30 novembre 2026) : il cherche la meilleure rentabilité possible, une lecture claire du risque et les points à surveiller. L'outil ne calcule donc pas un prix plafond unique imposé par des règles.

- *Échelle de prix.* Pour une série de paliers de prix, du prix demandé jusqu'à environ 20 % en dessous (pas et étendue modifiables), le moteur recalcule le scénario de base et sort côte à côte la rentabilité (TRI, multiple, flux par porte, valeur créée) et le risque (RCD réel après refinancement, RCD au stress combiné, argent qui reste dans le projet, mise de fonds). Le prix visé par Éric, s'il existe, est un des paliers.
- *Repères.* Quatre repères sont affichés comme points de comparaison, jamais comme règles bloquantes : valeur créée au refinancement ≥ 0; RCD réel après refinancement ≥ 1,00; TRI ≥ 15 % sur 5 ans; multiple ≥ 2,0× sur 5 ans. Ce sont des propositions de Claude, modifiables dans les règles et par dossier. Pour chaque repère, le moteur donne le prix le plus élevé qui le respecte.
- *Prix cible par triangulation.* Méthode déjà utilisée par Éric (dossier Grande-Allée) : le rapport donne deux prix de référence, l'un par ancrage sur un TGA d'acquisition visé, l'autre par calcul à rebours à partir d'un TRI visé, puis une fourchette de contre-offre et un prix de retrait. Le TGA et le TRI visés sont des intrants du dossier.
- *Points d'attention.* Liste des risques propres au dossier, classés par gravité, chacun avec ce qu'il faut vérifier ou négocier. Le moteur fournit les signaux chiffrés (portage négatif, contrainte RCD, dépendance à la capture, sensibilité au taux de renouvellement, règle des 24 mois, écart entre prix et évaluation municipale); Claude ajoute ceux qui viennent des documents (état de l'immeuble, baux, données manquantes).
- *Décision d'en-tête.* Rédigée par Claude à partir de l'échelle de prix et des points d'attention : une recommandation en une ligne (offrir, à quel ordre de prix, sous quelles conditions, ou passer) suivie de ses raisons. Seul garde-fou ferme : si le RCD réel après refinancement du scénario de base est sous 1,00 au prix analysé, la recommandation ne peut pas être favorable à ce prix.
- *Score 2L sur 100.* Les huit critères et leur pondération du Cruncher sont repris, avec un ajout : un garde-fou plafonne le verdict. Si le RCD réel après refinancement est sous 1,00, le verdict ne peut pas dépasser « MARGINAL », quel que soit le pointage. Le rapport affiche le pointage et la raison du plafonnement. Une valeur créée négative n'est pas bloquante : elle ressort comme point d'attention.
- *Rendement consolidé du groupe.* Désactivé en version 1 à la demande d'Éric. Le format d'`analyse.json` réserve des champs facultatifs (taux d'honoraires, marge sur travaux, part de 2L dans chaque entité) pour l'activer plus tard sans refonte.

**Partenaires passifs.** La structure varie d'un projet à l'autre (réponse d'Éric). Le moteur répartit donc les flux et le produit de sortie entre 2L et les partenaires passifs selon une structure entièrement ajustable : part de la mise de fonds apportée par chacun, rendement prioritaire, partage du surplus, honoraires d'acquisition et de gestion d'actifs. Trois modèles de départ, comparables côte à côte. Le premier est la structure type déjà inscrite au fichier `CONTEXTE_PROJET.md` de juillet 2026 : partenaires passifs 80 % du capital, rendement prioritaire de 8 % simple, surplus partagé 70/30 (passifs/2L), encaisse libérée au refinancement versée d'abord en retour de capital aux passifs, portage de la phase transitoire assumé par 2L, réserve de liquidités constituée à la clôture. Les deux autres : partage simple au prorata de la mise de fonds; rendement prioritaire avec honoraires à 2L. Tous les pourcentages sont ajustables par projet. Le moteur sort le TRI, le multiple et les distributions annuelles vus du partenaire et vus de 2L.

### Le fichier de règles 2L

Un fichier `regles-2l.json` dans la compétence contient les valeurs par défaut : barèmes de dépenses, repères de TGA, paramètres de financement par programme, barèmes de droits de mutation (Montréal 2026, palier 3 %, provincial de base), critères d'achat, pondération du score, chocs de stress. Chaque valeur porte sa source et sa date. Claude signale les valeurs datées de plus de six mois avant de lancer une analyse et demande confirmation des taux du jour. Un dossier peut surcharger n'importe quelle valeur; la surcharge est inscrite dans `analyse.json`.

### Le rapport

Une page HTML en un seul fichier, lisible hors ligne, imprimable en PDF, en français. Elle embarque le moteur et les intrants, donc elle se recalcule quand on bouge un curseur. Ordre de lecture, du plus décisionnel au plus détaillé :

```
┌──────────────────────────────────────────────────────────────────┐
│ 5430-5440 Beaubien Est, Montréal · 40 logements · 30 nov. 2026   │
│ RECOMMANDATION : passer au prix demandé     Score 2L 41/100      │
│ Prix demandé 10,5 M$ · devient intéressant autour de 8,9 M$      │
│ Montage recommandé : scénario B                                  │
├──────────────────────────────────────────────────────────────────┤
│ Pourquoi (3 à 5 phrases du directeur financier)                  │
│ Points d'attention par gravité · Conditions à mettre dans l'offre│
├──────────────────────────────────────────────────────────────────┤
│ KPI : TGA acq. · prix/porte · MRB · RNE · RCD · mise de fonds ·  │
│       argent qui reste · valeur créée · TRI · multiple           │
├──────────────────────────────────────────────────────────────────┤
│ Curseurs : prix · TGA · capture % · délai · taux · scénario      │
├──────────────────────────────────────────────────────────────────┤
│ Échelle de prix : rentabilité et risque à chaque palier          │
│ Scénarios de financement comparés (tableau + graphique)          │
│ Flux de trésorerie 10 ans (graphique + tableau annuel)           │
│ Stress · Sensibilité prix × TGA · Revenus et écart au marché     │
│ Compte de projet · Données manquantes · Hypothèses et sources    │
└──────────────────────────────────────────────────────────────────┘
```

Le commentaire écrit par Claude vaut pour le scénario de base. Dès qu'un curseur s'écarte de la base, la page l'indique clairement (« chiffres modifiés, le commentaire décrit le scénario de base ») et offre un bouton pour revenir. Une page hors ligne ne peut pas écrire sur le disque : un bouton « Copier mes modifications » produit un court texte qu'Éric colle à Claude, qui met à jour `analyse.json` et régénère les livrables. Les données manquantes et les hypothèses non confirmées sont visibles en tout temps, jamais cachées dans une annexe.

### Les présentations

Deux fichiers PowerPoint modifiables, générés à partir d'`analyse.json` (choix de Claude : PowerPoint plutôt que PDF, pour qu'Éric puisse retoucher avant d'envoyer).

- **Associés** (interne) : tout le raisonnement, y compris l'échelle de prix, la stratégie de négociation et les scénarios écartés.
- **Partenaires passifs** (externe) : l'occasion, l'immeuble, le plan de repositionnement, le montage, les rendements vus du partenaire, les risques et les stress, la structure et les honoraires. Elle exclut par construction l'échelle de prix, les repères de prix et la stratégie de négociation. Elle porte une mention : projections, non une garantie de rendement. Toute sollicitation d'investisseurs relève du droit des valeurs mobilières; **le texte de cette présentation doit être validé par le conseiller juridique de 2L avant un premier envoi.**

Identité visuelle : 2L Capital, sobre. Logo et couleurs à fournir; à défaut, gabarit neutre.

### Rôle de Claude et limites

Claude extrait, contrôle, explique, recommande et rédige. Claude ne calcule jamais un chiffre lui-même : tout montant du rapport ou d'une présentation provient d'une sortie du moteur. Claude n'invente aucune donnée manquante. Claude n'envoie rien à l'extérieur.

### Vérification

- Tests du moteur sur des valeurs connues : constante hypothécaire de 0,04845 à 3,80 % sur 40 ans; droits de mutation de 372 895,50 $ sur 10,5 M$ et de 112 896 $ sur 4 M$ au barème Montréal 2026; règle du loyer marchand plancher; prêt = moindre de RCD et RPV; garde-fou du verdict.
- Un dossier de démonstration fictif, versé dans le dépôt, sert aux tests de bout en bout.
- Validation hors dépôt : refaire le dossier Beaubien avec l'outil et rapprocher les résultats du classeur de septembre (RNE normalisé en place 341 128 $, prêt maximal sous RCD 7 594 196 $ à 90 %, valeur créée −2 576 557 $ au TGA de 4,25 %). Tout écart doit être expliqué.

## Annexe — méthode de référence tirée des classeurs

Les classeurs sources sont dans SharePoint (site « Immeubles en prospection ») et ne sont pas versés au dépôt. Ce qui suit en reprend la méthode, sans donnée de dossier.

**Score 2L (Cruncher, juillet 2026).** Chaque critère est borné entre 0 et son maximum.

| Critère | Max | Formule |
|---|---|---|
| Prix payé contre valeur | 25 | 12,5 + (TGA d'acquisition en place − TGA d'évaluation) ÷ TGA d'évaluation × 100 |
| Potentiel de repositionnement | 20 | min(13; (RBP plein marché − RBP en place) ÷ RBP en place × 160) + min(7; baux échéant dans l'horizon ÷ logements × 7) |
| Couverture de la dette | 15 | (RCD réel après refinancement − 0,85) ÷ 0,5 × 15 |
| Levier obtenu | 10 | (prêt ÷ prix payé − 0,55) ÷ 0,3 × 10 |
| Flux de trésorerie | 10 | (flux par porte par mois + 40) ÷ 140 × 10 |
| Efficacité d'exploitation | 10 | (0,42 − ratio de dépenses au scénario de capture) ÷ 0,18 × 10 |
| Résilience au stress | 10 | (RCD au scénario combiné − 0,70) ÷ 0,4 × 10 |
| Rendement projeté | 10 | (TRI − 0,06) ÷ 0,16 × 10 |

Verdicts du score : 78 et plus « ACHAT FORT »; 64 « SOLIDE »; 50 « MARGINAL »; 36 « FAIBLE »; sinon « PASSER ».

**Valeurs par défaut.** Vacance 3 %. Indexation des revenus 2 % (Cruncher) ou 3 % (septembre) : retenir 3 %, modifiable. Inflation des dépenses 3 %. Frais de vente 3 %. Horizon de détention 5 ans. Frais de transaction 1 000 $/porte. Courtage à l'achat 1 % du prix. Chocs de stress : loyers −10 %, vacance 10 %, taux +2 points au renouvellement. Réserve suggérée : portage transitoire cumulé × 1,3, et trois ans du déficit du scénario combiné.

**Financement (conventions de septembre 2026, à reconfirmer à chaque dossier).** Taux de test 3,80 %; taux réel assuré 4,25 %; amortissement 40 ans; RCD minimum 1,10; prime capitalisée 4,67 %. RPV par programme : APH 100 points 95 %, APH 70 points 95 %, APH 50 points 85 % (programme par défaut), SCHL standard 85 %, conventionnel 75 %. Phase transitoire type : RPV 75 %, 7,00 % intérêts seulement, frais d'entrée 1,5 %, 75 % des travaux financés, balance de vente à 5 % intérêts seulement.

**Hypothèque.** Taux mensuel i = (1 + taux ÷ 2)^(1/6) − 1. Constante annuelle = 12 × i ÷ (1 − (1 + i)^(−12 × années)).

**Droits de mutation.** Tranches (plafonds 62 900 $, 315 000 $, 552 300 $, 1 104 700 $, 2 136 500 $, 3 113 000 $, puis sans plafond). Montréal 2026 : 0,5 %, 1,0 %, 1,5 %, 2,0 %, 2,5 %, 3,5 %, 4,0 %. Palier 3 % : 0,5 %, 1,0 %, 1,5 %, puis 3,0 %. Provincial de base : 0,5 %, 1,0 %, puis 1,5 %. Barème à valider pour toute autre municipalité.

**Chaîne de septembre.** RBP à un niveau de capture = revenus accessoires + loyers au pourcentage du potentiel. RBE = RBP × (1 − vacance). RNE normalisé = RBE − dépenses réelles déclarées − barèmes par porte − pourcentages du RBE. Coût total du projet = prix + frais de transaction + mutation + courtage + travaux + frais de négociation. Mise de fonds initiale = coût total − avance nette du prêt d'acquisition. Encaisse libérée = avance nette du refinancement − solde du prêt d'acquisition. Argent qui reste = mise de fonds − encaisse libérée. Équité = valeur − prêt brut final. Valeur créée = équité − argent qui reste.

## Laissé au constructeur

- Structure interne du moteur et format exact d'`analyse.json`.
- Bibliothèque de graphiques ou SVG maison, tant que le rapport reste en un seul fichier hors ligne.
- Technique de génération des fichiers PowerPoint.
- Méthode de recherche du prix associé à chaque repère (dichotomie ou autre).
- Emballage de la compétence pour Cowork.

## Décisions d'Éric (30 novembre 2026)

1. Pas de seuils d'achat fixes : échelle de prix, repères indicatifs et points d'attention.
2. Structure avec les partenaires passifs variable d'un projet à l'autre : structure ajustable.
3. Dossiers d'analyse dans le site SharePoint « Immeubles en prospection », sous `Immeubles/`, un dossier par immeuble.
4. Rendement consolidé du groupe désactivé pour l'instant.
