/**
 * Fictional seed content. All companies, people and products are invented.
 */
type Quiz = { q: string; options: string[]; correct: number[]; explain?: string }[];
export type SeedTask =
  | { type: "QUIZ"; prompt: string; quiz: Quiz }
  | { type: "WRITTEN" | "FILE_UPLOAD" | "LINK_CODE"; prompt: string; modelAnswer: string; rubric: [string, string, string][]; config?: object };

export type SeedModule = {
  title: string;
  briefing: string;
  videoUrl?: string;
  mins: number;
  resources: { title: string; url?: string; file?: string; downloadable?: boolean }[];
  task: SeedTask;
};

export type SeedSim = {
  company: string;
  slug: string;
  title: string;
  summary: string;
  overview: string;
  skills: string[];
  hours: number;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  proposedTier: "FREE" | "PLUS" | "PRO";
  requiredTier: "FREE" | "PLUS" | "PRO";
  status: "PUBLISHED" | "SUBMITTED";
  modules: SeedModule[];
};

export const companies = [
  {
    key: "ferrow",
    name: "Ferrow Bank",
    slug: "ferrow-bank",
    industry: "Banking",
    website: "https://ferrow.example",
    cacNumber: "RC1180021",
    about: "A digital-first commercial bank serving individuals and small businesses across Nigeria.",
    verified: true,
  },
  {
    key: "tolani",
    name: "Tolani Freight",
    slug: "tolani-freight",
    industry: "Logistics",
    website: "https://tolanifreight.example",
    cacNumber: "RC2045517",
    about: "Haulage and last-mile delivery across Lagos, Ogun, Oyo and the FCT.",
    verified: true,
  },
  {
    key: "brightcast",
    name: "Brightcast Media",
    slug: "brightcast-media",
    industry: "Media & Marketing",
    website: "https://brightcast.example",
    cacNumber: "RC1733090",
    about: "A creative agency building campaigns and websites for Nigerian consumer brands.",
    verified: true,
  },
] as const;

/** Extra company left unverified so the admin verification queue isn't empty. */
export const pendingCompany = {
  key: "owode",
  name: "Owode Agritech",
  slug: "owode-agritech",
  industry: "Agriculture",
  website: "https://owode.example",
  cacNumber: "RC3301877",
  about: "Connecting smallholder farmers in Ogun State to buyers.",
};

const rubricWriting: [string, string, string][] = [
  ["Accuracy", "Facts and figures are correct and used appropriately.", "Analysis"],
  ["Clarity", "Easy to follow; clear structure; plain language.", "Communication"],
  ["Recommendation", "Ends with a specific, justified recommendation.", "Problem solving"],
];

export const simulations: SeedSim[] = [
  // ─── FREE ───
  {
    company: "ferrow",
    slug: "ferrow-customer-onboarding",
    title: "Retail Banking: Customer Onboarding and KYC",
    summary: "Open accounts correctly and spot red flags, the way a branch officer does on day one.",
    overview:
      "You've just joined Ferrow Bank's retail team. Over three short tasks you'll learn the tiered KYC rules, check a customer's documents, and write a clear note to a customer whose application is on hold.",
    skills: ["KYC", "Customer service", "Attention to detail", "Business writing"],
    hours: 2,
    difficulty: "BEGINNER",
    proposedTier: "FREE",
    requiredTier: "FREE",
    status: "PUBLISHED",
    modules: [
      {
        title: "Know your tiers",
        briefing:
          "Nigerian banks open accounts in tiers. Lower tiers need less documentation but have tighter limits on balances and daily transactions. Read the summary sheet, then answer the quiz.",
        mins: 25,
        resources: [{ title: "KYC tiers summary (Ferrow internal)", file: "seed/ferrow/kyc-tiers.pdf" }],
        task: {
          type: "QUIZ",
          prompt: "Check your understanding of account tiers.",
          quiz: [
            {
              q: "A customer has a BVN and a phone number but no ID card yet. What's the best option?",
              options: ["Refuse to open any account", "Open a Tier 1 account and explain its limits", "Open a Tier 3 account", "Ask them to come back next year"],
              correct: [1],
              explain: "Tier 1 exists for exactly this case: basic access with lower limits until ID is provided.",
            },
            {
              q: "Which of these are acceptable forms of ID for upgrading an account? (Select all that apply)",
              options: ["NIN slip", "International passport", "Student ID card", "Driver's licence"],
              correct: [0, 1, 3],
            },
            {
              q: "Why do lower tiers have transaction limits?",
              options: ["To make more money from fees", "To reduce the risk of fraud and money laundering", "Because the CBN dislikes savings", "There is no reason"],
              correct: [1],
            },
          ],
        },
      },
      {
        title: "Spot the red flags",
        briefing:
          "A customer has sent scans of their documents. Look at the case file and write down what's missing or inconsistent, and what you would ask the customer for.",
        mins: 40,
        resources: [{ title: "Case file: A. Bello", file: "seed/ferrow/case-bello.pdf" }],
        task: {
          type: "WRITTEN",
          prompt: "List every issue you find in the case file and say what you'd request from the customer. 150–300 words.",
          modelAnswer:
            "1) The name on the utility bill (Aisha Bello) doesn't match the ID (Aishat Bello). Ask for a sworn affidavit or a matching bill. 2) The utility bill is 7 months old; policy needs one from the last 3 months. 3) The passport photo is missing. 4) The stated income doesn't fit the expected deposit size, so flag it to compliance rather than refusing outright.",
          rubric: rubricWriting,
        },
      },
      {
        title: "Write to the customer",
        briefing: "The application is on hold. Write a short, friendly email that explains what's needed and why, without jargon.",
        mins: 30,
        resources: [{ title: "Ferrow tone of voice guide", url: "https://example.com/ferrow-tone" }],
        task: {
          type: "WRITTEN",
          prompt: "Write the email (under 200 words).",
          modelAnswer:
            "Subject: One more step to open your Ferrow account\n\nHi Aishat,\n\nThanks for choosing Ferrow. We're almost there. Two small things before we can finish opening your account:\n• a utility bill from the last three months\n• a passport photograph\n\nYou can upload both in the app under 'My application'. We ask for these to keep your money safe and to meet CBN rules.\n\nIf you have questions, reply to this email or call 0700-000-0000.\n\nWarm regards,\nTunde, Ferrow Retail Team",
          rubric: [
            ["Tone", "Friendly, respectful, no blame.", "Communication"],
            ["Clarity", "Customer knows exactly what to do next.", "Communication"],
            ["Accuracy", "Requests match the issues in the case.", "Attention to detail"],
          ],
        },
      },
    ],
  },
  {
    company: "tolani",
    slug: "tolani-last-mile-routing",
    title: "Logistics: Plan Last-Mile Deliveries in Lagos",
    summary: "Plan a day of deliveries across Lagos traffic, then explain your plan to a dispatcher.",
    overview:
      "Tolani Freight delivers parcels for online stores across Lagos. You'll learn how dispatch works, plan a route for one rider, and present your plan.",
    skills: ["Operations", "Planning", "Spreadsheets", "Communication"],
    hours: 3,
    difficulty: "BEGINNER",
    proposedTier: "FREE",
    requiredTier: "FREE",
    status: "PUBLISHED",
    modules: [
      {
        title: "How dispatch works",
        briefing: "Watch the short walkthrough of a dispatcher's morning, then take the quiz.",
        videoUrl: "https://videos.example/tolani-dispatch-walkthrough",
        mins: 20,
        resources: [],
        task: {
          type: "QUIZ",
          prompt: "Dispatch basics.",
          quiz: [
            {
              q: "What usually matters most when ordering stops in Lagos?",
              options: ["Alphabetical order of street names", "Traffic patterns and delivery time windows", "The rider's favourite areas", "Parcel colour"],
              correct: [1],
            },
            {
              q: "A customer isn't home. What should the rider do first?",
              options: ["Leave the parcel at the gate", "Call the customer and log the attempt", "Return to base immediately", "Give it to a neighbour without asking"],
              correct: [1],
            },
          ],
        },
      },
      {
        title: "Plan the route",
        briefing: "You have 12 deliveries for one rider between Yaba, Surulere and Ikeja. Use the stop list to plan an order and estimated times.",
        mins: 60,
        resources: [{ title: "Stop list (spreadsheet)", file: "seed/tolani/stops.xlsx", downloadable: true }],
        task: {
          type: "FILE_UPLOAD",
          prompt: "Upload your route plan as a spreadsheet or PDF.",
          modelAnswer: "A strong plan clusters stops by area, starts in Yaba before 9am traffic, does the Ikeja stops late morning, and leaves buffer for two failed attempts.",
          rubric: [
            ["Route logic", "Stops grouped sensibly; avoids back-tracking.", "Planning"],
            ["Realism", "Times account for Lagos traffic.", "Operations"],
            ["Presentation", "Plan is easy to read.", "Spreadsheets"],
          ],
          config: { maxMb: 5, accept: ["application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv"] },
        },
      },
      {
        title: "Brief the dispatcher",
        briefing: "Explain your plan and its risks in a short message to the dispatcher.",
        mins: 20,
        resources: [],
        task: {
          type: "WRITTEN",
          prompt: "Write a WhatsApp-length summary (under 120 words).",
          modelAnswer: "Morning: Yaba cluster (5 stops) 8–10am. Surulere (4) 10:30–12. Ikeja (3) after 1pm when Ikorodu Rd eases. Risk: 2 Ikeja customers have 2–4pm windows only. I've put them last. Buffer 45 mins for failed attempts.",
          rubric: rubricWriting,
        },
      },
    ],
  },
  // ─── PLUS ───
  {
    company: "tolani",
    slug: "tolani-supply-chain-analysis",
    title: "Supply Chain Data Analysis with Spreadsheets",
    summary: "Clean a month of delivery data, find what's causing late deliveries, and recommend a fix.",
    overview: "Tolani's late-delivery rate jumped last month. You'll clean the data, analyse it and present a recommendation to the operations manager.",
    skills: ["Data analysis", "Excel / Google Sheets", "Problem solving"],
    hours: 4,
    difficulty: "INTERMEDIATE",
    proposedTier: "PLUS",
    requiredTier: "PLUS",
    status: "PUBLISHED",
    modules: [
      {
        title: "Clean the data",
        briefing: "The export has duplicates, blank rows and inconsistent area names. Clean it.",
        mins: 60,
        resources: [{ title: "Deliveries export (raw)", file: "seed/tolani/deliveries-raw.csv", downloadable: true }],
        task: {
          type: "QUIZ",
          prompt: "After cleaning, answer these questions.",
          quiz: [
            { q: "How many unique deliveries remain after removing duplicates?", options: ["1,204", "1,187", "1,250", "998"], correct: [1] },
            { q: "Which area name variants should be merged into 'Victoria Island'?", options: ["VI", "V/Island", "Vic. Island", "Lekki"], correct: [0, 1, 2] },
          ],
        },
      },
      {
        title: "Find the cause",
        briefing: "Use pivot tables to compare late-delivery rates by area, rider and time of day.",
        mins: 90,
        resources: [{ title: "Pivot tables in 10 minutes", url: "https://example.com/pivots" }],
        task: {
          type: "FILE_UPLOAD",
          prompt: "Upload your analysis workbook.",
          modelAnswer: "Late deliveries concentrate in afternoon Lekki runs after a route change on the 9th; rider and vehicle are not significant.",
          rubric: rubricWriting,
          config: { maxMb: 10, accept: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv", "application/pdf"] },
        },
      },
      {
        title: "Recommend a fix",
        briefing: "Write a one-page recommendation for the operations manager.",
        mins: 45,
        resources: [],
        task: {
          type: "WRITTEN",
          prompt: "Your recommendation (250–400 words).",
          modelAnswer: "Revert Lekki afternoon runs to the pre-9th schedule, add a 2pm cut-off for Lekki same-day orders, and track the late rate weekly for 4 weeks.",
          rubric: rubricWriting,
        },
      },
    ],
  },
  {
    company: "brightcast",
    slug: "brightcast-social-launch",
    title: "Marketing: Plan a Social Media Product Launch",
    summary: "Plan a two-week launch campaign for a new Nigerian snack brand on a tight budget.",
    overview: "Brightcast's client is launching a plantain chip brand. You'll research the audience, plan the content and set the budget.",
    skills: ["Digital marketing", "Copywriting", "Budgeting", "Research"],
    hours: 3,
    difficulty: "BEGINNER",
    proposedTier: "PLUS",
    requiredTier: "PLUS",
    status: "PUBLISHED",
    modules: [
      {
        title: "Know the audience",
        briefing: "Read the client brief and audience notes.",
        mins: 30,
        resources: [{ title: "Client brief", file: "seed/brightcast/brief.pdf" }, { title: "Content calendar template", file: "seed/brightcast/calendar.xlsx", downloadable: true }],
        task: {
          type: "QUIZ",
          prompt: "Audience check.",
          quiz: [
            { q: "Who is the primary audience in the brief?", options: ["Retirees", "University students and young workers, 18–28", "Parents of toddlers", "Corporate buyers"], correct: [1] },
            { q: "Which platforms does the brief prioritise?", options: ["Instagram", "TikTok", "LinkedIn", "X (Twitter)"], correct: [0, 1] },
          ],
        },
      },
      {
        title: "Plan the content",
        briefing: "Fill in the content calendar for 14 days.",
        mins: 75,
        resources: [],
        task: {
          type: "FILE_UPLOAD",
          prompt: "Upload your completed calendar.",
          modelAnswer: "Strong calendars mix teaser, launch-day, UGC and campus-ambassador posts, with clear captions and posting times.",
          rubric: [
            ["Fit to audience", "Content suits 18–28s on IG/TikTok.", "Digital marketing"],
            ["Copy", "Captions are short, punchy, on-brand.", "Copywriting"],
            ["Completeness", "All 14 days planned.", "Planning"],
          ],
          config: { maxMb: 5, accept: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf"] },
        },
      },
      {
        title: "Set the budget",
        briefing: "You have ₦750,000. Split it across ads, creators and sampling, and justify it.",
        mins: 40,
        resources: [],
        task: {
          type: "WRITTEN",
          prompt: "Your budget split and reasoning (under 300 words).",
          modelAnswer: "₦350k micro-creators (10 × ₦35k), ₦250k paid IG/TikTok, ₦150k campus sampling. Creators drive trust with this audience; paid amplifies the best-performing creator posts.",
          rubric: rubricWriting,
        },
      },
    ],
  },
  // ─── PRO ───
  {
    company: "ferrow",
    slug: "ferrow-sme-credit-risk",
    title: "Credit Risk: Assess an SME Loan Application",
    summary: "Analyse a small business's financials and recommend whether Ferrow should lend.",
    overview: "A Kano-based textile trader wants a ₦15m working-capital loan. You'll review the financials, assess the risks and write a credit memo.",
    skills: ["Financial analysis", "Credit risk", "Excel", "Business writing"],
    hours: 5,
    difficulty: "ADVANCED",
    proposedTier: "PLUS",
    requiredTier: "PRO",
    status: "PUBLISHED",
    modules: [
      {
        title: "Read the financials",
        briefing: "Review 2 years of statements and bank records.",
        mins: 60,
        resources: [{ title: "Financial statements", file: "seed/ferrow/sme-financials.xlsx", downloadable: true }],
        task: {
          type: "QUIZ",
          prompt: "Key ratios.",
          quiz: [
            { q: "What is the current ratio for year 2?", options: ["0.8", "1.4", "2.1", "3.0"], correct: [1] },
            { q: "Which trend is most concerning?", options: ["Revenue growth", "Rising receivable days", "Stable gross margin", "Falling rent"], correct: [1] },
          ],
        },
      },
      {
        title: "Model repayment",
        briefing: "Build a simple cash-flow model to test whether repayments are affordable.",
        mins: 120,
        resources: [{ title: "Credit memo template", file: "seed/ferrow/credit-memo.docx", downloadable: true }],
        task: {
          type: "FILE_UPLOAD",
          prompt: "Upload your model.",
          modelAnswer: "DSCR around 1.3× in the base case, falling below 1.0× if receivable days rise another 20 days.",
          rubric: rubricWriting,
          config: { maxMb: 10, accept: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf"] },
        },
      },
      {
        title: "Write the credit memo",
        briefing: "Recommend approve, decline or approve with conditions.",
        mins: 60,
        resources: [],
        task: {
          type: "WRITTEN",
          prompt: "Your credit memo summary (300–500 words).",
          modelAnswer: "Approve ₦10m (not ₦15m) over 12 months with receivables-backed collateral and monthly statements covenant.",
          rubric: rubricWriting,
        },
      },
    ],
  },
  {
    company: "brightcast",
    slug: "brightcast-frontend-landing",
    title: "Frontend Engineering: Build a Fast Landing Page",
    summary: "Build a mobile-first landing page that loads quickly on 3G, then ship it.",
    overview: "A client needs a landing page that works well on cheap Android phones and slow networks. You'll plan, build and deploy it.",
    skills: ["HTML & CSS", "JavaScript", "Web performance", "Git"],
    hours: 6,
    difficulty: "INTERMEDIATE",
    proposedTier: "PRO",
    requiredTier: "PRO",
    status: "PUBLISHED",
    modules: [
      {
        title: "Performance basics",
        briefing: "Learn what makes pages slow on mobile data.",
        mins: 30,
        resources: [{ title: "Web performance checklist", url: "https://example.com/perf" }],
        task: {
          type: "QUIZ",
          prompt: "Performance check.",
          quiz: [
            { q: "Which usually helps most on slow networks?", options: ["Bigger hero images", "Fewer, smaller requests and less JavaScript", "More web fonts", "Autoplay video"], correct: [1] },
            { q: "Which image formats are usually smallest for photos?", options: ["BMP", "WebP", "AVIF", "TIFF"], correct: [1, 2] },
          ],
        },
      },
      {
        title: "Build the page",
        briefing: "Build the page from the design brief. Keep the total page weight under 300 KB.",
        mins: 240,
        resources: [{ title: "Design brief and copy", file: "seed/brightcast/landing-brief.pdf", downloadable: true }],
        task: {
          type: "LINK_CODE",
          prompt: "Submit a link to your public Git repository.",
          modelAnswer: "A strong submission uses semantic HTML, a single small CSS file, responsive images, no framework, and scores 95+ on mobile Lighthouse.",
          rubric: [
            ["Code quality", "Readable, semantic, well-organised.", "HTML & CSS"],
            ["Performance", "Under 300 KB; fast on 3G.", "Web performance"],
            ["Fidelity", "Matches the brief on mobile and desktop.", "Attention to detail"],
          ],
          config: { hint: "https://github.com/you/landing-page" },
        },
      },
      {
        title: "Ship it",
        briefing: "Deploy the page to any free static host.",
        mins: 30,
        resources: [],
        task: {
          type: "LINK_CODE",
          prompt: "Submit the live URL.",
          modelAnswer: "Any working HTTPS URL that serves the page quickly.",
          rubric: [["Works", "Live, HTTPS, loads correctly on mobile.", "Deployment"]],
          config: { hint: "https://your-page.example" },
        },
      },
    ],
  },
];

/** Extra simulation waiting in the admin approval queue (not one of the six). */
export const submittedSimulation: SeedSim = {
  company: "brightcast",
  slug: "brightcast-brand-copywriting",
  title: "Copywriting: Rewrite a Brand's Website",
  summary: "Rewrite a client's homepage copy to be clearer and more persuasive.",
  overview: "Brightcast's client has a confusing homepage. Rewrite it.",
  skills: ["Copywriting", "Editing"],
  hours: 2,
  difficulty: "BEGINNER",
  proposedTier: "PLUS",
  requiredTier: "PLUS",
  status: "SUBMITTED",
  modules: [
    {
      title: "Rewrite the hero",
      briefing: "Rewrite the headline and sub-headline.",
      mins: 30,
      resources: [],
      task: {
        type: "WRITTEN",
        prompt: "Your new headline and sub-headline.",
        modelAnswer: "Short, specific, benefit-led.",
        rubric: [["Clarity", "Immediately clear what's offered.", "Copywriting"]],
      },
    },
  ],
};

/** Plans and their features. Mirrors the pricing table; admin can edit later. */
export const plans = [
  { tier: "FREE", name: "Free", description: "Everything you need to get started.", priceKobo: 0, passPriceKobo: null, sortOrder: 0 },
  { tier: "PLUS", name: "Plus", description: "More simulations and career tools.", priceKobo: 5_000_00, passPriceKobo: 5_000_00, sortOrder: 1 },
  { tier: "PRO", name: "Pro", description: "Everything, with detailed insights and early access.", priceKobo: 9_000_00, passPriceKobo: 9_000_00, sortOrder: 2 },
] as const;

type F = { key: string; label: string; values: [string, string, string]; labels?: [string, string, string] };
export const features: F[] = [
  { key: "sims_free", label: "Unlimited free simulations", values: ["true", "true", "true"] },
  { key: "sims_plus", label: "Plus-level simulations", values: ["false", "true", "true"] },
  { key: "sims_pro", label: "Pro-level simulations", values: ["false", "false", "true"] },
  { key: "certificates", label: "Certificates with verification link", values: ["true", "true", "true"] },
  { key: "apply_jobs", label: "Apply to jobs and internships", values: ["true", "true", "true"] },
  { key: "recruiter_visibility", label: "Visible to recruiters (opt-in)", values: ["true", "true", "true"] },
  {
    key: "portfolio",
    label: "Public portfolio page",
    values: ["basic", "full", "custom_link"],
    labels: ["Basic portfolio page", "Full portfolio with work samples", "Full portfolio with a custom link"],
  },
  { key: "downloads", label: "Downloadable resources and templates", values: ["false", "true", "true"] },
  {
    key: "skills_report",
    label: "Skills report",
    values: ["none", "basic", "detailed"],
    labels: ["Skills report", "Skills report: basic scores", "Skills report: detailed, with suggested next simulations"],
  },
  {
    key: "cv_builder",
    label: "CV builder",
    values: ["none", "standard", "extra_templates"],
    labels: ["CV builder", "CV builder", "CV builder with extra templates"],
  },
  { key: "early_access", label: "Early access to new simulations", values: ["false", "false", "true"] },
  {
    key: "support",
    label: "Support",
    values: ["help_centre", "email", "priority_email"],
    labels: ["Help centre support", "Email support", "Priority email support"],
  },
];
