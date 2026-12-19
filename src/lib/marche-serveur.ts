import { lireFrais } from "@/lib/frais";
import { lireDate } from "@/lib/periode";
import { prisma } from "@/lib/prisma";
import { TAILLE_LOT, bilanMarche } from "@/lib/marche";
import { lireEntier } from "@/lib/stock-maison";

type ChampsMarche = {
  nom?: string;
  lieu?: string | null;
  notes?: string | null;
  dateDebut?: Date;
  dateFin?: Date | null;
  prixInscription?: number;
  prixLot?: number;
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
  if ("prixLot" in body) {
    const prix = lireFrais(body.prixLot);
    if (prix === null)
      return { erreur: "Le prix du lot de stickers doit être un montant positif." };
    data.prixLot = prix;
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

// Stickers d'un lot : TAILLE_LOT identifiants d'article (null : pas choisi).
// Renvoie null si la liste est mal formée.
export function lireStickers(v: unknown): (number | null)[] | null {
  if (!Array.isArray(v) || v.length !== TAILLE_LOT) return null;
  const ids: (number | null)[] = [];
  for (const x of v) {
    if (x === null || x === "") {
      ids.push(null);
      continue;
    }
    const id = lireEntier(x);
    if (id === null || id <= 0) return null;
    ids.push(id);
  }
  return ids;
}

// Colonnes Prisma des stickers d'un lot
export function colonnesStickers(ids: (number | null)[]) {
  return { sticker1Id: ids[0], sticker2Id: ids[1], sticker3Id: ids[2] };
}

// Vrai si tous les articles existent
export async function articlesExistent(ids: (number | null)[]) {
  const uniques = [...new Set(ids.filter((x): x is number => x !== null))];
  if (uniques.length === 0) return true;
  const n = await prisma.article.count({ where: { id: { in: uniques } } });
  return n === uniques.length;
}

export const inclureLots = {
  orderBy: { id: "asc" as const },
  include: {
    sticker1: { select: { coutUnitaire: true } },
    sticker2: { select: { coutUnitaire: true } },
    sticker3: { select: { coutUnitaire: true } },
  },
};

type LotAvecStickers = {
  prix: number;
  sticker1: { coutUnitaire: number } | null;
  sticker2: { coutUnitaire: number } | null;
  sticker3: { coutUnitaire: number } | null;
};

export function coutsLot(l: LotAvecStickers) {
  return {
    prix: l.prix,
    couts: [l.sticker1, l.sticker2, l.sticker3].map((s) => s?.coutUnitaire ?? null),
  };
}

// Bilan d'un marché à partir de ses lignes de vente et de ses lots
export function bilanDe(
  m: { prixInscription: number },
  ventes: { quantite: number; prixUnitaire: number; article: { coutUnitaire: number } }[],
  lots: LotAvecStickers[],
) {
  return bilanMarche(
    ventes.map((v) => ({
      quantite: v.quantite,
      prixUnitaire: v.prixUnitaire,
      coutUnitaire: v.article.coutUnitaire,
    })),
    lots.map(coutsLot),
    m.prixInscription,
  );
}
