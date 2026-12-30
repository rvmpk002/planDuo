grant select on table public.ai_usage to service_role;
grant update (status, tokens_in, tokens_out) on table public.ai_usage to service_role;
