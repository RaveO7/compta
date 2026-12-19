// Marchés : un événement daté (un ou plusieurs jours) avec un prix
// d'inscription. Fonctions partagées par l'API et les pages.
import { aujourdhui, formatJour, jour, type Periode } from "@/lib/periode";

export type StatutMarche = "aVenir" | "enCours" | "termine";

// Sans date de fin, le marché dure un seul jour
export function dernierJour(p: Periode): string {
  return jour(p.dateFin ?? p.dateDebut);
}

export function statutMarche(
  p: Periode,
  reference = aujourdhui(),
): StatutMarche {
  if (jour(p.dateDebut) > reference) return "aVenir";
  if (dernierJour(p) < reference) return "termine";
  return "enCours";
}

// "Le 14 décembre 2026" ou "Du 13 au 14 décembre 2026"
export function libelleDates(p: Periode): string {
  const debut = jour(p.dateDebut);
  const fin = dernierJour(p);
  if (fin === debut) return `Le ${formatJour(debut)}`;
  return `Du ${formatJour(debut)} au ${formatJour(fin)}`;
}

export type LigneVente = {
  quantite: number;
  prixUnitaire: number;
  coutUnitaire: number; // coût de fabrication actuel de l'article
};

export type BilanMarche = {
  pieces: number;
  ca: number;
  materiel: number;
  inscription: number;
  benefice: number;
};

// Bénéfice = ventes − coût de fabrication des pièces vendues − inscription
export function bilanMarche(
  ventes: LigneVente[],
  prixInscription: number,
): BilanMarche {
  let pieces = 0;
  let ca = 0;
  let materiel = 0;
  for (const v of ventes) {
    pieces += v.quantite;
    ca += v.quantite * v.prixUnitaire;
    materiel += v.quantite * v.coutUnitaire;
  }
  return {
    pieces,
    ca,
    materiel,
    inscription: prixInscription,
    benefice: ca - materiel - prixInscription,
  };
}
