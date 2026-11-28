import { formatMontant, formatMois } from "@/lib/format";

type LigneFiche = {
  nom: string;
  referenceBoutique: string | null;
  reference: string | null;
  prixUnitaire: number;
  envoye: number;
};

// Les polices standard de jsPDF ne connaissent pas les espaces insécables
// produits par Intl (séparateur de milliers, avant le symbole €).
function texte(s: string) {
  return s.replace(/[  ]/g, " ");
}

/**
 * Fiche de stock envoyé à une boutique pour un mois : articles envoyés,
 * prix unitaire et quantité. Télécharge directement le PDF.
 */
export async function exporterFicheStock(
  boutique: string,
  mois: string,
  lignes: LigneFiche[],
) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const envoyees = lignes.filter((l) => l.envoye > 0);
  const total = envoyees.reduce((s, l) => s + l.envoye, 0);
  const doc = new jsPDF();
  const libelleMois = formatMois(mois);

  doc.setFontSize(16);
  doc.text("Fiche de stock envoyé", 14, 18);
  doc.setFontSize(11);
  doc.text(texte(`Boutique : ${boutique}`), 14, 27);
  doc.text(texte(`Mois : ${libelleMois}`), 14, 33);
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(
    `Édité le ${new Date().toLocaleDateString("fr-FR")}`,
    196,
    18,
    { align: "right" },
  );
  doc.setTextColor(0);

  autoTable(doc, {
    startY: 40,
    head: [["Article", "Prix unit.", "Envoyé"]],
    body: envoyees.map((l) => {
      const ref = l.referenceBoutique || l.reference;
      return [
        texte(ref ? `${l.nom} (${ref})` : l.nom),
        texte(formatMontant(l.prixUnitaire)),
        String(l.envoye),
      ];
    }),
    foot: [["Total", "", String(total)]],
    showFoot: "lastPage",
    theme: "grid",
    headStyles: { fillColor: [55, 65, 81] },
    footStyles: { fillColor: [243, 244, 246], textColor: 0 },
    columnStyles: {
      1: { halign: "right", cellWidth: 35 },
      2: { halign: "center", cellWidth: 25 },
    },
    didParseCell: (d) => {
      if (d.section !== "body" && d.column.index > 0) {
        d.cell.styles.halign = d.column.index === 1 ? "right" : "center";
      }
    },
  });

  const nomFichier = `fiche-stock-${boutique}-${mois}`
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9-]+/g, "-")
    .toLowerCase();
  doc.save(`${nomFichier}.pdf`);
}
