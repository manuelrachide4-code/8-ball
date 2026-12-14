import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Copy,
  Globe,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  GameMode,
  LeaderboardEntry,
  OnlinePlayer,
  OnlineRoom,
  PlayerProfile,
} from '../game/types';
import { multiplayerClient } from '../services/multiplayer';
import { fetchLeaderboard } from '../services/storage';
import { AvatarBadge } from './TitleEmblem';

interface OnlineLobbyProps {
  profile: PlayerProfile;
  onClose: () => void;
  onMatchStarted: (room: OnlineRoom, selfId: string) => void;
}

export const OnlineLobby: React.FC<OnlineLobbyProps> = ({
  profile,
  onClose,
  onMatchStarted,
}) => {
  const [connected, setConnected] = useState(multiplayerClient.isConnected());
  const [selfPlayer, setSelfPlayer] = useState<OnlinePlayer | null>(multiplayerClient.getSelf());
  const [players, setPlayers] = useState<OnlinePlayer[]>([]);
  const [publicRooms, setPublicRooms] = useState<OnlineRoom[]>([]);
  const [activeRoom, setActiveRoom] = useState<OnlineRoom | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [selectedMode, setSelectedMode] = useState<GameMode>('8ball');
  const [chatInput, setChatInput] = useState('');
  const [queuedMode, setQueuedMode] = useState<GameMode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [tab, setTab] = useState<'rooms' | 'ranking'>('rooms');

  useEffect(() => {
    fetchLeaderboard().then(setLeaderboard);

    multiplayerClient.setListeners({
      onConnect: (self) => {
        setConnected(true);
        setSelfPlayer(self);
      },
      onDisconnect: () => {
        setConnected(false);
      },
      onLobbyState: (data) => {
        setPlayers(data.players);
        setPublicRooms(data.rooms);
      },
      onRoomJoined: (room) => {
        setErrorMsg(null);
        setQueuedMode(null);
        setActiveRoom(room);
      },
      onRoomUpdated: (room) => {
        setActiveRoom(room);
      },
      onRoomError: (msg) => {
        setErrorMsg(msg);
      },
      onMatchmakingQueued: (mode) => {
        setQueuedMode(mode);
      },
      onMatchStarted: (room) => {
        const selfId = multiplayerClient.getSelf()?.id ?? '';
        onMatchStarted(room, selfId);
      },
      onChatMessage: (msg: ChatMessage) => {
        setActiveRoom((prev) =>
          prev ? { ...prev, messages: [...prev.messages, msg] } : null,
        );
      },
    });

    multiplayerClient.connect({
      name: profile.name,
      avatarId: profile.equipped.avatar,
      elo: profile.elo,
    });
  }, [profile, onMatchStarted]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    multiplayerClient.sendChat(chatInput.trim());
    setChatInput('');
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#11151b] border border-emerald-500/35 shadow-2xl overflow-hidden text-stone-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-[#0d1015]">
          <div className="flex items-center gap-3">
            <Globe className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-lg font-black tracking-wide">ONLINE MULTIPLAYER</h2>
              <p className="text-xs text-stone-400 tabular-nums">
                {connected ? `${players.length} Players Online` : 'Connecting to Real-Time Server...'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('rooms')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider ${
                tab === 'rooms' ? 'bg-emerald-600 text-white' : 'bg-stone-800 text-stone-300'
              }`}
            >
              Lobby & Rooms
            </button>
            <button
              type="button"
              onClick={() => setTab('ranking')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider ${
                tab === 'ranking' ? 'bg-amber-500 text-stone-950' : 'bg-stone-800 text-stone-300'
              }`}
            >
              Ranking
            </button>
            <button
              type="button"
              onClick={() => {
                multiplayerClient.leaveRoom();
                multiplayerClient.leaveMatchmaking();
                onClose();
              }}
              aria-label="Close Online Lobby"
              className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="px-6 py-2.5 bg-red-950/90 border-b border-red-500/40 text-xs font-semibold text-red-200">
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'ranking' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-400 mb-2">
                <Trophy className="w-4 h-4" />
                GLOBAL CHAMPIONSHIP RANKING
              </div>
              <div className="divide-y divide-stone-800 rounded-xl border border-stone-800 bg-[#151a22]">
                {leaderboard.map((entry, idx) => (
                  <div key={entry.id} className="flex items-center justify-between px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="w-6 text-center font-black text-amber-400 tabular-nums">
                        #{idx + 1}
                      </span>
                      <AvatarBadge avatarId={entry.avatarId} size={32} />
                      <div>
                        <div className="text-sm font-bold">{entry.name}</div>
                        <div className="text-xs text-stone-400 tabular-nums">
                          {entry.wins}W - {entry.losses}L ({entry.winRate}%)
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-black text-emerald-400 tabular-nums">
                      {entry.elo} ELO
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : activeRoom ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Room Info */}
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#161b24] border border-stone-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-widest text-stone-400">
                      Private Table · {activeRoom.mode.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(activeRoom.code)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-xs font-bold text-amber-300"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {activeRoom.code}
                    </button>
                  </div>

                  <div className="space-y-2">
                    {activeRoom.players.map((p, idx) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-[#10141b] border border-stone-800"
                      >
                        <div className="flex items-center gap-2.5">
                          <AvatarBadge avatarId={p.avatarId} size={30} />
                          <div>
                            <div className="text-sm font-bold">
                              {p.name} {p.id === activeRoom.hostId ? '(Host)' : ''}
                            </div>
                            <div className="text-xs text-stone-400 tabular-nums">ELO {p.elo}</div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-emerald-400">
                          P{idx + 1} Ready
                        </span>
                      </div>
                    ))}
                    {activeRoom.players.length < 2 && (
                      <div className="p-3 rounded-lg border border-dashed border-stone-700 text-center text-xs text-stone-400">
                        Waiting for challenger to enter code <strong className="text-amber-300">{activeRoom.code}</strong>...
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 pt-2">
                    {activeRoom.hostId === selfPlayer?.id && (
                      <button
                        type="button"
                        disabled={activeRoom.players.length < 2}
                        onClick={() => multiplayerClient.startRoomMatch()}
                        className={`flex-1 py-2.5 rounded-lg text-xs font-black uppercase tracking-wider ${
                          activeRoom.players.length >= 2
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
                            : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                        }`}
                      >
                        Start Online Match
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        multiplayerClient.leaveRoom();
                        setActiveRoom(null);
                      }}
                      className="px-4 py-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold uppercase"
                    >
                      Leave
                    </button>
                  </div>
                </div>
              </div>

              {/* Room Chat */}
              <div className="flex flex-col h-72 rounded-xl bg-[#161b24] border border-stone-700 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-stone-800 text-xs font-bold uppercase tracking-wider flex items-center gap-2 text-stone-300">
                  <MessageSquare className="w-4 h-4 text-sky-400" />
                  Table Chat
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                  {activeRoom.messages.map((m) => (
                    <div key={m.id} className={m.system ? 'text-amber-300/90 italic' : 'text-stone-200'}>
                      {!m.system && <strong className="text-emerald-400 mr-1.5">{m.senderName}:</strong>}
                      {m.text}
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="p-2 border-t border-stone-800 flex gap-2">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send message..."
                    aria-label="Room chat message"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0e1218] border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-400"
                  />
                  <button
                    type="submit"
                    aria-label="Send chat message"
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Left: Matchmaking & Room Creation */}
              <div className="md:col-span-2 space-y-5">
                <div className="p-4 rounded-xl bg-[#161b24] border border-stone-800 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-widest text-stone-400">
                    Select Discipline
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['8ball', '9ball', 'snooker'] as GameMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedMode(m)}
                        className={`py-2 rounded-lg text-xs font-bold uppercase border ${
                          selectedMode === m
                            ? 'bg-emerald-600 border-emerald-400 text-white'
                            : 'bg-[#10141b] border-stone-700 text-stone-300'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (queuedMode) {
                          multiplayerClient.leaveMatchmaking();
                          setQueuedMode(null);
                        } else {
                          multiplayerClient.joinMatchmaking(selectedMode);
                        }
                      }}
                      className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider ${
                        queuedMode
                          ? 'bg-amber-500 text-stone-950'
                          : 'bg-emerald-500 hover:bg-emerald-400 text-stone-950'
                      }`}
                    >
                      <Search className="w-4 h-4" />
                      {queuedMode ? `Searching ${queuedMode}... (Cancel)` : 'Quick Matchmaking'}
                    </button>

                    <button
                      type="button"
                      onClick={() => multiplayerClient.createRoom(selectedMode)}
                      className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-stone-950 text-xs font-black uppercase tracking-wider"
                    >
                      <Plus className="w-4 h-4" />
                      Create Private Room
                    </button>
                  </div>
                </div>

                {/* Join by Code */}
                <div className="p-4 rounded-xl bg-[#161b24] border border-stone-800 flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter 6-char invite code (e.g. X7K9P2)"
                    aria-label="Room invite code"
                    maxLength={6}
                    className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#0e1218] border border-stone-700 text-sm font-mono uppercase text-stone-100 focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => joinCode.trim() && multiplayerClient.joinRoom(joinCode)}
                    className="px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-black uppercase tracking-wider"
                  >
                    Join Room
                  </button>
                </div>

                {/* Open Rooms List */}
                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-widest text-stone-400">
                    Open Tables ({publicRooms.length})
                  </div>
                  {publicRooms.length === 0 ? (
                    <div className="p-4 rounded-xl border border-dashed border-stone-800 text-xs text-stone-400 text-center">
                      No open tables waiting right now. Create a private room or start matchmaking!
                    </div>
                  ) : (
                    publicRooms.map((r) => (
                      <div
                        key={r.code}
                        className="flex items-center justify-between p-3 rounded-xl bg-[#161b24] border border-stone-800"
                      >
                        <div>
                          <div className="text-sm font-bold">{r.hostName}&apos;s Table</div>
                          <div className="text-xs text-stone-400 uppercase">
                            {r.mode} · Code {r.code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => multiplayerClient.joinRoom(r.code)}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold uppercase"
                        >
                          Join
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Right: Online Players List */}
              <div className="p-4 rounded-xl bg-[#161b24] border border-stone-800 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-400">
                  <Users className="w-4 h-4 text-emerald-400" />
                  Online Players ({players.length})
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-[#10141b] border border-stone-800/80"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarBadge avatarId={p.avatarId} size={28} />
                        <div className="truncate">
                          <div className="text-xs font-bold truncate">
                            {p.name} {p.id === selfPlayer?.id ? '(You)' : ''}
                          </div>
                          <div className="text-[11px] text-stone-400 tabular-nums">ELO {p.elo}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold uppercase text-emerald-400 shrink-0">
                        {p.status.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
