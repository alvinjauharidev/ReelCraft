export interface CaptionWord {
  text: string;
  start: number;
  end: number;
  probability?: number;
}

export interface EditableCaptionRow {
  id: number;
  start: number;
  end: number;
  origStart: number;
  origEnd: number;
  text: string;
  words?: CaptionWord[];
}

function round3(n: number): number {
  return Number(Math.max(0, n).toFixed(3));
}

/** Merge detached symbol/punctuation tokens (e.g. "100" + "%") onto the preceding word. */
function mergeDetachedTokens(rawWords: CaptionWord[]): CaptionWord[] {
  const merged: CaptionWord[] = [];
  for (const w of rawWords) {
    const t = String(w.text ?? "").trim();
    if (!t) continue;
    if (/^[%.,!?;:)\]]+$/.test(t) && merged.length > 0) {
      const prev = merged[merged.length - 1];
      prev.text = `${prev.text}${t}`;
      prev.end = Math.max(prev.end, w.end);
    } else {
      merged.push({ ...w, text: t });
    }
  }
  return merged;
}

export function rebuildWordsForRow(row: EditableCaptionRow): EditableCaptionRow {
  const tokens = row.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { ...row, words: [] };
  }
  const span = Math.max(0.15, row.end - row.start);
  const step = span / tokens.length;
  const words: CaptionWord[] = tokens.map((tok, i) => ({
    text: tok,
    start: round3(row.start + i * step),
    end: round3(row.start + (i + 1) * step),
  }));
  return { ...row, words };
}

/**
 * Convert Whisper transcript into Per-Caption Display rows (2-4 words or ~20 chars per row, ~0.8s-1.8s).
 * Preserves user-edited segments 1:1 if already chunked.
 */
export function buildPerCaptionRows(transcript: {
  duration?: number;
  userEditedAt?: string;
  segments?: Array<{ id: number; start: number; end: number; text: string; words?: CaptionWord[] }>;
  words?: CaptionWord[];
}): EditableCaptionRow[] {
  const segs = Array.isArray(transcript.segments) ? transcript.segments : [];
  if (transcript.userEditedAt && segs.length > 0) {
    return segs.map((s, idx) => ({
      id: s.id ?? idx + 1,
      start: round3(s.start),
      end: round3(Math.max(s.start + 0.15, s.end)),
      origStart: round3(s.start),
      origEnd: round3(Math.max(s.start + 0.15, s.end)),
      text: s.text,
      words: s.words,
    }));
  }

  const allWords = mergeDetachedTokens(
    Array.isArray(transcript.words) && transcript.words.length > 0
      ? transcript.words
      : segs.flatMap((s) =>
          Array.isArray(s.words) && s.words.length > 0
            ? s.words
            : s.text
                .trim()
                .split(/\s+/)
                .filter(Boolean)
                .map((tok, idx, arr) => {
                  const span = Math.max(0.15, s.end - s.start);
                  const step = span / Math.max(1, arr.length);
                  return {
                    text: tok,
                    start: s.start + idx * step,
                    end: s.start + (idx + 1) * step,
                  };
                }),
        ),
  );

  if (allWords.length === 0) return [];

  const rows: EditableCaptionRow[] = [];
  let buf: CaptionWord[] = [];
  let rowId = 1;

  const flush = () => {
    if (buf.length === 0) return;
    const start = round3(buf[0].start);
    const end = round3(Math.max(start + 0.25, buf[buf.length - 1].end));
    rows.push({
      id: rowId++,
      start,
      end,
      origStart: start,
      origEnd: end,
      text: buf.map((w) => w.text).join(" "),
      words: buf.map((w) => ({ ...w })),
    });
    buf = [];
  };

  for (const w of allWords) {
    const nextCharLen = buf.map((x) => x.text).join(" ").length + (buf.length > 0 ? 1 : 0) + w.text.length;
    const prevDur = buf.length > 0 ? w.end - buf[0].start : 0;
    const gap = buf.length > 0 ? w.start - buf[buf.length - 1].end : 0;

    if (buf.length > 0 && (buf.length >= 4 || nextCharLen > 22 || prevDur > 1.8 || gap > 0.45)) {
      flush();
    }
    buf.push(w);
    if (/[.!?]$/.test(w.text) && buf.length >= 2) {
      flush();
    }
  }
  flush();
  return rows;
}

/**
 * Ripple-sync timestamps chronologically so captions never overlap.
 */
export function updateCaptionTimestamp(
  rows: EditableCaptionRow[],
  index: number,
  field: "start" | "end",
  rawValue: number,
): EditableCaptionRow[] {
  if (!Number.isFinite(rawValue) || index < 0 || index >= rows.length) return rows;
  const next = rows.map((r) => ({ ...r }));
  const cur = next[index];
  const val = round3(Math.max(0, rawValue));

  if (field === "start") {
    cur.start = val;
    if (cur.end < cur.start + 0.15) {
      cur.end = round3(cur.start + 0.15);
    }
    // Pull previous rows back if needed to prevent overlap
    for (let i = index - 1; i >= 0; i--) {
      if (next[i].end > next[i + 1].start) {
        next[i].end = next[i + 1].start;
        if (next[i].start > next[i].end - 0.15) {
          next[i].start = round3(Math.max(0, next[i].end - 0.15));
        }
        next[i] = rebuildWordsForRow(next[i]);
      }
    }
  } else {
    cur.end = round3(Math.max(cur.start + 0.15, val));
  }

  // Push subsequent rows forward if needed to prevent overlap
  for (let i = index + 1; i < next.length; i++) {
    if (next[i].start < next[i - 1].end) {
      const dur = Math.max(0.15, next[i].end - next[i].start);
      next[i].start = next[i - 1].end;
      next[i].end = round3(next[i].start + dur);
      next[i] = rebuildWordsForRow(next[i]);
    }
  }

  next[index] = rebuildWordsForRow(cur);
  return next;
}

/**
 * Split 1 caption row into 2 rows at cursor character index (or midpoint word boundary).
 */
export function splitCaptionAt(
  rows: EditableCaptionRow[],
  index: number,
  cursorPos?: number | null,
): EditableCaptionRow[] {
  const target = rows[index];
  if (!target) return rows;
  const text = target.text.trim();
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return rows;

  let splitWordIdx = Math.ceil(tokens.length / 2);
  if (typeof cursorPos === "number" && cursorPos > 0 && cursorPos < text.length) {
    let charAcc = 0;
    for (let i = 0; i < tokens.length - 1; i++) {
      charAcc += tokens[i].length + 1;
      if (charAcc >= cursorPos) {
        splitWordIdx = Math.max(1, i + 1);
        break;
      }
    }
  }

  const leftText = tokens.slice(0, splitWordIdx).join(" ");
  const rightText = tokens.slice(splitWordIdx).join(" ");
  const span = Math.max(0.3, target.end - target.start);
  const ratio = splitWordIdx / tokens.length;
  const midTime = round3(
    Math.min(target.end - 0.15, Math.max(target.start + 0.15, target.start + span * ratio)),
  );

  const leftRow = rebuildWordsForRow({
    ...target,
    end: midTime,
    text: leftText,
  });
  const rightRow = rebuildWordsForRow({
    id: Date.now() + Math.floor(Math.random() * 1000),
    start: midTime,
    end: target.end,
    origStart: midTime,
    origEnd: target.origEnd,
    text: rightText,
  });

  return [...rows.slice(0, index), leftRow, rightRow, ...rows.slice(index + 1)];
}

/** Merge row `index` into `index - 1`. */
export function mergeCaptionWithPrev(rows: EditableCaptionRow[], index: number): EditableCaptionRow[] {
  if (index <= 0 || index >= rows.length) return rows;
  const prev = rows[index - 1];
  const cur = rows[index];
  const merged = rebuildWordsForRow({
    ...prev,
    end: Math.max(prev.end, cur.end),
    origEnd: Math.max(prev.origEnd, cur.origEnd),
    text: [prev.text.trim(), cur.text.trim()].filter(Boolean).join(" "),
  });
  return [...rows.slice(0, index - 1), merged, ...rows.slice(index + 1)];
}

/**
 * Insert a new caption row at `insertIndex` and ripple-shift subsequent rows if inserted in the middle.
 */
export function insertCaptionAt(
  rows: EditableCaptionRow[],
  insertIndex: number,
  maxDuration = 60,
): EditableCaptionRow[] {
  const isEnd = insertIndex >= rows.length;
  const prev = insertIndex > 0 ? rows[insertIndex - 1] : null;
  const start = prev ? round3(prev.end) : 0;
  const defaultSpan = 1.2;
  const end = isEnd
    ? round3(Math.max(start + 0.3, Math.min(Math.max(maxDuration, start + defaultSpan), start + defaultSpan)))
    : round3(start + defaultSpan);
  const delta = round3(end - start);

  const newRow = rebuildWordsForRow({
    id: Date.now() + Math.floor(Math.random() * 1000),
    start,
    end,
    origStart: start,
    origEnd: end,
    text: "Caption baru",
  });

  const before = rows.slice(0, insertIndex);
  const after = rows.slice(insertIndex).map((r) =>
    rebuildWordsForRow({
      ...r,
      start: round3(r.start + delta),
      end: round3(r.end + delta),
    }),
  );
  return [...before, newRow, ...after];
}
