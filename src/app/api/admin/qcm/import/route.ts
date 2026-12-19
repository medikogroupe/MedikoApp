import { NextResponse } from "next/server";
import { db } from "@/db";
import { qcm, qcmAdmin, qcmImages } from "@/db/schema";
import { isAdmin } from "@/lib/auth";
import { FILIERES } from "@/lib/constants";
import { normaliserDevoir } from "@/lib/import-devoir";
import { validerQuestion } from "@/lib/qcm";

/**
 * Importe un devoir. Deux formats acceptés :
 * - l'export de MEDIKO+ (format « mediko-devoir-v1 »), traité comme avant ;
 * - n'importe quel JSON ayant un titre et des questions (question, options, bonne réponse, explication),
 *   même s'il n'a pas été exporté depuis MEDIKO+. Les questions restent propres au devoir (hors banque).
 * Le devoir est créé clôturé : l'admin le relit, le modifie si besoin, puis le réactive.
 * En-tête optionnel « x-nom-fichier » : sert de titre quand le fichier n'en contient pas.
 */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  let b = await request.json().catch(() => null);
  if (b === null || typeof b !== "object") {
    return NextResponse.json({ error: "Ce fichier n'est pas un JSON valide." }, { status: 400 });
  }

  let avertissements: string[] = [];
  if (b.format !== "mediko-devoir-v1") {
    let nomFichier = "";
    try {
      nomFichier = decodeURIComponent(request.headers.get("x-nom-fichier") ?? "");
    } catch {
      nomFichier = "";
    }
    try {
      const n = normaliserDevoir(b, nomFichier);
      avertissements = n.avertissements;
      b = n;
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Fichier non reconnu." }, { status: 400 });
    }
  }
  if (!b || !Array.isArray(b.questions)) {
    return NextResponse.json({ error: "Fichier non reconnu : il doit contenir un titre et une liste de questions." }, { status: 400 });
  }
  if (b.questions.length === 0 || b.questions.length > 300) {
    return NextResponse.json({ error: "Un devoir doit contenir entre 1 et 300 questions." }, { status: 400 });
  }
  const d = b.devoir ?? {};
  const moduleDefaut = String(d.module ?? "").trim();

  // 1) Vérification de toutes les questions avant d'écrire quoi que ce soit.
  try {
    b.questions.forEach((q: Record<string, unknown>, i: number) => {
      try {
        validerQuestion({ ...q, matiere: q.matiere || moduleDefaut });
      } catch (e) {
        throw new Error(`Question ${i + 1} : ${e instanceof Error ? e.message : "invalide."}`);
      }
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Question invalide." }, { status: 400 });
  }

  // 2) Images : copiées avec de nouveaux identifiants.
  const nouvellesImages = new Map<string, string>();
  for (const img of Array.isArray(b.images) ? b.images.slice(0, 600) : []) {
    if (!img || typeof img.id !== "string" || typeof img.mime !== "string" || typeof img.contenu !== "string") continue;
    const [row] = await db.insert(qcmImages).values({ mime: img.mime, contenu: img.contenu }).returning({ id: qcmImages.id });
    nouvellesImages.set(img.id, row.id);
  }
  const remap = (x: unknown) => (typeof x === "string" && nouvellesImages.has(x) ? nouvellesImages.get(x)! : null);

  // 3) Questions dans la banque.
  const valides = b.questions.map((q: Record<string, unknown>) =>
    validerQuestion({
      ...q,
      matiere: q.matiere || moduleDefaut,
      imageId: remap(q.imageId),
      propositionsImages: Array.isArray(q.propositionsImages) ? q.propositionsImages.map(remap) : [],
    }),
  );
  const crees = await db.insert(qcm).values(valides).returning({ id: qcm.id });
  const ids = crees.map((r) => r.id);

  // 4) Sections et devoir (clôturé).
  const sectionsIn = Array.isArray(b.sections) ? b.sections : [];
  const sections =
    sectionsIn.length > 0
      ? sectionsIn.slice(0, 20).map((sec: Record<string, unknown>) => ({
          titre: String(sec?.titre ?? "").slice(0, 120),
          description: String(sec?.description ?? "").slice(0, 500),
          questionIds: (Array.isArray(sec?.questions) ? sec.questions : [])
            .map(Number)
            .filter((n: number) => Number.isInteger(n) && n >= 0 && n < ids.length)
            .map((n: number) => ids[n]),
        }))
      : [{ titre: "", description: "", questionIds: ids }];

  const filieres = Array.isArray(d.filieres)
    ? d.filieres.map(String).filter((f: string) => (FILIERES as readonly string[]).includes(f))
    : [];
  const [row] = await db
    .insert(qcmAdmin)
    .values({
      titre: String(d.titre || "Devoir importé").slice(0, 120),
      module: moduleDefaut || String(valides[0].matiere),
      dureeMinutes: Math.min(Math.max(Number(d.dureeMinutes) || 30, 1), 300),
      nbQuestions: ids.length,
      dateLancement: new Date(),
      statut: "CLOTURE",
      filieres,
      questionIds: ids,
      sortiesMax: Math.min(Math.max(Math.round(Number(d.sortiesMax)) || 0, 0), 50),
      melanger: d.melanger === undefined ? true : Boolean(d.melanger),
      niveau: ["L1", "L2", "L3", "M1", "M2"].includes(String(d.niveau ?? "")) ? String(d.niveau) : "",
      consignes: String(d.consignes ?? "").slice(0, 2000),
      sections,
    })
    .returning();
  return NextResponse.json({ session: row, nbQuestions: ids.length, titre: row.titre, avertissements });
}
