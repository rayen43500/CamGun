// Prépare l'environnement local. Idempotent : ne refait que ce qui manque.
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const at = (...p) => path.join(root, ...p)

if (!existsSync(at('server/.env'))) {
  const example = readFileSync(at('server/.env.example'), 'utf8')
  writeFileSync(at('server/.env'), example.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString('hex')}`))
  console.log('✓ server/.env créé')
}

if (!existsSync(at('client/public/wasm'))) {
  cpSync(at('node_modules/@mediapipe/tasks-vision/wasm'), at('client/public/wasm'), { recursive: true })
  console.log('✓ MediaPipe WASM copié')
}

const model = at('client/public/models/pose_landmarker_lite.task')
if (!existsSync(model)) {
  console.log('… téléchargement du modèle de détection (≈ 6 Mo)')
  const res = await fetch(
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  )
  if (!res.ok) throw new Error(`Téléchargement du modèle impossible (HTTP ${res.status})`)
  mkdirSync(path.dirname(model), { recursive: true })
  writeFileSync(`${model}.part`, Buffer.from(await res.arrayBuffer()))
  renameSync(`${model}.part`, model)
  console.log('✓ modèle de détection prêt')
}
