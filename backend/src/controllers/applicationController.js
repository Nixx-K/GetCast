import {prisma} from "../config/db.js";
import { ApplicationStatus } from "@prisma/client";
import { getPagination } from "../utils/pagination.js";
import { LOCKED_STATUSES, publicStatus } from "../utils/applicationStatus.js";
import { isAllowedUrl } from "../utils/urls.js";

/*
CLIENT
POST /applications/:id/approve-interest
POST /applications/:id/reject
POST /applications/:id/accept

TALENT
POST /applications/:id/decline
POST /applications/:id/submit
GET /me/applications

*/


// Helpers

const isOpen = (deadline) => deadline > new Date();


const findClientApplication = (id, clientId) =>
    prisma.application.findFirst({
        where: { id, role: { casting: { clientId } } },
        select: {
            id: true, status: true, roleId: true,
            role: { select: { casting: { select: { applicationDeadline: true } } } },
        },
    });

const findTalentApplication = (id, talentId) =>
    prisma.application.findFirst({
        where: { id, talentId },
        select: {
            id: true, status: true,
            role: {
                select: {
                    requiresSelfTape: true,
                    casting: { select: { applicationDeadline: true } },
                },
            },
        },
    });

const readUrl = (value) => {
    if (value === undefined || value === null || value === "") return { url: null };
    if (!isAllowedUrl(value)) return { error: true };
    return { url: value.trim() };
};
 
const clientDecision = ({ from, to, needsOpenCasting, wrongStateMessage }) => async (req, res) => {
    try {
        const app = await findClientApplication(req.params.id, req.user.id);
        if (!app) return res.status(404).json({ error: "Nie znaleziono aplikacji" });

        if (!from.includes(app.status)) {
            return res.status(409).json({ error: wrongStateMessage });
        }
        if (needsOpenCasting && !isOpen(app.role.casting.applicationDeadline)) {
            return res.status(400).json({ error: "Deadline tego castingu już minął" });
        }

        // only succeeds if the status didn't change in the meantime
        const { count } = await prisma.application.updateMany({
            where: { id: app.id, status: { in: from } },
            data: { status: to },
        });
        if (count === 0) {
            return res.status(409).json({ error: "Status aplikacji uległ zmianie, odśwież widok" });
        }

        return res.status(200).json({ status: "Success", data: { application: { id: app.id, status: to } } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się zmienić statusu aplikacji" });
    }
};

// End of helpers



//CLIENT


//Talent needs time to submit, so the casting must be open
const approveInterest = clientDecision({
    from: ["INTERESTED"],
    to: "INVITED",
    needsOpenCasting: true,
    wrongStateMessage: "Zainteresowanie można zatwierdzić tylko wtedy, gdy aplikacja talentu ma status INTERESTED",
});


const rejectApplication = clientDecision({
    from: ["INTERESTED", "SUBMITTED"],
    to: "REJECTED",
    needsOpenCasting: false,
    wrongStateMessage: "Odrzucić można tylko aplikację talentu o statusie 'INTERESTED' lub 'SUBMITTED'"
});

const acceptApplication = async (req, res) => {
    try {
        const app = await findClientApplication(req.params.id, req.user.id);
        if (!app) return res.status(404).json({ error: "Nie znaleziono aplikacji" });

        if (app.status !== "SUBMITTED") {
            return res.status(409).json({ error: "Zaakceptować można tylko aplikację o statusie 'SUBMITTED'" });
        }

        const result = await prisma.$transaction(async (tx) => {
            // one accepted talent per role
            const taken = await tx.application.count({ where: { roleId: app.roleId, status: "ACCEPTED" } });
            if (taken > 0) return "ROLE_TAKEN";

            const { count } = await tx.application.updateMany({
                where: { id: app.id, status: "SUBMITTED" },
                data: { status: "ACCEPTED" },
            });
            return count === 1 ? "OK" : "CHANGED";
        });

        if (result === "ROLE_TAKEN") {
            return res.status(409).json({ error: "Ta rola została już obsadzona" });
        }
        if (result === "CHANGED") {
            return res.status(409).json({ error: "Status aplikacji uległ zmianie, odśwież widok" });
        }

        return res.status(200).json({ status: "Success", data: { application: { id: app.id, status: "ACCEPTED" } } });
    } catch (err) {
        // the partial unique index "one_accepted_per_role" fired: a parallel request won
        if (err.code === "P2002") {
            return res.status(409).json({ error: "Ta rola została już obsadzona" });
        }
        console.error(err);
        return res.status(500).json({ error: "Nie udało się zaakceptować aplikacji" });
    }
};


// TALENT

const declineApplication = async (req, res) => {
    try {
        const app = await findTalentApplication(req.params.id, req.user.id);
        if (!app) return res.status(404).json({ error: "Nie znaleziono aplikacji" });

        if (!["INTERESTED", "INVITED"].includes(app.status)) {
            return res.status(409).json({ error: "Tej aplikacji nie można już odrzucić" });
        }
        if (!isOpen(app.role.casting.applicationDeadline)) {
            return res.status(400).json({ error: "Deadline tego castingu już minął" });
        }

        const { count } = await prisma.application.updateMany({
            where: { id: app.id, status: { in: ["INTERESTED", "INVITED"] } },
            data: { status: "DECLINED" },
        });
        if (count === 0) {
            return res.status(409).json({ error: "Status aplikacji uległ zmianie, odśwież widok" });
        }

        return res.status(200).json({ status: "Success", data: { application: { id: app.id, status: "DECLINED" } } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się odrzucić zaproszenia" });
    }
};

const submitApplication = async (req, res) => {
    try {
        const app = await findTalentApplication(req.params.id, req.user.id);
        if (!app) return res.status(404).json({ error: "Nie znaleziono aplikacji" });

        if (app.status !== "INVITED") {
            return res.status(409).json({ error: "Możesz wysłać się do roli tylko, jeśli status Twojej aplikacji to 'INVITED'" }); //czyli klient zaprosił i można wyslać tlyko jedną aplikację
        }
        if (!isOpen(app.role.casting.applicationDeadline)) {
            return res.status(400).json({ error: "Deadline tego castingu już minął" });
        }

        const submission = readUrl(req.body?.submissionUrl);
        const slate = readUrl(req.body?.newSlateUrl);
        if (submission.error || slate.error) {
            return res.status(400).json({
                error: "Linki muszą używać HTTPS i pochodzić z dozwolonych serwisów (YouTube, Vimeo, etalenta, Filmmakers, imgur, 7px, Google Drive)",
            });
        }
        if (app.role.requiresSelfTape && !submission.url) {
            return res.status(400).json({ error: "Ta rola wymaga nagrania scenki" });
        }

        const { count } = await prisma.application.updateMany({
            where: { id: app.id, status: "INVITED" },
            data: { status: "SUBMITTED", submissionUrl: submission.url, newSlateUrl: slate.url },
        });
        if (count === 0) {
            return res.status(409).json({ error: "Status aplikacji uległ zmianie, odśwież widok" });
        }

        return res.status(200).json({ status: "Success", data: { application: { id: app.id, status: "SUBMITTED" } } });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się wysłać aplikacji" });
    }
};


// GET /me/applications
// No ?status = history BUT IM THINKING ABOUT IT
// ?status=INVITED,INTERESTED 
const viewMyApplications = async (req, res) => {
    try {
        let statuses = LOCKED_STATUSES;

        if (req.query.status !== undefined) {
            const requested = String(req.query.status).split(",").map((s) => s.trim());
            if (!requested.every((s) => Object.values(ApplicationStatus).includes(s))) {
                return res.status(400).json({ error: "Nieprawidłowy status aplikacji" });
            }

            //talents are never told about rejections
            const set = new Set(requested.map((s) => (s === "REJECTED" ? "SUBMITTED" : s)));
            if (set.has("SUBMITTED")) set.add("REJECTED");
            statuses = [...set];
        }

        const { page, pageSize, skip, take } = getPagination(req.query);
        const where = { talentId: req.user.id, status: { in: statuses } };

        const [applications, total] = await prisma.$transaction([
            prisma.application.findMany({
                where, skip, take,
                orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
                select: {
                    id: true, status: true, submissionUrl: true, newSlateUrl: true,
                    createdAt: true, updatedAt: true,
                    role: {
                        select: {
                            id: true, name: true, type: true, feeInZl: true,
                            casting: {
                                select: {
                                    id: true, name: true, applicationDeadline: true,
                                    client: { select: { companyName: true } },
                                },
                            },
                        },
                    },
                },
            }),
            prisma.application.count({ where }),
        ]);

        const data = applications.map((a) => ({ ...a, status: publicStatus(a.status) }));

        return res.status(200).json({
            status: "Success",
            data: { applications: data },
            page, pageSize, total,
            totalPages: Math.ceil(total / pageSize),
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ error: "Nie udało się wyświetlić Twoich aplikacji" });
    }
};


export {approveInterest, rejectApplication, acceptApplication, declineApplication, submitApplication, viewMyApplications};