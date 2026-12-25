/**
 * Map each new line to the old line it continues, or -1 if it has no predecessor.
 * Treat equal line counts as edits in place. Otherwise anchor identical lines by
 * a longest common subsequence and pair equal-length gaps by position. New
 * lines in unequal gaps get no geometry.
 * @param {string[]} oldLines
 * @param {string[]} newLines
 * @returns {number[]} Old index per new index
 */
export function alignLines(oldLines, newLines) {
  const n = oldLines.length;
  const m = newLines.length;
  // Anchoring duplicate readings by text can steal a neighbour's polygon.
  if (n === m) return newLines.map((_, index) => index);

  const lcs = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = oldLines[i] === newLines[j]
        ? lcs[i + 1][j + 1] + 1
        : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const origin = new Array(m).fill(-1);
  let i = 0;
  let j = 0;
  let gapStartOld = 0;
  let gapStartNew = 0;
  const closeGap = (endOld, endNew) => {
    if (endOld - gapStartOld !== endNew - gapStartNew) return;
    for (let k = 0; k < endNew - gapStartNew; k++) origin[gapStartNew + k] = gapStartOld + k;
  };

  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      closeGap(i, j);
      origin[j] = i;
      i++;
      j++;
      gapStartOld = i;
      gapStartNew = j;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  closeGap(n, m);
  return origin;
}

/** @typedef {{type: 'same'|'modified'|'added'|'deleted', oldText: string, newText: string, line: number}} DiffRow */

/**
 * Line diff for display: aligned rows of unchanged, modified, added and deleted
 * lines. Built on alignLines, so one inserted line does not mark every later
 * line as changed, as a position-by-position comparison did.
 * @param {string[]} oldLines
 * @param {string[]} newLines
 * @returns {DiffRow[]}
 */
export function diffLines(oldLines, newLines) {
  const origin = alignLines(oldLines, newLines);
  /** @type {DiffRow[]} */
  const rows = [];
  let next = 0;
  newLines.forEach((newText, j) => {
    const from = origin[j];
    if (from < 0) {
      rows.push({ type: 'added', oldText: '', newText, line: j + 1 });
      return;
    }
    while (next < from) {
      rows.push({ type: 'deleted', oldText: oldLines[next], newText: '', line: next + 1 });
      next++;
    }
    const type = oldLines[from] === newText ? 'same' : 'modified';
    rows.push({ type, oldText: oldLines[from], newText, line: j + 1 });
    next = from + 1;
  });
  while (next < oldLines.length) {
    rows.push({ type: 'deleted', oldText: oldLines[next], newText: '', line: next + 1 });
    next++;
  }
  return rows;
}
