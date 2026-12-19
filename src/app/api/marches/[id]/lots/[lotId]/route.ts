import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireFrais } from "@/lib/frais";
import {
  articlesExistent,
  colonnesStickers,
  lireStickers,
} from "@/lib/marche-serveur";
import { lireCorps } from "@/lib/stock-maison";

type Params = { params: Promise<{ id: string; lotId: string }> };

async function ids(params: Params["params"]) {
  const p = await params;
  const id = Number(p.lotId);
  const marcheId = Number(p.id);
  return Number.isInteger(id) && Number.isInteger(marcheId)
    ? { id, marcheId }
    : null;
}

// Modifie le prix et/ou les stickers d'un lot
export async function PATCH(request: Request, { params }: Params) {
  const cle = await ids(params);
  const body = await lireCorps(request);
  if (!cle || !body)
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const data: Record<string, unknown> = {};
  if ("prix" in body) {
    const prix = lireFrais(body.prix);
    if (prix === null)
      return NextResponse.json(
        { error: "Le prix du lot doit être un montant positif." },
        { status: 400 },
      );
    data.prix = prix;
  }
  if ("stickers" in body) {
    const stickers = lireStickers(body.stickers);
    if (!stickers)
      return NextResponse.json({ error: "Stickers du lot invalides." }, { status: 400 });
    if (!(await articlesExistent(stickers)))
      return NextResponse.json({ error: "Article introuvable." }, { status: 404 });
    Object.assign(data, colonnesStickers(stickers));
  }
  const { count } = await prisma.lotMarche.updateMany({ where: cle, data });
  if (count === 0)
    return NextResponse.json({ error: "Lot introuvable." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: Params) {
  const cle = await ids(params);
  if (cle) await prisma.lotMarche.deleteMany({ where: cle });
  return NextResponse.json({ ok: true });
}
