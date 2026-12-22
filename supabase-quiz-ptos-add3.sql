-- Adds three questions to the 1:1 quiz "PTOs & Pay Rate Pitch". Run once in the Supabase SQL Editor.
-- Keeps the existing questions (including any edited in the app) and skips a question that is already there.

update public.live_quizzes q
set questions = q.questions || (
  select coalesce(jsonb_agg(n.item order by n.ord), '[]'::jsonb)
  from jsonb_array_elements($QJ$[
 {
  "text": "Prepare a breakdown for a $50/hr ALL-INCLUSIVE RATE in case PTOs are offered.",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Model answer (using the 4.65% PTO component from the training material):\nAll-inclusive rate: $50.00/hr\nPTO component (4.65% of $50): about $2.33/hr\nPay rate after PTO: about $47.67/hr\n\nAlso look for: the candidate is told the $50 already includes PTO (it is not added on top), and the 11 days are 5 accrual-based PTO + 6 federal holidays."
 },
 {
  "text": "A candidate says: “I want PTOs as there are no mandated sick leaves in my state.” It is a Markup account. What will be your approach?",
  "type": "text",
  "options": [],
  "correct": [],
  "guide": "Look for: PTO on Markup accounts is optional and depends on the account, whether or not the state mandates sick leave; check what the account allows before offering anything; no promise on the call; if the account allows PTO, explain it through the rate breakdown (it comes out of the all-inclusive rate)."
 },
 {
  "text": "A candidate is entitled to PTOs only if they have accepted the breakdown.",
  "type": "single",
  "options": [
   "Yes",
   "No",
   "Maybe"
  ],
  "correct": [
   2
  ]
 }
]$QJ$::jsonb) with ordinality as n(item, ord)
  where not exists (select 1 from jsonb_array_elements(q.questions) e where e->>'text' = n.item->>'text')
)
where q.id = 'lqz-ptos-pay-rate'
returning title, jsonb_array_length(questions) as total_questions;
