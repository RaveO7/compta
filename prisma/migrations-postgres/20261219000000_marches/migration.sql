-- CreateTable
CREATE TABLE "Marche" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "lieu" TEXT,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE,
    "prixInscription" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Marche_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VenteMarche" (
    "id" SERIAL NOT NULL,
    "marcheId" INTEGER NOT NULL,
    "articleId" INTEGER NOT NULL,
    "quantite" INTEGER NOT NULL,
    "prixUnitaire" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VenteMarche_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Marche_dateDebut_idx" ON "Marche"("dateDebut");

-- CreateIndex
CREATE INDEX "VenteMarche_marcheId_idx" ON "VenteMarche"("marcheId");

-- CreateIndex
CREATE INDEX "VenteMarche_articleId_idx" ON "VenteMarche"("articleId");

-- AddForeignKey
ALTER TABLE "VenteMarche" ADD CONSTRAINT "VenteMarche_marcheId_fkey" FOREIGN KEY ("marcheId") REFERENCES "Marche"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenteMarche" ADD CONSTRAINT "VenteMarche_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
