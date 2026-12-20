-- Platform: event bus on top of pgmq.
--
-- pgmq is a queue, not pub/sub, so every consumer gets its own queue.
-- Producers call events.publish(name, payload); it fans the event out to
-- every queue subscribed to that name. Services never read each other's
-- queues or schemas.

create extension if not exists pgmq;

create schema if not exists events;
revoke all on schema events from public, anon, authenticated;
grant usage on schema events to service_role;

create table events.subscriptions (
  event_name text not null,
  queue_name text not null,
  primary key (event_name, queue_name)
);
alter table events.subscriptions enable row level security;
-- No policies: only the owner/service_role may touch routing.

-- One queue per consumer. Keep in sync with QUEUES in services/contracts.
select pgmq.create('social_workout_events');
select pgmq.create('hevy_workout_events');

insert into events.subscriptions (event_name, queue_name) values
  ('workout.completed.v1', 'social_workout_events'),
  ('workout.deleted.v1',   'social_workout_events'),
  ('workout.completed.v1', 'hevy_workout_events');

-- Wraps the payload in the envelope from services/contracts (EventEnvelope)
-- and sends it to every subscribed queue. Returns the event id.
create function events.publish(p_name text, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid := gen_random_uuid();
  v_message jsonb;
  v_queue text;
begin
  if p_name !~ '\.v[0-9]+$' then
    raise exception 'event name must be versioned, e.g. workout.completed.v1 (got %)', p_name;
  end if;

  v_message := jsonb_build_object(
    'eventId', v_event_id,
    'name', p_name,
    'occurredAt', now(),
    'payload', p_payload
  );

  for v_queue in
    select queue_name from events.subscriptions where event_name = p_name
  loop
    perform pgmq.send(v_queue, v_message);
  end loop;

  return v_event_id;
end;
$$;

revoke execute on function events.publish(text, jsonb) from public, anon, authenticated;
grant execute on function events.publish(text, jsonb) to service_role;
