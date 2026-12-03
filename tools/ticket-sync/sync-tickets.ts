/**
 * One-way sync specs/tickets/*.md → GitHub issues + GitHub Project (run by
 * .github/workflows/sync-tickets.yml on every push to main touching specs/tickets/).
 *
 *   node tools/ticket-sync/sync-tickets.ts --dry-run     # parse + print, no network
 *
 * Env: GITHUB_REPOSITORY (owner/name), ISSUES_TOKEN (issues: write), PROJECT_TOKEN (classic PAT
 * with `project` scope; optional: without it the Project board is skipped), PROJECT_TITLE.
 *
 * Issues are matched by a hidden marker (`<!-- kinetra-ticket:<file stem> -->`), never by title,
 * and only updated when something changed. A deleted ticket file closes its issue (not planned).
 */
import { readdirSync, readFileSync } from "node:fs";
import {
  CLOSED_STATUSES,
  STATUSES,
  issueTitle,
  labelsFor,
  markerOf,
  parseTicket,
  renderIssueBody,
  type Ticket,
} from "./tickets.ts";

const API = "https://api.github.com";
const dryRun = process.argv.includes("--dry-run");
const repo = process.env.GITHUB_REPOSITORY ?? "demanghon/Kinetra";
const [owner, name] = repo.split("/");
const branch = process.env.SYNC_BRANCH ?? "main";
const blobBase = `https://github.com/${repo}/blob/${branch}`;
const projectTitle = process.env.PROJECT_TITLE ?? "Kinetra — Tickets";

const STATUS_STYLE: Record<string, { color: string; project: string; description: string }> = {
  "needs-triage": { color: "ededed", project: "GRAY", description: "À évaluer" },
  "needs-info": { color: "fbca04", project: "YELLOW", description: "En attente d'information" },
  "ready-for-agent": { color: "1d76db", project: "BLUE", description: "Spécifié, prêt pour un agent" },
  "ready-for-human": { color: "5319e7", project: "PURPLE", description: "Action humaine (matériel, terrain, vérification)" },
  resolved: { color: "0e8a16", project: "GREEN", description: "Terminé" },
  wontfix: { color: "b60205", project: "RED", description: "Ne sera pas fait" },
};
const PRIORITY_STYLE: Record<string, { color: string; project: string }> = {
  haute: { color: "d93f0b", project: "RED" },
  moyenne: { color: "fbca04", project: "YELLOW" },
  basse: { color: "c2e0c6", project: "GRAY" },
};

function loadTickets(): Ticket[] {
  const dir = "specs/tickets";
  return readdirSync(dir)
    .filter((f) => /^\d+-.+\.md$/.test(f))
    .sort()
    .map((f) => parseTicket(`${dir}/${f}`, readFileSync(`${dir}/${f}`, "utf8")));
}

// ---- REST -------------------------------------------------------------------------------

async function rest<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "kinetra-ticket-sync",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

async function paginate<T>(token: string, path: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const sep = path.includes("?") ? "&" : "?";
    const batch = await rest<T[]>(token, "GET", `${path}${sep}per_page=100&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) return out;
  }
}

interface Issue {
  number: number;
  node_id: string;
  title: string;
  body: string | null;
  state: "open" | "closed";
  labels: { name: string }[];
  pull_request?: unknown;
}

async function ensureLabels(token: string, tickets: Ticket[]) {
  const existing = new Set((await paginate<{ name: string }>(token, `/repos/${repo}/labels`)).map((l) => l.name));
  const wanted = new Map<string, { color: string; description: string }>();
  wanted.set("ticket", { color: "0052cc", description: "Miroir d'un ticket specs/tickets/ (ne pas éditer ici)" });
  for (const s of STATUSES) wanted.set(`status:${s}`, { color: STATUS_STYLE[s].color, description: STATUS_STYLE[s].description });
  for (const t of tickets) {
    if (t.priority) wanted.set(`priority:${t.priority}`, { color: PRIORITY_STYLE[t.priority]?.color ?? "cccccc", description: "Priorité du ticket" });
  }
  for (const [label, style] of wanted) {
    if (!existing.has(label)) {
      await rest(token, "POST", `/repos/${repo}/labels`, { name: label, ...style });
      console.log(`label + ${label}`);
    }
  }
}

async function syncIssues(token: string, tickets: Ticket[]): Promise<Map<string, Issue>> {
  await ensureLabels(token, tickets);
  const all = await paginate<Issue>(token, `/repos/${repo}/issues?state=all&labels=ticket`);
  const byKey = new Map<string, Issue>();
  for (const i of all) {
    const k = markerOf(i.body);
    if (k && !i.pull_request) byKey.set(k, i);
  }

  // Pass 1: every ticket gets an issue (numbers are needed for "Bloqué par #n").
  for (const t of tickets) {
    if (byKey.has(t.key)) continue;
    const created = await rest<Issue>(token, "POST", `/repos/${repo}/issues`, {
      title: issueTitle(t),
      body: renderIssueBody(t, blobBase, () => undefined),
      labels: labelsFor(t),
    });
    byKey.set(t.key, created);
    console.log(`issue + #${created.number} ${t.key}`);
  }

  const issueOfNumber = new Map(tickets.map((t) => [t.number, byKey.get(t.key)!.number]));

  // Pass 2: bring each issue to the file's state.
  for (const t of tickets) {
    const issue = byKey.get(t.key)!;
    const body = renderIssueBody(t, blobBase, (n) => issueOfNumber.get(n));
    const labels = labelsFor(t);
    const state = CLOSED_STATUSES.has(t.status) ? "closed" : "open";
    const keepLabels = issue.labels.map((l) => l.name).filter((l) => !/^(ticket|status:|priority:)/.test(l));
    const nextLabels = [...labels, ...keepLabels];
    const same =
      issue.title === issueTitle(t) &&
      (issue.body ?? "") === body &&
      issue.state === state &&
      [...issue.labels.map((l) => l.name)].sort().join() === [...nextLabels].sort().join();
    if (same) continue;
    const updated = await rest<Issue>(token, "PATCH", `/repos/${repo}/issues/${issue.number}`, {
      title: issueTitle(t),
      body,
      labels: nextLabels,
      state,
      ...(state === "closed" ? { state_reason: t.status === "wontfix" ? "not_planned" : "completed" } : {}),
    });
    byKey.set(t.key, updated);
    console.log(`issue ~ #${issue.number} ${t.key} (${t.status})`);
  }

  // Ticket files removed from the repo: close their issue.
  const keys = new Set(tickets.map((t) => t.key));
  for (const [k, issue] of byKey) {
    if (keys.has(k) || issue.state === "closed") continue;
    await rest(token, "PATCH", `/repos/${repo}/issues/${issue.number}`, { state: "closed", state_reason: "not_planned" });
    console.log(`issue × #${issue.number} ${k} (fichier supprimé)`);
  }
  return byKey;
}

// ---- Project (GraphQL) ------------------------------------------------------------------

async function gql<T>(token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${API}/graphql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "kinetra-ticket-sync" },
    body: JSON.stringify({ query, variables }),
  });
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (!res.ok || json.errors?.length) throw new Error(`GraphQL: ${res.status} ${JSON.stringify(json.errors ?? json)}`);
  return json.data as T;
}

interface SelectField {
  id: string;
  name: string;
  options: { id: string; name: string }[];
}

async function projectFields(token: string, projectId: string): Promise<SelectField[]> {
  const d = await gql<{ node: { fields: { nodes: (SelectField | Record<string, never>)[] } } }>(
    token,
    `query($id: ID!) { node(id: $id) { ... on ProjectV2 { fields(first: 50) { nodes {
       ... on ProjectV2SingleSelectField { id name options { id name } } } } } } }`,
    { id: projectId }
  );
  return d.node.fields.nodes.filter((f): f is SelectField => "options" in f);
}

/** Single-select field whose options are exactly `options` (created or rewritten if needed). */
async function ensureSelectField(
  token: string,
  projectId: string,
  fieldName: string,
  options: { name: string; color: string; description: string }[]
): Promise<SelectField> {
  const want = options.map((o) => o.name).join("|");
  let field = (await projectFields(token, projectId)).find((f) => f.name === fieldName);
  if (field && field.options.map((o) => o.name).join("|") === want) return field;
  if (field) {
    await gql(
      token,
      `mutation($f: ID!, $o: [ProjectV2SingleSelectFieldOptionInput!]!) {
         updateProjectV2Field(input: { fieldId: $f, singleSelectOptions: $o }) { projectV2Field { ... on ProjectV2SingleSelectField { id } } } }`,
      { f: field.id, o: options }
    );
  } else {
    await gql(
      token,
      `mutation($p: ID!, $n: String!, $o: [ProjectV2SingleSelectFieldOptionInput!]!) {
         createProjectV2Field(input: { projectId: $p, dataType: SINGLE_SELECT, name: $n, singleSelectOptions: $o }) {
           projectV2Field { ... on ProjectV2SingleSelectField { id } } } }`,
      { p: projectId, n: fieldName, o: options }
    );
  }
  console.log(`project field ~ ${fieldName}`);
  field = (await projectFields(token, projectId)).find((f) => f.name === fieldName);
  if (!field) throw new Error(`field ${fieldName} missing after update`);
  return field;
}

async function syncProject(token: string, tickets: Ticket[], issues: Map<string, Issue>) {
  const who = await gql<{ repository: { id: string; owner: { id: string; login: string } } }>(
    token,
    `query($o: String!, $n: String!) { repository(owner: $o, name: $n) { id owner { id login } } }`,
    { o: owner, n: name }
  );
  const ownerQuery = `query($l: String!) { user(login: $l) { projectsV2(first: 100) { nodes { id title closed } } } }`;
  const list = await gql<{ user: { projectsV2: { nodes: { id: string; title: string; closed: boolean }[] } } }>(token, ownerQuery, {
    l: who.repository.owner.login,
  });
  let projectId = list.user.projectsV2.nodes.find((p) => p.title === projectTitle && !p.closed)?.id;
  if (!projectId) {
    const created = await gql<{ createProjectV2: { projectV2: { id: string; url: string } } }>(
      token,
      `mutation($o: ID!, $t: String!, $r: ID!) { createProjectV2(input: { ownerId: $o, title: $t, repositoryId: $r }) { projectV2 { id url } } }`,
      { o: who.repository.owner.id, t: projectTitle, r: who.repository.id }
    );
    projectId = created.createProjectV2.projectV2.id;
    console.log(`project + ${created.createProjectV2.projectV2.url}`);
  }

  // The built-in "Status" field drives the board columns: one column per triage role.
  const statusField = await ensureSelectField(
    token,
    projectId,
    "Status",
    STATUSES.map((s) => ({ name: s, color: STATUS_STYLE[s].project, description: STATUS_STYLE[s].description }))
  );
  const priorities = [...new Set(["haute", "moyenne", "basse", ...tickets.flatMap((t) => (t.priority ? [t.priority] : []))])];
  const priorityField = await ensureSelectField(
    token,
    projectId,
    "Priorité",
    priorities.map((p) => ({ name: p, color: PRIORITY_STYLE[p]?.project ?? "GRAY", description: "" }))
  );

  // Current item values, to only write what changed.
  const items = new Map<string, { id: string; status?: string; priority?: string }>();
  let cursor: string | null = null;
  do {
    const d: {
      node: {
        items: {
          pageInfo: { hasNextPage: boolean; endCursor: string };
          nodes: {
            id: string;
            content: { id?: string } | null;
            fieldValues: { nodes: { name?: string; field?: { name: string } }[] };
          }[];
        };
      };
    } = await gql(
      token,
      `query($id: ID!, $c: String) { node(id: $id) { ... on ProjectV2 { items(first: 100, after: $c) {
         pageInfo { hasNextPage endCursor }
         nodes { id content { ... on Issue { id } }
           fieldValues(first: 20) { nodes { ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2SingleSelectField { name } } } } } } } } } }`,
      { id: projectId, c: cursor }
    );
    for (const it of d.node.items.nodes) {
      if (!it.content?.id) continue;
      const v = (f: string) => it.fieldValues.nodes.find((x) => x.field?.name === f)?.name;
      items.set(it.content.id, { id: it.id, status: v("Status"), priority: v("Priorité") });
    }
    cursor = d.node.items.pageInfo.hasNextPage ? d.node.items.pageInfo.endCursor : null;
  } while (cursor);

  const setSelect = (itemId: string, field: SelectField, value: string | null) =>
    value
      ? gql(
          token,
          `mutation($p: ID!, $i: ID!, $f: ID!, $o: String!) { updateProjectV2ItemFieldValue(input: {
             projectId: $p, itemId: $i, fieldId: $f, value: { singleSelectOptionId: $o } }) { projectV2Item { id } } }`,
          { p: projectId, i: itemId, f: field.id, o: field.options.find((o) => o.name === value)!.id }
        )
      : gql(
          token,
          `mutation($p: ID!, $i: ID!, $f: ID!) { clearProjectV2ItemFieldValue(input: { projectId: $p, itemId: $i, fieldId: $f }) { projectV2Item { id } } }`,
          { p: projectId, i: itemId, f: field.id }
        );

  for (const t of tickets) {
    const issue = issues.get(t.key)!;
    let item = items.get(issue.node_id);
    if (!item) {
      const d = await gql<{ addProjectV2ItemById: { item: { id: string } } }>(
        token,
        `mutation($p: ID!, $c: ID!) { addProjectV2ItemById(input: { projectId: $p, contentId: $c }) { item { id } } }`,
        { p: projectId, c: issue.node_id }
      );
      item = { id: d.addProjectV2ItemById.item.id };
      console.log(`project + #${issue.number}`);
    }
    if (item.status !== t.status) await setSelect(item.id, statusField, t.status);
    if ((item.priority ?? null) !== t.priority) await setSelect(item.id, priorityField, t.priority);
  }
}

// ---- main -------------------------------------------------------------------------------

async function main() {
  const tickets = loadTickets();
  if (dryRun) {
    for (const t of tickets) {
      console.log(`${String(t.number).padStart(2, "0")} [${t.status}${t.priority ? ` · ${t.priority}` : ""}] ${t.title}` +
        (t.blockedBy.length ? `  ← ${t.blockedBy.join(", ")}` : ""));
    }
    console.log(`\n${tickets.length} tickets, aucun appel réseau (--dry-run).`);
    return;
  }
  const issuesToken = process.env.ISSUES_TOKEN;
  if (!issuesToken) throw new Error("ISSUES_TOKEN manquant");
  const issues = await syncIssues(issuesToken, tickets);
  const projectToken = process.env.PROJECT_TOKEN;
  if (projectToken) await syncProject(projectToken, tickets, issues);
  else console.log("::warning::Secret KINETRA_PROJECT_TOKEN absent : issues synchronisées, tableau Project ignoré.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
