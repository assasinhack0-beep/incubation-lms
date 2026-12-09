import type { LevelInput } from './types'

/**
 * Career levels shared by every track. Each track passes its own details so the
 * advice is specific (who to message, what to show, which job titles to search).
 *
 * Research basis (Dec 2026):
 * - LinkedIn throttles invites at roughly ~100/week (≈20/day) and flags burst activity.
 * - Instagram limits accounts that send many similar DMs; 20–30 personal DMs/day is the safe range.
 * - Cold email: a warmed mailbox safely sends ~25–30/day; new domains need 2–4 weeks of warm-up,
 *   SPF/DKIM/DMARC, and follow-ups count toward the daily limit.
 * So "100 DMs a day" is done as 100 personalised TOUCHES spread across channels, never 100
 * copy-paste messages on one platform (that gets accounts restricted).
 */

export interface CareerConfig {
  /** e.g. "web developer" */
  person: string
  /** Job titles to search for. */
  roles: string[]
  /** Where the portfolio lives. */
  portfolio: string
  /** 3 portfolio pieces to pin. */
  pin: string
  /** Who buys this skill (ideal clients). */
  icp: string[]
  /** Where those clients hang out. */
  where: string
  /** A concrete, small first offer. */
  offer: string
  /** A free "value first" asset to send in outreach. */
  valueAsset: string
  /** Freelance marketplaces that fit this skill. */
  marketplaces: string
  /** Interview topics specific to the field. */
  interview: string
  /** Practical test commonly given. */
  practical: string
}

export function brandLevel(c: CareerConfig): LevelInput {
  return {
    slug: 'brand',
    title: 'Personal Brand & LinkedIn',
    kind: 'career',
    duration: '1 week, then 30 min daily',
    goal: `A LinkedIn profile and ${c.portfolio} that make a recruiter trust you in 10 seconds.`,
    aiAngle:
      'Recruiters now get hundreds of AI-written applications. Proof of real work, posted in public, is what separates you. Use AI to edit your posts, never to invent experience.',
    tasks: [
      {
        t: 'Professional photo + banner',
        d: 'Clear face photo with a plain background, good light, smiling. Banner that says what you do in one line (make it in Canva).',
      },
      {
        t: 'Write a headline that says what you do and for whom',
        d: `Formula: Role | What you build/deliver | Proof. Example: "Junior ${c.person} | ${c.roles[0]} | Shipped 6 real projects". No "aspiring" and no emoji soup.`,
        proof: 'text',
        hint: 'Paste your headline here.',
      },
      {
        t: 'About section (story + skills + call to action)',
        d: 'Short paragraphs: who you are, what problems you solve, 3 proof points with numbers, the tools you use (including the AI tools), and how to contact you. Draft it yourself first, then ask AI to tighten it.',
        proof: 'text',
        hint: 'Paste your About section.',
      },
      {
        t: `Featured section: pin ${c.pin}`,
        d: 'Each featured item needs a cover image, one-line result and a link. This is your shop window.',
      },
      {
        t: `Publish your ${c.portfolio}`,
        d: 'Live link, fast, mobile-friendly. Every project shows: problem, your process, result, and what you would improve.',
        proof: 'link',
        hint: 'Link to your portfolio.',
        xp: 40,
      },
      {
        t: 'Connect with 100 people in your field',
        d: 'Classmates, trainers, people working at companies you like, recruiters in your city. Max ~20 invitations a day so LinkedIn does not restrict you.',
      },
      {
        t: 'Post #1: "I started learning X, here is my plan"',
        d: 'Build in public. Share your roadmap and first project. Reply to every comment.',
        proof: 'link',
        hint: 'Link to your LinkedIn post.',
      },
      {
        t: 'Post weekly for 4 weeks (lessons, projects, before/after)',
        d: 'Each post teaches one thing you learned or shows one thing you built. Consistency beats virality. Use AI to suggest hooks, but the story must be yours.',
        proof: 'link',
        hint: 'Link to your 4th weekly post.',
        xp: 50,
      },
      {
        t: 'Comment thoughtfully on 5 posts a day',
        d: 'Comments on posts by people in your industry get you seen by their network. Add an opinion or an example, not "Great post!".',
      },
    ],
  }
}

export function interviewLevel(c: CareerConfig): LevelInput {
  return {
    slug: 'interview',
    title: 'Interview Preparation',
    kind: 'career',
    duration: '2 weeks',
    goal: 'Walk into any interview able to explain your work, solve a live task, and ask smart questions.',
    aiAngle:
      'Interviewers now test whether you can think without AI and whether you can judge AI output. Expect "walk me through this project" and "what would you change in this AI-generated work?". Practice mock interviews with AI, then with a human.',
    tasks: [
      {
        t: 'Write your 60-second introduction',
        d: 'Present → past → future: what you do now, what you built, why this company. Record it and listen back.',
        proof: 'text',
        hint: 'Paste your introduction script.',
      },
      {
        t: 'Prepare 3 project deep-dives (STAR format)',
        d: 'For each: Situation, Task, Action (your decisions and why), Result (numbers). Include one mistake you made and fixed.',
        proof: 'text',
        hint: 'Paste one STAR story.',
      },
      {
        t: `Study the core topics: ${c.interview}`,
        d: 'Make your own question bank of 40 questions. Answer each out loud. Use AI to quiz you and to grade your answers against a senior-level answer.',
      },
      {
        t: `Practical test practice: ${c.practical}`,
        d: 'Do it under a time limit. Then compare your work with what an AI produces for the same brief and write down where yours is better and where it is worse.',
        proof: 'link',
        hint: 'Link to your timed test result.',
      },
      {
        t: '2 mock interviews (1 with AI voice mode, 1 with a trainer or peer)',
        d: 'Get feedback on clarity, confidence and structure. Fix the top 3 issues.',
        proof: 'text',
        hint: 'What feedback did you get and what did you change?',
      },
      {
        t: 'Prepare questions to ask the interviewer',
        d: 'About the team, how work is reviewed, what success looks like in 90 days, how they use AI tools.',
      },
      {
        t: 'Salary research + negotiation script',
        d: 'Research the range for this role in your city and for remote roles. Practise saying your number calmly.',
      },
    ],
  }
}

export function jobHuntLevel(c: CareerConfig): LevelInput {
  return {
    slug: 'job-hunt',
    title: 'Job Hunt System (Indeed + LinkedIn)',
    kind: 'career',
    duration: 'Ongoing, 1–2 hours a day',
    goal: 'A weekly system that sends 15–25 targeted applications and gets you interviews.',
    aiAngle:
      'Job boards are flooded with one-click AI applications. Fewer, targeted applications with a tailored CV, a short note to the hiring manager and a relevant project win. Use AI to tailor, not to mass-apply.',
    tasks: [
      {
        t: 'One-page CV (ATS friendly)',
        d: 'Simple layout, no photos/columns/graphics. Projects with links and numbers. Skills section that matches the real words used in job ads.',
        proof: 'link',
        hint: 'Link to your CV (Google Drive, view access).',
      },
      {
        t: 'Create your Indeed profile and upload your CV',
        d: `Complete every section. Turn on job alerts for: ${c.roles.join(', ')}. Add Rozee.pk too if you are in Pakistan.`,
        r: [['Indeed', 'https://www.indeed.com'], ['Rozee.pk', 'https://www.rozee.pk']],
      },
      {
        t: 'LinkedIn: set "Open to Work" (recruiters only) + job alerts',
        d: 'Choose exact titles and locations (city + remote). Follow 30 target companies.',
      },
      {
        t: 'Market radar: read 20 job ads and list the top 10 skills',
        d: 'Every week, scan Indeed and LinkedIn for your roles. Write down which tools and skills appear most. If something new keeps appearing, tell your trainer: the roadmap gets updated from this.',
        proof: 'text',
        hint: 'List the top 10 skills you saw this week and how many ads mentioned each.',
      },
      {
        t: 'Application tracker (Google Sheet / Notion)',
        d: 'Columns: company, role, link, date applied, contact person, status, follow-up date. Target: 15–25 good applications a week.',
        proof: 'link',
        hint: 'Link to your tracker.',
      },
      {
        t: 'Tailor CV + message for every application',
        d: 'Match 5–6 keywords from the ad, put the most relevant project first, and send a 3-line note to the recruiter or team lead on LinkedIn.',
      },
      {
        t: 'Follow up after 5–7 days',
        d: 'One polite follow-up with something new (a small improvement, a relevant idea). Then move on.',
      },
      {
        t: 'Land your first interview',
        d: 'Log the company and what was asked. Share learnings with the batch.',
        proof: 'text',
        hint: 'Company, role, and the questions they asked.',
        xp: 100,
      },
    ],
  }
}

export function outreachLevel(c: CareerConfig): LevelInput {
  return {
    slug: 'outreach',
    title: 'Outreach Engine: 100 Touches a Day',
    kind: 'outreach',
    duration: 'Daily, 2–3 hours',
    goal: 'Earn even when the job market is slow by finding clients yourself, with a daily routine you log in the Outreach tracker.',
    aiAngle:
      'Spam is easier than ever, so inboxes are full of AI-written copy-paste pitches that get ignored. What works: research one person, show something you made for them, ask a small question. AI helps you research faster and draft, but every message must reference something real about that person.',
    tasks: [
      {
        t: 'Define your ideal clients (who you will message)',
        d: `Pick ONE niche to start. Good fits for a ${c.person}: ${c.icp.join('; ')}. Write: who they are, what problem they have, why they would pay.`,
        proof: 'text',
        hint: 'Your niche, the problem you solve, and why they pay.',
      },
      {
        t: `Package one clear offer: ${c.offer}`,
        d: 'Fixed scope, fixed price, fixed delivery time. A first offer should be easy to say yes to. Clients buy results, not hours.',
        proof: 'text',
        hint: 'Your offer in 2–3 lines with price and delivery time.',
      },
      {
        t: 'Build a lead list of 300 prospects',
        d: `Find them on ${c.where}. Sheet columns: name, business, link, channel, something specific about them, status. Use AI or Google Maps scraping tools only for research, then check each lead by hand.`,
        proof: 'link',
        hint: 'Link to your lead sheet (view access).',
        xp: 40,
      },
      {
        t: 'Set up your channels safely',
        d: 'LinkedIn: complete profile, ~20 invites a day max. Instagram/Facebook: business profile with portfolio highlights, 20–30 personal DMs a day. Email: use a separate domain or Gmail, set up SPF/DKIM/DMARC, warm up for 2–3 weeks, then send 25–30 a day per inbox. Never blast; accounts get restricted.',
        r: [['LinkedIn invitation limits', 'https://www.linkedin.com/help/linkedin/answer/a550555'], ['Google email sender guidelines', 'https://support.google.com/a/answer/81126']],
      },
      {
        t: 'The 100-touch daily split',
        d: 'A "touch" is any personal interaction with a prospect. Daily target: 20 LinkedIn connection requests with a note • 15 LinkedIn DMs to people who accepted • 25 Instagram/Facebook/WhatsApp Business DMs • 25 cold emails (once warmed up) • 10 follow-ups • 5 comments/proposals (Upwork, Fiverr briefs, Facebook groups). Log every day in the Outreach tracker.',
      },
      {
        t: 'Learn the message formula (and write 3 versions)',
        d: '1) Personal line: something real about them (a post, their website, a review). 2) The gap you noticed. 3) Proof: something you made FOR THEM or a similar result. 4) Low-pressure question ("Want me to send it over?"). Under 80 words, no links in the first DM on Instagram, no attachments in cold email.',
        proof: 'text',
        hint: 'Paste your 3 message versions.',
      },
      {
        t: `Create your value-first asset: ${c.valueAsset}`,
        d: 'Send this to warm replies. It shows skill instantly and makes your message different from 50 copy-paste pitches. AI can speed up making it, but customise it for each prospect.',
        proof: 'link',
        hint: 'Link to one example asset.',
        xp: 40,
      },
      {
        t: 'Timing: when to send',
        d: 'Local businesses: Tue–Thu, 10am–1pm or 4–6pm their time. Founders/LinkedIn: 8–10am their time on weekdays. US/UK clients from Pakistan: send 6–10pm PKT (their morning). Avoid Fridays after Jummah and weekends for B2B.',
      },
      {
        t: 'Follow-up sequence',
        d: 'Day 0 message → Day 3 short bump with one extra insight → Day 7 last message with a different angle (case study or free mini-fix) → stop. Most replies come from follow-ups, but never more than 3 messages total.',
      },
      {
        t: `Set up marketplace profiles: ${c.marketplaces}`,
        d: 'Use the same offer and portfolio. Write 3 gigs/listings around specific outcomes. Reply to buyer requests daily.',
        proof: 'link',
        hint: 'Link to your profile or gig.',
      },
      {
        t: 'Discovery call script',
        d: 'Ask: what is the goal, what have they tried, what does success look like, budget, timeline, who decides. Then propose a clear next step. Practise with your trainer.',
      },
      {
        t: 'Hit 7 days in a row of 100 touches (log it)',
        d: 'Consistency is the skill. Use the Outreach tracker: your trainer sees your streak and reply rate. A healthy reply rate is 5–15%; if yours is lower, change the message, not the volume.',
        xp: 80,
      },
      {
        t: 'Land your first paid client',
        d: 'Deliver on time, overdeliver slightly, ask for a testimonial and a referral. Turn it into a case study post.',
        proof: 'text',
        hint: 'Client type, what you delivered, what you charged.',
        xp: 150,
      },
    ],
  }
}

export function careerLevels(c: CareerConfig) {
  return {
    brand: brandLevel(c),
    interview: interviewLevel(c),
    jobHunt: jobHuntLevel(c),
    outreach: outreachLevel(c),
  }
}
