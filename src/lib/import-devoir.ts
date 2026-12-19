/**
 * Lecture tolérante d'un devoir au format JSON, même s'il n'a pas été exporté depuis MEDIKO+.
 * Il suffit d'un titre et d'une liste de questions ; chaque question a un énoncé, des propositions,
 * une bonne réponse (texte, lettre A/B/C, numéro ou plusieurs) et, si possible, une explication.
 */

type Obj = Record<string, unknown>;

export type DevoirNormalise = {
  format: "mediko-devoir-v1";
  devoir: Obj;
  questions: Obj[];
  sections: never[];
  images: never[];
  avertissements: string[];
};

const estObjet = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);

/** « Bonne Réponse », « bonne_reponse » et « bonneReponse » sont la même clé. */
const cle = (k: string) =>
  k
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Texte comparable : sans accents, majuscules ni ponctuation superflue. */
const comparable = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;:!?]+$/, "");

function lire(o: Obj, noms: string[]): unknown {
  const table = new Map<string, string>();
  for (const k of Object.keys(o)) table.set(cle(k), k);
  for (const n of noms) {
    const k = table.get(cle(n));
    if (k !== undefined && o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  }
  return undefined;
}

const CLES_QUESTIONS = ["questions", "items", "qcm", "quiz", "exercices", "liste", "data"];
const CLES_TITRE = ["titre", "title", "nom", "name", "intitule", "libelle", "sujet"];
const CLES_MODULE = ["module", "matiere", "subject", "discipline", "cours"];
const CLES_DUREE = ["dureeMinutes", "duree", "duration", "dureeEnMinutes", "tempsMinutes", "timeLimit", "temps"];
const CLES_ENONCE = ["question", "enonce", "intitule", "text", "texte", "libelle", "q", "label", "titre"];
const CLES_OPTIONS = ["options", "propositions", "choix", "choices", "reponses", "answers", "answerOptions", "possibilites", "items"];
const CLES_BONNE = [
  "bonnes_reponses", "bonnesReponses", "bonnes", "bonne_reponse", "bonneReponse", "reponse_correcte", "reponseCorrecte",
  "reponses_correctes", "reponsesCorrectes", "correct_answer", "correctAnswer", "correct_answers", "correctAnswers",
  "answer", "reponse", "correct", "solution", "solutions", "bonneOption", "bonnechoix",
];
const CLES_INDEX_BONNE = ["correctIndex", "answerIndex", "indexBonneReponse", "indexReponse", "correct_index", "bonneIndex"];
const CLES_EXPLICATION = ["explication", "explanation", "justification", "commentaire", "comment", "rationale", "correction", "remarque", "feedback"];
const CLES_TEXTE_OPTION = ["texte", "text", "label", "libelle", "value", "valeur", "option", "intitule", "contenu", "reponse", "answer", "choix"];
const CLES_DRAPEAU = ["correct", "correcte", "estCorrecte", "isCorrect", "bonne", "bonneReponse", "right", "valid", "vrai"];

function texteDe(x: unknown): string {
  if (typeof x === "string") return x.trim();
  if (typeof x === "number" || typeof x === "boolean") return String(x);
  if (estObjet(x)) return texteDe(lire(x, CLES_TEXTE_OPTION));
  return "";
}

const estVrai = (v: unknown) => v === true || v === 1 || (typeof v === "string" && /^(true|vrai|oui|yes|1)$/i.test(v.trim()));
const lettre = (i: number) => String.fromCharCode(65 + i);

type Options = { textes: string[]; etiquettes: string[]; marquees: number[] };

function lireOptions(q: Obj): Options | null {
  const brut = lire(q, CLES_OPTIONS);
  if (Array.isArray(brut)) {
    const textes: string[] = [];
    const marquees: number[] = [];
    brut.forEach((o, i) => {
      textes.push(texteDe(o));
      if (estObjet(o) && estVrai(lire(o, CLES_DRAPEAU))) marquees.push(i);
    });
    return { textes, etiquettes: textes.map((_, i) => lettre(i)), marquees };
  }
  if (estObjet(brut)) {
    const entrees = Object.entries(brut);
    return { textes: entrees.map(([, v]) => texteDe(v)), etiquettes: entrees.map(([k]) => k.trim().toUpperCase()), marquees: [] };
  }
  return null;
}

type Jeton = { genre: "idx"; i: number } | { genre: "num"; n: number };

/** Transforme la valeur de la « bonne réponse » en indices (0 = première proposition). */
function resoudre(valeur: unknown, o: Options, numeroSeulement = false): { indices: number[] } | { erreur: string } {
  const jetons: Jeton[] = [];
  const inconnus: string[] = [];

  const parTexte = (s: string): number => {
    const c = comparable(s);
    return c === "" ? -1 : o.textes.findIndex((t) => comparable(t) === c);
  };

  const traiter = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(traiter);
    if (typeof v === "boolean") {
      const i = o.textes.findIndex((t) => (v ? /^(vrai|true|oui|yes)$/i : /^(faux|false|non|no)$/i).test(comparable(t)));
      if (i >= 0) jetons.push({ genre: "idx", i });
      else inconnus.push(String(v));
      return;
    }
    if (typeof v === "number") return void jetons.push({ genre: "num", n: v });
    if (estObjet(v)) return traiter(texteDe(v));
    if (typeof v !== "string") return;
    const s = v.trim();
    if (!s) return;
    if (numeroSeulement && /^\d+$/.test(s)) return void jetons.push({ genre: "num", n: Number(s) });
    const direct = parTexte(s);
    if (direct >= 0) return void jetons.push({ genre: "idx", i: direct });
    for (const morceau of s.split(/\s*[;|+]\s*|\s*,\s*|\s+et\s+/i)) {
      const m = morceau.trim();
      if (!m) continue;
      const t = parTexte(m);
      if (t >= 0) {
        jetons.push({ genre: "idx", i: t });
        continue;
      }
      const lettreSeule = /^([A-Za-z])\s*[.)]?$/.exec(m);
      if (lettreSeule) {
        const l = lettreSeule[1].toUpperCase();
        const parEtiquette = o.etiquettes.indexOf(l);
        const i = parEtiquette >= 0 ? parEtiquette : l.charCodeAt(0) - 65;
        if (i >= 0 && i < o.textes.length) {
          jetons.push({ genre: "idx", i });
          continue;
        }
      }
      if (/^\d+$/.test(m)) {
        jetons.push({ genre: "num", n: Number(m) });
        continue;
      }
      // « B. Texte de la proposition » : on retire l'étiquette puis on compare le texte.
      const apres = /^[A-Za-z0-9]\s*[.)]\s*(.+)$/.exec(m);
      const t2 = apres ? parTexte(apres[1]) : -1;
      if (t2 >= 0) jetons.push({ genre: "idx", i: t2 });
      else inconnus.push(m);
    }
  };
  traiter(valeur);

  if (inconnus.length > 0) {
    return { erreur: `bonne réponse introuvable parmi les propositions (« ${inconnus[0]} »).` };
  }
  const nums = jetons.filter((j): j is { genre: "num"; n: number } => j.genre === "num").map((j) => j.n);
  let decalage = 0;
  // Numéros : on lit 0 comme première proposition ; si un numéro sort des limites mais que tous
  // tiennent entre 1 et N, le fichier numérote à partir de 1.
  if (nums.some((n) => n < 0 || n >= o.textes.length)) {
    if (nums.every((n) => n >= 1 && n <= o.textes.length)) decalage = 1;
    else return { erreur: `numéro de bonne réponse hors limites (${nums.join(", ")}) pour ${o.textes.length} propositions.` };
  }
  const indices = jetons.map((j) => (j.genre === "idx" ? j.i : j.n - decalage));
  const uniques = Array.from(new Set(indices)).sort((a, b) => a - b);
  if (uniques.length === 0) return { erreur: "bonne réponse manquante." };
  return { indices: uniques };
}

/** liste = les questions ; sources = objets où chercher le titre, la durée, etc. (le plus proche d'abord). */
function trouverConteneur(brut: unknown): { liste: unknown[]; sources: Obj[] } | null {
  if (Array.isArray(brut)) return { liste: brut, sources: [] };
  if (!estObjet(brut)) return null;
  const candidats: Obj[] = [brut];
  for (const k of ["devoir", "quiz", "examen", "exam", "questionnaire", "data", "contenu"]) {
    const v = lire(brut, [k]);
    if (estObjet(v)) candidats.push(v);
  }
  for (const c of candidats) {
    for (const k of CLES_QUESTIONS) {
      const v = lire(c, [k]);
      if (Array.isArray(v) && v.length > 0 && v.every(estObjet)) {
        return { liste: v, sources: [c, ...candidats.filter((x) => x !== c)] };
      }
    }
  }
  return null;
}

const NIVEAUX = ["L1", "L2", "L3", "M1", "M2"];

export function normaliserDevoir(brut: unknown, nomFichier = ""): DevoirNormalise {
  const trouve = trouverConteneur(brut);
  if (!trouve) {
    throw new Error(
      "Aucune liste de questions trouvée. Le fichier doit contenir un titre et un tableau « questions » (chaque question avec question, options, bonne réponse et explication).",
    );
  }
  const { liste, sources } = trouve;
  const avertissements: string[] = [];

  const cherche = (noms: string[]): unknown => {
    for (const source of sources) {
      const v = lire(source, noms);
      if (v !== undefined) return v;
    }
    return undefined;
  };

  let titre = texteDe(cherche(CLES_TITRE));
  if (!titre) {
    titre = nomFichier.replace(/\.json$/i, "").replace(/[_-]+/g, " ").trim() || "Devoir importé";
    avertissements.push(`Aucun titre dans le fichier : « ${titre} » a été utilisé.`);
  }
  const moduleNom = texteDe(cherche(CLES_MODULE)) || "Général";

  const dureeBrute = cherche(CLES_DUREE);
  const duree = typeof dureeBrute === "number" ? dureeBrute : typeof dureeBrute === "string" ? parseInt(dureeBrute, 10) : NaN;

  const devoir: Obj = { titre: titre.slice(0, 120), module: moduleNom };
  if (Number.isFinite(duree) && duree > 0) devoir.dureeMinutes = duree;
  const consignes = texteDe(cherche(["consignes", "instructions", "description"]));
  if (consignes) devoir.consignes = consignes;
  const niveau = texteDe(cherche(["niveau", "level"])).toUpperCase();
  if (NIVEAUX.includes(niveau)) devoir.niveau = niveau;

  const erreurs: string[] = [];
  const questions: Obj[] = [];
  let sansExplication = 0;

  liste.forEach((item, idx) => {
    const n = idx + 1;
    const q = item as Obj;
    const enonce = texteDe(lire(q, CLES_ENONCE));
    if (!enonce) return void erreurs.push(`Question ${n} : énoncé introuvable (clé « question » attendue).`);

    const o = lireOptions(q);
    if (!o || o.textes.filter(Boolean).length < 2) {
      return void erreurs.push(`Question ${n} : au moins 2 propositions attendues (clé « options »).`);
    }
    if (o.textes.length > 8) return void erreurs.push(`Question ${n} : 8 propositions maximum.`);

    const valeurIndex = lire(q, CLES_INDEX_BONNE);
    const valeurBonne = valeurIndex ?? lire(q, CLES_BONNE);
    let indices: number[];
    if (valeurBonne !== undefined) {
      const r = resoudre(valeurBonne, o, valeurIndex !== undefined);
      if ("erreur" in r) return void erreurs.push(`Question ${n} : ${r.erreur}`);
      indices = r.indices;
    } else if (o.marquees.length > 0) {
      indices = o.marquees;
    } else {
      return void erreurs.push(`Question ${n} : bonne réponse manquante (clé « bonne_reponse » attendue).`);
    }

    const explication = texteDe(lire(q, CLES_EXPLICATION));
    if (!explication) sansExplication += 1;

    const typeBrut = texteDe(lire(q, ["type"])).toUpperCase();
    let type: "QCU" | "QCM" | "QCD" = indices.length > 1 ? "QCM" : "QCU";
    if (typeBrut === "QCD" || /VRAI|TRUE/.test(typeBrut)) type = "QCD";
    else if (typeBrut === "QCM" || /MULTI/.test(typeBrut)) type = "QCM";
    if (type !== "QCM" && indices.length > 1) type = "QCM";

    const sortie: Obj = {
      question: enonce,
      type,
      propositions: o.textes,
      bonnes: indices,
      explication,
      matiere: moduleNom,
      actif: false,
    };
    const points = Number(lire(q, ["points", "bareme", "score", "note"]));
    if (Number.isFinite(points) && points > 0 && points <= 100) sortie.points = points;
    const niv = texteDe(lire(q, ["niveau", "level"])).toUpperCase();
    if (NIVEAUX.includes(niv)) sortie.niveau = niv;
    questions.push(sortie);
  });

  if (erreurs.length > 0) {
    const plus = erreurs.length > 5 ? `\n… et ${erreurs.length - 5} autre(s) problème(s).` : "";
    throw new Error(erreurs.slice(0, 5).join("\n") + plus);
  }
  if (sansExplication > 0) avertissements.push(`${sansExplication} question(s) sans explication : vous pouvez les compléter avec Modifier.`);

  return { format: "mediko-devoir-v1", devoir, questions, sections: [], images: [], avertissements };
}
