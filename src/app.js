import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import path from "node:path";
import fs from "node:fs";
import passport from "passport";
import { Strategy as JwtStrategy, ExtractJwt } from "passport-jwt";
import { Server } from "socket.io";
import { createServer } from "node:http";
import errors from "./errors/index.js";
import routes from "./routes/index.js";
import prisma from "./lib/prisma.js";
import { hasAccessPriv } from "./lib/accessPrivRoom.js";
import getChatRoom from "./lib/getChatRoom.js";

const app = express();
const server = createServer(app);
const io = new Server({
  cors: {
    origin: [process.env["ORIGIN"]],
  },
});
io.listen(server);

// === logging ===
app.use(morgan("combined"));

// === cors ===
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", process.env["ORIGIN"]);
  res.header("Access-Control-Allow-Credentials", "true");
  res.header("Access-Control-Request-Headers", "Content-Type");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  res.header("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  next();
});

// === Body parsing ===

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// === Authentication ===
const pathToKey = path.join(import.meta.dirname, "..", "id_rsa_pub.pem");
const PUB_KEY = fs.readFileSync(pathToKey, "utf8");

const opts = {};
opts.jwtFromRequest = ExtractJwt.fromAuthHeaderAsBearerToken();
opts.secretOrKey = PUB_KEY;
opts.algorithms = ["RS256"];

passport.use(
  new JwtStrategy(opts, async function (payload, done) {
    try {
      const id = payload.sub;
      const user = await prisma.user.findFirst({ where: { id } });
      if (user) {
        return done(null, user);
      } else {
        return done(null, false);
      }
    } catch (err) {
      done(err, null);
    }
  }),
);
// === Routes ===
app.use("/api/users", routes.users);
app.use("/api/messages", routes.messages);

// === socket.io ====

io.engine.use((req, res, next) => {
  const isHandshake = req._query.sid === undefined;
  if (isHandshake) {
    passport.authenticate("jwt", { session: false })(req, res, next);
  } else {
    next();
  }
});

io.on("connection", (socket) => {
  let { id, username, name, lastName, profilePicUrl } = socket.request.user;
  let user = { id, username, name, lastName, profilePicUrl };

  io.emit("askOnline"); // ask users already online to confirm

  io.emit(`online_${user.id}`, user.id);

  socket.on("confirmOnline", (user) => {
    if (socket.request.user.id == user.id) {
      console.log("confirmOnline", user.username);

      io.emit("online", user); //confirm users who askedOnline this user is online
    }
  });

  socket.on("joinPriv", (chatId) => {
    console.log("joinPriv", chatId);

    if (hasAccessPriv(chatId, socket.request.user.id).allowed) {
      socket.join(chatId);
    }
  });

  socket.on("askUserOnline", (id) => {
    console.log("askUserOnline ", id);
    io.emit(`askOnline_${id}`);
  });

  socket.on(`online_${user.id}`, () => {
    //if asked about this user particularly confirm online
    console.log("online particular", user.username);
    io.emit(`online_${user.id}`);
  });

  socket.on("disconnect", () => {
    console.log("Disconnecting", user.username);

    socket.broadcast.emit(`offline_${user.id}`);
    socket.broadcast.emit("offline", user);
  });

  socket.on("chat", async (chatId, fromUser, toUser, message, kind) => {
    if (hasAccessPriv(chatId, socket.request.user.id).allowed) {
      socket.join(chatId);

      const sockets = await io.in(chatId).fetchSockets();

      if (sockets.length == 1) {
        const allSockets = await io.fetchSockets();
        for (const socket of allSockets) {
          if (socket.request.user.id == toUser.id) {
            socket.join(chatId);
          }
        }
      }
      if (kind == "TEXT") {
        const newMessage = await prisma.message.create({
          data: {
            content: message,
            authorId: fromUser.id,
            recipientId: toUser.id,
          },
        });
        io.to(chatId).emit("chat", chatId, fromUser, toUser, newMessage);
      } else if (kind == "IMAGE") {
        io.to(chatId).emit("chat", chatId, fromUser, toUser, message);
      }
    }
  });
});

// === 404 ===
app.use((req, res) => {
  throw new errors.NotFoundError("Not found");
});

// === err middleware ===
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  const message = err.statusCode ? err.message : "Internal Server error";
  const name = err.statusCode ? err.name : "Internal Server error";
  console.log(err);
  res.status(statusCode).json({ error: message, name });
});

// === Init app ===

const port = process.env.PORT;
server.listen(port, () => {
  console.log(`Server is listening at http://localhost:${port} `);
});
