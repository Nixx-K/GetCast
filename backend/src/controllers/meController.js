import {prisma} from "../config/db.js";
import {HairColor, HairLength, HairType, BodyType, VoiceType, AdditionalSkills, ProjectType, Industry,} from "@prisma/client";
import { isAllowedUrl } from "../utils/urls.js";
/*

ANY
GET /me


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


const MAX_PROJECTS = 50;

// Helpers: every editable field is listed with a check. Anything not listed is refused

const int = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
const oneOf = (E) => (v) => Object.values(E).includes(v);
const text = (max) => (v) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const trim = (v) => v.trim();

const parseFields = (body, rules) => {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        return { error: "Treść żądania musi być obiektem JSON" };
    }

    const data = {};
    for (const [key, value] of Object.entries(body)) {
        if (!Object.hasOwn(rules, key)) {
            return { error: `Pole "${key}" nie istnieje lub nie może być edytowane` };
        }
        const rule = rules[key];

        if (value === null) {
            if (!rule.nullable) return { error: `Pole "${key}" nie może być puste` };
            data[key] = null;
            continue;
        }
        if (!rule.check(value)) return { error: `Nieprawidłowa wartość pola "${key}"` };
        data[key] = rule.transform ? rule.transform(value) : value;
    }
    return { data };
};

const TALENT_EDITABLE = { 
    hairColor: { check: oneOf(HairColor), nullable: true },
    hairLength: { check: oneOf(HairLength), nullable: true },
    hairType: { check: oneOf(HairType), nullable: true },
    bodyType: { check: oneOf(BodyType), nullable: true },
    voiceType: { check: oneOf(VoiceType), nullable: true },
    weightInKg: { check: int(20, 300), nullable: false },
    //heightInCm: {check: int(50,300), nullable: false},
    chestPerimeterInCm: { check: int(30, 250), nullable: true },
    waistPerimeterInCm: { check: int(30, 250), nullable: true },
    hipsPerimeterInCm: { check: int(30, 250), nullable: true },
    actingAgeFrom: { check: int(0, 100), nullable: true },
    actingAgeTo: { check: int(0, 100), nullable: true },
    description: { check: text(2000), transform: trim, nullable: true },
    additionalSkills: {
        check: (v) => Array.isArray(v) && v.length <= 30 && v.every(oneOf(AdditionalSkills)),
        transform: (v) => [...new Set(v)],
        nullable: false,
    },
    showreelUrl: { check: isAllowedUrl, transform: trim, nullable: true },
    headshotUrl: { check: isAllowedUrl, transform: trim, nullable: false },
    fullBodyShotUrl: { check: isAllowedUrl, transform: trim, nullable: true },
    additionalPhotoUrls: {
        check: (v) => Array.isArray(v) && v.length <= 10 && v.every(isAllowedUrl),
        transform: (v) => v.map(trim),
        nullable: false,
    },
};

const PROJECT_FIELDS = {
    title: { check: text(150), transform: trim, nullable: false },
    projectType: { check: oneOf(ProjectType), nullable: false },
    industry: { check: oneOf(Industry), nullable: true },
    brandName: { check: text(100), transform: trim, nullable: true },
    roleName: { check: text(100), transform: trim, nullable: false },
    completedAt: {
        check: (v) => {
            const d = new Date(v);
            return typeof v === "string" && !Number.isNaN(d.getTime()) && d <= new Date();
        },
        transform: (v) => new Date(v),
        nullable: false,
    },
    proofUrl: { check: isAllowedUrl, transform: trim, nullable: true },
};

// End of helpers


//ANY (logged in)
const getMe = async (req, res) => {
    try {
        const isTalent = req.user.role === "TALENT";
        const user = await prisma.user.findUnique({
            where: { id: req.user.id },
            select: {///no password
                id: true, email: true, role: true, createdAt: true,
                talentProfile: isTalent,
                clientProfile: !isTalent,
            },
        });
        if (!user) return res.status(404).json({ error: "Nie znaleziono użytkownika" });

        const { talentProfile, clientProfile, ...account } = user;
        return res.status(200).json({
            status: "Success",
            data: { user: account, profile: talentProfile ?? clientProfile ?? null },
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się pobrać danych profilu" });
    }
};


// TALENT
const updateTalentProfile = async (req, res) => {
    try {
        const { data, error } = parseFields(req.body, TALENT_EDITABLE);
        if (error) return res.status(400).json({ error });
        if (Object.keys(data).length === 0) {
            return res.status(400).json({ error: "Brak pól do zaktualizowania" });
        }

        const current = await prisma.talentProfile.findUnique({
            where: { userId: req.user.id },
            select: { actingAgeFrom: true, actingAgeTo: true },
        });
        if (!current) return res.status(403).json({ error: "Wymagany jest profil talentu" });

        // the age range has to make sense after the change, not only in the request
        const from = "actingAgeFrom" in data ? data.actingAgeFrom : current.actingAgeFrom;
        const to = "actingAgeTo" in data ? data.actingAgeTo : current.actingAgeTo;
        if (from != null && to != null && from > to) {
            return res.status(400).json({ error: "Minimalny wiek grania nie może być większy niż maksymalny wiek grania" });
        }

        const profile = await prisma.talentProfile.update({
            where: { userId: req.user.id },
            data,
        });
        return res.status(200).json({ status: "Success", data: { profile } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się zaktualizować profilu" });
    }
};

// A commercial needs an industry
const projectProblem = (project) =>
    project.projectType === "COMMERCIAL" && !project.industry
        ? "Dla reklamy wymagane jest podanie branży"
        : null;

const addProject = async (req, res) => {
    try {
        const { data, error } = parseFields(req.body, PROJECT_FIELDS);
        if (error) return res.status(400).json({ error });

        for (const required of ["title", "projectType", "roleName", "completedAt"]) {
            if (data[required] === undefined) {
                return res.status(400).json({ error: `Pole "${required}" jest wymagane` });
            }
        }
        const problem = projectProblem(data);
        if (problem) return res.status(400).json({ error: problem });

        const talent = await prisma.talentProfile.findUnique({
            where: { userId: req.user.id },
            select: { userId: true },
        });
        if (!talent) return res.status(403).json({ error: "Wymagany jest profil talentu" });

        const count = await prisma.talentProject.count({ where: { talentId: req.user.id } });
        if (count >= MAX_PROJECTS) {
            return res.status(400).json({ error: `Możesz dodać maksymalnie ${MAX_PROJECTS} projektów` });
        }

        const project = await prisma.talentProject.create({
            data: { ...data, talentId: req.user.id },
        });
        return res.status(201).json({ status: "Success", data: { project } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się dodać projektu" });
    }
};

const updateProject = async (req, res) => {
    try {
        //only the talent's own project is found
        const project = await prisma.talentProject.findFirst({
            where: { id: req.params.id, talentId: req.user.id },
        });
        if (!project) return res.status(404).json({ error: "Nie znaleziono projektu" });

        const { data, error } = parseFields(req.body, PROJECT_FIELDS);
        if (error) return res.status(400).json({ error });
        if (Object.keys(data).length === 0) {
            return res.status(400).json({ error: "Brak pól do zaktualizowania" });
        }

        const problem = projectProblem({ ...project, ...data });
        if (problem) return res.status(400).json({ error: problem });

        const updated = await prisma.talentProject.update({
            where: { id: project.id },
            data,
        });
        return res.status(200).json({ status: "Success", data: { project: updated } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się zaktualizować projektu" });
    }
};


// GET /me/notifications 
//DEADLINE_SOON  = INVITED application whose casting closes within the next hour
//ROLE_LANDED= ACCEPTED application, updatedAt=acceptance time
// "Read" state lives in the frontend: keep a "last seen" timestamp and compare it with `at`.
const LANDED_WINDOW_DAYS = 30;  //acepted in the last 30 days

const getNotifications = async (req, res) => {
    try {
        const now = new Date();
        const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
        const landedSince = new Date(now.getTime() - LANDED_WINDOW_DAYS * 24 * 60 * 60 * 1000);

        const select = {
            id: true, updatedAt: true,
            role: {
                select: {
                    id: true, name: true,
                    casting: { select: { id: true, name: true, applicationDeadline: true } },
                },
            },
        };

        const [soon, landed] = await Promise.all([
            prisma.application.findMany({
                where: {
                    talentId: req.user.id,
                    status: "INVITED",
                    role: { casting: { applicationDeadline: { gt: now, lte: inOneHour } } },
                },
                select, take: 50,
            }),
            prisma.application.findMany({
                where: { talentId: req.user.id, status: "ACCEPTED", updatedAt: { gte: landedSince } },
                select, orderBy: { updatedAt: "desc" }, take: 50,
            }),
        ]);

        const item = (type, a, at) => ({
            type,
            applicationId: a.id,
            roleId: a.role.id,
            roleName: a.role.name,
            castingId: a.role.casting.id,
            castingName: a.role.casting.name,
            at,
        });

        const notifications = [
            ...soon.map((a) => item("DEADLINE_SOON", a, a.role.casting.applicationDeadline)),
            ...landed.map((a) => item("ROLE_LANDED", a, a.updatedAt)),
        ];

        return res.status(200).json({ status: "Success", data: { notifications } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się pobrać powiadomień" });
    }
};

export { getMe, updateTalentProfile, addProject, updateProject, getNotifications };