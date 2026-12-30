import express from "express";
import { protect, requireRole } from "../middleware/auth.js";
//functions from ../controllers/meController.js
import {  } from '../controllers/meController.js';

//from castingController.js
import { viewCastingsCreatedByMe } from "../controllers/castingController.js";
// from applicationController.js
import {viewMyApplications} from "../controllers/applicationController.js";

const router = express.Router()

router.use(protect);

router.get("/castings", requireRole("CLIENT"), viewCastingsCreatedByMe); //GET /me/castings?status=current|past
router.get("/applications", requireRole("TALENT"), viewMyApplications); // GET /me/applications

export default router;

//GET /me/castings?status=current|past