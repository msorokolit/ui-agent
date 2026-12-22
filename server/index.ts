import { createApp } from './http.js'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)

// Let the canvas and connection checks start while Deep Agents loads.
const agent = import('./agent.js')
createApp({
  run: async (messages, config, emit, signal) => {
    const { runAgent } = await agent
    signal.throwIfAborted()
    return runAgent(messages, config, emit, signal)
  },
}).listen(port, host, () => {
  console.log(`A2UI Canvas — http://${host}:${port}`)
})
