import { prisma } from "@/lib/prisma";

// Types de mouvements saisis à la main. Les envois en boutique viennent du
// suivi mensuel (Entree.envoye) et ne sont pas dupliqués ici.
export const TYPES_SAISIE = ["fabrication", "sortie"] as const;
export type TypeSaisie = (typeof TYPES_SAISIE)[number];

export type StockArticle = {
  fabrique: number; // pièces fabriquées / achetées
  sorties: number; // sorties hors boutique (vente directe, don, casse…), en positif
  inventaire: number; // corrections d'inventaire cumulées (signées)
  marche: number; // vendu sur les marchés, lots compris (pris dans le stock à la maison)
  envoye: number; // total envoyé en boutique
  vendu: number; // total vendu en boutique
  maison: number; // reste à la maison
  enBoutique: number; // reste en boutique (envoyé − vendu)
};

// Entier saisi (nombre, ou texte non vide), null sinon. Number() seul lirait
// "" et null comme 0, et true comme 1.
export function lireEntier(valeur: unknown): number | null {
  if (typeof valeur === "string" ? valeur.trim() === "" : typeof valeur !== "number")
    return null;
  const n = Number(valeur);
  return Number.isInteger(n) ? n : null;
}

// Corps JSON d'une requête, null s'il est absent ou mal formé
export async function lireCorps(
  request: Request,
): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

function vide(): StockArticle {
  return {
    fabrique: 0,
    sorties: 0,
    inventaire: 0,
    marche: 0,
    envoye: 0,
    vendu: 0,
    maison: 0,
    enBoutique: 0,
  };
}

// Stock de chaque article (à la maison et en boutique). Un article absent de
// la Map n'a aucun mouvement : tout est à 0.
export async function stockParArticle(
  articleIds?: number[],
): Promise<Map<number, StockArticle>> {
  const filtre = articleIds ? { articleId: { in: articleIds } } : undefined;
  const [mouvements, entrees, ventesMarche, ...lots] = await Promise.all([
    prisma.mouvementMaison.groupBy({
      by: ["articleId", "type"],
      where: filtre,
      _sum: { quantite: true },
    }),
    prisma.entree.groupBy({
      by: ["articleId"],
      where: filtre,
      _sum: { envoye: true, vendu: true },
    }),
    prisma.venteMarche.groupBy({
      by: ["articleId"],
      where: filtre,
      _sum: { quantite: true },
    }),
    // Stickers vendus en lot sur les marchés, colonne par colonne
    ...(["sticker1Id", "sticker2Id", "sticker3Id"] as const).map((col) =>
      prisma.lotMarche
        .groupBy({
          by: [col],
          where: articleIds
            ? { [col]: { in: articleIds } }
            : { [col]: { not: null } },
          _count: { _all: true },
        })
        .then((r) =>
          r.map((g) => ({ articleId: g[col], n: g._count._all })),
        ),
    ),
  ]);

  const map = new Map<number, StockArticle>();
  const ligne = (id: number) => {
    let l = map.get(id);
    if (!l) {
      l = vide();
      map.set(id, l);
    }
    return l;
  };

  for (const m of mouvements) {
    const q = m._sum.quantite ?? 0;
    const l = ligne(m.articleId);
    if (m.type === "fabrication") l.fabrique += q;
    else if (m.type === "sortie") l.sorties -= q; // stockées en négatif
    else l.inventaire += q;
  }
  for (const e of entrees) {
    const l = ligne(e.articleId);
    l.envoye = e._sum.envoye ?? 0;
    l.vendu = e._sum.vendu ?? 0;
  }
  for (const v of ventesMarche) {
    ligne(v.articleId).marche = v._sum.quantite ?? 0;
  }
  for (const g of lots.flat()) {
    if (g.articleId !== null) ligne(g.articleId).marche += g.n;
  }
  for (const l of map.values()) {
    l.maison = l.fabrique - l.sorties - l.marche + l.inventaire - l.envoye;
    l.enBoutique = l.envoye - l.vendu;
  }
  return map;
}

export function stockDe(
  map: Map<number, StockArticle>,
  articleId: number,
): StockArticle {
  return map.get(articleId) ?? vide();
}
