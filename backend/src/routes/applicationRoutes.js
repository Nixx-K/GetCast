import express from "express";
import { protect, requireRole } from "../middleware/auth.js";
//functions from ../controllers/applicationController.js
import {approveInterest, rejectApplication, acceptApplication, declineApplication, submitApplication} from '../controllers/applicationController.js';

const router = express.Router()

router.use(protect);

router.post("/:id/approve-interest", requireRole("CLIENT"), approveInterest);
router.post("/:id/reject", requireRole("CLIENT"), rejectApplication);
router.post("/:id/accept", requireRole("CLIENT"), acceptApplication);
router.post("/:id/decline", requireRole("TALENT"), declineApplication);
router.post("/:id/submit", requireRole("TALENT"), submitApplication);


export default router;