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
app.use(cors());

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
app.use("/api/messages/", routes.messages);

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

  socket.on("isOnline", () => {
    io.emit("isOnline");
  });

  socket.on("active", (user) => {
    io.emit("active", user); //if user asks tell im active
  });

  socket.on(`isUserOnline`, (id) => {
    io.emit(`confirmOnline_${id}`);
  });

  socket.on(`confirmOnline_${user.id}`, () => {
    io.emit(`active_${user.id}`);
  });

  socket.on("disconnect", () => {
    io.emit(`offline_${user.id}`, () => {
      console.log(user.username);
      console.log("User disconnected");
    });

    io.emit("offline", user);
  });

  socket.on("joinPriv", (chatId) => {
    if (hasAccessPriv(chatId, socket.request.user.id)) {
      socket.join(chatId);
    }
  });

  socket.on("chat", async (chatId, fromUser, toUser, message) => {
    if (hasAccessPriv(chatId, socket.request.user.id)) {
      const newMessage = await prisma.message.create({
        data: {
          content: message,
          authorId: fromUser.id,
          recipientId: toUser.id,
        },
      });

      socket.join(chatId);

      const sockets = await io.in(chatId).fetchSockets();

      if (sockets.length == 1) {
        for (const socket of sockets) {
          if (socket.request.user.id == toUser.id) {
            socket.join(chatId);
          }
        }
      }

      io.to(chatId).emit("chat", chatId, fromUser, toUser, newMessage);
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
  const message = err.statusCode ? err.message : "Internal server error";
  const name = err.statusCode ? err.name : "Internal Server error";
  console.log(err);
  res.status(statusCode).json({ error: message, name });
});

// === Init app ===

const port = process.env.PORT;
server.listen(port, () => {
  console.log(`Server is listening at http://localhost:${port} `);
});
