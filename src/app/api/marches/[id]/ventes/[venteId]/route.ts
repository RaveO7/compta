import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Annule une ligne de vente saisie par erreur
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; venteId: string }> },
) {
  const p = await params;
  const id = Number(p.venteId);
  const marcheId = Number(p.id);
  if (Number.isInteger(id) && Number.isInteger(marcheId))
    await prisma.venteMarche.deleteMany({ where: { id, marcheId } });
  return NextResponse.json({ ok: true });
}
