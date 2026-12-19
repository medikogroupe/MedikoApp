import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { matieres } from "@/db/schema";
import { empreinte } from "@/lib/generation";
import { matieresFilieres } from "@/lib/matieres-schema";

let pret: Promise<void> | null = null;

/** Crée la table des filières par matière si elle n'existe pas (aucune migration à lancer). */
export function assurerMatieres(): Promise<void> {
  if (!pret) {
    pret = (async () => {
      await db.execute(sql`create table if not exists matieres_filieres (
        matiere_id uuid not null references matieres(id) on delete cascade,
        filiere text not null,
        primary key (matiere_id, filiere)
      )`);
    })().catch((e) => {
      pret = null;
      throw e;
    });
  }
  return pret;
}

/** Clé de comparaison d'un nom de matière : sans accents, majuscules ni ponctuation. */
export function cle(nom: string): string {
  return empreinte(nom).norm;
}

export function slugifier(nom: string): string {
  return (
    nom
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "matiere"
  );
}

/**
 * Matières que cette filière ne doit pas voir : matières désactivées, et matières réservées
 * à d'autres filières. Les matières sans restriction restent visibles par tous.
 */
export async function nomsMasques(filiere: string): Promise<Set<string>> {
  await assurerMatieres();
  const masques = new Set<string>();
  const inactives = await db.select({ nom: matieres.nom }).from(matieres).where(eq(matieres.estActif, false));
  inactives.forEach((m) => masques.add(cle(m.nom)));

  const restrictions = await db
    .select({ id: matieres.id, nom: matieres.nom, filiere: matieresFilieres.filiere })
    .from(matieres)
    .innerJoin(matieresFilieres, eq(matieresFilieres.matiereId, matieres.id));
  const parMatiere = new Map<string, { nom: string; filieres: string[] }>();
  for (const r of restrictions) {
    const e: { nom: string; filieres: string[] } = parMatiere.get(r.id) ?? { nom: r.nom, filieres: [] };
    e.filieres.push(r.filiere);
    parMatiere.set(r.id, e);
  }
  parMatiere.forEach((e) => {
    if (!e.filieres.includes(filiere)) masques.add(cle(e.nom));
  });
  return masques;
}
