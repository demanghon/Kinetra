/**
 * Free-sweep scan memory (spec 03 · REQ-BAG-003): the golfer moves the phone around the
 * club (sole, back of the head, hosel, shaft label) and every line read during the scan is
 * kept, so information seen at different moments and angles combines into one identity.
 *
 * Lines are ordered by how often they were read (then first seen): a stray digit from the
 * background, read once, ranks behind the iron number read on many frames, so the matcher
 * (which takes the first code / loft it can resolve) favours the stable reading.
 */
export interface ScanMemory {
  readonly lines: Map<string, { text: string; count: number; firstSeen: number }>;
  frames: number;
}

/** Above this, the least-read lines are dropped (keeps matching fast and noise bounded). */
export const MAX_MEMORY_LINES = 80;

export function createScanMemory(): ScanMemory {
  return { lines: new Map(), frames: 0 };
}

function keyOf(line: string): string {
  return line.trim().toUpperCase().replace(/\s+/g, " ");
}

/** Adds one frame's lines; returns the memory's ordered union. */
export function rememberFrame(memory: ScanMemory, lines: string[]): string[] {
  memory.frames += 1;
  const seenThisFrame = new Set<string>();
  for (const raw of lines) {
    const key = keyOf(raw);
    if (key.length === 0 || seenThisFrame.has(key)) continue;
    seenThisFrame.add(key);
    const entry = memory.lines.get(key);
    if (entry) entry.count += 1;
    else memory.lines.set(key, { text: raw.trim(), count: 1, firstSeen: memory.frames });
  }
  if (memory.lines.size > MAX_MEMORY_LINES) {
    const weakest = [...memory.lines.entries()]
      .sort((a, b) => a[1].count - b[1].count || a[1].firstSeen - b[1].firstSeen)
      .slice(0, memory.lines.size - MAX_MEMORY_LINES);
    for (const [key] of weakest) memory.lines.delete(key);
  }
  return memoryUnion(memory);
}

export function memoryUnion(memory: ScanMemory): string[] {
  return [...memory.lines.values()]
    .sort((a, b) => b.count - a.count || a.firstSeen - b.firstSeen)
    .map((e) => e.text);
}
