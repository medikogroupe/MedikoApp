import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { matieres, qcm, questionsGenerees } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { cle, nomsMasques } from "@/lib/matieres";

/**
 * Matières proposées à l'étudiant pour s'entraîner : uniquement celles qui contiennent vraiment
 * des questions (banque + questions validées par l'enseignant), ouvertes à sa filière.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const masquees = await nomsMasques(user.filiere);

  const banque = await db
    .select({ nom: qcm.matiere, total: sql<number>`count(*)::int` })
    .from(qcm)
    .where(eq(qcm.actif, true))
    .groupBy(qcm.matiere);
  const generees = await db
    .select({ nom: matieres.nom, semestre: matieres.semestre, ordre: matieres.ordre, total: sql<number>`count(*)::int` })
    .from(questionsGenerees)
    .innerJoin(matieres, eq(matieres.id, questionsGenerees.matiereId))
    .where(and(eq(questionsGenerees.statut, "VALIDE"), eq(matieres.estActif, true)))
    .groupBy(matieres.nom, matieres.semestre, matieres.ordre);

  const liste = new Map<string, { nom: string; semestre: number | null; ordre: number; total: number }>();
  for (const g of generees) {
    const k = cle(g.nom);
    if (masquees.has(k)) continue;
    liste.set(k, { nom: g.nom, semestre: g.semestre, ordre: g.ordre, total: g.total });
  }
  for (const b of banque) {
    const nom = (b.nom ?? "").trim();
    const k = cle(nom);
    if (!nom || masquees.has(k)) continue;
    const existante = liste.get(k);
    if (existante) existante.total += b.total;
    else liste.set(k, { nom, semestre: null, ordre: 9999, total: b.total });
  }

  const resultat = Array.from(liste.values())
    .filter((m) => m.total > 0)
    .sort((a, b) => (a.semestre ?? 99) - (b.semestre ?? 99) || a.ordre - b.ordre || a.nom.localeCompare(b.nom, "fr"));
  return NextResponse.json({ matieres: resultat, total: resultat.reduce((s, m) => s + m.total, 0) });
}
