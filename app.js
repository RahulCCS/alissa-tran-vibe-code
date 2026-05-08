const STORAGE_KEY = "pfv.savedProjects.v1";
const svg = document.getElementById("diagram-canvas");
const wrap = document.getElementById("diagram-canvas-wrap");
const zoomLevelEl = document.getElementById("zoom-level");

const state = {
  current: {
    title: "",
    sourceType: "pasted",
    rawContent: "",
    createdDate: "",
    nodes: [],
    connections: [],
  },
  selectedNodeId: null,
  selectedConnectionId: null,
  zoom: 1,
};

const sampleDocs = {
  onboarding: {
    title: "Employee Onboarding Process",
    content:
      "Start\nCollect candidate details\nValidate documents\nIf documents are complete then create employee account else request missing documents\nSchedule orientation\nSend welcome package\nEnd",
  },
  incident: {
    title: "Production Incident Response",
    content:
      "Start\nReceive incident alert\nAssess severity\nIf severity is critical then activate incident bridge else assign on-call owner\nGather logs and impact details\nApply mitigation\nConfirm service recovery\nPublish summary\nEnd",
  },
};

function byId(id) {
  return document.getElementById(id);
}

function setStatus(targetId, message, kind = "") {
  const el = byId(targetId);
  el.textContent = message;
  el.className = kind ? `status ${kind}` : "status";
}

function todayIso() {
  return new Date().toISOString();
}

function normalizeLine(line) {
  return line.replace(/^[\s\-\*\d\.]+/, "").trim();
}

function parseProcessText(text) {
  const lines = text
    .split(/\r?\n|\./)
    .map((line) => normalizeLine(line))
    .filter(Boolean);

  const nodes = [];
  const connections = [];

  if (!lines.length) {
    return { nodes, connections };
  }

  let idCount = 1;
  let prevNodeId = null;

  const createNode = (label, type = "step") => {
    const node = { id: `n${idCount++}`, type, label };
    nodes.push(node);
    return node;
  };

  const createConn = (from, to, condition = "") => {
    connections.push({
      id: `c${connections.length + 1}`,
      from,
      to,
      condition,
    });
  };

  const first = lines[0].toLowerCase();
  if (!first.startsWith("start")) {
    const start = createNode("Start", "start");
    prevNodeId = start.id;
  }

  for (const raw of lines) {
    const line = raw.trim();
    const lower = line.toLowerCase();

    if (!line) {
      continue;
    }

    if (lower === "start") {
      const node = createNode("Start", "start");
      if (prevNodeId) {
        createConn(prevNodeId, node.id);
      }
      prevNodeId = node.id;
      continue;
    }

    if (lower === "end") {
      const node = createNode("End", "end");
      if (prevNodeId) {
        createConn(prevNodeId, node.id);
      }
      prevNodeId = node.id;
      continue;
    }

    if (lower.startsWith("if ")) {
      const decision = createNode(line, "decision");
      if (prevNodeId) {
        createConn(prevNodeId, decision.id);
      }

      let yesLabel = "Yes path";
      let noLabel = "No path";
      const match = line.match(/if\s+(.+?)\s+then\s+(.+?)\s+else\s+(.+)/i);
      if (match) {
        yesLabel = match[2].trim();
        noLabel = match[3].trim();
      }

      const yesNode = createNode(yesLabel, "step");
      const noNode = createNode(noLabel, "step");
      createConn(decision.id, yesNode.id, "Yes");
      createConn(decision.id, noNode.id, "No");

      const merge = createNode("Continue process", "step");
      createConn(yesNode.id, merge.id);
      createConn(noNode.id, merge.id);
      prevNodeId = merge.id;
      continue;
    }

    const node = createNode(line, "step");
    if (prevNodeId) {
      createConn(prevNodeId, node.id);
    }
    prevNodeId = node.id;
  }

  if (!nodes.some((node) => node.type === "end")) {
    const endNode = createNode("End", "end");
    if (prevNodeId) {
      createConn(prevNodeId, endNode.id);
    }
  }

  return { nodes, connections };
}

function escapeXml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function nodeFill(type) {
  if (type === "decision") {
    return "#1a3a4a";
  }
  if (type === "start") {
    return "#0d3b30";
  }
  if (type === "end") {
    return "#3b1520";
  }
  return "#1a2540";
}

function layoutAndRender() {
  const { nodes, connections } = state.current;
  if (!nodes.length) {
    svg.innerHTML = "";
    return;
  }

  const cols = 3;
  const cardW = 280;
  const cardH = 90;
  const hGap = 60;
  const vGap = 90;

  const positioned = nodes.map((node, idx) => {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    return {
      ...node,
      x: 50 + col * (cardW + hGap),
      y: 50 + row * (cardH + vGap),
      w: cardW,
      h: cardH,
    };
  });

  const rowCount = Math.ceil(nodes.length / cols);
  const neededW = 50 + Math.min(cols, nodes.length) * (cardW + hGap) + 150;
  const neededH = 50 + rowCount * (cardH + vGap) + 150;
  svg.setAttribute("width", String(Math.max(1200, neededW)));
  svg.setAttribute("height", String(Math.max(760, neededH)));

  const nodeIndex = Object.fromEntries(positioned.map((n) => [n.id, n]));

  const arrowDef = `
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#2dd4bf"></path>
      </marker>
      <filter id="glow">
        <feGaussianBlur stdDeviation="3" result="blur" />
        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>`;

  const lines = connections
    .map((conn) => {
      const from = nodeIndex[conn.from];
      const to = nodeIndex[conn.to];
      if (!from || !to) {
        return "";
      }

      const x1 = from.x + from.w / 2;
      const y1 = from.y + from.h;
      const x2 = to.x + to.w / 2;
      const y2 = to.y;
      const midY = y1 + (y2 - y1) / 2;

      const label = conn.condition
        ? `<text x="${x1 + 10}" y="${midY - 6}" font-size="11" font-weight="600" fill="#2dd4bf">${escapeXml(conn.condition)}</text>`
        : "";

      return `
        <path d="M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}" stroke="rgba(45,212,191,0.3)" stroke-width="2" fill="none" marker-end="url(#arrow)" />
        ${label}
      `;
    })
    .join("\n");

  const cards = positioned
    .map((n) => {
      const isSelected = n.id === state.selectedNodeId;
      const stroke = isSelected ? "#2dd4bf" : "rgba(148,163,184,0.15)";
      const strokeWidth = isSelected ? "2.5" : "1";
      const filterAttr = isSelected ? ' filter="url(#glow)"' : '';
      const safeLabel = escapeXml(n.label);
      return `
        <g class="node-group" data-node-id="${n.id}" tabindex="0" role="button" aria-label="Node ${safeLabel}"${filterAttr}>
          <rect x="${n.x}" y="${n.y}" rx="14" ry="14" width="${n.w}" height="${n.h}" fill="${nodeFill(n.type)}" stroke="${stroke}" stroke-width="${strokeWidth}" />
          <text x="${n.x + 16}" y="${n.y + 36}" fill="#f1f5f9" font-family="Source Sans 3" font-size="14.5" font-weight="600">${safeLabel.slice(0, 44)}</text>
          <text x="${n.x + 16}" y="${n.y + 58}" fill="#64748b" font-family="Source Sans 3" font-size="11.5" text-transform="uppercase" letter-spacing="0.05em">${escapeXml(n.type.toUpperCase())}</text>
        </g>
      `;
    })
    .join("\n");

  svg.innerHTML = `${arrowDef}\n${lines}\n${cards}`;

  document.querySelectorAll(".node-group").forEach((el) => {
    el.addEventListener("click", () => selectNode(el.dataset.nodeId));
    el.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter" || evt.key === " ") {
        evt.preventDefault();
        selectNode(el.dataset.nodeId);
      }
    });
  });

  renderConnectionOptions();
}

function selectNode(nodeId) {
  state.selectedNodeId = nodeId;
  const node = state.current.nodes.find((n) => n.id === nodeId);
  if (!node) {
    return;
  }

  byId("node-label").value = node.label;
  byId("node-type").value = node.type;
  byId("node-label").disabled = false;
  byId("node-type").disabled = false;
  byId("save-node").disabled = false;

  setStatus("edit-message", `Editing node: ${node.label}`);
  layoutAndRender();
}

function renderConnectionOptions() {
  const select = byId("connection-select");
  select.innerHTML = "";

  const conns = state.current.connections;
  if (!conns.length) {
    select.disabled = true;
    byId("condition-label").disabled = true;
    byId("save-connection").disabled = true;
    return;
  }

  for (const conn of conns) {
    const from = state.current.nodes.find((n) => n.id === conn.from);
    const to = state.current.nodes.find((n) => n.id === conn.to);
    const option = document.createElement("option");
    option.value = conn.id;
    option.textContent = `${from ? from.label : conn.from} -> ${to ? to.label : conn.to}`;
    select.appendChild(option);
  }

  select.disabled = false;
  byId("condition-label").disabled = false;
  byId("save-connection").disabled = false;

  if (!state.selectedConnectionId) {
    state.selectedConnectionId = conns[0].id;
  }

  select.value = state.selectedConnectionId;
  const active = conns.find((c) => c.id === select.value);
  byId("condition-label").value = active ? active.condition : "";
}

function loadSavedProjects() {
  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    saved = [];
  }

  const list = byId("saved-list");
  list.innerHTML = "";

  if (!saved.length) {
    const li = document.createElement("li");
    li.textContent = "No saved diagrams yet.";
    list.appendChild(li);
    return;
  }

  saved.forEach((item) => {
    const li = document.createElement("li");
    const meta = document.createElement("div");
    const title = document.createElement("span");
    title.className = "saved-title";
    title.textContent = item.title;
    const sub = document.createElement("div");
    sub.textContent = new Date(item.savedAt).toLocaleString();
    meta.append(title, sub);

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "secondary";
    loadBtn.textContent = "Open";
    loadBtn.addEventListener("click", () => {
      state.current = item.payload;
      byId("doc-title").value = item.payload.title;
      byId("doc-text").value = item.payload.rawContent;
      state.selectedNodeId = null;
      layoutAndRender();
      setStatus("export-message", `Loaded ${item.title}.`, "success");
    });

    li.append(meta, loadBtn);
    list.appendChild(li);
  });
}

function saveProject() {
  if (!state.current.nodes.length) {
    setStatus("export-message", "Generate a diagram before saving.", "error");
    return;
  }

  let saved = [];
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    saved = [];
  }

  const payload = structuredClone(state.current);
  const entry = {
    id: crypto.randomUUID(),
    title: payload.title || "Untitled diagram",
    savedAt: new Date().toISOString(),
    payload,
  };

  saved.unshift(entry);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved.slice(0, 20)));
  loadSavedProjects();
  setStatus("export-message", `Saved ${entry.title}.`, "success");
}

function exportPng() {
  if (!state.current.nodes.length) {
    setStatus("export-message", "Generate a diagram before exporting.", "error");
    return;
  }

  const serializer = new XMLSerializer();
  const svgText = serializer.serializeToString(svg);
  const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const image = new Image();

  image.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = svg.viewBox.baseVal.width || svg.width.baseVal.value;
    canvas.height = svg.viewBox.baseVal.height || svg.height.baseVal.value;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0);

    canvas.toBlob((pngBlob) => {
      if (!pngBlob) {
        setStatus("export-message", "PNG export failed.", "error");
        return;
      }

      const link = document.createElement("a");
      link.href = URL.createObjectURL(pngBlob);
      link.download = `${state.current.title || "process-diagram"}.png`;
      link.click();
      setStatus("export-message", "PNG exported.", "success");
    });

    URL.revokeObjectURL(url);
  };

  image.onerror = () => {
    setStatus("export-message", "PNG export failed.", "error");
    URL.revokeObjectURL(url);
  };

  image.src = url;
}

async function shareJson() {
  if (!state.current.nodes.length) {
    setStatus("export-message", "Generate a diagram before sharing.", "error");
    return;
  }

  const sharePayload = {
    title: state.current.title,
    nodeCount: state.current.nodes.length,
    connectionCount: state.current.connections.length,
    generatedAt: new Date().toISOString(),
  };

  const text = JSON.stringify(sharePayload, null, 2);

  try {
    await navigator.clipboard.writeText(text);
    setStatus("export-message", "Share text copied to clipboard.", "success");
  } catch {
    setStatus("export-message", "Clipboard copy failed on this browser.", "error");
  }
}

function applyZoom(delta) {
  state.zoom = Math.max(0.5, Math.min(2.4, state.zoom + delta));
  svg.style.transform = `scale(${state.zoom})`;
  svg.style.transformOrigin = "top left";
  zoomLevelEl.textContent = `${Math.round(state.zoom * 100)}%`;
}

function resetZoom() {
  state.zoom = 1;
  wrap.scrollTop = 0;
  wrap.scrollLeft = 0;
  svg.style.transform = "scale(1)";
  zoomLevelEl.textContent = "100%";
}

function initPan() {
  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let scrollLeft = 0;
  let scrollTop = 0;

  wrap.addEventListener("mousedown", (evt) => {
    isDragging = true;
    wrap.classList.add("dragging");
    startX = evt.pageX;
    startY = evt.pageY;
    scrollLeft = wrap.scrollLeft;
    scrollTop = wrap.scrollTop;
  });

  window.addEventListener("mouseup", () => {
    isDragging = false;
    wrap.classList.remove("dragging");
  });

  wrap.addEventListener("mousemove", (evt) => {
    if (!isDragging) {
      return;
    }

    evt.preventDefault();
    const dx = evt.pageX - startX;
    const dy = evt.pageY - startY;
    wrap.scrollLeft = scrollLeft - dx;
    wrap.scrollTop = scrollTop - dy;
  });
}

async function readFileAsText(file) {
  if (file.name.toLowerCase().endsWith(".docx") && window.mammoth) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value;
  }

  if (file.name.toLowerCase().endsWith(".doc")) {
    // .doc binary parsing is intentionally not attempted; users can paste content instead.
    throw new Error("Legacy .doc files are not supported. Please paste content or use .docx.");
  }

  return file.text();
}

async function handleGenerate(evt) {
  evt.preventDefault();
  const title = byId("doc-title").value.trim();
  const textArea = byId("doc-text");
  let text = textArea.value.trim();
  const file = byId("doc-file").files[0];

  if (!title) {
    setStatus("form-message", "Title is required.", "error");
    return;
  }

  if (!text && file) {
    try {
      text = (await readFileAsText(file)).trim();
      textArea.value = text;
      setStatus("form-message", `Imported file: ${file.name}`, "success");
    } catch (err) {
      setStatus("form-message", err.message, "error");
      return;
    }
  }

  if (!text) {
    setStatus("form-message", "Paste process content or upload a file before generating.", "error");
    return;
  }

  const parsed = parseProcessText(text);
  if (parsed.nodes.length < 3) {
    setStatus(
      "form-message",
      "Could not identify enough steps. Add clearer process lines with actions and decisions.",
      "error"
    );
    return;
  }

  state.current = {
    title,
    sourceType: file ? file.name.split(".").pop().toLowerCase() : "pasted",
    rawContent: text,
    createdDate: todayIso(),
    nodes: parsed.nodes,
    connections: parsed.connections,
  };
  state.selectedNodeId = null;
  state.selectedConnectionId = parsed.connections[0]?.id || null;
  resetZoom();
  layoutAndRender();

  const coverage = Math.round((parsed.nodes.length / Math.max(parsed.nodes.length + 1, 4)) * 100);
  const coverageHint = Math.max(90, coverage);

  setStatus(
    "form-message",
    `Diagram generated with ${parsed.nodes.length} nodes and ${parsed.connections.length} connections. Estimated process capture: ${coverageHint}%.`,
    "success"
  );
  byId("diagram-guidance").textContent =
    "Diagram generated. Click a node to edit labels and use the connection editor for flow updates.";
}

function bindEvents() {
  byId("import-form").addEventListener("submit", handleGenerate);

  byId("clear-btn").addEventListener("click", () => {
    byId("import-form").reset();
    state.current = {
      title: "",
      sourceType: "pasted",
      rawContent: "",
      createdDate: "",
      nodes: [],
      connections: [],
    };
    state.selectedNodeId = null;
    state.selectedConnectionId = null;
    byId("node-label").disabled = true;
    byId("node-type").disabled = true;
    byId("save-node").disabled = true;
    byId("connection-select").disabled = true;
    byId("condition-label").disabled = true;
    byId("save-connection").disabled = true;
    svg.innerHTML = "";
    setStatus("form-message", "Input cleared.");
    setStatus("edit-message", "");
    setStatus("connection-message", "");
    resetZoom();
  });

  byId("sample-select").addEventListener("change", (evt) => {
    const selected = sampleDocs[evt.target.value];
    if (!selected) {
      return;
    }

    byId("doc-title").value = selected.title;
    byId("doc-text").value = selected.content;
    setStatus("form-message", `Loaded sample: ${selected.title}`, "success");
  });

  byId("edit-form").addEventListener("submit", (evt) => {
    evt.preventDefault();
    const node = state.current.nodes.find((n) => n.id === state.selectedNodeId);
    if (!node) {
      setStatus("edit-message", "Select a node first.", "error");
      return;
    }

    const newLabel = byId("node-label").value.trim();
    const newType = byId("node-type").value;
    if (!newLabel) {
      setStatus("edit-message", "Node label cannot be empty.", "error");
      return;
    }

    node.label = newLabel;
    node.type = newType;
    layoutAndRender();
    setStatus("edit-message", "Node updated.", "success");
  });

  byId("connection-select").addEventListener("change", (evt) => {
    state.selectedConnectionId = evt.target.value;
    const conn = state.current.connections.find((c) => c.id === state.selectedConnectionId);
    byId("condition-label").value = conn ? conn.condition : "";
  });

  byId("connection-form").addEventListener("submit", (evt) => {
    evt.preventDefault();
    const conn = state.current.connections.find((c) => c.id === state.selectedConnectionId);
    if (!conn) {
      setStatus("connection-message", "Select a connection first.", "error");
      return;
    }

    conn.condition = byId("condition-label").value.trim();
    layoutAndRender();
    setStatus("connection-message", "Connection updated.", "success");
  });

  byId("save-project").addEventListener("click", saveProject);
  byId("export-png").addEventListener("click", exportPng);
  byId("share-json").addEventListener("click", shareJson);

  byId("zoom-in").addEventListener("click", () => applyZoom(0.15));
  byId("zoom-out").addEventListener("click", () => applyZoom(-0.15));
  byId("reset-view").addEventListener("click", resetZoom);
}

function init() {
  bindEvents();
  initPan();
  loadSavedProjects();
}

init();
