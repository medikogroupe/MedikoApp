"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, Clock, Info, Loader2, Play, ShieldCheck } from "lucide-react";
import PageShell from "@/components/PageShell";
import QcmRunner from "@/components/QcmRunner";
import type { Charge } from "@/components/qcm/types";

type Session = {
  id: string;
  titre: string;
  module: string;
  dureeMinutes: number;
  nbQuestions: number;
  dateLancement: string;
  statut: string;
  ouvert: boolean;
  tentative: { id: string; statut: string; noteSur20: number } | null;
};

type MatiereDispo = { nom: string; semestre: number | null; total: number };

type Resultat = {
  id: string;
  matiere: string | null;
  score: number;
  total: number;
  createdAt: string;
};

export default function QcmPage() {
  const [matiere, setMatiere] = useState("toutes");
  const [nb, setNb] = useState("10");
  const [duree, setDuree] = useState("15");
  const [charge, setCharge] = useState<Charge | null>(null);
  const [erreur, setErreur] = useState("");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [resultats, setResultats] = useState<Resultat[]>([]);
  const [matieresDispo, setMatieresDispo] = useState<MatiereDispo[] | null>(null);
  const [loading, setLoading] = useState(false);

  const loadMeta = useCallback(async () => {
    const [s, r, m] = await Promise.all([fetch("/api/qcm/surveille"), fetch("/api/qcm/resultats"), fetch("/api/qcm/matieres")]);
    if (m.ok) setMatieresDispo((await m.json()).matieres ?? []);
    else setMatieresDispo([]);
    if (s.ok) setSessions((await s.json()).sessions ?? []);
    if (r.ok) setResultats((await r.json()).resultats ?? []);
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const stats = useMemo(() => {
    const map = new Map<string, { score: number; total: number }>();
    resultats.forEach((r) => {
      const key = r.matiere || "Général";
      const cur = map.get(key) ?? { score: 0, total: 0 };
      map.set(key, { score: cur.score + r.score, total: cur.total + r.total });
    });
    return Array.from(map.entries()).map(([k, v]) => ({
      matiere: k,
      pourcentage: v.total ? Math.round((v.score / v.total) * 100) : 0,
    }));
  }, [resultats]);

  const totalDispo = (matieresDispo ?? []).reduce((s, m) => s + m.total, 0);
  const groupes = useMemo(() => {
    const parSemestre = new Map<string, MatiereDispo[]>();
    (matieresDispo ?? []).forEach((m) => {
      const titre = m.semestre ? `Semestre ${m.semestre}` : "Autres matières";
      parSemestre.set(titre, [...(parSemestre.get(titre) ?? []), m]);
    });
    return Array.from(parSemestre.entries()).map(([titre, liste]) => ({ titre, matieres: liste }));
  }, [matieresDispo]);

  async function demarrer() {
    setLoading(true);
    setErreur("");
    const res = await fetch("/api/qcm/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matiere, nb: Number(nb) || 10, duree: Number(duree) || 15 }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setCharge(data as Charge);
    else setErreur(data.error ?? "Impossible de démarrer le QCM.");
    setLoading(false);
  }

  if (charge) {
    return (
      <PageShell title="Examen blanc" subtitle={matiere === "toutes" ? "Toutes matières" : matiere}>
        <QcmRunner charge={charge} onClose={() => setCharge(null)} onFinish={() => void loadMeta()} />
      </PageShell>
    );
  }

  return (
    <PageShell title="QCM & examens" subtitle="Entraînement et sessions surveillées" back={false}>
      <section className="mp-card p-4">
        <h2 className="text-sm font-bold">Examen blanc chronométré</h2>
        <p className="mt-1 text-xs text-mp-grey">Recommencez autant de fois que vous voulez : chaque examen blanc est un nouveau tirage.</p>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <div>
            <label className="mp-label">Matière</label>
            <select className="mp-input" value={matiere} onChange={(e) => setMatiere(e.target.value)} disabled={!matieresDispo || matieresDispo.length === 0}>
              <option value="toutes">Toutes ({totalDispo})</option>
              {groupes.map((g) => (
                <optgroup key={g.titre} label={g.titre}>
                  {g.matieres.map((m) => (
                    <option key={m.nom} value={m.nom}>
                      {m.nom} ({m.total})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className="mp-label">Questions</label>
            <input className="mp-input" inputMode="numeric" value={nb} onChange={(e) => setNb(e.target.value)} />
          </div>
          <div>
            <label className="mp-label">Durée (min)</label>
            <input className="mp-input" inputMode="numeric" value={duree} onChange={(e) => setDuree(e.target.value)} />
          </div>
        </div>
        <button type="button" className="mp-btn-yellow mt-4" onClick={demarrer} disabled={loading || !matieresDispo || matieresDispo.length === 0}>
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} Commencer le QCM
        </button>
        {matieresDispo && matieresDispo.length === 0 ? (
          <p className="mt-2 text-xs text-mp-grey">Aucune matière avec des questions n&apos;est disponible pour votre filière pour le moment.</p>
        ) : null}
        {erreur ? <p className="mt-2 text-xs font-semibold text-red-700">{erreur}</p> : null}
      </section>

      <section className="mp-card mt-4 p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <ShieldCheck size={16} className="text-mp-blue" /> Devoirs
        </h2>
        {sessions.length === 0 ? (
          <p className="mt-2 text-xs text-mp-grey">Aucune session programmée pour le moment.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-b border-[#eef1f5] pb-3 last:border-0">
                <Bell size={18} className="text-mp-yellow" />
                <div className="flex-1">
                  <p className="text-sm font-semibold">{s.titre}</p>
                  <p className="text-xs text-mp-grey">
                    {s.module} · {s.nbQuestions} questions · {s.dureeMinutes} min ·{" "}
                    {new Date(s.dateLancement).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                </div>
                {s.tentative?.statut === "TERMINE" ? (
                  <div className="flex flex-col items-end">
                    <Link href={`/qcm/surveille/${s.id}`} className="flex min-h-[44px] items-center rounded-lg bg-mp-bg px-3 text-xs font-bold text-mp-blue">
                      Ma note : {String(s.tentative.noteSur20).replace(".", ",")}/20
                    </Link>
                    <Link href={`/qcm/surveille/${s.id}`} className="flex min-h-[44px] items-center px-3 text-xs font-bold text-mp-blue">
                      Corrigé et révision
                    </Link>
                  </div>
                ) : s.ouvert ? (
                  <Link href={`/qcm/surveille/${s.id}`} className="flex min-h-[44px] items-center rounded-lg bg-mp-yellow px-3 text-xs font-bold uppercase">
                    {s.tentative ? "Reprendre" : "Entrer"}
                  </Link>
                ) : s.statut === "ACTIF" ? (
                  <span className="text-xs text-mp-grey">Bientôt</span>
                ) : (
                  <Link href={`/qcm/surveille/${s.id}`} className="flex min-h-[44px] items-center rounded-lg bg-mp-bg px-3 text-xs font-bold text-mp-blue">
                    Réviser
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mp-card mt-4 p-4">
        <h2 className="text-sm font-bold">Statistiques par matière</h2>
        {stats.length === 0 ? (
          <p className="mt-2 text-xs text-mp-grey">Terminez un QCM pour voir vos statistiques.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {stats.map((s) => (
              <li key={s.matiere}>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{s.matiere}</span>
                  <span className="text-mp-blue">{s.pourcentage}%</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#e9edf3]">
                  <div className="h-full rounded-full bg-mp-blue" style={{ width: `${s.pourcentage}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mp-card mt-4 flex items-start gap-3 p-4">
        <Info size={18} className="mt-0.5 text-mp-blue" />
        <p className="text-xs text-mp-grey">
          Contenu vérifié par l&apos;équipe pédagogique MEDIKO+. Les sessions surveillées n&apos;autorisent
          qu&apos;une seule tentative pour la note. Dès que vous avez rendu votre copie, vous voyez la correction et vous pouvez refaire le devoir autant de fois que vous voulez pour réviser.
        </p>
      </section>

      <section className="mp-card mt-4 p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Clock size={16} className="text-mp-blue" /> Derniers passages
        </h2>
        <ul className="mt-3 space-y-2 text-sm">
          {resultats.slice(0, 6).map((r) => (
            <li key={r.id} className="flex items-center justify-between border-b border-[#eef1f5] pb-2 last:border-0">
              <span>{r.matiere || "QCM"}</span>
              <span className="font-semibold text-mp-blue">
                {r.score}/{r.total}
              </span>
            </li>
          ))}
          {resultats.length === 0 ? <li className="text-xs text-mp-grey">Aucun passage enregistré.</li> : null}
        </ul>
      </section>
    </PageShell>
  );
}
