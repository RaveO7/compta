-- CreateTable
CREATE TABLE "Marche" (
    "id" SERIAL NOT NULL,
    "nom" TEXT NOT NULL,
    "lieu" TEXT,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE,
    "prixInscription" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "prixLot" DOUBLE PRECISION NOT NULL DEFAULT 7,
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
    "quantite" INTEGER NOT NULL DEFAULT 0,
    "prixUnitaire" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VenteMarche_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LotMarche" (
    "id" SERIAL NOT NULL,
    "marcheId" INTEGER NOT NULL,
    "prix" DOUBLE PRECISION NOT NULL,
    "sticker1Id" INTEGER,
    "sticker2Id" INTEGER,
    "sticker3Id" INTEGER,
    "panierId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LotMarche_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PanierMarche" (
    "id" SERIAL NOT NULL,
    "marcheId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PanierMarche_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PanierLigne" (
    "id" SERIAL NOT NULL,
    "panierId" INTEGER NOT NULL,
    "articleId" INTEGER NOT NULL,
    "quantite" INTEGER NOT NULL,
    "prixUnitaire" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "PanierLigne_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Marche_dateDebut_idx" ON "Marche"("dateDebut");

-- CreateIndex
CREATE INDEX "VenteMarche_articleId_idx" ON "VenteMarche"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "VenteMarche_marcheId_articleId_key" ON "VenteMarche"("marcheId", "articleId");

-- CreateIndex
CREATE INDEX "LotMarche_marcheId_idx" ON "LotMarche"("marcheId");

-- CreateIndex
CREATE INDEX "LotMarche_panierId_idx" ON "LotMarche"("panierId");

-- CreateIndex
CREATE INDEX "PanierMarche_marcheId_idx" ON "PanierMarche"("marcheId");

-- CreateIndex
CREATE INDEX "PanierLigne_panierId_idx" ON "PanierLigne"("panierId");

-- AddForeignKey
ALTER TABLE "VenteMarche" ADD CONSTRAINT "VenteMarche_marcheId_fkey" FOREIGN KEY ("marcheId") REFERENCES "Marche"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenteMarche" ADD CONSTRAINT "VenteMarche_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarche" ADD CONSTRAINT "LotMarche_marcheId_fkey" FOREIGN KEY ("marcheId") REFERENCES "Marche"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarche" ADD CONSTRAINT "LotMarche_sticker1Id_fkey" FOREIGN KEY ("sticker1Id") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarche" ADD CONSTRAINT "LotMarche_sticker2Id_fkey" FOREIGN KEY ("sticker2Id") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarche" ADD CONSTRAINT "LotMarche_sticker3Id_fkey" FOREIGN KEY ("sticker3Id") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotMarche" ADD CONSTRAINT "LotMarche_panierId_fkey" FOREIGN KEY ("panierId") REFERENCES "PanierMarche"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PanierMarche" ADD CONSTRAINT "PanierMarche_marcheId_fkey" FOREIGN KEY ("marcheId") REFERENCES "Marche"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PanierLigne" ADD CONSTRAINT "PanierLigne_panierId_fkey" FOREIGN KEY ("panierId") REFERENCES "PanierMarche"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PanierLigne" ADD CONSTRAINT "PanierLigne_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
