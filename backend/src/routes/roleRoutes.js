import express from "express";
import { protect, requireRole } from "../middleware/auth.js";
//functions from ../controllers/roleController.js
import {showInterest} from '../controllers/roleController.js';

const router = express.Router()

router.post("/:id/interest", protect, requireRole("TALENT"), showInterest);

export default router;