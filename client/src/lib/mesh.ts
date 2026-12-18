import { socket } from './socket'

interface Peer {
  pc: RTCPeerConnection
  /** Les signaux d'un même pair sont traités strictement l'un après l'autre. */
  queue: Promise<void>
  stream: MediaStream | null
}
type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }

/**
 * Connexions vidéo directes entre les membres d'une room (une par adversaire).
 * Des deux pairs, celui dont l'identifiant est le plus petit envoie toujours l'offre :
 * il n'y a donc jamais d'offres croisées.
 */
export class PeerMesh {
  private readonly peers = new Map<string, Peer>()
  private known = new Set<string>()
  private track: MediaStreamTrack | null = null
  private readonly config: RTCConfiguration
  private readonly onChange: (streams: Record<string, MediaStream>) => void

  constructor(config: RTCConfiguration, onChange: (streams: Record<string, MediaStream>) => void) {
    this.config = config
    this.onChange = onChange
    socket.on('rtc:signal', this.receive)
  }

  sync(selfId: string, ids: string[]) {
    const next = new Set(ids)
    for (const id of this.known) if (!next.has(id)) this.remove(id)
    this.known = next
    for (const id of next) {
      if (selfId < id && !this.peers.has(id)) {
        const peer = this.add(id)
        peer.pc.addTransceiver('video', { direction: 'sendrecv', sendEncodings: [{ maxBitrate: 800_000 }] })
        void this.attach(peer)
        this.enqueue(peer, () => this.offer(id, peer))
      }
    }
  }

  setTrack(track: MediaStreamTrack | null) {
    this.track = track
    for (const peer of this.peers.values()) void this.attach(peer)
  }

  close() {
    socket.off('rtc:signal', this.receive)
    for (const { pc } of this.peers.values()) pc.close()
    this.peers.clear()
  }

  private add(id: string): Peer {
    const pc = new RTCPeerConnection(this.config)
    const peer: Peer = { pc, queue: Promise.resolve(), stream: null }
    this.peers.set(id, peer)
    pc.onicecandidate = ({ candidate }) => candidate && this.send(id, { candidate: candidate.toJSON() })
    pc.ontrack = ({ track }) => {
      peer.stream = new MediaStream([track])
      this.publish()
    }
    pc.onconnectionstatechange = () => {
      // L'auteur de l'offre relance la recherche d'un chemin réseau si la liaison tombe.
      if (pc.connectionState === 'failed' && socket.id && socket.id < id) {
        this.enqueue(peer, () => this.offer(id, peer, true))
      }
    }
    return peer
  }

  private remove(id: string) {
    this.peers.get(id)?.pc.close()
    if (this.peers.delete(id)) this.publish()
  }

  private attach({ pc }: Peer) {
    return pc.getTransceivers()[0]?.sender.replaceTrack(this.track)
  }

  private async offer(id: string, { pc }: Peer, iceRestart = false) {
    await pc.setLocalDescription(await pc.createOffer({ iceRestart }))
    this.send(id, { description: pc.localDescription!.toJSON() })
  }

  private readonly receive = ({ from, data }: { from: string; data: Signal }) => {
    const peer = this.peers.get(from) ?? this.add(from)
    this.enqueue(peer, async () => {
      const { pc } = peer
      if (data.candidate) await pc.addIceCandidate(data.candidate)
      if (!data.description) return
      await pc.setRemoteDescription(data.description)
      if (data.description.type !== 'offer') return
      pc.getTransceivers()[0].direction = 'sendrecv'
      await this.attach(peer)
      await pc.setLocalDescription(await pc.createAnswer())
      this.send(from, { description: pc.localDescription!.toJSON() })
    })
  }

  private enqueue(peer: Peer, job: () => Promise<void>) {
    peer.queue = peer.queue.then(job).catch((err) => {
      if (peer.pc.signalingState !== 'closed') console.warn('WebRTC :', err)
    })
  }

  private send(to: string, data: Signal) {
    socket.emit('rtc:signal', { to, data })
  }

  private publish() {
    this.onChange(Object.fromEntries([...this.peers].flatMap(([id, p]) => (p.stream ? [[id, p.stream]] : []))))
  }
}
