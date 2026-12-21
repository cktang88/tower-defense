"""UV atlas for tools/monsters/hero.mjs (pip install xatlas; MIT).
usage: python3 -I unwrap.py in.json out.json size   in: {pos: [x,y,z...], idx: [...]}  out: {map: [...], idx: [...], uv: [...]}
"""
import json
import sys
import numpy as np
import xatlas

d = json.load(open(sys.argv[1]))
size = int(sys.argv[3])
pos = np.asarray(d['pos'], np.float32).reshape(-1, 3)
idx = np.asarray(d['idx'], np.uint32).reshape(-1, 3)
nrm = np.asarray(d['nrm'], np.float32).reshape(-1, 3)
co = xatlas.ChartOptions()
co.max_cost = 4.0
co.normal_deviation_weight = 1.2
co.normal_seam_weight = 1.0
co.max_iterations = 2
area = 0.5 * np.linalg.norm(np.cross(pos[idx[:, 1]] - pos[idx[:, 0]], pos[idx[:, 2]] - pos[idx[:, 0]]), axis=1).sum()
tpu = (size * size * 0.86 / area) ** 0.5
best = None
for _ in range(9):  # shrink the texel density until everything packs into one page
    a = xatlas.Atlas()
    a.add_mesh(pos, idx, nrm)
    po = xatlas.PackOptions()
    po.resolution = size
    po.padding = 3
    po.texels_per_unit = tpu
    po.bilinear = True
    po.rotate_charts = True
    a.generate(co, po)
    if a.atlas_count == 1 and a.width <= size and a.height <= size:
        best = a
        break
    tpu *= 0.93
vm, ix, uv = best[0]
uv = uv * np.array([best.width, best.height]) / size
print(f'  xatlas: {best.chart_count} charts, {best.width}x{best.height}, {best.utilization * 100:.0f}% used, {len(vm)} verts (from {len(pos)})')
json.dump({'map': vm.tolist(), 'idx': ix.reshape(-1).tolist(), 'uv': [round(float(x), 6) for x in uv.reshape(-1)]}, open(sys.argv[2], 'w'))
