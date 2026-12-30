import {prisma} from "../config/db.js";
import {getPagination} from "../utils/pagination.js";
import { LOCKED_STATUSES, publicStatus } from "../utils/applicationStatus.js";
import { earliestPossibleShootingDay, getAgeFromBirthDate } from "../utils/dates.js";
import { validateRole } from '../controllers/roleController.js';
import { ApplicationStatus } from "@prisma/client"; // for viewCastingApplications

//TODO: protect middleware!!!!!! && rolemapping possibly for castingc creation? tho i dont see how it's neccessary

/*
CLIENT
✅POST /castings --> addCasting
GET /me/castings?status=current|past --> viewCastingsCreatedByMe
GET /castings/:id/applications  --> viewCastingApplications
PATCH /castings/:id/deadline --> updateCastingDeadline

TALENT
GET /castings --> viewAllCurrentCastings
GET /castings/:id --> viewCasting
GET /castings?section=invited
*/

const ONE_DAY = 1000*60*60*24;
const SCENE_HIDDEN_FOR = ["INTERESTED"];  //for viewCasting (if talent isn't invited and cannot apply - yet)

//Helpers

const validateCasting = ({ conflictWindowMonths, name, description, applicationDeadline, roles }) => { //Validates castings

    //Non-empty name and desc
    if (typeof name !== "string" || !name.trim() ||
        typeof description != "string" || !description.trim()) {
        return "Nazwa lub opis castingu nie mogą zostać puste";
    };

    //Verify conflictWindowMonths is int 
    if (!Number.isInteger(conflictWindowMonths)){
        return "Wartość miesięcy karencji musi być liczbą";
    };

    //Verify conflictWindowMonths > 0 and <100
    if (conflictWindowMonths < 0 || conflictWindowMonths > 100){
        return "Liczba miesięcy karencji musi mieścić się w przedziale od 0 do 100";
    };
    
    //Verify casting has role(s)
    if (!Array.isArray(roles) || roles.length === 0) {
        return "Casting musi mieć przynajmniej jedną rolę";
    };

    // Verify that deadline is at least a day away
    const deadline = new Date(applicationDeadline);

    if (Number.isNaN(deadline.getTime())){
        return "Deadline musi być datą";
    };

    if (deadline.getTime() < (Date.now() + ONE_DAY)){
        return "Deadline musi być ustalony na przynajmniej jeden dzień od daty utworzenia castingu";
    };

    // Verify shooting days are at least one day after deadline
    const earliest = earliestPossibleShootingDay(deadline);

    for(const r of roles){
        // From validateRole
        const roleError = validateRole(r);
        if (roleError) {return roleError;};

        for (const day of r.shootingDays){
            const d = new Date(day);

            if (Number.isNaN(d.getTime())) {return `Nieprawidłowy dzień zdjęciowy dla roli ${r.name}`;};

            if (d < earliest){
                return `Dni zdjęciowe dla roli ${r.name} przypadają za wcześnie, muszą przypadać przynajmniej na jeden dzień po upływie deadline'u.`;
            };
        };
    };

    return null
};

//End of helpers



const addCasting = async (req,res) => { //Allows Client to create a casting
        
    try {
        const { conflictWindowMonths = 12, name, description, applicationDeadline, roles } = req.body;

        const client = await prisma.clientProfile.findUnique({ where: { userId: req.user.id } });
        if (!client) return res.status(403).json({ error: "Wymagany jest profil klienta" });

        const castingError = validateCasting({ conflictWindowMonths, name, description, applicationDeadline, roles });
        if (castingError) return res.status(400).json({ error: castingError });

        const safeRoles = roles.map((r) => ({
            type: r.type,
            name: r.name.trim(),
            gender: r.gender,
            ageFrom: r.ageFrom,
            ageTo: r.ageTo,
            additionalSkillsWanted: r.additionalSkillsWanted ?? [],
            description: r.description.trim(),
            feeInZl: r.feeInZl,
            shootingDays: r.shootingDays.map((d) => new Date(d)),
            requiresSelfTape: r.requiresSelfTape ?? true,
            sceneDescription: r.sceneDescription,
        }));

        const casting = await prisma.casting.create({
            data: {
                clientId: client.userId,
                clientIndustry: client.industry,
                conflictWindowMonths,
                name: name.trim(),
                description: description.trim(),
                applicationDeadline: new Date(applicationDeadline),
                roles: { create: safeRoles },
            },
            include: { roles: true },
        });

        return res.status(201).json({ status: "Success", data: { casting } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się utworzyć castingu",
            ...(process.env.NODE_ENV !== "production" && { details: err.message }), //for failed api test check
         });
    }
};




const viewCastingsCreatedByMe = async (req,res) => { //Allows Clients to see all of their-made castings on the main page (later filtered through current or past)
    
    try {

        // Verify status
        const {status} = req.query;

        if (status !==undefined && !["current", "past"].includes(status)){
            return res.status(400).json({error: "Status musi mieć wartość 'current' lub 'past'"});
        }; 
    

        const {page, pageSize, skip, take} = getPagination(req.query);
        const now = new Date();

        const where = {
            clientId: req.user.id,
            ...(status === "current" && {applicationDeadline: {gt:now}}),
            ...(status === "past" && {applicationDeadline: {lte:now}}),
        };

        // Show from most recently created
    
        const [castings, total] = await prisma.$transaction([
            prisma.casting.findMany({
                where, skip, take,
                orderBy: [{ createdAt: "desc"}, {id: "asc" }],
                include: {
                    _count: { select: { roles: true } },
                },
            }),
            prisma.casting.count({ where }),
        ]);

        return res.status(200).json({
            status: "Success",
            data: { castings },
            page, pageSize, total,
            totalPages: Math.ceil(total / pageSize),
        });


    } catch (err) {
        console.error(err);
        res.status(500).json({error: "Nie udało się wyświetlić Twoich castingów"});
    };
};

const viewCastingApplications = async (req,res) => { //Allows Clients to view a list of applications to a role in a casting
    try{
        
        const { roleId, status } = req.query;

        if (status !== undefined && !Object.values(ApplicationStatus).includes(status)) {
            return res.status(400).json({ error: "Nieprawidłowy status aplikacji" });  //Checks against ApplicationStatus enum
        }

        // Verify if casting belongs to the user

        const casting = await prisma.casting.findFirst({
        where: { id: req.params.id, clientId: req.user.id },
        });
        if (!casting) return res.status(404).json({ error: "Nie znaleziono castingu" });
        
        
        // Code 

        // conflict window: projects in the same industry completed inside it
        const cutoff = new Date();
        cutoff.setMonth(cutoff.getMonth() - casting.conflictWindowMonths);
        const checkConflicts = casting.conflictWindowMonths > 0;

        const roles = await prisma.castingRole.findMany({
            where: { castingId: casting.id, ...(roleId && { id: roleId }) },
            orderBy: { createdAt: "asc" }, 
            select: { // To avoid giving away sensitive data
                id: true, name: true, type: true,
                applications: {
                    where: status ? { status } : undefined,
                    orderBy: [{ isFavorite: "desc" }, { updatedAt: "desc" }],
                    take: 200,
                    select: {
                        id: true, status: true, isFavorite: true,
                        submissionUrl: true, newSlateUrl: true,
                        createdAt: true, updatedAt: true,
                        talent: {
                            select: {
                                userId: true, firstName: true, lastName: true,
                                gender: true, dateOfBirth: true, heightInCm: true,
                                headshotUrl: true, showreelUrl: true,
                                projects: checkConflicts
                                    ? {
                                          where: {
                                              industry: casting.clientIndustry,
                                              completedAt: { gte: cutoff },
                                          },
                                          select: { title: true, brandName: true, completedAt: true },
                                      }
                                    : false,
                            }, }, }, }, },
        });

        //calculate age, hide birth date, add a conflict flag
        const data = roles.map((role) => ({
            id: role.id,
            name: role.name,
            type: role.type,
            applications: role.applications.map(({ talent, ...app }) => {
                const { dateOfBirth, projects = [], ...publicTalent } = talent;
                return {
                    ...app,
                    talent: { ...publicTalent, age: getAgeFromBirthDate(dateOfBirth) },
                    possibleConflict: projects.length > 0,
                    conflictingProjects: projects,
                }; }),
        }));

        return res.status(200).json({
            status: "Success",
            data: {
                casting: { id: casting.id, name: casting.name, applicationDeadline: casting.applicationDeadline },
                roles: data,
            },
        });

    }  catch (err) {
        console.error(err);
        res.status(500).json({error: "Nie udało się wyświetlić aplikacji do castingu"});
    };
    

};

const updateCastingDeadline = async (req,res) => { //Allows Clients to prolong a casting
    
    try { 
        
        // Verify if casting belongs to the user
        const casting = await prisma.casting.findFirst({
            where: { id: req.params.id, clientId: req.user.id },
            include: { roles: { select: { name: true, shootingDays: true } } },
        });
        if (!casting) return res.status(404).json({ error: "Nie znaleziono castingu" });

        // Verify new date > previousdate, currentdate - so casting must be editable, therefore current, not past
        if (casting.applicationDeadline <= new Date()) {
            return res.status(400).json({ error: "Nie można edytować castingu, którego deadline już minął" });
        }

        // Validate new date
        const newDeadline = new Date(req.body.newApplicationDeadline);
        if (Number.isNaN(newDeadline.getTime())) {
            return res.status(400).json({ error: "Nowy deadline musi być poprawną datą" });
        }
        if (newDeadline <= casting.applicationDeadline) {
            return res.status(400).json({ error: "Nowy deadline musi wypadać później niż dotychczasowy" });
        }

        // Verify shooting days once again
        const earliest = earliestPossibleShootingDay(newDeadline);
        const clashing = casting.roles.find(
            (r) => r.shootingDays.some(
                (d) => d < earliest)
            );
        if (clashing) {
            return res.status(400).json({
                error: `Dni zdjęciowe do roli ${clashing.name} przypadają przed nowym deadlinem`,
            });
        }

        const updated = await prisma.casting.update({
            where: { id: casting.id },
            data: { applicationDeadline: newDeadline },
            select: { id: true, name: true, applicationDeadline: true },
        });


        return res.status(200).json({ status: "Success", data: { casting: updated } });

    }  catch (err) {
        console.error(err);
        res.status(500).json({error: "Nie udało się zmienić deadline'u castingu"});
    };
    
};

const viewAllCurrentCastings = async (req,res) => { //Allows Talents to view all current castings (later filtered: invited or all)
    //+ check if talentprofile
    try {
        const { section } = req.query;
        if (section !== undefined && section !== "invited") {
            return res.status(400).json({ error: 'Parametr section może mieć wartość "invited"' });
        }

        const talentId = req.user.id;
        const { page, pageSize, skip, take } = getPagination(req.query);

        const where = {
            applicationDeadline: { gt: new Date() },
            roles: {
                some:
                    section === "invited"
                        ? { applications: { some: { talentId, status: "INVITED" } } }
                        : { applications: { none: { talentId, status: { in: LOCKED_STATUSES } } } },
            },
        };

        const [castings, total] = await prisma.$transaction([
            prisma.casting.findMany({
                where, skip, take,
                orderBy: [{ applicationDeadline: "asc" }, { id: "asc" }],
                select: {
                    id: true, name: true, description: true, applicationDeadline: true,
                    client: { select: { companyName: true, industry: true } },
                    roles: {
                        orderBy: { createdAt: "asc" },
                        select: {
                            id: true, name: true, type: true, gender: true,
                            ageFrom: true, ageTo: true, feeInZl: true, requiresSelfTape: true,
                            applications: { where: { talentId }, select: { id: true, status: true } },
                        },
                    },
                },
            }),
            prisma.casting.count({ where }),
        ]);

        const data = castings.map((c) => ({
            ...c,
            roles: c.roles.map(({ applications, ...role }) => ({
                ...role,
                myApplication: applications[0]
                    ? { id: applications[0].id, status: publicStatus(applications[0].status) }
                    : null,
            })),
        }));

        return res.status(200).json({
            status: "Success", data: { castings: data },
            page, pageSize, total, totalPages: Math.ceil(total / pageSize),
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się wyświetlić castingów" });
    }
};

const viewCasting = async (req,res) => { //Allows Talents to view a specific casting and roles within (and Clients - for their own castings)
    try {
        const { id } = req.params;
        const isClient = req.user.role === "CLIENT";

        const where = isClient
            ? { id, clientId: req.user.id } // for clients only their own
            : {
                  id,
                  OR: [
                      { applicationDeadline: { gt: new Date() } },      
                      { roles: { some: { applications: { some: { talentId: req.user.id } } } } }, 
                  ],
              };

        const casting = await prisma.casting.findFirst({
            where,
            select: {
                id: true, name: true, description: true, applicationDeadline: true,
                conflictWindowMonths: true, createdAt: true,
                client: { select: { companyName: true, industry: true } },
                roles: {
                    orderBy: { createdAt: "asc" },
                    select: {
                        id: true, name: true, type: true, gender: true, ageFrom: true, ageTo: true,
                        additionalSkillsWanted: true, description: true, feeInZl: true,
                        shootingDays: true, requiresSelfTape: true, sceneDescription: true,
                        ...(isClient
                            ? { _count: { select: { applications: true } } }
                            : { applications: { where: { talentId: req.user.id }, select: { id: true, status: true } } }),
                    },
                },
            },
        });
        if (!casting) return res.status(404).json({ error: "Nie znaleziono castingu" });

        if (!isClient) {
            casting.roles = casting.roles.map(({ applications, sceneDescription, ...role }) => {
                const app = applications[0];
                return {
                    ...role,
                    //the scene is only shown once the talent has been invited or has applied
                    sceneDescription: app && !SCENE_HIDDEN_FOR.includes(app.status) ? sceneDescription : null,
                    myApplication: app ? { id: app.id, status: publicStatus(app.status) } : null,
                };
            });
        }

        return res.status(200).json({ status: "Success", data: { casting } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się wyświetlić castingu" });
    }
};


export {addCasting, viewCastingsCreatedByMe, viewCastingApplications, updateCastingDeadline, viewAllCurrentCastings, viewCasting};

/*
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

model Casting {
  id String @id @default(uuid())
  clientId String
  clientIndustry Industry
  client ClientProfile @relation(fields: [clientId, clientIndustry], references: [userId, industry], onDelete: Cascade)
  conflictWindowMonths Int @default(12)
  name String
  description String
  applicationDeadline DateTime
  roles CastingRole[]

  createdAt DateTime @default(now())

  @@index([clientId]) //for faster lookups/filtering
}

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