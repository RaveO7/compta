import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireMarche } from "@/lib/marche-serveur";
import { lireCorps } from "@/lib/stock-maison";

type Params = { params: Promise<{ id: string }> };

// Un marché, une ligne par article (comme le suivi mensuel : prix du marché
// s'il a déjà été saisi, sinon prix par défaut de l'article) et ses lots
export async function GET(_request: Request, { params }: Params) {
  const id = Number((await params).id);
  const marche = Number.isInteger(id)
    ? await prisma.marche.findUnique({
        where: { id },
        include: {
          ventes: true,
          lots: {
            orderBy: { id: "asc" },
            select: {
              id: true,
              prix: true,
              sticker1Id: true,
              sticker2Id: true,
              sticker3Id: true,
              createdAt: true,
            },
          },
          paniers: {
            orderBy: { id: "desc" },
            include: {
              lignes: { select: { articleId: true, quantite: true, prixUnitaire: true } },
              lots: { select: { id: true } },
            },
          },
        },
      })
    : null;
  if (!marche)
    return NextResponse.json({ error: "Marché introuvable." }, { status: 404 });

  const articles = await prisma.article.findMany({ orderBy: { nom: "asc" } });
  const parArticle = new Map(marche.ventes.map((v) => [v.articleId, v]));
  const { ventes: _ventes, lots, paniers, ...infos } = marche;
  void _ventes;
  return NextResponse.json({
    ...infos,
    lignes: articles.map((a) => {
      const v = parArticle.get(a.id);
      return {
        articleId: a.id,
        nom: a.nom,
        reference: a.reference,
        categorie: a.categorie,
        coutUnitaire: a.coutUnitaire,
        quantite: v?.quantite ?? 0,
        prixUnitaire: v ? v.prixUnitaire : a.prixDefaut,
        // Date de la première vente : ordre des lignes du tableau
        creeLe: v?.createdAt ?? null,
      };
    }),
    lots: lots.map((l) => ({
      id: l.id,
      prix: l.prix,
      stickers: [l.sticker1Id, l.sticker2Id, l.sticker3Id],
      creeLe: l.createdAt,
    })),
    // Ventes passées en caisse, de la plus récente à la plus ancienne
    paniers: paniers.map((p) => ({
      id: p.id,
      creeLe: p.createdAt,
      paiement: p.paiement,
      lignes: p.lignes,
      lots: p.lots.map((l) => l.id),
    })),
  });
}

export async function PATCH(request: Request, { params }: Params) {
  const id = Number((await params).id);
  const body = await lireCorps(request);
  if (!body)
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const actuel = Number.isInteger(id)
    ? await prisma.marche.findUnique({
        where: { id },
        select: { dateDebut: true, dateFin: true },
      })
    : null;
  if (!actuel)
    return NextResponse.json({ error: "Marché introuvable." }, { status: 404 });
  const data = lireMarche(body, true, actuel);
  if ("erreur" in data)
    return NextResponse.json({ error: data.erreur }, { status: 400 });
  const marche = await prisma.marche.update({ where: { id }, data });
  return NextResponse.json(marche);
}

export async function DELETE(_request: Request, { params }: Params) {
  const id = Number((await params).id);
  if (Number.isInteger(id)) await prisma.marche.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}
