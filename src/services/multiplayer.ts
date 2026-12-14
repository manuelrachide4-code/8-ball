import type {
  ChatMessage,
  GameMode,
  OnlinePlayer,
  OnlineRoom,
  ShotInput,
} from '../game/types';

export interface MultiplayerEvents {
  onConnect?: (self: OnlinePlayer) => void;
  onDisconnect?: () => void;
  onLobbyState?: (data: { players: OnlinePlayer[]; rooms: OnlineRoom[] }) => void;
  onRoomJoined?: (room: OnlineRoom) => void;
  onRoomUpdated?: (room: OnlineRoom) => void;
  onRoomError?: (message: string) => void;
  onMatchmakingQueued?: (mode: GameMode) => void;
  onMatchStarted?: (room: OnlineRoom) => void;
  onChatMessage?: (msg: ChatMessage) => void;
  onRemoteShot?: (shot: ShotInput) => void;
  onRemoteBallPlaced?: (x: number, z: number) => void;
  onRemoteAim?: (angle: number) => void;
}

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners: MultiplayerEvents = {};
  private selfPlayer: OnlinePlayer | null = null;
  private reconnectTimer: number | null = null;
  private shouldStayConnected = false;

  public setListeners(events: MultiplayerEvents) {
    this.listeners = events;
  }

  public getSelf(): OnlinePlayer | null {
    return this.selfPlayer;
  }

  public isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  public connect(identity: { name: string; avatarId: string; elo: number }) {
    this.shouldStayConnected = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.send('player:identify', identity);
      }
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.send('player:identify', identity);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type: string; payload: any };
        switch (msg.type) {
          case 'session:welcome':
            this.selfPlayer = msg.payload.player;
            this.listeners.onConnect?.(msg.payload.player);
            break;
          case 'lobby:state':
            this.listeners.onLobbyState?.(msg.payload);
            break;
          case 'room:joined':
            this.listeners.onRoomJoined?.(msg.payload);
            break;
          case 'room:updated':
            this.listeners.onRoomUpdated?.(msg.payload);
            break;
          case 'room:error':
            this.listeners.onRoomError?.(msg.payload.message);
            break;
          case 'matchmaking:queued':
            this.listeners.onMatchmakingQueued?.(msg.payload.mode);
            break;
          case 'match:started':
            this.listeners.onMatchStarted?.(msg.payload);
            break;
          case 'chat:message':
            this.listeners.onChatMessage?.(msg.payload);
            break;
          case 'shot:remote':
            this.listeners.onRemoteShot?.(msg.payload.shot);
            break;
          case 'ball:remotePlaced':
            this.listeners.onRemoteBallPlaced?.(msg.payload.x, msg.payload.z);
            break;
          case 'aim:remote':
            this.listeners.onRemoteAim?.(msg.payload.angle);
            break;
        }
      } catch {
        // Ignore parse errors
      }
    };

    ws.onclose = () => {
      this.listeners.onDisconnect?.();
      if (this.shouldStayConnected) {
        this.reconnectTimer = window.setTimeout(() => {
          this.connect(identity);
        }, 2500);
      }
    };
  }

  public disconnect() {
    this.shouldStayConnected = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  private send(type: string, payload?: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  public createRoom(mode: GameMode) {
    this.send('room:create', { mode });
  }

  public joinRoom(code: string) {
    this.send('room:join', { code });
  }

  public leaveRoom() {
    this.send('room:leave');
  }

  public startRoomMatch() {
    this.send('room:start');
  }

  public joinMatchmaking(mode: GameMode) {
    this.send('matchmaking:join', { mode });
  }

  public leaveMatchmaking() {
    this.send('matchmaking:leave');
  }

  public sendChat(text: string) {
    this.send('chat:send', { text });
  }

  public sendShot(shot: ShotInput) {
    this.send('shot:execute', { shot });
  }

  public sendBallPlace(x: number, z: number) {
    this.send('ball:place', { x, z });
  }

  public sendAim(angle: number) {
    this.send('aim:sync', { angle });
  }
}

export const multiplayerClient = new MultiplayerClient();
