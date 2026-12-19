"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import EmptyState from "@/components/EmptyState";
import ConfirmationSuppression from "@/components/ConfirmationSuppression";
import FormulaireMarche, {
  BadgeStatut,
  type Marche,
} from "@/components/FormulaireMarche";
import { formatMontant, formatNombre } from "@/lib/format";
import { libelleDates, statutMarche, type BilanMarche } from "@/lib/marche";

type MarcheBilan = Marche & { bilan: BilanMarche };

export default function MarchesPage() {
  const [marches, setMarches] = useState<MarcheBilan[]>([]);
  const [chargement, setChargement] = useState(true);
  const [open, setOpen] = useState(false);
  const [edition, setEdition] = useState<Marche | null>(null);
  const [aSupprimer, setASupprimer] = useState<MarcheBilan | null>(null);

  function recuperer(): Promise<MarcheBilan[]> {
    return fetch("/api/marches").then((r) => r.json());
  }

  useEffect(() => {
    recuperer().then((m) => {
      setMarches(m);
      setChargement(false);
    });
  }, []);

  function ouvrirAjout() {
    setEdition(null);
    setOpen(true);
  }

  async function supprimer(m: Marche): Promise<boolean> {
    const res = await fetch(`/api/marches/${m.id}`, { method: "DELETE" });
    if (!res.ok) return false;
    setMarches(await recuperer());
    return true;
  }

  const total = marches.reduce(
    (s, m) => ({ ca: s.ca + m.bilan.ca, benefice: s.benefice + m.bilan.benefice }),
    { ca: 0, benefice: 0 },
  );

  return (
    <div>
      <PageHeader
        titre="Marchés"
        sousTitre="Créez vos marchés et saisissez vos ventes en direct."
        action={
          <button className="btn btn-primary" onClick={ouvrirAjout}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            Nouveau marché
          </button>
        }
      />

      {chargement ? (
        <p className="text-[var(--muted)]">Chargement…</p>
      ) : marches.length === 0 ? (
        <EmptyState
          titre="Aucun marché"
          description="Ajoutez votre premier marché pour suivre vos ventes sur place."
          action={
            <button className="btn btn-primary" onClick={ouvrirAjout}>
              Ajouter un marché
            </button>
          }
        />
      ) : (
        <>
          <p className="text-sm text-[var(--muted)] mb-4">
            {marches.length} marché{marches.length > 1 ? "s" : ""} · ventes{" "}
            <span className="font-semibold text-[var(--foreground)]">
              {formatMontant(total.ca)}
            </span>{" "}
            · bénéfice{" "}
            <span
              className={`font-semibold ${total.benefice < 0 ? "text-[var(--danger)]" : "text-[var(--foreground)]"}`}
            >
              {formatMontant(total.benefice)}
            </span>
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {marches.map((m) => (
              <div
                key={m.id}
                className={`card relative p-5 flex flex-col gap-3 cursor-pointer transition-colors hover:border-[var(--primary)] ${statutMarche(m) === "termine" ? "opacity-80" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/marches/${m.id}`}
                      className="font-semibold truncate block hover:underline after:absolute after:inset-0 after:rounded-[inherit]"
                    >
                      {m.nom}
                    </Link>
                    <p className="text-sm text-[var(--muted)]">{libelleDates(m)}</p>
                    {m.lieu && (
                      <p className="text-sm text-[var(--muted)] truncate">{m.lieu}</p>
                    )}
                  </div>
                  <BadgeStatut marche={m} />
                </div>

                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-[var(--muted)]">Inscription</dt>
                  <dd className="text-right tabular-nums">
                    {formatMontant(m.prixInscription)}
                  </dd>
                  <dt className="text-[var(--muted)]">Ventes</dt>
                  <dd className="text-right tabular-nums">
                    {formatMontant(m.bilan.ca)}{" "}
                    <span className="text-[var(--muted)]">
                      ({formatNombre(m.bilan.pieces)} pièce{m.bilan.pieces > 1 ? "s" : ""})
                    </span>
                  </dd>
                  <dt className="font-semibold">Bénéfice</dt>
                  <dd
                    className={`text-right tabular-nums font-semibold ${m.bilan.benefice < 0 ? "text-[var(--danger)]" : "text-[var(--success)]"}`}
                  >
                    {formatMontant(m.bilan.benefice)}
                  </dd>
                </dl>

                <div className="relative z-10 flex gap-2 mt-auto pt-2">
                  <Link
                    href={`/marches/${m.id}`}
                    className="btn btn-primary btn-sm flex-1"
                  >
                    Saisir les ventes
                  </Link>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setEdition(m);
                      setOpen(true);
                    }}
                  >
                    Modifier
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => setASupprimer(m)}
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <ConfirmationSuppression
        open={aSupprimer !== null}
        titre="Supprimer le marché"
        onClose={() => setASupprimer(null)}
        onConfirmer={() => supprimer(aSupprimer!)}
      >
        <p>
          Supprimer le marché <strong>« {aSupprimer?.nom} »</strong> ?
        </p>
        {aSupprimer && aSupprimer.bilan.pieces > 0 && (
          <p className="text-[var(--muted)]">
            Ses {formatNombre(aSupprimer.bilan.pieces)} pièces vendues (
            {formatMontant(aSupprimer.bilan.ca)}) seront définitivement
            supprimées et reviendront dans le stock maison.
          </p>
        )}
        <p className="text-[var(--muted)]">Cette action est irréversible.</p>
      </ConfirmationSuppression>

      <FormulaireMarche
        open={open}
        marche={edition}
        onClose={() => setOpen(false)}
        onEnregistre={async () => {
          setOpen(false);
          setMarches(await recuperer());
        }}
      />
    </div>
  );
}
