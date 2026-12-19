import { integer, pgTable, text, uuid } from "drizzle-orm/pg-core";

/** Domaines (table existante, créée par la migration 0008). Lecture seule ici. */
export const domaines = pgTable("domaines", {
  id: uuid("id").primaryKey(),
  slug: text("slug").notNull(),
  nom: text("nom").notNull(),
  ordre: integer("ordre").notNull().default(0),
});

/**
 * Filières autorisées par matière. Aucune ligne pour une matière = ouverte à toutes les filières.
 * Table créée automatiquement au premier usage (voir matieres.ts), aucune migration à lancer.
 */
export const matieresFilieres = pgTable("matieres_filieres", {
  matiereId: uuid("matiere_id").notNull(),
  filiere: text("filiere").notNull(),
});
