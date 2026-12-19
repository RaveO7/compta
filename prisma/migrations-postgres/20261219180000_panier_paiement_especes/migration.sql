-- Les ventes passées avant le choix du paiement sont comptées en espèces ;
-- le moyen de paiement devient obligatoire.
UPDATE "PanierMarche" SET "paiement" = 'especes' WHERE "paiement" IS NULL;
ALTER TABLE "PanierMarche" ALTER COLUMN "paiement" SET DEFAULT 'especes';
ALTER TABLE "PanierMarche" ALTER COLUMN "paiement" SET NOT NULL;
