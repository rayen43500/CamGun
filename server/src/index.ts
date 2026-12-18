import mongoose from 'mongoose'
import { createGameServer } from './app.ts'
import { config } from './config.ts'

try {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5_000 })
} catch (err) {
  console.error(`MongoDB est injoignable. Vérifiez que le service tourne et MONGODB_URI.\n${(err as Error).message}`)
  process.exit(1)
}

const game = createGameServer()
game.server.listen(config.port, () => console.log(`GameCam API : http://localhost:${config.port}`))

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  await game.close()
  await mongoose.disconnect()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
