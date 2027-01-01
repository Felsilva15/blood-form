"""Independent test reader only. Run scripts/fidelity.ts first. No production imports."""
from collections import Counter
from math import sin, cos, pi, hypot
from pathlib import Path

from OCP.BRepAdaptor import BRepAdaptor_Surface, BRepAdaptor_Curve
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeVertex
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.Bnd import Bnd_Box
from OCP.gp import gp_Pnt
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPControl import STEPControl_Reader
from OCP.TopAbs import TopAbs_FACE, TopAbs_SOLID, TopAbs_EDGE
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS

TOL_MM = 0.001
ROOT = Path(".tools/fidelity")


def entities(shape, kind):
    explorer = TopExp_Explorer(shape, kind)
    while explorer.More():
        yield explorer.Current()
        explorer.Next()


def measure_seat(shape):
    # Seat 1 L1 uses flange 1 face 13. Its CAD frame is checked by fidelity.ts.
    # Collect all straight edges in a window around the nominal feature. Avoid
    # fitting a circle through a selected subset of matching points.
    rings = {}
    for edge in entities(shape, TopAbs_EDGE):
        curve = BRepAdaptor_Curve(TopoDS.Edge(edge))
        ends = [curve.Value(t) for t in (curve.FirstParameter(), curve.LastParameter())]
        if any(abs(p.X()+196)>5 or abs(p.Z()-10)>5 or not -22.01<=p.Y()<=-12.99 for p in ends):
            continue
        if abs(ends[0].Y()-ends[1].Y()) > 1e-7:
            continue
        assert curve.GetType().name == "GeomAbs_Line"
        y = round(ends[0].Y(), 7)
        segment = tuple(sorted((round(p.X()+196, 9), round(p.Z()-10, 9)) for p in ends))
        r = round(hypot(*segment[0]), 2)
        rings.setdefault((y,r), set()).add(segment)
    print("Seat 1 L1 ring inventory", {k: len(v) for k,v in rings.items()}, flush=True)
    expected = {(-22,4.5),(-19,4.5),(-19,2.5),(-13,2.5)}
    assert set(rings) == expected
    for (y,r), edges in sorted(rings.items()):
        graph = {}
        distances = []
        for a,b in edges:
            graph.setdefault(a,set()).add(b)
            graph.setdefault(b,set()).add(a)
            dx,dz = b[0]-a[0], b[1]-a[1]
            t = min(1, max(0, -(a[0]*dx+a[1]*dz)/(dx*dx+dz*dz)))
            distances.extend([hypot(*a),hypot(*b),hypot(a[0]+t*dx,a[1]+t*dz)])
        assert all(len(n)==2 for n in graph.values())
        todo, seen = [next(iter(graph))], set()
        while todo:
            p = todo.pop()
            if p not in seen:
                seen.add(p)
                todo.extend(graph[p]-seen)
        assert len(seen) == len(graph)
        gap = max(abs(value-r) for value in distances)
        print(f"Y={y} nominal R{r}, radial range {min(distances):.8f} to {max(distances):.8f} mm. "
              f"Peak error {gap:.8f} mm, {'within' if gap<=TOL_MM else 'outside'} test tolerance", flush=True)


def check(path, order):
    reader = STEPControl_Reader()
    assert reader.ReadFile(str(path)) == IFSelect_RetDone
    assert reader.TransferRoots() > 0
    shape = reader.OneShape()
    assert BRepCheck_Analyzer(shape).IsValid()
    assert len(list(entities(shape, TopAbs_SOLID))) == 1
    faces = list(entities(shape, TopAbs_FACE))
    surfaces = Counter(BRepAdaptor_Surface(TopoDS.Face(f)).GetType().name for f in faces)
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, box, False, False)
    expected = (-10,-10,0,10,10,12) if order is not None else (-216,-62,0,215,58,46)
    bounds = [v for p in (box.CornerMin(),box.CornerMax()) for v in (p.X(),p.Y(),p.Z())]
    assert max(abs(a-b) for a,b in zip(bounds,expected)) < TOL_MM
    print(path.name, dict(surfaces), "bounds (mm)", bounds, flush=True)
    if order is None:
        measure_seat(shape)
        return
    if order < 2:
        assert surfaces["GeomAbs_Cylinder"] > 0
        if order == 1:
            assert surfaces["GeomAbs_Torus"] > 0
    # Independent points on the intended cylinder and quarter superellipse.
    # A sampled, one-way distance to the imported shell, not a global bound.
    sections = [(10, z) for z in (0, 5, 10)]
    if order:
        power = 2/(order+1)
        sections.extend((8+2*cos(t*pi/32)**power,10+2*sin(t*pi/32)**power)
                        for t in range(17))
    else:
        sections.append((10,12))
    distances = []
    boundary = TopoDS.Solid(next(entities(shape, TopAbs_SOLID)))
    from OCP.TopAbs import TopAbs_SHELL
    shell = next(entities(boundary, TopAbs_SHELL))
    for a in (0, pi/128, pi/64, pi/8, pi/4, 3*pi/4, 5*pi/4, 7*pi/4):
        for r,z in sections:
            point = BRepBuilderAPI_MakeVertex(gp_Pnt(r*cos(a),r*sin(a),z)).Vertex()
            distance = BRepExtrema_DistShapeShape(point,shell)
            assert distance.IsDone()
            distances.append(distance.Value())
    peak = max(distances)
    print(len(distances), "samples, maximum measured deviation (mm)", peak,
          "within tolerance" if peak <= TOL_MM else "outside tolerance", flush=True)
    if order < 2:
        assert peak <= TOL_MM


if __name__ == "__main__":
    for i in range(4):
        check(ROOT / f"rim-{i}.step", i)
    if (ROOT / "meridian.step").exists():
        check(ROOT / "meridian.step", None)
