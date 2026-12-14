import express from "express";
import prisma from "../lib/prisma.js";
import { isAuthenticated } from "./authMiddleware.js";
import { getOrderedMessages } from "../generated/prisma/sql/index.js";

const router = express.Router();

router.get("/", isAuthenticated, async (req, res) => {
  const { user } = req;
  let messages = await prisma.$queryRawTyped(getOrderedMessages(user.id));
  let chats = [];
  let previousChat;
  for (const message of messages) {
    if (previousChat !== message.chatId) {
      chats.push([message]);
    } else {
      chats[chats.length - 1].push(message);
    }
    previousChat = message.chatId;
  }
  res.json({ messages: chats });
});

export default router;
