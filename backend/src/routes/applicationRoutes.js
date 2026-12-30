import express from "express";
import { protect, requireRole } from "../middleware/auth.js";
//functions from ../controllers/applicationController.js
import {  } from '../controllers/applicationController.js';

const router = express.Router()

router.use(protect);

export default router;