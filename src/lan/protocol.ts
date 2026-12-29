import type { Action, TableView } from '../core/engine'
import type { Phrase } from '../game/voice'

export const socketPath = '/river/socket.io'
export type RoomOptions = { size: number; blind: number; buyIn: number }
export type Ticket = { code: string; secret: string }
export type Command =
  | { op: 'create'; name: string; options: RoomOptions; pin?: string; hostKey?: string }
  | { op: 'join'; name: string; code: string; pin?: string; invite?: string }
  | { op: 'resume'; ticket: Ticket }
  | { op: 'leave' }
  | { op: 'deal'; hand: number }
  | { op: 'act'; hand: number; turn: number; action: Action }
export type Reply = { ok: true; ticket?: Ticket } | { ok: false; error: string }
export type Occupant = { name: string; connected: boolean; playing: boolean }
export type Round = {
  table: TableView
  no: number
  turn: number
  expires: number
  log: { street: number; text: string; board: number[] }[]
}
export type RoomView = {
  internet?: boolean
  pin?: string
  code: string
  inviteUrls: string[]
  options: RoomOptions
  me: number
  host: number
  members: (Occupant | null)[]
  round: Round | null
  now: number
}
export type VoiceRequest = { hand: number; id: Phrase }
export type VoiceEvent = VoiceRequest & { seat: number }
export type ToPlayer = {
  room: (view: RoomView) => void
  replaced: () => void
  voice: (event: VoiceEvent) => void
}
export type ToHost = {
  command: (message: Command, reply: (r: Reply) => void) => void
  voice: (request: VoiceRequest, reply: (r: Reply) => void) => void
}
