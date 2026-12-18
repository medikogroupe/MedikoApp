"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Maximize2, RotateCcw } from "lucide-react";
import QcmRunner from "@/components/QcmRunner";
import QcmResultat from "@/components/qcm/QcmResultat";
import type { Charge, ResultatFinal } from "@/components/qcm/types";

type Etat = "NOUVEAU" | "EN_COURS" | "TERMINE";

export default function SurveilleClient({
  sessionId,
  dureeMinutes,
  nbQuestions,
  sortiesMax,
  consignes,
  etat,
  tentativeId,
  filigrane,
  antiTriche = false,
  ferme = false,
}: {
  sessionId: string;
  dureeMinutes: number;
  nbQuestions: number;
  sortiesMax: number;
  consignes: string;
  etat: Etat;
  tentativeId: string | null;
  filigrane: string;
  antiTriche?: boolean;
  ferme?: boolean;
}) {
  const [charge, setCharge] = useState<Charge | null>(null);
  const [correction, setCorrection] = useState<ResultatFinal | null>(null);
  const [chargement, setChargement] = useState(etat === "TERMINE");
  const [erreur, setErreur] = useState("");
  const conteneur = useRef<HTMLDivElement>(null);

  const chargerCorrection = useCallback(async (id: string) => {
    setChargement(true);
    const res = await fetch(`/api/qcm/tentatives/${id}`);
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.resultat) setCorrection(data as ResultatFinal);
    else setErreur(data.error ?? "Correction indisponible.");
    setChargement(false);
  }, []);

  useEffect(() => {
    if (etat === "TERMINE" && tentativeId) void chargerCorrection(tentativeId);
  }, [etat, tentativeId, chargerCorrection]);

  async function demarrer() {
    setChargement(true);
    setErreur("");
    try {
      await conteneur.current?.requestFullscreen?.();
    } catch {
      // plein écran refusé : la session continue
    }
    const res = await fetch("/api/qcm/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErreur(data.error ?? "Impossible de démarrer la session.");
    } else if (data.deja && data.tentativeId) {
      await chargerCorrection(data.tentativeId);
      return;
    } else {
      setCharge(data as Charge);
    }
    setChargement(false);
  }

  /** Refaire le devoir pour s'exercer : sans surveillance, sans effet sur la note officielle. */
  async function reviser() {
    setChargement(true);
    setErreur("");
    const res = await fetch("/api/qcm/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, revision: true }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setCharge(data as Charge);
    else setErreur(data.error ?? "Impossible de lancer la révision.");
    setChargement(false);
  }

  const blocRevision = (
    <section className="mp-card mt-4 p-4">
      <h2 className="text-sm font-bold">Réviser ce devoir</h2>
      {ferme ? (
        <>
          <p className="mt-1 text-xs text-mp-grey">
            Refaites ce devoir autant de fois que vous voulez pour vous exercer. Les questions sont mélangées et la correction
            s&apos;affiche à la fin. Une révision ne modifie pas votre note officielle et n&apos;est pas comptée dans les résultats du devoir.
          </p>
          {erreur ? <p className="mt-2 text-xs font-semibold text-red-700">{erreur}</p> : null}
          <button type="button" className="mp-btn-yellow mt-3" onClick={reviser} disabled={chargement}>
            {chargement ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />} Refaire pour réviser
          </button>
        </>
      ) : (
        <p className="mt-1 text-xs text-mp-grey">
          La révision sera disponible quand l&apos;enseignant aura clôturé ce devoir, pour ne pas donner les réponses à ceux qui
          composent encore.
        </p>
      )}
    </section>
  );

  return (
    <div ref={conteneur} className="mp-plein bg-mp-bg">
      <style>{`.mp-plein:fullscreen{overflow-y:auto;height:100%}.mp-plein:-webkit-full-screen{overflow-y:auto;height:100%}`}</style>
      {charge ? (
        <QcmRunner charge={charge} antiTriche={antiTriche} onClose={() => setCharge(null)} />
      ) : correction ? (
        <>
          <QcmResultat data={correction} filigrane={filigrane} antiTriche={antiTriche} />
          {blocRevision}
        </>
      ) : etat === "TERMINE" && chargement ? (
        <p className="mp-card flex items-center gap-2 p-4 text-sm text-mp-grey">
          <Loader2 size={16} className="animate-spin" /> Chargement de votre correction...
        </p>
      ) : ferme ? (
        <>
          <p className="mp-card p-4 text-sm text-mp-grey">Ce devoir est clôturé : il n&apos;est plus possible de composer pour une note.</p>
          {blocRevision}
        </>
      ) : (
        <section className="mp-card p-4">
          <h2 className="text-sm font-bold">Règles de la session surveillée</h2>
          {consignes ? (
            <div className="mt-3 rounded-lg bg-mp-bg p-3 text-xs">
              <p className="font-bold">Consignes de l&apos;enseignant</p>
              <p className="mt-1 whitespace-pre-line text-mp-grey">{consignes}</p>
            </div>
          ) : null}
          <ul className="mt-3 space-y-2 text-xs text-mp-grey">
            <li>Une seule tentative est autorisée. Si vous quittez la page, vous pouvez reprendre tant que le temps n&apos;est pas écoulé.</li>
            <li>Le chronomètre est géré par le serveur : il démarre immédiatement et ne peut pas être mis en pause.</li>
            <li>
              Chaque sortie de l&apos;écran est comptée et le contenu est masqué
              {sortiesMax > 0 ? `. Au-delà de ${sortiesMax} sortie(s), votre copie est rendue automatiquement` : ""}.
            </li>
            <li>Vos réponses sont sauvegardées automatiquement. Une question sans réponse vaut 0 point.</li>
            {antiTriche ? (
              <li>Un filigrane (votre nom et un avis de contrôle) est affiché sur tout le sujet : toute capture d&apos;écran est traçable à votre nom. Le copier-coller est désactivé.</li>
            ) : null}
            <li>Votre note s&apos;affiche dès que vous avez rendu votre copie. La correction détaillée est publiée à la clôture du devoir.</li>
            <li>
              Durée : {dureeMinutes} minutes · {nbQuestions} questions. Votre nom est affiché en filigrane sur chaque
              écran.
            </li>
          </ul>
          {erreur ? <p className="mt-3 text-xs font-semibold text-red-700">{erreur}</p> : null}
          <button type="button" className="mp-btn-yellow mt-4" onClick={demarrer} disabled={chargement}>
            {chargement ? <Loader2 size={16} className="animate-spin" /> : <Maximize2 size={16} />}
            {etat === "EN_COURS" ? "Reprendre ma copie" : "Démarrer en plein écran"}
          </button>
        </section>
      )}
    </div>
  );
}
