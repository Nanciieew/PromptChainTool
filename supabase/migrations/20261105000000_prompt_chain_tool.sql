begin;

-- Apply to the shared Humor Project database after the admin catalog/audit migrations.
-- This intentionally does not replay historical production migrations.
do $$ begin
  if to_regclass('public.prompt_chains') is null or to_regclass('public.prompt_chain_steps') is null
     or to_regclass('public.generation_requests') is null or to_regclass('public.llm_responses') is null then
    raise exception 'Install the existing HumorAdmin catalog and generation audit migrations first';
  end if;
end $$;

alter table public.prompt_chains
  add column if not exists managed_by text,
  add column if not exists revision integer not null default 0 check(revision >= 0),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists deleted_at timestamptz;
alter table public.prompt_chain_steps
  add column if not exists include_image boolean not null default false,
  add column if not exists output_format text not null default 'text' check(output_format in ('text','captions'));

create table public.prompt_chain_runs (
  id uuid primary key,
  prompt_chain_id uuid not null references public.prompt_chains(id),
  user_id uuid not null references auth.users(id),
  snapshot jsonb not null,
  direction text not null default '' check(length(direction) <= 2000),
  original_path text not null,
  status text not null default 'queued' check(status in ('queued','running','succeeded','failed','cancelled')),
  error text,
  dispatch_error text,
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index prompt_chain_one_active_run on public.prompt_chain_runs(user_id) where status in ('queued','running');
create index prompt_chain_runs_chain_created on public.prompt_chain_runs(prompt_chain_id,created_at desc);

create table public.prompt_chain_run_steps (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.prompt_chain_runs(id),
  position integer not null check(position >= 0),
  name text not null,
  status text not null default 'queued' check(status in ('queued','running','succeeded','failed','cancelled')),
  output text,
  error text,
  attempt integer not null default 0,
  started_at timestamptz,
  completed_at timestamptz,
  unique(run_id,position)
);
create table public.prompt_chain_media (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.prompt_chain_runs(id),
  prompt_chain_id uuid not null references public.prompt_chains(id),
  position integer not null,
  caption text not null,
  storage_path text not null,
  created_at timestamptz not null default now(),
  unique(run_id,position)
);
create index prompt_chain_media_chain_created on public.prompt_chain_media(prompt_chain_id,created_at desc);
alter table public.generation_requests add column if not exists prompt_chain_run_id uuid references public.prompt_chain_runs(id);
create index generation_requests_chain_run on public.generation_requests(prompt_chain_run_id);

do $$ declare t text; begin
  foreach t in array array['prompt_chain_runs','prompt_chain_run_steps','prompt_chain_media'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on table public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on table public.%I to service_role',t);
  end loop;
end $$;

create or replace function public.tool_save_chain(p_id uuid,p_revision integer,p_document jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare v_chain public.prompt_chains; v_id uuid := coalesce(p_id,gen_random_uuid());
  v_step jsonb; v_step_id uuid; v_position integer := 0; v_offset integer; v_ids uuid[] := '{}';
begin
  if length(trim(p_document->>'name')) not between 1 and 200 or length(p_document->>'description') > 2000
     or jsonb_typeof(p_document->'steps') <> 'array' or jsonb_array_length(p_document->'steps') > 30 then
    raise exception 'INVALID_DOCUMENT';
  end if;
  if p_id is null then
    insert into public.prompt_chains(id,name,description,managed_by,revision)
      values(v_id,trim(p_document->>'name'),p_document->>'description','prompt_chain_tool',1);
  else
    select * into v_chain from public.prompt_chains where id=p_id and deleted_at is null for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_chain.managed_by is distinct from 'prompt_chain_tool' then raise exception 'PROTECTED_CHAIN'; end if;
    if v_chain.revision <> p_revision then raise exception 'REVISION_CONFLICT'; end if;
    update public.prompt_chains set name=trim(p_document->>'name'),description=p_document->>'description',revision=revision+1,updated_at=now() where id=p_id;
    -- Move old positions out of range before assigning final positions. This preserves
    -- existing IDs and works with the catalog's immediate unique constraint.
    select coalesce(max(position),0)+31 into v_offset from public.prompt_chain_steps where prompt_chain_id=p_id;
    update public.prompt_chain_steps set position=position+v_offset where prompt_chain_id=p_id;
  end if;
  for v_step in select value from jsonb_array_elements(p_document->'steps') loop
    v_step_id := (v_step->>'id')::uuid;
    if v_step_id = any(v_ids) then raise exception 'DUPLICATE_STEP'; end if;
    if exists(select 1 from public.prompt_chain_steps where id=v_step_id and prompt_chain_id<>v_id) then raise exception 'STEP_CHAIN_MISMATCH'; end if;
    if length(trim(v_step->>'name')) not between 1 and 200 or length(v_step->>'system_prompt')>10000 or length(v_step->>'user_prompt')>10000 then raise exception 'INVALID_STEP'; end if;
    v_ids := array_append(v_ids,v_step_id);
    insert into public.prompt_chain_steps(id,prompt_chain_id,position,name,llm_model_id,system_prompt,user_prompt,include_image,output_format)
    values(v_step_id,v_id,v_position,trim(v_step->>'name'),(v_step->>'llm_model_id')::uuid,v_step->>'system_prompt',v_step->>'user_prompt',(v_step->>'include_image')::boolean,v_step->>'output_format')
    on conflict(id) do update set position=excluded.position,name=excluded.name,llm_model_id=excluded.llm_model_id,
      system_prompt=excluded.system_prompt,user_prompt=excluded.user_prompt,include_image=excluded.include_image,output_format=excluded.output_format;
    v_position := v_position+1;
  end loop;
  delete from public.prompt_chain_steps where prompt_chain_id=v_id and not(id=any(v_ids));
  return v_id;
end $$;

create or replace function public.tool_delete_chain(p_id uuid,p_revision integer)
returns void language plpgsql set search_path = '' as $$
declare v_chain public.prompt_chains;
begin
  select * into v_chain from public.prompt_chains where id=p_id and deleted_at is null for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_chain.managed_by is distinct from 'prompt_chain_tool' then raise exception 'PROTECTED_CHAIN'; end if;
  if v_chain.revision <> p_revision then raise exception 'REVISION_CONFLICT'; end if;
  update public.prompt_chains set deleted_at=now(),updated_at=now(),revision=revision+1 where id=p_id;
  update public.prompt_chain_runs set status='cancelled',completed_at=now(),error='The chain was deleted.' where prompt_chain_id=p_id and status in ('queued','running');
  update public.prompt_chain_run_steps set status='cancelled',completed_at=now() where status in ('queued','running') and run_id in (select id from public.prompt_chain_runs where prompt_chain_id=p_id and status='cancelled');
  update public.generation_requests set status='cancelled',completed_at=now(),error='{"message":"The chain was deleted."}'::jsonb where status='running' and prompt_chain_run_id in (select id from public.prompt_chain_runs where prompt_chain_id=p_id and status='cancelled');
end $$;

create or replace function public.tool_cancel_run(p_run uuid)
returns void language plpgsql set search_path = '' as $$
declare v_status text;
begin
  select status into v_status from public.prompt_chain_runs where id=p_run for update;
  if v_status is null or v_status not in ('queued','running') then raise exception 'RUN_STOPPED'; end if;
  update public.prompt_chain_runs set status='cancelled',completed_at=now(),error='Cancelled by an administrator.' where id=p_run;
  update public.prompt_chain_run_steps set status='cancelled',completed_at=now() where run_id=p_run and status in ('queued','running');
  update public.generation_requests set status='cancelled',completed_at=now(),error='{"message":"Cancelled by an administrator."}'::jsonb where prompt_chain_run_id=p_run and status='running';
end $$;

create or replace function public.tool_create_run(p_id uuid,p_chain uuid,p_revision integer,p_user uuid,p_direction text,p_path text)
returns uuid language plpgsql set search_path = '' as $$
declare v_chain public.prompt_chains; v_snapshot jsonb; v_step record;
begin
  -- The per-user lock closes the check/insert race; the partial unique index is a second guard.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
  if exists(select 1 from public.prompt_chain_runs where user_id=p_user and status in ('queued','running')) then raise exception 'RUN_LIMIT'; end if;
  select * into v_chain from public.prompt_chains where id=p_chain and deleted_at is null for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_chain.managed_by is distinct from 'prompt_chain_tool' then raise exception 'PROTECTED_CHAIN'; end if;
  if v_chain.revision <> p_revision then raise exception 'REVISION_CONFLICT'; end if;
  if not exists(select 1 from public.prompt_chain_steps where prompt_chain_id=p_chain) or exists(
    select 1 from public.prompt_chain_steps s left join public.llm_models m on m.id=s.llm_model_id
    left join public.llm_providers p on p.id=m.llm_provider_id where s.prompt_chain_id=p_chain and
      (m.id is null or not m.enabled or not p.enabled or lower(p.name) not in ('google','google gemini','gemini'))
  ) then raise exception 'INVALID_MODELS'; end if;
  select to_jsonb(v_chain) || jsonb_build_object('steps',coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('model_identifier',m.model_id,'provider_name',p.name) order by s.position),'[]'::jsonb)) into v_snapshot
    from public.prompt_chain_steps s join public.llm_models m on m.id=s.llm_model_id join public.llm_providers p on p.id=m.llm_provider_id where s.prompt_chain_id=p_chain;
  insert into public.prompt_chain_runs(id,prompt_chain_id,user_id,snapshot,direction,original_path)
    values(p_id,p_chain,p_user,v_snapshot,p_direction,p_path);
  for v_step in select * from public.prompt_chain_steps where prompt_chain_id=p_chain order by position loop
    insert into public.prompt_chain_run_steps(run_id,position,name) values(p_id,v_step.position,v_step.name);
  end loop;
  return p_id;
end $$;

-- Audit insertion uses explicit IDs; it never rewrites catalog models or workflow metadata.
create or replace function public.tool_finish_step(p_run uuid,p_position integer,p_output text,p_request uuid,p_response jsonb,p_duration integer)
returns void language plpgsql set search_path = '' as $$
declare v_run public.prompt_chain_runs; v_request public.generation_requests;
begin
  select * into v_run from public.prompt_chain_runs where id=p_run for update;
  if v_run.status not in ('queued','running') then raise exception 'RUN_STOPPED'; end if;
  select * into strict v_request from public.generation_requests where id=p_request and prompt_chain_run_id=p_run;
  update public.generation_requests set status='succeeded',completed_at=now() where id=p_request;
  insert into public.llm_responses(request_id,provider,model,response,status,http_status,duration_ms,llm_model_id,prompt_chain_step_id,usage)
    values(p_request,v_request.provider,v_request.model,p_response,'succeeded',200,p_duration,v_request.llm_model_id,v_request.prompt_chain_step_id,p_response->'usage')
    on conflict(request_id) do nothing;
  update public.prompt_chain_run_steps set status='succeeded',output=p_output,error=null,completed_at=now() where run_id=p_run and position=p_position;
end $$;

create or replace function public.tool_fail_run(p_run uuid)
returns void language plpgsql set search_path = '' as $$
declare v_status text;
begin
  select status into v_status from public.prompt_chain_runs where id=p_run for update;
  if v_status not in ('queued','running') then return; end if;
  update public.prompt_chain_runs set status='failed',error=coalesce(error,'Generation stopped. Inspect the step error, then run the chain again.'),completed_at=now() where id=p_run;
  update public.prompt_chain_run_steps set status='failed',error=coalesce(error,'Generation stopped before this step completed.'),completed_at=now() where run_id=p_run and status='running';
  update public.prompt_chain_run_steps set status='cancelled',completed_at=now() where run_id=p_run and status='queued';
  update public.generation_requests set status='failed',error=coalesce(error,'{"message":"Generation stopped before completion."}'::jsonb),completed_at=now() where prompt_chain_run_id=p_run and status='running';
end $$;

-- No public RPCs. Calls come only from the origin-checked authenticated server
-- or the signed background runner, both of which verify current superadmin access.
revoke all on function public.tool_save_chain(uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.tool_delete_chain(uuid,integer) from public,anon,authenticated;
revoke all on function public.tool_create_run(uuid,uuid,integer,uuid,text,text) from public,anon,authenticated;
revoke all on function public.tool_finish_step(uuid,integer,text,uuid,jsonb,integer) from public,anon,authenticated;
revoke all on function public.tool_fail_run(uuid) from public,anon,authenticated;
revoke all on function public.tool_cancel_run(uuid) from public,anon,authenticated;
grant execute on function public.tool_save_chain(uuid,integer,jsonb) to service_role;
grant execute on function public.tool_delete_chain(uuid,integer) to service_role;
grant execute on function public.tool_create_run(uuid,uuid,integer,uuid,text,text) to service_role;
grant execute on function public.tool_finish_step(uuid,integer,text,uuid,jsonb,integer) to service_role;
grant execute on function public.tool_fail_run(uuid) to service_role;
grant execute on function public.tool_cancel_run(uuid) to service_role;

-- A separate bucket is never subject to Factory preview expiry. No browser policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('prompt-chain-media','prompt-chain-media',false,10485760,array['image/jpeg','image/png','image/webp'])
  on conflict(id) do nothing;
commit;
