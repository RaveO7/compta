import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { lireMarche } from "@/lib/marche-serveur";
import { lireCorps } from "@/lib/stock-maison";

type Params = { params: Promise<{ id: string }> };

// Un marché et toutes ses ventes, de la plus récente à la plus ancienne
export async function GET(_request: Request, { params }: Params) {
  const id = Number((await params).id);
  const marche = Number.isInteger(id)
    ? await prisma.marche.findUnique({
        where: { id },
        include: {
          ventes: {
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            include: {
              article: {
                select: { nom: true, reference: true, coutUnitaire: true },
              },
            },
          },
        },
      })
    : null;
  if (!marche)
    return NextResponse.json({ error: "Marché introuvable." }, { status: 404 });
  return NextResponse.json(marche);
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
