"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Plus, Save, Trash2, X } from "lucide-react";

type Type = "QCU" | "QCM" | "QCD";

type QEdit = {
  cle: number;
  id: string | null;
  question: string;
  type: Type;
  options: string[];
  bonnes: number[];
  explication: string;
  imageId: string | null;
  propositionsImages: (string | null)[];
  points: number;
  penalite: number;
  mode: string;
  obligatoire: boolean;
  niveau: string;
};
type SEdit = { cle: number; titre: string; description: string; questions: QEdit[] };

type QServeur = {
  id: string;
  question: string;
  type: string;
  propositions: string[];
  propositionsImages: (string | null)[];
  bonnes: number[];
  explication: string;
  points: number;
  penalite: number;
  mode: string;
  imageId: string | null;
  obligatoire: boolean;
  niveau: string;
};

const TYPES: { value: Type; label: string }[] = [
  { value: "QCU", label: "QCU - une seule bonne réponse" },
  { value: "QCM", label: "QCM - choix multiple" },
  { value: "QCD", label: "QCD - Vrai / Faux" },
];

export default function DevoirEditor({ id, onSaved, onClose }: { id: string; onSaved: () => void; onClose: () => void }) {
  const compteur = useRef(0);
  const nouvelleCle = () => (compteur.current += 1);

  const [chargement, setChargement] = useState(true);
  const [titre, setTitre] = useState("");
  const [duree, setDuree] = useState("30");
  const [copies, setCopies] = useState(0);
  const [sections, setSections] = useState<SEdit[]>([]);
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    let actif = true;
    void (async () => {
      const res = await fetch(`/api/admin/qcm/modifier?id=${encodeURIComponent(id)}`);
      const data = await res.json().catch(() => ({}));
      if (!actif) return;
      if (!res.ok) {
        setErreur(data.error ?? "Impossible de charger le devoir.");
        setChargement(false);
        return;
      }
      setTitre(data.devoir.titre);
      setDuree(String(data.devoir.dureeMinutes));
      setCopies(data.devoir.copies ?? 0);
      setSections(
        (data.sections as { titre: string; description: string; questions: QServeur[] }[]).map((s) => ({
          cle: nouvelleCle(),
          titre: s.titre,
          description: s.description,
          questions: s.questions.map((q) => ({
            cle: nouvelleCle(),
            id: q.id,
            question: q.question,
            type: (["QCU", "QCM", "QCD"].includes(q.type) ? q.type : "QCU") as Type,
            options: [...q.propositions],
            bonnes: [...q.bonnes],
            explication: q.explication,
            imageId: q.imageId,
            propositionsImages: q.propositions.map((_, i) => q.propositionsImages?.[i] ?? null),
            points: q.points,
            penalite: q.penalite,
            mode: q.mode,
            obligatoire: q.obligatoire,
            niveau: q.niveau,
          })),
        })),
      );
      setChargement(false);
    })();
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function majQuestion(si: number, qi: number, patch: Partial<QEdit>) {
    setSections((ss) => ss.map((s, i) => (i !== si ? s : { ...s, questions: s.questions.map((q, j) => (j === qi ? { ...q, ...patch } : q)) })));
  }

  function ajouterQuestion(si: number) {
    const q: QEdit = {
      cle: nouvelleCle(),
      id: null,
      question: "",
      type: "QCU",
      options: ["", "", "", ""],
      bonnes: [],
      explication: "",
      imageId: null,
      propositionsImages: [null, null, null, null],
      points: 1,
      penalite: 0,
      mode: "TOUT_OU_RIEN",
      obligatoire: false,
      niveau: "",
    };
    setSections((ss) => ss.map((s, i) => (i === si ? { ...s, questions: [...s.questions, q] } : s)));
  }

  function supprimerQuestion(si: number, qi: number) {
    if (!window.confirm("Supprimer cette question du devoir ?")) return;
    setSections((ss) => ss.map((s, i) => (i === si ? { ...s, questions: s.questions.filter((_, j) => j !== qi) } : s)));
  }

  function cocher(si: number, qi: number, idx: number) {
    const q = sections[si].questions[qi];
    if (q.type !== "QCM") return majQuestion(si, qi, { bonnes: [idx] });
    majQuestion(si, qi, { bonnes: q.bonnes.includes(idx) ? q.bonnes.filter((x) => x !== idx) : [...q.bonnes, idx].sort((a, b) => a - b) });
  }

  function retirerOption(si: number, qi: number, idx: number) {
    const q = sections[si].questions[qi];
    majQuestion(si, qi, {
      options: q.options.filter((_, i) => i !== idx),
      propositionsImages: q.propositionsImages.filter((_, i) => i !== idx),
      bonnes: q.bonnes.filter((b) => b !== idx).map((b) => (b > idx ? b - 1 : b)),
    });
  }

  async function enregistrer() {
    setErreur("");
    setOccupe(true);
    const res = await fetch("/api/admin/qcm/modifier", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id,
        titre,
        dureeMinutes: Number(duree),
        sections: sections.map((s) => ({
          titre: s.titre,
          description: s.description,
          questions: s.questions.map((q) => ({
            id: q.id ?? undefined,
            question: q.question,
            type: q.type,
            propositions: q.options,
            propositionsImages: q.propositionsImages,
            bonnes: q.bonnes,
            explication: q.explication,
            imageId: q.imageId,
            points: q.points,
            penalite: q.penalite,
            mode: q.mode,
            obligatoire: q.obligatoire,
            niveau: q.niveau || undefined,
          })),
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setOccupe(false);
    if (!res.ok) {
      setErreur(data.error ?? "Enregistrement impossible.");
      return;
    }
    onSaved();
  }

  if (chargement) {
    return (
      <p className="mt-3 flex items-center gap-2 border-t border-[#eef1f5] pt-3 text-xs text-mp-grey">
        <Loader2 size={14} className="animate-spin" /> Chargement du questionnaire...
      </p>
    );
  }

  let numero = 0;
  const total = sections.reduce((n, s) => n + s.questions.length, 0);

  return (
    <div className="mt-3 border-t border-[#eef1f5] pt-3">
      <h3 className="text-sm font-bold">Modifier le questionnaire</h3>
      {copies > 0 ? (
        <p className="mt-2 rounded-lg bg-mp-bg px-3 py-2 text-xs text-mp-grey">
          {copies} copie(s) déjà rendue(s) : les modifications s&apos;appliquent aux nouvelles tentatives. Les copies déjà rendues gardent leurs
          questions d&apos;origine.
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className="mp-label">Titre du devoir</label>
          <input className="mp-input" value={titre} onChange={(e) => setTitre(e.target.value)} />
        </div>
        <div>
          <label className="mp-label">Durée (minutes)</label>
          <input className="mp-input" inputMode="numeric" value={duree} onChange={(e) => setDuree(e.target.value)} />
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {sections.map((s, si) => (
          <div key={s.cle}>
            {sections.length > 1 || s.titre ? (
              <div className="mb-2">
                <label className="mp-label">Section {si + 1}</label>
                <input
                  className="mp-input"
                  placeholder="Titre de la section"
                  value={s.titre}
                  onChange={(e) => setSections((ss) => ss.map((x, i) => (i === si ? { ...x, titre: e.target.value } : x)))}
                />
              </div>
            ) : null}

            <div className="space-y-3">
              {s.questions.map((q, qi) => {
                numero += 1;
                return (
                  <div key={q.cle} className="rounded-[10px] border border-[#eef1f5] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-mp-blue">Question {numero}</p>
                      <button
                        type="button"
                        className="flex min-h-[44px] items-center gap-1 text-xs font-semibold text-red-700"
                        onClick={() => supprimerQuestion(si, qi)}
                      >
                        <Trash2 size={14} /> Supprimer
                      </button>
                    </div>

                    <label className="mp-label">Énoncé</label>
                    <textarea className="mp-input min-h-[72px]" value={q.question} onChange={(e) => majQuestion(si, qi, { question: e.target.value })} />
                    {q.imageId ? <p className="mt-1 text-xs text-mp-grey">Cette question contient une image, elle est conservée.</p> : null}

                    <div className="mt-2 md:w-80">
                      <label className="mp-label">Type</label>
                      <select
                        className="mp-input"
                        value={q.type}
                        onChange={(e) => {
                          const type = e.target.value as Type;
                          majQuestion(si, qi, { type, bonnes: type === "QCM" ? q.bonnes : q.bonnes.slice(0, 1), mode: type === "QCU" ? "TOUT_OU_RIEN" : q.mode });
                        }}
                      >
                        {TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="mp-label mt-3">Propositions (cochez {q.type === "QCM" ? "les bonnes réponses" : "la bonne réponse"})</label>
                    <div className="space-y-2">
                      {q.options.map((o, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <label className="flex min-h-[44px] min-w-[44px] items-center justify-center">
                            <input
                              type={q.type === "QCM" ? "checkbox" : "radio"}
                              name={`bonne-${q.cle}`}
                              className="h-5 w-5"
                              checked={q.bonnes.includes(i)}
                              onChange={() => cocher(si, qi, i)}
                              aria-label={`Bonne réponse ${String.fromCharCode(65 + i)}`}
                            />
                          </label>
                          <span className="w-4 text-xs font-bold">{String.fromCharCode(65 + i)}</span>
                          <input
                            className="mp-input flex-1"
                            value={o}
                            onChange={(e) => majQuestion(si, qi, { options: q.options.map((x, n) => (n === i ? e.target.value : x)) })}
                          />
                          {q.options.length > 2 ? (
                            <button
                              type="button"
                              aria-label="Retirer la proposition"
                              className="flex min-h-[44px] min-w-[44px] items-center justify-center text-mp-grey"
                              onClick={() => retirerOption(si, qi, i)}
                            >
                              <X size={16} />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                    {q.options.length < 8 ? (
                      <button
                        type="button"
                        className="mt-1 flex min-h-[44px] items-center gap-1 text-xs font-semibold text-mp-blue"
                        onClick={() => majQuestion(si, qi, { options: [...q.options, ""], propositionsImages: [...q.propositionsImages, null] })}
                      >
                        <Plus size={14} /> Ajouter une proposition
                      </button>
                    ) : null}

                    <label className="mp-label mt-2">Explication (montrée après la copie)</label>
                    <textarea className="mp-input min-h-[64px]" value={q.explication} onChange={(e) => majQuestion(si, qi, { explication: e.target.value })} />
                  </div>
                );
              })}
            </div>

            <button type="button" className="mt-2 flex min-h-[44px] items-center gap-1 text-xs font-semibold text-mp-blue" onClick={() => ajouterQuestion(si)}>
              <Plus size={14} /> Ajouter une question
            </button>
          </div>
        ))}
      </div>

      <p className="mt-3 text-xs font-semibold text-mp-grey">Total : {total} question(s)</p>
      {erreur ? <p className="mt-2 whitespace-pre-line text-xs font-semibold text-red-700">{erreur}</p> : null}
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="mp-btn-yellow min-h-[44px] md:w-56" onClick={enregistrer} disabled={occupe}>
          {occupe ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
        </button>
        <button type="button" className="mp-btn-ghost min-h-[44px] md:w-auto md:px-4" onClick={onClose}>
          Fermer sans enregistrer
        </button>
      </div>
    </div>
  );
}
