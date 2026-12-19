"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Save, Search, Trash2 } from "lucide-react";

type Matiere = {
  id: string;
  nom: string;
  codeOfficiel: string;
  semestre: number;
  estActif: boolean;
  domaineId: string;
  domaineNom: string;
  filieres: string[];
  nbValidees: number;
  nbBrouillons: number;
  nbBanque: number;
  nbPdf: number;
};
type Domaine = { id: string; nom: string };

function libelleFiliere(f: string) {
  return f.charAt(0).toUpperCase() + f.slice(1).replace("-", " ");
}

function Filieres({ valeur, toutes, onChange }: { valeur: string[]; toutes: readonly string[]; onChange: (v: string[]) => void }) {
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {toutes.map((f) => {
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
        {valeur.length === 0 ? "Aucune filière cochée : la matière est visible par toutes les filières." : "Visible uniquement par les filières cochées."}
      </p>
    </div>
  );
}

function Carte({
  matiere,
  domaines,
  filieres,
  onChange,
  onMessage,
}: {
  matiere: Matiere;
  domaines: Domaine[];
  filieres: readonly string[];
  onChange: () => void;
  onMessage: (m: string) => void;
}) {
  const [m, setM] = useState(matiere);
  const [occupe, setOccupe] = useState(false);
  const modifiee = JSON.stringify({ ...m, filieres: [...m.filieres].sort() }) !== JSON.stringify({ ...matiere, filieres: [...matiere.filieres].sort() });

  async function enregistrer() {
    setOccupe(true);
    const res = await fetch("/api/admin/matieres", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: m.id,
        nom: m.nom,
        semestre: m.semestre,
        domaineId: m.domaineId,
        codeOfficiel: m.codeOfficiel,
        estActif: m.estActif,
        filieres: m.filieres,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setOccupe(false);
    onMessage(res.ok ? `« ${m.nom} » enregistrée.` : (data.error ?? "Enregistrement impossible."));
    if (res.ok) onChange();
  }

  async function supprimer() {
    if (!window.confirm(`Supprimer définitivement « ${m.nom} » ?`)) return;
    const res = await fetch(`/api/admin/matieres?id=${encodeURIComponent(m.id)}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    onMessage(res.ok ? "Matière supprimée." : (data.error ?? "Suppression impossible."));
    if (res.ok) onChange();
  }

  return (
    <article className={`mp-card p-4 ${m.estActif ? "" : "opacity-70"}`}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="mp-label">Nom de la matière</label>
          <input className="mp-input" value={m.nom} onChange={(e) => setM({ ...m, nom: e.target.value })} />
        </div>
        <div>
          <label className="mp-label">Semestre</label>
          <select className="mp-input" value={m.semestre} onChange={(e) => setM({ ...m, semestre: Number(e.target.value) })}>
            <option value={1}>Semestre 1</option>
            <option value={2}>Semestre 2</option>
          </select>
        </div>
        <div>
          <label className="mp-label">Domaine</label>
          <select className="mp-input" value={m.domaineId} onChange={(e) => setM({ ...m, domaineId: e.target.value })}>
            {domaines.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nom}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-4">
        <div>
          <label className="mp-label">Code officiel (facultatif)</label>
          <input className="mp-input" value={m.codeOfficiel} onChange={(e) => setM({ ...m, codeOfficiel: e.target.value })} />
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold md:col-span-3 md:mt-5">
          <input type="checkbox" className="h-5 w-5" checked={m.estActif} onChange={(e) => setM({ ...m, estActif: e.target.checked })} />
          {m.estActif ? "Matière visible par les étudiants" : "Matière masquée aux étudiants"}
        </label>
      </div>

      <div className="mt-3">
        <label className="mp-label">Filières concernées</label>
        <Filieres valeur={m.filieres} toutes={filieres} onChange={(v) => setM({ ...m, filieres: v })} />
      </div>

      <p className="mt-3 text-xs text-mp-grey">
        {m.nbValidees} question(s) validée(s) · {m.nbBrouillons} à relire · {m.nbBanque} en banque · {m.nbPdf} PDF
      </p>

      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="mp-btn-yellow min-h-[44px] md:w-56" onClick={enregistrer} disabled={occupe || !modifiee}>
          {occupe ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
        </button>
        <button type="button" className="mp-btn-ghost min-h-[44px] md:w-auto md:px-4" onClick={supprimer}>
          <Trash2 size={16} /> Supprimer
        </button>
      </div>
    </article>
  );
}

export default function AdminMatieres() {
  const [liste, setListe] = useState<Matiere[]>([]);
  const [domaines, setDomaines] = useState<Domaine[]>([]);
  const [filieres, setFilieres] = useState<readonly string[]>([]);
  const [chargement, setChargement] = useState(true);
  const [recherche, setRecherche] = useState("");
  const [message, setMessage] = useState("");
  const [nom, setNom] = useState("");
  const [semestre, setSemestre] = useState("1");
  const [domaineId, setDomaineId] = useState("");
  const [filieresNouvelle, setFilieresNouvelle] = useState<string[]>([]);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    const res = await fetch("/api/admin/matieres");
    if (res.ok) {
      const d = (await res.json()) as { matieres: Matiere[]; domaines: Domaine[]; filieres: string[] };
      setListe(d.matieres);
      setDomaines(d.domaines);
      setFilieres(d.filieres);
      setDomaineId((actuel) => actuel || d.domaines[0]?.id || "");
    }
    setChargement(false);
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  function annoncer(texte: string) {
    setMessage(texte);
    setTimeout(() => setMessage(""), 6000);
  }

  async function ajouter() {
    setOccupe(true);
    const res = await fetch("/api/admin/matieres", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom, semestre: Number(semestre), domaineId, filieres: filieresNouvelle }),
    });
    const data = await res.json().catch(() => ({}));
    setOccupe(false);
    if (!res.ok) {
      annoncer(data.error ?? "Ajout impossible.");
      return;
    }
    annoncer(`« ${nom.trim()} » ajoutée.`);
    setNom("");
    setFilieresNouvelle([]);
    void charger();
  }

  const filtrees = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return liste.filter((m) => !q || m.nom.toLowerCase().includes(q));
  }, [liste, recherche]);

  return (
    <div className="mt-4 space-y-4">
      <section className="mp-card p-4">
        <h2 className="text-sm font-bold">Ajouter une matière</h2>
        <p className="mt-1 text-xs text-mp-grey">
          Les matières enregistrées ici alimentent les questions, les PDF, les devoirs et le choix de l&apos;étudiant. Seules celles qui contiennent des
          questions lui sont proposées.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className="mp-label">Nom</label>
            <input className="mp-input" value={nom} onChange={(e) => setNom(e.target.value)} />
          </div>
          <div>
            <label className="mp-label">Semestre</label>
            <select className="mp-input" value={semestre} onChange={(e) => setSemestre(e.target.value)}>
              <option value="1">Semestre 1</option>
              <option value="2">Semestre 2</option>
            </select>
          </div>
          <div>
            <label className="mp-label">Domaine</label>
            <select className="mp-input" value={domaineId} onChange={(e) => setDomaineId(e.target.value)}>
              {domaines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nom}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3">
          <label className="mp-label">Filières concernées</label>
          <Filieres valeur={filieresNouvelle} toutes={filieres} onChange={setFilieresNouvelle} />
        </div>
        <button type="button" className="mp-btn-yellow mt-3 min-h-[44px] md:w-56" onClick={ajouter} disabled={occupe || !nom.trim() || !domaineId}>
          {occupe ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Ajouter
        </button>
      </section>

      {message ? <p className="rounded-lg bg-mp-bg px-3 py-2 text-xs font-semibold">{message}</p> : null}

      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mp-grey" />
        <input className="mp-input pl-9" placeholder="Rechercher une matière" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </div>

      {chargement ? (
        <p className="flex items-center gap-2 text-xs text-mp-grey">
          <Loader2 size={14} className="animate-spin" /> Chargement
        </p>
      ) : filtrees.length === 0 ? (
        <p className="mp-card p-4 text-xs text-mp-grey">Aucune matière.</p>
      ) : (
        [1, 2].map((s) => {
          const du = filtrees.filter((m) => m.semestre === s);
          if (du.length === 0) return null;
          return (
            <section key={s} className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wide text-mp-grey">
                Semestre {s} ({du.length})
              </h2>
              {du.map((m) => (
                <Carte key={m.id + m.nom + m.estActif + m.filieres.join()} matiere={m} domaines={domaines} filieres={filieres} onChange={charger} onMessage={annoncer} />
              ))}
            </section>
          );
        })
      )}
    </div>
  );
}
