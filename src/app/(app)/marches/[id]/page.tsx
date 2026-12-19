"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FormulaireMarche, {
  BadgeStatut,
  type Marche,
} from "@/components/FormulaireMarche";
import ConfirmationSuppression from "@/components/ConfirmationSuppression";
import StatutSauvegarde, {
  type EtatSauvegarde,
} from "@/components/StatutSauvegarde";
import { correspond, formatMontant, formatNombre } from "@/lib/format";
import {
  TAILLE_LOT,
  bilanMarche,
  estPack,
  estSticker,
  libelleDates,
} from "@/lib/marche";

type Ligne = {
  articleId: number;
  nom: string;
  reference: string | null;
  categorie: string | null;
  coutUnitaire: number;
  quantite: number;
  prixUnitaire: number;
  creeLe: string | null; // première vente sur ce marché
};

type Lot = {
  id: number;
  prix: number;
  stickers: (number | null)[];
  creeLe: string;
};

// Ligne du tableau des ventes : un article vendu à l'unité, ou un lot
type LigneTableau =
  | { type: "article"; ligne: Ligne; ordre: number }
  | { type: "lot"; lot: Lot; numero: number; ordre: number };

type Paiement = "especes" | "carte";
const LIBELLE_PAIEMENT: Record<Paiement, string> = { especes: "Espèces", carte: "Carte" };

// Vente passée en caisse (un panier)
type Vente = {
  id: number;
  creeLe: string;
  paiement: Paiement;
  lignes: { articleId: number; quantite: number; prixUnitaire: number }[];
  lots: number[];
};

type MarcheDetail = Marche & { lignes: Ligne[]; lots: Lot[]; paniers: Vente[] };

// Vente en cours (caisse) : pièces à l'unité et lots de stickers
type PiecePanier = { articleId: number; quantite: number };
type LotPanier = { cle: number; prix: string; stickers: (number | null)[] };

// Dernière vente validée, pour pouvoir l'annuler
type DerniereVente = { panierId: number; total: number };

const SANS_CATEGORIE = "__aucune__";
const DELAI_AUTO = 800;

function lirePrix(p: string): number {
  const n = Number(p.replace(",", "."));
  return p.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : NaN;
}

function Tuile({
  titre,
  valeur,
  detail,
  classe = "",
}: {
  titre: string;
  valeur: string;
  detail?: string;
  classe?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-xs text-[var(--muted)] font-medium uppercase">{titre}</p>
      <p className={`text-2xl font-bold tabular-nums mt-1 ${classe}`}>{valeur}</p>
      {detail && <p className="text-xs text-[var(--muted)] mt-1">{detail}</p>}
    </div>
  );
}

// Menu de choix d'un sticker
function ChoixSticker({
  valeur,
  options,
  onChange,
  libelle,
  nomHorsListe,
}: {
  valeur: number | null;
  options: { articleId: number; nom: string }[];
  onChange: (id: number | null) => void;
  libelle: string;
  nomHorsListe?: (id: number) => string;
}) {
  // Article déjà choisi mais plus proposé (pack d'un ancien lot) : reste affiché
  const choisi = valeur === null || options.some((o) => o.articleId === valeur) ? null : valeur;
  return (
    <select
      className={`select !py-1.5 min-w-0 ${valeur === null ? "text-[var(--muted)]" : ""}`}
      value={valeur ?? ""}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
      aria-label={libelle}
    >
      <option value="">— Choisir —</option>
      {choisi !== null && <option value={choisi}>{nomHorsListe?.(choisi) ?? "Article retiré"}</option>}
      {options.map((o) => (
        <option key={o.articleId} value={o.articleId}>
          {o.nom}
        </option>
      ))}
    </select>
  );
}

export default function MarchePage() {
  const { id } = useParams<{ id: string }>();
  const [marche, setMarche] = useState<Marche | null>(null);
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [ventes, setVentes] = useState<Vente[]>([]);
  const [erreurPaiement, setErreurPaiement] = useState<string | null>(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [edition, setEdition] = useState(false);
  // Lot dont la suppression attend confirmation, avec son numéro affiché
  const [lotASupprimer, setLotASupprimer] = useState<{ lot: Lot; numero: number } | null>(null);

  // Caisse
  const [recherche, setRecherche] = useState("");
  const [categorie, setCategorie] = useState<string | null>(null);
  const [panier, setPanier] = useState<PiecePanier[]>([]);
  const [panierLots, setPanierLots] = useState<LotPanier[]>([]);
  // Enregistrement en cours (moyen de paiement choisi, ou true pour une annulation)
  const [envoi, setEnvoi] = useState<Paiement | boolean>(false);
  const [erreurCaisse, setErreurCaisse] = useState<string | null>(null);
  const [derniere, setDerniere] = useState<DerniereVente | null>(null);
  const cleLotRef = useRef(0);

  // Tableaux : enregistrement automatique (comme le suivi mensuel)
  const [rechercheTableau, setRechercheTableau] = useState("");
  const [vue, setVue] = useState<"article" | "vente">("article");
  const [venteASupprimer, setVenteASupprimer] = useState<Vente | null>(null);
  // Articles modifiés dans le tableau : leur ligne reste affichée même à 0
  const [touchees, setTouchees] = useState<Set<number>>(new Set());
  const lignesRef = useRef<Ligne[]>([]);
  const lotsRef = useRef<Lot[]>([]);
  // clé ("a12" article, "l3" lot) -> version de la modification non enregistrée
  const modifsRef = useRef<Map<string, number>>(new Map());
  const versionRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sauvegardeRef = useRef<Promise<void> | null>(null);
  const relancerRef = useRef(false);
  const [enAttente, setEnAttente] = useState<Set<string>>(new Set());
  const [enCours, setEnCours] = useState(false);
  const [erreurSauvegarde, setErreurSauvegarde] = useState(false);
  const [derniereSauvegarde, setDerniereSauvegarde] = useState<Date | null>(null);

  // null : marché introuvable ; lève une erreur si le serveur ne répond pas
  const recuperer = useCallback(async (): Promise<MarcheDetail | null> => {
    const r = await fetch(`/api/marches/${id}`, { cache: "no-store" });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Erreur ${r.status}`);
    return r.json();
  }, [id]);

  const afficher = useCallback((m: MarcheDetail | null) => {
    if (!m) {
      setIntrouvable(true);
      return;
    }
    const { lignes: l, lots: lo, paniers, ...infos } = m;
    setVentes(paniers);
    setMarche(infos);
    lignesRef.current = l;
    lotsRef.current = lo;
    setLignes(l);
    setLots(lo);
    setErreurChargement(false);
  }, []);

  useEffect(() => {
    recuperer().then(afficher, () => setErreurChargement(true));
  }, [recuperer, afficher]);

  // Enregistre toutes les modifications des tableaux en attente
  const sauvegarder = useCallback((): Promise<void> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (sauvegardeRef.current) {
      relancerRef.current = true;
      return sauvegardeRef.current;
    }
    if (modifsRef.current.size === 0) return Promise.resolve();

    const executer = async () => {
      setEnCours(true);
      let echec = false;
      do {
        relancerRef.current = false;
        const versions = new Map(modifsRef.current);
        const cles = [...versions.keys()];
        const resultats = await Promise.all(
          cles.map((cle) => {
            const num = Number(cle.slice(1));
            let requete: Promise<Response> | null = null;
            if (cle[0] === "a") {
              const l = lignesRef.current.find((x) => x.articleId === num);
              if (l)
                requete = fetch(`/api/marches/${id}/ventes`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  keepalive: true,
                  body: JSON.stringify({
                    articleId: l.articleId,
                    quantite: l.quantite,
                    prixUnitaire: l.prixUnitaire,
                  }),
                });
            } else {
              const lot = lotsRef.current.find((x) => x.id === num);
              if (lot)
                requete = fetch(`/api/marches/${id}/lots/${lot.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  keepalive: true,
                  body: JSON.stringify({ prix: lot.prix, stickers: lot.stickers }),
                });
            }
            // Ligne disparue (lot supprimé) : plus rien à enregistrer
            if (!requete) return Promise.resolve(true);
            return requete.then((r) => r.ok).catch(() => false);
          }),
        );
        echec = false;
        cles.forEach((cle, i) => {
          if (!resultats[i]) {
            echec = true;
            return;
          }
          if (modifsRef.current.get(cle) === versions.get(cle))
            modifsRef.current.delete(cle);
        });
        setEnAttente(new Set(modifsRef.current.keys()));
      } while (!echec && relancerRef.current && modifsRef.current.size > 0);

      setErreurSauvegarde(echec);
      if (!echec) setDerniereSauvegarde(new Date());
      setEnCours(false);
      sauvegardeRef.current = null;
    };
    sauvegardeRef.current = executer();
    return sauvegardeRef.current;
  }, [id]);

  function marquer(cle: string) {
    modifsRef.current.set(cle, ++versionRef.current);
    setEnAttente(new Set(modifsRef.current.keys()));
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      sauvegarder();
    }, DELAI_AUTO);
  }

  function majLigne(articleId: number, champ: "quantite" | "prixUnitaire", v: number) {
    const suivantes = lignesRef.current.map((l) =>
      l.articleId === articleId ? { ...l, [champ]: v } : l,
    );
    lignesRef.current = suivantes;
    setLignes(suivantes);
    setTouchees((t) => (t.has(articleId) ? t : new Set(t).add(articleId)));
    marquer(`a${articleId}`);
  }

  function majLot(lotId: number, champ: Partial<Lot>) {
    const suivants = lotsRef.current.map((l) =>
      l.id === lotId ? { ...l, ...champ } : l,
    );
    lotsRef.current = suivants;
    setLots(suivants);
    marquer(`l${lotId}`);
  }

  const aDesModifs = enAttente.size > 0 || enCours;

  // Fermeture de l'onglet avec des modifications non enregistrées
  useEffect(() => {
    if (!aDesModifs) return;
    const avantFermeture = (e: BeforeUnloadEvent) => {
      sauvegarder();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", avantFermeture);
    return () => window.removeEventListener("beforeunload", avantFermeture);
  }, [aDesModifs, sauvegarder]);

  // Recharge après une vente rapide (les modifications du tableau sont
  // enregistrées avant, pour ne pas être écrasées)
  async function rafraichir() {
    await sauvegarder();
    if (modifsRef.current.size > 0) return;
    try {
      afficher(await recuperer());
    } catch {
      setErreurCaisse(
        "Vente enregistrée, mais l'affichage n'a pas pu être actualisé : rechargez la page.",
      );
    }
  }

  const parId = useMemo(
    () => new Map(lignes.map((l) => [l.articleId, l])),
    [lignes],
  );

  // Stickers proposés dans les menus des lots (tous les articles s'il n'y a
  // pas de catégorie « Stickers »), sans les packs
  const stickers = useMemo(() => {
    const s = lignes.filter((l) => estSticker(l.categorie));
    return (s.length > 0 ? s : lignes).filter((l) => !estPack(l.nom));
  }, [lignes]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    let sans = false;
    for (const l of lignes) {
      if (l.categorie) set.add(l.categorie);
      else sans = true;
    }
    const liste = [...set].sort((a, b) => a.localeCompare(b, "fr"));
    return sans && liste.length > 0 ? [...liste, SANS_CATEGORIE] : liste;
  }, [lignes]);

  // Stickers vendus en lot, par article
  const enLot = useMemo(() => {
    const m = new Map<number, number>();
    for (const lot of lots)
      for (const s of lot.stickers) if (s !== null) m.set(s, (m.get(s) ?? 0) + 1);
    return m;
  }, [lots]);

  // ---- Caisse ----

  function ajouter(articleId: number) {
    setDerniere(null);
    setPanier((p) =>
      p.some((l) => l.articleId === articleId)
        ? p.map((l) =>
            l.articleId === articleId ? { ...l, quantite: l.quantite + 1 } : l,
          )
        : [...p, { articleId, quantite: 1 }],
    );
  }

  function modifierPiece(articleId: number, quantite: number) {
    setPanier((p) =>
      p
        .map((l) => (l.articleId === articleId ? { ...l, quantite } : l))
        .filter((l) => l.quantite > 0),
    );
  }

  function ajouterLot() {
    setDerniere(null);
    setPanierLots((p) => [
      ...p,
      {
        cle: ++cleLotRef.current,
        prix: String(marche?.prixLot ?? 7),
        stickers: Array(TAILLE_LOT).fill(null),
      },
    ]);
  }

  function modifierLotPanier(cle: number, champ: Partial<LotPanier>) {
    setPanierLots((p) => p.map((l) => (l.cle === cle ? { ...l, ...champ } : l)));
  }

  const totalPanier =
    panier.reduce(
      (s, l) => s + l.quantite * (parId.get(l.articleId)?.prixUnitaire ?? 0),
      0,
    ) + panierLots.reduce((s, l) => s + (lirePrix(l.prix) || 0), 0);
  const panierVide = panier.length === 0 && panierLots.length === 0;
  const lotsIncomplets = panierLots.some((l) => l.stickers.includes(null));
  const prixLotInvalide = panierLots.some((l) => Number.isNaN(lirePrix(l.prix)));
  const panierValide = !panierVide && !lotsIncomplets && !prixLotInvalide;

  async function envoyerVente(corps: object) {
    return fetch(`/api/marches/${id}/ventes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corps),
    }).catch(() => null);
  }

  async function valider(paiement: Paiement) {
    if (!panierValide) return;
    setEnvoi(paiement);
    setErreurCaisse(null);
    const pieces = panier.map((l) => ({
      articleId: l.articleId,
      quantite: l.quantite,
      prixUnitaire: parId.get(l.articleId)?.prixUnitaire ?? 0,
    }));
    const res = await envoyerVente({
      lignes: pieces,
      lots: panierLots.map((l) => ({ prix: lirePrix(l.prix), stickers: l.stickers })),
      paiement,
    });
    setEnvoi(false);
    if (!res) {
      setErreurCaisse("Pas de connexion : la vente n'est pas enregistrée. Réessayez.");
      return;
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setErreurCaisse(data?.error ?? "Erreur lors de l'enregistrement de la vente.");
      return;
    }
    setDerniere({ panierId: data.panierId, total: totalPanier });
    setPanier([]);
    setPanierLots([]);
    await rafraichir();
  }

  // Supprime une vente passée en caisse (pièces et lots retirés des totaux)
  // Change le paiement d'une vente passée (affiché tout de suite, annulé si refusé)
  async function changerPaiement(vente: Vente, paiement: Paiement) {
    if (vente.paiement === paiement) return;
    const majPaiement = (p: Paiement) =>
      setVentes((vs) => vs.map((v) => (v.id === vente.id ? { ...v, paiement: p } : v)));
    majPaiement(paiement);
    setErreurPaiement(null);
    const res = await fetch(`/api/marches/${id}/paniers/${vente.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paiement }),
    }).catch(() => null);
    if (!res?.ok) {
      majPaiement(vente.paiement);
      setErreurPaiement("Le paiement n'a pas pu être modifié. Réessayez.");
    }
  }

  async function supprimerVente(panierId: number): Promise<boolean> {
    const res = await fetch(`/api/marches/${id}/paniers/${panierId}`, {
      method: "DELETE",
    }).catch(() => null);
    if (!res?.ok) return false;
    if (derniere?.panierId === panierId) setDerniere(null);
    await rafraichir();
    return true;
  }

  async function annulerDerniere() {
    if (!derniere) return;
    setEnvoi(true);
    setErreurCaisse(null);
    const ok = await supprimerVente(derniere.panierId);
    setEnvoi(false);
    if (!ok) setErreurCaisse("La vente n'a pas pu être annulée. Réessayez.");
  }

  // ---- Lots (tableau) ----

  async function supprimerLot(lot: Lot): Promise<boolean> {
    const res = await fetch(`/api/marches/${id}/lots/${lot.id}`, {
      method: "DELETE",
    }).catch(() => null);
    if (!res?.ok) return false;
    modifsRef.current.delete(`l${lot.id}`);
    setEnAttente(new Set(modifsRef.current.keys()));
    lotsRef.current = lotsRef.current.filter((l) => l.id !== lot.id);
    setLots(lotsRef.current);
    return true;
  }

  if (introuvable)
    return (
      <div>
        <p className="mb-4">Ce marché n&apos;existe pas ou a été supprimé.</p>
        <Link href="/marches" className="btn btn-secondary">
          ← Retour aux marchés
        </Link>
      </div>
    );
  if (erreurChargement)
    return (
      <div>
        <p className="mb-4 text-[var(--danger)]" role="alert">
          Le marché n&apos;a pas pu être chargé (connexion ou serveur).
        </p>
        <button
          className="btn btn-primary"
          onClick={() => {
            setErreurChargement(false);
            recuperer().then(afficher, () => setErreurChargement(true));
          }}
        >
          Réessayer
        </button>
      </div>
    );
  if (!marche) return <p className="text-[var(--muted)]">Chargement…</p>;

  const bilan = bilanMarche(
    lignes,
    lots.map((l) => ({
      prix: l.prix,
      couts: l.stickers.map((s) => (s === null ? null : (parId.get(s)?.coutUnitaire ?? 0))),
    })),
    marche.prixInscription,
  );
  const stickersEnLot = [...enLot.values()].reduce((s, n) => s + n, 0);

  const visibles = lignes.filter(
    (l) =>
      (categorie === null ||
        (categorie === SANS_CATEGORIE ? !l.categorie : l.categorie === categorie)) &&
      correspond(recherche, [l.nom, l.reference, l.categorie]),
  );
  // Le lot de stickers se range dans le groupe des stickers : visible avec
  // leur catégorie, placé juste avant le premier sticker
  const categorieLot = lignes.find((l) => estSticker(l.categorie))?.categorie ?? null;
  const lotVisible =
    (categorie === null || categorie === categorieLot) &&
    correspond(recherche, [`Lot de ${TAILLE_LOT} stickers`, categorieLot]);
  const placeLot = Math.max(
    0,
    visibles.findIndex((l) => estSticker(l.categorie)),
  );
  // Tableau construit au fil des ventes : une ligne par article vendu à
  // l'unité et une ligne par lot, dans l'ordre où elles ont été créées
  const ordreDe = (d: string | null) => (d ? Date.parse(d) : Infinity);
  const nomSticker = (s: number | null) => (s === null ? "" : (parId.get(s)?.nom ?? ""));
  const lignesTableau: LigneTableau[] = [
    ...lignes
      .filter((l) => l.quantite > 0 || touchees.has(l.articleId))
      .map((l) => ({ type: "article" as const, ligne: l, ordre: ordreDe(l.creeLe) })),
    ...lots.map((lot, i) => ({
      type: "lot" as const,
      lot,
      numero: i + 1,
      ordre: ordreDe(lot.creeLe),
    })),
  ]
    .sort((a, b) => a.ordre - b.ordre)
    .filter((t) =>
      t.type === "article"
        ? correspond(rechercheTableau, [t.ligne.nom, t.ligne.reference, t.ligne.categorie])
        : correspond(rechercheTableau, [
            `Lot de ${TAILLE_LOT} stickers`,
            ...t.lot.stickers.map(nomSticker),
          ]),
    );

  // ---- Vue « par vente » : paniers, panier moyen, articles vendus ensemble ----
  const lotsParId = new Map(lots.map((l) => [l.id, l]));
  const nomArticle = (a: number) => parId.get(a)?.nom ?? "Article supprimé";
  const detailVentes = ventes.map((v) => {
    const lotsVente = v.lots.flatMap((i) => lotsParId.get(i) ?? []);
    const stickersVente = lotsVente.flatMap((l) => l.stickers.filter((x): x is number => x !== null));
    return {
      vente: v,
      lots: lotsVente,
      total:
        v.lignes.reduce((t, l) => t + l.quantite * l.prixUnitaire, 0) +
        lotsVente.reduce((t, l) => t + l.prix, 0),
      pieces: v.lignes.reduce((t, l) => t + l.quantite, 0) + stickersVente.length,
      // Articles différents du panier, stickers des lots compris
      articles: [...new Set([...v.lignes.map((l) => l.articleId), ...stickersVente])],
    };
  });
  const nbVentes = detailVentes.length;
  const panierMoyen = nbVentes ? detailVentes.reduce((t, d) => t + d.total, 0) / nbVentes : 0;
  const piecesParVente = nbVentes ? detailVentes.reduce((t, d) => t + d.pieces, 0) / nbVentes : 0;
  const encaisse = (p: Paiement) =>
    detailVentes.filter((d) => d.vente.paiement === p).reduce((t, d) => t + d.total, 0);
  const totalEspeces = encaisse("especes");
  const totalCarte = encaisse("carte");
  const paires = new Map<string, { a: number; b: number; n: number }>();
  for (const d of detailVentes) {
    const ids = [...d.articles].sort((x, y) => x - y);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const cle = `${ids[i]}-${ids[j]}`;
        const p = paires.get(cle) ?? { a: ids[i], b: ids[j], n: 0 };
        p.n += 1;
        paires.set(cle, p);
      }
  }
  const ensemble = [...paires.values()]
    .filter((p) => p.n >= 2)
    .sort((x, y) => y.n - x.n || nomArticle(x.a).localeCompare(nomArticle(y.a), "fr"))
    .slice(0, 8);

  const tuileLot = (
    <button
      key="lot"
      type="button"
      onClick={ajouterLot}
      className="card p-3 text-left flex flex-col gap-1 min-h-20 border-dashed !border-[var(--primary)] text-[var(--primary)] hover:bg-[var(--primary-soft)] active:scale-[0.98]"
    >
      <span className="font-semibold text-sm leading-tight">
        + Lot de {TAILLE_LOT} stickers
      </span>
      <span className="text-sm tabular-nums mt-auto">
        {formatMontant(marche.prixLot)}
        {lots.length > 0 && ` · ${lots.length} vendu${lots.length > 1 ? "s" : ""}`}
      </span>
    </button>
  );


  const etat: EtatSauvegarde = enCours
    ? "enCours"
    : erreurSauvegarde
      ? "erreur"
      : enAttente.size > 0
        ? "attente"
        : "enregistre";

  const pointAttente = (cle: string) =>
    enAttente.has(cle) && (
      <span
        className={`inline-block h-2 w-2 rounded-full shrink-0 ${etat === "erreur" ? "bg-[var(--danger)]" : "bg-[var(--warning)]"}`}
        title={etat === "erreur" ? "Non enregistré (erreur)" : "Modification en cours d'enregistrement"}
      />
    );

  return (
    <div className="pb-48 lg:pb-0">
      <Link
        href="/marches"
        className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        ← Marchés
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3 mt-2 mb-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight">{marche.nom}</h1>
            <BadgeStatut marche={marche} />
          </div>
          <p className="text-sm text-[var(--muted)] mt-1">
            {libelleDates(marche)}
            {marche.lieu && ` · ${marche.lieu}`}
          </p>
          {marche.notes && (
            <p className="text-sm text-[var(--muted)] mt-1">{marche.notes}</p>
          )}
        </div>
        <button className="btn btn-secondary" onClick={() => setEdition(true)}>
          Modifier
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
        <Tuile
          titre="Vendu"
          valeur={formatNombre(bilan.pieces)}
          detail={
            lots.length
              ? `dont ${stickersEnLot} en ${lots.length} lot${lots.length > 1 ? "s" : ""}`
              : "pièces"
          }
        />
        <Tuile
          titre="Chiffre d'affaires"
          valeur={formatMontant(bilan.ca)}
          classe="text-[var(--primary)]"
        />
        <Tuile
          titre="Inscription"
          valeur={bilan.inscription > 0 ? `− ${formatMontant(bilan.inscription)}` : formatMontant(0)}
        />
        <Tuile
          titre="Frais matériel"
          valeur={bilan.materiel > 0 ? `− ${formatMontant(bilan.materiel)}` : formatMontant(0)}
          detail="Fabrication des vendus"
        />
        <Tuile
          titre="Bénéfice"
          valeur={formatMontant(bilan.benefice)}
          classe={bilan.benefice < 0 ? "text-[var(--danger)]" : "text-[var(--success)]"}
          detail="CA − inscription − matériel"
        />
      </div>

      {/* ---- Caisse : un appui = une pièce de plus dans la vente ---- */}
      <div className="grid gap-6 lg:grid-cols-[1fr_24rem] items-start">
        <section>
          <h2 className="font-semibold mb-3">Nouvelle vente</h2>
          <input
            className="input mb-3"
            type="search"
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Rechercher un article…"
            aria-label="Rechercher un article"
          />
          {categories.length > 1 && (
            <div className="flex gap-2 flex-wrap mb-3">
              <button
                className={`chip ${categorie === null ? "chip-actif" : ""}`}
                onClick={() => setCategorie(null)}
              >
                Toutes
              </button>
              {categories.map((c) => (
                <button
                  key={c}
                  className={`chip ${categorie === c ? "chip-actif" : ""}`}
                  onClick={() => setCategorie(categorie === c ? null : c)}
                >
                  {c === SANS_CATEGORIE ? "Sans catégorie" : c}
                </button>
              ))}
            </div>
          )}
          {lignes.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              Aucun article. Ajoutez-en depuis la page{" "}
              <Link href="/articles" className="underline">
                Articles
              </Link>
              .
            </p>
          ) : (
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
              {visibles.map((a, i) => {
                const dansPanier = panier.find((l) => l.articleId === a.articleId);
                const vendu = a.quantite + (enLot.get(a.articleId) ?? 0);
                const tuile = (
                  <button
                    key={a.articleId}
                    type="button"
                    onClick={() => ajouter(a.articleId)}
                    className={`card relative p-3 text-left flex flex-col gap-1 min-h-20 transition-colors hover:border-[var(--primary)] active:scale-[0.98] ${dansPanier ? "border-[var(--primary)] bg-[var(--primary-soft)]" : ""}`}
                  >
                    <span className="font-medium text-sm leading-tight line-clamp-2 pr-6">
                      {a.nom}
                    </span>
                    <span className="text-sm tabular-nums text-[var(--muted)] mt-auto">
                      {formatMontant(a.prixUnitaire)}
                      {vendu > 0 && ` · ${vendu} vendu${vendu > 1 ? "s" : ""}`}
                    </span>
                    {dansPanier && (
                      <span className="absolute top-2 right-2 flex h-6 min-w-6 px-1 items-center justify-center rounded-full bg-[var(--primary)] text-white text-xs font-bold">
                        {dansPanier.quantite}
                      </span>
                    )}
                  </button>
                );
                return lotVisible && i === placeLot ? [tuileLot, tuile] : tuile;
              })}
              {lotVisible && visibles.length === 0 && tuileLot}
            </div>
          )}
          {lignes.length > 0 && visibles.length === 0 && !lotVisible && (
            <p className="text-sm text-[var(--muted)] mt-3">Aucun article ne correspond.</p>
          )}
        </section>

        {/* Vente en cours : fixée en bas de l'écran sur mobile */}
        <aside className="card p-4 flex flex-col gap-3 fixed bottom-0 inset-x-0 z-30 rounded-b-none max-h-[65vh] overflow-y-auto shadow-lg lg:static lg:rounded-2xl lg:shadow-none lg:max-h-none lg:sticky lg:top-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Vente en cours</h2>
            {!panierVide && (
              <button
                className="text-sm text-[var(--muted)] hover:underline"
                onClick={() => {
                  setPanier([]);
                  setPanierLots([]);
                }}
              >
                Vider
              </button>
            )}
          </div>
          {panierVide ? (
            derniere ? (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span>Vente de {formatMontant(derniere.total)} enregistrée.</span>
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={envoi !== false}
                  onClick={annulerDerniere}
                >
                  Annuler
                </button>
              </div>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                Touchez un article ou un lot de stickers pour l&apos;ajouter.
              </p>
            )
          ) : (
            <ul className="flex flex-col gap-3">
              {panier.map((l) => {
                const a = parId.get(l.articleId);
                return (
                  <li key={l.articleId} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 min-w-0 truncate">{a?.nom}</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label={`Une pièce de moins : ${a?.nom}`}
                      onClick={() => modifierPiece(l.articleId, l.quantite - 1)}
                    >
                      −
                    </button>
                    <span className="w-6 text-center tabular-nums font-semibold">
                      {l.quantite}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label={`Une pièce de plus : ${a?.nom}`}
                      onClick={() => modifierPiece(l.articleId, l.quantite + 1)}
                    >
                      +
                    </button>
                    <span className="w-20 text-right tabular-nums">
                      {formatMontant(l.quantite * (a?.prixUnitaire ?? 0))}
                    </span>
                  </li>
                );
              })}
              {panierLots.map((lot) => (
                <li
                  key={lot.cle}
                  className="flex flex-col gap-2 rounded-lg bg-[var(--surface-2)] p-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex-1 font-medium">
                      Lot de {TAILLE_LOT} stickers
                    </span>
                    <input
                      style={{ width: "5rem" }}
                      className="input !py-1 text-right tabular-nums"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={lot.prix}
                      onChange={(e) => modifierLotPanier(lot.cle, { prix: e.target.value })}
                      aria-label="Prix du lot (€)"
                    />
                    <span className="text-[var(--muted)]">€</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Retirer le lot"
                      onClick={() =>
                        setPanierLots((p) => p.filter((x) => x.cle !== lot.cle))
                      }
                    >
                      ✕
                    </button>
                  </div>
                  {lot.stickers.map((s, i) => (
                    <ChoixSticker
                      key={i}
                      valeur={s}
                      options={stickers}
                      nomHorsListe={nomSticker}
                      libelle={`Sticker ${i + 1} du lot`}
                      onChange={(v) =>
                        modifierLotPanier(lot.cle, {
                          stickers: lot.stickers.map((x, j) => (j === i ? v : x)),
                        })
                      }
                    />
                  ))}
                </li>
              ))}
            </ul>
          )}
          {lotsIncomplets && (
            <p className="text-xs text-[var(--warning)]">
              Choisissez les {TAILLE_LOT} stickers de chaque lot.
            </p>
          )}
          {erreurCaisse && (
            <p className="text-sm text-[var(--danger)]" role="alert">
              {erreurCaisse}
            </p>
          )}
          <div>
            <p className="text-xs text-[var(--muted)] mb-1.5">
              {panierVide
                ? "Valider la vente, payée en :"
                : `Valider la vente · ${formatMontant(totalPanier)}, payée en :`}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(["especes", "carte"] as const).map((p) => (
                <button
                  key={p}
                  className="btn btn-primary w-full"
                  disabled={!panierValide || envoi !== false}
                  onClick={() => valider(p)}
                >
                  {envoi === p ? "Enregistrement…" : LIBELLE_PAIEMENT[p]}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* ---- Tableau des ventes, modifiable comme le suivi mensuel ---- */}
      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="font-semibold">Ventes du marché</h2>
            <p className="text-sm text-[var(--muted)]">
              Une ligne s&apos;ajoute à chaque nouvel article vendu et à chaque
              lot de stickers. Tout est modifiable et enregistré
              automatiquement.
            </p>
          </div>
          <div className="flex items-center gap-3" aria-live="polite">
            <StatutSauvegarde
              etat={etat}
              nbEnAttente={enAttente.size}
              derniereSauvegarde={derniereSauvegarde}
            />
            {etat === "erreur" && (
              <button className="btn btn-primary btn-sm" onClick={() => sauvegarder()}>
                Réessayer
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <div className="flex gap-2" role="tablist" aria-label="Affichage des ventes">
            <button
              role="tab"
              aria-selected={vue === "article"}
              className={`chip ${vue === "article" ? "chip-actif" : ""}`}
              onClick={() => setVue("article")}
            >
              Par article
            </button>
            <button
              role="tab"
              aria-selected={vue === "vente"}
              className={`chip ${vue === "vente" ? "chip-actif" : ""}`}
              onClick={() => setVue("vente")}
            >
              Par vente{nbVentes > 0 && ` (${nbVentes})`}
            </button>
          </div>
          {vue === "article" && (
            <input
              type="search"
              className="input max-w-xs"
              value={rechercheTableau}
              onChange={(e) => setRechercheTableau(e.target.value)}
              placeholder="Rechercher un article ou une référence…"
              aria-label="Rechercher dans le tableau des ventes"
            />
          )}
        </div>
        {vue === "article" ? (
          <>
            <div className="card table-wrap">
              <table className="data min-w-[30rem]">
                <thead>
                  <tr>
                    <th>Article</th>
                    <th className="!text-right">Prix unit.</th>
                    <th className="!text-center">Vendu</th>
                    <th className="!text-right">CA</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {lignesTableau.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-sm text-[var(--muted)]">
                        {bilan.pieces === 0 && touchees.size === 0 && lots.length === 0
                          ? "Aucune vente pour l'instant : une ligne s'ajoute à chaque nouvel article vendu."
                          : "Aucun article ne correspond."}
                      </td>
                    </tr>
                  )}
                  {lignesTableau.map((t) => {
                    if (t.type === "lot") {
                      const { lot, numero } = t;
                      const choisis = lot.stickers.filter((x) => x !== null).length;
                      return (
                        <tr key={`l${lot.id}`}>
                          <td>
                            <p className="font-medium flex items-center gap-2">
                              Lot de {TAILLE_LOT} stickers
                              <span className="text-xs font-normal text-[var(--muted)]">
                                n° {numero}
                              </span>
                              {pointAttente(`l${lot.id}`)}
                            </p>
                            <div className="grid gap-2 grid-cols-1 sm:grid-cols-3 mt-2 min-w-[9rem]">
                              {lot.stickers.map((s, i) => (
                                <ChoixSticker
                                  key={i}
                                  valeur={s}
                                  options={stickers}
                                  nomHorsListe={nomSticker}
                                  libelle={`Sticker ${i + 1} du lot n° ${numero}`}
                                  onChange={(v) =>
                                    majLot(lot.id, {
                                      stickers: lot.stickers.map((x, j) => (j === i ? v : x)),
                                    })
                                  }
                                />
                              ))}
                            </div>
                          </td>
                          <td className="text-right">
                            <input
                              type="number"
                              onWheel={(e) => e.currentTarget.blur()}
                              step="0.01"
                              min="0"
                              // Largeur en style : .input (hors layer) impose 100 %
                              style={{ width: "6rem" }}
                              className="input !py-1.5 text-right ml-auto"
                              value={lot.prix}
                              onChange={(e) =>
                                majLot(lot.id, { prix: Math.max(0, parseFloat(e.target.value) || 0) })
                              }
                              aria-label={`Prix du lot n° ${numero}`}
                              title="Prix du lot entier"
                            />
                          </td>
                          <td
                            className={`text-center tabular-nums ${choisis < TAILLE_LOT ? "text-[var(--warning)]" : ""}`}
                            title={choisis < TAILLE_LOT ? "Stickers pas tous choisis" : undefined}
                          >
                            {choisis}
                          </td>
                          <td className="text-right font-semibold tabular-nums">
                            {formatMontant(lot.prix)}
                          </td>
                          <td className="text-right">
                            <button
                              className="btn btn-ghost btn-sm"
                              aria-label={`Supprimer le lot n° ${numero}`}
                              title="Supprimer ce lot"
                              onClick={() => setLotASupprimer({ lot, numero })}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    }
                    const l = t.ligne;
                    return (
                      <tr key={`a${l.articleId}`}>
                        <td>
                          <p className="font-medium flex items-center gap-2">
                            {l.nom}
                            {pointAttente(`a${l.articleId}`)}
                          </p>
                          {l.reference && (
                            <p className="text-xs text-[var(--muted)]">{l.reference}</p>
                          )}
                        </td>
                        <td className="text-right">
                          <input
                            type="number"
                            onWheel={(e) => e.currentTarget.blur()}
                            step="0.01"
                            min="0"
                            // Largeur en style : .input (hors layer) impose 100 %
                            style={{ width: "6rem" }}
                            className="input !py-1.5 text-right ml-auto"
                            value={l.prixUnitaire}
                            onChange={(e) =>
                              majLigne(
                                l.articleId,
                                "prixUnitaire",
                                Math.max(0, parseFloat(e.target.value) || 0),
                              )
                            }
                            aria-label={`Prix unitaire de ${l.nom}`}
                          />
                        </td>
                        <td className="text-center">
                          <input
                            type="number"
                            onWheel={(e) => e.currentTarget.blur()}
                            min="0"
                            style={{ width: "5rem" }}
                            className="input !py-1.5 text-center mx-auto"
                            value={l.quantite || ""}
                            placeholder="0"
                            onChange={(e) =>
                              majLigne(
                                l.articleId,
                                "quantite",
                                Math.max(0, parseInt(e.target.value) || 0),
                              )
                            }
                            aria-label={`Quantité vendue de ${l.nom}`}
                          />
                        </td>
                        <td className="text-right font-semibold tabular-nums">
                          {formatMontant(l.quantite * l.prixUnitaire)}
                        </td>
                        <td></td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td className="px-4 py-3">Total</td>
                    <td></td>
                    {/* Même marge que les cellules du tableau, pour rester aligné */}
                    <td className="px-4 py-3 text-center tabular-nums">{bilan.pieces}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-[var(--primary)]">
                      {formatMontant(bilan.ca)}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="text-xs text-[var(--muted)] mt-3">
              Lot de stickers : {formatMontant(marche.prixLot)} par défaut
              (modifiable dans le marché ou lot par lot). Les pièces vendues sont
              déduites du stock maison et leur coût de fabrication est retiré du
              bénéfice.
            </p>
          </>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              <Tuile titre="Ventes" valeur={formatNombre(nbVentes)} detail="paniers passés en caisse" />
              <Tuile titre="Espèces" valeur={formatMontant(totalEspeces)} detail="encaissé en caisse" />
              <Tuile titre="Carte" valeur={formatMontant(totalCarte)} detail="encaissé en caisse" />
              <Tuile
                titre="Panier moyen"
                valeur={formatMontant(panierMoyen)}
                classe="text-[var(--primary)]"
              />
              <Tuile
                titre="Pièces par vente"
                valeur={piecesParVente.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}
                detail="en moyenne"
              />
            </div>

            <div className="card p-4">
              <h3 className="font-semibold mb-1">Souvent vendus ensemble</h3>
              <p className="text-xs text-[var(--muted)] mb-3">
                Articles partis dans une même vente au moins deux fois
                (stickers des lots compris).
              </p>
              {ensemble.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">
                  Pas encore de combinaison vendue plusieurs fois.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {ensemble.map((p) => (
                    <li key={`${p.a}-${p.b}`} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 min-w-0">
                        {nomArticle(p.a)} <span className="text-[var(--muted)]">+</span>{" "}
                        {nomArticle(p.b)}
                      </span>
                      <span className="badge badge-primary shrink-0">
                        {p.n} ventes
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card table-wrap">
              <table className="data min-w-[30rem]">
                <thead>
                  <tr>
                    <th>Heure</th>
                    <th>Contenu</th>
                    <th className="!text-center">Pièces</th>
                    <th>Paiement</th>
                    <th className="!text-right">Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {detailVentes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-sm text-[var(--muted)]">
                        Aucune vente passée en caisse pour l&apos;instant.
                      </td>
                    </tr>
                  )}
                  {detailVentes.map((d) => (
                    <tr key={d.vente.id}>
                      <td className="whitespace-nowrap tabular-nums text-[var(--muted)]">
                        {new Date(d.vente.creeLe).toLocaleString("fr-FR", {
                          weekday: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td>
                        <ul className="flex flex-col gap-0.5">
                          {d.vente.lignes.map((l) => (
                            <li key={l.articleId}>
                              {l.quantite} × {nomArticle(l.articleId)}
                            </li>
                          ))}
                          {d.lots.map((lot) => (
                            <li key={lot.id}>
                              Lot de {TAILLE_LOT} stickers{" "}
                              <span className="text-[var(--muted)]">
                                (
                                {lot.stickers
                                  .map((x) => (x === null ? "non choisi" : nomArticle(x)))
                                  .join(", ")}
                                )
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="text-center tabular-nums">{d.pieces}</td>
                      <td>
                        <select
                          className="select !py-1 !w-auto"
                          value={d.vente.paiement}
                          onChange={(e) => changerPaiement(d.vente, e.target.value as Paiement)}
                          aria-label="Paiement de cette vente"
                        >
                          {(["especes", "carte"] as const).map((p) => (
                            <option key={p} value={p}>
                              {LIBELLE_PAIEMENT[p]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="text-right font-semibold tabular-nums">
                        {formatMontant(d.total)}
                      </td>
                      <td className="text-right">
                        <button
                          className="btn btn-ghost btn-sm"
                          aria-label="Supprimer cette vente"
                          title="Supprimer cette vente"
                          onClick={() => setVenteASupprimer(d.vente)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {erreurPaiement && (
              <p className="text-sm text-[var(--danger)]" role="alert">
                {erreurPaiement}
              </p>
            )}
            <p className="text-xs text-[var(--muted)]">
              Chaque passage en caisse compte pour une vente. Le paiement de
              chaque vente se corrige dans la liste. Les corrections
              faites dans la vue « Par article » ne modifient pas les ventes
              déjà passées. Supprimer une vente retire ses pièces et ses lots
              des totaux du marché.
            </p>
          </div>
        )}
      </section>

      <ConfirmationSuppression
        open={lotASupprimer !== null}
        titre="Supprimer le lot de stickers"
        onClose={() => setLotASupprimer(null)}
        onConfirmer={() => supprimerLot(lotASupprimer!.lot)}
      >
        <p>
          Supprimer le lot <strong>n° {lotASupprimer?.numero}</strong> (
          {formatMontant(lotASupprimer?.lot.prix ?? 0)}) ?
        </p>
        {lotASupprimer && lotASupprimer.lot.stickers.some((s) => s !== null) && (
          <p className="text-[var(--muted)]">
            Stickers :{" "}
            {lotASupprimer.lot.stickers
              .map((s) => (s === null ? "non choisi" : (parId.get(s)?.nom ?? "?")))
              .join(", ")}
            . Ils reviendront dans le stock maison.
          </p>
        )}
      </ConfirmationSuppression>

      <ConfirmationSuppression
        open={venteASupprimer !== null}
        titre="Supprimer la vente"
        onClose={() => setVenteASupprimer(null)}
        onConfirmer={() => supprimerVente(venteASupprimer!.id)}
      >
        <p>
          Supprimer cette vente de{" "}
          <strong>
            {formatMontant(
              detailVentes.find((d) => d.vente.id === venteASupprimer?.id)?.total ?? 0,
            )}
          </strong>{" "}
          ?
        </p>
        <p className="text-[var(--muted)]">
          Ses pièces et ses lots de stickers seront retirés des totaux du
          marché et reviendront dans le stock maison.
        </p>
      </ConfirmationSuppression>

      <FormulaireMarche
        open={edition}
        marche={marche}
        onClose={() => setEdition(false)}
        onEnregistre={async () => {
          setEdition(false);
          await rafraichir();
        }}
      />
    </div>
  );
}
