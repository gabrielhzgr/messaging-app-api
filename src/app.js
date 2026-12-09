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
import prisma from "./lib/prisma.js";
import errors from "./errors/index.js";
import routes from "./routes/index.js";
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
  let { user } = socket.request;

  socket.on("online", () => {
    io.emit("online");
  });

  socket.on("active", (user) => {
    io.emit("active", user);
  });

  socket.on("disconnect", () => {
    socket.emit(`offline_${user.username}`, () => {
      console.log("User disconnected");
    });

    socket.emit("offline", user);
  });

  socket.on("chat", (fromUser, toUsername, message) => {
    io.emit(toUsername, fromUser, message);
    io.emit(fromUser.username, fromUser, message);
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
