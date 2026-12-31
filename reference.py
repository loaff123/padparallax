"""Exhaustive tiny-grid oracle and a lighter witness check for large instances."""
import json
import random
import subprocess
from bisect import bisect_left
from copy import deepcopy
from heapq import heappop, heappush
from itertools import product
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SEED = 1631052


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def fields(obj, keys):
    require(type(obj) is dict and obj.keys() == set(keys.split()), keys)


def integer(x, lo, hi):
    return type(x) is int and lo <= x <= hi


def pairs(rows, na, nb):
    require(type(rows) is list, 'pair list')
    for row in rows:
        require(type(row) is list and len(row) == 2 and integer(row[0], 0, na-1)
                and integer(row[1], 0, nb-1), 'pair indices')
    result = set(map(tuple, rows))
    require(rows == [list(p) for p in sorted(result)], 'pair duplicates or order')
    return result


def area(boxes):
    """Sweep the reported rectangles to check disjointness without expanding a large grid."""
    require(type(boxes) is list, 'boxes')
    total = 0
    ends, active = [], []
    for box in boxes:
        require(type(box) is list and len(box) == 4 and
                all(integer(n, -2005000, 2005000) for n in box), 'box values')
        x, u, y, v = box
        require(x <= u and y <= v, 'reversed interval')
        while ends and ends[0][0] < x:
            active.remove(heappop(ends)[1])
        i = bisect_left(active, (y, v))
        require((not i or active[i-1][1] < y) and
                (i == len(active) or v < active[i][0]), 'overlapping boxes')
        active.insert(i, (y, v))
        heappush(ends, (u, (y, v)))
        total += (u-x+1)*(v-y+1)
    require(boxes == sorted(boxes), 'box order')
    return total


def inspect(report):
    fields(report, 'job best shifts frames possible forced')
    job = report['job']
    fields(job, 'a b t')
    require(integer(job['t'], 0, 5000), 't')
    for pts in (job['a'], job['b']):
        require(type(pts) is list and 1 <= len(pts) <= 28, 'size')
        for p in pts:
            require(type(p) is list and len(p) == 2 and
                    all(integer(x, -1000000, 1000000) for x in p), 'coordinates')
    n, m = len(job['a']), len(job['b'])
    best = report['best']
    require(integer(best, 1, min(n, m)), 'best')
    require(type(report['frames']) is list and len(report['frames']) == 8, 'frames')
    total = 0
    for frame in report['frames']:
        fields(frame, 'score boxes')
        require(integer(frame['score'], 1, best), 'frame score')
        size = area(frame['boxes'])
        require((size > 0) == (frame['score'] == best), 'winning frame')
        total += size
    require(total and integer(report['shifts'], total, total), 'shifts')
    possible = pairs(report['possible'], n, m)
    forced = pairs(report['forced'], n, m)
    require(forced <= possible and len(forced) <= best <= len(possible), 'pair counts')
    return job, possible, forced


def offsets(job, frame):
    for i, (x, y) in enumerate(job['a']):
        a, b = ((x, y), (-y, x), (-x, -y), (y, -x),
                (-x, y), (-y, -x), (x, -y), (y, x))[frame]
        for j, (u, v) in enumerate(job['b']):
            yield (i, j), (u-a, v-b)


def matchings(edges, start=0, taken=frozenset(), chosen=()):
    # The pairs arrive in row order. Disallow reusing either endpoint.
    yield chosen
    for k in range(start, len(edges)):
        i, j = edges[k]
        if j not in taken and (not chosen or i != chosen[-1][0]):
            yield from matchings(edges, k+1, taken | {j}, chosen + ((i, j),))


def check(report, counts=None):
    """Compare all grid points and every matching, independently of box decomposition."""
    job, possible, forced = inspect(report)
    t = job['t']
    require(max(len(job['a']), len(job['b'])) <= 5 and t <= 3, 'use check_witness')
    best, shifts, union, common = 0, set(), set(), set()
    for f, frame in enumerate(report['frames']):
        # A best shift matches at least one pair. Other integer shifts all score zero.
        grid = {}
        for edge, (u, v) in offsets(job, f):
            for xy in product(range(u-t, u+t+1), range(v-t, v+t+1)):
                grid.setdefault(xy, []).append(edge)
        local = 0
        for xy, edges in grid.items():
            for assignment in matchings(edges):
                size = len(assignment)
                if counts is not None:
                    counts[1] += 1
                if size > local:
                    local = size
                if size > best:
                    best = size
                    shifts.clear()
                    union.clear()
                    common = set(assignment)
                if size == best:
                    shifts.add((f, *xy))
                    union.update(assignment)
                    common.intersection_update(assignment)
        require(local == frame['score'], 'frame maximum')
        if counts is not None:
            counts[0] += len(grid)
    require(report['best'] == best and report['shifts'] == len(shifts), 'global maxima')
    for f, frame in enumerate(report['frames']):
        for x, u, y, v in frame['boxes']:
            for dx, dy in product(range(x, u+1), range(y, v+1)):
                require((f, dx, dy) in shifts, 'wrong shift')
    require(possible == union and forced == common, 'all-matchings support')
    return True


def cardinal(graph, skip=(-1, -1), ban=None):
    """Maximum matching size, optionally removing two vertices or one edge."""
    owner = {}

    def extend(i, seen):
        for j in graph[i]:
            if j == skip[1] or j in seen or (i, j) == ban:
                continue
            seen.add(j)
            if j not in owner or extend(owner[j], seen):
                owner[j] = i
                return True
        return False

    return sum(extend(i, set()) for i in range(len(graph)) if i != skip[0])


def at(job, f, dx, dy):
    return {(i, j) for (i, j), (x, y) in offsets(job, f)
            if max(abs(dx-x), abs(dy-y)) <= job['t']}


def check_witness(report):
    """Spot check first, middle and last boxes per winning frame. No completeness claim."""
    job, possible, forced = inspect(report)
    best = report['best']
    for f, frame in enumerate(report['frames']):
        boxes = frame['boxes']
        if not boxes:
            continue
        for x, u, y, v in {tuple(boxes[k]) for k in (0, len(boxes)//2, -1)}:
            edges = at(job, f, (x+u)//2, (y+v)//2)
            graph = [[] for _ in job['a']]
            for i, j in sorted(edges):
                graph[i].append(j)
            require(cardinal(graph) == best, 'witness size')
            for edge in forced:
                require(cardinal(graph, ban=edge) < best, 'not forced at witness')
            for edge in edges - possible:
                require(1 + cardinal(graph, skip=edge) < best, 'unlisted witness pair')
    return True


def jobs():
    triangle = [[0, 0], [12, 2], [3, 18]]
    yield dict(a=triangle, b=triangle, t=1)
    yield dict(a=[[0, 0]]*3, b=[[1, 1]]*3, t=0)
    yield dict(a=[[1000000, -1000000]], b=[[-1000000, 1000000]], t=3)
    yield dict(a=[[0, 0], [10, 0]], b=[[0, 1], [12, -1]], t=1)
    yield dict(a=[[0, 0]]*5, b=[[1, -1]]*5, t=1)
    rng = random.Random(SEED)
    for k in range(528):
        width = (1, 3, 16)[k % 3]

        def points():
            return [[rng.randint(-width, width), rng.randint(-width, width)]
                    for _ in range(rng.randint(1, 5))]

        yield dict(a=points(), b=points(), t=rng.randint(0, 2))


def faults(reports):
    job = reports[0]
    idx = next(i for i, frame in enumerate(job['frames']) if frame['score'] < job['best'])
    boxes = ['frames', 0, 'boxes']
    shifted = [[x+1, u+1, y, v] for x, u, y, v in job['frames'][0]['boxes']]
    changes = [
        (0, ['best'], 2), (0, ['shifts'], 1), (0, ['frames', idx, 'score'], 3-job['frames'][idx]['score']),
        (0, boxes, shifted), (0, boxes, [[0, 0, 0, 0]]*9), (0, boxes+[0, 0], False),
        (0, ['job', 'a', 0, 0], -2), (0, ['job', 't'], 2), (0, ['job', 't'], True),
        (0, ['forced'], []), (0, ['forced'], [[0, 1]]), (0, ['unused'], 0),
        (0, ['possible'], [[0, 0], [0, 1], [1, 1], [2, 2]]),
        (1, ['possible'], reports[1]['possible'][:-1]), (1, ['forced'], [[0, 0]]),
        (1, ['possible'], reports[1]['possible'][::-1]),
    ]
    for case, path, value in changes:
        report = deepcopy(reports[case])
        target = report
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value
        try:
            check(report)
        except ValueError:
            continue
        raise RuntimeError(f'undetected fault {case} {path}')
    return len(changes)


def main():
    batch = list(jobs())
    script = """
      import {solve, witness} from './core.mjs'
      import {readFileSync} from 'node:fs'
      const batch = JSON.parse(readFileSync(0, 'utf8'))
      console.log(JSON.stringify(batch.map(job=>{
        const r=solve(job)
        const f=r.frames.findIndex(p=>p.boxes.length)
        const [x,,y]=r.frames[f].boxes[0]
        return [r, witness(job,f,x,y)]
      })))
    """
    raw = subprocess.check_output(['node', '--input-type=module', '-e', script],
                                  input=json.dumps(batch), text=True, cwd=ROOT, timeout=30)
    answers = json.loads(raw)
    counts = [0, 0]
    for k, (job, (report, witness)) in enumerate(zip(batch, answers, strict=True)):
        try:
            require(report['job'] == job, 'changed job')
            check(report, counts)
            check_witness(report)
            f = next(i for i, row in enumerate(report['frames']) if row['boxes'])
            x, _, y, _ = report['frames'][f]['boxes'][0]
            selected = pairs(witness, len(job['a']), len(job['b']))
            require(selected <= at(job, f, x, y), 'invalid witness edges')
            require(all(len({p[d] for p in selected}) == report['best'] for d in (0, 1)),
                    'witness distinct endpoints')
            require(len(selected) == report['best'], 'witness cardinality')
        except ValueError as error:
            raise ValueError(f'case {k} {job}: {error}') from error
    print(f'seed {SEED}, {len(batch)} exhaustive jobs, {counts[0]} nonempty frame-shifts')
    print(f'{counts[1]} matchings including empty assignments, {len(batch)} JS witnesses')
    print(f'{faults([r for r, _ in answers])} damaged reports rejected')


if __name__ == '__main__':
    main()
