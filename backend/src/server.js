import express from "express";
import { config } from "dotenv";
import {connectDB, disconnectDB} from "./config/db.js";
import cookieParser from "cookie-parser";

// Route imports
import castingRoutes from './routes/castingRoutes.js';
import authRoutes from './routes/authRoutes.js';
import applicationRoutes from './routes/applicationRoutes.js';
import meRoutes from './routes/meRoutes.js';
import roleRoutes from './routes/roleRoutes.js';

config();
connectDB();

const app = express();

// Body parsing middlewares
app.use(express.json());
app.use(cookieParser());
app.use(express.urlencoded({extended:true})); 

//API routes
app.use("/auth", authRoutes);
app.use("/castings", castingRoutes);
app.use("/applications", applicationRoutes);
app.use("/me", meRoutes);
app.use("/roles", roleRoutes);

const PORT = 5001;
const server = app.listen(PORT, () =>  {
    console.log(`Server running successfully on port ${PORT}`);
}); 



// Handling unhandled promise rejections, for example: db connection errors
process.on("unhandledRejection", (err) => {
    console.error("Unhandled rejection:", err);
    server.close(async () => {
        await disconnectDB();
        process.exit(1);
    });
});


//Handlking uncaught exceptions
process.on("uncaughtException", async (err) => {
    console.error("Uncaught exception:", err);
    await disconnectDB();
    process.exit(1);
});


//Graceful shutdown
process.on("SIGTERM", async () => {
    console.log("SIGTERM received, graceful shutdown initiated");
    server.close(async () => {
        await disconnectDB();
        process.exit(0); //gracefully <3
    });
});