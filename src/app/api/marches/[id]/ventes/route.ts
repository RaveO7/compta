import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireFrais } from "@/lib/frais";
import {
  articlesExistent,
  colonnesStickers,
  lireStickers,
} from "@/lib/marche-serveur";
import { lireCorps, lireEntier } from "@/lib/stock-maison";

type Params = { params: Promise<{ id: string }> };

const erreur = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });

async function marcheExiste(id: number) {
  return (
    Number.isInteger(id) &&
    !!(await prisma.marche.findUnique({ where: { id }, select: { id: true } }))
  );
}

// Tableau des ventes : fixe la quantité vendue et le prix d'un article
export async function PUT(request: Request, { params }: Params) {
  const marcheId = Number((await params).id);
  const body = await lireCorps(request);
  const articleId = lireEntier(body?.articleId);
  const quantite = lireEntier(body?.quantite);
  const prixUnitaire = lireFrais(body?.prixUnitaire);
  if (articleId === null || articleId <= 0) return erreur("Article invalide.");
  if (quantite === null || quantite < 0 || quantite > 100000)
    return erreur("La quantité doit être un nombre entier positif.");
  if (prixUnitaire === null) return erreur("Le prix doit être un montant positif.");
  if (!(await marcheExiste(marcheId))) return erreur("Marché introuvable.", 404);
  if (!(await articlesExistent([articleId])))
    return erreur("Article introuvable.", 404);

  const vente = await prisma.venteMarche.upsert({
    where: { marcheId_articleId: { marcheId, articleId } },
    create: { marcheId, articleId, quantite, prixUnitaire },
    update: { quantite, prixUnitaire },
  });
  return NextResponse.json(vente);
}

// Vente rapide : ajoute des pièces (quantités relatives, négatives pour
// annuler la dernière vente) et des lots de stickers, d'un seul coup.
// Body : { lignes: [{ articleId, quantite, prixUnitaire }],
//          lots: [{ prix, stickers: [id|null ×3] }], supprimerLots: [id] }
export async function POST(request: Request, { params }: Params) {
  const marcheId = Number((await params).id);
  const body = await lireCorps(request);
  if (!body) return erreur("Requête invalide.");
  const lignesBrutes = Array.isArray(body.lignes) ? body.lignes : [];
  const lotsBruts = Array.isArray(body.lots) ? body.lots : [];
  const aSupprimer = Array.isArray(body.supprimerLots) ? body.supprimerLots : [];
  if (lignesBrutes.length + lotsBruts.length + aSupprimer.length === 0)
    return erreur("Aucun article vendu.");
  if (lignesBrutes.length > 500 || lotsBruts.length > 100 || aSupprimer.length > 100)
    return erreur("Trop de lignes.");

  const lignes: { articleId: number; quantite: number; prixUnitaire: number }[] = [];
  for (const l of lignesBrutes) {
    const articleId = lireEntier(l?.articleId);
    const quantite = lireEntier(l?.quantite);
    const prixUnitaire = lireFrais(l?.prixUnitaire);
    if (articleId === null || articleId <= 0) return erreur("Article invalide.");
    if (quantite === null || quantite === 0 || Math.abs(quantite) > 10000)
      return erreur("La quantité doit être un nombre entier non nul.");
    if (prixUnitaire === null) return erreur("Le prix doit être un montant positif.");
    lignes.push({ articleId, quantite, prixUnitaire });
  }
  const lots: { prix: number; stickers: (number | null)[] }[] = [];
  for (const l of lotsBruts) {
    const prix = lireFrais(l?.prix);
    const stickers = lireStickers(l?.stickers);
    if (prix === null) return erreur("Le prix du lot doit être un montant positif.");
    if (!stickers) return erreur("Stickers du lot invalides.");
    lots.push({ prix, stickers });
  }
  const idsLots: number[] = [];
  for (const x of aSupprimer) {
    const id = lireEntier(x);
    if (id === null) return erreur("Lot invalide.");
    idsLots.push(id);
  }

  if (!(await marcheExiste(marcheId))) return erreur("Marché introuvable.", 404);
  if (
    !(await articlesExistent([
      ...lignes.map((l) => l.articleId),
      ...lots.flatMap((l) => l.stickers),
    ]))
  )
    return erreur("Article introuvable.", 404);

  const crees = await prisma.$transaction(async (tx) => {
    for (const l of lignes) {
      // Le prix saisi à la création ; ensuite, celui du tableau est conservé
      await tx.venteMarche.upsert({
        where: { marcheId_articleId: { marcheId, articleId: l.articleId } },
        create: {
          marcheId,
          articleId: l.articleId,
          quantite: Math.max(0, l.quantite),
          prixUnitaire: l.prixUnitaire,
        },
        update: { quantite: { increment: l.quantite } },
      });
    }
    if (lignes.some((l) => l.quantite < 0))
      await tx.venteMarche.updateMany({
        where: { marcheId, quantite: { lt: 0 } },
        data: { quantite: 0 },
      });
    if (idsLots.length)
      await tx.lotMarche.deleteMany({ where: { marcheId, id: { in: idsLots } } });
    const ids: number[] = [];
    for (const l of lots) {
      const lot = await tx.lotMarche.create({
        data: { marcheId, prix: l.prix, ...colonnesStickers(l.stickers) },
        select: { id: true },
      });
      ids.push(lot.id);
    }
    return ids;
  });
  return NextResponse.json({ ok: true, lots: crees }, { status: 201 });
}
