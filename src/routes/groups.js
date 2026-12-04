import express from "express";
import prisma from "../lib/prisma.js";
import { isAuthenticated } from "./authMiddleware.js";

const router = express.Router();

router.get("/", isAuthenticated, async (req, res) => {
  const { user } = req;
  const groups = await prisma.user.findFirst({
    where: { id: user.id },
    include: {
      chats: {
        where: { type: "GROUPAL" },
        include: { users: { select: { id, username: true } } },
      },
    },
  });
  res.json({ groups });
});

export default router;
