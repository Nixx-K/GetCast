import {prisma} from "../config/db.js";

/*
CLIENT
GET /me/castings?status=current|past

TALENT
GET /me/applications?/status=INVITED
GET /me/applications?/status=SUBMITTED
GET /me/applications             historyyyy
PATCH /me/profile
POST /me/projects
PATCH /me/projects/:id
*/