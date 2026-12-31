# PadParallax

[Open PadParallax](https://loaff123.github.io/padparallax/) · [简体中文](#简体中文)

Two KiCad position exports of the same 14 markers disagree by a reflection and a change of origin. PadParallax recovers both without reading the designators. It also shows when several alignments or pairings explain the same data.

Use it to check two small placement lists from one board side, for example a CAD export and a set of measured centroids in the same units. The result is a geometry audit. Always check reference designators, units, side, rotation and polarity against the design before assembly.

## Run a real export comparison

Node 24, no runtime dependencies. The two CSVs were generated from the included test board with KiCad 9.0.2. You can compare them offline without installing KiCad.

```sh
node cli.mjs demo
```

```text
M0 | dx 95000 µm | dy 75000 µm | matched 14 | forced 14 | transforms 1
```

Here M0 reverses X. Adding 95 mm to X and 75 mm to Y then aligns all 14 points exactly. Run `python3 -I -B kicad.py` with KiCad CLI 9.0.2 to recreate and compare the raw exports.

## Inspect the hard case

Run `python3 -m http.server 8000 --bind 127.0.0.1` from the project and visit <http://127.0.0.1:8000/>. The default example perturbs one export, omits a marker and adds two detections. These changes are simulated. At ±65 µm per axis, 13 points can be paired. Only 12 pairs occur in every optimal solution.

1. Press **Next uncertain pair** to switch A6 from B0 to B14. The local view centres the tolerance square on aligned A. A larger ring marks the chosen B. Coincident symbols may overlap.
2. Select region 2. Now B0 lies outside tolerance for A6. Change either offset with the arrow keys. Every position in the displayed rectangle is optimal. Use the pair buttons to jump to an alignment supporting another choice.
3. Switch to **Symmetric array**. All eight orientations tie. Only the centre pair is forced. **KiCad exports** loads the original comparison at zero tolerance.
4. Use **Import / edit** to choose two CSV files, convert to JSON, check t and recalculate. Only the text in the editor is submitted. The browser keeps inputs in memory. Reloading resets the session.

## Formats and commands

```sh
node cli.mjs import examples/absolute.csv examples/mirrored.csv 0 > ../points.json
node cli.mjs plan ../points.json > ../alignment.json
node cli.mjs verify ../points.json ../alignment.json
node cli.mjs csv examples/board.json 4 94984 75013 6 14 > ../pairs.csv
node --test test.mjs
python3 -I -B reference.py
node benchmark.mjs > ../benchmark.json
```

- **CSV input** requires UTF-8, comma separators, one record per line, millimetres and either x,y or PosX,PosY headers. KiCad's position export must use `--units mm`. There is no automatic inch detection. A Side column must contain only top or only bottom. Extra columns are ignored. Coordinates must lie on a 0.001 mm grid.
- **JSON input** uses whole micrometres. Supply 1–28 points per list, coordinate magnitudes up to 1000000 and per-axis tolerance t from 0 to 5000 inclusive. No exponents, duplicate keys or decimal notation. Input limit 64 KiB per file. Repeated points are separate observations. All row indices start at zero.
- **plan** reports the highest match count in each frame. Winning frames list all optimal shifts as disjoint inclusive rectangles [x min, x max, y min, y max]. The shifts field counts distinct frame and shift triples. Possible pairs occur in at least one best assignment. Forced pairs occur in every best assignment across every winning transform. **verify** compares canonical output including whitespace and final LF.
- **csv** exports one assignment, including unpaired rows. Errors equal aligned A minus B. Default is the midpoint rounded down in the first winning rectangle. Optional arguments are frame 0–7, dx and dy in µm, followed optionally by one A and B row to pin together. Frames 0–3 rotate counterclockwise by 0°, 90°, 180°, 270°. Frames 4–7 reverse X before that rotation. Arbitrary CLI trials can be suboptimal. Check matched against best. Use CSV output for review only.

A minimal example where exact point-to-point offsets miss the best result is

```json
{"a":[[0,0],[20,0]],"b":[[1,0],[19,0]],"t":1}
```

An offset of zero pairs both points. Aligning any single pair exactly leaves room for only one match. In 576 synthetic comparisons, searching all integer offsets beat testing every point-pair offset in 285 cases and tied in 291. It took longer. Read the [technical report](REPORT.md) for timings, failure cases, search limits, browser checks and licences.

## 简体中文

同一套 14 个标记点由 KiCad 以两种设置导出后，中心坐标看起来完全不同。PadParallax 忽略位号，找出一套唯一变换，先反转 X 轴，再将 X 和 Y 分别平移 95 和 75 毫米。执行 `node cli.mjs demo` 即可离线复核。原始布局和两份实际导出文件均在 examples 目录。

使用上方静态服务命令打开本机页面，切换简体中文。默认样例在实际导出数据上模拟误差、漏检和额外检测。单轴容差为 65 微米时，最多可匹配 13 对，其中 12 对存在于所有最优解。点“下一组待确认配对”，比较 A6 与 B0、B14 的关系。切到第二区间后，B0 超出了 A6 的容差。方向键可逐微米调整。选择“对称阵列”可查看八个方向并列的情况。

通过“导入 / 编辑”选择两份同一板面的 CSV。文件须使用毫米，列名为 x,y 或 PosX,PosY，精度为 0.001 毫米。KiCad 导出时指定 `--units mm`，程序无法识别英寸。转换后检查文本及容差，再重新计算。JSON 使用整数微米，坐标绝对值不超过 1000000，单轴容差 t 为 0 至 5000。每表 1 至 28 行，每个输入文件不超过 64 KiB。行号从 0 开始。

结果 JSON 保留所有达到最大配对数的方向及平移区间。可能配对至少出现一次，必选配对在所有最优解中都出现。CSV 仅导出当前方案和未配对点，误差为对齐后 A 减 B。命令行 csv 可指定方向、平移及一对固定行号。verify 要求规范输出逐字节一致。上方命令可复现测试和对照。

576 组合成对照中，完整搜索比逐一尝试点对精确重合的偏移多匹配了 462 个点，285 组胜出，291 组持平，耗时更长。仅处理直角旋转、镜像和整数微米平移，复杂搜索会明确报错。未验证实体板。几何必选仍可能认错元件，须另行核查单位、板面、位号、方向与极性，不能直接作为贴片机指令。
