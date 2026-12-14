const columns = [
  { kind: "platform", label: "Observing platforms", singular: "Observing platform" },
  { kind: "method", label: "Measurements", singular: "Measurement" },
  { kind: "dataset", label: "Datasets", singular: "Dataset" },
];

const topics = document.querySelector("#topics");
const mapScroll = document.querySelector("#map-scroll");
const details = document.querySelector("#details");
const experiments = document.querySelector("#experiments");
const experimentList = document.querySelector("#experiment-list");
const records = new Map([...climateMap.nodes, ...climateMap.experiments].map(record => [record.id, record]));
const buttons = new Map();
let svg;
let activeLinks = [];
let selected;
let resizeObserver;

function element(tag, className, label) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (label) node.textContent = label;
  return node;
}

function recordButton(record) {
  const button = element("button", "record " + (record.kind ?? "experiment"));
  button.type = "button";
  button.setAttribute("aria-controls", "details");
  button.append(element("strong", "", record.title), element("span", "", record.subtitle ?? record.period));
  button.addEventListener("click", () => {
    select(record.id);
    if (!record.kind || matchMedia("(max-width: 980px)").matches) {
      details.scrollIntoView({ block: "nearest" });
    }
  });
  buttons.set(record.id, button);
  return button;
}

function drawLinks() {
  if (!svg) return;
  const frame = svg.getBoundingClientRect();
  const sources = selected.kind ? [selected.id] : selected.related ?? [];
  const highlighted = new Set();
  const related = new Set(sources);

  for (const start of sources) {
    for (const origin of [0, 1]) {
      const queue = [start];
      const visited = new Set(queue);
      for (const id of queue) {
        for (const link of activeLinks) {
          if (link[origin] !== id) continue;
          highlighted.add(link);
          const next = link[1 - origin];
          related.add(next);
          if (!visited.has(next)) {
            visited.add(next);
            queue.push(next);
          }
        }
      }
    }
  }

  svg.querySelectorAll("path.edge").forEach(path => path.remove());
  const orderedLinks = [...activeLinks.filter(link => !highlighted.has(link)), ...highlighted];
  for (const link of orderedLinks) {
    const from = buttons.get(link[0]).getBoundingClientRect();
    const to = buttons.get(link[1]).getBoundingClientRect();
    const x1 = from.right - frame.left;
    const x2 = to.left - frame.left - 4;
    const y1 = (from.top + from.bottom) / 2 - frame.top;
    const y2 = (to.top + to.bottom) / 2 - frame.top;
    const mid = (x1 + x2) / 2;
    const isHighlighted = highlighted.has(link);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("class", isHighlighted ? "edge active" : "edge");
    path.setAttribute("marker-end", isHighlighted ? "url(#arrow-active)" : "url(#arrow)");
    path.setAttribute("d", `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`);
    svg.append(path);
  }

  for (const [id, button] of buttons) {
    button.classList.toggle("connected", related.has(id));
  }
}

function select(id) {
  selected = records.get(id);
  for (const [recordId, button] of buttons) {
    button.setAttribute("aria-pressed", String(recordId === id));
  }

  const kind = columns.find(column => column.kind === selected.kind)?.singular ?? "Experiment or event";
  const type = element("p", "record-type " + (selected.kind ?? ""), kind);
  const subtitle = selected.subtitle ? element("p", "detail-subtitle", selected.subtitle) : null;
  details.replaceChildren(type, element("h3", "", selected.title));
  if (subtitle) details.append(subtitle);
  details.append(element("p", "description", selected.description));

  const facts = element("dl", "facts");
  if (selected.kind === "platform") {
    facts.append(element("dt", "", selected.period ? "Campaign period" : "Service dates"),
      element("dd", "", selected.period ?? "Unspecified in the brief"));
  } else if (selected.period) {
    facts.append(element("dt", "", "Period"), element("dd", "", selected.period));
  }
  if (facts.childElementCount) details.append(facts);

  const outgoing = activeLinks.filter(([from]) => from === id).map(([, to]) => to);
  const incoming = activeLinks.filter(([, to]) => to === id).map(([from]) => from);
  addRecordLinks(selected.kind === "platform" ? "Mapped measurements" : "Leads to", outgoing);
  addRecordLinks("Observations from", incoming);
  addRecordLinks("Related records", selected.related ?? []);

  if (selected.papers?.length) {
    const list = element("ul", "papers");
    for (const paperId of selected.papers) {
      const [author, title, url] = climateMap.papers[paperId];
      const link = element("a", "", author);
      link.href = url;
      const item = element("li");
      item.append(link, element("span", "", title));
      list.append(item);
    }
    details.append(element("h4", "", "Referenced papers"), list);
  }
  drawLinks();
}

function addRecordLinks(heading, ids) {
  if (!ids.length) return;
  const list = element("ul", "record-links");
  for (const id of ids) {
    const button = element("button", "", records.get(id).title);
    button.type = "button";
    button.addEventListener("click", () => {
      select(id);
      buttons.get(id)?.focus({ preventScroll: true });
    });
    const item = element("li");
    item.append(button);
    list.append(item);
  }
  details.append(element("h4", "", heading), list);
}

function showTopic(topicId) {
  const topic = climateMap.topics.find(item => item.id === topicId);
  document.querySelector("#topic-title").textContent = topic.label;
  document.querySelector("#topic-description").textContent = topic.description;
  for (const button of topics.children) {
    button.setAttribute("aria-pressed", String(button.dataset.topic === topicId));
  }

  resizeObserver?.disconnect();
  buttons.clear();
  svg = undefined;
  mapScroll.replaceChildren();
  mapScroll.removeAttribute("tabindex");
  mapScroll.removeAttribute("role");
  mapScroll.removeAttribute("aria-label");
  mapScroll.scrollLeft = 0;
  experimentList.replaceChildren();
  const nodes = climateMap.nodes.filter(node => node.topic === topicId);
  const topicIds = new Set(nodes.map(node => node.id));
  activeLinks = climateMap.links.filter(([from, to]) => topicIds.has(from) && topicIds.has(to));
  const events = climateMap.experiments.filter(experiment => experiment.topic === topicId);
  experiments.hidden = !events.length;
  for (const experiment of events) experimentList.append(recordButton(experiment));

  if (!nodes.length) {
    mapScroll.append(element("div", "empty", "No observation pathways are listed for this topic in the research brief."));
    details.replaceChildren(element("h3", "", "Record details"),
      element("p", "description", "Platform, measurement and dataset details will appear here when this topic has records."));
    if (events.length) select(events[0].id);
    return;
  }

  const grid = element("div", "graph");
  for (const column of columns) {
    const group = element("section", "column");
    const heading = element("h3", "column-heading " + column.kind, column.label);
    heading.id = "heading-" + column.kind;
    group.setAttribute("aria-labelledby", heading.id);
    group.append(heading);
    for (const node of nodes.filter(node => node.kind === column.kind)) group.append(recordButton(node));
    grid.append(group);
  }

  svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<defs>
    <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
      <path fill="#879e98" d="M 0 0 L 8 4 L 0 8 Z"/>
    </marker>
    <marker id="arrow-active" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
      <path fill="#247358" d="M 0 0 L 8 4 L 0 8 Z"/>
    </marker>
  </defs>`;
  grid.prepend(svg);
  mapScroll.append(grid);
  mapScroll.tabIndex = 0;
  mapScroll.setAttribute("role", "region");
  mapScroll.setAttribute("aria-label", "Platform, measurement and dataset diagram");
  select(nodes[0].id);
  resizeObserver = new ResizeObserver(drawLinks);
  resizeObserver.observe(grid);
}

for (const topic of climateMap.topics) {
  const button = element("button", "", topic.label);
  button.type = "button";
  button.dataset.topic = topic.id;
  button.addEventListener("click", () => showTopic(topic.id));
  topics.append(button);
}
showTopic(climateMap.topics[0].id);
