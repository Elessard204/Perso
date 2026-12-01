# Analyste d'acquisition 2L

Compétence Claude qui analyse un immeuble multilogement avant une offre d'achat : un moteur de calcul fixe, un rapport HTML interactif et deux présentations PowerPoint. Les consignes de l'analyste sont dans `SKILL.md`. La conception est dans `docs/superpowers/specs/` (version 1 du 30 novembre 2026, révision 2 du 1er décembre 2026).

## Installation

Il faut Node 20 ou plus. Le moteur et le rapport n'ont aucune dépendance. Les présentations utilisent `pptxgenjs` :

```bash
npm install
```

Dans Claude Code, ouvrir le dépôt suffit : la compétence est le dossier `analyse-acquisition/`. Dans Cowork, ajouter ce dossier comme compétence (ou le zipper et le téléverser dans les compétences de l'organisation), puis lancer `npm install` une fois.

## Commandes

```bash
node outils/calculer.mjs "<dossier>"
```

Valide `analyse.json`, écrit `resultats.json`, imprime un résumé.

```bash
node outils/calculer.mjs "<dossier>" --modifier '[{"chemin":"acquisition.prix_vise","valeur":2000000}]'
```

Archive l'analyse dans `historique/`, applique les modifications, recalcule.

```bash
node outils/rapport.mjs "<dossier>"
```

Écrit `rapport.html`, un seul fichier lisible hors ligne.

```bash
node outils/cahier.mjs "<dossier>"
```

Écrit `cahier-courtier.html`, la page imprimable destinée au courtier hypothécaire.

```bash
node outils/migrer.mjs "<dossier>"
```

Convertit un `analyse.json` de version 1 à la version 2, en épinglant dans le dossier les règles d'origine.

```bash
node outils/presentation.mjs "<dossier>" --type associes
```

Écrit `presentation-associes.pptx`. Avec `--type partenaires`, écrit `presentation-partenaires.pptx`.

Essai avec le dossier fictif :

```bash
node outils/rapport.mjs "demo/Immeuble Démo, Ville (12plex)"
```

## Structure

| Dossier | Contenu |
|---|---|
| `moteur/` | Calculs purs, sans dépendance ni accès au disque. Point d'entrée : `analyser(analyse, regles)` dans `analyser.mjs`. |
| `outils/` | Commandes : lecture du dossier, calcul, rapport, présentations, formatage. |
| `gabarits/` | Gabarit, style et interface du rapport. Un `logo.png` déposé ici apparaît sur les présentations. |
| `regles-2l.json` | Valeurs par défaut, chacune avec sa source et sa date. |
| `demo/` | Dossier fictif servant aux tests et aux essais. |
| `tests/` | Tests du moteur et des outils. |

## Modifier les règles

`regles-2l.json` contient les barèmes de dépenses, les paramètres des programmes de financement, les TGA par marché, les écarts de rendement de la règle des prix, les approches de repositionnement, les taux d'indexation, les barèmes de droits de mutation, les chocs de stress, les repères et la pondération du score. Chaque valeur a la forme `{ "valeur": …, "source": "…", "date": "AAAA-MM-JJ" }`. Quand une valeur change, mettre à jour sa source et sa date : le moteur signale les règles datées de plus de six mois. Une valeur propre à un seul dossier va dans le champ `regles` de son `analyse.json`.

## Tests

```bash
npm test
```

## Règles de construction du moteur

Le rapport embarque une copie assemblée des modules de `moteur/`. Pour que l'assemblage fonctionne : chaque import tient sur une ligne (`import { a } from './x.mjs';`), chaque export est `export function` ou `export const` au premier niveau, et aucun nom de premier niveau n'est repris d'un module à l'autre. L'assembleur refuse un nom en double.

Aucune donnée de dossier réel ne va dans le dépôt.
