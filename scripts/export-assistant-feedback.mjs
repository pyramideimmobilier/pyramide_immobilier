// Exports the answers marked 👎 under the assistant (collection assistant_feedback, type "flag"), each with its
// whole conversation, to read them again and fix the assistant (lib/assistant-memo.ts, scripts/test-assistant-phrases.mjs).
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
const db = mongoose.connection.db;
const rows = await db.collection("assistant_feedback")
  .find({ type: "flag", ...(since ? { createdAt: { $gte: new Date(`${since}T00:00:00Z`) } } : {}) })
  .project({ _id: 0, question: 1, answer: 1, intent: 1, role: 1, userId: 1, conversation: 1, createdAt: 1 })
  .sort({ createdAt: 1 }).toArray();
const users = new Map((await db.collection("users").find({ _id: { $in: rows.map((row) => row.userId).filter((id) => /^[a-f0-9]{24}$/.test(id ?? "")).map((id) => new mongoose.Types.ObjectId(id)) } }).project({ name: 1, email: 1 }).toArray())
  .map((user) => [String(user._id), user.name || user.email]));
await mongoose.disconnect();

if (args.includes("--json")) {
  console.log(JSON.stringify(rows.map((row) => ({ ...row, user: users.get(row.userId) })), null, 2));
} else {
  console.log(`# Réponses marquées 👎 (${rows.length})\n`);
  for (const row of rows) {
    console.log(`## ${row.createdAt.toISOString().slice(0, 16).replace("T", " ")} · ${users.get(row.userId) ?? row.role} · ${row.intent ?? "?"}\n`);
    for (const message of row.conversation ?? []) {
      const bad = message.question === row.question && message.answer === row.answer;
      console.log(`**Question :** ${message.question}\n`);
      console.log(`${bad ? "👎 **Réponse marquée :**" : "Réponse :"} ${message.answer.replace(/\s+/g, " ").slice(0, 600)}\n`);
    }
    console.log("---\n");
  }
}
