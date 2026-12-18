import { io } from 'socket.io-client'

/** Authentifié par le cookie de session ; ouvert et fermé par SessionProvider. */
export const socket = io({
  autoConnect: false,
  // Repli en HTTP si les WebSockets sont bloqués : réseau filtré, ou iPhone avec un certificat auto-signé.
  transports: ['websocket', 'polling'],
  tryAllTransports: true,
})

type Reply<T> = ({ ok: true } & T) | { ok: false; error: string }

/** Envoie une action et lève une erreur affichable si le serveur la refuse. */
export async function call<T = object>(event: string, payload: object = {}): Promise<T> {
  let reply: Reply<T>
  try {
    reply = await socket.timeout(8_000).emitWithAck(event, payload)
  } catch {
    throw new Error('Le serveur de jeu ne répond pas.')
  }
  if (!reply.ok) throw new Error(reply.error)
  return reply
}
