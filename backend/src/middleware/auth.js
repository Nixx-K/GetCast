import jwt from "jsonwebtoken";
import { prisma } from "../config/db.js";

export const protect = async (req, res, next) => {
    const token = req.cookies?.jwt;
    if (!token) return res.status(401).json({ error: "Nie jesteś zalogowany" });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await prisma.user.findUnique({
            where: { id: decoded.id },
            select: { id: true, role: true },
        });
        if (!user) return res.status(401).json({ error: "Użytkownik nie istnieje" });

        req.user = user;
        next();
    } catch (err) {
        console.error("Token verification failed:", err.message);
        res.status(401).json({ error: "Nieprawidłowy lub wygasły token" });
    }
};

export const requireRole = (...roles) => (req, res, next) =>
    roles.includes(req.user.role)
        ? next()
        : res.status(403).json({ error: "Brak uprawnień" });