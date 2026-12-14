/**
 * JobRun data model (Drizzle ORM, PostgreSQL).
 * TypeScript names are camelCase; database names are snake_case (casing: "snake_case").
 * Money is stored in kobo (₦1 = 100 kobo) as integers.
 */
import { createId } from "@paralleldrive/cuid2";
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// ───────────────────────────── helpers ─────────────────────────────

const id = () => text().primaryKey().$defaultFn(() => createId());
const ts = () => timestamp({ withTimezone: true, mode: "date" });
const createdAt = () => ts().notNull().defaultNow();
const updatedAt = () => ts().notNull().defaultNow().$onUpdate(() => new Date());

// ───────────────────────────── enums ─────────────────────────────

export const role = pgEnum("role", ["STUDENT", "COMPANY", "ADMIN"]);
export const userStatus = pgEnum("user_status", ["ACTIVE", "SUSPENDED", "PENDING_DELETION"]);
export const tier = pgEnum("tier", ["FREE", "PLUS", "PRO"]);
export const verificationStatus = pgEnum("verification_status", ["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED"]);
export const memberRole = pgEnum("member_role", ["OWNER", "MEMBER"]);
export const difficulty = pgEnum("difficulty", ["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
export const simulationStatus = pgEnum("simulation_status", [
  "DRAFT",
  "SUBMITTED",
  "CHANGES_REQUESTED",
  "APPROVED",
  "PUBLISHED",
  "ARCHIVED",
]);
export const taskType = pgEnum("task_type", ["QUIZ", "WRITTEN", "FILE_UPLOAD", "LINK_CODE"]);
export const resourceKind = pgEnum("resource_kind", ["FILE", "LINK"]);
export const submissionStatus = pgEnum("submission_status", ["SUBMITTED", "PASSED", "FAILED", "REVIEWED"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "ACTIVE",
  "NON_RENEWING",
  "ATTENTION",
  "CANCELLED",
  "EXPIRED",
]);
export const paymentStatus = pgEnum("payment_status", ["PENDING", "SUCCESS", "FAILED", "REVERSED"]);
export const paymentPurpose = pgEnum("payment_purpose", ["SUBSCRIPTION", "PASS"]);
export const jobType = pgEnum("job_type", ["INTERNSHIP", "JOB"]);
export const jobStatus = pgEnum("job_status", ["DRAFT", "OPEN", "CLOSED"]);
export const applicationStatus = pgEnum("application_status", [
  "APPLIED",
  "SHORTLISTED",
  "INTERVIEW",
  "OFFERED",
  "REJECTED",
]);
export const consentType = pgEnum("consent_type", ["TERMS", "PRIVACY", "RECRUITER_VISIBILITY", "MARKETING_EMAIL"]);
export const exportStatus = pgEnum("export_status", ["PENDING", "READY", "FAILED", "EXPIRED"]);

export type Tier = (typeof tier.enumValues)[number];
export type Role = (typeof role.enumValues)[number];

// ───────────────────────────── identity ─────────────────────────────

export const users = pgTable("users", {
  id: id(),
  name: text(),
  email: text().notNull().unique(),
  emailVerified: ts(),
  image: text(),
  role: role().notNull().default("STUDENT"),
  status: userStatus().notNull().default("ACTIVE"),
  ageConfirmed: boolean().notNull().default(false), // 16+ confirmed at sign-up
  onboardedAt: ts(),
  deletionRequestedAt: ts(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Auth.js tables
export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    type: text().notNull(),
    provider: text().notNull(),
    providerAccountId: text().notNull(),
    refreshToken: text(),
    accessToken: text(),
    expiresAt: integer(),
    tokenType: text(),
    scope: text(),
    idToken: text(),
    sessionState: text(),
  },
  (t) => [uniqueIndex().on(t.provider, t.providerAccountId), index().on(t.userId)],
);

export const sessions = pgTable(
  "sessions",
  {
    sessionToken: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    expires: ts().notNull(),
  },
  (t) => [index().on(t.userId)],
);

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text().notNull(),
    token: text().notNull(),
    expires: ts().notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

export const studentProfiles = pgTable(
  "student_profiles",
  {
    id: id(),
    userId: text().notNull().unique().references(() => users.id, { onDelete: "cascade" }),
    headline: text(),
    bio: text(),
    school: text(),
    course: text(),
    graduationYear: integer(),
    state: text(), // Nigerian state of residence
    skills: text().array().notNull().default(sql`'{}'::text[]`),
    linkedinUrl: text(),
    githubUrl: text(),
    recruiterOptIn: boolean().notNull().default(false),
    portfolioSlug: text().unique(), // custom link (Pro)
    portfolioDefaultSlug: text().unique(), // always-available link, generated on first publish
    portfolioPublic: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.recruiterOptIn)],
);

export const consentRecords = pgTable(
  "consent_records",
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    type: consentType().notNull(),
    version: text().notNull(),
    grantedAt: ts().notNull().defaultNow(),
    withdrawnAt: ts(),
    ipAddress: text(),
  },
  (t) => [index().on(t.userId, t.type)],
);

// ───────────────────────────── companies ─────────────────────────────

export const companies = pgTable("companies", {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  website: text(),
  industry: text(),
  about: text(),
  logoKey: text(),
  cacNumber: text(), // Corporate Affairs Commission RC/BN number
  verificationStatus: verificationStatus().notNull().default("UNVERIFIED"),
  verificationNote: text(),
  verificationDocKey: text(),
  verifiedAt: ts(),
  verifiedById: text().references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const companyMembers = pgTable(
  "company_members",
  {
    id: id(),
    companyId: text().notNull().references(() => companies.id, { onDelete: "cascade" }),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    role: memberRole().notNull().default("MEMBER"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.companyId, t.userId), index().on(t.userId)],
);

// ───────────────────────────── content ─────────────────────────────

export const simulations = pgTable(
  "simulations",
  {
    id: id(),
    companyId: text().notNull().references(() => companies.id, { onDelete: "cascade" }),
    slug: text().notNull().unique(),
    title: text().notNull(),
    summary: text().notNull(),
    overview: text().notNull(),
    skills: text().array().notNull().default(sql`'{}'::text[]`),
    estimatedHours: integer().notNull(),
    difficulty: difficulty().notNull(),
    coverImageKey: text(),
    status: simulationStatus().notNull().default("DRAFT"),
    proposedTier: tier().notNull().default("FREE"),
    requiredTier: tier().notNull().default("FREE"), // admin's final decision
    reviewNote: text(),
    submittedAt: ts(),
    approvedAt: ts(),
    publishedAt: ts(),
    earlyAccessUntil: ts(), // before this, only Pro students see it
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.status, t.requiredTier), index().on(t.companyId)],
);

export const tierChangeLogs = pgTable(
  "tier_change_logs",
  {
    id: id(),
    simulationId: text().notNull().references(() => simulations.id, { onDelete: "cascade" }),
    fromTier: tier(),
    toTier: tier().notNull(),
    changedById: text().references(() => users.id, { onDelete: "set null" }),
    reason: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.simulationId)],
);

export const modules = pgTable(
  "modules",
  {
    id: id(),
    simulationId: text().notNull().references(() => simulations.id, { onDelete: "cascade" }),
    order: integer().notNull(),
    title: text().notNull(),
    briefing: text().notNull(),
    videoUrl: text(), // link only (YouTube / Vimeo); we don't host video
    estimatedMins: integer().notNull().default(30),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.simulationId, t.order)],
);

export const resources = pgTable("resources", {
  id: id(),
  moduleId: text().notNull().references(() => modules.id, { onDelete: "cascade" }),
  title: text().notNull(),
  kind: resourceKind().notNull(),
  url: text(), // LINK
  fileKey: text(), // FILE (private bucket key)
  mimeType: text(),
  sizeBytes: integer(),
  downloadable: boolean().notNull().default(false), // templates etc. (paid feature)
  order: integer().notNull().default(0),
});

export type FileTaskConfig = { maxMb?: number; accept?: string[] };
export type LinkTaskConfig = { hint?: string };

export const tasks = pgTable("tasks", {
  id: id(),
  moduleId: text().notNull().unique().references(() => modules.id, { onDelete: "cascade" }),
  type: taskType().notNull(),
  prompt: text().notNull(),
  modelAnswer: text(), // shown after submission (non-quiz)
  passMark: integer().notNull().default(70), // quiz %
  config: jsonb().$type<FileTaskConfig & LinkTaskConfig>().notNull().default({}),
});

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id: id(),
    taskId: text().notNull().references(() => tasks.id, { onDelete: "cascade" }),
    order: integer().notNull(),
    prompt: text().notNull(),
    explanation: text(),
    multiSelect: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex().on(t.taskId, t.order)],
);

export const quizOptions = pgTable("quiz_options", {
  id: id(),
  questionId: text().notNull().references(() => quizQuestions.id, { onDelete: "cascade" }),
  order: integer().notNull(),
  label: text().notNull(),
  isCorrect: boolean().notNull().default(false),
});

export const rubricCriteria = pgTable("rubric_criteria", {
  id: id(),
  taskId: text().notNull().references(() => tasks.id, { onDelete: "cascade" }),
  order: integer().notNull(),
  title: text().notNull(),
  description: text(),
  skill: text(), // feeds the skills report
  maxScore: integer().notNull().default(4),
});

// ───────────────────────────── learning ─────────────────────────────

export const enrollments = pgTable(
  "enrollments",
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    simulationId: text().notNull().references(() => simulations.id, { onDelete: "cascade" }),
    // Grandfathering: a later tier increase never locks out an enrolled student.
    tierAtEnrollment: tier().notNull(),
    startedAt: ts().notNull().defaultNow(),
    completedAt: ts(),
    lastModuleId: text(),
  },
  (t) => [uniqueIndex().on(t.userId, t.simulationId), index().on(t.simulationId)],
);

export const moduleProgress = pgTable(
  "module_progress",
  {
    id: id(),
    enrollmentId: text().notNull().references(() => enrollments.id, { onDelete: "cascade" }),
    moduleId: text().notNull().references(() => modules.id, { onDelete: "cascade" }),
    startedAt: ts().notNull().defaultNow(),
    completedAt: ts(),
    draft: jsonb(), // autosaved answers
  },
  (t) => [uniqueIndex().on(t.enrollmentId, t.moduleId)],
);

export const submissions = pgTable(
  "submissions",
  {
    id: id(),
    taskId: text().notNull().references(() => tasks.id, { onDelete: "cascade" }),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    attempt: integer().notNull().default(1),
    status: submissionStatus().notNull().default("SUBMITTED"),
    answers: jsonb().$type<Record<string, string[]>>(), // quiz: { questionId: optionIds }
    textAnswer: text(),
    linkUrl: text(),
    fileKey: text(),
    fileName: text(),
    scorePct: integer(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.taskId, t.userId)],
);

export const reviews = pgTable("reviews", {
  id: id(),
  submissionId: text().notNull().unique().references(() => submissions.id, { onDelete: "cascade" }),
  reviewerId: text().references(() => users.id, { onDelete: "set null" }), // null if the reviewer later deleted their account
  feedback: text(),
  totalScore: integer().notNull(),
  maxScore: integer().notNull(),
  createdAt: createdAt(),
});

export const reviewScores = pgTable(
  "review_scores",
  {
    id: id(),
    reviewId: text().notNull().references(() => reviews.id, { onDelete: "cascade" }),
    criterionId: text().notNull().references(() => rubricCriteria.id, { onDelete: "cascade" }),
    score: integer().notNull(),
  },
  (t) => [uniqueIndex().on(t.reviewId, t.criterionId)],
);

export const certificates = pgTable("certificates", {
  id: id(),
  code: text().notNull().unique(), // public verification code
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  simulationId: text().notNull().references(() => simulations.id, { onDelete: "cascade" }),
  enrollmentId: text().notNull().unique().references(() => enrollments.id, { onDelete: "cascade" }),
  holderName: text().notNull(), // frozen at issue time
  issuedAt: ts().notNull().defaultNow(),
  revokedAt: ts(),
});

// ───────────────────────────── billing ─────────────────────────────

export const plans = pgTable("plans", {
  id: id(),
  tier: tier().notNull().unique(),
  name: text().notNull(),
  description: text(),
  priceKobo: integer().notNull(), // monthly
  passPriceKobo: integer(), // one-off 30-day pass
  paystackPlanCode: text(), // PLN_xxx used for new subscriptions
  // Codes used before a price change. Existing subscribers keep renewing on these.
  previousPaystackPlanCodes: text().array().notNull().default(sql`'{}'::text[]`),
  active: boolean().notNull().default(true),
  sortOrder: integer().notNull().default(0),
  updatedAt: updatedAt(),
});

/**
 * Feature values per plan. Code reads `key`/`value`
 * ("true"/"false", "basic"/"full"/"custom_link", ...); the pricing page shows `label`.
 */
export const planFeatures = pgTable(
  "plan_features",
  {
    id: id(),
    planId: text().notNull().references(() => plans.id, { onDelete: "cascade" }),
    key: text().notNull(),
    value: text().notNull(),
    label: text().notNull(),
    sortOrder: integer().notNull().default(0),
  },
  (t) => [uniqueIndex().on(t.planId, t.key)],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    planId: text().notNull().references(() => plans.id),
    status: subscriptionStatus().notNull(),
    paystackSubCode: text().unique(), // SUB_xxx
    paystackEmailToken: text(),
    paystackCustomerCode: text(),
    currentPeriodStart: ts().notNull(),
    currentPeriodEnd: ts().notNull(),
    paystackAuthorizationCode: text(), // reusable card authorization (for scheduled downgrades)
    pendingPlanId: text().references(() => plans.id), // downgrade at period end
    pendingSubCode: text(), // Paystack subscription scheduled to start at period end
    pendingSubToken: text(),
    cancelAtPeriodEnd: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId, t.status)],
);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    userId: text().references(() => users.id, { onDelete: "set null" }),
    subscriptionId: text().references(() => subscriptions.id, { onDelete: "set null" }),
    reference: text().notNull().unique(), // Paystack reference
    purpose: paymentPurpose().notNull(),
    planTier: tier().notNull(),
    amountKobo: integer().notNull(),
    currency: text().notNull().default("NGN"),
    channel: text(), // card, bank_transfer, ussd…
    status: paymentStatus().notNull().default("PENDING"),
    receiptNumber: text().unique(),
    replacesSubscriptionId: text(), // upgrade: the subscription to cancel once this one is paid
    paidAt: ts(),
    raw: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.createdAt)],
);

export const passes = pgTable(
  "passes",
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    planId: text().notNull().references(() => plans.id),
    startsAt: ts().notNull(),
    endsAt: ts().notNull(),
    paymentId: text().notNull().unique().references(() => payments.id),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.endsAt)],
);

/** One row per processed webhook. The unique key makes handlers safe to run twice. */
export const webhookEvents = pgTable("webhook_events", {
  id: id(),
  provider: text().notNull().default("paystack"),
  eventKey: text().notNull().unique(),
  type: text().notNull(),
  payload: jsonb().notNull(),
  receivedAt: ts().notNull().defaultNow(),
  processedAt: ts(),
  error: text(),
});

// ───────────────────────────── hiring ─────────────────────────────

export const jobs = pgTable(
  "jobs",
  {
    id: id(),
    companyId: text().notNull().references(() => companies.id, { onDelete: "cascade" }),
    simulationId: text().references(() => simulations.id, { onDelete: "set null" }),
    title: text().notNull(),
    type: jobType().notNull(),
    location: text().notNull(),
    remote: boolean().notNull().default(false),
    description: text().notNull(),
    requirements: text(),
    salaryRange: text(),
    requireCompletion: boolean().notNull().default(false), // must finish the linked simulation to apply
    status: jobStatus().notNull().default("DRAFT"),
    publishedAt: ts(),
    closesAt: ts(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.status, t.type)],
);

export type StatusChange = { status: string; at: string; by: string };

export const applications = pgTable(
  "applications",
  {
    id: id(),
    jobId: text().notNull().references(() => jobs.id, { onDelete: "cascade" }),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    status: applicationStatus().notNull().default("APPLIED"),
    coverNote: text(),
    cvDocumentId: text(),
    history: jsonb().$type<StatusChange[]>().notNull().default([]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex().on(t.jobId, t.userId)],
);

export const shortlistEntries = pgTable(
  "shortlist_entries",
  {
    id: id(),
    companyId: text().notNull().references(() => companies.id, { onDelete: "cascade" }),
    userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.companyId, t.userId)],
);

// ───────────────────────────── career tools ─────────────────────────────

export const portfolioItems = pgTable("portfolio_items", {
  id: id(),
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  submissionId: text().references(() => submissions.id, { onDelete: "set null" }),
  title: text().notNull(),
  description: text(),
  url: text(),
  order: integer().notNull().default(0),
  createdAt: createdAt(),
});

export const cvDocuments = pgTable("cv_documents", {
  id: id(),
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text().notNull(),
  template: text().notNull().default("classic"),
  content: jsonb().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ───────────────────────────── platform ─────────────────────────────

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorId: text().references(() => users.id, { onDelete: "set null" }),
    action: text().notNull(), // e.g. "simulation.tier_override"
    targetType: text().notNull(),
    targetId: text().notNull(),
    data: jsonb(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.targetType, t.targetId), index().on(t.createdAt)],
);

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: ts().notNull(),
});

export const dataExportJobs = pgTable("data_export_jobs", {
  id: id(),
  userId: text().notNull().references(() => users.id, { onDelete: "cascade" }),
  status: exportStatus().notNull().default("PENDING"),
  fileKey: text(),
  expiresAt: ts(),
  createdAt: createdAt(),
});

// ───────────────────────────── relations (for db.query) ─────────────────────────────

export const portfolioItemsRelations = relations(portfolioItems, ({ one }) => ({
  user: one(users, { fields: [portfolioItems.userId], references: [users.id] }),
  submission: one(submissions, { fields: [portfolioItems.submissionId], references: [submissions.id] }),
}));

export const cvDocumentsRelations = relations(cvDocuments, ({ one }) => ({
  user: one(users, { fields: [cvDocuments.userId], references: [users.id] }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  studentProfile: one(studentProfiles),
  memberships: many(companyMembers),
  consents: many(consentRecords),
  enrollments: many(enrollments),
  subscriptions: many(subscriptions),
  passes: many(passes),
  certificates: many(certificates),
}));

export const studentProfilesRelations = relations(studentProfiles, ({ one }) => ({
  user: one(users, { fields: [studentProfiles.userId], references: [users.id] }),
}));

export const consentRecordsRelations = relations(consentRecords, ({ one }) => ({
  user: one(users, { fields: [consentRecords.userId], references: [users.id] }),
}));

export const companiesRelations = relations(companies, ({ many }) => ({
  members: many(companyMembers),
  simulations: many(simulations),
  jobs: many(jobs),
}));

export const companyMembersRelations = relations(companyMembers, ({ one }) => ({
  company: one(companies, { fields: [companyMembers.companyId], references: [companies.id] }),
  user: one(users, { fields: [companyMembers.userId], references: [users.id] }),
}));

export const simulationsRelations = relations(simulations, ({ one, many }) => ({
  company: one(companies, { fields: [simulations.companyId], references: [companies.id] }),
  modules: many(modules),
  tierChanges: many(tierChangeLogs),
  enrollments: many(enrollments),
}));

export const tierChangeLogsRelations = relations(tierChangeLogs, ({ one }) => ({
  simulation: one(simulations, { fields: [tierChangeLogs.simulationId], references: [simulations.id] }),
  changedBy: one(users, { fields: [tierChangeLogs.changedById], references: [users.id] }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(users, { fields: [auditLogs.actorId], references: [users.id] }),
}));

export const modulesRelations = relations(modules, ({ one, many }) => ({
  simulation: one(simulations, { fields: [modules.simulationId], references: [simulations.id] }),
  resources: many(resources),
  task: one(tasks),
}));

export const resourcesRelations = relations(resources, ({ one }) => ({
  module: one(modules, { fields: [resources.moduleId], references: [modules.id] }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  module: one(modules, { fields: [tasks.moduleId], references: [modules.id] }),
  submissions: many(submissions),
  questions: many(quizQuestions),
  criteria: many(rubricCriteria),
}));

export const quizQuestionsRelations = relations(quizQuestions, ({ one, many }) => ({
  task: one(tasks, { fields: [quizQuestions.taskId], references: [tasks.id] }),
  options: many(quizOptions),
}));

export const quizOptionsRelations = relations(quizOptions, ({ one }) => ({
  question: one(quizQuestions, { fields: [quizOptions.questionId], references: [quizQuestions.id] }),
}));

export const rubricCriteriaRelations = relations(rubricCriteria, ({ one }) => ({
  task: one(tasks, { fields: [rubricCriteria.taskId], references: [tasks.id] }),
}));

export const enrollmentsRelations = relations(enrollments, ({ one, many }) => ({
  user: one(users, { fields: [enrollments.userId], references: [users.id] }),
  simulation: one(simulations, { fields: [enrollments.simulationId], references: [simulations.id] }),
  progress: many(moduleProgress),
  certificate: one(certificates, { fields: [enrollments.id], references: [certificates.enrollmentId] }),
}));

export const certificatesRelations = relations(certificates, ({ one }) => ({
  user: one(users, { fields: [certificates.userId], references: [users.id] }),
  simulation: one(simulations, { fields: [certificates.simulationId], references: [simulations.id] }),
}));

export const plansRelations = relations(plans, ({ many }) => ({
  features: many(planFeatures),
}));

export const planFeaturesRelations = relations(planFeatures, ({ one }) => ({
  plan: one(plans, { fields: [planFeatures.planId], references: [plans.id] }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, { fields: [subscriptions.userId], references: [users.id] }),
  plan: one(plans, { fields: [subscriptions.planId], references: [plans.id] }),
}));

export const passesRelations = relations(passes, ({ one }) => ({
  user: one(users, { fields: [passes.userId], references: [users.id] }),
  plan: one(plans, { fields: [passes.planId], references: [plans.id] }),
}));

export const jobsRelations = relations(jobs, ({ one, many }) => ({
  company: one(companies, { fields: [jobs.companyId], references: [companies.id] }),
  simulation: one(simulations, { fields: [jobs.simulationId], references: [simulations.id] }),
  applications: many(applications),
}));

export const applicationsRelations = relations(applications, ({ one }) => ({
  job: one(jobs, { fields: [applications.jobId], references: [jobs.id] }),
  user: one(users, { fields: [applications.userId], references: [users.id] }),
}));

export const shortlistEntriesRelations = relations(shortlistEntries, ({ one }) => ({
  company: one(companies, { fields: [shortlistEntries.companyId], references: [companies.id] }),
  user: one(users, { fields: [shortlistEntries.userId], references: [users.id] }),
}));

export const moduleProgressRelations = relations(moduleProgress, ({ one }) => ({
  enrollment: one(enrollments, { fields: [moduleProgress.enrollmentId], references: [enrollments.id] }),
  module: one(modules, { fields: [moduleProgress.moduleId], references: [modules.id] }),
}));

export const submissionsRelations = relations(submissions, ({ one }) => ({
  task: one(tasks, { fields: [submissions.taskId], references: [tasks.id] }),
  user: one(users, { fields: [submissions.userId], references: [users.id] }),
  review: one(reviews, { fields: [submissions.id], references: [reviews.submissionId] }),
}));

export const reviewsRelations = relations(reviews, ({ one, many }) => ({
  submission: one(submissions, { fields: [reviews.submissionId], references: [submissions.id] }),
  reviewer: one(users, { fields: [reviews.reviewerId], references: [users.id] }),
  scores: many(reviewScores),
}));

export const reviewScoresRelations = relations(reviewScores, ({ one }) => ({
  review: one(reviews, { fields: [reviewScores.reviewId], references: [reviews.id] }),
  criterion: one(rubricCriteria, { fields: [reviewScores.criterionId], references: [rubricCriteria.id] }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  user: one(users, { fields: [payments.userId], references: [users.id] }),
  subscription: one(subscriptions, { fields: [payments.subscriptionId], references: [subscriptions.id] }),
}));
