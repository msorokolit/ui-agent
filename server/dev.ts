import { createServer } from 'node:http'
import { createServer as createVite } from 'vite'
import { createApp } from './http.js'
import { runAgent } from './agent.js'

const app = createApp({ run: runAgent, serveDist: false })
const server = createServer(app)
const vite = await createVite({ server: { middlewareMode: true, hmr: { server } } })
app.use(vite.middlewares)
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)
server.listen(port, host, () => console.log(`A2UI Canvas — http://${host}:${port}`))
