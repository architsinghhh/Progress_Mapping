import type { Plugin } from 'vite'
import fs from 'node:fs'
import path from 'node:path'

const PROJECT_FOLDERS: Record<string, { builder: string; project: string }> = {
  prj_sage_repose: {
    builder: 'Suryam Developers',
    project: 'The Sage by Repose',
  },
  prj_by_the_waters: {
    builder: 'Suryam Developers',
    project: 'By the Waters',
  },
}

type PublishBody = {
  projectId?: string
  /** villa = 2D ortho · model = 3D world */
  kind?: 'villa' | 'model'
  file?: unknown
}

function readJsonBody(req: import('http').IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/**
 * Dev-only: POST /api/zone-footprints writes public/.../zones/*.json
 * so LAN clients on `npm run dev -- --host` see the same marks.
 */
export function zoneFootprintsPlugin(root: string): Plugin {
  return {
    name: 'zone-footprints-publish',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = (req.url ?? '').split('?')[0]
        if (url !== '/api/zone-footprints') {
          next()
          return
        }

        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
          res.end()
          return
        }

        if (req.method !== 'POST') {
          res.statusCode = 405
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ ok: false, error: 'POST only' }))
          return
        }

        try {
          const raw = await readJsonBody(req)
          const body = JSON.parse(raw || '{}') as PublishBody
          const projectId = String(body.projectId ?? '')
          const kind = body.kind === 'model' ? 'model' : body.kind === 'villa' ? 'villa' : null
          const folder = PROJECT_FOLDERS[projectId]
          if (!kind || !folder || !body.file || typeof body.file !== 'object') {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: 'Need projectId, kind (villa|model), file' }))
            return
          }

          const fileName = kind === 'model' ? 'model-footprints.json' : 'villa-footprints.json'
          const dir = path.join(
            root,
            'public',
            'Projects',
            folder.builder,
            folder.project,
            'zones',
          )
          fs.mkdirSync(dir, { recursive: true })
          const outPath = path.join(dir, fileName)
          const pretty = `${JSON.stringify(body.file, null, 2)}\n`
          fs.writeFileSync(outPath, pretty, 'utf8')

          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              ok: true,
              path: `public/Projects/${folder.builder}/${folder.project}/zones/${fileName}`,
              bytes: Buffer.byteLength(pretty),
            }),
          )
        } catch (e) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              ok: false,
              error: e instanceof Error ? e.message : 'Write failed',
            }),
          )
        }
      })
    },
  }
}
