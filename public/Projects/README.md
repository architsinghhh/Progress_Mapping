# Projects pack layout

Canonical on-disk layout for Progress Mapping (local demo today → cloud folder mirror later).

```
Projects/
  {Builder Name}/
    {Project Name}/
      analysis/     ← Excel workbooks (status / villa progress)
      models/       ← GLB / SKP site models
      orthos/       ← survey ortho imagery (web JPG/PNG or tiles)
      dem/          ← DEM stills
      drawings/     ← DXF / PDF master plans
      documents/    ← misc reports
```

## Suryam Developers

| Project | analysis | models | drawings |
|---------|----------|--------|----------|
| The Sage by Repose | `01-12-2026_The_Sage_by_Repose_Villa_Progress_Updated.xlsx` | site GLB + clubhouse SKP | master plan DXF (+ Nov/Dec DEM stills) |
| By the Waters | `By_The_Waters_02-11-2026.xlsx` | — | — |

App URLs encode spaces (`%20`). Do not hardcode scattered paths under `/Sage` or `/by the waters` for new work — use this tree.
