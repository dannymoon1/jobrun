import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { existsSync } from "node:fs";
import path from "node:path";
import { db } from "@/db";
import { auditLogs, modules, resources, simulations, tasks } from "@/db/schema";
import type { Actor } from "@/lib/auth/actor";
import * as b from "@/server/simulations";
import { actor, expectUserError, fakeFile } from "./helpers/actors";
import { placeholderPdf } from "../db/seed-files";

const overview = {
  title: "Test simulation for the builder",
  summary: "A short summary line",
  overview: "An overview that is definitely longer than thirty characters.",
  skills: "Excel, Writing, Excel",
  estimatedHours: "3",
  difficulty: "BEGINNER",
  proposedTier: "PLUS",
};

let ferrow: Actor, tolani: Actor, owode: Actor, student: Actor, admin: Actor;

beforeAll(async () => {
  [ferrow, tolani, owode, student, admin] = await Promise.all(
    ["ferrow", "tolani", "owode", "free", "admin"].map(actor),
  );
});

async function completeModule(a: Actor, moduleId: string) {
  await b.updateModule(a, moduleId, { title: "Do the work", briefing: "A briefing that is long enough to pass.", videoUrl: "", estimatedMins: "30" });
  await b.updateTask(a, moduleId, { type: "WRITTEN", prompt: "Write a short memo please.", modelAnswer: "A good memo." });
  await b.addCriterion(a, moduleId, { title: "Clarity", skill: "Communication", maxScore: "4" });
}

describe("simulation builder: who can do what", () => {
  it("only company accounts can create simulations", async () => {
    await expectUserError(b.createSimulation(student, overview), "forbidden");
    await expectUserError(b.createSimulation(admin, overview), "forbidden");
  });

  it("a company can't see or change another company's simulation", async () => {
    const id = await b.createSimulation(ferrow, overview);
    await expectUserError(b.loadOwnedTree(tolani, id), "not_found");
    await expectUserError(b.updateOverview(tolani, id, overview), "not_found");
    await expectUserError(b.addModule(tolani, id, { title: "Sneaky" }), "not_found");
    const modId = await b.addModule(ferrow, id, { title: "Mine" });
    await expectUserError(b.updateModule(tolani, modId, { title: "x", briefing: "y".repeat(30), videoUrl: "", estimatedMins: "10" }), "not_found");
    await expectUserError(b.deleteModule(tolani, modId), "not_found");
    await b.deleteDraft(ferrow, id);
  });
});

describe("simulation builder: content", () => {
  it("creates a draft whose tier mirrors the proposal, with de-duplicated skills", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, id) });
    expect(sim).toMatchObject({ status: "DRAFT", proposedTier: "PLUS", requiredTier: "PLUS", skills: ["Excel", "Writing"] });
    expect(sim!.slug).toMatch(/^ferrow-bank-test-simulation/);
    await b.deleteDraft(ferrow, id);
  });

  it("adds, reorders and deletes modules while keeping order 1..n", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const m1 = await b.addModule(ferrow, id, { title: "First" });
    const m2 = await b.addModule(ferrow, id, { title: "Second" });
    const m3 = await b.addModule(ferrow, id, { title: "Third" });
    const order = async () =>
      (await db.query.modules.findMany({ where: eq(modules.simulationId, id), orderBy: (m, { asc }) => asc(m.order) })).map((m) => m.title);

    expect(await order()).toEqual(["First", "Second", "Third"]);
    await b.moveModule(ferrow, m3, "up");
    expect(await order()).toEqual(["First", "Third", "Second"]);
    await b.moveModule(ferrow, m1, "up"); // already first: no-op
    expect(await order()).toEqual(["First", "Third", "Second"]);
    await b.deleteModule(ferrow, m1);
    const rows = await db.query.modules.findMany({ where: eq(modules.simulationId, id), orderBy: (m, { asc }) => asc(m.order) });
    expect(rows.map((r) => [r.order, r.title])).toEqual([[1, "Third"], [2, "Second"]]);
    // each new module starts with a written task
    expect(await db.$count(tasks, eq(tasks.moduleId, m2))).toBe(1);
    await b.deleteDraft(ferrow, id);
  });

  it("validates video links and quiz questions", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const m = await b.addModule(ferrow, id, { title: "Quiz time" });
    await expectUserError(
      b.updateModule(ferrow, m, { title: "Quiz time", briefing: "b".repeat(25), videoUrl: "http://evil.example/x", estimatedMins: "10" }),
      "invalid",
      /YouTube or Vimeo/,
    );
    await b.updateTask(ferrow, m, { type: "QUIZ", prompt: "Answer these questions.", passMark: "60" });
    await expectUserError(b.addQuestion(ferrow, m, { prompt: "No right answer?", option0: "a", option1: "b" }), "invalid", /correct/);
    await b.addQuestion(ferrow, m, { prompt: "Pick two", option0: "a", correct0: "on", option1: "b", option2: "c", correct2: "on" });
    const tree = await b.loadOwnedTree(ferrow, id);
    const q = tree.modules[0].task!.questions[0];
    expect(q.multiSelect).toBe(true);
    expect(q.options.map((o) => [o.label, o.isCorrect])).toEqual([["a", true], ["b", false], ["c", true]]);
    await b.deleteDraft(ferrow, id);
  });

  it("lists what's missing, and nothing once complete", async () => {
    const id = await b.createSimulation(ferrow, overview);
    expect(b.readinessProblems(await b.loadOwnedTree(ferrow, id))).toEqual(["Add at least one module."]);
    const m = await b.addModule(ferrow, id, { title: "Work" });
    const problems = b.readinessProblems(await b.loadOwnedTree(ferrow, id));
    expect(problems.join(" ")).toMatch(/briefing/);
    expect(problems.join(" ")).toMatch(/model answer/);
    expect(problems.join(" ")).toMatch(/rubric/);
    await completeModule(ferrow, m);
    expect(b.readinessProblems(await b.loadOwnedTree(ferrow, id))).toEqual([]);
    await b.deleteDraft(ferrow, id);
  });
});

describe("simulation builder: files", () => {
  const dir = () => process.env.STORAGE_LOCAL_DIR!;

  it("accepts a real PDF and removes the file when the resource is deleted", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const m = await b.addModule(ferrow, id, { title: "Files" });
    await b.addFileResource(ferrow, m, { title: "Brief", downloadable: "on" }, fakeFile(placeholderPdf(["Hi"]), "brief.pdf", "application/pdf"));
    const r = await db.query.resources.findFirst({ where: eq(resources.moduleId, m) });
    expect(r).toMatchObject({ kind: "FILE", mimeType: "application/pdf", downloadable: true });
    expect(r!.fileKey).toMatch(/^companies\/.+\.pdf$/);
    expect(existsSync(path.join(dir(), r!.fileKey!))).toBe(true);
    await b.deleteResource(ferrow, r!.id);
    expect(existsSync(path.join(dir(), r!.fileKey!))).toBe(false);
    await b.deleteDraft(ferrow, id);
  });

  it("checks the file's contents, not its name, and enforces the size limit", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const m = await b.addModule(ferrow, id, { title: "Files" });
    const exe = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200)]); // Windows executable header
    await expectUserError(b.addFileResource(ferrow, m, { title: "Totally a PDF", downloadable: null }, fakeFile(exe, "brief.pdf", "application/pdf")), "invalid", /isn't allowed/);
    const big = Buffer.concat([placeholderPdf(["x"]), Buffer.alloc(11 * 1024 * 1024)]);
    await expectUserError(b.addFileResource(ferrow, m, { title: "Huge", downloadable: null }, fakeFile(big, "big.pdf")), "invalid", /too big/);
    await b.addFileResource(ferrow, m, { title: "Data", downloadable: null }, fakeFile("a,b\n1,2\n", "data.csv", "text/csv"));
    expect(await db.$count(resources, eq(resources.moduleId, m))).toBe(1);
    await b.deleteDraft(ferrow, id);
  });

  it("only accepts https links", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const m = await b.addModule(ferrow, id, { title: "Links" });
    await expectUserError(b.addLinkResource(ferrow, m, { title: "Bad", url: "javascript:alert(1)" }), "invalid");
    await expectUserError(b.addLinkResource(ferrow, m, { title: "Plain http", url: "http://example.com" }), "invalid");
    await b.addLinkResource(ferrow, m, { title: "Good", url: "https://example.com/read" });
    await b.deleteDraft(ferrow, id);
  });
});

describe("simulation builder: submitting", () => {
  it("an unverified company can build but not submit", async () => {
    const id = await b.createSimulation(owode, { ...overview, title: "Owode farm logistics basics" });
    const m = await b.addModule(owode, id, { title: "Work" });
    await completeModule(owode, m);
    await expectUserError(b.submitForApproval(owode, id), "forbidden", /verified/);
    await b.deleteDraft(owode, id);
  });

  it("blocks incomplete simulations, then submits, locks editing, and allows withdrawal", async () => {
    const id = await b.createSimulation(ferrow, overview);
    const m = await b.addModule(ferrow, id, { title: "Work" });
    await expectUserError(b.submitForApproval(ferrow, id), "invalid", /Not ready/);
    await completeModule(ferrow, m);
    await b.submitForApproval(ferrow, id);

    const sim = await db.query.simulations.findFirst({ where: eq(simulations.id, id) });
    expect(sim?.status).toBe("SUBMITTED");
    expect(await db.$count(auditLogs, and(eq(auditLogs.targetId, id), eq(auditLogs.action, "simulation.submitted")))).toBe(1);

    await expectUserError(b.submitForApproval(ferrow, id), "conflict");
    await expectUserError(b.updateOverview(ferrow, id, overview), "conflict", /in review/);
    await expectUserError(b.addModule(ferrow, id, { title: "Late addition" }), "conflict");
    await expectUserError(b.deleteDraft(ferrow, id), "conflict");

    await b.withdrawSubmission(ferrow, id);
    await b.updateOverview(ferrow, id, { ...overview, title: "Edited after withdrawing" });
    // It was submitted once, so it can no longer be deleted outright.
    await expectUserError(b.deleteDraft(ferrow, id), "conflict");
    await db.delete(simulations).where(eq(simulations.id, id));
  });

  it("live simulations can't be edited by the company", async () => {
    const live = await db.query.simulations.findFirst({ where: eq(simulations.slug, "ferrow-customer-onboarding") });
    await expectUserError(b.updateOverview(ferrow, live!.id, overview), "conflict", /Live/);
  });
});

afterAll(async () => {
  await db.$client.end();
});
