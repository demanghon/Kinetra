import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { absolutizeLinks, labelsFor, markerOf, parseTicket, renderIssueBody } from "./tickets.ts";

const blob = "https://github.com/o/r/blob/main";

const md = `# 20: Analyse vidéo sur le téléphone

**What to build:** Porter l'analyse ([ADR-0011](../../docs/adr/0011-x.md), [spec](../02-video.md#req)).

**Blocked by:** 03: Shaft Solver (\`imu-engine\` Part 2), 05: Single-Smartphone Video Session, Draft 2020-12

**Status:** ready-for-human (implémenté, à vérifier sur le Pixel)

**Priority:** Haute

- [ ] Modèle embarqué
- [x] Même sortie
`;

test("parses number, status + note, priority and blocking tickets", () => {
  const t = parseTicket("specs/tickets/20-on-device.md", md);
  assert.equal(t.key, "20-on-device");
  assert.equal(t.number, 20);
  assert.equal(t.title, "20: Analyse vidéo sur le téléphone");
  assert.equal(t.status, "ready-for-human");
  assert.equal(t.statusNote, "implémenté, à vérifier sur le Pixel");
  assert.equal(t.priority, "haute");
  assert.deepEqual(t.blockedBy, [3, 5]);
  assert.ok(!t.body.includes("**Status:**"));
  assert.ok(t.body.includes("- [x] Même sortie"));
  assert.deepEqual(labelsFor(t), ["ticket", "status:ready-for-human", "priority:haute"]);
});

test("relative links point to the file on GitHub", () => {
  const out = absolutizeLinks("[a](../../docs/adr/x.md) [b](../02-v.md#r) [c](https://e.com) [d](#top)", "specs/tickets/20-x.md", blob);
  assert.equal(out, `[a](${blob}/docs/adr/x.md) [b](${blob}/specs/02-v.md#r) [c](https://e.com) [d](#top)`);
});

test("issue body: source note, blocking issues by number, hidden marker", () => {
  const t = parseTicket("specs/tickets/20-on-device.md", md);
  const body = renderIssueBody(t, blob, (n) => (n === 3 ? 41 : undefined));
  assert.match(body, /Bloqué par :\*\* #41, ticket 05/);
  assert.match(body, /Miroir de \[`specs\/tickets\/20-on-device.md`\]/);
  assert.equal(markerOf(body), "20-on-device");
  assert.equal(markerOf("no marker"), null);
});

test("every ticket in the repo parses", () => {
  const dir = new URL("../../specs/tickets/", import.meta.url);
  const files = readdirSync(dir).filter((f) => /^\d+-.+\.md$/.test(f));
  assert.ok(files.length >= 20);
  const numbers = new Set<number>();
  for (const f of files) {
    const t = parseTicket(`specs/tickets/${f}`, readFileSync(new URL(f, dir), "utf8"));
    assert.ok(!numbers.has(t.number), `duplicate ticket number ${t.number}`);
    numbers.add(t.number);
  }
  for (const f of files) {
    const t = parseTicket(`specs/tickets/${f}`, readFileSync(new URL(f, dir), "utf8"));
    for (const b of t.blockedBy) assert.ok(numbers.has(b), `${f}: blocked by unknown ticket ${b}`);
  }
});
