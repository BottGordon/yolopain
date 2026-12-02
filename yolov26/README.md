# YOLOv26 reference materials

This directory is an inactive reference copy of the separate YOLOv26 thesis
project. Nothing here is imported by the game, Vite, or the active Python
backend.

- `scripts/` contains the standalone training, webcam, and tracker scripts.
- `models/` contains reference model assets and checkpoints.
- `docs/` contains the supplied project documentation and SOP explanation.

Run these scripts only intentionally, from this directory, with their own
Python environment and dependencies. The active Hoverline pipeline remains in `backend/` and is unchanged by these
files.

The separate project did not contain a trained palm/finger `best.pt` at the
expected location, so no such checkpoint was copied here.
