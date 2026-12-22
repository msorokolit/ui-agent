import { runAgent } from './agent.js'
import { createApp } from './http.js'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)
createApp({ run: runAgent }).listen(port, host, () => {
  console.log(`A2UI Canvas — http://${host}:${port}`)
})
