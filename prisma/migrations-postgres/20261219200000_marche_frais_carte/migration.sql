-- Frais de carte bancaire d'un marché (% des ventes payées par carte)
ALTER TABLE "Marche" ADD COLUMN "fraisCarte" DOUBLE PRECISION NOT NULL DEFAULT 1.7;
