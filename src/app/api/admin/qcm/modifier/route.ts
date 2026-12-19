import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { qcm, qcmAdmin, qcmTentatives } from "@/db/schema";
import { isAdmin } from "@/lib/auth";
import { supprimerQuestions } from "@/lib/devoir";
import { UUID_RE, bonnesIndices, validerQuestion, type QuestionRow } from "@/lib/qcm";
import { chargerQuestions } from "@/lib/qcm-server";
import { assurerSchema, messageDetaille } from "@/lib/schema-securite";

const MAX_QUESTIONS = 200;
const MAX_SECTIONS = 20;

function nonAutorise() {
  return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
}

type Brute = Record<string, unknown>;

/** Le devoir tel que les étudiants le voient : réglages, sections et questions complètes. */
export async function GET(request: Request) {
  if (!(await isAdmin())) return nonAutorise();
  await assurerSchema();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Devoir invalide." }, { status: 400 });
  const [s] = await db.select().from(qcmAdmin).where(eq(qcmAdmin.id, id)).limit(1);
  if (!s) return NextResponse.json({ error: "Devoir introuvable." }, { status: 404 });

  const questions = await chargerQuestions(s.questionIds, s.id);
  const parId = new Map(questions.map((q) => [q.id, q]));
  const complete = (q: QuestionRow) => ({
    id: q.id,
    question: q.question,
    type: q.type,
    propositions: q.propositions,
    propositionsImages: q.propositionsImages ?? [],
    bonnes: bonnesIndices(q),
    explication: q.explication ?? "",
    points: q.points,
    penalite: q.penalite,
    mode: q.mode,
    imageId: q.imageId ?? null,
    obligatoire: q.obligatoire,
    niveau: q.niveau,
  });

  const sectionsStockees = Array.isArray(s.sections) ? s.sections : [];
  const dejaPlacees = new Set<string>();
  let sections = sectionsStockees.map((sec) => {
    const ids = (Array.isArray(sec.questionIds) ? sec.questionIds : []).map(String).filter((x) => parId.has(x));
    ids.forEach((x) => dejaPlacees.add(x));
    return { titre: String(sec.titre ?? ""), description: String(sec.description ?? ""), ids };
  });
  if (sections.length === 0) sections = [{ titre: "", description: "", ids: [] }];
  // Question du devoir absente des sections : rattachée à la dernière section.
  for (const qid of s.questionIds) {
    if (parId.has(qid) && !dejaPlacees.has(qid)) sections[sections.length - 1].ids.push(qid);
  }

  const [rendues] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(qcmTentatives)
    .where(and(eq(qcmTentatives.qcmAdminId, s.id), eq(qcmTentatives.statut, "TERMINE")));

  return NextResponse.json({
    devoir: { id: s.id, titre: s.titre, module: s.module, niveau: s.niveau, dureeMinutes: s.dureeMinutes, statut: s.statut, copies: rendues?.n ?? 0 },
    sections: sections.map((sec) => ({
      titre: sec.titre,
      description: sec.description,
      questions: sec.ids.map((qid) => complete(parId.get(qid)!)),
    })),
  });
}

const liste = (a: unknown[]) => (a.every((x) => !x) ? [] : a.map((x) => x ?? null));
const memeListe = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

function identique(ancien: QuestionRow, v: ReturnType<typeof validerQuestion>): boolean {
  return (
    ancien.question === v.question &&
    ancien.type === v.type &&
    memeListe(ancien.propositions, v.propositions) &&
    memeListe(bonnesIndices(ancien), v.bonnes) &&
    (ancien.explication ?? "") === v.explication &&
    ancien.points === v.points &&
    ancien.penalite === v.penalite &&
    ancien.mode === v.mode &&
    (ancien.imageId ?? null) === v.imageId &&
    memeListe(liste(ancien.propositionsImages ?? []), liste(v.propositionsImages))
  );
}

/**
 * Enregistre les modifications d'un devoir. Corps :
 * { id, titre?, dureeMinutes?, sections: [{ titre, description, questions: [{ id?, question, type, propositions, bonnes, explication, ... }] }] }
 * Une question inchangée garde son identifiant. Une question modifiée ou ajoutée est enregistrée comme
 * nouvelle question propre au devoir : la banque et les copies déjà rendues ne sont pas touchées.
 */
export async function PUT(request: Request) {
  if (!(await isAdmin())) return nonAutorise();
  await assurerSchema();
  const b = (await request.json().catch(() => null)) as Brute | null;
  const id = String(b?.id ?? "");
  if (!b || !UUID_RE.test(id)) return NextResponse.json({ error: "Devoir invalide." }, { status: 400 });
  const [s] = await db.select().from(qcmAdmin).where(eq(qcmAdmin.id, id)).limit(1);
  if (!s) return NextResponse.json({ error: "Devoir introuvable." }, { status: 404 });

  const titre = b.titre === undefined ? s.titre : String(b.titre).trim().slice(0, 120);
  if (!titre) return NextResponse.json({ error: "Le titre ne peut pas être vide." }, { status: 400 });
  const duree = b.dureeMinutes === undefined ? s.dureeMinutes : Math.round(Number(b.dureeMinutes));
  if (!Number.isFinite(duree) || duree < 1 || duree > 300) {
    return NextResponse.json({ error: "La durée doit être comprise entre 1 et 300 minutes." }, { status: 400 });
  }

  const sectionsIn = Array.isArray(b.sections) ? (b.sections as Brute[]).slice(0, MAX_SECTIONS) : [];
  const actuelles = await chargerQuestions(s.questionIds, s.id);
  const parId = new Map(actuelles.map((q) => [q.id, q]));

  type Prevu = { ancien?: QuestionRow; valide: ReturnType<typeof validerQuestion>; garder: boolean };
  const plan: { titre: string; description: string; items: Prevu[] }[] = [];
  let numero = 0;
  for (const sec of sectionsIn) {
    const items: Prevu[] = [];
    for (const it of Array.isArray(sec?.questions) ? (sec.questions as Brute[]) : []) {
      numero += 1;
      const ancien = typeof it.id === "string" ? parId.get(it.id) : undefined;
      let valide: ReturnType<typeof validerQuestion>;
      try {
        valide = validerQuestion({ ...it, matiere: ancien?.matiere || s.module, niveau: it.niveau || s.niveau || "L1", actif: false });
      } catch (e) {
        return NextResponse.json({ error: `Question ${numero} : ${e instanceof Error ? e.message : "invalide."}` }, { status: 400 });
      }
      items.push({ ancien, valide, garder: Boolean(ancien && identique(ancien, valide)) });
    }
    plan.push({ titre: String(sec?.titre ?? "").trim().slice(0, 120), description: String(sec?.description ?? "").trim().slice(0, 1000), items });
  }
  if (numero === 0) return NextResponse.json({ error: "Un devoir doit contenir au moins une question." }, { status: 400 });
  if (numero > MAX_QUESTIONS) return NextResponse.json({ error: `${MAX_QUESTIONS} questions maximum par devoir.` }, { status: 400 });

  // Nouvelles questions (ajoutées ou modifiées) : propres au devoir, hors banque.
  const aCreer = plan.flatMap((p) => p.items).filter((x) => !x.garder);
  let creees: QuestionRow[] = [];
  if (aCreer.length > 0) {
    creees = await db
      .insert(qcm)
      .values(aCreer.map((x) => ({ ...x.valide, actif: false })))
      .returning();
    if (creees.length !== aCreer.length) {
      await supprimerQuestions(creees.map((r) => r.id));
      return NextResponse.json({ error: "Enregistrement des questions incomplet, réessayez." }, { status: 500 });
    }
  }
  let curseur = 0;
  const sections = plan
    .map((p) => ({
      titre: p.titre,
      description: p.description,
      questionIds: p.items.map((x) => (x.garder ? x.ancien!.id : creees[curseur++].id)),
    }))
    .filter((sec) => sec.questionIds.length > 0);
  const ids = sections.flatMap((sec) => sec.questionIds);
  if (new Set(ids).size !== ids.length) {
    await supprimerQuestions(creees.map((r) => r.id));
    return NextResponse.json({ error: "Une même question apparaît deux fois dans le devoir." }, { status: 400 });
  }

  // Devoir déjà figé : on garde les anciennes questions dans la copie figée (les copies déjà rendues
  // en ont besoin) et on y ajoute les nouvelles.
  const patch: Partial<typeof qcmAdmin.$inferInsert> = { titre, dureeMinutes: duree, nbQuestions: ids.length, questionIds: ids, sections };
  if (s.figeAt) {
    const gelees = (s.snapshot as { questions?: Record<string, unknown> } | undefined)?.questions ?? {};
    const ajout = Object.fromEntries(creees.map((r) => [r.id, r]));
    patch.snapshot = { questions: { ...gelees, ...ajout } };
  }
  try {
    await db.update(qcmAdmin).set(patch).where(eq(qcmAdmin.id, id));
  } catch (e) {
    await supprimerQuestions(creees.map((r) => r.id));
    return NextResponse.json({ error: e instanceof Error ? messageDetaille(e) : "Enregistrement impossible." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, nbQuestions: ids.length, nouvelles: creees.length });
}
