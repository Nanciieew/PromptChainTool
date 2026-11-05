begin;

-- Allow superadmins to edit existing catalog chains in place. Origin markers
-- and workflow keys are retained; built-in chain deletion remains protected.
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

create or replace function public.tool_create_run(p_id uuid,p_chain uuid,p_revision integer,p_user uuid,p_direction text,p_path text)
returns uuid language plpgsql set search_path = '' as $$
declare v_chain public.prompt_chains; v_snapshot jsonb; v_step record;
begin
  -- The per-user lock closes the check/insert race; the partial unique index is a second guard.
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
  if exists(select 1 from public.prompt_chain_runs where user_id=p_user and status in ('queued','running')) then raise exception 'RUN_LIMIT'; end if;
  select * into v_chain from public.prompt_chains where id=p_chain and deleted_at is null for update;
  if not found then raise exception 'NOT_FOUND'; end if;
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

-- Older apps use this logger rather than executing catalog prompts. Missing
-- positions must not prevent their calls, and the actual deployed request is
-- retained separately from the editable catalog snapshot.
create or replace function public.record_generation_start(p_entry jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_provider uuid; v_model uuid; v_chain uuid; v_step public.prompt_chain_steps;
  v_id uuid := (p_entry->>'id')::uuid;
begin
  insert into public.llm_providers(name,base_url)
  values(p_entry->>'provider',case p_entry->>'provider'
    when 'Google Gemini' then 'https://generativelanguage.googleapis.com/v1beta'
    when 'ByteDance Ark' then 'https://ark.cn-beijing.volces.com/api/v3' end)
  on conflict(name) do update set name=excluded.name returning id into v_provider;
  insert into public.llm_models(name,model_id,llm_provider_id)
  values(p_entry->>'model',p_entry->>'model',v_provider)
  on conflict(llm_provider_id,model_id) do update set model_id=excluded.model_id returning id into v_model;
  select id into strict v_chain from public.prompt_chains where workflow_key=p_entry->>'workflow' for update;
  select * into v_step from public.prompt_chain_steps
    where prompt_chain_id=v_chain and position=coalesce((p_entry->>'step_position')::int,0);
  -- Once the chain has been edited, deployed callers must not replace its model selection.
  update public.prompt_chain_steps set llm_model_id=v_model where id=v_step.id
    and exists(select 1 from public.prompt_chains c where c.id=v_chain and c.revision=0);
  insert into public.generation_requests(
    id,user_id,source,external_request_id,session_id,factory_batch_id,llm_model_id,
    prompt_chain_id,prompt_chain_step_id,provider,model,attempt,request,prompt_snapshot,mix_snapshot
  ) values (
    v_id,(p_entry->>'user_id')::uuid,p_entry->>'source',p_entry->>'external_request_id',p_entry->>'session_id',
    (p_entry->>'factory_batch_id')::uuid,v_model,v_chain,v_step.id,p_entry->>'provider',p_entry->>'model',
    coalesce((p_entry->>'attempt')::int,1),p_entry->'request',
    jsonb_build_object('chain_id',v_chain,'step_id',v_step.id,'position',v_step.position,
      'name',v_step.name,'system_prompt',v_step.system_prompt,'user_prompt',v_step.user_prompt,'model_id',v_model,
      'catalog_revision',(select c.revision from public.prompt_chains c where c.id=v_chain),
      'prompt_source','deployed_request','actual_request',p_entry->'request'),
    jsonb_build_object('selection','deployed_workflow','entry',
      (select to_jsonb(m) from public.prompt_chain_mix m where m.prompt_chain_id=v_chain))
  );
  return v_id;
end $$;


revoke all on function public.tool_save_chain(uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.tool_create_run(uuid,uuid,integer,uuid,text,text) from public,anon,authenticated;
revoke all on function public.record_generation_start(jsonb) from public,anon,authenticated;
grant execute on function public.tool_save_chain(uuid,integer,jsonb) to service_role;
grant execute on function public.tool_create_run(uuid,uuid,integer,uuid,text,text) to service_role;
grant execute on function public.record_generation_start(jsonb) to service_role;
notify pgrst,'reload schema';
commit;
