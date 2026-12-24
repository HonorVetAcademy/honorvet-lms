-- 1:1 quiz: Visa & Work Authorization. Run in the Supabase SQL Editor
-- (after supabase-live-quiz.sql and supabase-live-quiz-timer.sql). Re-running updates the
-- quiz in place (replacing any edits made in the app) and keeps assignments already made.
-- Written-answer questions are marked by the trainer during the session.
-- Immigration rules change: the marking guides reflect USCIS rules as checked in December 2026.

insert into public.live_quizzes (id, title, session_date, repetitions, passing_score, minutes_per_question, questions)
values (
  'lqz-visa',
  'Visa & Work Authorization',
  current_date,
  1,
  80,
  2,
  $QJ$[
 {
  "text": "A candidate says: “I am on H-4 status, and my spouse works on H-1B. I can start working immediately.” As a recruiter, what important questions would you ask before confirming their work eligibility?",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Look for:\n- Do you hold an approved H-4 EAD (category C26), and when does it expire? H-4 status alone does not allow work, and a pending first application does not either.\n- Is your spouse's H-1B still valid, and what is your H-4 EAD based on (spouse's approved I-140, or an H-1B extension beyond six years under AC21)?\n- Is a renewal pending? For renewals filed on or after Oct 30, 2025 there is no automatic extension, so work stops when the card expires until the renewal is approved."
 },
 {
  "text": "A candidate is on L-2S status and does not have a physical EAD card. Can they still be legally authorized to work in the United States? Explain.",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Yes. L-2 spouses are authorized to work because of their status. An unexpired Form I-94 showing L-2S is acceptable proof for Form I-9 (List C, shown with a List B identity document), so no EAD card is needed. Check the I-94 end date. (L-2Y, for children, does not allow work.)"
 },
 {
  "text": "A candidate presents an EAD card with category code C09. What does this generally indicate?",
  "type": "single",
  "options": [
   "H-4 spouse with employment authorization",
   "F-1 student on OPT",
   "Applicant with a pending adjustment-of-status application",
   "H-1B employee"
  ],
  "correct": [
   2
  ]
 },
 {
  "text": "You are screening an H-1B candidate for a 12-month IT contract. The candidate says: “I have already completed almost six years on H-1B, but my employer has started my Green Card process.” What information should you verify before proceeding with the submission?",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Look for:\n- Current H-1B end date (I-797 / I-94) compared with the 12-month contract.\n- Total H-1B time used, including time outside the US that may be recaptured.\n- Stage and dates of the Green Card process (PERM filing date, I-140 filed or approved).\n- Eligibility to extend beyond six years: 1-year extensions if PERM or I-140 was filed at least 365 days ago; up to 3 years with an approved I-140 when a visa number is not available. A process that has only just started does not qualify.\n- Willingness to transfer the H-1B, and whether the company sponsors a transfer for this role."
 },
 {
  "text": "You receive a requirement for a six-month W-2 IT contract. The candidate says: “I am legally authorized to work in the US.” List a few essential questions you would ask to establish whether they are eligible for this assignment.",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Look for:\n- Current immigration or work-authorization category.\n- Expiry date, and whether it covers the six months.\n- Employer restrictions, or need for sponsorship now or later.\n- Any pending renewal or extension.\n- Whether the authorization supports W-2 employment with a new employer for this duration.\nDocuments are verified through Form I-9 after the offer, where the candidate chooses which acceptable documents to show."
 },
 {
  "text": "What is the difference between post-completion OPT (often called Basic OPT) and the STEM OPT extension, and for how long can a student work under each?",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Post-completion (Basic) OPT: up to 12 months of work related to the major, per higher degree level. Any pre-completion OPT already used reduces it.\nSTEM OPT: a further 24 months for eligible STEM degrees, so up to 36 months in total.\nSTEM OPT also needs an E-Verify employer and a Form I-983 training plan, and that employer must itself train and supervise the student. Staffing-agency placement at a client generally does not qualify."
 },
 {
  "text": "A candidate has a valid Social Security Number (SSN). Is that sufficient proof that they are currently authorized to work in the US?",
  "type": "single",
  "options": [
   "Yes",
   "No"
  ],
  "correct": [
   1
  ]
 },
 {
  "text": "What is the difference between an immigrant visa and a non-immigrant visa? Give two examples of non-immigrant visa categories.",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Immigrant visas are intended for permanent immigration. Non-immigrant visas generally authorize a temporary stay.\nExamples of non-immigrant categories: H-1B, L-1, F-1 (any two)."
 },
 {
  "text": "A candidate says: “My employer started my Green Card process, and my I-140 is approved. I want to switch employers immediately.”\n1. Does I-140 approval alone authorize the candidate to work for another employer?\n2. What should you ask about their current work authorization?\n3. What would you verify before considering them for a W-2 contract?",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "1. No. I-140 approval alone does not authorize work for a new employer.\n2. Which status or card they work on now (for example H-1B, or an adjustment-of-status EAD), its expiry date, and any employer restrictions.\n3. Whether an H-1B transfer or other immigration action is needed before they can start, and that the authorization covers the contract period."
 },
 {
  "text": "A candidate says: “I have an EAD card with category C09, valid until December 2027.”\n1. What does category C09 indicate?\n2. Can this candidate generally work for a new employer without H-1B sponsorship?\n3. Does C09 mean the candidate already has permanent residency?",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "1. Employment authorization based on a pending adjustment-of-status application (Form I-485).\n2. Generally yes, it permits work with different employers.\n3. No. Permanent residency has not been granted yet.\nGood to mention: the authorization depends on the I-485 staying pending, and changing employers can affect the Green Card application, so the candidate should check with their immigration attorney."
 }
]$QJ$::jsonb
)
on conflict (id) do update
  set title = excluded.title, repetitions = excluded.repetitions,
      passing_score = excluded.passing_score, minutes_per_question = excluded.minutes_per_question,
      questions = excluded.questions
returning title, jsonb_array_length(questions) as total_questions;
