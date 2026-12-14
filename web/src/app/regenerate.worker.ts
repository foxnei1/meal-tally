import { regenerate, type Proposal, type RegenerateOptions } from './regenerate'

self.onmessage = (event: MessageEvent<{ base: Proposal; options: RegenerateOptions }>) => {
  self.postMessage(regenerate(event.data.base, event.data.options))
}
