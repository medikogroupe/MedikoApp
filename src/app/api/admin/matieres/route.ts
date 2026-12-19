import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { matieres, pdfCours, qcm, questionsGenerees } from "@/db/schema";
import { isAdmin } from "@/lib/auth";
import { FILIERES } from "@/lib/constants";
import { assurerMatieres, cle, slugifier } from "@/lib/matieres";
import { domaines, matieresFilieres } from "@/lib/matieres-schema";
import { UUID_RE } from "@/lib/qcm";

function nonAutorise() {
  return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
}

function filieresValides(brut: unknown): string[] {
  if (!Array.isArray(brut)) return [];
  const ok = FILIERES as readonly string[];
  return Array.from(new Set(brut.map(String).filter((f) => ok.includes(f))));
}

async function compter(id: string, nom: string) {
  const [g] = await db.select({ n: sql<number>`count(*)::int` }).from(questionsGenerees).where(eq(questionsGenerees.matiereId, id));
  const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(pdfCours).where(eq(pdfCours.matiereId, id));
  const [b] = await db.select({ n: sql<number>`count(*)::int` }).from(qcm).where(eq(qcm.matiere, nom));
  return { generees: g?.n ?? 0, pdf: p?.n ?? 0, banque: b?.n ?? 0 };
}

/** Liste complète : matières, domaines, filières autorisées et nombre de questions par matière. */
export async function GET() {
  if (!(await isAdmin())) return nonAutorise();
  await assurerMatieres();
  const rows = await db
    .select({
      id: matieres.id,
      nom: matieres.nom,
      slug: matieres.slug,
      codeOfficiel: matieres.codeOfficiel,
      semestre: matieres.semestre,
      ordre: matieres.ordre,
      estActif: matieres.estActif,
      domaineId: matieres.domaineId,
      domaineNom: domaines.nom,
    })
    .from(matieres)
    .leftJoin(domaines, eq(domaines.id, matieres.domaineId))
    .orderBy(asc(matieres.semestre), asc(matieres.ordre), asc(matieres.nom));
  const restrictions = await db.select().from(matieresFilieres);
  const generees = await db
    .select({ id: questionsGenerees.matiereId, statut: questionsGenerees.statut, n: sql<number>`count(*)::int` })
    .from(questionsGenerees)
    .groupBy(questionsGenerees.matiereId, questionsGenerees.statut);
  const pdf = await db
    .select({ id: pdfCours.matiereId, n: sql<number>`count(*)::int` })
    .from(pdfCours)
    .groupBy(pdfCours.matiereId);
  const banque = await db.select({ nom: qcm.matiere, n: sql<number>`count(*)::int` }).from(qcm).groupBy(qcm.matiere);
  const doms = await db.select().from(domaines).orderBy(asc(domaines.ordre), asc(domaines.nom));

  const banqueParNom = new Map<string, number>();
  banque.forEach((b) => banqueParNom.set(cle(b.nom ?? ""), (banqueParNom.get(cle(b.nom ?? "")) ?? 0) + b.n));

  return NextResponse.json({
    matieres: rows.map((m) => ({
      ...m,
      domaineNom: m.domaineNom ?? "",
      filieres: restrictions.filter((r) => r.matiereId === m.id).map((r) => r.filiere),
      nbValidees: generees.find((g) => g.id === m.id && g.statut === "VALIDE")?.n ?? 0,
      nbBrouillons: generees.find((g) => g.id === m.id && g.statut === "BROUILLON")?.n ?? 0,
      nbBanque: banqueParNom.get(cle(m.nom)) ?? 0,
      nbPdf: pdf.find((p) => p.id === m.id)?.n ?? 0,
    })),
    domaines: doms.map((d) => ({ id: d.id, nom: d.nom })),
    filieres: FILIERES,
  });
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return nonAutorise();
  await assurerMatieres();
  const b = await request.json().catch(() => null);
  const nom = String(b?.nom ?? "").trim().slice(0, 120);
  const semestre = Number(b?.semestre);
  const domaineId = String(b?.domaineId ?? "");
  if (!nom) return NextResponse.json({ error: "Le nom de la matière est obligatoire." }, { status: 400 });
  if (semestre !== 1 && semestre !== 2) return NextResponse.json({ error: "Le semestre doit être 1 ou 2." }, { status: 400 });
  if (!UUID_RE.test(domaineId)) return NextResponse.json({ error: "Choisissez un domaine." }, { status: 400 });

  const existantes = await db.select({ nom: matieres.nom, slug: matieres.slug, ordre: matieres.ordre }).from(matieres);
  if (existantes.some((m) => cle(m.nom) === cle(nom))) {
    return NextResponse.json({ error: "Une matière portant ce nom existe déjà." }, { status: 409 });
  }
  const base = slugifier(nom);
  const pris = new Set(existantes.map((m) => m.slug));
  let slug = base;
  for (let i = 2; pris.has(slug); i++) slug = `${base}-${i}`;
  const ordre = existantes.reduce((max, m) => Math.max(max, m.ordre), 0) + 1;

  const [cree] = await db
    .insert(matieres)
    .values({ domaineId, slug, codeOfficiel: String(b?.codeOfficiel ?? "").trim().slice(0, 40), nom, semestre, ordre })
    .returning({ id: matieres.id });
  const filieres = filieresValides(b?.filieres);
  if (filieres.length > 0) {
    await db.insert(matieresFilieres).values(filieres.map((filiere) => ({ matiereId: cree.id, filiere })));
  }
  return NextResponse.json({ ok: true, id: cree.id });
}

export async function PATCH(request: Request) {
  if (!(await isAdmin())) return nonAutorise();
  await assurerMatieres();
  const b = await request.json().catch(() => null);
  const id = String(b?.id ?? "");
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Matière invalide." }, { status: 400 });
  const [actuelle] = await db.select().from(matieres).where(eq(matieres.id, id)).limit(1);
  if (!actuelle) return NextResponse.json({ error: "Matière introuvable." }, { status: 404 });

  const champs: Partial<typeof matieres.$inferInsert> = {};
  if (b.nom !== undefined) {
    const nom = String(b.nom).trim().slice(0, 120);
    if (!nom) return NextResponse.json({ error: "Le nom ne peut pas être vide." }, { status: 400 });
    const autres = await db.select({ id: matieres.id, nom: matieres.nom }).from(matieres);
    if (autres.some((m) => m.id !== id && cle(m.nom) === cle(nom))) {
      return NextResponse.json({ error: "Une autre matière porte déjà ce nom." }, { status: 409 });
    }
    champs.nom = nom;
  }
  if (b.semestre !== undefined) {
    const semestre = Number(b.semestre);
    if (semestre !== 1 && semestre !== 2) return NextResponse.json({ error: "Le semestre doit être 1 ou 2." }, { status: 400 });
    champs.semestre = semestre;
  }
  if (b.domaineId !== undefined) {
    if (!UUID_RE.test(String(b.domaineId))) return NextResponse.json({ error: "Domaine invalide." }, { status: 400 });
    champs.domaineId = String(b.domaineId);
  }
  if (b.codeOfficiel !== undefined) champs.codeOfficiel = String(b.codeOfficiel).trim().slice(0, 40);
  if (b.estActif !== undefined) champs.estActif = Boolean(b.estActif);
  if (b.ordre !== undefined) champs.ordre = Math.round(Number(b.ordre)) || 0;

  if (Object.keys(champs).length > 0) {
    await db.update(matieres).set(champs).where(eq(matieres.id, id));
    // Les questions de la banque sont rattachées par le nom : elles suivent le renommage.
    if (champs.nom && champs.nom !== actuelle.nom) {
      await db.update(qcm).set({ matiere: champs.nom }).where(eq(qcm.matiere, actuelle.nom));
    }
  }
  if (b.filieres !== undefined) {
    const filieres = filieresValides(b.filieres);
    await db.delete(matieresFilieres).where(eq(matieresFilieres.matiereId, id));
    if (filieres.length > 0) {
      await db.insert(matieresFilieres).values(filieres.map((filiere) => ({ matiereId: id, filiere })));
    }
  }
  return NextResponse.json({ ok: true });
}

/** Suppression refusée si la matière contient des questions ou des PDF : il faut alors la désactiver. */
export async function DELETE(request: Request) {
  if (!(await isAdmin())) return nonAutorise();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Matière invalide." }, { status: 400 });
  const [m] = await db.select({ id: matieres.id, nom: matieres.nom }).from(matieres).where(eq(matieres.id, id)).limit(1);
  if (!m) return NextResponse.json({ error: "Matière introuvable." }, { status: 404 });
  const c = await compter(m.id, m.nom);
  if (c.generees + c.pdf + c.banque > 0) {
    return NextResponse.json(
      {
        error:
          "Cette matière contient " + c.generees + " question(s) générée(s), " + c.banque + " question(s) en banque et " + c.pdf +
          " PDF. Désactivez-la plutôt que de la supprimer.",
      },
      { status: 409 },
    );
  }
  await db.delete(matieres).where(eq(matieres.id, id));
  return NextResponse.json({ ok: true });
}
