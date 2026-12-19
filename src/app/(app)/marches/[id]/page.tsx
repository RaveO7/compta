"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import FormulaireMarche, {
  BadgeStatut,
  type Marche,
} from "@/components/FormulaireMarche";
import { correspond, formatMontant, formatNombre } from "@/lib/format";
import { bilanMarche, libelleDates } from "@/lib/marche";

type Article = {
  id: number;
  nom: string;
  reference: string | null;
  categorie: string | null;
  prixDefaut: number;
  coutUnitaire: number;
};

type Vente = {
  id: number;
  articleId: number;
  quantite: number;
  prixUnitaire: number;
  createdAt: string;
  article: { nom: string; reference: string | null; coutUnitaire: number };
};

type MarcheDetail = Marche & { ventes: Vente[] };

// Ligne de la vente en cours (prix saisi en texte pour l'édition)
type LignePanier = { articleId: number; quantite: number; prix: string };

const SANS_CATEGORIE = "__aucune__";

function lirePrix(p: string): number {
  const n = Number(p.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

function heure(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Tuile({
  titre,
  valeur,
  classe = "",
}: {
  titre: string;
  valeur: string;
  classe?: string;
}) {
  return (
    <div className="card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {titre}
      </p>
      <p className={`text-2xl font-bold tabular-nums mt-1 ${classe}`}>{valeur}</p>
    </div>
  );
}

export default function MarchePage() {
  const { id } = useParams<{ id: string }>();
  const [marche, setMarche] = useState<MarcheDetail | null>(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [articles, setArticles] = useState<Article[]>([]);
  const [recherche, setRecherche] = useState("");
  const [categorie, setCategorie] = useState<string | null>(null);
  const [panier, setPanier] = useState<LignePanier[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [edition, setEdition] = useState(false);

  // null : marché introuvable ; lève une erreur si le serveur ne répond pas
  async function recuperer(): Promise<MarcheDetail | null> {
    const r = await fetch(`/api/marches/${id}`);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Erreur ${r.status}`);
    return r.json();
  }

  function afficher(m: MarcheDetail | null) {
    if (m) setMarche(m);
    else setIntrouvable(true);
  }

  // Marché et articles ; lève une erreur si l'un des deux ne charge pas
  function recupererTout() {
    return Promise.all([
      recuperer(),
      fetch("/api/articles").then((r) => {
        if (!r.ok) throw new Error(`Erreur ${r.status}`);
        return r.json() as Promise<Article[]>;
      }),
    ]);
  }

  function afficherTout([m, a]: [MarcheDetail | null, Article[]]) {
    setArticles(a);
    afficher(m);
    setErreurChargement(false);
  }

  function chargerTout() {
    recupererTout().then(afficherTout, () => setErreurChargement(true));
  }

  // Après une saisie : en cas d'échec, l'ancien bilan reste affiché
  async function rafraichir() {
    try {
      afficher(await recuperer());
    } catch {
      setErreur("Vente enregistrée, mais le bilan n'a pas pu être actualisé : rechargez la page.");
    }
  }

  useEffect(() => {
    recupererTout().then(afficherTout, () => setErreurChargement(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const parId = useMemo(
    () => new Map(articles.map((a) => [a.id, a])),
    [articles],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    let sans = false;
    for (const a of articles) {
      if (a.categorie) set.add(a.categorie);
      else sans = true;
    }
    const liste = [...set].sort((a, b) => a.localeCompare(b, "fr"));
    return sans && liste.length > 0 ? [...liste, SANS_CATEGORIE] : liste;
  }, [articles]);

  const visibles = articles.filter(
    (a) =>
      (categorie === null ||
        (categorie === SANS_CATEGORIE ? !a.categorie : a.categorie === categorie)) &&
      correspond(recherche, [a.nom, a.reference, a.categorie]),
  );

  // Pièces vendues par article sur ce marché
  const venduPar = useMemo(() => {
    const m = new Map<number, { quantite: number; ca: number }>();
    for (const v of marche?.ventes ?? []) {
      const l = m.get(v.articleId) ?? { quantite: 0, ca: 0 };
      l.quantite += v.quantite;
      l.ca += v.quantite * v.prixUnitaire;
      m.set(v.articleId, l);
    }
    return m;
  }, [marche]);

  // Ventes regroupées par saisie (mêmes horodatages)
  const saisies = useMemo(() => {
    const groupes: { date: string; ventes: Vente[] }[] = [];
    for (const v of marche?.ventes ?? []) {
      const dernier = groupes[groupes.length - 1];
      if (dernier && dernier.date === v.createdAt) dernier.ventes.push(v);
      else groupes.push({ date: v.createdAt, ventes: [v] });
    }
    return groupes;
  }, [marche]);

  function ajouter(a: Article) {
    setMessage(null);
    setPanier((p) => {
      const existe = p.find((l) => l.articleId === a.id);
      if (existe)
        return p.map((l) =>
          l.articleId === a.id ? { ...l, quantite: l.quantite + 1 } : l,
        );
      return [...p, { articleId: a.id, quantite: 1, prix: String(a.prixDefaut || 0) }];
    });
  }

  function modifier(articleId: number, champ: Partial<LignePanier>) {
    setPanier((p) =>
      p
        .map((l) => (l.articleId === articleId ? { ...l, ...champ } : l))
        .filter((l) => l.quantite > 0),
    );
  }

  const totalPanier = panier.reduce(
    (s, l) => s + l.quantite * (lirePrix(l.prix) || 0),
    0,
  );
  const panierValide =
    panier.length > 0 && panier.every((l) => !Number.isNaN(lirePrix(l.prix)));

  async function valider() {
    if (!panierValide) return;
    setEnvoi(true);
    setErreur(null);
    const res = await fetch(`/api/marches/${id}/ventes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lignes: panier.map((l) => ({
          articleId: l.articleId,
          quantite: l.quantite,
          prixUnitaire: lirePrix(l.prix),
        })),
      }),
    }).catch(() => null);
    setEnvoi(false);
    if (!res) {
      setErreur("Pas de connexion : la vente n'est pas enregistrée. Réessayez.");
      return;
    }
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setErreur(data?.error ?? "Erreur lors de l'enregistrement de la vente.");
      return;
    }
    setMessage(`Vente de ${formatMontant(totalPanier)} enregistrée.`);
    setPanier([]);
    await rafraichir();
  }

  async function annuler(v: Vente) {
    if (
      !confirm(
        `Annuler la vente de ${v.quantite} × ${v.article.nom} (${formatMontant(v.quantite * v.prixUnitaire)}) ?`,
      )
    )
      return;
    const res = await fetch(`/api/marches/${id}/ventes/${v.id}`, {
      method: "DELETE",
    }).catch(() => null);
    if (!res?.ok) {
      alert("La vente n'a pas pu être annulée. Réessayez.");
      return;
    }
    await rafraichir();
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
            chargerTout();
          }}
        >
          Réessayer
        </button>
      </div>
    );
  if (!marche) return <p className="text-[var(--muted)]">Chargement…</p>;

  const bilan = bilanMarche(
    marche.ventes.map((v) => ({
      quantite: v.quantite,
      prixUnitaire: v.prixUnitaire,
      coutUnitaire: v.article.coutUnitaire,
    })),
    marche.prixInscription,
  );

  const recap = [...venduPar.entries()]
    .map(([articleId, l]) => ({
      articleId,
      nom:
        parId.get(articleId)?.nom ??
        marche.ventes.find((v) => v.articleId === articleId)!.article.nom,
      ...l,
    }))
    .sort((a, b) => b.quantite - a.quantite || a.nom.localeCompare(b.nom, "fr"));

  return (
    <div className="pb-40 lg:pb-0">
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

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-6">
        <Tuile
          titre="Ventes"
          valeur={formatMontant(bilan.ca)}
          classe="text-[var(--primary)]"
        />
        <Tuile titre="Pièces vendues" valeur={formatNombre(bilan.pieces)} />
        <Tuile
          titre="Inscription + fabrication"
          valeur={`− ${formatMontant(bilan.inscription + bilan.materiel)}`}
        />
        <Tuile
          titre="Bénéfice"
          valeur={formatMontant(bilan.benefice)}
          classe={bilan.benefice < 0 ? "text-[var(--danger)]" : "text-[var(--success)]"}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem] items-start">
        {/* Choix des articles : un appui = une pièce de plus dans la vente */}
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
          {articles.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              Aucun article. Ajoutez-en depuis la page{" "}
              <Link href="/articles" className="underline">
                Articles
              </Link>
              .
            </p>
          ) : visibles.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              Aucun article ne correspond.
            </p>
          ) : (
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
              {visibles.map((a) => {
                const dansPanier = panier.find((l) => l.articleId === a.id);
                const vendu = venduPar.get(a.id)?.quantite ?? 0;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => ajouter(a)}
                    className={`card relative p-3 text-left flex flex-col gap-1 min-h-20 transition-colors hover:border-[var(--primary)] active:scale-[0.98] ${dansPanier ? "border-[var(--primary)] bg-[var(--primary-soft)]" : ""}`}
                  >
                    <span className="font-medium text-sm leading-tight line-clamp-2 pr-6">
                      {a.nom}
                    </span>
                    <span className="text-sm tabular-nums text-[var(--muted)] mt-auto">
                      {formatMontant(a.prixDefaut)}
                      {vendu > 0 && ` · ${vendu} vendu${vendu > 1 ? "s" : ""}`}
                    </span>
                    {dansPanier && (
                      <span className="absolute top-2 right-2 flex h-6 min-w-6 px-1 items-center justify-center rounded-full bg-[var(--primary)] text-white text-xs font-bold">
                        {dansPanier.quantite}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Vente en cours : fixée en bas de l'écran sur mobile */}
        <aside className="card p-4 flex flex-col gap-3 fixed bottom-0 inset-x-0 z-30 rounded-b-none max-h-[60vh] overflow-y-auto shadow-lg lg:static lg:rounded-2xl lg:shadow-none lg:max-h-none lg:sticky lg:top-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Vente en cours</h2>
            {panier.length > 0 && (
              <button
                className="text-sm text-[var(--muted)] hover:underline"
                onClick={() => setPanier([])}
              >
                Vider
              </button>
            )}
          </div>
          {panier.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              {message ?? "Touchez un article pour l'ajouter à la vente."}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {panier.map((l) => {
                const a = parId.get(l.articleId);
                return (
                  <li key={l.articleId} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 min-w-0 truncate">{a?.nom}</span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-label={`Une pièce de moins : ${a?.nom}`}
                      onClick={() => modifier(l.articleId, { quantite: l.quantite - 1 })}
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
                      onClick={() => modifier(l.articleId, { quantite: l.quantite + 1 })}
                    >
                      +
                    </button>
                    <input
                      style={{ width: "5rem" }}
                      className="input text-right tabular-nums"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={l.prix}
                      onChange={(e) => modifier(l.articleId, { prix: e.target.value })}
                      aria-label={`Prix unitaire de ${a?.nom} (€)`}
                    />
                    <span className="text-[var(--muted)]">€</span>
                  </li>
                );
              })}
            </ul>
          )}
          {erreur && (
            <p className="text-sm text-[var(--danger)]" role="alert">
              {erreur}
            </p>
          )}
          <button
            className="btn btn-primary w-full"
            disabled={!panierValide || envoi}
            onClick={valider}
          >
            {envoi
              ? "Enregistrement…"
              : panier.length > 0
                ? `Valider la vente · ${formatMontant(totalPanier)}`
                : "Valider la vente"}
          </button>
        </aside>
      </div>

      {recap.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold mb-3">Vendu par article</h2>
          <div className="card table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Article</th>
                  <th className="text-center">Pièces</th>
                  <th className="text-right">Ventes</th>
                </tr>
              </thead>
              <tbody>
                {recap.map((r) => (
                  <tr key={r.articleId}>
                    <td className="font-medium">{r.nom}</td>
                    <td className="text-center tabular-nums">{formatNombre(r.quantite)}</td>
                    <td className="text-right tabular-nums">{formatMontant(r.ca)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold bg-[var(--surface-2)]">
                  <td className="px-4 py-3">Total</td>
                  <td className="text-center tabular-nums">{formatNombre(bilan.pieces)}</td>
                  <td className="text-right tabular-nums">{formatMontant(bilan.ca)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-[var(--muted)] mt-3">
            Bénéfice = ventes ({formatMontant(bilan.ca)}) − coût de fabrication
            des pièces vendues ({formatMontant(bilan.materiel)}) − inscription (
            {formatMontant(bilan.inscription)}). Les pièces vendues sont
            déduites du stock maison.
          </p>
        </section>
      )}

      {saisies.length > 0 && (
        <section className="mt-8">
          <h2 className="font-semibold mb-3">Historique des ventes</h2>
          <div className="flex flex-col gap-2">
            {saisies.map((s) => (
              <div key={s.date} className="card p-3 text-sm">
                <p className="text-xs text-[var(--muted)] mb-1">
                  {heure(s.date)} ·{" "}
                  {formatMontant(
                    s.ventes.reduce((t, v) => t + v.quantite * v.prixUnitaire, 0),
                  )}
                </p>
                <ul className="flex flex-col gap-1">
                  {s.ventes.map((v) => (
                    <li key={v.id} className="flex items-center gap-2">
                      <span className="flex-1 min-w-0 truncate">
                        {v.quantite} × {v.article.nom}
                      </span>
                      <span className="tabular-nums">
                        {formatMontant(v.quantite * v.prixUnitaire)}
                      </span>
                      <button
                        className="btn btn-ghost btn-sm"
                        aria-label={`Annuler la vente de ${v.article.nom}`}
                        title="Annuler cette vente"
                        onClick={() => annuler(v)}
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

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
