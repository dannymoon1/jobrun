/**
 * Development seed. Wipes the database and loads fictional companies,
 * simulations, plans and one test account per role and tier.
 *
 *   npm run db:seed
 *
 * Test accounts all use @test.jobrun.dev and can be used with the dev login
 * (ENABLE_DEV_LOGIN=true) on the sign-in page.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { companies, features, pendingCompany, plans, simulations, submittedSimulation, type SeedSim } from "./seed-content";

if (process.env.NODE_ENV === "production" && process.env.SEED_FORCE !== "true") {
  console.error("Refusing to seed in production (it wipes data). Set SEED_FORCE=true if you really mean it.");
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const daysFromNow = (n: number) => new Date(now.getTime() + n * DAY);

export const TEST_USERS = {
  admin: "admin@test.jobrun.dev",
  ferrow: "ferrow@test.jobrun.dev",
  tolani: "tolani@test.jobrun.dev",
  brightcast: "brightcast@test.jobrun.dev",
  owode: "owode@test.jobrun.dev",
  free: "free@test.jobrun.dev",
  plus: "plus@test.jobrun.dev",
  pro: "pro@test.jobrun.dev",
  pass: "pass@test.jobrun.dev",
  expired: "expired@test.jobrun.dev",
} as const;

async function wipe() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"public"."${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  }
}

async function seedPlans() {
  const ids: Record<string, string> = {};
  for (const [i, p] of plans.entries()) {
    const plan = await db.plan.create({
      data: {
        ...p,
        features: {
          create: features.map((f, order) => ({
            key: f.key,
            value: f.values[i],
            label: f.labels?.[i] ?? f.label,
            sortOrder: order,
          })),
        },
      },
    });
    ids[p.tier] = plan.id;
  }
  return ids as Record<"FREE" | "PLUS" | "PRO", string>;
}

async function user(email: string, name: string, role: "STUDENT" | "COMPANY" | "ADMIN", extra: Partial<Prisma.UserCreateInput> = {}) {
  return db.user.create({
    data: {
      email,
      name,
      role,
      emailVerified: now,
      ageConfirmed: true,
      onboardedAt: now,
      consents:
        role === "ADMIN"
          ? undefined
          : { create: [{ type: "TERMS", version: "2026-12-01" }, { type: "PRIVACY", version: "2026-12-01" }] },
      ...extra,
    },
  });
}

async function createSimulation(s: SeedSim, companyId: string, adminId: string) {
  const published = s.status === "PUBLISHED";
  const sim = await db.simulation.create({
    data: {
      companyId,
      slug: s.slug,
      title: s.title,
      summary: s.summary,
      overview: s.overview,
      skills: s.skills,
      estimatedHours: s.hours,
      difficulty: s.difficulty,
      status: s.status,
      proposedTier: s.proposedTier,
      requiredTier: published ? s.requiredTier : s.proposedTier,
      submittedAt: daysFromNow(-30),
      approvedAt: published ? daysFromNow(-28) : null,
      publishedAt: published ? daysFromNow(-28) : null,
    },
  });

  if (published) {
    await db.tierChangeLog.create({
      data: {
        simulationId: sim.id,
        fromTier: s.proposedTier,
        toTier: s.requiredTier,
        changedById: adminId,
        reason: s.proposedTier === s.requiredTier ? "Approved as proposed" : "Depth and length fit the Pro tier",
      },
    });
  }

  for (const [i, m] of s.modules.entries()) {
    const t = m.task;
    await db.module.create({
      data: {
        simulationId: sim.id,
        order: i + 1,
        title: m.title,
        briefing: m.briefing,
        videoUrl: m.videoUrl,
        estimatedMins: m.mins,
        resources: {
          create: m.resources.map((r, order) => ({
            title: r.title,
            kind: r.file ? "FILE" : "LINK",
            url: r.url,
            fileKey: r.file,
            downloadable: Boolean(r.downloadable),
            order,
          })),
        },
        task: {
          create:
            t.type === "QUIZ"
              ? {
                  type: "QUIZ",
                  prompt: t.prompt,
                  questions: {
                    create: t.quiz.map((q, qi) => ({
                      order: qi + 1,
                      prompt: q.q,
                      explanation: q.explain,
                      multiSelect: q.correct.length > 1,
                      options: { create: q.options.map((label, oi) => ({ order: oi + 1, label, isCorrect: q.correct.includes(oi) })) },
                    })),
                  },
                }
              : {
                  type: t.type,
                  prompt: t.prompt,
                  modelAnswer: t.modelAnswer,
                  config: (t.config ?? {}) as Prisma.InputJsonValue,
                  rubric: {
                    create: {
                      criteria: {
                        create: t.rubric.map(([title, description, skill], ci) => ({ order: ci + 1, title, description, skill })),
                      },
                    },
                  },
                },
        },
      },
    });
  }
  return sim;
}

async function main() {
  await wipe();
  const planIds = await seedPlans();

  const admin = await user(TEST_USERS.admin, "Ada Admin", "ADMIN");

  // Companies + owners
  const companyIds: Record<string, string> = {};
  for (const c of companies) {
    const owner = await user(TEST_USERS[c.key], `${c.name} Recruiter`, "COMPANY");
    const company = await db.company.create({
      data: {
        name: c.name,
        slug: c.slug,
        industry: c.industry,
        website: c.website,
        cacNumber: c.cacNumber,
        about: c.about,
        verificationStatus: "VERIFIED",
        verifiedAt: daysFromNow(-40),
        verifiedById: admin.id,
        members: { create: { userId: owner.id, role: "OWNER" } },
      },
    });
    companyIds[c.key] = company.id;
  }
  const owodeOwner = await user(TEST_USERS.owode, "Owode Agritech Founder", "COMPANY");
  await db.company.create({
    data: {
      name: pendingCompany.name,
      slug: pendingCompany.slug,
      industry: pendingCompany.industry,
      website: pendingCompany.website,
      cacNumber: pendingCompany.cacNumber,
      about: pendingCompany.about,
      verificationStatus: "PENDING",
      verificationDocKey: "seed/owode/cac-certificate.pdf",
      members: { create: { userId: owodeOwner.id, role: "OWNER" } },
    },
  });

  // Simulations
  const simIds: Record<string, string> = {};
  for (const s of simulations) simIds[s.slug] = (await createSimulation(s, companyIds[s.company], admin.id)).id;
  await createSimulation(submittedSimulation, companyIds[submittedSimulation.company], admin.id);

  // Students: one per tier, plus a pass holder and an expired subscriber.
  const student = (email: string, name: string, profile: Partial<Prisma.StudentProfileCreateWithoutUserInput>) =>
    user(email, name, "STUDENT", { studentProfile: { create: { skills: [], ...profile } } });

  const free = await student(TEST_USERS.free, "Chidi Okeke", { school: "University of Nigeria, Nsukka", course: "Economics", state: "Enugu", recruiterOptIn: true });
  const plus = await student(TEST_USERS.plus, "Amaka Eze", { school: "University of Lagos", course: "Mass Communication", state: "Lagos", recruiterOptIn: true });
  const pro = await student(TEST_USERS.pro, "Tunde Bakare", { school: "Obafemi Awolowo University", course: "Computer Science", state: "Osun", recruiterOptIn: true, portfolioSlug: "tunde-bakare", portfolioPublic: true });
  const pass = await student(TEST_USERS.pass, "Hauwa Musa", { school: "Ahmadu Bello University", course: "Accounting", state: "Kaduna", recruiterOptIn: false });
  const expired = await student(TEST_USERS.expired, "Ifeoma Nwosu", { school: "Covenant University", course: "Business Admin", state: "Ogun", recruiterOptIn: false });

  // Subscriptions & payments
  async function subscribe(userId: string, tier: "PLUS" | "PRO", start: Date, end: Date, status: "ACTIVE" | "EXPIRED", ref: string) {
    const sub = await db.subscription.create({
      data: {
        userId,
        planId: planIds[tier],
        status,
        paystackSubCode: `SUB_seed_${ref}`,
        paystackCustomerCode: `CUS_seed_${ref}`,
        currentPeriodStart: start,
        currentPeriodEnd: end,
      },
    });
    await db.payment.create({
      data: {
        userId,
        subscriptionId: sub.id,
        reference: `seed_${ref}`,
        purpose: "SUBSCRIPTION",
        planTier: tier,
        amountKobo: plans.find((p) => p.tier === tier)!.priceKobo,
        channel: "card",
        status: "SUCCESS",
        receiptNumber: `JR-SEED-${ref.toUpperCase()}`,
        paidAt: start,
      },
    });
  }
  await subscribe(plus.id, "PLUS", daysFromNow(-10), daysFromNow(20), "ACTIVE", "plus1");
  await subscribe(pro.id, "PRO", daysFromNow(-5), daysFromNow(25), "ACTIVE", "pro1");
  await subscribe(expired.id, "PLUS", daysFromNow(-40), daysFromNow(-10), "EXPIRED", "exp1");

  const passPayment = await db.payment.create({
    data: {
      userId: pass.id,
      reference: "seed_pass1",
      purpose: "PASS",
      planTier: "PLUS",
      amountKobo: 5_000_00,
      channel: "bank_transfer",
      status: "SUCCESS",
      receiptNumber: "JR-SEED-PASS1",
      paidAt: daysFromNow(-3),
    },
  });
  await db.pass.create({
    data: { userId: pass.id, planId: planIds.PLUS, startsAt: daysFromNow(-3), endsAt: daysFromNow(27), paymentId: passPayment.id },
  });

  // Enrolments that exercise the locking rules:
  //  - expired student finished one Plus sim (stays open) and left another unfinished (locks)
  //  - free student completed a free sim (has a certificate)
  const enrol = (userId: string, slug: string, tier: "FREE" | "PLUS" | "PRO", completed: boolean) =>
    db.enrollment.create({
      data: {
        userId,
        simulationId: simIds[slug],
        tierAtEnrollment: tier,
        startedAt: daysFromNow(-20),
        completedAt: completed ? daysFromNow(-12) : null,
      },
    });

  const freeDone = await enrol(free.id, "ferrow-customer-onboarding", "FREE", true);
  await db.certificate.create({
    data: {
      code: "JR-DEMO-FREE1",
      userId: free.id,
      simulationId: simIds["ferrow-customer-onboarding"],
      enrollmentId: freeDone.id,
      holderName: "Chidi Okeke",
      issuedAt: daysFromNow(-12),
    },
  });
  const expDone = await enrol(expired.id, "brightcast-social-launch", "PLUS", true);
  await db.certificate.create({
    data: {
      code: "JR-DEMO-EXP1",
      userId: expired.id,
      simulationId: simIds["brightcast-social-launch"],
      enrollmentId: expDone.id,
      holderName: "Ifeoma Nwosu",
      issuedAt: daysFromNow(-15),
    },
  });
  await enrol(expired.id, "tolani-supply-chain-analysis", "PLUS", false);
  await enrol(plus.id, "tolani-last-mile-routing", "FREE", false);
  await enrol(pro.id, "brightcast-frontend-landing", "PRO", false);

  const counts = {
    users: await db.user.count(),
    companies: await db.company.count(),
    simulations: await db.simulation.count(),
    published: await db.simulation.count({ where: { status: "PUBLISHED" } }),
    plans: await db.plan.count(),
  };
  console.log("Seeded:", counts);
  console.log("Test logins:", Object.values(TEST_USERS).join(", "));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
