import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bilanMarche } from "@/lib/marche";
import { lireMarche } from "@/lib/marche-serveur";
import { lireCorps } from "@/lib/stock-maison";

// Marchés, du plus récent au plus ancien, avec leur bilan
export async function GET() {
  const marches = await prisma.marche.findMany({
    orderBy: [{ dateDebut: "desc" }, { id: "desc" }],
    include: {
      ventes: {
        select: {
          quantite: true,
          prixUnitaire: true,
          article: { select: { coutUnitaire: true } },
        },
      },
    },
  });
  return NextResponse.json(
    marches.map(({ ventes, ...m }) => ({
      ...m,
      bilan: bilanMarche(
        ventes.map((v) => ({
          quantite: v.quantite,
          prixUnitaire: v.prixUnitaire,
          coutUnitaire: v.article.coutUnitaire,
        })),
        m.prixInscription,
      ),
    })),
  );
}

export async function POST(request: Request) {
  const body = await lireCorps(request);
  if (!body)
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const data = lireMarche(body, false);
  if ("erreur" in data)
    return NextResponse.json({ error: data.erreur }, { status: 400 });
  const marche = await prisma.marche.create({
    data: {
      nom: data.nom!,
      dateDebut: data.dateDebut!,
      dateFin: data.dateFin ?? null,
      prixInscription: data.prixInscription ?? 0,
      lieu: data.lieu ?? null,
      notes: data.notes ?? null,
    },
  });
  return NextResponse.json(marche, { status: 201 });
}
