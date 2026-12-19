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

// Vente passée en caisse : un panier (pièces à l'unité et lots de
// stickers) ajouté aux totaux du marché.
// Body : { lignes: [{ articleId, quantite, prixUnitaire }],
//          lots: [{ prix, stickers: [id|null ×3] }],
//          paiement: "especes" | "carte" }
export async function POST(request: Request, { params }: Params) {
  const marcheId = Number((await params).id);
  const body = await lireCorps(request);
  if (!body) return erreur("Requête invalide.");
  const lignesBrutes = Array.isArray(body.lignes) ? body.lignes : [];
  const lotsBruts = Array.isArray(body.lots) ? body.lots : [];
  if (lignesBrutes.length + lotsBruts.length === 0) return erreur("Aucun article vendu.");
  if (lignesBrutes.length > 500 || lotsBruts.length > 100) return erreur("Trop de lignes.");
  const paiement = body.paiement;
  if (paiement !== "especes" && paiement !== "carte")
    return erreur("Choisissez le paiement : espèces ou carte.");

  const lignes: { articleId: number; quantite: number; prixUnitaire: number }[] = [];
  for (const l of lignesBrutes) {
    const articleId = lireEntier(l?.articleId);
    const quantite = lireEntier(l?.quantite);
    const prixUnitaire = lireFrais(l?.prixUnitaire);
    if (articleId === null || articleId <= 0) return erreur("Article invalide.");
    if (quantite === null || quantite < 1 || quantite > 10000)
      return erreur("La quantité doit être un nombre entier positif.");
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

  if (!(await marcheExiste(marcheId))) return erreur("Marché introuvable.", 404);
  if (
    !(await articlesExistent([
      ...lignes.map((l) => l.articleId),
      ...lots.flatMap((l) => l.stickers),
    ]))
  )
    return erreur("Article introuvable.", 404);

  const panier = await prisma.$transaction(async (tx) => {
    const panier = await tx.panierMarche.create({
      data: { marcheId, paiement, lignes: { create: lignes } },
      select: { id: true },
    });
    for (const l of lignes) {
      // Le prix saisi à la création ; ensuite, celui du tableau est conservé
      await tx.venteMarche.upsert({
        where: { marcheId_articleId: { marcheId, articleId: l.articleId } },
        create: { marcheId, ...l },
        update: { quantite: { increment: l.quantite } },
      });
    }
    for (const l of lots)
      await tx.lotMarche.create({
        data: { marcheId, panierId: panier.id, prix: l.prix, ...colonnesStickers(l.stickers) },
      });
    return panier;
  });
  return NextResponse.json({ ok: true, panierId: panier.id }, { status: 201 });
}
