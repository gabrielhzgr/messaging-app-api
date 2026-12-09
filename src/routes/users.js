import "dotenv/config";
import express from "express";
import { isAuthenticated } from "./authMiddleware.js";
import bcrypt from "bcryptjs";
import prisma from "../lib/prisma.js";
import issueJWT from "../lib/issueJWT.js";
import errors from "../errors/index.js";
import multer from "multer";
import supabase from "../lib/supabase.js";
import getChatRoom from "../lib/getChatRoom.js";

const router = express.Router();

router.get("/", isAuthenticated, async function (req, res) {
  try {
    const { username } = req.query;
    let users = await prisma.user.findMany({
      where: { username: { contains: username } },
    });

    users = users.map((user) => {
      return { ...user, chatid: getChatRoom(user.id, req.user.id) };
    });

    res.json({ users });
  } catch (err) {
    throw err;
  }
});

router.post("/login", async function (req, res) {
  try {
    const { username, password } = req.body;
    const user = await prisma.user.findFirst({ where: { username } });

    if (!user) {
      throw new errors.NotFoundError("User does not exist");
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (isValid) {
      const { token, expiresIn, iat } = issueJWT(user);
      return res.json({ user, token: { token, iat, expiresIn } });
    } else {
      throw new errors.NotValidInput("The password is incorrect");
    }
  } catch (err) {
    throw err;
  }
});

const upload = multer({ storage: multer.memoryStorage() });

router.post("/signup", upload.single("profilePic"), async (req, res) => {
  try {
    let { username, name, lastName, password } = req.body;
    password = await bcrypt.hash(password, 10);
    if (await prisma.user.findFirst({ where: { username } })) {
      throw new errors.NotValidInput("The username is already taken");
    }

    let user = await prisma.user.create({
      data: {
        username,
        name,
        lastName,
        password,
      },
    });

    if (req.file) {
      const pathProfilePic = `${crypto.randomUUID()}/${req.file.originalname}`;

      await supabase.storage
        .from("profile-pics")
        .upload(pathProfilePic, req.file.buffer, {
          contentType: req.file.mimetype,
        });
      const profilePicUrl = supabase.storage
        .from("profile-pics")
        .getPublicUrl(pathProfilePic);

      user = await prisma.user.update({
        where: { id: user.id },
        data: { profilePicUrl: profilePicUrl.data.publicUrl },
      });
    }

    const { token, iat, expiresIn } = issueJWT(user);
    return res.json({ user, token: { token, iat, expiresIn } });
  } catch (err) {
    throw err;
  }
});

export default router;
