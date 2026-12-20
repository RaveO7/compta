"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

// Choix de dates de la vue d'ensemble : un bouton « Dates » qui ouvre deux
// champs ; la vue se met à jour dès qu'une date complète est choisie.
export default function ChoixDates({
  categorie,
  du,
  au,
  actif,
}: {
  categorie: string | null;
  du: string;
  au: string;
  actif: boolean;
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(actif);
  const [debut, setDebut] = useState(du);
  const [fin, setFin] = useState(au);

  const appliquer = (d: string, f: string) => {
    // Une saisie au clavier passe par des années incomplètes (0002…) : on
    // attend une date plausible avant de recharger.
    const complete = (v: string) => v === "" || /^(19|20)\d{2}-\d{2}-\d{2}$/.test(v);
    if (!complete(d) || !complete(f) || (!d && !f)) return;
    const q = new URLSearchParams({
      ...(categorie ? { categorie } : {}),
      periode: "perso",
      ...(d ? { du: d } : {}),
      ...(f ? { au: f } : {}),
    });
    router.push(`/?${q}`, { scroll: false });
  };

  if (!ouvert)
    return (
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className={`segment-item ${actif ? "segment-item-actif" : ""}`}
      >
        <IconeCalendrier />
        Dates…
      </button>
    );

  return (
    <div className={`segment-dates ${actif ? "segment-dates-actif" : ""}`}>
      <IconeCalendrier />
      <input
        type="date"
        aria-label="Du"
        value={debut}
        max={fin || undefined}
        onChange={(e) => {
          setDebut(e.target.value);
          appliquer(e.target.value, fin);
        }}
        className="segment-date"
      />
      <span className="text-[var(--muted)]">→</span>
      <input
        type="date"
        aria-label="Au"
        value={fin}
        min={debut || undefined}
        onChange={(e) => {
          setFin(e.target.value);
          appliquer(debut, e.target.value);
        }}
        className="segment-date"
      />
    </div>
  );
}

function IconeCalendrier() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}
