/**
 * Smoke-test upload + ask against a running API.
 * Usage: node sample-docs/e2e-smoke.mjs [apiBase]
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API = process.argv[2] || "http://localhost:4000";
const email = `demo_${Date.now()}@example.com`;
const password = "DemoPass123!";

async function req(method, urlPath, { token, json, form } = {}) {
  const headers = {};
  let body;
  if (json) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  if (form) body = form;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${urlPath}`, { method, headers, body });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new Error(`${method} ${urlPath} -> ${res.status}: ${typeof data === "string" ? data : JSON.stringify(data)}`);
  }
  return data;
}

const questions = [
  "How many remote days can Engineering get per week?",
  "What is the home-office stipend amount?",
  "Are internet bills reimbursed?",
  "What is the CEO salary?",
];

async function main() {
  console.log("API", API);
  const health = await fetch(`${API}/health`);
  if (!health.ok) throw new Error("API /health failed — start backend first");

  const reg = await req("POST", "/api/auth/register", {
    json: { email, password, name: "Demo Tester" },
  });
  const token = reg.token;
  console.log("Registered", email);

  const pdfPath = path.join(__dirname, "acme-remote-work-policy.pdf");
  const mdPath = path.join(__dirname, "acme-remote-work-policy.md");
  const filePath = fs.existsSync(pdfPath) ? pdfPath : mdPath;
  const blob = new Blob([fs.readFileSync(filePath)], {
    type: filePath.endsWith(".pdf") ? "application/pdf" : "text/markdown",
  });
  const form = new FormData();
  form.append("file", blob, path.basename(filePath));
  form.append("title", "Acme Remote Work Policy");

  const uploaded = await req("POST", "/api/documents", { token, form });
  const docId = uploaded.document?.id || uploaded.id;
  console.log("Uploaded", path.basename(filePath), docId);

  let status = "PENDING";
  for (let i = 0; i < 40; i += 1) {
    const detail = await req("GET", `/api/documents/${docId}`, { token });
    status = detail.document?.status || detail.status;
    console.log(`status=${status}`);
    if (status === "READY" || status === "FAILED") break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (status !== "READY") throw new Error(`Document not READY: ${status}`);

  const session = await req("POST", "/api/chat/sessions", {
    token,
    json: { title: "Policy smoke test", documentId: docId },
  });
  const sessionId = session.session?.id || session.id;

  for (const q of questions) {
    const ans = await req("POST", "/api/chat/ask", {
      token,
      json: { sessionId, question: q, documentId: docId },
    });
    const message = ans.message || ans.answer || ans;
    console.log("\nQ:", q);
    console.log("A:", typeof message === "string" ? message : JSON.stringify(message, null, 2));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
