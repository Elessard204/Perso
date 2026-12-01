import copy

import pytest

from essai_ecriture import essai_ecriture
from test_progression import ENTREES, TACHE

CLIENT_TEST = "Client TEST Progim"
CFG = {"champ_description": "description"}


class FausseProgression:
    """Simule POST /task/{id}/update. « remplace » est le comportement constaté dans la sandbox (1er déc. 2026) :
    toutes les lignes sont supprimées puis recréées (nouveaux ids), et les heures perdent leur lien vers leur
    ligne. « garde_liens » simule un Progression qui conserverait ces liens."""

    def __init__(self, client=CLIENT_TEST, comportement="garde_liens"):
        self.tache = copy.deepcopy(TACHE)
        self.entrees = copy.deepcopy(ENTREES)
        self.tache["client"] = {"label": client}
        self.tache["properties"] = {"notesTech": "vieux", "autre": "à garder"}
        self.tache["itemList"]["items"][1].update({"taxable": False, "rebate": 5})
        self.comportement = comportement
        self.ecrits = []
        self.prochain_id = 7000

    def tache_brute(self, identifiant):
        return copy.deepcopy(self.tache)

    def lire_tache(self, identifiant):
        return copy.deepcopy(self.tache), copy.deepcopy(self.entrees)

    def _recreer(self, item):
        self.prochain_id += 1
        nouveau = dict(item, id=self.prochain_id, total=item.get("quantity", 0) * item.get("price", 0))
        if self.comportement == "perd_external_id":
            nouveau.pop("externalId", None)
        if self.comportement == "perd_produit":
            nouveau.pop("product", None)
        return nouveau

    def mettre_a_jour(self, identifiant, corps):
        self.ecrits.append(copy.deepcopy(corps))
        anciens = [i["id"] for i in self.tache["itemList"]["items"]]
        recrees = [self._recreer(i) for i in corps["itemList"]["items"]]
        if self.comportement == "ajoute":
            self.tache["itemList"]["items"] += recrees
        else:
            self.tache["itemList"]["items"] = recrees
        nouveaux = dict(zip(anciens, (i["id"] for i in recrees)))   # même ordre que la liste envoyée
        for e in self.entrees:
            if e.get("item"):
                e["item"] = {"id": nouveaux[e["item"]["id"]]} if self.comportement == "garde_liens" else None
        if "properties" in corps:
            if self.comportement == "ecrase_properties":
                self.tache["properties"] = {k: v for k, v in corps["properties"].items() if k == "notesTech"}
            else:
                self.tache["properties"] = corps["properties"]
        if "description" in corps:
            self.tache["description"] = corps["description"]
        return {}


def test_refuse_un_vrai_client():
    prog = FausseProgression(client="Gestion Fictive inc.")
    with pytest.raises(ValueError, match="client de test"):
        essai_ecriture(prog, 1001, CLIENT_TEST, CFG)
    assert prog.ecrits == []


def test_ecriture_qui_garde_les_liens_valide():
    r = essai_ecriture(FausseProgression(), 1001, CLIENT_TEST, CFG)
    assert r["valide"] is True, r["message"]
    assert r["lignes_avant"] == 2 and r["lignes_apres"] == 3
    assert r["heures_liees_avant"] == r["heures_liees_apres"] > 0


def test_heures_deliees_detectees():
    # Essai sandbox du 1er décembre 2026 sur AS003195 : 22 heures liées avant l'écriture, 0 après.
    r = essai_ecriture(FausseProgression(comportement="remplace"), 1001, CLIENT_TEST, CFG)
    assert r["valide"] is False and r["heures_liees_apres"] == 0
    assert "ne sont plus liées à leur ligne" in r["message"] and "Ne pas déverrouiller" in r["message"]


def test_champ_perdu_a_la_recreation_detecte():
    r = essai_ecriture(FausseProgression(comportement="perd_produit"), 1001, CLIENT_TEST, CFG)
    assert r["valide"] is False and "modifié" in r["message"]


def test_ajout_en_double_detecte():
    r = essai_ecriture(FausseProgression(comportement="ajoute"), 1001, CLIENT_TEST, CFG)
    assert r["valide"] is False and "double" in r["message"]


def test_external_id_perdu_detecte():
    r = essai_ecriture(FausseProgression(comportement="perd_external_id"), 1001, CLIENT_TEST, CFG)
    assert r["valide"] is False and "externalId" in r["message"]


def test_quantite_modifiee_sur_ligne_existante():
    prog = FausseProgression()
    essai_ecriture(prog, 1001, CLIENT_TEST, CFG)
    premiere = prog.ecrits[0]["itemList"]["items"][0]
    assert premiere["quantity"] == 3.0833 and premiere["label"].startswith("Main d'oeuvre") and "id" not in premiere
    assert prog.ecrits[0]["itemList"]["items"][1]["taxable"] is False   # champs inconnus de l'outil conservés


def test_properties_conservees():
    cfg = {"champ_description": "properties.notesTech"}
    assert essai_ecriture(FausseProgression(), 1001, CLIENT_TEST, cfg)["valide"] is True
    r = essai_ecriture(FausseProgression(comportement="ecrase_properties"), 1001, CLIENT_TEST, cfg)
    assert r["valide"] is False and "properties" in r["message"]


def test_essai_sandbox_accepte_un_vrai_bon_de_la_copie():
    cfg = {**CFG, "base": "https://sandbox01.progressionlive.com/server/rest"}
    r = essai_ecriture(FausseProgression(), 1001, None, cfg, sandbox=True)
    assert r["valide"]


def test_essai_sandbox_refuse_une_autre_adresse():
    cfg = {**CFG, "base": "https://progim.progressionlive.com/server/rest"}
    with pytest.raises(ValueError, match="sandbox"):
        essai_ecriture(FausseProgression(), 1001, None, cfg, sandbox=True)
