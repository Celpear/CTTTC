import { WebSocketServer } from 'ws'
import { createServer } from 'node:http'

const PORT = Number(process.env.WS_PORT || 8787)

const server = createServer((_req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('CTTTC audio relay (WebSocket) — telephone line sim\n')
})

const wss = new WebSocketServer({ server })

/** @type {Set<import('ws').WebSocket>} */
const clients = new Set()

wss.on('connection', (socket, req) => {
  clients.add(socket)
  const ip = req.socket.remoteAddress
  console.log(`[ws] + client ${ip} (n=${clients.size})`)

  socket.on('message', (data, isBinary) => {
    // Relay audio/control to everyone else
    for (const peer of clients) {
      if (peer !== socket && peer.readyState === peer.OPEN) {
        peer.send(data, { binary: isBinary })
      }
    }
  })

  socket.on('close', () => {
    clients.delete(socket)
    console.log(`[ws] - client (n=${clients.size})`)
  })

  socket.on('error', (err) => {
    console.warn('[ws] error', err.message)
  })
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[ws] relay on ws://0.0.0.0:${PORT}`)
})
