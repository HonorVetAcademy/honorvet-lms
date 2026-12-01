-- TNI forms per vertical (Healthcare, IT, Non-IT, Pharma, BFSI).
-- Run once in the Supabase SQL Editor, after supabase-tni.sql.
-- Every submission saved before this change was the Healthcare form, so they are labelled Healthcare.

alter table public.tni_submissions
  add column if not exists vertical text not null default 'Healthcare';

create index if not exists idx_tni_vertical on public.tni_submissions(vertical);
