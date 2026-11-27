# 0007 — B-Rep Parametric Mechanical CAD (`build123d` / `CadQuery` Python → STEP + STL) for Sensor Housing & Mount

We replace the initial monolithic OpenSCAD prototypes (`hardware/cad/*.scad`) with a **Python B-Rep parametric CAD pipeline (`build123d` / `CadQuery` on OpenCASCADE)** that generates industrial-grade **`.step`** (ISO 10303-21) and high-resolution **`.stl`** deliverables directly in the repository, with optional **Blender** import reserved strictly for photorealistic visualization rather than mechanical modeling.

## Context & Trade-offs

1. **Why B-Rep Parametric CAD over Blender or OpenSCAD**:
   - **Blender** uses polygonal meshes (non-B-Rep), making tight mechanical clearances (`0.15–0.20 mm`), brass M2 heat-set insert bosses, lip-and-groove two-piece snap enclosures, and parametric PCB/battery dimension updates error-prone and difficult to audit in Git.
   - **OpenSCAD** lacks native STEP export (required by SLS PA12 / CNC / injection-molding services) and struggles with clean mechanical fillets/chamfers on complex intersections.
   - **`build123d` / `CadQuery`** provides exact B-Rep solid geometry, native `.step` + `.stl` export, automated interference/clearance checks in Python tests, full Git diffability, and seamless handoff to FreeCAD, Fusion 360, Onshape, or Blender (for renders).

2. **Mandatory Mechanical Design Improvements (v2 CAD)**:
   - **Two-piece serviceable enclosure** (top shell + bottom D-plug chassis with alignment lip and M2 brass heat-set inserts) instead of a sealed monolithic block.
   - **Resolved internal routing**: realistic length envelope for the `L301525` LiPo battery including protection PCB and wire exit bend radius, dedicated magnetic 5-pin pogo male pocket, top-side acoustic port aligned with the XIAO's upper-face `MP34DT05-A` microphone (never routing through the LiPo bay), and unified `+X_c` face-alignment axis convention.
   - **Validated non-destructive grip retention**: parameterized vent-hole pin diameter matched to measured grip vent holes (`2.5–3.8 mm`) and improved anti-rotation retention beyond bare 0.5 mm VHB on textured rubber grips.
