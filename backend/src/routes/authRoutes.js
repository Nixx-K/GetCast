import express from "express";
//functions from ../controllers/authController.js
import { register,login,logout, changePassword } from '../controllers/authController.js';
import { protect } from "../middleware/auth.js";

const router = express.Router()

router.post("/register", register);

router.post("/login", login);

router.post("/logout", logout);

router.post("/change-password", protect, changePassword);

export default router;