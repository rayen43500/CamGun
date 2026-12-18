import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, messageOf } from '../lib/api'
import { PeerMesh } from '../lib/mesh'
import { call, socket } from '../lib/socket'
import type { MatchResult, RoomState, Tick } from '../lib/types'
import { useCamera, useFacing } from '../state/camera'

// React remonte les composants en développement : on ne quitte la room que si la page n'est pas réaffichée aussitôt.
let pendingLeave = 0

export function useRoom(code: string, userId: string) {
  const camera = useCamera()
  const { onPose } = camera
  const [room, setRoom] = useState<RoomState | null>(null)
  const remote = room?.place === 'remote'
  const facing = room && (remote ? 'user' : 'environment')
  useFacing(facing ?? undefined)
  // Tant que la caméra n'est pas du bon côté, elle est considérée comme coupée.
  const stream = camera.facing === facing ? camera.stream : null
  const [tick, setTick] = useState<Tick | null>(null)
  const [result, setResult] = useState<MatchResult | null>(null)
  const [fatal, setFatal] = useState('')
  const [connected, setConnected] = useState(socket.connected)
  const [streams, setStreams] = useState<Record<string, MediaStream>>({})
  const [mesh, setMesh] = useState<PeerMesh | null>(null)
  const ended = useRef(false)

  useEffect(() => {
    let closed = false
    let created: PeerMesh | null = null
    clearTimeout(pendingLeave)

    const join = async () => {
      try {
        await call('room:join', { code })
        if (!closed) setConnected(true)
      } catch (err) {
        if (!closed) setFatal(messageOf(err))
      }
    }
    const onState = (state: RoomState) => {
      if (state.code !== code) return
      setRoom(state)
      if (!state.inMatch) setTick(null)
    }
    const onEnd = (r: MatchResult) => setResult(r)
    const onDropped = ({ reason }: { reason: 'replaced' | 'kicked' }) => {
      ended.current = true
      setFatal(
        reason === 'kicked' ? "L'hôte vous a exclu de cette room." : 'Cette room est ouverte dans un autre onglet.',
      )
    }
    const onDisconnect = () => setConnected(false)
    const onRefused = () => {
      // `active` reste vrai tant que socket.io réessaie de lui-même (simple coupure réseau).
      if (!socket.active) setFatal('Votre session a expiré. Reconnectez-vous pour rejoindre la room.')
    }

    socket.on('connect_error', onRefused)
    socket.on('room:state', onState)
    socket.on('match:tick', setTick)
    socket.on('match:end', onEnd)
    socket.on('room:dropped', onDropped)
    socket.on('disconnect', onDisconnect)

    api<RTCConfiguration>('/ice')
      .then((config) => {
        if (closed) return
        created = new PeerMesh(config, setStreams)
        setMesh(created)
        socket.on('connect', join)
        if (socket.connected) void join()
      })
      .catch((err) => !closed && setFatal(messageOf(err)))

    return () => {
      closed = true
      created?.close()
      socket.off('connect_error', onRefused)
      socket.off('room:state', onState)
      socket.off('match:tick', setTick)
      socket.off('match:end', onEnd)
      socket.off('room:dropped', onDropped)
      socket.off('disconnect', onDisconnect)
      socket.off('connect', join)
      if (!ended.current) pendingLeave = window.setTimeout(() => socket.emit('room:leave'), 200)
    }
  }, [code])

  const selfSession = room?.members.find((m) => m.id === userId)?.sessionId ?? null
  // Sur place, aucune vidéo n'est transmise : la caméra arrière ne quitte jamais le téléphone.
  const peerKey = remote
    ? room.members.flatMap((m) => (m.id !== userId && m.sessionId ? [m.sessionId] : [])).join(',')
    : ''
  useEffect(() => {
    if (mesh && selfSession) mesh.sync(selfSession, peerKey ? peerKey.split(',') : [])
  }, [mesh, selfSession, peerKey])
  useEffect(() => mesh?.setTrack((remote && stream?.getVideoTracks()[0]) || null), [mesh, remote, stream])

  // Après une reconnexion, la session change : il faut annoncer à nouveau l'état de la caméra.
  const cameraOn = stream !== null
  useEffect(() => {
    if (selfSession) socket.emit('room:update', { cameraOn })
  }, [selfSession, cameraOn])

  useEffect(() => {
    if (selfSession && remote) return onPose((pose) => void socket.volatile.emit('player:pose', pose))
  }, [selfSession, remote, onPose])

  const closeResult = useCallback(() => setResult(null), [])
  return useMemo(
    () => ({ room, tick, result, closeResult, fatal, connected, streams }),
    [room, tick, result, closeResult, fatal, connected, streams],
  )
}
