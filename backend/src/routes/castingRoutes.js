import express from "express";
import { protect, requireRole } from "../middleware/auth.js";

//functions from ../controllers/castingController.js
import { addCasting, viewCastingApplications, updateCastingDeadline, viewAllCurrentCastings, viewCasting } from '../controllers/castingController.js';

const router = express.Router()
router.use(protect);

//CLIENT
router.post("/", requireRole("CLIENT"), addCasting);
router.get("/:id/applications", requireRole("CLIENT"), viewCastingApplications);
router.patch("/:id/deadline", requireRole("CLIENT"), updateCastingDeadline);

//TALENT
router.get("/", requireRole("TALENT"), viewAllCurrentCastings);

//CLIENT, TALENT
router.get("/:id", requireRole("TALENT", "CLIENT"), viewCasting);

export default router;

//export {addCasting, viewCastingApplications, updateCastingDeadline, viewAllCurrentCastings, viewCasting};

/*
CLIENT
✅POST /castings
GET /me/castings?status=current|past
GET /castings/:id/applications
PATCH /castings/:id/deadline
POST /applications/:id/approve-interest
POST /applications/:id/reject
POST /applications/:id/accept

TALENT
GET /castings
GET /castings/:id
+ status invited
*/