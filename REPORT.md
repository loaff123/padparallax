# Aligning two placement lists without trusting row labels

## Use case and scope

[KiCad's position export](https://docs.kicad.org/master/en/cli/cli.html) offers a drill/place origin and an option to negate X for bottom footprints. A [manufacturer's placement requirements](https://jlcpcb.com/help/article/pick-place-file-for-pcb-assembly) distinguish centroid coordinates, side, rotation and designator. This tool checks the geometric part when identities have been stripped or coordinates reordered. The usefulness of that workflow is a hypothesis. If trusted designators exist, compare those too.

The [marker layout](examples/marks.kicad_pcb) is an original export fixture without functional circuitry. The two commands run by [kicad.py](kicad.py) use KiCad CLI 9.0.2, back side, CSV and millimetres. The second adds both --bottom-negate-x and --use-drill-file-origin. The solver discards names before alignment. The independent check compares regenerated CSVs byte for byte, tests the known origin and checks the expected row pairing. This exercises real CAD software, with no physical measurements.

The [noisy fixture](examples/board.json) starts from these coordinates. Its first 13 B rows take mirrored rows 6,8,3,11,12,1,2,7,10,4,0,13,5. For output index k, add (51k mod 119 − 53, 73k mod 113 − 52) µm. Append (−22600,−18500) and (−12020,−13020). At t=65 the best frame is M0. All 29 × 37 = 1,073 shifts in X 94984–95012 and Y 74989–75025 attain 13 matches. The active edge set changes at Y=75014, where A6 loses B0. The two regions are adjacent. A9 has no possible partner. B14 can replace B0 in the first region and is required in the second. This explains why exporting one assignment can obscure a material difference.

## Method

For every one of the eight signed axis permutations F, create one edge for each pair i,j. Its allowed integer translations form a square centred at B[j] − F(A[i]) with inclusive radius t on each axis. The objective is the maximum cardinality of a one-to-one matching. All edges have equal value. There is no secondary residual objective.

1. [core.mjs](core.mjs) sweeps left and right+1 events along X. For each active slab, sweep bottom and top+1 events along Y. Process all events at an identical coordinate together. Within a resulting cell the bipartite graph is constant. Every nonempty input admits at least one match by direct translation, so the infinitely many zero-edge shifts cannot win.
2. Use augmenting paths for maximum matching in each cell. If fewer edges remain than the current frame score, that cell cannot tie or win. Retain every equal-best rectangle. Sum inclusive lattice areas only across winning frames. The global count is bounded by 8 × 28² × 10001², within exact JavaScript integer range.
3. Treat one maximum matching as a unit flow from source to A to B to sink. Reverse all used arcs and keep unused arcs forward. The difference of two same-value flows is a circulation and decomposes into directed residual cycles. Conversely, augmenting along such a cycle changes the matching without changing its size. An edge can change membership exactly if its residual arc has a path back. Source and sink must be included for exchanges involving unmatched rows. Union local possible sets and intersect local compulsory sets across winning cells.
4. To exhibit a particular candidate, remove its endpoints and solve for the rest. Accept the pin when one plus the remaining cardinality equals the optimum. The [viewer](app.mjs) moves to a supporting cell and maintains that pin while moving within it. The [CLI](cli.mjs) also accepts explicitly suboptimal trial positions. [Shared formats](formats.mjs) preserve row identities and never pass arbitrary CSV labels through to output.

With E = |A| × |B| and V = |A| + |B| + 2, each frame has O(E²) cells in the worst case. Rebuilding and matching costs O(VE) per cell in the worst case. For K winning cells the residual checks add O(K V (V+E)). A single graph, its reachability sets and accumulated rectangles are held in memory. Work stops explicitly beyond 200000 evaluated cells, 5000000 cumulative candidate edges over evaluated cells or 15000 winning cells. The hard growth test hits a work limit. No approximate report is returned. This is intended for small groups of components. Rejects can occur within the 28-row limit.

## Validation

[reference.py](reference.py) uses explicit orientation matrices, enumerates grid points in every pair square and enumerates every one-to-one assignment at those points. It compares all frame scores, optimal shift sets, pair union and intersection. The [recorded run](evidence/reference.txt) at seed 1631052 checked 533 jobs, 261,828 nonempty transforms and 1,500,919 assignments including empty assignments. All agreed. Sixteen corruptions were detected. For larger cases the reference checks disjointness and samples representative boxes by banning or pinning edges. It does not exhaust the larger search spaces.

[18 tests](test.mjs) include degeneracies, negative coordinates, coincident observations, frame symmetry, boundary-only alignments, malformed CSVs and an [altered report](evidence/damaged.json). The following command must exit with status 1.

```sh
node cli.mjs verify examples/board.json evidence/damaged.json
```

### Matched comparison

[benchmark.mjs](benchmark.mjs) uses xorshift32 seeded with 742103 + case ID, 8/12/16 points, scattered, grid and clustered layouts. For each size and layout, 64 jobs omit a quarter of A and inject the same number of extras into B. All methods see the same shuffled input. Each method receives 3 s per job. The single-threaded Node process must peak below 384 MiB. Nine warmups precede rotating execution order. Both baselines use independent bit-mask maximum matching. One checks the most frequent exact offset across frames, breaking ties by first encounter. The stronger one checks every distinct pair offset in every frame. Neither computes full ambiguity information.

| Jitter per axis, t = 40 µm | Jobs | More matches than all pair offsets | Tied | Planted transform among optima |
|---|---:|---:|---:|---:|
| 0 | 144 | 0 | 144 | 144 |
| ±40 µm | 288 | 185 | 103 | 288 |
| ±70 µm | 144 | 100 | 44 | 6 |
| Total | 576 | 285 | 291 | 438 |

The full search gained 462 matches over pair offsets and 2,733 over the modal offset. Case 483 gained six (12 vs 6). A larger count alone cannot prove better identification. Multiple best assignments occurred in 409 cases. Of 5,184 planted pairs, 4,873 were possible and 1,511 forced. An additional 13,761 unplanted pairs were possible across the runs. Zero unplanted pairs were forced in this sample. Symmetric grids, duplicate detections, the noise law and deliberate outliers affect these frequencies. They are not estimates of factory accuracy.

**Counterexample.** Suppose A4 is absent, but a stray B4 observation lies 11 µm from A4 while four genuine observations share a 10 µm X shift. With t=10 the true zero shift pairs four. All 420 solutions of size five force the stray pair. The exact coordinates are in the geometry test. Even a forced pair can be wrong.

[Raw results](evidence/benchmark.json) include per-job rows and adverse cases. Linux x64, AMD EPYC 9V74, Node 24.22.3. Median solver time was 2.81 ms, against 0.79 ms for all pair offsets and 0.17 ms for the mode. Peak RSS was 121852 KiB. Grid, scattered and coincident 28×28 jobs took 4.12, 18.66 and 7.37 ms in the full solver. Timings vary. The separate work-limit sample illustrates why those three times are not universal bounds.

## Product review and reproduction

The first overlay could cover another marker. The selected row label now occupies a reserved gutter. The local square separates nearby detections and the table gives exact residuals. CSV imports reject conflicting coordinate columns. Browser tests compare JSON and CSV downloads with CLI output, exercise a pinned alternative, real CSV import, damaged inputs, keyboard, refresh, error handling and three stress cases. [Chromium log](evidence/browser.txt) covers 1366, 768, 390 and 320 px, with touch emulation at phone widths. [Twelve axe scans](evidence/axe.txt) found no violations under the selected WCAG 2.0 and 2.1 A and AA tags. CSS contrast estimates supplement incomplete results. This does not cover every SVG colour, physical phones, screen readers or other browser engines.

After the README commands, use Python 3.12 with Chromium in PATH and the pinned test tools. The staged site uses the /padparallax/ subpath. Add --live and use a new output folder to test a deployed copy.

```sh
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
python3 -I -B release.py --site ../site.zip
python3 -I -B release.py ../source.zip
```

The web and CLI solver require no external libraries. Source, original layouts, diagrams and synthetic fixtures are distributed under [MIT](LICENSE). KiCad is a separate GPL tool. No KiCad libraries or third-party board assets are bundled. Separate QA tools include Playwright (Apache-2.0), greenlet (MIT and PSF terms), typing_extensions (PSF), pyee (MIT) and axe-core (MPL-2.0).

The model excludes arbitrary rotations, scale, distortion, Z, package dimensions, polarity and uncertainty in the data units. Export each side separately. It is possible to obtain a perfect geometric match with incorrect units on both files. Verify the original files before taking action.
