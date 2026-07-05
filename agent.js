// agent.js
// -----------------------------------------------------------------------
// Handles the "AI" part of the agent: turning a raw natural-language task
// string into a structured object { task, category, priority, deadline }.
//
// If OPENAI_API_KEY is set in .env, it calls the OpenAI Chat Completions
// API. Otherwise it falls back to a deterministic rule-based mock so the
// project runs out of the box with zero external dependencies/keys.
// -----------------------------------------------------------------------

import "dotenv/config";

const VALID_CATEGORIES = ["work", "study", "personal", "health", "other"];
const VALID_PRIORITIES = ["low", "medium", "high"];

/**
 * Main entry point: process a raw task string into structured JSON.
 * @param {string} inputText
 * @returns {Promise<{task: string, category: string, priority: string, deadline: string|null}>}
 */
export async function processTask(inputText) {
  if (!inputText || !inputText.trim()) {
    throw new Error("Task input cannot be empty.");
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (apiKey) {
    try {
      return await extractWithOpenAI(inputText, apiKey);
    } catch (err) {
      console.warn(
        `⚠️  OpenAI extraction failed (${err.message}). Falling back to mock processor.`
      );
      return mockExtract(inputText);
    }
  }

  // No API key configured -> use local mock processor.
  return mockExtract(inputText);
}

// -----------------------------------------------------------------------
// Real LLM extraction (OpenAI)
// -----------------------------------------------------------------------
async function extractWithOpenAI(inputText, apiKey) {
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const systemPrompt = `You are a task-parsing assistant. Extract structured data from a user's natural language task.
Return STRICTLY valid JSON with these exact keys, no extra text, no markdown fences:
{
  "task": string,                 // cleaned-up description of the task
  "category": "work" | "study" | "personal" | "health" | "other",
  "priority": "low" | "medium" | "high",
  "deadline": string | null       // ISO date (YYYY-MM-DD) if a deadline is implied, else null
}
Today's date is ${new Date().toISOString().slice(0, 10)}. Resolve relative dates like "tomorrow" or "this evening" against today's date.`;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: inputText },
      ],
      temperature: 0,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`OpenAI API error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const raw = data?.choices?.[0]?.message?.content;
  if (!raw) throw new Error("Empty response from OpenAI.");

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("OpenAI did not return valid JSON.");
  }

  return normalizeExtraction(parsed, inputText);
}

// -----------------------------------------------------------------------
// Mock / rule-based extraction (no API key needed)
// -----------------------------------------------------------------------
function mockExtract(inputText) {
  const text = inputText.trim();
  const lower = text.toLowerCase();

  return normalizeExtraction(
    {
      task: text,
      category: detectCategory(lower),
      priority: detectPriority(lower),
      deadline: detectDeadline(lower),
    },
    text
  );
}

function detectCategory(lower) {
  const rules = [
    { category: "work", keywords: ["report", "meeting", "client", "project", "qa", "email", "boss", "deadline at work", "presentation", "office"] },
    { category: "study", keywords: ["study", "exam", "revise", "learn", "dsa", "assignment", "homework", "read chapter", "course", "lecture"] },
    { category: "health", keywords: ["gym", "workout", "exercise", "doctor", "run", "yoga", "meditate", "health", "medicine", "checkup"] },
    { category: "personal", keywords: ["groceries", "buy", "shopping", "clean", "call", "family", "friend", "birthday", "personal", "cook", "laundry"] },
  ];

  for (const rule of rules) {
    if (rule.keywords.some((kw) => lower.includes(kw))) return rule.category;
  }
  return "other";
}

function detectPriority(lower) {
  const highKeywords = ["urgent", "asap", "immediately", "important", "critical", "today", "now"];
  const lowKeywords = ["sometime", "whenever", "eventually", "no rush", "someday"];

  if (highKeywords.some((kw) => lower.includes(kw))) return "high";
  if (lowKeywords.some((kw) => lower.includes(kw))) return "low";

  // Tasks with an explicit near-term deadline default to medium/high
  if (lower.includes("tomorrow") || lower.includes("this evening") || lower.includes("tonight")) {
    return "high";
  }

  return "medium";
}

function detectDeadline(lower) {
  const now = new Date();

  if (lower.includes("today") || lower.includes("this evening") || lower.includes("tonight")) {
    return now.toISOString().slice(0, 10);
  }

  if (lower.includes("tomorrow")) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  }

  const inHoursMatch = lower.match(/in (\d+)\s*hour/);
  if (inHoursMatch) {
    const d = new Date(now.getTime() + Number(inHoursMatch[1]) * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }

  const inDaysMatch = lower.match(/in (\d+)\s*day/);
  if (inDaysMatch) {
    const d = new Date(now);
    d.setDate(d.getDate() + Number(inDaysMatch[1]));
    return d.toISOString().slice(0, 10);
  }

  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  for (let i = 0; i < weekdays.length; i++) {
    if (lower.includes(weekdays[i])) {
      const d = nextWeekday(now, i);
      return d.toISOString().slice(0, 10);
    }
  }

  return null;
}

function nextWeekday(from, targetDay) {
  const d = new Date(from);
  const diff = (targetDay + 7 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d;
}

// -----------------------------------------------------------------------
// Shared validation / normalization so both paths return a clean shape
// -----------------------------------------------------------------------
function normalizeExtraction(parsed, fallbackText) {
  const category = VALID_CATEGORIES.includes(parsed.category) ? parsed.category : "other";
  const priority = VALID_PRIORITIES.includes(parsed.priority) ? parsed.priority : "medium";
  const task = typeof parsed.task === "string" && parsed.task.trim() ? parsed.task.trim() : fallbackText;
  const deadline = parsed.deadline && typeof parsed.deadline === "string" ? parsed.deadline : null;

  return { task, category, priority, deadline };
}
