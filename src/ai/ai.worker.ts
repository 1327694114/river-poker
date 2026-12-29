import { decide } from './strategy'
import type { Observation } from './observation'
self.onmessage = ({ data }: { data: { view: Observation; avatar: number; token: number } }) => {
  self.postMessage({ action: decide(data.view, data.avatar), token: data.token })
}
