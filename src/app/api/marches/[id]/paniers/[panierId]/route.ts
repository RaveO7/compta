import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireCorps } from "@/lib/stock-maison";

type Params = { params: Promise<{ id: string; panierId: string }> };

// Change le moyen de paiement d'une vente passée en caisse
export async function PATCH(request: Request, { params }: Params) {
  const p = await params;
  const marcheId = Number(p.id);
  const id = Number(p.panierId);
  const body = await lireCorps(request);
  const paiement = body?.paiement;
  if (!Number.isInteger(marcheId) || !Number.isInteger(id))
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  if (paiement !== "especes" && paiement !== "carte")
    return NextResponse.json(
      { error: "Choisissez le paiement : espèces ou carte." },
      { status: 400 },
    );
  const { count } = await prisma.panierMarche.updateMany({
    where: { id, marcheId },
    data: { paiement },
  });
  if (!count)
    return NextResponse.json({ error: "Vente introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true, paiement });
}

// Supprime une vente passée en caisse : ses pièces sont retirées des totaux
// du marché (sans descendre sous 0) et ses lots de stickers supprimés.
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; panierId: string }> },
) {
  const p = await params;
  const marcheId = Number(p.id);
  const id = Number(p.panierId);
  if (!Number.isInteger(marcheId) || !Number.isInteger(id))
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const trouve = await prisma.$transaction(async (tx) => {
    const panier = await tx.panierMarche.findFirst({
      where: { id, marcheId },
      include: { lignes: true },
    });
    if (!panier) return false;
    for (const l of panier.lignes)
      await tx.venteMarche.updateMany({
        where: { marcheId, articleId: l.articleId },
        data: { quantite: { decrement: l.quantite } },
      });
    await tx.venteMarche.updateMany({
      where: { marcheId, quantite: { lt: 0 } },
      data: { quantite: 0 },
    });
    await tx.lotMarche.deleteMany({ where: { panierId: id } });
    await tx.panierMarche.delete({ where: { id } });
    return true;
  });
  if (!trouve)
    return NextResponse.json({ error: "Vente introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
