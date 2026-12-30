alter table public.debt_goals
  add column if not exists monthly_fee_cents bigint
    check (monthly_fee_cents is null or monthly_fee_cents >= 0);
