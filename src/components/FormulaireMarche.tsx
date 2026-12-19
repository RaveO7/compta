"use client";

import { useState } from "react";
import Modal from "@/components/Modal";
import { aujourdhui, jour } from "@/lib/periode";
import { FRAIS_CARTE_DEFAUT, statutMarche } from "@/lib/marche";

export type Marche = {
  id: number;
  nom: string;
  lieu: string | null;
  notes: string | null;
  dateDebut: string;
  dateFin: string | null;
  prixInscription: number;
  prixLot: number;
  fraisCarte: number;
};

function formVide() {
  return {
    nom: "",
    lieu: "",
    notes: "",
    dateDebut: aujourdhui(),
    dateFin: "",
    prixInscription: "",
    prixLot: "7",
    fraisCarte: String(FRAIS_CARTE_DEFAUT),
  };
}

function versForm(m: Marche) {
  return {
    nom: m.nom,
    lieu: m.lieu ?? "",
    notes: m.notes ?? "",
    dateDebut: jour(m.dateDebut),
    dateFin: m.dateFin ? jour(m.dateFin) : "",
    prixInscription: m.prixInscription ? String(m.prixInscription) : "",
    prixLot: String(m.prixLot),
    fraisCarte: String(m.fraisCarte),
  };
}

// Création / modification d'un marché (aussi utilisée par la page du marché)
export default function FormulaireMarche({
  open,
  marche,
  onClose,
  onEnregistre,
}: {
  open: boolean;
  marche: Marche | null;
  onClose: () => void;
  onEnregistre: (m: Marche) => void;
}) {
  const [form, setForm] = useState(formVide);
  const [enregistrement, setEnregistrement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvertPour, setOuvertPour] = useState<Marche | null | undefined>();

  // Réinitialise le formulaire à chaque ouverture
  if (open && ouvertPour !== marche) {
    setOuvertPour(marche);
    setForm(marche ? versForm(marche) : formVide());
    setErreur(null);
  }
  if (!open && ouvertPour !== undefined) setOuvertPour(undefined);

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (!form.nom.trim()) return;
    if (form.dateFin && form.dateFin < form.dateDebut) {
      setErreur("La date de fin doit être après la date de début.");
      return;
    }
    setEnregistrement(true);
    setErreur(null);
    const res = await fetch(marche ? `/api/marches/${marche.id}` : "/api/marches", {
      method: marche ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setEnregistrement(false);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setErreur(data?.error ?? "Erreur lors de l'enregistrement.");
      return;
    }
    onEnregistre(data);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={marche ? "Modifier le marché" : "Nouveau marché"}
    >
      <form onSubmit={enregistrer} className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="marche-nom">
              Nom *
            </label>
            <input
              id="marche-nom"
              className="input"
              value={form.nom}
              autoFocus
              onChange={(e) => setForm({ ...form, nom: e.target.value })}
              placeholder="Ex : Marché de Noël de Nice"
            />
          </div>
          <div>
            <label className="label" htmlFor="marche-lieu">
              Lieu
            </label>
            <input
              id="marche-lieu"
              className="input"
              value={form.lieu}
              onChange={(e) => setForm({ ...form, lieu: e.target.value })}
              placeholder="Ville, adresse…"
            />
          </div>
        </div>
        <div>
          <div className="grid gap-3 grid-cols-2">
            <div>
              <label className="label" htmlFor="marche-debut">
                Début *
              </label>
              <input
                id="marche-debut"
                className="input"
                type="date"
                required
                value={form.dateDebut}
                onChange={(e) => setForm({ ...form, dateDebut: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="marche-fin">
                Fin
              </label>
              <input
                id="marche-fin"
                className="input"
                type="date"
                min={form.dateDebut || undefined}
                value={form.dateFin}
                onChange={(e) => setForm({ ...form, dateFin: e.target.value })}
              />
            </div>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1">
            Laissez la fin vide pour un marché d&apos;un seul jour.
          </p>
        </div>
        <div>
          <div className="grid gap-3 grid-cols-3">
            <div>
              <label className="label" htmlFor="marche-inscription">
                Inscription (€)
              </label>
              <input
                id="marche-inscription"
                className="input"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.prixInscription}
                onChange={(e) => setForm({ ...form, prixInscription: e.target.value })}
                placeholder="0"
              />
            </div>
            <div>
              <label className="label" htmlFor="marche-lot">
                Lot de 3 (€)
              </label>
              <input
                id="marche-lot"
                className="input"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.prixLot}
                onChange={(e) => setForm({ ...form, prixLot: e.target.value })}
                placeholder="7"
              />
            </div>
            <div>
              <label className="label" htmlFor="marche-carte">
                Frais CB (%)
              </label>
              <input
                id="marche-carte"
                className="input"
                type="number"
                min="0"
                max="100"
                step="0.01"
                inputMode="decimal"
                value={form.fraisCarte}
                onChange={(e) => setForm({ ...form, fraisCarte: e.target.value })}
                placeholder={String(FRAIS_CARTE_DEFAUT)}
              />
            </div>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1">
            Prix du lot de 3 stickers proposé par défaut (modifiable lot par lot) ;
            frais CB déduits du bénéfice sur les ventes par carte.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="marche-notes">
            Notes
          </label>
          <textarea
            id="marche-notes"
            className="textarea"
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Emplacement, horaires…"
          />
        </div>
        {erreur && (
          <p className="text-sm text-[var(--danger)]" role="alert">
            {erreur}
          </p>
        )}
        <div className="flex gap-2 justify-end pt-1">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Annuler
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={enregistrement || !form.nom.trim() || !form.dateDebut}
          >
            {enregistrement ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function BadgeStatut({ marche }: { marche: Marche }) {
  const statut = statutMarche(marche);
  if (statut === "enCours")
    return <span className="badge badge-success shrink-0">En cours</span>;
  if (statut === "aVenir")
    return <span className="badge badge-warning shrink-0">À venir</span>;
  return <span className="badge badge-muted shrink-0">Terminé</span>;
}
