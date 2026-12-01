# Analyste d'acquisition 2L — révision 2 — document de conception

Date : 1er décembre 2026. Statut : en attente d'approbation. Complète `2026-11-30-analyse-acquisition-design.md`; en cas de conflit, ce document l'emporte.

## Pourquoi cette révision

La version 1 a été calquée sur les classeurs Beaubien et Grande-Allée. Éric indique que le dossier Granby et Candiac (septembre 2026) représente un niveau supérieur d'analyse et de gestion du risque, avec les paramètres les plus à jour. Trois constats en découlent.

1. **Le prix est rarement connu d'avance.** C'est à Éric de le déterminer, selon le potentiel d'optimisation, les travaux majeurs à faire, l'emplacement et les taux d'intérêt. La version 1 exige un prix demandé et bâtit tout autour.
2. **Granby et Candiac contient des outils de décision absents de la version 1** : prix résiduel à trois paliers, matrice de valeur, prêt « vivable » au taux réel, ententes de gré à gré, hypothèque en place conservée, cahier pour le courtier, grille « qui tranche ».
3. **Le moteur de la version 1 est juste.** Rapproché hors dépôt sur les 96 logements : revenu net 730 141 $ contre 730 140 $, valeur 16 225 350 $ contre 16 225 339 $, prêt APH 16 136 739 $ contre 16 136 740 $, prêt SCHL standard 12 937 218 $ des deux côtés, RCD réel 1,06 des deux côtés. On ajoute, on ne rebâtit pas.

Le dossier Granby et Candiac couvre trois méthodes en trois semaines (prix le 1er septembre, rachat d'actions le 10, refinancement pour le courtier le 22). Règle retenue : sur chaque sujet, la plus récente l'emporte.

## Buts de la révision

1. Proposer un prix quand il n'y en a pas : offre d'ouverture, prix cible, plafond.
2. Montrer la valeur en tableau croisé, RNN par TGA.
3. Démarrer une analyse par une courte série de questions à cocher.
4. Offrir l'hypothèque assumée comme option de financement.
5. Offrir trois approches de repositionnement, dont les ententes de gré à gré, avec un taux d'acceptation à tester.
6. Empêcher qu'un prêt maximal passe pour un prêt vivable.
7. Produire un cahier pour le courtier et une grille « sujet, qui tranche, enjeu ».

## Hors périmètre

- Portefeuille de plusieurs immeubles ventilé par parc. Décision d'Éric : propre au rachat d'actions, traité sur mesure. Un portefeuille peut quand même être analysé en bloc, les parcs servant de typologies.
- Mécanique du rachat d'actions : distribution entre actionnaires, balance de vente comme dette de l'acheteur, impôt latent, priorité de rendement, options croisées. Volet 3, sur mesure.
- Construction neuve. Volet 2.
- Impôt. Tout reste avant impôt.

## Ce qui ferait de la révision un échec

- Un prix proposé dont Éric ne peut pas retracer le calcul étape par étape.
- Un changement silencieux des résultats des dossiers déjà validés (Beaubien, Granby et Candiac) sans explication chiffrée.
- Une fuite des trois paliers de prix dans la présentation aux partenaires.
- Un prêt maximal affiché sans son RCD au taux réel à côté.

## Décisions d'Éric (1er décembre 2026)

1. Le portefeuille multi-immeubles et la dette en place étaient propres au rachat d'actions. L'**assumation d'hypothèque** doit toutefois rester une option, parce qu'elle survient à l'occasion selon les conditions du vendeur.
2. L'analyse commence par des **questions de départ à cocher**; le détail n'est demandé que là où la réponse l'exige. La liste proposée est acceptée.
3. Le **prix demandé est souvent inconnu**. L'outil doit le déterminer.
4. Il veut un **tableau croisé du RNN et du TGA, de 3,50 % à 5,50 % par palier de 0,25 %**.
5. La **règle des écarts de rendement** (200, 150 et 125 points de base) sert de point de départ pour les trois prix.

## Conception

### 1. Questions de départ

Dix questions, posées par Claude avant l'extraction. Ce que les documents révèlent déjà est prérempli et seulement confirmé. Si Éric répond « vas-y avec les défauts », Claude prend le prix proposé par l'outil, un prêt neuf assuré, les ententes de gré à gré et le rapport seul, et l'écrit en tête du rapport.

| # | Question | Détail demandé selon la réponse |
|---|---|---|
| 1 | Prix visé ou demandé connu? | Montants. Sinon, l'outil propose les trois paliers. |
| 2 | Hypothèque du vendeur à assumer? | Prêteur, solde, taux, paiement, échéance du terme, amortissement restant, frais ou pénalité, cautions. |
| 3 | Balance de vente envisagée? | Montant, taux, terme, remboursement au refinancement ou non. |
| 4 | Financement d'achat | Prêt neuf assuré, transitoire, conventionnel, ou comparaison. |
| 5 | Approche de repositionnement | Gré à gré, rachats de bail, reprise et rénovation, aucune. Cible de loyer et délai. |
| 6 | Travaux majeurs prévus? | Liste, montants, mois. Thermopompes ou non. |
| 7 | Partenaires passifs prévus? | Modèle de partage et pourcentages. |
| 8 | Marché | Montréal et couronnes, ou marché secondaire. |
| 9 | Taux du jour confirmés par le courtier? | Taux de test, taux réel, programme. Sinon, règles par défaut marquées « à confirmer ». |
| 10 | Livrables voulus | Rapport, présentation aux associés, présentation aux partenaires, cahier pour le courtier. |

Les réponses sont consignées dans `analyse.json` sous `demarrage` (texte libre par question), pour que le rapport puisse afficher les choix par défaut retenus.

### 2. Le prix devient un résultat

`acquisition.prix_demande` et `acquisition.prix_vise` deviennent facultatifs. Le prix analysé est, dans l'ordre : le prix visé, sinon le prix demandé, sinon le prix cible calculé par l'outil.

**Règle des paliers** (classeur Granby du 1er septembre) :

> prix = RNN stabilisé ÷ (TGA de sortie + écart exigé) − coût du repositionnement − travaux majeurs

- RNN stabilisé : revenu net normalisé à la cible de loyers, en dollars d'aujourd'hui.
- Écarts exigés par défaut : 200 points de base pour l'offre d'ouverture, 150 pour le prix cible, 125 pour le plafond. Ajustables par dossier.
- Le rendement sur coût est RNN stabilisé ÷ (prix + repositionnement + travaux). L'écart d'un prix donné est ce rendement moins le TGA de sortie.
- Les frais d'acquisition (mutation, notaire, courtage) ne sont pas dans la règle, comme dans le classeur. Ils restent dans la mise de fonds et le TRI. Choix de Claude : rester fidèle à la règle d'Éric plutôt que la durcir; le rapport le dit.

Chaque palier est ensuite passé dans le moteur complet : mise de fonds, RCD au taux réel, valeur créée, TRI, multiple. Si un prix demandé existe, l'écart avec chaque palier est affiché.

**Les quatre étapes du prix**, visibles dans le rapport pour qu'Éric conteste chacune :

1. Emplacement : il fixe le TGA d'évaluation et le TGA de sortie proposés.
2. Potentiel d'optimisation : RNN stabilisé à la cible, moins le coût du programme.
3. Travaux majeurs : soustraits du prix dollar pour dollar, et placés dans les flux à leur mois.
4. Taux d'intérêt : à chaque palier, prêt possible, mise de fonds, RCD au taux réel, et effet de levier (TGA d'acquisition comparé à la constante hypothécaire au taux réel).

**Les taux ne déplacent pas les trois prix.** La règle des écarts ne contient aucun taux d'intérêt : une hausse de taux laisse les trois paliers inchangés. Les taux agissent à côté, de deux façons. Chaque palier indique s'il respecte les repères qui en dépendent (RCD réel d'au moins 1,00, TRI visé). Et le rapport affiche, à côté du prix cible, le prix obtenu par calcul à rebours du TRI visé aux taux du jour; quand ce prix est plus bas que le prix cible, le rapport le dit en clair et Claude doit recommander le plus bas des deux. La règle d'Éric n'est pas modifiée.

**Échelle de prix.** Elle n'est plus ancrée sur le prix demandé. Elle va de 10 % au-dessus du plafond à 10 % sous l'offre d'ouverture, en neuf paliers égaux, auxquels s'ajoutent les trois prix de la règle et, s'ils existent, le prix demandé et le prix visé. Chaque ligne porte son rendement sur coût, son écart en points de base et un verdict : « trop cher » sous l'écart du plafond, « limite » entre le plafond et la cible, « défendable » à partir de la cible.

**Sensibilité du prix cible** à quatre chocs : +100 $ par porte de dépenses d'énergie; −25 $ par mois sur le loyer de marché; +2 000 $ par logement visé de coût de repositionnement; +25 points de base sur le TGA de sortie.

La triangulation de la version 1 (ancrage sur un TGA visé) est retirée : les paliers la remplacent. Le calcul à rebours d'un TRI visé reste comme repère.

### 3. Tableau croisé de la valeur

Lignes : TGA de 3,50 % à 5,50 % par palier de 0,25 %. Colonnes : RNN en place, puis à 50 %, 75 %, 90 % et 100 % de l'écart de loyer, plus la cible du dossier si elle diffère. Chaque colonne affiche aussi son équivalent en pourcentage du marché. La ligne du TGA d'évaluation est surlignée. Un second tableau donne la prise de valeur par rapport à aujourd'hui, au même TGA.

**Capture.** Éric exprime la même cible de deux façons (87,5 % du marché, ou 50 % de l'écart). L'outil accepte `hypotheses.capture_cible` (pourcentage du marché) ou `hypotheses.capture_ecart` (pourcentage de l'écart), jamais les deux, et affiche toujours les deux.

**RNN.** Convention la plus récente (« méthode Equinox », 10 et 22 septembre) : le fonds de remplacement fait partie des dépenses, et le même chiffre sert à la valeur et au prêt. Une règle (`rnn.fonds_remplacement_inclus`, vraie par défaut) permet de revenir à la convention du 1er septembre, où le fonds est exclu de la valeur et déduit seulement au test du prêt. Le rapport affiche toujours les deux chiffres, étiquetés.

**Plancher du loyer marchand.** La règle du 14 septembre est conservée : le loyer marchand d'une unité ne descend jamais sous son loyer en place. Les fichiers Granby et Candiac prennent un loyer de marché uniforme; l'écart attendu est petit (potentiel de 1 506 204 $ contre 1 504 800 $ sur les 96 logements).

### 4. TGA par marché et TGA de sortie

`immeuble.marche` vaut `montreal` ou `secondaire`. Les règles proposent pour chacun un TGA d'évaluation et un TGA de sortie : 4,50 % et 4,50 % pour Montréal et couronnes (Equinox, septembre 2026); 4,75 % et 5,25 % pour un marché secondaire (classeur Granby). `hypotheses.tga_evaluation` et `hypotheses.tga_sortie` les remplacent quand ils sont donnés. Sans `tga_sortie`, le moteur retient le plus élevé du TGA de sortie du marché et du TGA d'évaluation du dossier (décision prise à la revue finale : une revente à un TGA plus bas que celui de l'achat serait une hypothèse agressive par défaut). La source de la règle « secondaire » précise que ces deux taux ont été calibrés le 1er septembre sur un RNN sans fonds de remplacement, et qu'ils sont à valider par comparables. Le TGA de sortie sert au prix résiduel et au prix de vente à l'horizon. Les repères de la version 1 (4,50 % optimisé, 4,25 % semi-optimisé) restent des consignes de jugement pour Claude.

### 5. Financement

**Prêt vivable.** `capaciteEmprunt` reçoit un troisième plafond facultatif, le RCD visé au taux réel. Il se règle par étape de scénario (`rcd_reel_vise`). Sans lui, le prêt reste le moindre du RCD au taux de test et du RPV. Dans tous les cas, le résultat porte aussi `pret_vivable`, le prêt qui laisserait un RCD réel de 1,20 (repère des règles, tiré du plan de match), et le rapport l'affiche à côté du prêt maximal avec le RCD réel de chacun.

**Hypothèque assumée.** Nouvelle étape de scénario, au mois 0 :

```json
{ "type": "pret_assume", "nom": "1er rang MCAP assumé", "solde": 5076520, "taux": 0.0323,
  "paiement_mensuel": 23580, "echeance": "2028-12-01", "frais": 0,
  "taux_renouvellement": 0.0425 }
```

- Le solde réduit la mise de fonds; les frais d'assumation s'y ajoutent.
- Le service est le paiement réel donné; à défaut, il est calculé sur `amortissement_restant_mois`.
- À l'échéance : si un refinancement est prévu ce mois-là, il rembourse le prêt; sinon le prêt se renouvelle à `taux_renouvellement`. Sans refinancement ni taux de renouvellement, la validation refuse et dit quoi fournir.
- Un refinancement placé avant l'échéance lève un signal élevé : pénalité de remboursement anticipé à chiffrer. Un champ `penalite` facultatif l'ajoute aux frais du refinancement.
- Quand un scénario contient un prêt assumé, Claude ajoute toujours un scénario jumeau avec prêt neuf, pour chiffrer ce que vaut le taux du vendeur.

**Dette totale à la clôture.** Un prêt assumé, une balance de vente et un 2e rang à montant fixe échappent aux plafonds RCD et RPV, qui ne visent qu'un prêt dimensionné par programme. Chaque scénario affiche donc le RCD et le RPV combinés à la clôture, toutes dettes comprises, sur le RNN en place. Sous 1,10 de RCD combiné, signal élevé : c'est la « zone critique » du plan de match.

**Prêt à montant fixe.** Une étape `pret` sans programme accepte `montant` au lieu de `rpv_prix` (2e rang, prêt privé).

**Besoin de capital.** `acquisition.equite_disponible`, facultatif. Si l'équité totale plus la réserve suggérée le dépasse, signal élevé `manque_a_financer` avec le montant.

**Règles mises à jour**, chacune datée et marquée « à confirmer par dossier » : taux de test 4,00 % (Equinox, septembre 2026); SCHL standard à RCD 1,20 et amortissement de 30 ans (plan de match, lui-même « à confirmer »); les autres paramètres inchangés.

### 6. Repositionnement

`repositionnement.approche` remplace les frais de négociation uniques de la version 1.

| Approche | Coût | Calendrier | Loyers |
|---|---|---|---|
| `gre_a_gre` (défaut) | Compensation de 24 mois de la hausse obtenue, plus 3 500 $ par thermopompe (tout le parc par défaut, ou les seuls logements visés). | Démarre à la clôture, en ligne droite jusqu'à l'horizon. Les échéances de baux ne bloquent rien. | Hausse répartie sur les logements visés. |
| `rachat_bail` | 36 mois de la hausse obtenue. | Comportement de la version 1 : un bail en cours bloque la hausse jusqu'à son échéance. | Comme la version 1. |
| `reprise_renovation` | 8 000 $ d'indemnité et 12 000 $ de rénovation par logement repris. | Chaque logement repris est vide deux mois à compter de son échéance (ou réparti sur l'horizon si elle est inconnue). | Les logements repris passent au plein loyer de marché, en commençant par les plus bas; les autres ne bougent pas. Le nombre repris est le nombre de logements visés multiplié par la capture de l'écart. |
| `aucun` | Aucun. | Aucun. | Loyers en place, indexés. |

- **Cible et délai par défaut**, quand Éric ne les donne pas : 50 % de l'écart sur 24 mois pour le gré à gré (plan de match du 10 septembre); 90 % de l'écart sur 18 mois pour les rachats de bail et la reprise (standard du 11 août et dossier Saint-Zotique). Le rapport écrit en tête quelle cible par défaut a servi.
- **Logements visés** : loués sous 95 % du loyer de marché (seuil réglable).
- **Taux d'acceptation** (`taux_acceptation`, 1 par défaut) : part de la hausse visée réellement obtenue; le coût suit. Le rapport montre toujours un tableau à 70 %, 85 % et 100 % : RNN stabilisé, prix cible, RCD réel, TRI.
- Les thermopompes sont décaissées au mois 0, sauf indication.
- **Logement vacant** : reloué au plein loyer de marché après le délai de location, dans toutes les approches (décision de la revue finale). `repositionnement.vacants_au_marche: false`, posé par la migration, conserve le comportement de la version 1 pour les dossiers existants.
- Le gré à gré lève un signal permanent : gabarit d'entente à faire valider par un avocat en droit du logement avant la première approche.

- **Un seul endroit par coût.** Les thermopompes, les compensations, les indemnités et les rénovations de reprise appartiennent au programme de repositionnement. `acquisition.travaux` ne contient que les travaux majeurs de l'immeuble (toiture, fenêtres, balcons). Rien n'est soustrait du prix deux fois.
- **Les signaux suivent l'approche.** L'absence d'échéances de baux reste un signal critique pour les rachats de bail et la reprise, où le calendrier en dépend. En gré à gré, elle devient un signal moyen, et le risque porté en tête est le taux d'acceptation; l'ancienneté des locataires reste signalée dans tous les cas.

Tous ces montants sont des valeurs par défaut des règles, modifiables par dossier.

### 7. Indexation par catégorie

Trois taux au lieu d'un : loyers 2,5 %, dépenses réelles (taxes, assurance, énergie) 3 %, barèmes par porte 3 % (plan de match du 10 septembre). Le « plancher du prêteur » du fichier courtier (dépenses réelles à 5 %, barèmes et loyers à 0 %) n'est pas un défaut : il sert à la troisième photo du cahier pour le courtier.

### 8. Plancher de dépenses

Repère : 35 % du revenu brut effectif (fichier courtier). Si le ratio stabilisé est en dessous, signal moyen qui chiffre le RNN et le prêt qu'un souscripteur obtiendrait en appliquant ce plancher. Le score n'est pas modifié.

### 9. Livrables

**Cahier pour le courtier** (`cahier-courtier.html`, un seul fichier, imprimable) : la demande, les hypothèses avec leurs sources, le prix d'acquisition retenu, trois photos côte à côte (tel quel; à la cible, l'année du refinancement; plein marché à la fin du terme qui suit le refinancement, au plancher du prêteur), le prêt indicatif par programme avec son RCD réel, la dette assumée s'il y en a une, et les questions à faire confirmer. Les questions viennent des signaux du moteur, reformulés pour un lecteur externe, et de `commentaire.questions_courtier`. Le prix d'acquisition retenu y figure, sans quoi le courtier ne peut rien dimensionner; l'offre d'ouverture, le plafond, l'échelle de prix et les arguments de négociation n'y figurent jamais, et un test le vérifie. Choix de Claude : une page imprimable plutôt qu'un classeur Excel, pour rester sans dépendance; Claude peut produire un classeur sur demande.

**Grille « sujet, qui tranche, enjeu ».** Les points d'attention gagnent un champ `qui_tranche` (courtier hypothécaire, fiscaliste, avocat, vendeur, Progim). Les signaux du moteur en portent un par défaut. La section du rapport devient un tableau à trois colonnes, classé par gravité.

**Rapport.** L'en-tête montre les trois prix. Nouvelles sections : « Comment on arrive au prix », tableau croisé, sensibilité du prix, test d'acceptation. Les curseurs gagnent le TGA de sortie, l'écart exigé et le taux d'acceptation.

**Présentations.** La version associés reprend les trois prix et le tableau croisé. La version partenaires n'affiche que le prix d'acquisition retenu; les tests anti-fuite sont étendus aux trois paliers.

### 10. Non-régression

- Tous les tests de la version 1 passent, adaptés là où une convention change, chaque changement étant justifié dans le message de commit.
- **Fichiers de la version 1.** `analyse.json` passe à la version 2. Un fichier de version 1 est refusé avec un message qui renvoie à un outil de migration. La migration fixe l'approche à `rachat_bail` (comportement de la version 1) et épingle dans le dossier les règles sous lesquelles il a été calculé (taux de test, indexation), pour qu'aucun résultat ne change en silence.
- Rapprochement hors dépôt, à refaire en fin de travaux. Granby et Candiac : chiffres ci-dessus. Prix du classeur Granby seul (10 339 461 $, 11 115 718 $ et 11 548 630 $) : à reproduire avec le fonds de remplacement hors du RNN, le TGA de sortie de 5,25 % et le coût de repositionnement de 140 000 $ du classeur; tolérance de 0,5 %, l'écart restant venant du plancher du loyer marchand. Puis avec le décompte corrigé de 54 logements, et enfin avec la convention par défaut (fonds inclus), qui abaisse le prix cible d'environ 203 000 $ (13 680 $ ÷ 6,75 %). Beaubien : à refaire avec ses règles épinglées.
- Les défauts mineurs reportés de la version 1 sont corrigés au passage quand ils touchent un fichier modifié.

## Choix de Claude à valider

0. **Les taux d'intérêt ne déplacent pas les trois prix**; ils les qualifient (repères respectés ou non) et donnent un prix de contrôle par le TRI. C'est le seul choix qui revient vraiment à Éric, puisqu'il a nommé les taux parmi ses quatre déterminants du prix.
1. Les frais d'acquisition restent hors de la règle des paliers.
2. Le prêt vivable est affiché partout, mais ne limite le prêt que si l'étape le demande.
3. Le gré à gré est l'approche par défaut.
4. Le cahier pour le courtier est une page imprimable, pas un classeur.
5. Le taux d'acceptation réduit la hausse et le coût en proportion, sans choisir quels locataires refusent.
6. Indexation par défaut : 2,5 %, 3 % et 3 %.
7. Cible par défaut : 50 % de l'écart sur 24 mois en gré à gré, 90 % sur 18 mois autrement.
8. TGA de sortie par défaut : le plus élevé du TGA de sortie du marché et du TGA d'évaluation du dossier.
9. Un logement vacant se reloue au plein marché, quelle que soit l'approche.
10. Sans refinancement, la situation stabilisée se lit après la fin du délai de capture et après tout renouvellement connu d'un prêt assumé, jamais avant le mois 12.
11. Un refinancement assuré recharge la prime complète, même sur un prêt déjà assuré (prudent; à faire préciser par le courtier).

## Laissé au constructeur

- Forme interne des nouvelles étapes et des champs de résultats.
- Disposition des nouvelles sections du rapport.
- Formulation des questions générées pour le courtier.
