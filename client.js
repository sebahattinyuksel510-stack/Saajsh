const socket = io();

let me = null;
let currentTextChannel = 'genel';
let channels = [];
let onlineUsers = [];

// WebRTC durumu
let localStream = null;       // mikrofon
let screenStream = null;      // ekran paylaşımı
let inVoice = false;
let currentVoiceChannel = null;
let muted = false;
let sharingScreen = false;

// peerId -> RTCPeerConnection
const peers = {};
// peerId -> { audioEl, screenVideoEl }
const peerMedia = {};

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

// ---------- Giriş ----------
const loginScreen = document.getElementById('login-screen');
const appEl = document.getElementById('app');
const usernameInput = document.getElementById('username-input');

document.getElementById('join-btn').onclick = doJoin;
usernameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });

function doJoin() {
  const name = usernameInput.value.trim();
  if (!name) return;
  socket.emit('join', name);
}

socket.on('init', (data) => {
  me = data.self;
  channels = data.channels;
  loginScreen.classList.add('hidden');
  appEl.classList.remove('hidden');
  document.getElementById('my-username').textContent = me.username;
  renderChannels();
  renderMessages(data.messages);
});

// ---------- Kanal listesi ----------
function renderChannels() {
  const textWrap = document.getElementById('text-channels');
  const voiceWrap = document.getElementById('voice-channels');
  textWrap.innerHTML = '';
  voiceWrap.innerHTML = '';

  channels.filter(c => c.type === 'text').forEach(c => {
    const div = document.createElement('div');
    div.className = 'channel-item' + (c.id === currentTextChannel ? ' active' : '');
    div.textContent = '# ' + c.name;
    div.onclick = () => switchTextChannel(c.id);
    textWrap.appendChild(div);
  });

  channels.filter(c => c.type === 'voice').forEach(c => {
    const div = document.createElement('div');
    div.className = 'voice-item' + (c.id === currentVoiceChannel ? ' active' : '');
    div.textContent = '🔊 ' + c.name;
    div.onclick = () => joinVoiceChannel(c.id);
    voiceWrap.appendChild(div);
  });
}

function switchTextChannel(id) {
  currentTextChannel = id;
  document.getElementById('current-channel-name').textContent =
    channels.find(c => c.id === id)?.name || id;
  socket.emit('switch-text-channel', id);
  renderChannels();
}

socket.on('channel-history', ({ channelId, messages }) => {
  if (channelId === currentTextChannel) renderMessages(messages);
});

// ---------- Mesajlaşma ----------
const messagesEl = document.getElementById('messages');
const messageForm = document.getElementById('message-form');
const messageInput = document.getElementById('message-input');

messageForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = messageInput.value;
  if (!text.trim()) return;
  socket.emit('send-message', { channelId: currentTextChannel, text });
  messageInput.value = '';
});

function renderMessages(msgs) {
  messagesEl.innerHTML = '';
  msgs.forEach(addMessageEl);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addMessageEl(msg) {
  const div = document.createElement('div');
  div.className = 'message';
  const time = new Date(msg.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  div.innerHTML = `<span class="author">${escapeHtml(msg.user)}</span><span class="time">${time}</span><br><span class="text">${escapeHtml(msg.text)}</span>`;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addSystemMessageEl(text) {
  const div = document.createElement('div');
  div.className = 'system-message';
  div.textContent = text;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

socket.on('new-message', ({ channelId, msg }) => {
  if (channelId === currentTextChannel) addMessageEl(msg);
});

socket.on('system-message', ({ channelId, text }) => {
  if (channelId === currentTextChannel) addSystemMessageEl(text);
});

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// ---------- Kullanıcı listesi ----------
socket.on('user-list', (list) => {
  onlineUsers = list;
  renderMemberList();
});

function renderMemberList() {
  document.getElementById('online-count').textContent = onlineUsers.length;
  const wrap = document.getElementById('member-list');
  wrap.innerHTML = '';
  onlineUsers.forEach(u => {
    const div = document.createElement('div');
    div.className = 'member-item' + (u.voiceChannel ? ' in-voice' : '');
    div.innerHTML = `<span class="dot"></span> ${escapeHtml(u.username)}${u.voiceChannel ? ' 🔊' : ''}`;
    wrap.appendChild(div);
  });
}

// ---------- Sesli kanal (WebRTC mesh) ----------
const voicePanel = document.getElementById('voice-panel');
const muteBtn = document.getElementById('mute-btn');
const screenshareBtn = document.getElementById('screenshare-btn');
const leaveVoiceBtn = document.getElementById('leave-voice-btn');
const voiceMembersEl = document.getElementById('voice-members');

async function joinVoiceChannel(channelId) {
  if (currentVoiceChannel === channelId) return;
  if (inVoice) leaveVoiceChannel();

  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    alert('Mikrofon erişimi reddedildi. Sesli kanala sadece dinleyici olarak giremezsin, tarayıcı iznini kontrol et.');
    return;
  }

  currentVoiceChannel = channelId;
  inVoice = true;
  voicePanel.classList.remove('hidden');
  renderChannels();
  socket.emit('join-voice', channelId);
}

function leaveVoiceChannel() {
  if (!inVoice) return;
  socket.emit('leave-voice');
  Object.keys(peers).forEach(cleanupPeer);
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  if (screenStream) stopScreenShare();
  localStream = null;
  inVoice = false;
  currentVoiceChannel = null;
  voicePanel.classList.add('hidden');
  document.getElementById('screen-share-area').classList.add('hidden');
  renderChannels();
}

leaveVoiceBtn.onclick = leaveVoiceChannel;

muteBtn.onclick = () => {
  if (!localStream) return;
  muted = !muted;
  localStream.getAudioTracks().forEach(t => (t.enabled = !muted));
  muteBtn.classList.toggle('active-muted', muted);
  muteBtn.textContent = muted ? '🔇' : '🎤';
};

screenshareBtn.onclick = async () => {
  if (sharingScreen) {
    stopScreenShare();
    return;
  }
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  } catch (err) {
    return; // kullanıcı iptal etti
  }
  sharingScreen = true;
  screenshareBtn.classList.add('active-sharing');
  socket.emit('screen-share-status', { sharing: true });

  const track = screenStream.getVideoTracks()[0];
  track.onended = () => stopScreenShare();

  // Kendi ekranını da göster
  showLocalScreenPreview();

  // Mevcut tüm peer bağlantılarına ekran track'ini ekle
  Object.entries(peers).forEach(([peerId, pc]) => {
    track._sender = pc.addTrack(track, screenStream);
    renegotiate(peerId, pc);
  });
};

function stopScreenShare() {
  if (!screenStream) return;
  screenStream.getTracks().forEach(t => t.stop());
  Object.entries(peers).forEach(([peerId, pc]) => {
    pc.getSenders().forEach(s => {
      if (s.track && s.track.kind === 'video') {
        pc.removeTrack(s);
        renegotiate(peerId, pc);
      }
    });
  });
  screenStream = null;
  sharingScreen = false;
  screenshareBtn.classList.remove('active-sharing');
  socket.emit('screen-share-status', { sharing: false });
  removeScreenPreview('local');
}

function showLocalScreenPreview() {
  const area = document.getElementById('screen-share-area');
  area.classList.remove('hidden');
  let vid = document.getElementById('screen-local');
  if (!vid) {
    vid = document.createElement('video');
    vid.id = 'screen-local';
    vid.autoplay = true;
    vid.muted = true;
    area.appendChild(vid);
  }
  vid.srcObject = screenStream;
}

function removeScreenPreview(peerId) {
  const el = document.getElementById('screen-' + peerId);
  if (el) el.remove();
  const area = document.getElementById('screen-share-area');
  if (!area.querySelector('video')) area.classList.add('hidden');
}

async function renegotiate(peerId, pc) {
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit('rtc-signal', { to: peerId, data: { type: 'offer', sdp: pc.localDescription } });
}

// Sunucudan gelen sesli kanal olayları
socket.on('voice-existing-peers', (peersList) => {
  peersList.forEach(p => createPeerConnection(p.id, true));
  renderVoiceMembers();
});

socket.on('voice-peer-joined', ({ id, username }) => {
  createPeerConnection(id, false);
  renderVoiceMembers();
});

socket.on('voice-peer-left', ({ id }) => {
  cleanupPeer(id);
  renderVoiceMembers();
});

function renderVoiceMembers() {
  const members = onlineUsers.filter(u => u.voiceChannel === currentVoiceChannel);
  voiceMembersEl.innerHTML = members.map(m => `<div>🔊 ${escapeHtml(m.username)}</div>`).join('');
}

function createPeerConnection(peerId, isInitiator) {
  if (peers[peerId]) return peers[peerId];
  const pc = new RTCPeerConnection(ICE_SERVERS);
  peers[peerId] = pc;

  if (localStream) {
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  }
  if (screenStream) {
    pc.addTrack(screenStream.getVideoTracks()[0], screenStream);
  }

  pc.onicecandidate = (e) => {
    if (e.candidate) {
      socket.emit('rtc-signal', { to: peerId, data: { type: 'candidate', candidate: e.candidate } });
    }
  };

  pc.ontrack = (e) => {
    const stream = e.streams[0];
    if (e.track.kind === 'audio') {
      let audioEl = document.getElementById('audio-' + peerId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.id = 'audio-' + peerId;
        audioEl.autoplay = true;
        document.getElementById('remote-audio-container').appendChild(audioEl);
      }
      audioEl.srcObject = stream;
    } else if (e.track.kind === 'video') {
      const area = document.getElementById('screen-share-area');
      area.classList.remove('hidden');
      let vid = document.getElementById('screen-' + peerId);
      if (!vid) {
        vid = document.createElement('video');
        vid.id = 'screen-' + peerId;
        vid.autoplay = true;
        area.appendChild(vid);
      }
      vid.srcObject = stream;
      e.track.onended = () => removeScreenPreview(peerId);
    }
  };

  if (isInitiator) {
    pc.onnegotiationneeded = async () => {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('rtc-signal', { to: peerId, data: { type: 'offer', sdp: pc.localDescription } });
    };
  }

  return pc;
}

socket.on('rtc-signal', async ({ from, data }) => {
  let pc = peers[from];
  if (!pc) pc = createPeerConnection(from, false);

  if (data.type === 'offer') {
    await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('rtc-signal', { to: from, data: { type: 'answer', sdp: pc.localDescription } });
  } else if (data.type === 'answer') {
    await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
  } else if (data.type === 'candidate') {
    try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch (e) {}
  }
});

socket.on('screen-share-status', ({ id, sharing }) => {
  if (!sharing) removeScreenPreview(id);
});

function cleanupPeer(peerId) {
  const pc = peers[peerId];
  if (pc) { pc.close(); delete peers[peerId]; }
  const audioEl = document.getElementById('audio-' + peerId);
  if (audioEl) audioEl.remove();
  removeScreenPreview(peerId);
}
