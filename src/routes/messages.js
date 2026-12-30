import express from "express";
import prisma from "../lib/prisma.js";
import { isAuthenticated } from "./authMiddleware.js";
import { getOrderedMessages } from "../generated/prisma/sql/index.js";
import errors from "../errors/index.js";
import multer from "multer";
import supabase from "../lib/supabase.js";
const router = express.Router();

router.get("/", isAuthenticated, async (req, res) => {
  const { user } = req;
  let messages = await prisma.$queryRawTyped(getOrderedMessages(user.id));
  let chats = [];
  let previousChat;
  for (let message of messages) {
    if (message.kind == "IMAGE") {
      const { data, error } = await supabase.storage
        .from("messages")
        .list(message.id, {
          limit: 100,
          offset: 0,
          sortBy: { column: "name", order: "asc" },
        });
      let fileName;

      for (const item of data) {
        if (item.id !== null) {
          // It's a file
          fileName = item.name;
          break;
        } else {
          // It's a folder
          console.log("Folder:", item.name);
        }
      }

      const path = `${message.id}/${fileName}`;

      const result = await supabase.storage
        .from("messages")
        .createSignedUrl(path, 60 * 60);
      message = { ...message, imageUrl: result.data.signedUrl };
    }

    if (previousChat !== message.chatId) {
      chats.push([message]);
    } else {
      chats[chats.length - 1].push(message);
    }
    previousChat = message.chatId;
  }
  res.json({ messages: chats });
});

const upload = multer({ storage: multer.memoryStorage() });

router.post("/", isAuthenticated, upload.single("image"), async (req, res) => {
  try {
    const { kind, toId } = req.query;

    if (kind == "image") {
      const { file } = req;
      let result;
      const message = await prisma.message.create({
        data: {
          authorId: req.user.id,
          recipientId: toId,
          kind: "IMAGE",
          content: req.body.caption,
        },
      });
      const path = `${message.id}/${file.originalname}`;

      result = await supabase.storage
        .from("messages")
        .upload(path, file.buffer, { contentType: file.mimetype });

      if (result.error) {
        throw result.error;
      }

      result = await supabase.storage
        .from("messages")
        .createSignedUrl(path, 60);

      if (result.error) {
        throw result.error;
      }

      return res.json({
        message: { ...message, imageUrl: result.data.signedUrl },
      });
    } else {
      throw new errors.NotValidInput("only upload images in this endpoint");
    }
  } catch (err) {
    throw err;
  }
});

export default router;
