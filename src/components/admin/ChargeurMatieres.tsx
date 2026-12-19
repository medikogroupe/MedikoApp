"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { MATIERES } from "@/lib/constants";

/**
 * Remplace la liste de matières écrite en dur par celle de la base (matières actives) avant d'afficher
 * les écrans qui s'en servent : banque de questions, questionnaires. En cas d'échec, l'ancienne liste reste.
 */
export default function ChargeurMatieres({ children }: { children: React.ReactNode }) {
  const [pret, setPret] = useState(false);

  useEffect(() => {
    let actif = true;
    fetch("/api/admin/matieres")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { matieres?: { nom: string; estActif: boolean }[] } | null) => {
        const noms = (d?.matieres ?? []).filter((m) => m.estActif).map((m) => m.nom);
        if (noms.length > 0) MATIERES.splice(0, MATIERES.length, ...noms);
      })
      .catch(() => undefined)
      .finally(() => {
        if (actif) setPret(true);
      });
    return () => {
      actif = false;
    };
  }, []);

  if (!pret) {
    return (
      <p className="mt-4 flex items-center gap-2 text-xs text-mp-grey">
        <Loader2 size={14} className="animate-spin" /> Chargement des matières
      </p>
    );
  }
  return <>{children}</>;
}
