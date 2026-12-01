"""Essai d'écriture sur UN bon de test, avant de déverrouiller l'écriture réelle.

Usage : python essai_ecriture.py --bon <id> --client-test "<nom exact du client fictif>"
Écrit sur le bon de test exactement comme l'outil le fera : +1 sur la quantité de la première ligne
et une ligne « Essai révision ». Relit le bon et vérifie que rien d'autre n'a changé (aucune ligne
perdue, doublée ou altérée, externalId conservé, properties intactes, heures toujours liées à leur ligne).
Refuse tout bon dont le client n'est pas le client de test.
"""

from __future__ import annotations

import argparse
import sys
import tomllib
import urllib.parse
from dataclasses import replace
from datetime import datetime
from pathlib import Path

import cles
from envoi import corps_mise_a_jour
from modele import Ligne, Proposition
from progression import ErreurProgression, Progression, bon_depuis_json

ICI = Path(__file__).resolve().parent


CALCULES = {"total", "cost", "margin", "profit", "unitProfit", "created", "updated", "url", "removed"}


def _items(tache: dict) -> list[dict]:
    return (tache.get("itemList") or {}).get("items") or []


def _heures_liees(tache: dict, entrees: list[dict]) -> int:
    """Entrées de temps liées à une ligne qui existe encore sur le bon."""
    ids = {i.get("id") for i in _items(tache)}
    return sum(1 for e in entrees if (e.get("item") or {}).get("id") in ids)


def essai_ecriture(prog, bon_id: int, client_test: str | None, cfg: dict, sandbox: bool = False) -> dict:
    """Écrit sur le bon de test exactement comme l'outil le fera, puis vérifie tout ce qui a changé.

    Dans la sandbox (copie de test de tout le compte), n'importe quel bon peut servir; ailleurs, seulement un bon
    du client fictif."""
    if sandbox and "sandbox" not in (urllib.parse.urlparse(str(cfg.get("base") or "")).hostname or ""):
        raise ValueError("Essai sandbox refusé : l'adresse configurée n'est pas celle de la sandbox.")
    avant, entrees_avant = prog.lire_tache(bon_id)
    client = ((avant.get("client") or {}).get("label") or "").strip()
    if not sandbox and client != (client_test or "").strip():
        raise ValueError(f"Le bon {bon_id} appartient à « {client} », pas au client de test : essai refusé.")
    bon = bon_depuis_json(avant, [], cfg)
    lignes = [replace(l) for l in bon.lignes]
    if lignes:
        lignes[0].quantite = round(lignes[0].quantite + 1, 4)   # on vérifie aussi la modification d'une ligne
    essai = Ligne(None, "Essai révision", "Ligne d'essai de l'outil de révision des bons", 1, 0.01, 0.01, None,
                  f"essai-revision|{datetime.now():%Y%m%d%H%M%S}")
    p = Proposition(bon_id, bon.maj, bon.description, bon.description, lignes + [essai])
    prog.mettre_a_jour(bon_id, corps_mise_a_jour(p, cfg, avant))
    apres, entrees_apres = prog.lire_tache(bon_id)

    # Progression recrée toutes les lignes (nouveaux ids) : on compare le contenu, pas les ids.
    items_avant, items_apres = _items(avant), _items(apres)
    net = lambda i: {k: v for k, v in i.items() if k not in CALCULES | {"id", "uid"}}
    attendus = [net(i) for i in items_avant]
    if attendus:
        attendus[0]["quantity"] = lignes[0].quantite
    restants = [net(i) for i in items_apres]
    problemes = []
    if len(items_apres) > len(items_avant) + 1:
        problemes.append("des lignes ont été mises en double")
    for original, attendu in zip(items_avant, attendus):
        if attendu in restants:
            restants.remove(attendu)
            continue
        proche = next((r for r in restants if r.get("label") == attendu.get("label")), None)
        if proche is None:
            problemes.append(f"la ligne « {original.get('label')} » a disparu")
        else:
            differents = sorted(k for k in set(attendu) | set(proche) if attendu.get(k) != proche.get(k))
            problemes.append(f"la ligne « {original.get('label')} » a été modifié au-delà de la demande "
                             f"({', '.join(differents)})")
            restants.remove(proche)
    # Les heures facturées (« Facturer ») pointent vers leur ligne. Essai sandbox du 1er décembre 2026 : la
    # réécriture des lignes défait ces liens, et l'API refuse de les refaire (TimeEntry.item).
    liees_avant, liees_apres = _heures_liees(avant, entrees_avant), _heures_liees(apres, entrees_apres)
    if liees_apres < liees_avant:
        problemes.append(f"{liees_avant - liees_apres} heure(s) sur {liees_avant} ne sont plus liées à leur ligne "
                         "(« Facturer » les verrait comme non facturées)")
    if not any(i.get("externalId") == essai.external_id for i in items_apres):
        problemes.append("l'externalId de la nouvelle ligne n'a pas été conservé")
    champ = cfg.get("champ_description") or "description"
    if champ.startswith("properties."):
        nom = champ.split(".", 1)[1]
        perdues = [k for k, v in (avant.get("properties") or {}).items()
                   if k != nom and (apres.get("properties") or {}).get(k) != v]
        if perdues:
            problemes.append(f"des properties ont été écrasées ({', '.join(perdues)})")

    valide = not problemes
    message = ("Essai réussi : lignes d'origine intactes, quantité modifiée, une seule ligne ajoutée avec son "
               "externalId. On peut passer ecriture_validee = true."
               if valide else "Échec : " + "; ".join(problemes) + ". Ne pas déverrouiller l'écriture.")
    return {"valide": valide, "lignes_avant": len(items_avant), "lignes_apres": len(items_apres),
            "heures_liees_avant": liees_avant, "heures_liees_apres": liees_apres, "message": message}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bon", type=int, required=True)
    parser.add_argument("--client-test", help="nom exact du client fictif (obligatoire hors sandbox)")
    parser.add_argument("--sandbox", action="store_true", help="écrire dans la copie de test (base_sandbox)")
    args = parser.parse_args()
    cfg = tomllib.loads((ICI / "config.toml").read_text(encoding="utf-8"))["progression"]
    if args.sandbox:
        cfg = {**cfg, "base": cfg["base_sandbox"]}
    elif not args.client_test:
        print("Hors sandbox, --client-test est obligatoire.")
        return 1
    cle = cles.lire().get("progression_sandbox" if args.sandbox else "progression")
    if not cle:
        print(f"Aucune clé Progression{' (sandbox)' if args.sandbox else ''} dans {cles.fichier()}.")
        return 1
    try:
        resultat = essai_ecriture(Progression(cle, cfg["base"], cfg=cfg), args.bon, args.client_test, cfg,
                                  sandbox=args.sandbox)
    except (ValueError, ErreurProgression) as e:
        print(e)
        return 1
    print(f"Lignes avant : {resultat['lignes_avant']}, après : {resultat['lignes_apres']}")
    print(f"Heures liées à une ligne avant : {resultat['heures_liees_avant']}, après : {resultat['heures_liees_apres']}")
    print(resultat["message"])
    return 0 if resultat["valide"] else 1


if __name__ == "__main__":
    sys.exit(main())
