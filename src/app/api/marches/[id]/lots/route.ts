import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireFrais } from "@/lib/frais";
import {
  articlesExistent,
  colonnesStickers,
  lireStickers,
} from "@/lib/marche-serveur";
import { lireCorps } from "@/lib/stock-maison";

// Ajoute un lot de stickers depuis le tableau (prix du marché par défaut)
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const marcheId = Number((await params).id);
  const body = (await lireCorps(request)) ?? {};
  const marche = Number.isInteger(marcheId)
    ? await prisma.marche.findUnique({
        where: { id: marcheId },
        select: { prixLot: true },
      })
    : null;
  if (!marche)
    return NextResponse.json({ error: "Marché introuvable." }, { status: 404 });
  const prix = "prix" in body ? lireFrais(body.prix) : marche.prixLot;
  const stickers = "stickers" in body ? lireStickers(body.stickers) : [null, null, null];
  if (prix === null)
    return NextResponse.json(
      { error: "Le prix du lot doit être un montant positif." },
      { status: 400 },
    );
  if (!stickers)
    return NextResponse.json({ error: "Stickers du lot invalides." }, { status: 400 });
  if (!(await articlesExistent(stickers)))
    return NextResponse.json({ error: "Article introuvable." }, { status: 404 });
  const lot = await prisma.lotMarche.create({
    data: { marcheId, prix, ...colonnesStickers(stickers) },
  });
  return NextResponse.json(
    {
      id: lot.id,
      prix: lot.prix,
      stickers: [lot.sticker1Id, lot.sticker2Id, lot.sticker3Id],
      creeLe: lot.createdAt,
    },
    { status: 201 },
  );
}
