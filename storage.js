// storage.js
// -----------------------------------------------------------------------
// Handles all file-system persistence for tasks.
// Tasks are grouped into per-category JSON files under /tasks:
//   tasks/work.json, tasks/study.json, tasks/personal.json,
//   tasks/health.json, tasks/other.json
// -----------------------------------------------------------------------

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const TASKS_DIR = path.join(process.cwd(), "tasks");
const CATEGORIES = ["work", "study", "personal", "health", "other"];

// Priority weight used for sorting (higher number = more urgent)
const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };

/** Ensure /tasks directory exists. */
function ensureTasksDir() {
  if (!fs.existsSync(TASKS_DIR)) {
    fs.mkdirSync(TASKS_DIR, { recursive: true });
  }
}

function filePathFor(category) {
  const safeCategory = CATEGORIES.includes(category) ? category : "other";
  return path.join(TASKS_DIR, `${safeCategory}.json`);
}

/** Read a category file safely, returning [] if missing/corrupt. */
function readCategoryFile(category) {
  const filePath = filePathFor(category);
  if (!fs.existsSync(filePath)) return [];

  try {
    const raw = fs.readFileSync(filePath, "utf-8").trim();
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn(`⚠️  Could not parse ${filePath} (${err.message}). Starting fresh.`);
    return [];
  }
}

function writeCategoryFile(category, tasks) {
  const filePath = filePathFor(category);
  fs.writeFileSync(filePath, JSON.stringify(tasks, null, 2), "utf-8");
}

function sortByPriority(tasks) {
  return [...tasks].sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0));
}

/**
 * Save a structured task object to the correct category file.
 * Adds a unique id and createdAt timestamp.
 * @param {{task: string, category: string, priority: string, deadline: string|null}} parsedTask
 * @returns {object} the saved task (with id + timestamp)
 */
export function saveTask(parsedTask) {
  ensureTasksDir();

  const category = CATEGORIES.includes(parsedTask.category) ? parsedTask.category : "other";

  const fullTask = {
    id: crypto.randomUUID(),
    task: parsedTask.task,
    category,
    priority: parsedTask.priority,
    deadline: parsedTask.deadline || null,
    createdAt: new Date().toISOString(),
  };

  const existing = readCategoryFile(category);
  existing.push(fullTask);
  writeCategoryFile(category, sortByPriority(existing));

  return fullTask;
}

/** Read and combine tasks from every category file. */
export function getAllTasks() {
  ensureTasksDir();
  return CATEGORIES.flatMap((category) => readCategoryFile(category));
}

/**
 * Suggest the next task to work on: highest priority first,
 * then earliest deadline, then oldest created.
 */
export function suggestNextTask() {
  const all = getAllTasks();
  if (all.length === 0) return null;

  return sortByPriority(all).sort((a, b) => {
    const priorityDiff = (PRIORITY_WEIGHT[b.priority] || 0) - (PRIORITY_WEIGHT[a.priority] || 0);
    if (priorityDiff !== 0) return priorityDiff;

    // Earlier deadline wins; tasks with no deadline sort last
    if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
    if (a.deadline) return -1;
    if (b.deadline) return 1;

    return a.createdAt.localeCompare(b.createdAt);
  })[0];
}
