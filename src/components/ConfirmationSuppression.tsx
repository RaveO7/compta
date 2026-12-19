"use client";

import { useState } from "react";
import Modal from "@/components/Modal";

// Popup de confirmation avant une suppression, dans le style des autres
// fenêtres du site. `onConfirmer` renvoie false si la suppression a échoué :
// la popup reste ouverte avec un message d'erreur.
export default function ConfirmationSuppression({
  open,
  titre,
  children,
  onClose,
  onConfirmer,
}: {
  open: boolean;
  titre: string;
  children: React.ReactNode;
  onClose: () => void;
  onConfirmer: () => Promise<boolean>;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState(false);
  const [etaitOuvert, setEtaitOuvert] = useState(open);

  // Réinitialise l'état à chaque ouverture
  if (open !== etaitOuvert) {
    setEtaitOuvert(open);
    if (open) {
      setEnCours(false);
      setErreur(false);
    }
  }

  async function confirmer() {
    setEnCours(true);
    setErreur(false);
    const ok = await onConfirmer().catch(() => false);
    setEnCours(false);
    if (ok) onClose();
    else setErreur(true);
  }

  return (
    <Modal open={open} onClose={() => !enCours && onClose()} title={titre}>
      <div className="flex flex-col gap-4">
        <div className="text-sm flex flex-col gap-2">{children}</div>
        {erreur && (
          <p className="text-sm text-[var(--danger)]" role="alert">
            La suppression a échoué (connexion ou serveur). Réessayez.
          </p>
        )}
        <div className="flex gap-2 justify-end pt-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={enCours}
          >
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={confirmer}
            disabled={enCours}
            autoFocus
          >
            {enCours ? "Suppression…" : "Supprimer"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
