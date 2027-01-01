import { prisma } from "../config/db.js";
import {RoleType, Gender, AdditionalSkills} from "@prisma/client";

/*
TALEnt

POST /roles/:id/interest
*/

const MAX_OPEN_INTEREST_REQUESTS = 10;

const validateRole = (r) => { //Upon creation - used in castingController.js

    if (typeof r?.name !== "string" || !r.name.trim() ||
    typeof r.description !== "string" || !r.description.trim()){
        return "Rola musi posiadać niepustą nazwę i opis";
    };

    if (!Object.values(RoleType).includes(r.type)) {
        return "Nieprawidłowy typ roli";
    };

    if (r.gender !== undefined && !Object.values(Gender).includes(r.gender)) {
        return "Nieprawidłowa płeć roli";
    };

    if (r.additionalSkillsWanted !== undefined &&
    (!Array.isArray(r.additionalSkillsWanted) ||
     !r.additionalSkillsWanted.every((s) => Object.values(AdditionalSkills).includes(s)))) {
    return `Nieprawidłowe dodatkowe umiejętności w roli "${r.name}"`;
    }; 

    if (!Number.isInteger(r.feeInZl) || r.feeInZl < 0 || r.feeInZl > 1000000){
        return "Stawka za rolę musi być liczbą całkowitą pomiędzy 0zł a 1000000zł";
    };

    // Verify all roles have shooting days
    if (!Array.isArray(r.shootingDays) || r.shootingDays.length === 0){
        return "Każda rola musi mieć przypisany przynajmniej jeden dzień zdjęciowy";
    };

    //Verify selftape required field
    if (r.requiresSelfTape !== undefined && typeof r.requiresSelfTape !== "boolean"){
        return "Pole requiresSelfTape musi mieć wartość true lub false";
    };

    // Verify ageFrom <= age To
    if (!Number.isInteger(r.ageFrom) || !Number.isInteger(r.ageTo)){
        return "Minimalny oraz maksymalny wiek talentu muszą być wartościami liczbowymi";
    };

    if ((r.ageFrom < 0 || r.ageFrom > 100) || (r.ageTo < 0 || r.ageTo > 100) || (r.ageFrom > r.ageTo)){
        return "Minimalny oraz maksymalny wiek talentu musi mieścić się w przedziale od 0 do 100. Maksymalny wiek talentu nie może być mniejszy od minimalnego.";
    };

    return null;
};



//Talent asks to be considered for a role they were not invited to --> if accepted by client, they can submit a selftape (or just profile, if requiresselftape is false)
const showInterest = async (req, res) => {
    try {
        const role = await prisma.castingRole.findUnique({
            where: { id: req.params.id },
            select: { id: true, casting: { select: { applicationDeadline: true } } },
        });
        if (!role) return res.status(404).json({ error: "Nie znaleziono roli" });

        if (role.casting.applicationDeadline <= new Date()) {
            return res.status(400).json({ error: "Deadline tego castingu już minął" });
        }

        const talent = await prisma.talentProfile.findUnique({
            where: { userId: req.user.id },
            select: { userId: true },
        });
        if (!talent) return res.status(403).json({ error: "Wymagany jest profil talentu" });

        //so talent can't spam castings
        const openRequests = await prisma.application.count({
            where: {
                talentId: req.user.id,
                status: "INTERESTED",
                role: { casting: { applicationDeadline: { gt: new Date() } } },
            },
        });
        if (openRequests >= MAX_OPEN_INTEREST_REQUESTS) {
            return res.status(400).json({
                error: `Możesz mieć maksymalnie ${MAX_OPEN_INTEREST_REQUESTS} oczekujących próśb o zaakceptowanie`,
            });
        }

        const application = await prisma.application.create({
            data: { roleId: role.id, talentId: req.user.id, status: "INTERESTED" },
            select: { id: true, status: true },
        });

        return res.status(201).json({ status: "Success", data: { application } });
    } catch (err) {
        //unique pair (roleId, talentId): the talent already has an application for this role
        if (err.code === "P2002") {
            return res.status(409).json({ error: "Masz już aplikację do tej roli" });
        }
        console.error(err);
        return res.status(500).json({ error: "Nie udało się zgłosić zainteresowania" });
    }
};

export {validateRole, showInterest};

/*
model CastingRole {
  id String @id @default(uuid())
  castingId String
  casting Casting @relation(fields: [castingId], references: [id], onDelete: Cascade)
  type RoleType
  name String
  gender Gender?
  ageFrom Int
  ageTo Int
  additionalSkillsWanted AdditionalSkills[] @default([])
  description String
  feeInZl Int
  shootingDays DateTime[] @db.Date @default([])
  sceneDescription String?
  applications Application[] 
  
  createdAt DateTime @default(now())

  @@index([castingId])
}
*/
