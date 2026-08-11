const METHODS = ["GET", "PUT", "POST", "DELETE", "HEAD"];

let activeMode = "single";
let activeEditor = "json";

// ─────────────────────────────────────────────────────────────
// Theme Toggle
// ─────────────────────────────────────────────────────────────

function getSystemTheme() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("theme", theme);
}

function initTheme() {
  const saved = localStorage.getItem("theme");
  if (saved) {
    setTheme(saved);
  }
  // If no saved preference, let CSS handle it via prefers-color-scheme
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || getSystemTheme();
  const next = current === "dark" ? "light" : "dark";
  setTheme(next);
}

// Initialize theme immediately to prevent flash
initTheme();

// Default CORS rule template
const DEFAULT_RULES = [
  {
    AllowedHeaders: ["*"],
    AllowedMethods: ["GET", "HEAD"],
    AllowedOrigins: ["https://example.com"],
    MaxAgeSeconds: 3600
  }
];

// ─────────────────────────────────────────────────────────────
// Utility functions
// ─────────────────────────────────────────────────────────────

function $(id) {
  return document.getElementById(id);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "html") node.innerHTML = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (typeof child === "string") node.appendChild(document.createTextNode(child));
    else node.appendChild(child);
  }
  return node;
}

function splitList(value) {
  return value.split(",").map((v) => v.trim()).filter(Boolean);
}

function credentialsPayload() {
  return {
    endpoint: $("endpoint").value.trim(),
    region: $("region").value.trim() || undefined,
    forcePathStyle: $("forcePathStyle").checked,
    accessKeyId: $("accessKeyId").value.trim(),
    secretAccessKey: $("secretAccessKey").value,
  };
}

async function callApi(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ success: false, error: { message: "Invalid response from server." } }));
}

// ─────────────────────────────────────────────────────────────
// JSON Editor
// ─────────────────────────────────────────────────────────────

const jsonTextarea = $("cors-json");
const lineNumbers = $("line-numbers");
const jsonError = $("json-error");

function updateLineNumbers() {
  const lines = jsonTextarea.value.split("\n").length;
  lineNumbers.innerHTML = Array.from({ length: lines }, (_, i) => 
    `<span>${i + 1}</span>`
  ).join("");
}

function setJsonValue(rules) {
  jsonTextarea.value = JSON.stringify(rules, null, 2);
  updateLineNumbers();
  validateJson();
}

function getJsonValue() {
  try {
    const parsed = JSON.parse(jsonTextarea.value);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return null;
  }
}

function validateJson() {
  try {
    JSON.parse(jsonTextarea.value);
    jsonError.textContent = "";
    return true;
  } catch (e) {
    jsonError.textContent = `Invalid JSON: ${e.message}`;
    return false;
  }
}

jsonTextarea.addEventListener("input", () => {
  updateLineNumbers();
  validateJson();
});

jsonTextarea.addEventListener("scroll", () => {
  lineNumbers.scrollTop = jsonTextarea.scrollTop;
});

jsonTextarea.addEventListener("keydown", (e) => {
  // Tab key inserts spaces instead of changing focus
  if (e.key === "Tab") {
    e.preventDefault();
    const start = jsonTextarea.selectionStart;
    const end = jsonTextarea.selectionEnd;
    jsonTextarea.value = jsonTextarea.value.substring(0, start) + "  " + jsonTextarea.value.substring(end);
    jsonTextarea.selectionStart = jsonTextarea.selectionEnd = start + 2;
    updateLineNumbers();
  }
});

// Copy button
$("copy-btn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(jsonTextarea.value);
    const btn = $("copy-btn");
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    setTimeout(() => {
      btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
    }, 1500);
  } catch {}
});

// ─────────────────────────────────────────────────────────────
// Visual Editor
// ─────────────────────────────────────────────────────────────

function createRuleRow(rule = {}, index = 0) {
  const row = el("div", { class: "rule-row" });

  // Header with rule number and delete button
  const header = el("div", { class: "rule-header" });
  header.appendChild(el("span", { class: "rule-title", text: `Rule ${index + 1}` }));
  const deleteBtn = el("button", { class: "icon-btn danger", title: "Remove rule" });
  deleteBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
  deleteBtn.addEventListener("click", () => {
    row.remove();
    renumberRules();
    syncVisualToJson();
  });
  header.appendChild(deleteBtn);
  row.appendChild(header);

  // Methods field
  const methodsField = el("div", { class: "field" });
  methodsField.appendChild(el("label", { text: "Allowed Methods" }));
  const methodsGrid = el("div", { class: "methods-grid" });
  for (const method of METHODS) {
    const checked = (rule.AllowedMethods || []).includes(method);
    const chip = el("label", { class: `method-chip ${checked ? "selected" : ""}` });
    const input = el("input", { type: "checkbox", value: method });
    input.checked = checked;
    input.addEventListener("change", () => {
      chip.classList.toggle("selected", input.checked);
      syncVisualToJson();
    });
    chip.appendChild(input);
    chip.appendChild(document.createTextNode(method));
    methodsGrid.appendChild(chip);
  }
  methodsField.appendChild(methodsGrid);
  row.appendChild(methodsField);

  // Origins field
  const originsField = el("div", { class: "field" });
  originsField.appendChild(el("label", { text: "Allowed Origins" }));
  const originsInput = el("input", {
    type: "text",
    class: "rule-origins",
    placeholder: "https://example.com, https://app.example.com",
    value: (rule.AllowedOrigins || []).join(", "),
  });
  originsInput.addEventListener("input", syncVisualToJson);
  originsField.appendChild(originsInput);
  row.appendChild(originsField);

  // Headers field
  const headersField = el("div", { class: "field" });
  headersField.appendChild(el("label", { text: "Allowed Headers" }));
  const headersInput = el("input", {
    type: "text",
    class: "rule-headers",
    placeholder: "*",
    value: (rule.AllowedHeaders || []).join(", "),
  });
  headersInput.addEventListener("input", syncVisualToJson);
  headersField.appendChild(headersInput);
  row.appendChild(headersField);

  // Expose Headers field
  const exposeField = el("div", { class: "field" });
  exposeField.appendChild(el("label", { text: "Expose Headers" }));
  const exposeInput = el("input", {
    type: "text",
    class: "rule-expose",
    placeholder: "ETag, Content-Length",
    value: (rule.ExposeHeaders || []).join(", "),
  });
  exposeInput.addEventListener("input", syncVisualToJson);
  exposeField.appendChild(exposeInput);
  row.appendChild(exposeField);

  // Max Age field
  const maxAgeField = el("div", { class: "field" });
  maxAgeField.appendChild(el("label", { text: "Max Age (seconds)" }));
  const maxAgeInput = el("input", {
    type: "number",
    class: "rule-maxage",
    min: "0",
    placeholder: "3600",
    value: rule.MaxAgeSeconds ?? "",
  });
  maxAgeInput.addEventListener("input", syncVisualToJson);
  maxAgeField.appendChild(maxAgeInput);
  row.appendChild(maxAgeField);

  return row;
}

function renumberRules() {
  const rows = document.querySelectorAll("#rules-container .rule-row");
  rows.forEach((row, i) => {
    const title = row.querySelector(".rule-title");
    if (title) title.textContent = `Rule ${i + 1}`;
  });
}

function addRule(rule = {}) {
  const container = $("rules-container");
  const index = container.querySelectorAll(".rule-row").length;
  container.appendChild(createRuleRow(rule, index));
  syncVisualToJson();
}

function clearRules() {
  $("rules-container").innerHTML = "";
}

function collectRulesFromVisual() {
  const rows = document.querySelectorAll("#rules-container .rule-row");
  const rules = [];
  for (const row of rows) {
    const methods = [...row.querySelectorAll(".methods-grid input:checked")].map((i) => i.value);
    const origins = splitList(row.querySelector(".rule-origins").value);
    const headers = splitList(row.querySelector(".rule-headers").value);
    const expose = splitList(row.querySelector(".rule-expose").value);
    const maxAgeRaw = row.querySelector(".rule-maxage").value;

    if (methods.length === 0 && origins.length === 0) continue;

    const rule = {
      AllowedMethods: methods,
      AllowedOrigins: origins,
    };
    if (headers.length) rule.AllowedHeaders = headers;
    if (expose.length) rule.ExposeHeaders = expose;
    if (maxAgeRaw !== "") rule.MaxAgeSeconds = Number(maxAgeRaw);
    rules.push(rule);
  }
  return rules;
}

function syncVisualToJson() {
  const rules = collectRulesFromVisual();
  setJsonValue(rules.length ? rules : []);
}

function syncJsonToVisual() {
  const rules = getJsonValue();
  if (!rules) return;
  clearRules();
  rules.forEach((rule) => addRule(rule));
}

// ─────────────────────────────────────────────────────────────
// Editor Toggle
// ─────────────────────────────────────────────────────────────

function switchEditor(editor) {
  activeEditor = editor;
  document.querySelectorAll(".toggle-btn").forEach((b) => 
    b.classList.toggle("active", b.dataset.editor === editor)
  );
  $("json-editor").classList.toggle("active", editor === "json");
  $("visual-editor").classList.toggle("active", editor === "visual");

  // Sync data when switching
  if (editor === "visual") {
    syncJsonToVisual();
  } else {
    syncVisualToJson();
  }
}

document.querySelectorAll(".toggle-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchEditor(btn.dataset.editor));
});

// ─────────────────────────────────────────────────────────────
// Mode Toggle (Single / Bulk)
// ─────────────────────────────────────────────────────────────

function switchMode(mode) {
  activeMode = mode;
  document.querySelectorAll(".mode-btn").forEach((b) => 
    b.classList.toggle("active", b.dataset.mode === mode)
  );
  $("single-bucket").classList.toggle("active", mode === "single");
  $("bulk-buckets").classList.toggle("active", mode === "bulk");
  $("btn-get").style.display = mode === "single" ? "" : "none";
}

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchMode(btn.dataset.mode));
});

// ─────────────────────────────────────────────────────────────
// Credentials Toggle
// ─────────────────────────────────────────────────────────────

const credsToggle = $("creds-toggle");
const credsContent = $("creds-content");
let credsOpen = false;

credsToggle.addEventListener("click", () => {
  credsOpen = !credsOpen;
  credsToggle.classList.toggle("open", credsOpen);
  credsContent.classList.toggle("open", credsOpen);
});

// ─────────────────────────────────────────────────────────────
// Result Panel
// ─────────────────────────────────────────────────────────────

function showResult(data) {
  const section = $("result-section");
  const pre = $("result");
  section.style.display = "block";
  pre.textContent = typeof data === "string" ? data : JSON.stringify(data, null, 2);
}

$("close-result").addEventListener("click", () => {
  $("result-section").style.display = "none";
});

// ─────────────────────────────────────────────────────────────
// API Actions
// ─────────────────────────────────────────────────────────────

function getRules() {
  // Always read from JSON editor as source of truth
  const rules = getJsonValue();
  if (!rules || rules.length === 0) {
    showResult("Add at least one valid CORS rule first.");
    return null;
  }
  return rules;
}

$("btn-get").addEventListener("click", async () => {
  const bucket = $("bucket").value.trim();
  if (!bucket) return showResult("Enter a bucket name first.");
  showResult("Fetching CORS configuration...");

  const result = await callApi("/api/cors/get", { ...credentialsPayload(), bucket });
  showResult(result);

  if (result.success && result.configured && result.rules?.length) {
    setJsonValue(result.rules);
    if (activeEditor === "visual") syncJsonToVisual();
  }
});

$("btn-save").addEventListener("click", async () => {
  const rules = getRules();
  if (!rules) return;

  if (activeMode === "single") {
    const bucket = $("bucket").value.trim();
    if (!bucket) return showResult("Enter a bucket name first.");
    showResult("Saving CORS configuration...");
    showResult(await callApi("/api/cors", { ...credentialsPayload(), bucket, rules }));
  } else {
    const buckets = splitList($("buckets").value.replace(/\n/g, ","));
    if (buckets.length === 0) return showResult("Enter at least one bucket name first.");
    showResult(`Saving CORS configuration across ${buckets.length} bucket(s)...`);
    showResult(await callApi("/api/cors/bulk", { ...credentialsPayload(), buckets, rules }));
  }
});

$("btn-delete").addEventListener("click", async () => {
  if (activeMode === "single") {
    const bucket = $("bucket").value.trim();
    if (!bucket) return showResult("Enter a bucket name first.");
    showResult("Deleting CORS configuration...");
    showResult(await callApi("/api/cors/delete", { ...credentialsPayload(), bucket }));
  } else {
    const buckets = splitList($("buckets").value.replace(/\n/g, ","));
    if (buckets.length === 0) return showResult("Enter at least one bucket name first.");
    showResult(`Deleting CORS configuration across ${buckets.length} bucket(s)...`);
    showResult(await callApi("/api/cors/bulk/delete", { ...credentialsPayload(), buckets }));
  }
});

$("add-rule").addEventListener("click", () => addRule());

// ─────────────────────────────────────────────────────────────
// Initialize
// ─────────────────────────────────────────────────────────────

setJsonValue(DEFAULT_RULES);
credsToggle.click(); // Open credentials by default

// Theme toggle button
$("theme-toggle").addEventListener("click", toggleTheme);

// Listen for system theme changes
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  // Only update if user hasn't set a preference
  if (!localStorage.getItem("theme")) {
    // CSS will handle it automatically, but we may need to update UI
  }
});
