import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import path from "node:path";
import fs from "node:fs";
import passport from "passport";
import { Strategy as JwtStrategy, ExtractJwt } from "passport-jwt";
//import routes from "./routes/index.js";

import { createServer } from "node:http";
import { Server } from "socket.io";

import prisma from "./lib/prisma.js";

import errors from "./errors/index.js";

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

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

//app.use("/api/posts", routes.posts);
//app.use("/api/users", routes.users);
//app.use("/api/comments", routes.comments);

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
httpServer.listen(port, () => {
  console.log(`Server is listening at PORT ${port} `);
});
