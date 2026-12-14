begin;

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
  if v_chain.revision <> p_revision then raise exception 'REVISION_CONFLICT'; end if;
  update public.prompt_chains set deleted_at=now(),updated_at=now(),revision=revision+1 where id=p_id;
  update public.prompt_chain_runs set status='cancelled',completed_at=now(),error='The chain was deleted.' where prompt_chain_id=p_id and status in ('queued','running');
  update public.prompt_chain_run_steps set status='cancelled',completed_at=now() where status in ('queued','running') and run_id in (select id from public.prompt_chain_runs where prompt_chain_id=p_id and status='cancelled');
  update public.generation_requests set status='cancelled',completed_at=now(),error='{"message":"The chain was deleted."}'::jsonb where status='running' and prompt_chain_run_id in (select id from public.prompt_chain_runs where prompt_chain_id=p_id and status='cancelled');
end $$;

revoke all on function public.tool_save_chain(uuid,integer,jsonb) from public,anon,authenticated;
revoke all on function public.tool_delete_chain(uuid,integer) from public,anon,authenticated;
grant execute on function public.tool_save_chain(uuid,integer,jsonb) to service_role;
grant execute on function public.tool_delete_chain(uuid,integer) to service_role;
notify pgrst,'reload schema';
commit;
