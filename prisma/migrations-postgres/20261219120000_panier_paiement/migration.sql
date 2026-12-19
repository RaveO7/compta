-- Moyen de paiement de chaque vente passée en caisse : "especes" ou "carte".
-- Les ventes déjà enregistrées restent sans moyen de paiement (non précisé).
ALTER TABLE "PanierMarche" ADD COLUMN "paiement" TEXT;
