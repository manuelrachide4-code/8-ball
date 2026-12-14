import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ChatMessage,
  GameMode,
  LeaderboardEntry,
  OnlinePlayer,
  OnlineRoom,
  ShotInput,
} from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface ConnectedClient {
  ws: WebSocket;
  player: OnlinePlayer;
  roomCode: string | null;
}

const clients = new Map<string, ConnectedClient>();
const rooms = new Map<string, OnlineRoom>();
const matchmakingQueue = new Map<GameMode, string[]>(); // mode -> playerIds

// Seeded global leaderboard (updates dynamically as online & local matches finish)
const leaderboard: LeaderboardEntry[] = [
  { id: 'pro_1', name: 'Viktor Kael', avatarId: 'avatar_crown', elo: 1685, wins: 84, losses: 19, winRate: 82 },
  { id: 'pro_2', name: 'Elena Vance', avatarId: 'avatar_duchess', elo: 1590, wins: 61, losses: 22, winRate: 73 },
  { id: 'pro_3', name: 'Marcus Thorne', avatarId: 'avatar_shark', elo: 1475, wins: 49, losses: 24, winRate: 67 },
  { id: 'pro_4', name: 'Sofia Chen', avatarId: 'avatar_ace', elo: 1390, wins: 38, losses: 21, winRate: 64 },
  { id: 'pro_5', name: 'Leo Mercer', avatarId: 'avatar_shark', elo: 1280, wins: 29, losses: 23, winRate: 56 },
];

const globalMatches: Array<{
  id: string;
  mode: GameMode;
  winner: string;
  loser: string;
  summary: string;
  timestamp: number;
}> = [
  {
    id: 'm_101',
    mode: '8ball',
    winner: 'Viktor Kael',
    loser: 'Marcus Thorne',
    summary: 'Break & Run 8-Ball',
    timestamp: Date.now() - 1000 * 60 * 18,
  },
  {
    id: 'm_102',
    mode: '9ball',
    winner: 'Elena Vance',
    loser: 'Sofia Chen',
    summary: '9-Ball Golden Break',
    timestamp: Date.now() - 1000 * 60 * 44,
  },
];

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sendTo(ws: WebSocket, type: string, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function broadcastLobby() {
  const players = Array.from(clients.values()).map((c) => c.player);
  const publicRooms = Array.from(rooms.values()).filter((r) => r.status === 'waiting');
  for (const c of clients.values()) {
    sendTo(c.ws, 'lobby:state', { players, rooms: publicRooms });
  }
}

function broadcastRoom(room: OnlineRoom, type: string, payload: unknown) {
  for (const p of room.players) {
    const client = clients.get(p.id);
    if (client) sendTo(client.ws, type, payload);
  }
}

function leaveCurrentRoom(playerId: string) {
  const client = clients.get(playerId);
  if (!client || !client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  client.player.status = 'idle';
  if (!room) return;

  room.players = room.players.filter((p) => p.id !== playerId);
  if (room.players.length === 0) {
    rooms.delete(room.code);
  } else {
    if (room.hostId === playerId) {
      room.hostId = room.players[0].id;
      room.hostName = room.players[0].name;
    }
    const sysMsg: ChatMessage = {
      id: `sys_${Date.now()}`,
      senderId: 'system',
      senderName: 'System',
      text: `${client.player.name} left the table.`,
      timestamp: Date.now(),
      system: true,
    };
    room.messages.push(sysMsg);
    broadcastRoom(room, 'room:updated', room);
  }
  broadcastLobby();
}

function upsertLeaderboard(player: { id: string; name: string; avatarId: string; elo: number }, won: boolean) {
  const existing = leaderboard.find((e) => e.id === player.id || e.name === player.name);
  if (existing) {
    existing.elo = player.elo;
    existing.avatarId = player.avatarId;
    if (won) existing.wins += 1;
    else existing.losses += 1;
    const total = existing.wins + existing.losses;
    existing.winRate = total > 0 ? Math.round((existing.wins / total) * 100) : 0;
  } else {
    leaderboard.push({
      id: player.id,
      name: player.name,
      avatarId: player.avatarId,
      elo: player.elo,
      wins: won ? 1 : 0,
      losses: won ? 0 : 1,
      winRate: won ? 100 : 0,
    });
  }
  leaderboard.sort((a, b) => b.elo - a.elo);
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlinePlayers: clients.size, activeRooms: rooms.size });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ leaderboard: leaderboard.slice(0, 25) });
  });

  app.get('/api/matches', (_req, res) => {
    res.json({ matches: globalMatches.slice(0, 20) });
  });

  app.post('/api/matches/report', (req, res) => {
    const { mode, winnerName, loserName, winnerId, winnerAvatar, winnerElo, won, summary } = req.body ?? {};
    if (!winnerName || !loserName) {
      res.status(400).json({ error: 'Missing match fields' });
      return;
    }
    globalMatches.unshift({
      id: `m_${Date.now()}`,
      mode: mode || '8ball',
      winner: winnerName,
      loser: loserName,
      summary: summary || 'Match Complete',
      timestamp: Date.now(),
    });
    if (globalMatches.length > 50) globalMatches.pop();

    if (winnerId) {
      upsertLeaderboard(
        { id: winnerId, name: won ? winnerName : loserName, avatarId: winnerAvatar || 'avatar_ace', elo: winnerElo || 1200 },
        Boolean(won),
      );
    }
    res.json({ ok: true, leaderboard: leaderboard.slice(0, 25) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = `usr_${Math.random().toString(36).slice(2, 9)}`;
    const client: ConnectedClient = {
      ws,
      player: {
        id: playerId,
        name: `Player_${playerId.slice(-4).toUpperCase()}`,
        avatarId: 'avatar_ace',
        elo: 1200,
        status: 'idle',
      },
      roomCode: null,
    };
    clients.set(playerId, client);
    sendTo(ws, 'session:welcome', { player: client.player });
    broadcastLobby();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type: string; payload?: Record<string, unknown> };
        const p = msg.payload ?? {};

        switch (msg.type) {
          case 'player:identify': {
            if (typeof p.name === 'string' && p.name.trim()) {
              client.player.name = p.name.trim().slice(0, 24);
            }
            if (typeof p.avatarId === 'string') client.player.avatarId = p.avatarId;
            if (typeof p.elo === 'number') client.player.elo = p.elo;
            sendTo(ws, 'session:welcome', { player: client.player });
            broadcastLobby();
            break;
          }

          case 'room:create': {
            leaveCurrentRoom(playerId);
            const mode = (p.mode as GameMode) || '8ball';
            const code = generateRoomCode();
            const room: OnlineRoom = {
              code,
              mode,
              hostId: playerId,
              hostName: client.player.name,
              players: [{ ...client.player, status: 'in_room' }],
              status: 'waiting',
              messages: [
                {
                  id: `sys_${Date.now()}`,
                  senderId: 'system',
                  senderName: 'System',
                  text: `Private room ${code} created. Share the code to invite a challenger!`,
                  timestamp: Date.now(),
                  system: true,
                },
              ],
            };
            rooms.set(code, room);
            client.roomCode = code;
            client.player.status = 'in_room';
            sendTo(ws, 'room:joined', room);
            broadcastLobby();
            break;
          }

          case 'room:join': {
            const code = String(p.code || '').trim().toUpperCase();
            const room = rooms.get(code);
            if (!room) {
              sendTo(ws, 'room:error', { message: `Room "${code}" not found.` });
              return;
            }
            if (room.players.length >= 2) {
              sendTo(ws, 'room:error', { message: 'Room is already full.' });
              return;
            }
            leaveCurrentRoom(playerId);
            client.roomCode = code;
            client.player.status = 'in_room';
            room.players.push({ ...client.player, status: 'in_room' });
            room.messages.push({
              id: `sys_${Date.now()}`,
              senderId: 'system',
              senderName: 'System',
              text: `${client.player.name} joined the table!`,
              timestamp: Date.now(),
              system: true,
            });
            broadcastRoom(room, 'room:joined', room);
            broadcastLobby();
            break;
          }

          case 'room:leave': {
            leaveCurrentRoom(playerId);
            break;
          }

          case 'matchmaking:join': {
            const mode = (p.mode as GameMode) || '8ball';
            // Remove from any queues first
            for (const q of matchmakingQueue.values()) {
              const idx = q.indexOf(playerId);
              if (idx >= 0) q.splice(idx, 1);
            }
            const queue = matchmakingQueue.get(mode) ?? [];
            const opponentId = queue.find((id) => id !== playerId && clients.has(id));
            if (opponentId) {
              const idx = queue.indexOf(opponentId);
              if (idx >= 0) queue.splice(idx, 1);
              const opp = clients.get(opponentId)!;
              leaveCurrentRoom(playerId);
              leaveCurrentRoom(opponentId);

              const code = generateRoomCode();
              const room: OnlineRoom = {
                code,
                mode,
                hostId: opp.player.id,
                hostName: opp.player.name,
                players: [
                  { ...opp.player, status: 'in_match' },
                  { ...client.player, status: 'in_match' },
                ],
                status: 'playing',
                messages: [
                  {
                    id: `sys_${Date.now()}`,
                    senderId: 'system',
                    senderName: 'System',
                    text: `Matchmaking paired ${opp.player.name} vs ${client.player.name}!`,
                    timestamp: Date.now(),
                    system: true,
                  },
                ],
              };
              rooms.set(code, room);
              opp.roomCode = code;
              opp.player.status = 'in_match';
              client.roomCode = code;
              client.player.status = 'in_match';
              broadcastRoom(room, 'match:started', room);
              broadcastLobby();
            } else {
              queue.push(playerId);
              matchmakingQueue.set(mode, queue);
              sendTo(ws, 'matchmaking:queued', { mode });
            }
            break;
          }

          case 'matchmaking:leave': {
            for (const q of matchmakingQueue.values()) {
              const idx = q.indexOf(playerId);
              if (idx >= 0) q.splice(idx, 1);
            }
            break;
          }

          case 'room:start': {
            if (!client.roomCode) return;
            const room = rooms.get(client.roomCode);
            if (!room || room.hostId !== playerId || room.players.length < 2) return;
            room.status = 'playing';
            for (const rp of room.players) {
              const c = clients.get(rp.id);
              if (c) c.player.status = 'in_match';
            }
            broadcastRoom(room, 'match:started', room);
            broadcastLobby();
            break;
          }

          case 'chat:send': {
            if (!client.roomCode) return;
            const room = rooms.get(client.roomCode);
            if (!room) return;
            const text = String(p.text || '').trim().slice(0, 240);
            if (!text) return;
            const chatMsg: ChatMessage = {
              id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              senderId: playerId,
              senderName: client.player.name,
              text,
              timestamp: Date.now(),
            };
            room.messages.push(chatMsg);
            if (room.messages.length > 60) room.messages.shift();
            broadcastRoom(room, 'chat:message', chatMsg);
            break;
          }

          case 'shot:execute': {
            if (!client.roomCode) return;
            const room = rooms.get(client.roomCode);
            if (!room) return;
            const shot = p.shot as ShotInput;
            for (const rp of room.players) {
              if (rp.id !== playerId) {
                const target = clients.get(rp.id);
                if (target) sendTo(target.ws, 'shot:remote', { shot, senderId: playerId });
              }
            }
            break;
          }

          case 'ball:place': {
            if (!client.roomCode) return;
            const room = rooms.get(client.roomCode);
            if (!room) return;
            for (const rp of room.players) {
              if (rp.id !== playerId) {
                const target = clients.get(rp.id);
                if (target) sendTo(target.ws, 'ball:remotePlaced', { x: p.x, z: p.z });
              }
            }
            break;
          }

          case 'aim:sync': {
            if (!client.roomCode) return;
            const room = rooms.get(client.roomCode);
            if (!room) return;
            for (const rp of room.players) {
              if (rp.id !== playerId) {
                const target = clients.get(rp.id);
                if (target) sendTo(target.ws, 'aim:remote', { angle: p.angle });
              }
            }
            break;
          }
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      for (const q of matchmakingQueue.values()) {
        const idx = q.indexOf(playerId);
        if (idx >= 0) q.splice(idx, 1);
      }
      leaveCurrentRoom(playerId);
      clients.delete(playerId);
      broadcastLobby();
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Real Pool 3D server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
