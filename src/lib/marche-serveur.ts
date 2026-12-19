import { lireFrais } from "@/lib/frais";
import { lireDate } from "@/lib/periode";

type ChampsMarche = {
  nom?: string;
  lieu?: string | null;
  notes?: string | null;
  dateDebut?: Date;
  dateFin?: Date | null;
  prixInscription?: number;
};

const texte = (v: unknown) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null;

// Valide les champs d'un marché. En modification (`partiel`), seuls les
// champs présents sont lus ; `actuel` donne les dates en base.
export function lireMarche(
  body: Record<string, unknown>,
  partiel: boolean,
  actuel?: { dateDebut: Date; dateFin: Date | null },
): ChampsMarche | { erreur: string } {
  const data: ChampsMarche = {};
  if (!partiel || "nom" in body) {
    const nom = texte(body.nom);
    if (!nom) return { erreur: "Le nom est requis." };
    data.nom = nom;
  }
  if ("lieu" in body) data.lieu = texte(body.lieu);
  if ("notes" in body) data.notes = texte(body.notes);
  if (!partiel || "prixInscription" in body) {
    const prix = lireFrais(body.prixInscription);
    if (prix === null)
      return { erreur: "Le prix d'inscription doit être un montant positif." };
    data.prixInscription = prix;
  }

  let dateDebut = actuel?.dateDebut ?? null;
  if (!partiel || "dateDebut" in body) {
    dateDebut = lireDate(body.dateDebut);
    if (!dateDebut) return { erreur: "Date du marché invalide." };
    data.dateDebut = dateDebut;
  }
  let dateFin = actuel?.dateFin ?? null;
  if ("dateFin" in body) {
    if (body.dateFin === "" || body.dateFin === null) dateFin = null;
    else {
      dateFin = lireDate(body.dateFin);
      if (!dateFin) return { erreur: "Date de fin invalide." };
    }
    data.dateFin = dateFin;
  }
  if (dateDebut && dateFin && dateFin < dateDebut)
    return { erreur: "La date de fin doit être après la date de début." };
  // Une fin égale au début : marché d'un jour
  if (dateDebut && dateFin && dateFin.getTime() === dateDebut.getTime())
    data.dateFin = null;
  return data;
}
