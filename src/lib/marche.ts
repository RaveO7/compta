// Marchés : un événement daté (un ou plusieurs jours) avec un prix
// d'inscription. Fonctions partagées par l'API et les pages.
import { normaliser } from "@/lib/format";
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

// Nombre de stickers d'un lot (ex. 7 € les 3)
export const TAILLE_LOT = 3;

// Article proposé dans les menus des lots : catégorie « Stickers »
export function estSticker(categorie: string | null): boolean {
  return !!categorie && normaliser(categorie).includes("sticker");
}

// Pack de stickers (« Pack Stickers Chat ») : vendu tel quel, pas dans un lot
export function estPack(nom: string): boolean {
  return /\bpack\b/.test(normaliser(nom));
}

// Caisse : les stickers à l'unité sont regroupés par lots de TAILLE_LOT
// (7 stickers : 2 lots de 3 + 1 à l'unité), dans l'ordre de la vente
export function regrouperStickers(
  pieces: { articleId: number; quantite: number }[],
  enLot: Set<number>,
): { pieces: { articleId: number; quantite: number }[]; lots: number[][] } {
  const unites = pieces.flatMap((l) =>
    enLot.has(l.articleId) ? Array<number>(l.quantite).fill(l.articleId) : [],
  );
  const nbLots = Math.floor(unites.length / TAILLE_LOT);
  if (nbLots === 0) return { pieces, lots: [] };
  const lots: number[][] = [];
  const pris = new Map<number, number>();
  for (let i = 0; i < nbLots; i++) {
    const lot = unites.slice(i * TAILLE_LOT, (i + 1) * TAILLE_LOT);
    for (const s of lot) pris.set(s, (pris.get(s) ?? 0) + 1);
    lots.push(lot);
  }
  return {
    pieces: pieces
      .map((l) => ({ ...l, quantite: l.quantite - (pris.get(l.articleId) ?? 0) }))
      .filter((l) => l.quantite > 0),
    lots,
  };
}

export type LigneVente = {
  quantite: number;
  prixUnitaire: number;
  coutUnitaire: number; // coût de fabrication actuel de l'article
};

// Lot : son prix et le coût de fabrication de chaque sticker choisi
// (null : sticker pas encore choisi)
export type LotVente = { prix: number; couts: (number | null)[] };

export type BilanMarche = {
  pieces: number;
  ca: number;
  materiel: number;
  inscription: number;
  caCarte: number;
  fraisCarte: number;
  benefice: number;
};

// Frais de carte par défaut d'un marché (% des ventes payées par carte)
export const FRAIS_CARTE_DEFAUT = 1.7;

// Montant des frais de carte : taux (%) appliqué aux ventes payées par carte
export function montantFraisCarte(caCarte: number, taux: number): number {
  return (caCarte * taux) / 100;
}

// Total encaissé d'une vente en caisse : articles à l'unité + lots
export function totalPanier(
  lignes: { quantite: number; prixUnitaire: number }[],
  prixLots: number[],
): number {
  return (
    lignes.reduce((t, l) => t + l.quantite * l.prixUnitaire, 0) +
    prixLots.reduce((t, p) => t + p, 0)
  );
}

// Bénéfice = ventes (articles + lots) − coût de fabrication des pièces
// vendues − inscription − frais de carte (taux × ventes payées par carte)
export function bilanMarche(
  ventes: LigneVente[],
  lots: LotVente[],
  prixInscription: number,
  carte: { ca: number; taux: number } = { ca: 0, taux: 0 },
): BilanMarche {
  let pieces = 0;
  let ca = 0;
  let materiel = 0;
  for (const v of ventes) {
    pieces += v.quantite;
    ca += v.quantite * v.prixUnitaire;
    materiel += v.quantite * v.coutUnitaire;
  }
  for (const l of lots) {
    ca += l.prix;
    for (const c of l.couts) {
      if (c === null) continue;
      pieces += 1;
      materiel += c;
    }
  }
  const fraisCarte = montantFraisCarte(carte.ca, carte.taux);
  return {
    pieces,
    ca,
    materiel,
    inscription: prixInscription,
    caCarte: carte.ca,
    fraisCarte,
    benefice: ca - materiel - prixInscription - fraisCarte,
  };
}
