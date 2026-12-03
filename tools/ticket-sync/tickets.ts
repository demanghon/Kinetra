/**
 * One-way sync specs/tickets/*.md → GitHub issues + Project (pure part: parse and render).
 * The markdown files stay the source of truth (docs/agents/issue-tracker.md); GitHub is a
 * read-only mirror, overwritten on every push to main.
 */
import { posix } from "node:path";

export interface Ticket {
  /** File stem, e.g. "20-on-device-video-analysis": stable key stored in the issue body. */
  key: string;
  path: string;
  number: number;
  title: string;
  /** Canonical triage role (docs/agents/triage-labels.md) or "resolved". */
  status: string;
  /** Free text after the role, e.g. "implémenté, à vérifier sur le Pixel". */
  statusNote: string;
  priority: string | null;
  blockedBy: number[];
  /** Markdown after the header lines (Status / Blocked by / Priority removed). */
  body: string;
}

export const STATUSES = ["needs-triage", "needs-info", "ready-for-agent", "ready-for-human", "resolved", "wontfix"] as const;
export const CLOSED_STATUSES = new Set(["resolved", "wontfix"]);
export const MARKER_PREFIX = "kinetra-ticket:";

const field = (md: string, name: string) => md.match(new RegExp(`^\\*\\*${name}:\\*\\*\\s*(.*)$`, "m"))?.[1].trim() ?? null;

export function parseTicket(path: string, md: string): Ticket {
  const key = posix.basename(path, ".md");
  const heading = md.match(/^#\s+(.+)$/m)?.[1].trim() ?? key;
  const number = Number(heading.match(/^(\d+)/)?.[1] ?? key.match(/^(\d+)/)?.[1] ?? NaN);
  if (!Number.isFinite(number)) throw new Error(`${path}: no ticket number`);

  const statusRaw = field(md, "Status") ?? "needs-triage";
  const status = statusRaw.match(/^[a-z-]+/)?.[0] ?? "needs-triage";
  if (!(STATUSES as readonly string[]).includes(status)) throw new Error(`${path}: unknown status "${status}"`);
  const statusNote = statusRaw.slice(status.length).trim().replace(/^\((.*)\)$/, "$1");

  const blockedRaw = field(md, "Blocked by") ?? "";
  const blockedBy = [...blockedRaw.matchAll(/(?:^|,\s*)(\d{1,3})(?=[\s:,]|$)/g)].map((m) => Number(m[1]));

  const body = md
    .replace(/^#\s+.+\n+/m, "")
    .replace(/^\*\*(Status|Blocked by|Priority):\*\*.*\n+/gm, "")
    .trim();

  return {
    key,
    path,
    number,
    title: heading,
    status,
    statusNote,
    priority: field(md, "Priority")?.toLowerCase() ?? null,
    blockedBy,
    body,
  };
}

/** Relative markdown links → absolute GitHub blob links (the issue is not next to the file). */
export function absolutizeLinks(md: string, filePath: string, blobBase: string): string {
  const dir = posix.dirname(filePath);
  return md.replace(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g, (_m, target: string) => {
    const resolved = posix.normalize(posix.join(dir, target));
    return `](${blobBase}/${resolved})`;
  });
}

export function labelsFor(t: Ticket): string[] {
  const labels = ["ticket", `status:${t.status}`];
  if (t.priority) labels.push(`priority:${t.priority}`);
  return labels;
}

export function issueTitle(t: Ticket): string {
  return t.title;
}

/** Issue body. `issueOf` maps a ticket number to its issue number (for "Bloqué par"). */
export function renderIssueBody(t: Ticket, blobBase: string, issueOf: (n: number) => number | undefined): string {
  const blocked = t.blockedBy.length
    ? t.blockedBy.map((n) => (issueOf(n) ? `#${issueOf(n)}` : `ticket ${String(n).padStart(2, "0")}`)).join(", ")
    : "aucun";
  const status = t.statusNote ? `\`${t.status}\` (${t.statusNote})` : `\`${t.status}\``;
  const meta = [`**Statut :** ${status}`, t.priority ? `**Priorité :** ${t.priority}` : null, `**Bloqué par :** ${blocked}`]
    .filter(Boolean)
    .join(" · ");
  return [
    `> [!NOTE]`,
    `> Miroir de [\`${t.path}\`](${blobBase}/${t.path}), mis à jour à chaque push sur \`main\`. Modifier le fichier, pas cette issue : toute modification ici est écrasée.`,
    "",
    meta,
    "",
    absolutizeLinks(t.body, t.path, blobBase),
    "",
    `<!-- ${MARKER_PREFIX}${t.key} -->`,
  ].join("\n");
}

export function markerOf(body: string | null | undefined): string | null {
  return body?.match(new RegExp(`<!-- ${MARKER_PREFIX}([\\w.-]+) -->`))?.[1] ?? null;
}
