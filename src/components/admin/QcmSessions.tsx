"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Loader2, Pencil } from "lucide-react";
import DevoirEditor from "@/components/admin/DevoirEditor";
import { FILIERES } from "@/lib/constants";

type Session = {
  id: string;
  titre: string;
  module: string;
  dureeMinutes: number;
  nbQuestions: number;
  dateLancement: string;
  statut: string;
  filieres?: string[] | null;
  sortiesMax: number;
};

type Resultats = {
  session: { titre: string };
  stats: { copies: number; enCours: number; moyenne: number; meilleure: number; plusBasse: number; reussite: number };
  copies: {
    id: string;
    nom: string | null;
    numero: string | null;
    filiere: string | null;
    statut: string;
    points: number;
    pointsMax: number;
    noteSur20: number;
    sorties: number;
  }[];
  parQuestion: { id: string; question: string; type: string; tauxReussite: number; sansReponse: number }[];
};

function libelleFiliere(f: string) {
  return f.charAt(0).toUpperCase() + f.slice(1).replace("-", " ");
}

function ChoixFilieres({ valeur, onChange }: { valeur: string[]; onChange: (v: string[]) => void }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {FILIERES.map((f) => {
          const actif = valeur.includes(f);
          return (
            <button
              key={f}
              type="button"
              aria-pressed={actif}
              onClick={() => onChange(actif ? valeur.filter((x) => x !== f) : [...valeur, f])}
              className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold ${
                actif ? "border-mp-blue bg-mp-blue text-white" : "border-[#dfe3e8] bg-white text-mp-grey"
              }`}
            >
              {libelleFiliere(f)}
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-mp-grey">
        {valeur.length === 0 ? "Aucune filière cochée : la session est ouverte à toutes les filières." : `Ouverte uniquement aux filières cochées (${valeur.length}).`}
      </p>
    </div>
  );
}

export default function QcmSessions() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [ouvertId, setOuvertId] = useState("");
  const [resultats, setResultats] = useState<Resultats | null>(null);
  const [editionId, setEditionId] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [importOk, setImportOk] = useState(true);

  const charger = useCallback(async () => {
    const res = await fetch("/api/admin/qcm");
    if (res.ok) setSessions((await res.json()).sessions ?? []);
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function importerDevoir(fichier: File | undefined) {
    if (!fichier) return;
    setImportOk(true);
    setImportMsg("Import en cours...");
    let donnees: unknown;
    try {
      // Le BOM (caractère invisible en début de fichier) est fréquent avec Windows et fait échouer la lecture.
      donnees = JSON.parse((await fichier.text()).replace(/^\uFEFF/, ""));
    } catch (e) {
      setImportOk(false);
      setImportMsg(`Ce fichier n'est pas un JSON valide${e instanceof Error ? ` (${e.message})` : ""}.`);
      return;
    }
    try {
      const res = await fetch("/api/admin/qcm/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-nom-fichier": encodeURIComponent(fichier.name) },
        body: JSON.stringify(donnees),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const avert = Array.isArray(data.avertissements) && data.avertissements.length > 0 ? `\n${data.avertissements.join("\n")}` : "";
        setImportMsg(
          `Devoir « ${data.titre} » importé (${data.nbQuestions} question(s)). Il apparaît en tête de la liste ci-dessous, clôturé : modifiez-le si besoin, puis cliquez sur Réactiver.${avert}`,
        );
        await charger();
      } else {
        setImportOk(false);
        setImportMsg(data.error ?? "Import impossible.");
      }
    } catch {
      setImportOk(false);
      setImportMsg("Import impossible : vérifiez votre connexion et la taille du fichier.");
    }
  }

  async function patch(id: string, corps: Record<string, unknown>) {
    await fetch("/api/admin/qcm", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...corps }),
    });
    void charger();
  }

  async function voirResultats(id: string) {
    if (ouvertId === id) {
      setOuvertId("");
      setResultats(null);
      return;
    }
    setOuvertId(id);
    setResultats(null);
    const res = await fetch(`/api/admin/qcm/resultats?id=${id}`);
    if (res.ok) setResultats(await res.json());
  }

  return (
    <div className="mt-4 space-y-4">
      <section className="mp-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">Devoirs créés</h2>
          <label className="mp-btn-ghost min-h-[44px] cursor-pointer md:w-auto md:px-4">
            Importer un devoir (.json)
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void importerDevoir(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {importMsg ? <p className={`mt-2 whitespace-pre-line text-xs font-semibold ${importOk ? "text-mp-blue" : "text-red-700"}`}>{importMsg}</p> : null}
        <ul className="mt-3 space-y-3">
          {sessions.map((s) => {
            const filieres = Array.isArray(s.filieres) ? s.filieres : [];
            return (
              <li key={s.id} className="rounded-[10px] border border-[#eef1f5] p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button type="button" className="text-left text-sm font-semibold" onClick={() => setEditionId(editionId === s.id ? "" : s.id)}>
                      {s.titre}
                    </button>
                    <p className="text-xs text-mp-grey">
                      {s.module} · {s.nbQuestions} q · {s.dureeMinutes} min · {new Date(s.dateLancement).toLocaleString("fr-FR")} ·{" "}
                      {s.statut === "ACTIF" ? "Active" : "Clôturée"}
                    </p>
                    <p className="mt-1 text-xs text-mp-grey">Filières : {filieres.length === 0 ? "toutes" : filieres.map(libelleFiliere).join(", ")}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="flex min-h-[44px] items-center gap-1 rounded-lg bg-mp-bg px-3 text-xs font-semibold"
                      onClick={() => setEditionId(editionId === s.id ? "" : s.id)}
                    >
                      <Pencil size={14} /> Modifier
                    </button>
                    <a href={`/api/admin/qcm/export?id=${s.id}`} download className="flex min-h-[44px] items-center rounded-lg bg-mp-bg px-3 text-xs font-semibold">
                      Exporter
                    </a>
                    <button type="button" className="flex min-h-[44px] items-center gap-1 rounded-lg bg-mp-bg px-3 text-xs font-semibold" onClick={() => voirResultats(s.id)}>
                      <BarChart3 size={14} /> Résultats
                    </button>
                    <button
                      type="button"
                      className="min-h-[44px] rounded-lg bg-mp-bg px-3 text-xs font-semibold"
                      onClick={() => patch(s.id, { statut: s.statut === "ACTIF" ? "CLOTURE" : "ACTIF" })}
                    >
                      {s.statut === "ACTIF" ? "Clôturer" : "Réactiver"}
                    </button>
                  </div>
                </div>

                {editionId === s.id ? (
                  <DevoirEditor
                    id={s.id}
                    onClose={() => setEditionId("")}
                    onSaved={() => {
                      setEditionId("");
                      setImportOk(true);
                      setImportMsg(`Devoir « ${s.titre} » mis à jour.`);
                      void charger();
                    }}
                  />
                ) : null}

                <details className="mt-2">
                  <summary className="flex min-h-[44px] cursor-pointer items-center text-xs font-semibold text-mp-blue">Modifier les filières concernées</summary>
                  <div className="mt-2">
                    <ChoixFilieres valeur={filieres} onChange={(v) => void patch(s.id, { filieres: v })} />
                  </div>
                </details>

                {ouvertId === s.id ? (
                  <div className="mt-3 border-t border-[#eef1f5] pt-3">
                    {!resultats ? (
                      <p className="flex items-center gap-2 text-xs text-mp-grey">
                        <Loader2 size={14} className="animate-spin" /> Chargement...
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
                          {[
                            ["Copies rendues", resultats.stats.copies],
                            ["Moyenne /20", resultats.stats.moyenne],
                            ["Meilleure", resultats.stats.meilleure],
                            ["Plus basse", resultats.stats.plusBasse],
                            ["Note >= 10", `${resultats.stats.reussite}%`],
                          ].map(([label, valeur]) => (
                            <div key={String(label)} className="rounded-lg bg-mp-bg p-2 text-center">
                              <p className="text-lg font-bold text-mp-blue">{valeur}</p>
                              <p className="text-xs text-mp-grey">{label}</p>
                            </div>
                          ))}
                        </div>
                        {resultats.stats.enCours > 0 ? <p className="mt-2 text-xs text-mp-grey">{resultats.stats.enCours} copie(s) en cours.</p> : null}

                        <div className="mt-3 overflow-x-auto">
                          <table className="w-full min-w-[560px] text-left text-xs">
                            <thead className="text-mp-grey">
                              <tr>
                                <th className="py-1">Étudiant</th>
                                <th>Numéro</th>
                                <th>Filière</th>
                                <th>Points</th>
                                <th>Note /20</th>
                                <th>Sorties</th>
                              </tr>
                            </thead>
                            <tbody>
                              {resultats.copies.map((c) => (
                                <tr key={c.id} className="border-t border-[#eef1f5]">
                                  <td className="py-2">{c.nom}</td>
                                  <td>{c.numero}</td>
                                  <td>{c.filiere}</td>
                                  <td>{c.statut === "TERMINE" ? `${c.points} / ${c.pointsMax}` : "en cours"}</td>
                                  <td className="font-bold text-mp-blue">{c.statut === "TERMINE" ? c.noteSur20 : "-"}</td>
                                  <td className={c.sorties > 0 ? "font-bold text-red-700" : ""}>{c.sorties}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <p className="mt-4 text-xs font-bold text-mp-grey">Taux de réussite par question</p>
                        <ul className="mt-2 space-y-2">
                          {resultats.parQuestion.map((q, i) => (
                            <li key={q.id}>
                              <div className="flex justify-between gap-2 text-xs">
                                <span className="truncate">
                                  {i + 1}. [{q.type}] {q.question}
                                </span>
                                <span className="shrink-0 font-semibold text-mp-blue">{q.tauxReussite}%</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#e9edf3]">
                                <div className="h-full rounded-full bg-mp-blue" style={{ width: `${q.tauxReussite}%` }} />
                              </div>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
          {sessions.length === 0 ? <li className="text-xs text-mp-grey">Aucun devoir.</li> : null}
        </ul>
      </section>
    </div>
  );
}
