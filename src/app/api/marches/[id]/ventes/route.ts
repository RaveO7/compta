import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireFrais } from "@/lib/frais";
import { lireCorps, lireEntier } from "@/lib/stock-maison";

// Enregistre une vente sur le marché : une ou plusieurs lignes
// { articleId, quantite, prixUnitaire }.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const marcheId = Number((await params).id);
  const body = await lireCorps(request);
  const lignes = body?.lignes;
  if (!Array.isArray(lignes) || lignes.length === 0 || lignes.length > 200)
    return NextResponse.json({ error: "Aucun article vendu." }, { status: 400 });

  const data: { marcheId: number; articleId: number; quantite: number; prixUnitaire: number }[] = [];
  for (const l of lignes) {
    const articleId = lireEntier(l?.articleId);
    const quantite = lireEntier(l?.quantite);
    const prixUnitaire = lireFrais(l?.prixUnitaire);
    if (articleId === null || articleId <= 0)
      return NextResponse.json({ error: "Article invalide." }, { status: 400 });
    if (quantite === null || quantite < 1 || quantite > 10000)
      return NextResponse.json(
        { error: "La quantité doit être un nombre entier positif." },
        { status: 400 },
      );
    if (prixUnitaire === null)
      return NextResponse.json(
        { error: "Le prix doit être un montant positif." },
        { status: 400 },
      );
    data.push({ marcheId, articleId, quantite, prixUnitaire });
  }

  const ids = [...new Set(data.map((d) => d.articleId))];
  const [marche, articles] = await Promise.all([
    Number.isInteger(marcheId)
      ? prisma.marche.findUnique({ where: { id: marcheId }, select: { id: true } })
      : null,
    prisma.article.count({ where: { id: { in: ids } } }),
  ]);
  if (!marche)
    return NextResponse.json({ error: "Marché introuvable." }, { status: 404 });
  if (articles !== ids.length)
    return NextResponse.json({ error: "Article introuvable." }, { status: 404 });

  await prisma.venteMarche.createMany({ data });
  return NextResponse.json({ ok: true, lignes: data.length }, { status: 201 });
}
