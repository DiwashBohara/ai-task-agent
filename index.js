#!/usr/bin/env node
// index.js
// -----------------------------------------------------------------------
// Main CLI entry point.
//
// Usage:
//   node index.js "Finish QA report by tomorrow"
// -----------------------------------------------------------------------

import { processTask } from "./agent.js";
import { saveTask, suggestNextTask } from "./storage.js";

async function main() {
  const input = process.argv.slice(2).join(" ").trim();

  if (!input) {
    console.error("❌ Missing input.\n\nUsage:\n  node index.js \"Finish QA report by tomorrow\"");
    process.exit(1);
  }

  try {
    console.log(`🧠 Processing task: "${input}"\n`);

    const parsed = await processTask(input);
    const saved = saveTask(parsed);

    console.log("✅ Task saved:");
    console.log(JSON.stringify(saved, null, 2));

    const next = suggestNextTask();
    if (next) {
      console.log(`\n👉 Suggested next task: "${next.task}" [${next.priority} priority${next.deadline ? `, due ${next.deadline}` : ""}]`);
    }
  } catch (err) {
    console.error(`❌ Error: ${err.message}`);
    process.exit(1);
  }
}

main();
