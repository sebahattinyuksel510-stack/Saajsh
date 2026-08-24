const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// ---- Basit veri modeli (bellek içi) ----
// channels: { id, name, type: 'text' | 'voice' }
const channels = [
  { id: 'genel', name: 'genel', type: 'text' },
  { id: 'sohbet', name: 'sohbet', type: 'text' },
  { id: 'ses-1', name: 'Sesli Kanal 1', type: 'voice' },
];

// messages: { [channelId]: [{ id, user, text, ts }] }
const messages = {};
channels.filter(c => c.type === 'text').forEach(c => (messages[c.id] = []));

// users: { [socketId]: { id, username, textChannel, voiceChannel } }
const users = {};

function voiceMembers(channelId) {
  return Object.values(users)
    .filter(u => u.voiceChannel === channelId)
    .map(u => ({ id: u.id, username: u.username }));
}

function broadcastUserList() {
  io.emit('user-list', Object.values(users).map(u => ({
    id: u.id, username: u.username, voiceChannel: u.voiceChannel
  })));
}

io.on('connection', (socket) => {
  // Kullanıcı katılıyor
  socket.on('join', (username) => {
    users[socket.id] = {
      id: socket.id,
      username: (username || 'Misafir').slice(0, 24),
      textChannel: 'genel',
      voiceChannel: null,
    };
    socket.join('text:genel');

    socket.emit('init', {
      channels,
      messages: messages['genel'],
      self: users[socket.id],
    });

    broadcastUserList();
    io.to('text:genel').emit('system-message', {
      channelId: 'genel',
      text: `${users[socket.id].username} katıldı.`,
      ts: Date.now(),
    });
  });

  // Metin kanalı değiştirme
  socket.on('switch-text-channel', (channelId) => {
    const u = users[socket.id];
    if (!u) return;
    socket.leave('text:' + u.textChannel);
    u.textChannel = channelId;
    socket.join('text:' + channelId);
    socket.emit('channel-history', {
      channelId,
      messages: messages[channelId] || [],
    });
  });

  // Mesaj gönderme
  socket.on('send-message', ({ channelId, text }) => {
    const u = users[socket.id];
    if (!u || !text || !text.trim()) return;
    if (!messages[channelId]) messages[channelId] = [];
    const msg = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      user: u.username,
      userId: u.id,
      text: text.slice(0, 2000),
      ts: Date.now(),
    };
    messages[channelId].push(msg);
    if (messages[channelId].length > 500) messages[channelId].shift();
    io.to('text:' + channelId).emit('new-message', { channelId, msg });
  });

  // ---- Sesli kanal + WebRTC sinyalleşme ----
  socket.on('join-voice', (channelId) => {
    const u = users[socket.id];
    if (!u) return;
    if (u.voiceChannel) {
      socket.leave('voice:' + u.voiceChannel);
      socket.to('voice:' + u.voiceChannel).emit('voice-peer-left', { id: socket.id });
    }
    u.voiceChannel = channelId;
    socket.join('voice:' + channelId);

    // Yeni katılana mevcut üyeleri bildir
    const existing = voiceMembers(channelId).filter(m => m.id !== socket.id);
    socket.emit('voice-existing-peers', existing);

    // Diğerlerine yeni katılanı bildir
    socket.to('voice:' + channelId).emit('voice-peer-joined', {
      id: socket.id, username: u.username,
    });

    broadcastUserList();
  });

  socket.on('leave-voice', () => {
    const u = users[socket.id];
    if (!u || !u.voiceChannel) return;
    socket.to('voice:' + u.voiceChannel).emit('voice-peer-left', { id: socket.id });
    socket.leave('voice:' + u.voiceChannel);
    u.voiceChannel = null;
    broadcastUserList();
  });

  // WebRTC signaling relay (mesh: her peer birbirine doğrudan bağlanır)
  socket.on('rtc-signal', ({ to, data }) => {
    io.to(to).emit('rtc-signal', { from: socket.id, data });
  });

  socket.on('screen-share-status', ({ sharing }) => {
    const u = users[socket.id];
    if (!u || !u.voiceChannel) return;
    socket.to('voice:' + u.voiceChannel).emit('screen-share-status', {
      id: socket.id, sharing,
    });
  });

  socket.on('disconnect', () => {
    const u = users[socket.id];
    if (!u) return;
    if (u.voiceChannel) {
      socket.to('voice:' + u.voiceChannel).emit('voice-peer-left', { id: socket.id });
    }
    io.to('text:' + u.textChannel).emit('system-message', {
      channelId: u.textChannel,
      text: `${u.username} ayrıldı.`,
      ts: Date.now(),
    });
    delete users[socket.id];
    broadcastUserList();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Sunucu ${PORT} portunda çalışıyor`);
});
