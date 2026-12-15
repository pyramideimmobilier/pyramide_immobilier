// Exports the corrections given with 👎 under the assistant's answers (collection assistant_feedback),
// to move them into lib/assistant-memo.ts (memoExamples) and scripts/test-assistant-phrases.mjs.
// LOCAL database by default; another one only with --uri. Prints Markdown, or JSON with --json.
// Run: node scripts/export-assistant-feedback.mjs [--json] [--since 2026-12-01] [--uri mongodb://127.0.0.1:27029/Pyramide-Immobilier]
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const mongoose = createRequire(path.join(root, "package.json"))("mongoose");
const args = process.argv.slice(2);
const option = (name) => args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const uri = option("--uri") ?? "mongodb://127.0.0.1:27029/Pyramide-Immobilier";
const since = option("--since");

await mongoose.connect(uri);
const rows = await mongoose.connection.db.collection("assistant_feedback")
  .find(since ? { createdAt: { $gte: new Date(`${since}T00:00:00Z`) } } : {})
  .project({ _id: 0, question: 1, answer: 1, correction: 1, intent: 1, role: 1, createdAt: 1 })
  .sort({ createdAt: 1 }).toArray();
await mongoose.disconnect();

if (args.includes("--json")) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  console.log(`# Corrections de l'assistant (${rows.length})\n`);
  for (const row of rows) {
    console.log(`- ${row.createdAt.toISOString().slice(0, 10)} · ${row.intent ?? "?"} · ${row.role}`);
    console.log(`  - Question : ${row.question}`);
    console.log(`  - Réponse donnée : ${row.answer.replace(/\s+/g, " ").slice(0, 300)}`);
    console.log(`  - Bonne réponse : ${row.correction}`);
    // Ready to paste into memoExamples, with a « when » to adjust by hand.
    console.log(`  - Mémo : { when: /…/u, question: ${JSON.stringify(row.question)}, expected: ${JSON.stringify(row.correction)} },`);
  }
}
