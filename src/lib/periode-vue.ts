// Période affichée par la vue d'ensemble : tout (par défaut), 1 an, 1 mois,
// 1 jour, ou des dates choisies. Les jours sont au format "YYYY-MM-DD".
// Les suivis de boutique étant mensuels, un mois est compté dès qu'il
// recoupe la période ; les marchés sont comptés au jour de leur début.
import { formatJour, lireDate } from "@/lib/periode";

export type ClePeriode = "max" | "an" | "mois" | "jour" | "perso";

export type PeriodeVue = {
  cle: ClePeriode;
  debut: string | null; // null : depuis le début
  fin: string | null; // null : jusqu'à aujourd'hui inclus (et au-delà)
  libelle: string;
};

export const CHOIX_PERIODE: { cle: Exclude<ClePeriode, "perso">; libelle: string; titre: string }[] = [
  { cle: "jour", libelle: "Aujourd'hui", titre: "Les ventes du jour" },
  { cle: "mois", libelle: "Ce mois-ci", titre: "Du 1er du mois à aujourd'hui" },
  { cle: "an", libelle: "12 mois", titre: "Les 12 derniers mois, mois en cours compris" },
  { cle: "max", libelle: "Tout", titre: "Depuis le début" },
];

function libelleDates(debut: string | null, fin: string | null): string {
  if (debut && fin)
    return debut === fin
      ? `Le ${formatJour(debut)}`
      : `Du ${formatJour(debut)} au ${formatJour(fin)}`;
  if (debut) return `Depuis le ${formatJour(debut)}`;
  if (fin) return `Jusqu'au ${formatJour(fin)}`;
  return "Depuis le début";
}

// Lit la période des paramètres d'URL (periode, du, au). `aujourdhui` : "YYYY-MM-DD".
export function lirePeriodeVue(
  params: { [key: string]: string | string[] | undefined },
  aujourdhui: string,
): PeriodeVue {
  const p = typeof params.periode === "string" ? params.periode : "";
  const [annee, mois] = aujourdhui.split("-").map(Number);
  let debut: string | null = null;
  let fin: string | null = null;
  let cle: ClePeriode = "max";

  if (p === "an") {
    cle = "an";
    const d = new Date(Date.UTC(annee, mois - 1 - 11, 1));
    debut = d.toISOString().slice(0, 10);
    fin = aujourdhui;
  } else if (p === "mois") {
    cle = "mois";
    debut = `${aujourdhui.slice(0, 7)}-01`;
    fin = aujourdhui;
  } else if (p === "jour") {
    cle = "jour";
    debut = aujourdhui;
    fin = aujourdhui;
  } else if (p === "perso") {
    const du = lireDate(params.du) ? (params.du as string) : null;
    const au = lireDate(params.au) ? (params.au as string) : null;
    if (du || au) {
      cle = "perso";
      [debut, fin] = du && au && du > au ? [au, du] : [du, au];
    }
  }
  return { cle, debut, fin, libelle: libelleDates(debut, fin) };
}

export function jourDansPeriode(jour: string, p: PeriodeVue): boolean {
  return (!p.debut || jour >= p.debut) && (!p.fin || jour <= p.fin);
}

// Un mois "YYYY-MM" est compté s'il recoupe la période. Sur « Aujourd'hui »,
// aucun : un suivi mensuel ne dit rien des ventes du jour.
export function moisDansPeriodeVue(mois: string, p: PeriodeVue): boolean {
  if (p.cle === "jour") return false;
  return (
    (!p.debut || mois >= p.debut.slice(0, 7)) &&
    (!p.fin || mois <= p.fin.slice(0, 7))
  );
}

// Mois "YYYY-MM" de `debut` à `fin` inclus, dans l'ordre chronologique
export function moisEntre(debut: string, fin: string): string[] {
  const out: string[] = [];
  let [a, m] = debut.split("-").map(Number);
  const [af, mf] = fin.split("-").map(Number);
  while (a < af || (a === af && m <= mf)) {
    out.push(`${a}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return out;
}

// Paramètres d'URL de la période (vide pour "max")
export function paramsPeriode(p: PeriodeVue): Record<string, string> {
  if (p.cle === "max") return {};
  if (p.cle !== "perso") return { periode: p.cle };
  const out: Record<string, string> = { periode: "perso" };
  if (p.debut) out.du = p.debut;
  if (p.fin) out.au = p.fin;
  return out;
}
