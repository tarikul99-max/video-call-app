const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);

// Railway/Render compatible settings
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  },
  transports: ['websocket', 'polling']
});

// Static files
app.use(express.static(path.join(__dirname, 'public')));

// CORS headers
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  next();
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Health check for hosting platforms
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'Video Call Server is running' });
});

// Video call logic with user limits
const rooms = new Map();
const MAX_USERS_PER_ROOM = 10; // Maximum 10 users per room

io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join-room', (roomId, userId) => {
    console.log(`User ${userId} joining room ${roomId}`);
    
    // Check room capacity
    const roomUsers = rooms.get(roomId);
    if (roomUsers && roomUsers.size >= MAX_USERS_PER_ROOM) {
      socket.emit('room-full', 'Room is full! Maximum 10 users allowed.');
      return;
    }
    
    socket.join(roomId);
    
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }
    rooms.get(roomId).add(userId);
    
    // Notify others
    socket.to(roomId).emit('user-connected', userId);
    
    // Send updated user list to all in room
    const usersInRoom = Array.from(rooms.get(roomId));
    io.to(roomId).emit('users-in-room', usersInRoom);
    
    // Send room info
    io.to(roomId).emit('room-info', {
      totalUsers: usersInRoom.length,
      maxUsers: MAX_USERS_PER_ROOM
    });
  });

  socket.on('offer', (data) => {
    socket.to(data.roomId).emit('offer', {
      offer: data.offer,
      from: data.from
    });
  });

  socket.on('answer', (data) => {
    socket.to(data.roomId).emit('answer', {
      answer: data.answer,
      from: data.from
    });
  });

  socket.on('ice-candidate', (data) => {
    socket.to(data.roomId).emit('ice-candidate', {
      candidate: data.candidate,
      from: data.from
    });
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    
    rooms.forEach((users, roomId) => {
      if (users.has(socket.id)) {
        users.delete(socket.id);
        socket.to(roomId).emit('user-disconnected', socket.id);
        
        // Update user list
        const updatedUsers = Array.from(users);
        io.to(roomId).emit('users-in-room', updatedUsers);
        io.to(roomId).emit('room-info', {
          totalUsers: updatedUsers.length,
          maxUsers: MAX_USERS_PER_ROOM
        });
        
        if (users.size === 0) {
          rooms.delete(roomId);
        }
      }
    });
  });

  socket.on('send-message', (data) => {
    socket.to(data.roomId).emit('receive-message', {
      message: data.message,
      from: data.from,
      timestamp: new Date().toLocaleTimeString()
    });
  });
});

// Railway/Render port configuration
const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Video Call Server running on port ${PORT}`);
  console.log(`🌍 Access URL: https://your-app.onrender.com`);
  console.log(`👥 Max users per room: ${MAX_USERS_PER_ROOM}`);
});
