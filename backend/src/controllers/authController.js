import {prisma} from "../config/db.js";
import bcrypt from "bcryptjs";
import { generateToken } from "../utils/generateToken.js";

const register = async (req,res) => {
    const {email, password, role} = req.body;
    
    // Check if exists
    const userExists = await prisma.user.findUnique({
        where: {email: email},
    });

    if (userExists) {
        return res.status(400).json({error: "Użytkownik z tym adresem e-mail już istnieje"});
    }

    // Hash Password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    //Create User
    /*
    model User {
  id String @id @default(uuid())
  email String @unique
  password String
  role UserRole

  createdAt DateTime @default(now())

  talentProfile TalentProfile?
  clientProfile ClientProfile?
}
    */
    const user = await prisma.user.create({
        data: {
            email, password: hashedPassword, role,
        },
    });

    //JWT Token generation
    const token = generateToken(user.id, res);

    res.status(201).json({
        status: "success",
        data:{
            user: {
                id: user.id,
                email: email,
                role: role,
            },
        token,
        },
    });
};



const login = async (req,res) => {
    const {email, password} = req.body;

    // Check if email exists in db
    const user = await prisma.user.findUnique({
        where: {email: email},
    });

    if (!user) {
        return res.status(401).json({error: "Niepoprawne hasło lub adres e-mail"});
    }

    //Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid){
        return res.status(401).json({error: "Niepoprawne hasło lub adres e-mail"});
    };


    //JWT Token generation
    const token = generateToken(user.id, res);

    res.status(201).json({
        status: "success",
        data:{
            user: {
                id: user.id,
                email: email,
            },
        token,
        },
    });
};



const logout = async (req,res) => {
    res.cookie("jwt", "", {
        httpOnly: true,
        expires: new Date(0),
    });
    res.status(200).json({
        status: "success",
        message: "Wylogowanie powiodło się",
    });
};



// POST /auth/change-password   
//Body: currentPassword, newPassword
const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body ?? {};

        if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
            return res.status(400).json({ error: "Podaj aktualne i nowe hasło" });
        }
        //bcrypt only reads the first 72 bytes
        if (newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
            return res.status(400).json({ error: "Nowe hasło musi mieć od 8 do 72 znaków" });
        }
        if (newPassword === currentPassword) {
            return res.status(400).json({ error: "Nowe hasło musi różnić się od aktualnego" });
        }

        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: { id: true, password: true }, 
        });
        if (!user) return res.status(404).json({ error: "Nie znaleziono użytkownika" });

        const matches = await bcrypt.compare(currentPassword, user.password);
        if (!matches) {
            return res.status(400).json({ error: "Aktualne hasło jest nieprawidłowe" });
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);
        await prisma.user.update({
            where: { id: user.id },
            data: {
                password: passwordHash,
                //rounded down to the second so the new token below (iat in seconds) stays valid
                passwordChangedAt: new Date(Math.floor(Date.now() / 1000) * 1000),
            },
        });

        //requires fresh session
        /*res.cookie("jwt", generateToken(user.id), {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 15 * 60 * 1000,  //like login
        });*/
        //change:
        generateToken(user.id, res); 

        return res.status(200).json({ status: "Success", message: "Hasło zostało zmienione" });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się zmienić hasła" });
    }
};



export { register,login, logout, changePassword };