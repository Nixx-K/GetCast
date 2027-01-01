
// Test data for GET /me/notifications - this is a generated file folks :-(((
// //
//   node scripts/notificationEndpointTestData.js create                      two test castings for Pepsi
//   node scripts/notificationEndpointTestData.js deadline <castingId> <min>  set a deadline to "now + <min> minutes"
//                                                                    (negative = already expired)
//   node scripts/notificationEndpointTestData.js cleanup                     delete all "[TEST]" castings of Pepsi
//tho lowkey don't see a point, let them be


import dotenv from "dotenv";
dotenv.config({ path: "../.env" });
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const CLIENT_EMAIL = process.env.TEST_CLIENT_EMAIL ?? "pepsi1@mail.com";
const TEST_PREFIX = "[TEST]";
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const [command, arg1, arg2] = process.argv.slice(2);

const getClient = async () => {
    const client = await prisma.clientProfile.findFirst({
        where: { user: { email: CLIENT_EMAIL } },
    });
    if (!client) throw new Error(`Nie znaleziono profilu klienta dla ${CLIENT_EMAIL}`);
    return client;
};


const roles = (shootingDay) => ({
    create: [
        {
            type: "LEAD",
            name: "Testowa rola z nagraniem",
            gender: "FEMALE",
            ageFrom: 20,
            ageTo: 35,
            description: "Rola testowa wymagająca nagrania scenki.",
            feeInZl: 5000,
            shootingDays: [shootingDay],
            requiresSelfTape: true,
            sceneDescription: "Wchodzisz do kawiarni, zamawiasz napój i uśmiechasz się do kamery. Maks. 30 sekund.",
        },
        {
            type: "ENSEMBLE",
            name: "Testowa rola bez nagrania",
            ageFrom: 18,
            ageTo: 50,
            description: "Rola testowa, do której wystarczy profil.",
            feeInZl: 1500,
            shootingDays: [shootingDay],
            requiresSelfTape: false,
        },
    ],
});

const createTestCastings = async () => {
    const client = await getClient();
    const now = Date.now();

    const definitions = [
        {
            name: `${TEST_PREFIX} Deadline za 30 minut`,
            description: "Casting testowy: deadline za pół godziny (powiadomienie DEADLINE_SOON).",
            applicationDeadline: new Date(now + 30 * MINUTE),
            shootingDay: new Date(now + 10 * DAY),
        },
        {
            name: `${TEST_PREFIX} Deadline za 7 dni`,
            description: "Casting testowy: deadline za tydzień (np. do testu ROLE_LANDED i zwykłych aplikacji).",
            applicationDeadline: new Date(now + 7 * DAY),
            shootingDay: new Date(now + 20 * DAY),
        },
    ];

    for (const { shootingDay, ...d } of definitions) {
        const casting = await prisma.casting.create({
            data: {
                ...d,
                clientId: client.userId,
                clientIndustry: client.industry,
                conflictWindowMonths: 12,
                roles: roles(shootingDay),
            },
            include: { roles: { select: { id: true, name: true } } },
        });

        console.log(`\n${casting.name}`);
        console.log(`  casting id: ${casting.id}`);
        console.log(`  deadline:   ${casting.applicationDeadline.toISOString()}`);
        casting.roles.forEach((r) => console.log(`  role "${r.name}": ${r.id}`));
    }
};

const setDeadline = async () => {
    const minutes = Number(arg2);
    if (!arg1 || !Number.isInteger(minutes)) {
        throw new Error("Użycie: node scripts/notificationTestData.js deadline <castingId> <minuty>");
    }
    const client = await getClient();
    const { count } = await prisma.casting.updateMany({
        where: { id: arg1, clientId: client.userId },
        data: { applicationDeadline: new Date(Date.now() + minutes * MINUTE) },
    });
    console.log(count === 1 ? `Deadline ustawiony na teraz + ${minutes} min` : "Nie znaleziono castingu tego klienta");
};

const cleanup = async () => {
    const client = await getClient();
    const { count } = await prisma.casting.deleteMany({
        where: { clientId: client.userId, name: { startsWith: TEST_PREFIX } },
    });
    console.log(`Usunięto ${count} castingów testowych (role i aplikacje razem z nimi)`);
};

const commands = { create: createTestCastings, deadline: setDeadline, cleanup };

try {
    if (!commands[command]) {
        throw new Error("Komenda: create | deadline <castingId> <minuty> | cleanup");
    }
    await commands[command]();
} catch (err) {
    console.error(err.message);
    process.exitCode = 1;
} finally {
    await prisma.$disconnect();
}