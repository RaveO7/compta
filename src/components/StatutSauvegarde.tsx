// Badge d'état de l'enregistrement automatique (suivi mensuel, marchés)
export type EtatSauvegarde = "enregistre" | "attente" | "enCours" | "erreur";

export default function StatutSauvegarde({
  etat,
  nbEnAttente,
  derniereSauvegarde,
}: {
  etat: EtatSauvegarde;
  nbEnAttente: number;
  derniereSauvegarde: Date | null;
}) {
  const pluriel = nbEnAttente > 1 ? "s" : "";
  const heure = derniereSauvegarde?.toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (etat === "enCours") {
    return (
      <span className="badge badge-muted inline-flex items-center gap-1.5">
        <span className="inline-block h-3 w-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
        Enregistrement…
      </span>
    );
  }
  if (etat === "erreur") {
    return (
      <span className="badge badge-danger">
        ✕ {nbEnAttente} modif. non enregistrée{pluriel}
      </span>
    );
  }
  if (etat === "attente") {
    return (
      <span className="badge badge-warning">
        ● {nbEnAttente} modif. en attente
      </span>
    );
  }
  return (
    <span className="badge badge-success">
      ✓ Tout est enregistré{heure ? ` (${heure})` : ""}
    </span>
  );
}
