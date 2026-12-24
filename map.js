const columns = [
  { id: "platform", label: "Observing platforms", singular: "Observing platform", icon: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)"/>' },
  { id: "method", label: "Measurements", singular: "Measurement", icon: '<path d="M3 12h4l2-5 4 10 2-5h6"/><path d="M4 20h16M4 4h16"/>' },
  { id: "event", label: "Experiments & events", singular: "Experiment or event", icon: '<path d="m3 19 6-11 3 5 3-3 6 9H3ZM13 7l2-3m2 4 3-2"/>' },
  { id: "dataset", label: "Datasets", singular: "Dataset", icon: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0"/>' },
];
const fields = {
  platform: [["period", "Service dates"], ["contributors", "Main contributors"], ["source", "Platform source URL"], ["papers", "Referenced papers"]],
  method: [["description", "How it works"], ["measures", "What it can measure"], ["source", "Measurement reference URL"]],
  event: [["description", "Summary"], ["papers", "Referenced papers"]],
  dataset: [["description", "One-sentence summary"], ["source", "Dataset website URL"], ["papers", "Referenced papers"]],
};
const lifecycleFields = {
  platform: [["launchYear", "Launch or start year"], ["status", "Status"]],
  event: [["launchYear", "Event or start year"], ["status", "Status"]],
  dataset: [["launchYear", "Dataset start or coverage year"], ["lastUpdated", "Last verified update"], ["plannedUpdates", "Future updates"]],
};
const lifecycleNotes = [["statusNote", "Status or date notes"], ["statusSource", "Status or date source URL"]];
const $ = selector => document.querySelector(selector);
const scroller = $("#board-scroll");
const details = $("#details");
const editor = $("#editor");
const form = $("#record-form");
const status = $("#connection-status");
const saveState = $("#save-state");
const topicEditor = $("#topic-editor");
const topicForm = $("#topic-form");
const adminDialog = $("#admin-dialog");
const adminForm = $("#admin-form");

let graph = { topics: [], nodes: [], links: [] };
let localDraft;
let revision;
let serverAvailable = false;
let admin = false;
let saving = false;
let canUndo = false;
const activeTopics = new Set();
const ranges = { publication: null, launch: null };
let statusFilter = "";
let selectedId = null;
let selectedLink = null;
let pathHighlight;
let visibleLinks = [];
let connecting = false;
let originId = null;
let pointerStart = null;
let completedDrag = null;
let cursor = null;
let editing = null;
let diagram;
let svg;
let visible = new Map();
const cards = new Map();
const arrowControls = new Map();
const resizeObserver = new ResizeObserver(drawArrows);

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label) node.textContent = label;
  return node;
}

function button(label, action, className, accessibleName) {
  const control = element("button", className, label);
  control.type = "button";
  if (accessibleName) {
    control.setAttribute("aria-label", accessibleName);
    control.title = accessibleName;
  }
  control.addEventListener("click", action);
  return control;
}

function showStatus(message) {
  status.hidden = !message;
  status.textContent = message ?? "";
}

function canEdit() {
  return admin && !saving;
}

function updateEditingControls() {
  $("#account").hidden = !serverAvailable;
  $("#account").textContent = admin ? "Sign out" : "Admin sign in";
  $("#editing-actions").hidden = !admin;
  $("#manage-topics").hidden = !admin;
  $("#undo").disabled = !canEdit() || !canUndo;
  $("#import-draft").hidden = !localDraft || !admin || JSON.stringify(localDraft) === JSON.stringify(graph);
  saveState.textContent = saving ? "Saving…" : admin ? "Editing shared map" : "Read only";
}

async function api(route, data) {
  const options = data === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  };
  return fetch("api/" + route, { ...options, cache: "no-store" });
}

function setSnapshot(snapshot) {
  ({ graph, revision, admin, canUndo } = snapshot);
  for (const tag of activeTopics) {
    if (!graph.topics.some(topic => topic.id === tag)) activeTopics.delete(tag);
  }
  updateEditingControls();
  renderTopicFilter();
  renderBoard();
  if (topicEditor.open) renderTopicEditor();
}

async function writeGraph(route, changes, message, { onSuccess, error } = {}) {
  if (!canEdit()) return;
  saving = true;
  if (error) error.textContent = "";
  updateEditingControls();

  function showError(text) {
    if (error && error.closest("dialog").open) error.textContent = text;
    else showStatus(text);
  }

  try {
    const response = await api(route, { revision, ...changes });
    if (response.status === 409) {
      if (editor.open) editor.close();
      stopConnecting();
      setSnapshot(await response.json());
      showStatus("The map changed in another session. Review the latest version and try again.");
    } else if (response.status === 401) {
      if (editor.open) editor.close();
      if (topicEditor.open) topicEditor.close();
      stopConnecting();
      const current = await api("map");
      setSnapshot(await current.json());
      showStatus("Your admin session ended. Sign in to edit.");
    } else if (response.ok) {
      const snapshot = await response.json();
      onSuccess?.();
      setSnapshot(snapshot);
      showStatus(message);
    } else {
      showError(response.status === 422 ? "The map contains an invalid record, topic or connection." : "The change could not be saved.");
    }
  } catch {
    showError("Could not reach the server. Your changes were not confirmed.");
  } finally {
    saving = false;
    updateEditingControls();
  }
}

function topicCheckbox(topic, checked, name) {
  const label = element("label", "topic-check");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.name = name;
  checkbox.value = topic.id;
  checkbox.checked = checked;
  label.append(checkbox, element("span", "", topic.label));
  return label;
}

function renderTopicFilter() {
  updateTopicCount();
  const list = $("#topics");
  if (!graph.topics.length) {
    list.replaceChildren(element("p", "topic-note", "No topics yet."));
    return;
  }
  list.replaceChildren(...graph.topics.map(topic => topicCheckbox(topic, activeTopics.has(topic.id), "filter-topic")));
}

function updateTopicCount() {
  $("#topic-count").textContent = activeTopics.size ? "(" + activeTopics.size + ")" : "";
}

function matchesTopic(node) {
  return !activeTopics.size || node.topics.some(topic => activeTopics.has(topic));
}

function inRange(year, range) {
  return Number.isInteger(year) && year >= (range.from ?? -Infinity) && year <= (range.to ?? Infinity);
}

function recordStatus(record, today = new Date()) {
  if (record.kind !== "dataset") return record.status;
  if (record.plannedUpdates === true) return "active";
  if (!record.lastUpdated || record.lastUpdated > today.toISOString().slice(0, 10)) return undefined;
  const cutoff = new Date(today);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 2);
  if (cutoff.getUTCDate() !== today.getUTCDate()) cutoff.setUTCDate(0);
  if (record.lastUpdated > cutoff.toISOString().slice(0, 10)) return "active";
  return record.plannedUpdates === false ? "retired" : undefined;
}

function matchesFilters(node) {
  if (!matchesTopic(node)) return false;
  if (node.kind === "method") return true;
  return (!ranges.publication || paperEntries(node).some(([, , , year]) => inRange(year, ranges.publication)))
    && (!ranges.launch || inRange(node.launchYear, ranges.launch))
    && (!statusFilter || recordStatus(node) === statusFilter);
}

function updateRangeLabel(filter, range) {
  const label = filter.querySelector("summary span");
  label.textContent = range?.from && range?.to ? (range.from === range.to ? range.from : range.from + "–" + range.to)
    : range?.from ? "≥ " + range.from : range?.to ? "≤ " + range.to : "";
}

function clearFilters() {
  activeTopics.clear();
  statusFilter = "";
  $("#status-filter").value = "";
  for (const filter of document.querySelectorAll("[data-range]")) {
    ranges[filter.dataset.range] = null;
    for (const input of filter.querySelectorAll("input")) {
      input.value = "";
      input.setCustomValidity("");
    }
    updateRangeLabel(filter, null);
  }
  renderTopicFilter();
}

function applyFilters() {
  selectedId = null;
  selectedLink = null;
  stopConnecting();
  scroller.scrollTo(0, 0);
  updateTopicCount();
  renderBoard();
}

function renderBoard() {
  resizeObserver.disconnect();
  visible = new Map(graph.nodes.filter(matchesFilters).map(node => [node.id, node]));
  $("#clear-filters").hidden = !(activeTopics.size || ranges.launch || ranges.publication || statusFilter);
  cards.clear();
  arrowControls.clear();
  diagram = element("div", "diagram");
  let lastRow = 5;
  svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "arrows");
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "Connections between records");
  svg.innerHTML = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="m1 1 8 4-8 4" fill="none" stroke="context-stroke" stroke-width="1.5"/></marker></defs>';
  diagram.append(svg);

  for (const column of columns) {
    const lane = element("section", "lane " + column.id);
    const head = element("header", "lane-header");
    const icon = element("span", "lane-icon");
    icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">' + column.icon + '</svg>';
    const heading = element("h2", "", column.label);
    heading.id = "lane-" + column.id;
    lane.setAttribute("aria-labelledby", heading.id);
    head.append(icon, heading);
    if (admin) head.append(button("+", () => openEditor(column.id), "lane-add", "Add " + column.singular.toLowerCase()));
    lane.append(head);

    const body = element("div", "lane-body");
    const records = [...visible.values()].filter(record => record.kind === column.id)
      .sort((a, b) => a.row - b.row);
    let nextRow = 0;
    for (const record of records) {
      const row = Math.max(record.row, nextRow);
      nextRow = row + 1;
      lastRow = Math.max(lastRow, row);
      const card = element("div", "card");
      card.dataset.node = record.id;
      card.style.gridRow = row + 1;
      const control = button("", () => activate(record.id), "node");
      control.setAttribute("aria-controls", "details");
      control.append(element("strong", "", record.title));
      if (record.subtitle) control.append(element("span", "", record.subtitle));
      const port = button("↗", event => {
        if (event.detail && completedDrag === record.id) {
          completedDrag = null;
          return;
        }
        startConnecting(record.id);
      }, "port", "Connect from " + record.title);
      port.addEventListener("pointerdown", event => {
        completedDrag = null;
        if (event.button === 0) pointerStart = { id: record.id, x: event.clientX, y: event.clientY };
      });
      card.append(control);
      if (admin) card.append(port);
      cards.set(record.id, card);
      body.append(card);
    }
    lane.append(body);
    diagram.append(lane);
  }
  diagram.style.setProperty("--rows", lastRow + 1);
  if (!visible.size) diagram.append(element("p", "empty", "No records match this filter."));
  scroller.replaceChildren(diagram);
  const count = visible.size;
  $("#count").textContent = count + (count === 1 ? " record" : " records");
  resizeObserver.observe(diagram);
  renderSelection();
}

function activate(id) {
  if (connecting) {
    if (!originId) return startConnecting(id);
    if (originId !== id) finishConnection(id);
    return;
  }
  selectedId = id;
  selectedLink = null;
  renderSelection();
  const card = cards.get(id).getBoundingClientRect();
  const chart = scroller.getBoundingClientRect();
  const bottom = chart.top + scroller.clientHeight;
  if (card.bottom > bottom) scroller.scrollTop += card.bottom - bottom + 8;
}

function tracePaths(start, direction) {
  const nodes = new Set();
  const links = new Set();
  if (!start) return { nodes, links };

  nodes.add(start);
  const queue = [start];
  for (const id of queue) {
    for (const link of visibleLinks) {
      if (link === selectedLink || link[direction] !== id) continue;
      links.add(link);
      const next = link[1 - direction];
      if (nodes.has(next)) continue;
      nodes.add(next);
      queue.push(next);
    }
  }
  return { nodes, links };
}

function directionFor(item, upstream, downstream) {
  if (upstream.has(item) && downstream.has(item)) return "both";
  if (upstream.has(item)) return "upstream";
  if (downstream.has(item)) return "downstream";
  return "";
}

function renderSelection() {
  visibleLinks = graph.links.filter(([from, to]) => visible.has(from) && visible.has(to));
  if (!visible.has(selectedId)) selectedId = null;
  if (!visibleLinks.includes(selectedLink)) selectedLink = null;
  const selected = visible.get(selectedId);
  const upstream = tracePaths(selectedLink?.[0] ?? selectedId, 1);
  const downstream = tracePaths(selectedLink?.[1] ?? selectedId, 0);
  upstream.nodes.delete(selectedId);
  downstream.nodes.delete(selectedId);
  pathHighlight = { upstream, downstream };

  for (const [id, card] of cards) {
    card.dataset.path = directionFor(id, upstream.nodes, downstream.nodes);
    card.classList.toggle("selected", id === selectedId);
    card.classList.toggle("origin", id === originId);
    card.firstElementChild.setAttribute("aria-pressed", String(id === selectedId));
  }

  const hasSelection = Boolean(selected || selectedLink);
  $("#connection-legend").hidden = hasSelection;
  $("#path-legend").hidden = !hasSelection;
  $("#both-directions").hidden = ![...upstream.nodes].some(id => downstream.nodes.has(id));
  const description = selected?.title ?? (selectedLink ? connectionLabel(selectedLink) : "");
  const summary = hasSelection
    ? description + " selected. " + upstream.nodes.size + " upstream and " + downstream.nodes.size + " downstream records highlighted."
    : "";
  if ($("#path-status").textContent !== summary) $("#path-status").textContent = summary;

  $("#connect").setAttribute("aria-pressed", String(connecting));
  $("#remove").disabled = !selected;
  details.hidden = !selected;
  if (selected) renderDetails(selected);
  drawArrows();
}

function connectionLabel([from, to]) {
  return visible.get(from).title + " to " + visible.get(to).title;
}

function selectConnection(link) {
  if (connecting) return;
  selectedId = null;
  selectedLink = selectedLink === link ? null : link;
  renderSelection();
}

function detailSection(label, content) {
  const container = element("section", "detail-section");
  container.append(element("h3", "", label), content);
  return container;
}

function safeLink(url, label) {
  try {
    const parsed = new URL(url);
    if (["https:", "http:"].includes(parsed.protocol)) {
      const link = element("a", "", label);
      link.href = parsed.href;
      return link;
    }
  } catch {
    // Omitted and malformed URLs have the same empty state.
  }
  return element("p", "muted", "No link recorded.");
}

function paperEntries(record) {
  return (record.papers ?? []).map(paper => Array.isArray(paper) ? paper : climateMap.papers[paper]).filter(Boolean);
}

function renderDetails(record) {
  const column = columns.find(item => item.id === record.kind);
  const head = element("header", "detail-head " + record.kind);
  const heading = element("div", "detail-heading");
  heading.append(element("span", "record-type", column.singular), element("h2", "", record.title));
  const tools = element("div", "detail-tools");
  if (admin) tools.append(button("Edit", () => openEditor(record.kind, record), "text-button"));
  tools.append(button("×", () => {
    selectedId = null;
    renderSelection();
    cards.get(record.id)?.firstElementChild.focus({ preventScroll: true });
  }, "icon", "Close record details"));
  head.append(heading, tools);
  const body = element("div", "detail-body");
  body.tabIndex = 0;
  body.setAttribute("role", "region");
  body.setAttribute("aria-label", "Record information");
  details.replaceChildren(head, body);
  const information = element("div", "detail-information");

  for (const [key, label] of fields[record.kind]) {
    if (key === "papers") {
      const papers = paperEntries(record);
      const list = element("ul", "papers");
      for (const [author, title, url, year] of papers) {
        const item = element("li");
        item.append(safeLink(url, title || author));
        if (title && (author || year)) item.append(element("span", "muted", author || String(year)));
        list.append(item);
      }
      const references = detailSection(label, papers.length ? list : element("p", "muted", "No papers recorded."));
      references.classList.add("detail-references");
      body.append(references);
    } else if (key === "source") {
      if (record.source || record.kind !== "platform") {
        const linkText = { platform: "Platform reference", method: "Read about this measurement", dataset: "Open dataset website" }[record.kind];
        information.append(detailSection(label.replace(" URL", ""), safeLink(record.source, linkText + " ↗")));
      }
    } else {
      information.append(detailSection(label, element("p", record[key] ? "" : "muted", record[key] || "Unspecified")));
    }
  }

  if (record.launchYear) {
    const yearLabel = lifecycleFields[record.kind]?.[0][1] ?? "Start year";
    information.append(detailSection(yearLabel, element("p", "", String(record.launchYear))));
  }
  if (record.kind !== "method") {
    const status = recordStatus(record);
    const label = status === "active" ? (record.kind === "dataset" ? "Maintained" : "Active")
      : status === "retired" ? (record.kind === "event" ? "Completed" : "Retired") : "Unknown";
    const info = element("div", "lifecycle-status");
    info.append(element("p", "", label));
    if (record.lastUpdated) info.append(element("p", "muted", "Last verified update " + record.lastUpdated));
    if (record.plannedUpdates !== undefined) {
      info.append(element("p", "muted", record.plannedUpdates ? "Further updates planned" : "No further updates planned"));
    }
    if (record.statusNote) info.append(element("p", "", record.statusNote));
    if (record.statusSource) info.append(safeLink(record.statusSource, "Status or date source ↗"));
    information.append(detailSection("Status", info));
  }
  const tags = graph.topics.filter(topic => record.topics.includes(topic.id));
  if (tags.length) {
    const list = element("ul", "record-tags");
    for (const tag of tags) list.append(element("li", "", tag.label));
    information.append(detailSection("Topics", list));
  }
  body.append(information);
  const related = graph.links.filter(([from, to]) => from === record.id || to === record.id);
  if (!related.length) return;
  const list = element("ul", "connections");
  for (const link of related) {
    const [from, to, type] = link;
    const other = graph.nodes.find(node => node.id === (from === record.id ? to : from));
    if (!other) continue;
    const row = element("li");
    const label = (from === record.id ? "→ " : "← ") + other.title;
    const linkName = button(label, () => {
      if (!visible.has(other.id)) {
        clearFilters();
        applyFilters();
      }
      selectedId = other.id;
      selectedLink = null;
      renderSelection();
    }, "text-button");
    if (type === "context") linkName.title = "Study context";
    row.append(linkName);
    if (admin) row.append(button("−", () => removeConnection(link), "icon", "Remove connection to " + other.title));
    list.append(row);
  }
  information.append(detailSection("Connections", list));
}

function arrowPath(from, to, sameLane, skippedLane) {
  const end = to.x;
  if (sameLane) {
    const bend = Math.max(from.x, end) + 13;
    return `M ${from.x} ${from.y} C ${bend} ${from.y}, ${bend} ${to.y}, ${end} ${to.y}`;
  }
  if (skippedLane) {
    const sign = Math.sign(end - from.x);
    const laneY = Math.max(from.bottom, to.bottom) + 15;
    const startBend = from.x + sign * 12;
    const endBend = end - sign * 12;
    return `M ${from.x} ${from.y} Q ${startBend} ${from.y} ${startBend} ${laneY - 5} Q ${startBend} ${laneY} ${startBend + sign * 5} ${laneY} H ${endBend - sign * 5} Q ${endBend} ${laneY} ${endBend} ${laneY - 5} Q ${endBend} ${to.y} ${end} ${to.y}`;
  }
  const mid = (from.x + end) / 2;
  return `M ${from.x} ${from.y} C ${mid} ${from.y}, ${mid} ${to.y}, ${end} ${to.y}`;
}

function drawArrows() {
  if (!svg) return;
  const frame = svg.getBoundingClientRect();
  const rects = new Map([...cards].map(([id, card]) => [id, card.getBoundingClientRect()]));
  function point(id, side, offset = 0) {
    const rect = rects.get(id);
    return { x: rect[side] - frame.left + offset, y: (rect.top + rect.bottom) / 2 - frame.top, bottom: rect.bottom - frame.top };
  }
  for (const [link, group] of arrowControls) {
    if (visibleLinks.includes(link)) continue;
    group.remove();
    arrowControls.delete(link);
  }
  for (const link of visibleLinks) {
    const [from, to, type] = link;
    const step = columns.findIndex(col => col.id === visible.get(to).kind) - columns.findIndex(col => col.id === visible.get(from).kind);
    const departure = point(from, step < 0 ? "left" : "right");
    const arrival = point(to, step > 0 ? "left" : "right", step > 0 ? -3 : 3);
    const group = arrowControls.get(link) ?? createArrow(link);
    const direction = directionFor(link, pathHighlight.upstream.links, pathHighlight.downstream.links);
    group.dataset.path = direction;
    group.setAttribute("aria-pressed", String(link === selectedLink));
    const d = arrowPath(departure, arrival, step === 0, Math.abs(step) > 1);
    group.firstElementChild.setAttribute("d", d);
    group.lastElementChild.setAttribute("d", d);
    group.lastElementChild.classList.toggle("context", type === "context");
  }

  svg.querySelector(".preview")?.remove();
  if (cursor && rects.has(originId)) {
    const start = point(originId, "right");
    const preview = svgElement("path", "edge preview");
    preview.setAttribute("d", arrowPath(start, { x: cursor.x - frame.left, y: cursor.y - frame.top }));
    preview.setAttribute("marker-end", "url(#arrow)");
    svg.append(preview);
  }
}

function svgElement(tag, className) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  node.setAttribute("class", className);
  return node;
}

function createArrow(link) {
  const group = svgElement("g", "connection-arrow");
  group.setAttribute("role", "button");
  group.setAttribute("tabindex", "0");
  group.setAttribute("aria-label", "Highlight connection from " + connectionLabel(link));
  group.addEventListener("click", () => selectConnection(link));
  group.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    selectConnection(link);
  });
  const hit = svgElement("path", "edge-hit");
  const line = svgElement("path", "edge");
  line.setAttribute("marker-end", "url(#arrow)");
  group.append(hit, line);
  svg.append(group);
  arrowControls.set(link, group);
  return group;
}

function startConnecting(id = null) {
  if (!canEdit()) return;
  connecting = true;
  originId = id;
  showStatus(id ? "Select a destination for " + visible.get(id).title + ". Press Esc to cancel." :
    "Select a starting box, then select a destination. You can also drag an arrow from a box.");
  syncConnectionControls();
}

function stopConnecting(message) {
  connecting = false;
  originId = null;
  cursor = null;
  pointerStart = null;
  showStatus(message);
  syncConnectionControls();
}

function syncConnectionControls() {
  $("#connect").setAttribute("aria-pressed", String(connecting));
  for (const [id, card] of cards) card.classList.toggle("origin", id === originId);
  drawArrows();
}

function finishConnection(target) {
  const from = originId;
  if (graph.links.some(([a, b]) => a === from && b === target)) {
    stopConnecting("That connection already exists.");
    return;
  }
  selectedId = from;
  selectedLink = null;
  stopConnecting();
  writeGraph("map", { graph: { ...graph, links: [...graph.links, [from, target, "context"]] } }, "Connection added.");
}

function removeConnection(link) {
  const updated = { ...graph, links: graph.links.filter(item => item !== link) };
  writeGraph("map", { graph: updated }, "Connection removed.");
}

function removeRecord() {
  const record = visible.get(selectedId);
  if (!record) return;
  const updated = {
    ...graph,
    nodes: graph.nodes.filter(node => node.id !== record.id),
    links: graph.links.filter(link => !link.includes(record.id)),
  };
  writeGraph("map", { graph: updated }, record.title + " removed.", {
    onSuccess: () => { selectedId = null; stopConnecting(); },
  });
}

function openEditor(kind = columns[0].id, record = null) {
  if (!canEdit()) return;
  editing = record;
  form.reset();
  $("#record-error").textContent = "";
  $("#editor-title").textContent = record ? "Edit record" : "Add record";
  form.elements.kind.value = kind;
  const recordTopics = record?.topics ?? [...activeTopics];
  $("#record-topics").replaceChildren(...graph.topics.map(topic =>
    topicCheckbox(topic, recordTopics.includes(topic.id), "topics")));
  form.elements.title.value = record?.title ?? "";
  form.elements.subtitle.value = record?.subtitle ?? "";
  initialFields();
  editor.showModal();
  form.elements.title.focus();
}

function renderFields() {
  const inputs = $("#kind-fields");
  const values = Object.fromEntries([...inputs.querySelectorAll("[name]")].map(input => [input.name, input.value]));
  inputs.replaceChildren();
  const kind = form.elements.kind.value;
  const specs = [...fields[kind], ...(lifecycleFields[kind] ?? []), ...(lifecycleFields[kind] ? lifecycleNotes : [])];
  for (const [key, label] of specs) {
    const field = element("label", "", label);
    const multiline = ["description", "papers", "measures", "statusNote"].includes(key);
    const options = {
      status: [["", "Unknown"], ["active", "Active"], ["retired", kind === "event" ? "Completed" : "Retired"]],
      plannedUpdates: [["", "Unknown"], ["true", "Planned"], ["false", "None planned"]],
    }[key];
    const input = element(options ? "select" : multiline ? "textarea" : "input");
    for (const [value, label] of options ?? []) input.add(new Option(label, value));
    input.name = key;
    input.maxLength = multiline ? 2400 : 400;
    if (["source", "statusSource"].includes(key)) input.type = "url";
    if (key === "launchYear") {
      input.type = "number";
      input.min = "1000";
      input.max = "9999";
    }
    if (key === "lastUpdated") input.type = "date";
    if (key === "papers") {
      input.placeholder = "Paper title | https://doi.org/… | 2026";
      field.append(element("small", "", "One paper per line. Separate the title, URL and optional publication year with |."));
    }
    input.value = values[key] ?? "";
    field.append(input);
    inputs.append(field);
  }
}

function paperLine([author, title, url, year]) {
  return [title || author, url, ...(year ? [year] : [])].join(" | ");
}

function initialFields() {
  $("#kind-fields").replaceChildren();
  renderFields();
  if (!editing) return;
  for (const field of $("#kind-fields").querySelectorAll("[name]")) {
    field.value = field.name === "papers" ? paperEntries(editing).map(paperLine).join("\n")
      : editing[field.name] ?? "";
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!canEdit()) return;
  const formData = new FormData(form);
  const topics = formData.getAll("topics");
  formData.delete("topics");
  const values = Object.fromEntries(formData);
  for (const key in values) values[key] = values[key].trim();
  if (!values.title) return form.elements.title.focus();
  if (values.launchYear) values.launchYear = Number(values.launchYear);
  else delete values.launchYear;
  if (values.plannedUpdates) values.plannedUpdates = values.plannedUpdates === "true";
  else delete values.plannedUpdates;
  if (values.papers) {
    const lines = values.papers.split("\n").filter(line => line.trim());
    const papers = lines.map(line => line.split("|").map(part => part.trim()));
    if (!papers.every(parts => {
      const [title, url, year] = parts;
      return parts.length <= 3 && title && /^https?:\/\/\S+$/i.test(url ?? "") && (!year || /^[1-9]\d{3}$/.test(year));
    })) {
      form.elements.papers.setCustomValidity("Use a title, an HTTP or HTTPS URL and an optional four-digit year on each line.");
      form.elements.papers.reportValidity();
      return;
    }
    const existing = new Map((editing?.papers ?? []).map(entry => {
      const paper = Array.isArray(entry) ? entry : climateMap.papers[entry];
      return [paper ? paperLine(paper) : "", entry];
    }));
    values.papers = papers.map(([title, url, year]) => {
      const paper = ["", title, url, ...(year ? [Number(year)] : [])];
      return existing.get(paperLine(paper)) ?? paper;
    });
  } else {
    values.papers = [];
  }

  const row = editing?.kind === values.kind ? editing.row :
    Math.max(-1, ...graph.nodes.filter(node => node.kind === values.kind).map(node => node.row)) + 1;
  const record = { ...values, topics, row, id: editing?.id ?? crypto.randomUUID() };
  const updated = { ...graph, nodes: editing ? graph.nodes.map(node => node.id === editing.id ? record : node) : [...graph.nodes, record] };
  writeGraph("map", { graph: updated }, "Record saved.", {
    error: $("#record-error"),
    onSuccess: () => {
      if (!matchesFilters(record)) clearFilters();
      selectedId = record.id;
      selectedLink = null;
      stopConnecting();
      editor.close();
    },
  });
});

form.addEventListener("input", event => event.target.setCustomValidity?.(""));
form.elements.kind.addEventListener("change", renderFields);
for (const column of columns) form.elements.kind.add(new Option(column.singular, column.id));

$("#topics").addEventListener("change", event => {
  const { checked, value } = event.target;
  if (checked) activeTopics.add(value);
  else activeTopics.delete(value);
  applyFilters();
});
const dropdowns = [...document.querySelectorAll(".catalog-filters details")];
for (const dropdown of dropdowns) {
  dropdown.addEventListener("toggle", () => {
    if (!dropdown.open) return;
    for (const other of dropdowns) {
      if (other !== dropdown) other.open = false;
    }
  });
}
document.addEventListener("click", event => {
  for (const dropdown of dropdowns) {
    if (!dropdown.contains(event.target)) dropdown.open = false;
  }
});

for (const filter of document.querySelectorAll("[data-range]")) {
  const rangeForm = filter.querySelector("form");
  const { from, to } = rangeForm.elements;
  const key = filter.dataset.range;
  rangeForm.addEventListener("input", () => to.setCustomValidity(""));
  rangeForm.addEventListener("submit", event => {
    event.preventDefault();
    const fromYear = from.valueAsNumber;
    const toYear = to.valueAsNumber;
    if (fromYear > toYear) {
      to.setCustomValidity("The end year must be at least the start year.");
      to.reportValidity();
      return;
    }
    ranges[key] = from.value || to.value ? { from: from.value ? fromYear : null, to: to.value ? toYear : null } : null;
    updateRangeLabel(filter, ranges[key]);
    filter.open = false;
    applyFilters();
  });
  rangeForm.addEventListener("reset", () => {
    to.setCustomValidity("");
    ranges[key] = null;
    updateRangeLabel(filter, null);
    filter.open = false;
    applyFilters();
  });
}
$("#status-filter").addEventListener("change", event => {
  statusFilter = event.target.value;
  applyFilters();
});
$("#clear-filters").addEventListener("click", () => {
  clearFilters();
  applyFilters();
});
$("#add").addEventListener("click", () => openEditor());
$("#remove").addEventListener("click", removeRecord);
$("#undo").addEventListener("click", () => writeGraph("undo", {}, "Last edit undone."));
$("#connect").addEventListener("click", () => connecting ? stopConnecting() : startConnecting());
$("#cancel-edit").addEventListener("click", () => editor.close());
$("#cancel-form").addEventListener("click", () => editor.close());
window.addEventListener("keydown", event => {
  if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
  const dropdown = dropdowns.find(item => item.open);
  if (dropdown) {
    dropdown.open = false;
    dropdown.querySelector("summary").focus();
    return;
  }
  if (connecting) stopConnecting();
  else if (selectedId) details.querySelector(".detail-tools .icon").click();
  else if (selectedLink) selectConnection(selectedLink);
});
window.addEventListener("pointermove", event => {
  if (!pointerStart) return;
  if (!cursor && Math.hypot(pointerStart.x - event.clientX, pointerStart.y - event.clientY) < 5) return;
  if (!cursor) startConnecting(pointerStart.id);
  cursor = { x: event.clientX, y: event.clientY };
  drawArrows();
});
window.addEventListener("pointerup", event => {
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-node]")?.dataset.node;
  if (pointerStart && cursor) {
    completedDrag = pointerStart.id;
    if (target && originId !== target) finishConnection(target);
    else stopConnecting();
  }
  pointerStart = null;
});
window.addEventListener("pointercancel", () => {
  if (pointerStart) stopConnecting();
});
function renderTopicEditor() {
  const list = $("#topic-list");
  list.replaceChildren();
  for (const topic of graph.topics) {
    const item = element("li");
    const control = button("−", () => {
      const updated = {
        ...graph,
        topics: graph.topics.filter(tag => tag.id !== topic.id),
        nodes: graph.nodes.map(node => ({ ...node, topics: node.topics.filter(id => id !== topic.id) })),
      };
      writeGraph("map", { graph: updated }, topic.label + " removed.", { error: $("#topic-error") });
    }, "icon", "Remove topic " + topic.label);
    item.append(element("span", "", topic.label), control);
    list.append(item);
  }
}

$("#manage-topics").addEventListener("click", () => {
  if (!canEdit()) return;
  $("#topic-filter").open = false;
  $("#topic-error").textContent = "";
  renderTopicEditor();
  topicEditor.showModal();
});

topicForm.addEventListener("submit", event => {
  event.preventDefault();
  const label = topicForm.elements.label.value.trim();
  if (!label) return;
  if (graph.topics.some(topic => topic.label.toLowerCase() === label.toLowerCase())) {
    $("#topic-error").textContent = "A topic with that name already exists.";
    return;
  }
  const topics = [...graph.topics, { id: crypto.randomUUID(), label }];
  writeGraph("map", { graph: { ...graph, topics } }, label + " added.", {
    error: $("#topic-error"), onSuccess: () => topicForm.reset(),
  });
});

for (const control of document.querySelectorAll("[data-close]")) {
  control.addEventListener("click", () => control.closest("dialog").close());
}

$("#account").addEventListener("click", async () => {
  if (saving) return;
  if (!admin) {
    $("#login-error").textContent = "";
    adminDialog.showModal();
    return;
  }
  try {
    const response = await api("logout", {});
    if (!response.ok) throw new Error();
    stopConnecting();
    setSnapshot(await response.json());
    showStatus("Signed out.");
  } catch {
    showStatus("Could not confirm sign-out. Try again.");
  }
});

adminForm.addEventListener("submit", async event => {
  event.preventDefault();
  const control = adminForm.querySelector("[type=submit]");
  if (control.disabled) return;
  control.disabled = true;
  $("#login-error").textContent = "";
  try {
    const response = await api("login", Object.fromEntries(new FormData(adminForm)));
    if (response.ok) {
      const snapshot = await response.json();
      adminDialog.close();
      setSnapshot(snapshot);
      showStatus("Signed in as admin.");
    } else {
      $("#login-error").textContent = response.status === 429 ? "Too many attempts. Try again in a minute." : "Sign-in failed. Check your username and password.";
    }
  } catch {
    $("#login-error").textContent = "Could not reach the server.";
  } finally {
    adminForm.elements.password.value = "";
    control.disabled = false;
  }
});

$("#import-draft").addEventListener("click", () => {
  if (!localDraft || !canEdit() || !confirm("Replace the shared map with your old browser edits? You can undo the import.")) return;
  writeGraph("map", { graph: localDraft }, "Browser edits imported.", { onSuccess: () => { localDraft = null; } });
});

$("#dismiss-wip")?.addEventListener("click", () => {
  $("#wip-banner").hidden = true;
  $(".brand").focus();
});

async function start() {
  try {
    const response = await api("map");
    if (response.ok && response.headers.get("Content-Type")?.includes("application/json")) {
      serverAvailable = true;
      setSnapshot(await response.json());
      try {
        const draft = JSON.parse(localStorage.getItem("climate-map-workspace-v1"));
        if (Array.isArray(draft?.nodes) && Array.isArray(draft?.links)) {
          const legacyTopics = [
            { id: "atmosphere", label: "Atmosphere" }, { id: "greenland", label: "Greenland ice" },
            { id: "antarctica", label: "Antarctic ice" }, { id: "weathering", label: "Rock weathering" },
          ];
          localDraft = {
            topics: legacyTopics,
            nodes: draft.nodes.map(({ topic, ...record }) => {
              const shared = graph.nodes.find(node => node.id === record.id && node.kind === record.kind);
              const lifecycle = Object.fromEntries(["launchYear", "status", "lastUpdated", "plannedUpdates", "statusNote", "statusSource"]
                .filter(key => shared?.[key] !== undefined).map(key => [key, shared[key]]));
              return { ...record, ...lifecycle, topics: [topic] };
            }),
            links: draft.links,
          };
        }
      } catch {
        // Browser drafts are optional; the shared map still loads.
      }
      updateEditingControls();
      return;
    }
  } catch {
    // A static deployment can still show the catalog.
  }
  try {
    const response = await fetch("seed-graph.json");
    if (!response.ok) throw new Error();
    setSnapshot({ graph: await response.json(), admin: false, canUndo: false });
  } catch {
    showStatus("Could not load the map. Refresh to try again.");
  }
}
start();
