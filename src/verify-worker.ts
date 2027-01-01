import { startEngine } from './engine.ts'

// A private kernel runs the independent replay. Termination discards all
// intermediate state, so a cancelled review can never mark a job checked.
self.onmessage = async ({ data }) => {
  try {
    const kernel = await startEngine(data.wasm)
    const report = kernel.openReview(data.packet)
    self.postMessage({ revision: report.setup?.revision })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
