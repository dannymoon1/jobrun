/**
 * Development seed. WIPES the database and loads fictional companies,
 * simulations, plans and one test account per role and tier.
 *
 *   npm run db:seed
 *
 * Test accounts all use @test.jobrun.dev and work with the dev login
 * (ENABLE_DEV_LOGIN=true) on the sign-in page.
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as s from "../src/db/schema";
import { companies, features, pendingCompany, plans, simulations, submittedSimulation, type SeedSim } from "./seed-content";
import { writeSeedFiles } from "./seed-files";

if (process.env.NODE_ENV === "production" && process.env.SEED_FORCE !== "true") {
  console.error("Refusing to seed in production (it wipes data). Set SEED_FORCE=true if you really mean it.");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const db = drizzle(pool, { schema: s, casing: "snake_case" });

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

type TierName = "FREE" | "PLUS" | "PRO";

async function wipe() {
  const { rows } = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  if (rows.length) {
    await db.execute(sql.raw(`TRUNCATE ${rows.map((r) => `"public"."${r.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`));
  }
}

async function seedPlans() {
  const ids = {} as Record<TierName, string>;
  for (const [i, p] of plans.entries()) {
    const [plan] = await db.insert(s.plans).values({ ...p }).returning({ id: s.plans.id });
    await db.insert(s.planFeatures).values(
      features.map((f, order) => ({
        planId: plan.id,
        key: f.key,
        value: f.values[i],
        label: f.labels?.[i] ?? f.label,
        sortOrder: order,
      })),
    );
    ids[p.tier] = plan.id;
  }
  return ids;
}

async function user(email: string, name: string, role: "STUDENT" | "COMPANY" | "ADMIN") {
  const [u] = await db
    .insert(s.users)
    .values({ email, name, role, emailVerified: now, ageConfirmed: true, onboardedAt: now })
    .returning({ id: s.users.id });
  if (role !== "ADMIN") {
    await db.insert(s.consentRecords).values([
      { userId: u.id, type: "TERMS", version: "2026-12-01" },
      { userId: u.id, type: "PRIVACY", version: "2026-12-01" },
    ]);
  }
  return u;
}

async function createSimulation(sim: SeedSim, companyId: string, adminId: string) {
  const published = sim.status === "PUBLISHED";
  const [row] = await db
    .insert(s.simulations)
    .values({
      companyId,
      slug: sim.slug,
      title: sim.title,
      summary: sim.summary,
      overview: sim.overview,
      skills: sim.skills,
      estimatedHours: sim.hours,
      difficulty: sim.difficulty,
      status: sim.status,
      proposedTier: sim.proposedTier,
      requiredTier: published ? sim.requiredTier : sim.proposedTier,
      submittedAt: daysFromNow(-30),
      approvedAt: published ? daysFromNow(-28) : null,
      publishedAt: published ? daysFromNow(-28) : null,
    })
    .returning({ id: s.simulations.id });

  if (published) {
    await db.insert(s.tierChangeLogs).values({
      simulationId: row.id,
      fromTier: sim.proposedTier,
      toTier: sim.requiredTier,
      changedById: adminId,
      reason: sim.proposedTier === sim.requiredTier ? "Approved as proposed" : "Depth and length fit the Pro tier",
    });
  }

  for (const [i, m] of sim.modules.entries()) {
    const [mod] = await db
      .insert(s.modules)
      .values({
        simulationId: row.id,
        order: i + 1,
        title: m.title,
        briefing: m.briefing,
        videoUrl: m.videoUrl,
        estimatedMins: m.mins,
      })
      .returning({ id: s.modules.id });

    if (m.resources.length) {
      await db.insert(s.resources).values(
        m.resources.map((r, order) => ({
          moduleId: mod.id,
          title: r.title,
          kind: r.file ? ("FILE" as const) : ("LINK" as const),
          url: r.url,
          fileKey: r.file,
          mimeType: r.file ? (r.file.endsWith(".csv") ? "text/csv" : "application/pdf") : null,
          sizeBytes: r.file ? 2048 : null,
          downloadable: Boolean(r.downloadable),
          order,
        })),
      );
    }

    const t = m.task;
    const [task] = await db
      .insert(s.tasks)
      .values({
        moduleId: mod.id,
        type: t.type,
        prompt: t.prompt,
        modelAnswer: t.type === "QUIZ" ? null : t.modelAnswer,
        config: t.type === "QUIZ" ? {} : (t.config ?? {}),
      })
      .returning({ id: s.tasks.id });

    if (t.type === "QUIZ") {
      for (const [qi, q] of t.quiz.entries()) {
        const [question] = await db
          .insert(s.quizQuestions)
          .values({ taskId: task.id, order: qi + 1, prompt: q.q, explanation: q.explain, multiSelect: q.correct.length > 1 })
          .returning({ id: s.quizQuestions.id });
        await db.insert(s.quizOptions).values(
          q.options.map((label, oi) => ({ questionId: question.id, order: oi + 1, label, isCorrect: q.correct.includes(oi) })),
        );
      }
    } else {
      await db.insert(s.rubricCriteria).values(
        t.rubric.map(([title, description, skill], ci) => ({ taskId: task.id, order: ci + 1, title, description, skill })),
      );
    }
  }
  return row.id;
}

async function main() {
  await wipe();
  const planIds = await seedPlans();
  const admin = await user(TEST_USERS.admin, "Ada Admin", "ADMIN");

  // Companies and their owners
  const companyIds: Record<string, string> = {};
  for (const c of companies) {
    const owner = await user(TEST_USERS[c.key], `${c.name} Recruiter`, "COMPANY");
    const [company] = await db
      .insert(s.companies)
      .values({
        name: c.name,
        slug: c.slug,
        industry: c.industry,
        website: c.website,
        cacNumber: c.cacNumber,
        about: c.about,
        verificationStatus: "VERIFIED",
        verifiedAt: daysFromNow(-40),
        verifiedById: admin.id,
      })
      .returning({ id: s.companies.id });
    await db.insert(s.companyMembers).values({ companyId: company.id, userId: owner.id, role: "OWNER" });
    companyIds[c.key] = company.id;
  }
  const owodeOwner = await user(TEST_USERS.owode, "Owode Agritech Founder", "COMPANY");
  const [owode] = await db
    .insert(s.companies)
    .values({
      name: pendingCompany.name,
      slug: pendingCompany.slug,
      industry: pendingCompany.industry,
      website: pendingCompany.website,
      cacNumber: pendingCompany.cacNumber,
      about: pendingCompany.about,
      verificationStatus: "PENDING",
      verificationDocKey: "seed/owode/cac-certificate.pdf",
    })
    .returning({ id: s.companies.id });
  await db.insert(s.companyMembers).values({ companyId: owode.id, userId: owodeOwner.id, role: "OWNER" });

  // Simulations
  const simIds: Record<string, string> = {};
  for (const sim of simulations) simIds[sim.slug] = await createSimulation(sim, companyIds[sim.company], admin.id);
  await createSimulation(submittedSimulation, companyIds[submittedSimulation.company], admin.id);

  // Students: one per tier, a pass holder and an expired subscriber
  async function student(email: string, name: string, profile: Partial<typeof s.studentProfiles.$inferInsert>) {
    const u = await user(email, name, "STUDENT");
    await db.insert(s.studentProfiles).values({ userId: u.id, ...profile });
    return u;
  }
  const free = await student(TEST_USERS.free, "Chidi Okeke", { school: "University of Nigeria, Nsukka", course: "Economics", state: "Enugu", recruiterOptIn: true });
  const plus = await student(TEST_USERS.plus, "Amaka Eze", { school: "University of Lagos", course: "Mass Communication", state: "Lagos", recruiterOptIn: true });
  const pro = await student(TEST_USERS.pro, "Tunde Bakare", { school: "Obafemi Awolowo University", course: "Computer Science", state: "Osun", recruiterOptIn: true, portfolioSlug: "tunde-bakare", portfolioDefaultSlug: "tunde-bakare-7c1d", portfolioPublic: true });
  const pass = await student(TEST_USERS.pass, "Hauwa Musa", { school: "Ahmadu Bello University", course: "Accounting", state: "Kaduna" });
  const expired = await student(TEST_USERS.expired, "Ifeoma Nwosu", { school: "Covenant University", course: "Business Admin", state: "Ogun" });

  async function subscribe(userId: string, t: "PLUS" | "PRO", start: Date, end: Date, status: "ACTIVE" | "EXPIRED", ref: string) {
    const [sub] = await db
      .insert(s.subscriptions)
      .values({
        userId,
        planId: planIds[t],
        status,
        paystackSubCode: `SUB_seed_${ref}`,
        paystackCustomerCode: `CUS_seed_${ref}`,
        currentPeriodStart: start,
        currentPeriodEnd: end,
      })
      .returning({ id: s.subscriptions.id });
    await db.insert(s.payments).values({
      userId,
      subscriptionId: sub.id,
      reference: `seed_${ref}`,
      purpose: "SUBSCRIPTION",
      planTier: t,
      amountKobo: plans.find((p) => p.tier === t)!.priceKobo,
      channel: "card",
      status: "SUCCESS",
      receiptNumber: `JR-SEED-${ref.toUpperCase()}`,
      paidAt: start,
    });
  }
  await subscribe(plus.id, "PLUS", daysFromNow(-10), daysFromNow(20), "ACTIVE", "plus1");
  await subscribe(pro.id, "PRO", daysFromNow(-5), daysFromNow(25), "ACTIVE", "pro1");
  await subscribe(expired.id, "PLUS", daysFromNow(-40), daysFromNow(-10), "EXPIRED", "exp1");

  const [passPayment] = await db
    .insert(s.payments)
    .values({
      userId: pass.id,
      reference: "seed_pass1",
      purpose: "PASS",
      planTier: "PLUS",
      amountKobo: 5_000_00,
      channel: "bank_transfer",
      status: "SUCCESS",
      receiptNumber: "JR-SEED-PASS1",
      paidAt: daysFromNow(-3),
    })
    .returning({ id: s.payments.id });
  await db.insert(s.passes).values({
    userId: pass.id,
    planId: planIds.PLUS,
    startsAt: daysFromNow(-3),
    endsAt: daysFromNow(27),
    paymentId: passPayment.id,
  });

  // Enrolments that exercise the locking rules:
  //  - expired student finished one Plus sim (stays open) and left another unfinished (locks)
  //  - free student completed a free sim (has a certificate)
  async function enrol(userId: string, slug: string, t: TierName, completed: boolean, modulesDone = completed ? 99 : 0) {
    const [e] = await db
      .insert(s.enrollments)
      .values({
        userId,
        simulationId: simIds[slug],
        tierAtEnrollment: t,
        startedAt: daysFromNow(-20),
        completedAt: completed ? daysFromNow(-12) : null,
      })
      .returning({ id: s.enrollments.id });
    // Progress rows so dashboards show realistic "x of y done".
    const mods = await db.query.modules.findMany({
      where: (m, { eq }) => eq(m.simulationId, simIds[slug]),
      orderBy: (m, { asc }) => asc(m.order),
      columns: { id: true },
    });
    const done = mods.slice(0, modulesDone);
    if (done.length) {
      await db.insert(s.moduleProgress).values(done.map((m) => ({ enrollmentId: e.id, moduleId: m.id, completedAt: daysFromNow(-13) })));
    }
    return e;
  }
  const freeDone = await enrol(free.id, "ferrow-customer-onboarding", "FREE", true);
  await db.insert(s.certificates).values({
    code: "JR-DEMO-FREE1",
    userId: free.id,
    simulationId: simIds["ferrow-customer-onboarding"],
    enrollmentId: freeDone.id,
    holderName: "Chidi Okeke",
    issuedAt: daysFromNow(-12),
  });
  const expDone = await enrol(expired.id, "brightcast-social-launch", "PLUS", true);
  await db.insert(s.certificates).values({
    code: "JR-DEMO-EXP1",
    userId: expired.id,
    simulationId: simIds["brightcast-social-launch"],
    enrollmentId: expDone.id,
    holderName: "Ifeoma Nwosu",
    issuedAt: daysFromNow(-15),
  });
  await enrol(expired.id, "tolani-supply-chain-analysis", "PLUS", false, 1); // 1 of 3 done, then the plan lapsed
  await enrol(plus.id, "tolani-last-mile-routing", "FREE", false, 1);
  await enrol(pro.id, "brightcast-frontend-landing", "PRO", false);

  // Some assessed work so skills reports and dashboards have data
  async function taskOf(slug: string, order: number) {
    const m = await db.query.modules.findFirst({ where: (x, { and, eq }) => and(eq(x.simulationId, simIds[slug]), eq(x.order, order)), with: { task: { with: { criteria: true } } } });
    return m!.task!;
  }
  const feQuiz = await taskOf("brightcast-frontend-landing", 1);
  await db.insert(s.submissions).values({ taskId: feQuiz.id, userId: pro.id, status: "PASSED", scorePct: 100, answers: {} });
  const lmWritten = await taskOf("tolani-last-mile-routing", 3);
  const [plusSub] = await db
    .insert(s.submissions)
    .values({ taskId: lmWritten.id, userId: plus.id, status: "REVIEWED", textAnswer: "Yaba before 9am, Surulere late morning, Ikeja after 1pm. Two failed-delivery buffers." })
    .returning({ id: s.submissions.id });
  const tolaniOwner = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, TEST_USERS.tolani) });
  const scores = lmWritten.criteria.map((c, i) => ({ criterionId: c.id, score: [4, 3, 2][i] ?? 3 }));
  const [rev] = await db
    .insert(s.reviews)
    .values({ submissionId: plusSub.id, reviewerId: tolaniOwner!.id, feedback: "Sensible order. Say more about the 2–4pm windows.", totalScore: scores.reduce((a, x) => a + x.score, 0), maxScore: lmWritten.criteria.reduce((a, c) => a + c.maxScore, 0) })
    .returning({ id: s.reviews.id });
  await db.insert(s.reviewScores).values(scores.map((x) => ({ ...x, reviewId: rev.id })));

  // Student skills for recruiter search
  const setSkills = (userId: string, skills: string[], headline: string) =>
    db.update(s.studentProfiles).set({ skills, headline }).where(sql`${s.studentProfiles.userId} = ${userId}`);
  await setSkills(free.id, ["Customer service", "Excel", "KYC"], "Economics graduate interested in banking operations");
  await setSkills(plus.id, ["Copywriting", "Social media", "Research"], "Mass Comm student who loves storytelling");
  await setSkills(pro.id, ["JavaScript", "HTML & CSS", "Git", "Financial analysis"], "CS student building fast websites");
  await setSkills(pass.id, ["Accounting", "Excel"], "Accounting student");

  // Open roles, linked to simulations
  const job = async (company: string, simSlug: string | null, v: Partial<typeof s.jobs.$inferInsert> & { title: string; type: "INTERNSHIP" | "JOB" }) => {
    const [j] = await db
      .insert(s.jobs)
      .values({
        companyId: companyIds[company], simulationId: simSlug ? simIds[simSlug] : null, location: "Lagos", status: "OPEN",
        publishedAt: daysFromNow(-7), closesAt: daysFromNow(30),
        description: "Join a small, friendly team. You'll learn fast, get real responsibility, and work with experienced colleagues who want you to succeed.",
        ...v,
      })
      .returning({ id: s.jobs.id });
    return j.id;
  };
  const ferrowJob = await job("ferrow", "ferrow-customer-onboarding", { title: "Graduate Trainee: Retail Banking", type: "JOB", salaryRange: "₦250,000–₦320,000/month", requirements: "Any degree, NYSC completed or exempt." });
  const tolaniJob = await job("tolani", "tolani-last-mile-routing", { title: "Operations Intern (6 months)", type: "INTERNSHIP", requireCompletion: true, salaryRange: "₦120,000/month stipend" });
  await job("brightcast", "brightcast-frontend-landing", { title: "Junior Frontend Developer", type: "JOB", remote: true, location: "Lagos (hybrid)" });
  await job("brightcast", null, { title: "Social Media Intern", type: "INTERNSHIP", status: "DRAFT", publishedAt: null });

  const apply = (jobId: string, userId: string, status: "APPLIED" | "SHORTLISTED", note: string) =>
    db.insert(s.applications).values({
      jobId, userId, status, coverNote: note,
      history: [{ status: "APPLIED", at: daysFromNow(-3).toISOString(), by: userId }, ...(status !== "APPLIED" ? [{ status, at: daysFromNow(-1).toISOString(), by: "seed" }] : [])],
    });
  await apply(ferrowJob, free.id, "SHORTLISTED", "I completed your KYC simulation and loved the case work.");
  await apply(tolaniJob, plus.id, "APPLIED", "I'm organised and know Lagos traffic well.");

  const fileKeys = [...simulations, submittedSimulation]
    .flatMap((x) => x.modules.flatMap((m) => m.resources.map((r) => r.file)))
    .filter((k): k is string => Boolean(k));
  await writeSeedFiles([...fileKeys, "seed/owode/cac-certificate.pdf"]);

  console.log("Seeded:", {
    users: await db.$count(s.users),
    companies: await db.$count(s.companies),
    simulations: await db.$count(s.simulations),
    plans: await db.$count(s.plans),
  });
  console.log("Test logins:", Object.values(TEST_USERS).join(", "));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
