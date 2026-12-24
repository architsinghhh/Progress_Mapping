# AJNHAWK — Construction Progress Intelligence

Pilot demo for builders: drone orthos, DEM, contours, 3D timelapse, and detailed structural progress (columns / beams / slabs) across multi-zone townships.

## Quick start

```bash
npm install
npm run dev
```

See **REQUIREMENTS.md** for transferring/cloning to another PC.

## Architecture

Designed so auth, APIs, and a real database can plug in without rewriting the UI.

```
src/
  app/           # shell, layout, future auth providers
  entities/      # domain types (= future DB / API contracts)
  features/      # UI by domain (site-plan, progress, comparison…)
  services/
    api/         # facade (swap mock → REST/GraphQL here)
    mocks/       # pilot dataset for demos
  shared/        # reusable UI + utils
  store/         # Zustand client state
```

### Future plugs

| Concern | Where it lands |
|--------|----------------|
| Login / logout | `app/providers` + route guards in `App.tsx` |
| REST / GraphQL | Replace bodies in `services/api/projectApi.ts` |
| Database models | Mirror `entities/types.ts` |
| Multi-project | `/projects/:projectId` route already stubbed |

## Linked Home, PPM, and Construction Progress

One villa, zone, and project date stay selected as you move between Home, Periodic Monitoring, and Construction Progress.

- Click a villa, amenity, or landscape zone on PPM to open a popup with workbook status, %, remark, delay, and the month trail lined up with Then and Now.
- The popup shows what changed between the Then and Now dates.
- A small Behind or Delayed chip on the selected zone names the colour in words.
- The top project timeline stays visible on PPM. Then and Now still pick the survey months. The 3D model follows the project timeline date.
- Construction Progress keeps the Excel panel on the right. That panel shows the same facts as the PPM popup.
- View on ortho and View in 3D open the same villa or landscape on PPM, already selected. Ortho zooms to that zone when the outline is available.
- Home progress clicks still open the zone, and they also open Construction Progress with that villa or zone selected.
- The selected villa card on Home links to the ortho compare and floor-wise progress.
- View on ortho opens Periodic Monitoring with Then set to the previous survey and Now set to the current date. View in 3D opens the same villa or zone on the 3D model.
- Landscape and amenities use their own workbook rows in the same popup.

## Demo projects

- **Greenfield Township** — real Drive GLB stages + ortho pipeline
- **Riverside Galleria** / **Lakeview Residences** — distinct mock sites with demo 3D massing
