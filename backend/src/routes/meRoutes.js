import express from "express";
import { protect, requireRole } from "../middleware/auth.js";
//functions from ../controllers/meController.js
import {  } from '../controllers/meController.js';

//from castingController.js
import { viewCastingsCreatedByMe } from "../controllers/castingController.js";
// from applicationController.js
import {viewMyApplications} from "../controllers/applicationController.js";
import {getMe, updateTalentProfile, addProject, updateProject, getNotifications} from "../controllers/meController.js";

const router = express.Router()

router.use(protect);

router.get("/", getMe);  
router.get("/castings", requireRole("CLIENT"), viewCastingsCreatedByMe); //GET /me/castings?status=current|past
router.get("/applications", requireRole("TALENT"), viewMyApplications); // GET /me/applications
router.patch("/profile", requireRole("TALENT"), updateTalentProfile);
router.post("/projects", requireRole("TALENT"), addProject);
router.patch("/projects/:id", requireRole("TALENT"), updateProject);
router.get("/notifications", requireRole("TALENT"), getNotifications);

export default router;

//GET /me/castings?status=current|past