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
    let { name, lastName, username } = req.query;

    let users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        lastName: true,
        profilePicUrl: true,
        username: true,
      },
      where: {
        OR: [
          { username: { contains: username } },
          { name: { contains: name } },
          { lastName: { contains: lastName } },
        ],
      },
    });

    users = users.map((user) => {
      return {
        ...user,
        chatId: getChatRoom(user.id, req.user.id),
        connected: false,
      };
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
      const pathProfilePic = `${user.id}/${req.file.originalname}`;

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

router.put(
  "/:id/",
  isAuthenticated,
  upload.single("profilePic"),
  async (req, res) => {
    if (req.params.id == req.user.id) {
      let { username, name, lastName } = req.body;

      if (req.file) {
        const { data, error } = await supabase.storage
          .from("profile-pics")
          .list(req.user.id, {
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

        let pathProfilePic = `${req.user.id}/${fileName}`;

        await supabase.storage.from("profile-pics").remove([pathProfilePic]);

        pathProfilePic = `${req.user.id}/${req.file.originalname}`;
        await supabase.storage
          .from("profile-pics")
          .upload(pathProfilePic, req.file.buffer, {
            contentType: req.file.mimetype,
          });

        const profilePicUrl = supabase.storage
          .from("profile-pics")
          .getPublicUrl(pathProfilePic);

        let user = await prisma.user.update({
          where: { id: req.user.id },
          data: {
            username,
            name,
            lastName,
            profilePicUrl: profilePicUrl.data.publicUrl,
          },
        });
        return res.json({ user });
      } else {
        let user = await prisma.user.update({
          where: { id: req.user.id },
          data: {
            username,
            name,
            lastName,
          },
        });
        return res.json({ user });
      }
    } else {
      throw new errors.NotAllowed(
        "You cannot update this user as you are not authenticated with the same id",
      );
    }
  },
);

export default router;
