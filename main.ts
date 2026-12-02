// Nonogram solver: exact line propagation (dynamic programming per line) plus
// full probing plus depth-first search that branches on whole-line placements.
// Written for the make.fun nonogram-solver-01 competition (Node 22, stdlib only).
//
// A puzzle is one nonogram: puzzle.txt holds width and height, then the block
// lengths of every row, top to bottom, then of every column, left to right.
// The answer is /output/<id>/solution.txt: one line a row of '#' and '.'.
//
// The program is deterministic: every budget is counted in line solves, never
// in wall-clock time, and nothing random is used. A run past its work budget
// answers the remaining instances with the best grid line solving found, so
// every instance is always answered in the stated format.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// Work budget for the whole set, counted in line solves. Small and medium
// puzzles settle far below it; the remainder is shared by the large ones.
const GLOBAL_WORK = 300000;
const PER_PUZZLE_WORK = 100000;

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return { width, height, rows: lines.slice(1, 1 + height).map(clue), cols: lines.slice(1 + height, 1 + height + width).map(clue) };
}

// Exact line solving by forward/backward dynamic programming. Reuses scratch
// buffers; the caller must not interleave two line solves.
class LineSolver {
  constructor(maxL, maxK) {
    this.fwd = new Uint8Array((maxK + 1) * (maxL + 1));
    this.bwd = new Uint8Array((maxK + 1) * (maxL + 2));
    this.emptyBefore = new Int32Array(maxL + 1);
    this.filledBefore = new Int32Array(maxL + 1);
    this.canEmpty = new Uint8Array(maxL);
    this.fillMark = new Int32Array(maxL + 1);
  }
  // Solve one line exactly; writes the cells every consistent arrangement
  // agrees on into out. Returns false when no arrangement fits.
  solve(line, clue, out) {
    const L = line.length, k = clue.length;
    const W1 = L + 1, W2 = L + 2;
    const fwd = this.fwd, bwd = this.bwd;
    // Clear scratch: fwd[j][0] (j>=1) and bwd[j][L] (j<k) are read by the
    // recurrences but never written, so stale values from a previous call
    // with a different line length would leak in.
    fwd.fill(0);
    bwd.fill(0);
    const eb = this.emptyBefore, fb = this.filledBefore;
    eb[0] = 0; fb[0] = 0;
    for (let i = 0; i < L; i++) {
      eb[i + 1] = eb[i] + (line[i] === EMPTY ? 1 : 0);
      fb[i + 1] = fb[i] + (line[i] === FILLED ? 1 : 0);
    }
    const noEmpty = (a, b) => eb[b] - eb[a] === 0;
    const noFilled = (a, b) => fb[b] - fb[a] === 0;
    for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      const len = clue[j - 1];
      const base = j * W1, prev = (j - 1) * W1;
      for (let i = 1; i <= L; i++) {
        let ok = 0;
        if (fwd[base + i - 1] && line[i - 1] !== FILLED) ok = 1;
        else {
          const s = i - len;
          if (s >= 0 && noEmpty(s, i)) {
            if (j === 1) { if (fwd[s]) ok = 1; }
            else if (s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1]) ok = 1;
          }
        }
        fwd[base + i] = ok;
      }
    }
    if (!fwd[k * W1 + L]) return false;
    for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
    for (let j = k - 1; j >= 0; j--) {
      const len = clue[j];
      const base = j * W2, next = (j + 1) * W2;
      for (let i = L - 1; i >= 0; i--) {
        let ok = 0;
        if (line[i] !== FILLED && bwd[base + i + 1]) ok = 1;
        else {
          const e = i + len;
          if (e <= L && noEmpty(i, e)) {
            if (j === k - 1) { if (bwd[k * W2 + e]) ok = 1; }
            else if (e < L && line[e] !== FILLED && bwd[next + e + 1]) ok = 1;
          }
        }
        bwd[base + i] = ok;
      }
    }
    const canEmpty = this.canEmpty, fillMark = this.fillMark;
    canEmpty.fill(0, 0, L);
    fillMark.fill(0, 0, L + 1);
    for (let c = 0; c < L; c++) {
      if (line[c] === FILLED) continue;
      for (let j = 0; j <= k; j++) {
        if (fwd[j * W1 + c] && bwd[j * W2 + c + 1]) { canEmpty[c] = 1; break; }
      }
    }
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      for (let s = 0; s + len <= L; s++) {
        if (!noEmpty(s, s + len)) continue;
        let left;
        if (j === 0) left = fwd[s] === 1;
        else left = s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
        if (!left) continue;
        const e = s + len;
        let right;
        if (j === k - 1) right = bwd[k * W2 + e] === 1;
        else right = e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
        if (!right) continue;
        fillMark[s]++; fillMark[e]--;
      }
    }
    let run = 0;
    for (let c = 0; c < L; c++) {
      run += fillMark[c];
      const f = run > 0, e = canEmpty[c] === 1;
      if (line[c] === FILLED) { out[c] = FILLED; continue; }
      if (!f && !e) return false;
      out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
    }
    return true;
  }
}

class Solver {
  constructor(puzzle) {
    this.p = puzzle;
    const { width: W, height: H } = puzzle;
    this.W = W; this.H = H;
    let maxK = 0;
    for (const c of [...puzzle.rows, ...puzzle.cols]) if (c.length > maxK) maxK = c.length;
    this.ls = new LineSolver(Math.max(W, H), maxK);
    this.rowBuf = new Int8Array(W); this.rowOut = new Int8Array(W);
    this.colBuf = new Int8Array(H); this.colOut = new Int8Array(H);
    this.work = 0; // line solves spent
    this.budget = Infinity;
  }
  // Line-solve to a fixed point on grid (in place). dirtyRows/dirtyCols
  // optionally limit which lines are (re)solved.
  lineSolve(grid, dirtyRows = null, dirtyCols = null) {
    const { W, H, p } = this;
    const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
    const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
    for (let more = true; more;) {
      more = false;
      for (let y = 0; y < H; y++) {
        if (!rowDirty[y]) continue;
        rowDirty[y] = 0;
        let unknown = 0;
        for (let x = 0; x < W; x++) { this.rowBuf[x] = grid[y * W + x]; if (this.rowBuf[x] === UNKNOWN) unknown++; }
        if (unknown === 0) continue;
        if (++this.work > this.budget) return 'stuck';
        if (!this.ls.solve(this.rowBuf, p.rows[y], this.rowOut)) return 'contradiction';
        for (let x = 0; x < W; x++) {
          if (this.rowOut[x] !== this.rowBuf[x]) { grid[y * W + x] = this.rowOut[x]; colDirty[x] = 1; more = true; }
        }
      }
      for (let x = 0; x < W; x++) {
        if (!colDirty[x]) continue;
        colDirty[x] = 0;
        let unknown = 0;
        for (let y = 0; y < H; y++) { this.colBuf[y] = grid[y * W + x]; if (this.colBuf[y] === UNKNOWN) unknown++; }
        if (unknown === 0) continue;
        if (++this.work > this.budget) return 'stuck';
        if (!this.ls.solve(this.colBuf, p.cols[x], this.colOut)) return 'contradiction';
        for (let y = 0; y < H; y++) {
          if (this.colOut[y] !== this.colBuf[y]) { grid[y * W + x] = this.colOut[y]; rowDirty[y] = 1; more = true; }
        }
      }
    }
    for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
    return this.verify(grid) ? 'solved' : 'contradiction';
  }
  verify(grid) {
    const { W, H, p } = this;
    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const clueOf = (cells) => { const o = []; let r = 0; for (const c of cells) { if (c === FILLED) r++; else if (r) { o.push(r); r = 0; } } if (r) o.push(r); return o; };
    for (let y = 0; y < H; y++) if (!same(clueOf(grid.subarray(y * W, (y + 1) * W)), p.rows[y])) return false;
    for (let x = 0; x < W; x++) if (!same(clueOf(Array.from({ length: H }, (_, y) => grid[y * W + x])), p.cols[x])) return false;
    return true;
  }
  // Count placements of a line consistent with its known cells, capped at
  // cap+1 (a return above cap means "more than cap", not an exact count).
  countPlacements(line, clue, cap) {
    const L = line.length, k = clue.length;
    let count = 0;
    const rec = (j, pos) => {
      if (count > cap) return;
      if (j === k) {
        for (let i = pos; i < L; i++) if (line[i] === FILLED) return;
        count++;
        return;
      }
      const len = clue[j];
      let rem = 0; for (let t = j; t < k; t++) rem += clue[t] + (t < k - 1 ? 1 : 0);
      for (let s = pos; s + rem <= L; s++) {
        let ok = true;
        for (let i = 0; i < len; i++) if (line[s + i] === EMPTY) { ok = false; break; }
        if (ok && s > 0 && line[s - 1] === FILLED) ok = false;
        if (ok) for (let i = pos; i < s; i++) if (line[i] === FILLED) { ok = false; break; }
        if (ok) {
          const after = s + len;
          // The cell right after a block must not be FILLED: for a middle
          // block it is the separator, for the last block no block is left
          // to own a filled cell there.
          if (after < L && line[after] === FILLED) ok = false;
        }
        if (ok) rec(j + 1, s + len + 1);
        if (count > cap) return;
      }
    };
    rec(0, 0);
    return count;
  }
  // Enumerate every placement of a line (each a full line of FILLED/EMPTY),
  // up to cap placements. Only call with cap >= the true count.
  enumPlacements(line, clue, cap) {
    const L = line.length, k = clue.length;
    const out = [];
    const cur = new Int8Array(L).fill(EMPTY);
    const rec = (j, pos) => {
      if (out.length >= cap) return;
      if (j === k) {
        for (let i = pos; i < L; i++) if (line[i] === FILLED) return;
        // The separator cell right after the last block (pos-1) is never
        // written on this path; a stale FILLED from an earlier branch would
        // corrupt the placement. Force it empty.
        if (pos > 0) cur[pos - 1] = EMPTY;
        for (let i = pos; i < L; i++) cur[i] = EMPTY;
        out.push(cur.slice());
        return;
      }
      const len = clue[j];
      let rem = 0; for (let t = j; t < k; t++) rem += clue[t] + (t < k - 1 ? 1 : 0);
      for (let s = pos; s + rem <= L; s++) {
        let ok = true;
        for (let i = 0; i < len; i++) if (line[s + i] === EMPTY) { ok = false; break; }
        if (ok && s > 0 && line[s - 1] === FILLED) ok = false;
        if (ok) for (let i = pos; i < s; i++) if (line[i] === FILLED) { ok = false; break; }
        if (ok) { const after = s + len; if (after < L && line[after] === FILLED) ok = false; }
        if (!ok) continue;
        for (let i = pos; i < s; i++) cur[i] = EMPTY;
        for (let i = 0; i < len; i++) cur[s + i] = FILLED;
        if (j < k - 1) cur[s + len] = EMPTY;
        rec(j + 1, s + len + 1);
        if (out.length >= cap) return;
      }
    };
    rec(0, 0);
    return out;
  }
  // Branch line: the row or column with the fewest placements (>1), but only
  // when its count is exact (<= cap). A capped count is not a true count:
  // branching on it would silently drop placements and prune the solution.
  // Returns null when every line has more than cap placements.
  pickBranch(grid, cap) {
    const { W, H, p } = this;
    let best = null, bestN = Infinity;
    for (let y = 0; y < H; y++) {
      let unk = 0; for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) unk++;
      if (!unk) continue;
      for (let x = 0; x < W; x++) this.rowBuf[x] = grid[y * W + x];
      const n = this.countPlacements(this.rowBuf, p.rows[y], cap);
      if (n > 1 && n <= cap && n < bestN) { bestN = n; best = { isRow: true, index: y, n }; if (n === 2) break; }
    }
    if (bestN > 2) {
      for (let x = 0; x < W; x++) {
        let unk = 0; for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) unk++;
        if (!unk) continue;
        for (let y = 0; y < H; y++) this.colBuf[y] = grid[y * W + x];
        const n = this.countPlacements(this.colBuf, p.cols[x], cap);
        if (n > 1 && n <= cap && n < bestN) { bestN = n; best = { isRow: false, index: x, n }; if (n === 2) break; }
      }
    }
    return best;
  }
  // Trial: set one cell, line-solve with only its row and column dirty.
  trial(grid, cell, value) {
    const g = grid.slice();
    g[cell] = value;
    const dr = new Uint8Array(this.H), dc = new Uint8Array(this.W);
    dr[(cell / this.W) | 0] = 1; dc[cell % this.W] = 1;
    const st = this.lineSolve(g, dr, dc);
    return { grid: g, status: st };
  }
  // Probing: try every unknown cell both ways; a value that contradicts is
  // ruled out, and cells both trials agree on are set. Repeats to a fixed
  // point. Every deduction is forced, so this is sound.
  probe(grid) {
    let st = this.lineSolve(grid);
    if (st !== 'stuck') return st;
    for (let moved = true; moved;) {
      moved = false;
      for (let cell = 0; cell < grid.length; cell++) {
        if (grid[cell] !== UNKNOWN) continue;
        if (this.work > this.budget) return 'stuck';
        const a = this.trial(grid, cell, FILLED);
        if (a.status === 'solved') { grid.set(a.grid); return 'solved'; }
        const b = this.trial(grid, cell, EMPTY);
        if (b.status === 'solved' && a.status === 'contradiction') { grid.set(b.grid); return 'solved'; }
        if (a.status === 'contradiction' && b.status === 'contradiction') return 'contradiction';
        if (a.status === 'contradiction') { grid.set(b.grid); moved = true; continue; }
        if (b.status === 'contradiction') { grid.set(a.grid); moved = true; continue; }
        let changed = false;
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) { grid[i] = a.grid[i]; changed = true; }
        }
        if (changed) {
          moved = true;
          st = this.lineSolve(grid);
          if (st !== 'stuck') return st;
        }
      }
    }
    return 'stuck';
  }
  // Depth-first search: line-solve, probe, then branch on a whole line's
  // placements (or on a single cell when no line has few placements).
  dfs(grid, depth) {
    const st = this.lineSolve(grid);
    if (st === 'solved') return grid;
    if (st === 'contradiction' || this.work > this.budget) return null;
    const ps = this.probe(grid);
    if (ps === 'solved') return grid;
    if (ps === 'contradiction' || this.work > this.budget) return null;
    const br = this.pickBranch(grid, 24);
    if (!br) {
      let cell = -1;
      for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) { cell = i; break; }
      if (cell < 0) return null;
      for (const v of [FILLED, EMPTY]) {
        const g = grid.slice(); g[cell] = v;
        const r = this.dfs(g, depth + 1);
        if (r) return r;
        if (this.work > this.budget) return null;
      }
      return null;
    }
    const { W, H, p } = this;
    let line, clue;
    if (br.isRow) { for (let x = 0; x < W; x++) this.rowBuf[x] = grid[br.index * W + x]; line = this.rowBuf; clue = p.rows[br.index]; }
    else { for (let y = 0; y < H; y++) this.colBuf[y] = grid[y * W + br.index]; line = this.colBuf; clue = p.cols[br.index]; }
    const placements = this.enumPlacements(line, clue, br.n);
    for (const pl of placements) {
      const g = grid.slice();
      if (br.isRow) for (let x = 0; x < W; x++) g[br.index * W + x] = pl[x];
      else for (let y = 0; y < H; y++) g[y * W + br.index] = pl[y];
      const r = this.dfs(g, depth + 1);
      if (r) return r;
      if (this.work > this.budget) return null;
    }
    return null;
  }
  solve(budget) {
    this.budget = budget;
    const grid = new Int8Array(this.W * this.H);
    // Root propagation first: the fallback answer if the search runs out
    // of budget (a valid-format grid, worth 0 points but always answered).
    this.lineSolve(grid);
    const fallback = grid.slice();
    const r = this.dfs(grid, 0);
    if (r) return { grid: r, work: this.work, solved: true };
    return { grid: fallback, work: this.work, solved: false };
  }
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
let workLeft = GLOBAL_WORK;
for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const solver = new Solver(puzzle);
  const budget = Math.min(PER_PUZZLE_WORK, workLeft);
  const { grid } = solver.solve(budget);
  workLeft -= solver.work;
  const rows = [];
  for (let y = 0; y < puzzle.height; y++) {
    let line = '';
    for (let x = 0; x < puzzle.width; x++) line += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    rows.push(line);
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), rows.join('\n') + '\n');
}
