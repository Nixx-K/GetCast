import jwt from "jsonwebtoken";
import { prisma } from "../config/db.js";

export const protect = async (req, res, next) => {
    const token = req.cookies?.jwt;
    if (!token) return res.status(401).json({ error: "Nie jesteś zalogowany" });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await prisma.user.findUnique({
            where: { id: decoded.id },
            select: { id: true, role: true, passwordChangedAt: true },
        });
        if (!user) return res.status(401).json({ error: "Użytkownik nie istnieje" });

        //a token issued before the last password change is no longer valid
        // (decoded.iat is in seconds, passwordChangedAt is stored rounded down to the second)
        if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime()) {
            return res.status(401).json({ error: "Hasło zostało zmienione, zaloguj się ponownie" });
        }

        req.user = { id: user.id, role: user.role };

        //testing line below:
        //console.log("iat:", decoded.iat * 1000, "| changedAt:", user.passwordChangedAt?.getTime());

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