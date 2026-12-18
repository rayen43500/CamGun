import { randomInt } from 'node:crypto'
import { MODES, PLACES, RULES, levelOf, rewards } from './game/catalog.ts'
import type { ModeId, PlaceId, WeaponId } from './game/catalog.ts'
import { Match, isVisible } from './game/match.ts'
import type { FireResult, Pose, Zone } from './game/match.ts'
import { MatchRecord, User, isMinor } from './models.ts'
import type { UserDoc } from './models.ts'

const LOBBY_GRACE_MS = 8_000
const TICK_MS = 100
// Sans I, O, 0 ni 1 : le code se dicte à l'oral.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

interface Member {
  id: string
  username: string
  avatar: number
  level: number
  beam: string
  frame: string
  weapon: WeaponId
  team: number
  ready: boolean
  cameraOn: boolean
  blocked: Set<string>
  /** Socket actif ; null pendant une déconnexion. Sert aussi d'adresse pour la signalisation WebRTC. */
  sessionId: string | null
  lastSeenAt: number
  leaveTimer?: NodeJS.Timeout
}

interface RoomOptions {
  place: PlaceId
  mode: ModeId
  isPrivate: boolean
  maxPlayers: number
  /** Consignes de sécurité du mode sur place, affichées à tous avant la partie. */
  playArea: string
  walkOnly: boolean
}

export interface Room extends RoomOptions {
  code: string
  hostId: string
  members: Map<string, Member>
  kicked: Set<string>
  match: Match | null
  /** Participants du match en cours, y compris ceux qui ont quitté la room depuis. */
  roster: Map<string, { username: string; avatar: number }>
  ticker?: NodeJS.Timeout
}

export interface Transport {
  toRoom(code: string, event: string, payload: unknown, volatile?: boolean): void
  dropSession(sessionId: string, code: string, reason: 'replaced' | 'kicked'): void
}

/** Erreur destinée à être affichée au joueur. */
export class GameError extends Error {}

/**
 * État des rooms, en mémoire du processus : suffisant pour une instance.
 * Pour plusieurs instances, c'est cette classe qu'il faudra adosser à Redis.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>()
  private readonly codeByUser = new Map<string, string>()
  private readonly transport: Transport

  constructor(transport: Transport) {
    this.transport = transport
  }

  listPublic(userId: string, blocked: string[]) {
    return [...this.rooms.values()]
      .filter((r) => !r.isPrivate && !r.match && r.members.size < r.maxPlayers && !r.kicked.has(userId))
      .filter((r) => [...r.members.values()].every((m) => !m.blocked.has(userId) && !blocked.includes(m.id)))
      .map((r) => ({
        code: r.code,
        mode: r.mode,
        host: r.members.get(r.hostId)!.username,
        players: r.members.size,
        maxPlayers: r.maxPlayers,
      }))
  }

  create(user: UserDoc, opts: RoomOptions) {
    if (!(PLACES[opts.place].modes as readonly ModeId[]).includes(opts.mode)) {
      throw new GameError('Ce mode n’est pas encore disponible sur place.')
    }
    // Jamais de rendez-vous physique entre inconnus : sur place, on joue sur invitation.
    if (opts.place === 'onsite') opts = { ...opts, isPrivate: true }
    const { minPlayers, maxPlayers } = MODES[opts.mode]
    if (opts.maxPlayers < minPlayers || opts.maxPlayers > maxPlayers) throw new GameError('Nombre de joueurs invalide.')
    if (!opts.isPrivate && isMinor(user)) {
      throw new GameError('Les joueurs mineurs ne peuvent créer que des rooms privées.')
    }
    this.leave(user.id)
    let code: string
    do code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
    while (this.rooms.has(code))
    const room: Room = {
      code,
      ...opts,
      hostId: user.id,
      members: new Map(),
      kicked: new Set(),
      match: null,
      roster: new Map(),
    }
    this.rooms.set(code, room)
    // Le créateur a quelques secondes pour ouvrir la page de la room.
    this.scheduleLeave(room, this.addMember(room, user, null))
    return code
  }

  join(user: UserDoc, code: string, sessionId: string) {
    const room = this.rooms.get(code)
    if (!room) throw new GameError('Room introuvable. Vérifiez le code.')

    const existing = room.members.get(user.id)
    if (existing) {
      clearTimeout(existing.leaveTimer)
      if (existing.sessionId !== sessionId) {
        if (existing.sessionId) this.transport.dropSession(existing.sessionId, code, 'replaced')
        existing.sessionId = sessionId
        existing.cameraOn = false
        existing.ready = false
      }
      return room
    }

    if (room.kicked.has(user.id)) throw new GameError('Vous avez été exclu de cette room.')
    if (!room.isPrivate && isMinor(user)) {
      throw new GameError('Les joueurs mineurs ne peuvent rejoindre que des rooms privées.')
    }
    const blocked = user.blocked.map(String)
    for (const m of room.members.values()) {
      // Même message que pour un code inconnu : ne pas révéler le blocage.
      if (m.blocked.has(user.id) || blocked.includes(m.id)) throw new GameError('Room introuvable. Vérifiez le code.')
    }
    if (room.match) throw new GameError('Un match est en cours dans cette room.')
    if (room.members.size >= room.maxPlayers) throw new GameError('Cette room est complète.')
    this.leave(user.id)
    this.addMember(room, user, sessionId)
    return room
  }

  update(userId: string, patch: { weapon?: WeaponId; team?: number; ready?: boolean; cameraOn?: boolean }, now: number) {
    const { room, member } = this.require(userId)
    if (patch.cameraOn !== undefined) {
      member.cameraOn = patch.cameraOn
      if (!patch.cameraOn) member.ready = false
    }
    if (!room.match) {
      if (patch.weapon) member.weapon = patch.weapon
      if (patch.team !== undefined) member.team = patch.team
      if (patch.ready) {
        if (!member.cameraOn) throw new GameError("Activez votre caméra avant d'être prêt.")
        // Sur place, la caméra filme les autres : il n'y a pas de silhouette du joueur à vérifier.
        if (room.place === 'remote' && now - member.lastSeenAt > 3_000) {
          throw new GameError('Placez-vous dans le champ de la caméra : votre silhouette doit être détectée.')
        }
      }
      if (patch.ready !== undefined) member.ready = patch.ready
    }
    this.broadcast(room)
  }

  pose(userId: string, pose: Pose | null, now: number) {
    const found = this.find(userId)
    if (!found) return
    if (isVisible(pose)) found.member.lastSeenAt = now
    found.room.match?.pose(userId, pose, now)
  }

  start(userId: string, now: number) {
    const { room } = this.require(userId)
    if (room.hostId !== userId) throw new GameError("Seul l'hôte peut lancer la partie.")
    if (room.match) throw new GameError('Le match est déjà lancé.')
    const members = [...room.members.values()]
    if (members.length < MODES[room.mode].minPlayers) throw new GameError('Il faut au moins 2 joueurs.')
    if (members.some((m) => !m.ready)) throw new GameError('Tous les joueurs doivent être prêts.')
    if (room.mode === 'team' && new Set(members.map((m) => m.team)).size < 2) {
      throw new GameError('Chaque équipe doit avoir au moins un joueur.')
    }
    room.match = new Match(room.mode, room.place, members, now)
    room.roster = new Map(members.map((m) => [m.id, { username: m.username, avatar: m.avatar }]))
    room.ticker = setInterval(() => this.tick(room), TICK_MS)
    this.broadcast(room)
  }

  fire(userId: string, targetId: string | null, x: number, y: number, now: number) {
    return this.resolve(userId, { target: targetId, x, y }, (match) => match.fire(userId, targetId, x, y, now))
  }

  tag(userId: string, targetId: string | null, zone: Zone | null, now: number) {
    return this.resolve(userId, { target: targetId }, (match, member) =>
      // Aucun tir sans caméra : le téléphone n'a rien pu voir.
      member.cameraOn ? match.tag(userId, targetId, zone, now) : { ok: false, reason: 'no_camera' },
    )
  }

  switchWeapon(userId: string, weapon: WeaponId, now: number) {
    this.find(userId)?.room.match?.switchWeapon(userId, weapon, now)
  }

  reload(userId: string, now: number) {
    this.find(userId)?.room.match?.reload(userId, now)
  }

  kick(hostId: string, targetId: string) {
    const { room } = this.require(hostId)
    if (room.hostId !== hostId || targetId === hostId) throw new GameError("Seul l'hôte peut exclure un joueur.")
    const target = room.members.get(targetId)
    if (!target) return
    room.kicked.add(targetId)
    if (target.sessionId) this.transport.dropSession(target.sessionId, room.code, 'kicked')
    this.removeMember(room, target)
  }

  /** Répercute un blocage sur la room en cours, sans attendre la prochaine connexion. */
  block(userId: string, blockedId: string) {
    this.find(userId)?.member.blocked.add(blockedId)
  }

  leave(userId: string) {
    const found = this.find(userId)
    if (found) this.removeMember(found.room, found.member)
  }

  disconnected(userId: string, sessionId: string) {
    const found = this.find(userId)
    if (!found || found.member.sessionId !== sessionId) return
    const { room, member } = found
    member.sessionId = null
    member.cameraOn = false
    member.ready = false
    if (!room.match) this.scheduleLeave(room, member)
    // À distance, aucun traitement spécial : un joueur absent n'envoie plus sa position
    // et subit la règle « hors champ » jusqu'à son retour.
    else if (room.place === 'onsite') this.scheduleForfeit(room, member)
    this.broadcast(room)
  }

  /** Vrai si les deux sessions appartiennent à la même room (autorise le relais de signalisation). */
  sameRoom(userId: string, fromSession: string, toSession: string) {
    const found = this.find(userId)
    return (
      found?.member.sessionId === fromSession &&
      [...found.room.members.values()].some((m) => m.sessionId === toSession)
    )
  }

  broadcast(room: Room) {
    this.transport.toRoom(room.code, 'room:state', {
      code: room.code,
      place: room.place,
      playArea: room.playArea,
      walkOnly: room.walkOnly,
      mode: room.mode,
      isPrivate: room.isPrivate,
      maxPlayers: room.maxPlayers,
      hostId: room.hostId,
      inMatch: room.match !== null,
      members: [...room.members.values()].map((m) => ({
        id: m.id,
        username: m.username,
        avatar: m.avatar,
        level: m.level,
        beam: m.beam,
        frame: m.frame,
        weapon: m.weapon,
        team: m.team,
        ready: m.ready,
        cameraOn: m.cameraOn,
        sessionId: m.sessionId,
      })),
    })
  }

  close() {
    for (const room of this.rooms.values()) {
      clearInterval(room.ticker)
      for (const m of room.members.values()) clearTimeout(m.leaveTimer)
    }
    this.rooms.clear()
    this.codeByUser.clear()
  }

  private find(userId: string) {
    const room = this.rooms.get(this.codeByUser.get(userId) ?? '')
    const member = room?.members.get(userId)
    return room && member ? { room, member } : null
  }

  private require(userId: string) {
    const found = this.find(userId)
    if (!found) throw new GameError("Vous n'êtes dans aucune room.")
    return found
  }

  /** Applique un tir et l'annonce à la room s'il est accepté. */
  private resolve(
    userId: string,
    shot: { target: string | null; x?: number; y?: number },
    play: (match: Match, member: Member) => FireResult,
  ): FireResult {
    const { room, member } = this.require(userId)
    if (!room.match) return { ok: false, reason: 'not_running' }
    const result = play(room.match, member)
    if (result.ok) {
      this.transport.toRoom(room.code, 'match:shot', { by: userId, ...shot, beam: member.beam, ...result })
      if (room.match.endedAt !== null) this.finish(room)
    }
    return result
  }

  private addMember(room: Room, user: UserDoc, sessionId: string | null) {
    const teams = [0, 0]
    for (const m of room.members.values()) teams[m.team]++
    const member: Member = {
      id: user.id,
      username: user.username,
      avatar: user.avatar,
      level: levelOf(user.xp),
      beam: user.equipped.beam,
      frame: user.equipped.frame,
      weapon: user.weapon,
      team: teams[0] <= teams[1] ? 0 : 1,
      ready: false,
      cameraOn: false,
      blocked: new Set(user.blocked.map(String)),
      sessionId,
      lastSeenAt: 0,
    }
    room.members.set(user.id, member)
    this.codeByUser.set(user.id, room.code)
    return member
  }

  private scheduleLeave(room: Room, member: Member) {
    clearTimeout(member.leaveTimer)
    member.leaveTimer = setTimeout(() => {
      if (!member.sessionId && room.members.get(member.id) === member && !room.match) this.removeMember(room, member)
    }, LOBBY_GRACE_MS)
  }

  private scheduleForfeit(room: Room, member: Member) {
    clearTimeout(member.leaveTimer)
    member.leaveTimer = setTimeout(() => {
      if (member.sessionId || !room.match) return
      room.match.forfeit(member.id, Date.now())
      if (room.match.endedAt !== null) this.finish(room)
    }, RULES.reconnectMs)
  }

  private removeMember(room: Room, member: Member) {
    clearTimeout(member.leaveTimer)
    room.members.delete(member.id)
    this.codeByUser.delete(member.id)
    if (room.match) {
      room.match.forfeit(member.id, Date.now())
      if (room.match.endedAt !== null) this.finish(room)
    }
    if (room.members.size === 0) {
      clearInterval(room.ticker)
      this.rooms.delete(room.code)
      return
    }
    if (room.hostId === member.id) {
      const rest = [...room.members.values()]
      room.hostId = (rest.find((m) => m.sessionId) ?? rest[0]).id
    }
    this.broadcast(room)
  }

  private tick(room: Room) {
    const match = room.match
    if (!match) return
    const now = Date.now()
    for (const e of match.tick(now)) this.transport.toRoom(room.code, 'match:hidden', e)
    this.transport.toRoom(
      room.code,
      'match:tick',
      {
        // Durées relatives : les horloges des joueurs ne sont pas synchronisées avec le serveur.
        startsInMs: Math.max(0, match.startsAt - now),
        remainingMs: Math.max(0, match.endsAt - Math.max(now, match.startsAt)),
        fighters: [...match.fighters.values()].map((f) => ({
          id: f.id,
          team: f.team,
          weapon: f.weapon,
          hp: f.hp,
          ammo: f.ammo,
          reloadInMs: Math.max(0, f.reloadingUntil - now),
          hiddenMs: PLACES[match.place].hidePenalty ? Math.max(0, now - f.lastVisibleAt) : 0,
          kills: f.kills,
          pose: f.eliminatedAt === null ? match.currentPose(f.id, now) : null,
        })),
      },
      true,
    )
    if (match.endedAt !== null) this.finish(room)
  }

  private finish(room: Room) {
    const match = room.match
    if (!match || match.endedAt === null) return
    clearInterval(room.ticker)
    room.match = null

    const winner = match.winningTeam()
    const players = [...match.fighters.values()]
      .map((f) => {
        const won = f.team === winner
        return {
          id: f.id,
          ...room.roster.get(f.id)!,
          team: f.team,
          weapon: f.weapon,
          won,
          hp: f.hp,
          kills: f.kills,
          damage: f.damage,
          shots: f.shots,
          hits: f.hits,
          headshots: f.headshots,
          ...rewards({ damage: f.damage, kills: f.kills, won }),
        }
      })
      .sort((a, b) => Number(b.won) - Number(a.won) || b.hp - a.hp || b.damage - a.damage)
    const result = {
      mode: match.mode,
      place: match.place,
      endReason: match.endReason!,
      durationMs: Math.max(0, match.endedAt - match.startsAt),
      draw: winner === null,
      players,
    }
    this.persist(result, match.endedAt).catch((err) => console.error('Enregistrement du match impossible :', err))

    for (const m of room.members.values()) {
      m.ready = false
      if (!m.sessionId) this.scheduleLeave(room, m)
    }
    this.transport.toRoom(room.code, 'match:end', result)
    if (room.members.size) this.broadcast(room)
  }

  private async persist(result: { mode: ModeId; place: PlaceId; endReason: string; durationMs: number; players: PlayerResult[] }, endedAt: number) {
    await Promise.all([
      MatchRecord.create({
        ...result,
        endedAt: new Date(endedAt),
        players: result.players.map((p) => ({ ...p, user: p.id })),
      }),
      User.bulkWrite(
        result.players.map((p) => ({
          updateOne: {
            filter: { _id: p.id },
            update: {
              $inc: {
                xp: p.xp,
                coins: p.coins,
                'stats.matches': 1,
                'stats.wins': p.won ? 1 : 0,
                'stats.kills': p.kills,
                'stats.shots': p.shots,
                'stats.hits': p.hits,
                'stats.damage': p.damage,
              },
            },
          },
        })),
      ),
    ])
  }
}

interface PlayerResult {
  id: string
  username: string
  team: number
  weapon: WeaponId
  won: boolean
  hp: number
  kills: number
  damage: number
  shots: number
  hits: number
  headshots: number
  xp: number
  coins: number
}
