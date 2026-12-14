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
import getChatRoom from "./lib/getChatRoom.js";
import { useEffect } from "react";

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
  let { username, name, lastName, profilePicUrl } = socket.request.user;
  let user = { username, name, lastName, profilePicUrl };

  io.emit("online"); //ask to all connected sockets who is online
  io.emit("active", user); //tell all sockets im online
  socket.on("active", (user) => {
    io.emit("active", user); //if user asks tell im active
  });

  io.emit(`active_${user.username}`);

  socket.on(`isOnline`, (username) => {
    io.emit(`online_${username}`);
  });

  socket.on(`online_${username}`, () => {
    io.emit(`active_${user.username}`);
  });

  socket.on("disconnect", () => {
    io.emit(`offline_${username}`, () => {
      console.log("User disconnected");
    });

    io.emit("offline", user);
  });

  socket.on("chat", async (fromUser, toUser, message) => {
    const newMessage = await prisma.message.create({
      data: { content: message, authorId: fromUser.id, recipientId: toUser.id },
    });
    io.emit(toUser.username, fromUser, newMessage);
    io.emit(fromUser.username, toUser, newMessage);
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
