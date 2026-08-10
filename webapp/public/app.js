const METHODS = ["GET", "PUT", "POST", "DELETE", "HEAD"];

let activeTab = "single";

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) node.appendChild(child);
  return node;
}

function createRuleRow(rule = {}) {
  const row = el("div", { class: "rule-row" });

  const methodsWrap = el("div", { class: "field" }, [el("label", { text: "Allowed Methods" })]);
  const methodsBoxes = el("div", { class: "checkbox-list" });
  for (const method of METHODS) {
    const checked = (rule.AllowedMethods || []).includes(method);
    const id = `m-${method}-${Math.random().toString(36).slice(2, 8)}`;
    const label = el("label", { class: "checkbox-inline" });
    const input = el("input", { type: "checkbox", value: method, id });
    input.checked = checked;
    label.appendChild(input);
    label.appendChild(document.createTextNode(method));
    methodsBoxes.appendChild(label);
  }
  methodsWrap.appendChild(methodsBoxes);

  const origins = el("div", { class: "field" }, [
    el("label", { text: "Allowed Origins (comma-separated)" }),
  ]);
  const originsInput = el("input", {
    type: "text",
    class: "rule-origins",
    placeholder: "https://example.com, https://app.example.com",
    value: (rule.AllowedOrigins || []).join(", "),
  });
  origins.appendChild(originsInput);

  const headers = el("div", { class: "field" }, [
    el("label", { text: "Allowed Headers (comma-separated)" }),
  ]);
  const headersInput = el("input", {
    type: "text",
    class: "rule-headers",
    placeholder: "*",
    value: (rule.AllowedHeaders || []).join(", "),
  });
  headers.appendChild(headersInput);

  const exposeHeaders = el("div", { class: "field" }, [
    el("label", { text: "Expose Headers (comma-separated)" }),
  ]);
  const exposeInput = el("input", {
    type: "text",
    class: "rule-expose",
    placeholder: "ETag",
    value: (rule.ExposeHeaders || []).join(", "),
  });
  exposeHeaders.appendChild(exposeInput);

  const maxAge = el("div", { class: "field" }, [el("label", { text: "Max Age Seconds" })]);
  const maxAgeInput = el("input", {
    type: "number",
    class: "rule-maxage",
    min: "0",
    value: rule.MaxAgeSeconds ?? "",
  });
  maxAge.appendChild(maxAgeInput);

  const removeBtn = el("button", { type: "button", class: "danger small", text: "Remove rule" });
  removeBtn.addEventListener("click", () => row.remove());

  row.append(methodsWrap, origins, headers, exposeHeaders, maxAge, removeBtn);
  return row;
}

function addRule(rule) {
  document.getElementById("rules-container").appendChild(createRuleRow(rule));
}

function clearRules() {
  document.getElementById("rules-container").innerHTML = "";
}

function collectRules() {
  const rows = document.querySelectorAll("#rules-container .rule-row");
  const rules = [];
  for (const row of rows) {
    const methods = [...row.querySelectorAll(".checkbox-list input:checked")].map((i) => i.value);
    const origins = splitList(row.querySelector(".rule-origins").value);
    const headers = splitList(row.querySelector(".rule-headers").value);
    const expose = splitList(row.querySelector(".rule-expose").value);
    const maxAgeRaw = row.querySelector(".rule-maxage").value;

    if (methods.length === 0 || origins.length === 0) continue;

    const rule = { AllowedMethods: methods, AllowedOrigins: origins };
    if (headers.length) rule.AllowedHeaders = headers;
    if (expose.length) rule.ExposeHeaders = expose;
    if (maxAgeRaw !== "") rule.MaxAgeSeconds = Number(maxAgeRaw);
    rules.push(rule);
  }
  return rules;
}

function splitList(value) {
  return value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function credentialsPayload() {
  return {
    endpoint: document.getElementById("endpoint").value.trim(),
    region: document.getElementById("region").value.trim() || undefined,
    forcePathStyle: document.getElementById("forcePathStyle").checked,
    accessKeyId: document.getElementById("accessKeyId").value.trim(),
    secretAccessKey: document.getElementById("secretAccessKey").value,
  };
}

function setResult(data) {
  document.getElementById("result").textContent =
    typeof data === "string" ? data : JSON.stringify(data, null, 2);
}

async function callApi(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({ success: false, error: { message: "Invalid response from server." } }));
  return json;
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.getElementById("single-bucket-field").classList.toggle("active", tab === "single");
  document.getElementById("bulk-bucket-field").classList.toggle("active", tab === "bulk");
  document.getElementById("btn-get").style.display = tab === "single" ? "" : "none";
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.getElementById("add-rule").addEventListener("click", () => addRule());

document.getElementById("btn-get").addEventListener("click", async () => {
  const bucket = document.getElementById("bucket").value.trim();
  if (!bucket) return setResult("Enter a bucket name first.");
  setResult("Fetching current CORS configuration...");

  const result = await callApi("/api/cors/get", { ...credentialsPayload(), bucket });
  setResult(result);

  if (result.success) {
    clearRules();
    if (result.configured && result.rules?.length) {
      result.rules.forEach(addRule);
    } else {
      addRule();
    }
  }
});

document.getElementById("btn-save").addEventListener("click", async () => {
  const rules = collectRules();
  if (rules.length === 0) return setResult("Add at least one valid rule (methods + origins) first.");

  if (activeTab === "single") {
    const bucket = document.getElementById("bucket").value.trim();
    if (!bucket) return setResult("Enter a bucket name first.");
    setResult("Saving CORS configuration...");
    setResult(await callApi("/api/cors", { ...credentialsPayload(), bucket, rules }));
  } else {
    const buckets = splitList(document.getElementById("buckets").value.replace(/\n/g, ","));
    if (buckets.length === 0) return setResult("Enter at least one bucket name first.");
    setResult(`Saving CORS configuration across ${buckets.length} bucket(s)...`);
    setResult(await callApi("/api/cors/bulk", { ...credentialsPayload(), buckets, rules }));
  }
});

document.getElementById("btn-delete").addEventListener("click", async () => {
  if (activeTab === "single") {
    const bucket = document.getElementById("bucket").value.trim();
    if (!bucket) return setResult("Enter a bucket name first.");
    setResult("Deleting CORS configuration...");
    setResult(await callApi("/api/cors/delete", { ...credentialsPayload(), bucket }));
  } else {
    const buckets = splitList(document.getElementById("buckets").value.replace(/\n/g, ","));
    if (buckets.length === 0) return setResult("Enter at least one bucket name first.");
    setResult(`Deleting CORS configuration across ${buckets.length} bucket(s)...`);
    setResult(await callApi("/api/cors/bulk/delete", { ...credentialsPayload(), buckets }));
  }
});

// Start with one empty rule row so the editor isn't blank on load.
addRule();
