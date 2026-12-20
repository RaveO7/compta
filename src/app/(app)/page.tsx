import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { formatMontant, formatMois, moisActuel } from "@/lib/format";
import {
  GraphiqueMensuel,
  GraphiqueBoutiques,
  GraphiqueBoutiquesBenefice,
  GraphiqueFluxStock,
  GraphiqueStockArticles,
} from "@/components/DashboardCharts";
import { montantCommission, montantLoyer } from "@/lib/frais";
import { aujourdhui, lireDate } from "@/lib/periode";
import { ventesMarchesParArticle } from "@/lib/marche-serveur";
import {
  CHOIX_PERIODE,
  jourDansPeriode,
  lirePeriodeVue,
  moisDansPeriodeVue,
  moisEntre,
  paramsPeriode,
} from "@/lib/periode-vue";

export const dynamic = "force-dynamic";

function StatCard({
  titre,
  valeur,
  sousTitre,
  accent,
}: {
  titre: string;
  valeur: string;
  sousTitre?: string;
  accent?: boolean;
}) {
  return (
    <div className="card p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {titre}
      </p>
      <p
        className={`text-3xl font-bold tabular-nums mt-2 ${accent ? "text-[var(--primary)]" : ""}`}
      >
        {valeur}
      </p>
      {sousTitre && (
        <p className="text-sm text-[var(--muted)] mt-1">{sousTitre}</p>
      )}
    </div>
  );
}

const SANS_CATEGORIE = "__aucune__";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const param = params.categorie;
  const categorie = typeof param === "string" && param ? param : null;
  const periode = lirePeriodeVue(params, aujourdhui());
  const toutePeriode = periode.cle === "max";
  // Lien de la vue d'ensemble qui garde la catégorie et la période courantes
  const lien = (changes: { categorie?: string | null; periode?: Record<string, string> }) => {
    const cat = "categorie" in changes ? changes.categorie : categorie;
    const q = new URLSearchParams({
      ...(cat ? { categorie: cat } : {}),
      ...(changes.periode ?? paramsPeriode(periode)),
    }).toString();
    return q ? `/?${q}` : "/";
  };
  const filtreArticle: Prisma.ArticleWhereInput =
    categorie === null
      ? {}
      : { categorie: categorie === SANS_CATEGORIE ? null : categorie };

  // Boutiques ouvertes aujourd'hui (ni à venir, ni fermées)
  const jourCourant = lireDate(aujourdhui())!;

  const [
    toutesEntrees,
    nbBoutiques,
    nbArticles,
    categoriesDb,
    aSansCategorie,
    fraisEnvois,
    entreesToutesCategories,
    marches,
  ] = await Promise.all([
      prisma.entree.findMany({
        where: { article: filtreArticle },
        include: { boutique: true, article: true },
      }),
      prisma.boutique.count({
        where: {
          dateDebut: { lte: jourCourant },
          OR: [{ dateFin: null }, { dateFin: { gte: jourCourant } }],
        },
      }),
      prisma.article.count({ where: filtreArticle }),
      prisma.article.findMany({
        where: { categorie: { not: null } },
        distinct: ["categorie"],
        select: { categorie: true },
        orderBy: { categorie: "asc" },
      }),
      prisma.article.count({ where: { categorie: null } }),
      // Frais d'envoi : non rattachables à une catégorie (comme le loyer)
      categorie
        ? Promise.resolve([])
        : prisma.fraisEnvoi.findMany({ include: { boutique: true } }),
      // Les conditions de frais dépendent du CA total de la boutique dans le
      // mois : avec un filtre de catégorie, il faut aussi les autres ventes
      categorie
        ? prisma.entree.findMany({
            select: { boutiqueId: true, mois: true, vendu: true, prixUnitaire: true },
          })
        : Promise.resolve(null),
      // Ventes sur les marchés (lots de stickers répartis par sticker)
      ventesMarchesParArticle(),
    ]);
  // Suivis de boutique de la période (le stock restant, lui, porte sur tout)
  const entrees = toutesEntrees.filter((e) => moisDansPeriodeVue(e.mois, periode));
  const categories = categoriesDb
    .map((c) => c.categorie)
    .filter((c): c is string => !!c);

  const moisCourant = moisActuel();

  // Totaux globaux (boutiques + marchés)
  let caTotal = 0;
  let venduTotal = 0;
  // Vendu en boutique seulement : base du stock en boutique et de l'écoulement
  let venduBoutiques = 0;
  let envoyeTotal = 0;
  // Mois courant
  let caMois = 0;
  let venduMois = 0;
  let envoyeMois = 0;

  // Agrégations
  const parMoisMap = new Map<
    string,
    { ca: number; vendu: number; envoye: number; venduBoutique: number }
  >();
  const parBoutiqueMap = new Map<
    string,
    { ca: number; vendu: number; frais: number; materiel: number }
  >();
  // Frais boutiques : commission sur chaque vente + loyer pour chaque mois où
  // la boutique a un suivi saisi + frais d'envoi. Avec un filtre de catégorie,
  // le loyer et les envois (non rattachables à une catégorie) ne sont pas comptés.
  let fraisTotal = 0;
  let fraisMois = 0;
  // Frais de fabrication (achat de matériel) des articles vendus
  let materielTotal = 0;
  let materielMois = 0;
  const moisAvecLoyer = new Set<string>();
  const parCategorieMap = new Map<string, { ca: number; vendu: number }>();
  // vendu : en boutique ; venduMarches : sur les marchés
  const parArticleMap = new Map<
    string,
    { ca: number; vendu: number; envoye: number; venduMarches: number }
  >();

  // CA de chaque boutique par mois (toutes catégories), base des conditions de frais
  const caBoutiqueMois = new Map<string, number>();
  for (const e of entreesToutesCategories ?? toutesEntrees) {
    const cle = `${e.boutiqueId}|${e.mois}`;
    caBoutiqueMois.set(cle, (caBoutiqueMois.get(cle) ?? 0) + e.vendu * e.prixUnitaire);
  }

  // Tous les suivis sont parcourus : les cartes du mois courant ne dépendent
  // pas de la période choisie ; le reste n'agrège que ceux de la période.
  for (const e of toutesEntrees) {
    const ca = e.vendu * e.prixUnitaire;
    const cleLoyer = `${e.boutiqueId}|${e.mois}`;
    // Commission du mois répartie sur chaque ligne au prorata de son CA
    const caMoisBoutique = caBoutiqueMois.get(cleLoyer) ?? 0;
    let frais =
      caMoisBoutique > 0
        ? (montantCommission(caMoisBoutique, e.boutique) * ca) / caMoisBoutique
        : 0;
    if (!categorie && !moisAvecLoyer.has(cleLoyer)) {
      moisAvecLoyer.add(cleLoyer);
      frais += montantLoyer(caMoisBoutique, e.boutique);
    }
    const materiel = e.vendu * e.article.coutUnitaire;
    if (e.mois === moisCourant) {
      fraisMois += frais;
      materielMois += materiel;
      caMois += ca;
      venduMois += e.vendu;
      envoyeMois += e.envoye;
    }
    if (!moisDansPeriodeVue(e.mois, periode)) continue;

    fraisTotal += frais;
    materielTotal += materiel;
    caTotal += ca;
    venduTotal += e.vendu;
    venduBoutiques += e.vendu;
    envoyeTotal += e.envoye;

    const pm = parMoisMap.get(e.mois) ?? { ca: 0, vendu: 0, envoye: 0, venduBoutique: 0 };
    pm.ca += ca;
    pm.vendu += e.vendu;
    pm.venduBoutique += e.vendu;
    pm.envoye += e.envoye;
    parMoisMap.set(e.mois, pm);

    const pb = parBoutiqueMap.get(e.boutique.nom) ?? {
      ca: 0,
      vendu: 0,
      frais: 0,
      materiel: 0,
    };
    pb.ca += ca;
    pb.vendu += e.vendu;
    pb.frais += frais;
    pb.materiel += materiel;
    parBoutiqueMap.set(e.boutique.nom, pb);

    const nomCategorie = e.article.categorie ?? "Sans catégorie";
    const pc = parCategorieMap.get(nomCategorie) ?? { ca: 0, vendu: 0 };
    pc.ca += ca;
    pc.vendu += e.vendu;
    parCategorieMap.set(nomCategorie, pc);

    const pa = parArticleMap.get(e.article.nom) ?? {
      ca: 0,
      vendu: 0,
      envoye: 0,
      venduMarches: 0,
    };
    pa.ca += ca;
    pa.vendu += e.vendu;
    pa.envoye += e.envoye;
    parArticleMap.set(e.article.nom, pa);
  }

  for (const f of fraisEnvois) {
    if (f.mois === moisCourant) fraisMois += f.montant;
    if (!moisDansPeriodeVue(f.mois, periode)) continue;
    fraisTotal += f.montant;
    const pb = parBoutiqueMap.get(f.boutique.nom) ?? {
      ca: 0,
      vendu: 0,
      frais: 0,
      materiel: 0,
    };
    pb.frais += f.montant;
    parBoutiqueMap.set(f.boutique.nom, pb);
  }

  // Marchés : ventes (filtrées par catégorie), inscriptions et frais de
  // carte. Comme le loyer, ces frais ne sont pas rattachables à une catégorie.
  const ventesMarchesCategorie = marches.ventes.filter((v) =>
    categorie === null
      ? true
      : categorie === SANS_CATEGORIE
        ? v.articleId !== null && v.categorie === null
        : v.categorie === categorie,
  );
  const ventesMarches = ventesMarchesCategorie.filter((v) =>
    jourDansPeriode(v.jour, periode),
  );
  const ligneMarche = (nom: string) => {
    const cle = `Marché · ${nom}`;
    const pb = parBoutiqueMap.get(cle) ?? { ca: 0, vendu: 0, frais: 0, materiel: 0 };
    parBoutiqueMap.set(cle, pb);
    return pb;
  };
  if (!categorie)
    for (const m of marches.marches) {
      const frais = m.prixInscription + m.fraisCarte;
      if (m.mois === moisCourant) fraisMois += frais;
      if (!jourDansPeriode(m.jour, periode)) continue;
      fraisTotal += frais;
      ligneMarche(m.nom).frais += frais;
    }
  for (const v of ventesMarchesCategorie) {
    const materiel = v.quantite * v.coutUnitaire;
    if (v.mois === moisCourant) {
      caMois += v.ca;
      venduMois += v.quantite;
      materielMois += materiel;
    }
    if (!jourDansPeriode(v.jour, periode)) continue;
    caTotal += v.ca;
    venduTotal += v.quantite;
    materielTotal += materiel;
    const pm = parMoisMap.get(v.mois) ?? { ca: 0, vendu: 0, envoye: 0, venduBoutique: 0 };
    pm.ca += v.ca;
    pm.vendu += v.quantite;
    parMoisMap.set(v.mois, pm);

    const pb = ligneMarche(v.marche);
    pb.ca += v.ca;
    pb.vendu += v.quantite;
    pb.materiel += materiel;

    const nomCategorie = v.categorie ?? "Sans catégorie";
    const pc = parCategorieMap.get(nomCategorie) ?? { ca: 0, vendu: 0 };
    pc.ca += v.ca;
    pc.vendu += v.quantite;
    parCategorieMap.set(nomCategorie, pc);

    const pa = parArticleMap.get(v.nom) ?? { ca: 0, vendu: 0, envoye: 0, venduMarches: 0 };
    pa.ca += v.ca;
    pa.venduMarches += v.quantite;
    parArticleMap.set(v.nom, pa);
  }

  // Série mensuelle de la période (chronologique). Sans période : du premier
  // mois avec des données (au moins les 12 derniers mois) au mois courant.
  const moisDonnees = [...parMoisMap.keys()].sort();
  const il12Mois = moisEntre("2000-01", moisCourant).slice(-12)[0];
  const premierMois = periode.debut
    ? periode.debut.slice(0, 7)
    : [moisDonnees[0], il12Mois].filter(Boolean).sort()[0];
  const dernierMois = periode.fin ? periode.fin.slice(0, 7) : moisCourant;
  const serieMois = moisEntre(premierMois, dernierMois)
    .map((mois) => {
      const d = parMoisMap.get(mois) ?? { ca: 0, vendu: 0, envoye: 0, venduBoutique: 0 };
      return { mois, ...d };
    });
  // Flux de stock en boutique : seules les ventes en boutique comptent
  const serieFlux = serieMois.map((m) => ({ ...m, vendu: m.venduBoutique }));

  const parBoutique = [...parBoutiqueMap.entries()]
    .map(([nom, v]) => ({ nom, ...v }))
    .sort((a, b) => b.ca - a.ca);

  const parCategorie = [...parCategorieMap.entries()]
    .map(([nom, v]) => ({ nom, ...v }))
    .sort((a, b) => b.ca - a.ca);

  const topArticles = [...parArticleMap.entries()]
    .map(([nom, v]) => ({ nom, ca: v.ca, vendu: v.vendu + v.venduMarches }))
    .sort((a, b) => b.ca - a.ca)
    .slice(0, 5);

  // Stock restant à ce jour (toutes périodes) : envoyé − vendu en boutique
  const stockParArticle = new Map<string, { envoye: number; vendu: number }>();
  let envoyeDepuisDebut = 0;
  let venduDepuisDebut = 0;
  for (const e of toutesEntrees) {
    envoyeDepuisDebut += e.envoye;
    venduDepuisDebut += e.vendu;
    const sa = stockParArticle.get(e.article.nom) ?? { envoye: 0, vendu: 0 };
    sa.envoye += e.envoye;
    sa.vendu += e.vendu;
    stockParArticle.set(e.article.nom, sa);
  }

  // Stock restant par article (reste = envoyé - vendu), top par reste
  const stockArticles = [...stockParArticle.entries()]
    .filter(([, v]) => v.envoye > 0 || v.vendu > 0)
    .map(([nom, v]) => ({
      nom,
      envoye: v.envoye,
      vendu: v.vendu,
      reste: Math.max(0, v.envoye - v.vendu),
    }))
    .sort((a, b) => b.reste - a.reste)
    .slice(0, 8);

  const resteTotal = Math.max(0, envoyeDepuisDebut - venduDepuisDebut);
  const tauxEcoulement =
    envoyeDepuisDebut > 0
      ? Math.round((venduDepuisDebut / envoyeDepuisDebut) * 100)
      : 0;

  const aucuneDonnee = entrees.length === 0 && ventesMarches.length === 0;
  // Aucune donnée du tout, quelle que soit la période : écran de bienvenue
  const aucuneDonneeJamais =
    toutesEntrees.length === 0 && marches.ventes.length === 0;
  const aDesCharges = fraisTotal > 0 || materielTotal > 0;

  const filtres = [
    { valeur: null, libelle: "Toutes" },
    ...categories.map((c) => ({ valeur: c, libelle: c })),
    ...(categories.length > 0 && aSansCategorie > 0
      ? [{ valeur: SANS_CATEGORIE, libelle: "Sans catégorie" }]
      : []),
  ];
  const libelleFiltre = filtres.find((f) => f.valeur === categorie)?.libelle;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Vue d&apos;ensemble</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Tableau de bord de vos ventes et envois.
          </p>
        </div>
        <Link href="/suivi" className="btn btn-primary">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          Saisir un suivi
        </Link>
      </div>

      {/* Filtre par catégorie d'article */}
      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <span className="text-sm font-medium text-[var(--muted)] mr-1">
            Catégorie :
          </span>
          {filtres.map((f) => (
            <Link
              key={f.libelle}
              href={lien({ categorie: f.valeur })}
              className={`btn btn-sm ${categorie === f.valeur ? "btn-primary" : "btn-secondary"}`}
            >
              {f.libelle}
            </Link>
          ))}
        </div>
      )}

      {/* Période */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <span className="text-sm font-medium text-[var(--muted)] mr-1">
          Période :
        </span>
        {CHOIX_PERIODE.map((c) => (
          <Link
            key={c.cle}
            href={lien({ periode: c.cle === "max" ? {} : { periode: c.cle } })}
            title={c.titre}
            className={`btn btn-sm ${periode.cle === c.cle ? "btn-primary" : "btn-secondary"}`}
          >
            {c.libelle}
          </Link>
        ))}
        <form
          action="/"
          method="get"
          className={`flex flex-wrap items-center gap-2 rounded-lg px-2 py-1 ${periode.cle === "perso" ? "ring-2 ring-[var(--primary)]" : ""}`}
        >
          {categorie && <input type="hidden" name="categorie" value={categorie} />}
          <input type="hidden" name="periode" value="perso" />
          <label className="flex items-center gap-1 text-sm text-[var(--muted)]">
            Du
            <input
              type="date"
              name="du"
              defaultValue={periode.cle === "perso" ? (periode.debut ?? "") : ""}
              className="input w-auto py-1 text-sm"
            />
          </label>
          <label className="flex items-center gap-1 text-sm text-[var(--muted)]">
            au
            <input
              type="date"
              name="au"
              defaultValue={periode.cle === "perso" ? (periode.fin ?? "") : ""}
              className="input w-auto py-1 text-sm"
            />
          </label>
          <button type="submit" className="btn btn-sm btn-secondary">
            Appliquer
          </button>
        </form>
        {!toutePeriode && (
          <p className="w-full text-xs text-[var(--muted)]">
            {periode.libelle} · les suivis de boutique étant mensuels, chaque
            mois touché par la période est compté en entier.
          </p>
        )}
      </div>

      {/* Cartes statistiques */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
        <StatCard
          titre={toutePeriode ? "CA total" : "CA de la période"}
          valeur={formatMontant(caTotal)}
          sousTitre={`${venduTotal} articles vendus · ${formatMontant(
            venduTotal ? caTotal / venduTotal : 0,
          )} en moyenne`}
          accent
        />
        <StatCard
          titre={`CA ${formatMois(moisCourant)}`}
          valeur={formatMontant(caMois)}
          sousTitre={`${venduMois} vendus · ${envoyeMois} envoyés`}
        />
        <StatCard
          titre="Boutiques"
          valeur={String(nbBoutiques)}
          sousTitre="Ouvertes actuellement"
        />
        <StatCard
          titre={categorie ? `Articles · ${libelleFiltre ?? categorie}` : "Articles"}
          valeur={String(nbArticles)}
          sousTitre={`${envoyeTotal} envoyés ${toutePeriode ? "au total" : "sur la période"}`}
        />
      </div>

      {aDesCharges && (
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
          <StatCard
            titre="Frais de vente"
            valeur={`− ${formatMontant(fraisTotal)}`}
            sousTitre={
              categorie
                ? "Commissions (hors loyers, envois et inscriptions)"
                : "Loyers, commissions, envois, inscriptions"
            }
          />
          <StatCard
            titre="Frais matériel"
            valeur={`− ${formatMontant(materielTotal)}`}
            sousTitre="Fabrication des articles vendus"
          />
          <StatCard
            titre={toutePeriode ? "Net total" : "Net de la période"}
            valeur={formatMontant(caTotal - fraisTotal - materielTotal)}
            sousTitre="CA − frais de vente − matériel"
            accent
          />
          <StatCard
            titre={`Net ${formatMois(moisCourant)}`}
            valeur={formatMontant(caMois - fraisMois - materielMois)}
            sousTitre={`Frais : − ${formatMontant(fraisMois + materielMois)}`}
          />
        </div>
      )}

      {aucuneDonnee && !toutePeriode && !aucuneDonneeJamais ? (
        <div className="card p-10 text-center">
          <p className="text-[var(--muted)]">
            Aucune vente ni envoi
            {categorie ? ` pour la catégorie « ${libelleFiltre ?? categorie} »` : ""}{" "}
            sur cette période ({periode.libelle.toLowerCase()}).
          </p>
          <Link href={lien({ periode: {} })} className="btn btn-secondary mt-4">
            Voir depuis le début
          </Link>
        </div>
      ) : aucuneDonnee && categorie ? (
        <div className="card p-10 text-center">
          <p className="text-[var(--muted)]">
            Aucune vente ni envoi pour la catégorie « {libelleFiltre ?? categorie} ».
          </p>
          <Link href={lien({ categorie: null })} className="btn btn-secondary mt-4">
            Voir toutes les catégories
          </Link>
        </div>
      ) : aucuneDonnee ? (
        <div className="card p-10 text-center">
          <h2 className="text-lg font-semibold">Bienvenue dans Ma Compta 👋</h2>
          <p className="text-[var(--muted)] mt-2 max-w-md mx-auto">
            Pour démarrer : créez vos boutiques, ajoutez vos articles (avec
            leurs prix), puis saisissez chaque mois ce que vous avez envoyé et
            vendu.
          </p>
          <div className="flex gap-2 justify-center mt-5 flex-wrap">
            <Link href="/boutiques" className="btn btn-secondary">
              1. Ajouter une boutique
            </Link>
            <Link href="/articles" className="btn btn-secondary">
              2. Ajouter un article
            </Link>
            <Link href="/suivi" className="btn btn-primary">
              3. Saisir un suivi
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Graphiques */}
          <div className="grid gap-4 lg:grid-cols-3 mb-6">
            <div className="card p-5 lg:col-span-2">
              <h2 className="font-semibold mb-1">Chiffre d&apos;affaires mensuel</h2>
              <p className="text-sm text-[var(--muted)] mb-4">
                {periode.libelle} (barres : CA, ligne : quantités vendues)
              </p>
              <GraphiqueMensuel data={serieMois} />
            </div>
            <div className="card p-5">
              <h2 className="font-semibold mb-1">CA par boutique et marché</h2>
              <p className="text-sm text-[var(--muted)] mb-4">
                {periode.libelle} (bleu : bénéfice, barre entière : CA)
              </p>
              <GraphiqueBoutiquesBenefice data={parBoutique} />
            </div>
          </div>

          {/* Répartition par catégorie (uniquement sans filtre) */}
          {!categorie && parCategorie.length > 1 && (
            <div className="card p-5 mb-6">
              <h2 className="font-semibold mb-1">CA par catégorie</h2>
              <p className="text-sm text-[var(--muted)] mb-4">
                {periode.libelle} — cliquez sur une catégorie en haut pour filtrer
              </p>
              <GraphiqueBoutiques data={parCategorie} />
            </div>
          )}

          {/* Stock & bilan */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-lg font-bold tracking-tight">Stock &amp; bilan</h2>
            <Link
              href="/stock"
              className="text-sm font-medium text-[var(--primary)] hover:underline"
            >
              Voir le détail →
            </Link>
          </div>
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-6">
            <StatCard
              titre={toutePeriode ? "Envoyé total" : "Envoyé sur la période"}
              valeur={String(envoyeTotal)}
              sousTitre="Articles expédiés"
            />
            <StatCard
              titre="Vendu en boutique"
              valeur={String(venduBoutiques)}
              sousTitre={
                toutePeriode
                  ? "Articles vendus en boutique"
                  : "Articles vendus en boutique sur la période"
              }
            />
            <StatCard
              titre="Stock restant"
              valeur={String(resteTotal)}
              sousTitre={toutePeriode ? "Envoyé non vendu" : "Envoyé non vendu, à ce jour"}
            />
            <StatCard
              titre="Taux d'écoulement"
              valeur={`${tauxEcoulement} %`}
              sousTitre={toutePeriode ? "Vendu / envoyé" : "Vendu / envoyé, à ce jour"}
              accent
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2 mb-6">
            <div className="card p-5">
              <h2 className="font-semibold mb-1">Flux mensuel envoyé / vendu</h2>
              <p className="text-sm text-[var(--muted)] mb-4">
                {periode.libelle} (quantités)
              </p>
              <GraphiqueFluxStock data={serieFlux} />
            </div>
            <div className="card p-5">
              <h2 className="font-semibold mb-1">Stock restant par article</h2>
              <p className="text-sm text-[var(--muted)] mb-4">
                Top 8 à ce jour (vert : vendu, orange : reste)
              </p>
              <GraphiqueStockArticles data={stockArticles} />
            </div>
          </div>

          {/* Tableaux */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-5">
              <h2 className="font-semibold mb-4">Top articles</h2>
              {topArticles.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">Aucune vente.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {topArticles.map((a, i) => (
                    <div key={a.nom} className="flex items-center gap-3">
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-2)] text-sm font-semibold text-[var(--muted)]">
                        {i + 1}
                      </span>
                      <span className="flex-1 font-medium truncate">
                        {a.nom}
                      </span>
                      <span className="text-sm text-[var(--muted)]">
                        {a.vendu} vendus
                      </span>
                      <span className="font-semibold tabular-nums w-24 text-right">
                        {formatMontant(a.ca)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card p-5">
              <h2 className="font-semibold mb-4">Détail par boutique et marché</h2>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Boutique / marché</th>
                      <th className="text-center">Vendus</th>
                      <th className="text-right">CA</th>
                      {aDesCharges && (
                        <>
                          <th className="text-right">Frais</th>
                          <th className="text-right">Net</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {parBoutique.map((b) => (
                      <tr key={b.nom}>
                        <td className="font-medium">{b.nom}</td>
                        <td className="text-center tabular-nums">{b.vendu}</td>
                        <td className="text-right font-semibold tabular-nums">
                          {formatMontant(b.ca)}
                        </td>
                        {aDesCharges && (
                          <>
                            <td
                              className="text-right tabular-nums text-[var(--muted)]"
                              title={`Boutique : ${formatMontant(b.frais)} · Matériel : ${formatMontant(b.materiel)}`}
                            >
                              {b.frais + b.materiel > 0
                                ? `− ${formatMontant(b.frais + b.materiel)}`
                                : "—"}
                            </td>
                            <td className="text-right font-semibold tabular-nums">
                              {formatMontant(b.ca - b.frais - b.materiel)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
