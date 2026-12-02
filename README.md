# Nonogram Solver — exact line propagation, probing and placement search

A Node stdlib-only program that solves nonograms (paint-by-numbers puzzles): an entry for the make.fun bounty "Build the best nonogram solver, 2 December 2026".

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/Kkajasd/nonogram-solver-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/Kkajasd/nonogram-solver-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

## How it works

`main.ts` reads each instance's `puzzle.txt` (width, height, then the block lengths of every row and every column) and writes `/output/<id>/solution.txt`, one line a row of `#` and `.`.

The solver is exact — it only ever writes a grid it has proved satisfies every clue, and falls back to the best line-solved grid when its work budget runs out:

1. **Line solving.** Each row and column is solved exactly by forward/backward dynamic programming over its block placements: every cell all consistent placements agree on is set, to a fixed point over the whole grid.
2. **Probing.** Every unknown cell is tried both ways with line solving; a value that contradicts is ruled out, and cells both trials agree on are set, repeated to a fixed point.
3. **Search.** Depth-first search branches on a whole line's placements (the line with the fewest placements), or on a single cell when no line has few placements.

The search is deterministic: all budgets are counted in line solves, never in wall-clock time, and nothing random is used, so two runs on one set write the same bytes. One work budget is shared across the set's 10 instances (300,000 line solves, at most 100,000 per instance), so a run stays well inside the 60-second wall.

## Local results

On the kit's practice set the solver answers 6 of 10 instances (all of the 15–50 size tiers; the four 60–70 puzzles need more search than the wall allows) for a score of **600,000**, against the house baseline line-guess 1.0.0's 200,000. Two freshly drawn sets (same generator, other seeds) also score 600,000. Runtime is about 8–10 seconds for a set on this machine.

## Run it

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22, standard library only, no dependencies.
