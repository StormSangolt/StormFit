begin;
select plan(47);

-- #20, #21, #22: from a finished workout to a job the worker can send, and what the app sees of it.
-- Also runs against the cloud database, so only this test's own rows are looked at, and real jobs are
-- put out of the way. Everything is rolled back, and nothing here talks to Hevy.
update hevy.sync_jobs set payload = null;
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000021', 'ola21@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000021', 'kari21@example.com');

create function pg_temp.as_user(p_user text, p_sql text) returns text language plpgsql as $$
declare
  v_answer text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  execute p_sql into v_answer;
  reset role;
  return v_answer;
end;
$$;
create function pg_temp.ola(p_sql text) returns text language sql as $$
  select pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000021', p_sql);
$$;
select pg_temp.ola($$ select save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0001') $$);

insert into workouts.exercises (id, name, type, is_custom, owner_id, hevy_template_id, primary_muscles, secondary_muscles, equipment) values
  ('eeeeeeee-0000-4000-8000-000000000021', 'Test21 Library', 'weight_reps', false, null, 'TEST21', array['chest'], array['triceps'], 'barbell'),
  ('eeeeeeee-0000-4000-8000-000000000022', 'Test21 Own', 'reps_only', true, 'aaaaaaaa-0000-4000-8000-000000000021', null, array['chest'], '{}', null);

-- One finished workout per number, with one ticked set.
create function pg_temp.workout(p_id text, p_ended timestamptz) returns uuid language plpgsql as $$
declare
  v_exercise uuid := gen_random_uuid();
begin
  insert into workouts.workouts (id, user_id, started_at, ended_at, title, notes)
  values (p_id::uuid, 'aaaaaaaa-0000-4000-8000-000000000021', p_ended - interval '1 hour', p_ended, 'Push', 'test21');
  insert into workouts.workout_exercises (id, workout_id, exercise_id, position, notes)
  values (v_exercise, p_id::uuid, 'eeeeeeee-0000-4000-8000-000000000021', 0, 'Elbows in');
  insert into workouts.sets (id, workout_exercise_id, position, weight_kg, reps, completed_at)
  values (gen_random_uuid(), v_exercise, 0, 100, 5, p_ended);
  return p_id::uuid;
end;
$$;
create function pg_temp.publish(p_id text) returns void language plpgsql as $$
begin
  perform pg_temp.ola(format('select workouts.publish_workouts_completed(array[%L::uuid])', p_id));
  perform hevy.consume_workout_events(1000000);
end;
$$;
-- Every event in a transaction has the same time: makes what is stored a little older.
create function pg_temp.later() returns void language sql as $$
  update hevy.sync_jobs set payload_at = payload_at - interval '1 minute' where user_id = 'aaaaaaaa-0000-4000-8000-000000000021';
$$;
create function pg_temp.job(p_id text) returns hevy.sync_jobs language sql as $$
  select * from hevy.sync_jobs where workout_id = p_id::uuid;
$$;

-- Given a finished workout with a library exercise and one of the user's own, when it is published,
-- then the job has all the worker needs, and only hevy-sync gets the notes on exercises.
select pg_temp.workout('dddddddd-0000-4000-8000-000000000021', now());
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('dddddddd-0000-4000-8000-000000000121', 'dddddddd-0000-4000-8000-000000000021', 'eeeeeeee-0000-4000-8000-000000000022', 1);
insert into workouts.sets (id, workout_exercise_id, position, reps, completed_at) values
  ('dddddddd-0000-4000-8000-000000000221', 'dddddddd-0000-4000-8000-000000000121', 0, 12, now()),
  ('dddddddd-0000-4000-8000-000000000222', 'dddddddd-0000-4000-8000-000000000121', 1, 9, null);
select pg_temp.ola($$ select workouts.publish_workouts_completed(array['dddddddd-0000-4000-8000-000000000021'::uuid]) $$);
select ok(
  not exists (select 1 from pgmq.q_social_workout_events where message::text like '%Elbows in%'),
  'notes on exercises never go to social-service'
);
select hevy.consume_workout_events(1000000);
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000021')).payload ->> 'title', 'Push', 'the job has the title');
select is(
  (pg_temp.job('dddddddd-0000-4000-8000-000000000021')).payload -> 'exercises',
  '[
    {"exerciseId": "eeeeeeee-0000-4000-8000-000000000021", "name": "Test21 Library", "type": "weight_reps", "notes": "Elbows in",
     "hevyTemplateId": "TEST21", "primaryMuscles": ["chest"], "secondaryMuscles": ["triceps"], "equipment": "barbell",
     "sets": [{"kind": "normal", "weightKg": 100, "reps": 5, "durationS": null, "distanceM": null}]},
    {"exerciseId": "eeeeeeee-0000-4000-8000-000000000022", "name": "Test21 Own", "type": "reps_only", "notes": null,
     "hevyTemplateId": null, "primaryMuscles": ["chest"], "secondaryMuscles": [], "equipment": null,
     "sets": [{"kind": "normal", "weightKg": null, "reps": 12, "durationS": null, "distanceM": null}]}
  ]'::jsonb,
  'and each exercise with its ticked sets, notes and Hevy template id'
);

-- Which workouts are left out.
select pg_temp.workout('dddddddd-0000-5000-8000-000000000022', now());
select pg_temp.publish('dddddddd-0000-5000-8000-000000000022');
select is(pg_temp.job('dddddddd-0000-5000-8000-000000000022'), null, 'a workout imported from Hevy is not sent back');
select pg_temp.workout('dddddddd-0000-4000-8000-000000000023', now() - interval '3 days');
select pg_temp.publish('dddddddd-0000-4000-8000-000000000023');
select is(pg_temp.job('dddddddd-0000-4000-8000-000000000023'), null, 'nor is one from before sync was turned on');

-- A change before it is sent replaces the payload.
update workouts.workouts set notes = 'test21 changed' where id = 'dddddddd-0000-4000-8000-000000000021';
select pg_temp.later();
select pg_temp.publish('dddddddd-0000-4000-8000-000000000021');
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000021')).payload ->> 'notes', 'test21 changed', 'a change before it is sent is what gets sent');

-- Given a waiting job, when a run takes it, then no other run gets it or another job of the same user.
select pg_temp.workout('dddddddd-0000-4000-8000-000000000024', now());
select pg_temp.publish('dddddddd-0000-4000-8000-000000000024');
create temp table claimed as select * from hevy.claim_job();
select results_eq(
  'select user_id, api_key, uncertain_since from claimed',
  $$ values ('aaaaaaaa-0000-4000-8000-000000000021'::uuid, 'FAKE-HEVY-KEY-FOR-TESTS-0001', null::timestamptz) $$,
  'the run gets the job with the key'
);
select is((select count(*)::int from hevy.claim_job()), 0, 'one job at a time per user');
select is((pg_temp.job((select workout_id::text from claimed))).attempts, 1, 'the try is counted');
select ok(not hevy.mark_sending((select workout_id from claimed), gen_random_uuid()), 'another run cannot send it');
select ok(hevy.mark_sending((select workout_id from claimed), (select claim_id from claimed)), 'the run that has it can');

-- Given it may have been sent, then a change does not replace it, and the next run is told.
select pg_temp.later();
update workouts.workouts set notes = 'test21 too late' where id = (select workout_id from claimed);
select pg_temp.publish((select workout_id::text from claimed));
select is((pg_temp.job((select workout_id::text from claimed))).status, 'running', 'a change does not restart a job that may be sent');
update hevy.sync_jobs set locked_until = now() - interval '1 second' where workout_id = (select workout_id from claimed);
update hevy.sync_jobs set next_attempt_at = now() - interval '1 minute' where workout_id = (select workout_id from claimed);
create temp table again as select * from hevy.claim_job();
select is((select workout_id from again), (select workout_id from claimed), 'a job whose run died is given out again');
select isnt((select uncertain_since from again), null, 'and the new run knows that Hevy may have it');
select ok(
  not hevy.finish_job((select workout_id from again), (select claim_id from claimed), 'failed', null, 'unexpected', true),
  'the dead run cannot change it any more'
);

-- Given Hevy answers with an error, when the worker has tried, then it waits longer each time and the app is told.
select ok(hevy.finish_job((select workout_id from again), (select claim_id from again), 'retry', null, 'unavailable', false), 'a retry is stored');
select results_eq(
  $$ select status, next_attempt_at - now(), uncertain_since is not null from hevy.sync_jobs where workout_id = (select workout_id from again) $$,
  $$ values ('queued', interval '2 minutes', true) $$,
  'after the second try it waits two minutes, and Hevy may still have it'
);
select is(
  pg_temp.ola('select hevy_sync_status()')::jsonb,
  jsonb_build_object('sent', 0, 'problems', jsonb_build_array(
    jsonb_build_object('workoutId', (select workout_id from again), 'state', 'waiting', 'error', 'unavailable'))),
  'the app is told that this workout is not in Hevy, and nothing about the one that just waits its turn'
);
select is(
  pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000021', 'select hevy_sync_status()')::jsonb,
  '{"sent": 0, "problems": []}'::jsonb, 'someone else sees nothing of it'
);
select is(pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000021', 'select retry_hevy_sync()'), '0', 'and cannot start it');
select is(pg_temp.ola('select retry_hevy_sync()'), '1', '«Prøv igjen» makes it due now');
select is((pg_temp.job((select workout_id::text from again))).next_attempt_at, now(), 'without waiting');

update hevy.sync_jobs set attempts = 19, next_attempt_at = now() - interval '2 minutes' where workout_id = (select workout_id from again);
create temp table last_try as select * from hevy.claim_job();
select hevy.finish_job((select workout_id from last_try), (select claim_id from last_try), 'retry', null, 'unavailable', false);
select is((pg_temp.job((select workout_id::text from last_try))).status, 'failed', 'after 20 tries it gives up');

-- A new key wakes what the old one stopped.
update hevy.sync_jobs set last_error = 'key_rejected' where workout_id = (select workout_id from last_try);
select pg_temp.ola($$ select save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0002') $$);
select is((pg_temp.job((select workout_id::text from last_try))).status, 'queued', 'a new key tries again what Hevy refused because of the old one');

-- Sent: the payload is gone, and nothing makes it be sent again.
update hevy.sync_jobs set next_attempt_at = now() - interval '2 minutes' where workout_id = (select workout_id from last_try);
create temp table sent as select * from hevy.claim_job();
select is((select api_key from sent), 'FAKE-HEVY-KEY-FOR-TESTS-0002', 'the new key is used');
select hevy.finish_job((select workout_id from sent), (select claim_id from sent), 'succeeded', 'hevy-1', null, false);
select results_eq(
  $$ select status, hevy_workout_id, payload, last_error, uncertain_since from hevy.sync_jobs where workout_id = (select workout_id from sent) $$,
  $$ values ('succeeded', 'hevy-1', null::jsonb, null::text, null::timestamptz) $$,
  'a sent job has the id in Hevy and no notes'
);
select pg_temp.later();
update workouts.workouts set notes = 'test21 after' where id = (select workout_id from sent);
select pg_temp.publish((select workout_id::text from sent));
select is((pg_temp.job((select workout_id::text from sent))).status, 'succeeded', 'a change afterwards does not send it twice');
select is(pg_temp.ola('select hevy_sync_status()')::jsonb, '{"sent": 1, "problems": []}'::jsonb, 'the app sees one sent and no problems');

-- Given a workout that waits, when it is deleted, then it is not sent, not even by a run that has it.
create temp table waiting as select * from hevy.claim_job();
select isnt((select workout_id from waiting), (select workout_id from sent), 'the other workout is next');
select pg_temp.later();
delete from workouts.workouts where id = (select workout_id from waiting);
select hevy.consume_workout_events(1000000);
select results_eq(
  $$ select status, payload from hevy.sync_jobs where workout_id = (select workout_id from waiting) $$,
  $$ values ('skipped', null::jsonb) $$,
  'a deleted workout is skipped and its notes are gone'
);
select ok(not hevy.mark_sending((select workout_id from waiting), (select claim_id from waiting)), 'and the run that has it may not send it');
select pgmq.send('hevy_workout_events', jsonb_build_object(
  'eventId', gen_random_uuid(), 'name', 'workout.completed.v3', 'occurredAt', now() - interval '1 hour', 'payload', (select payload from waiting)));
select hevy.consume_workout_events(1000000);
select is((pg_temp.job((select workout_id::text from waiting))).status, 'skipped', 'an older event that comes late does not bring it back');

-- Nothing is sent before the worker's address and secret are set.
delete from vault.secrets where name in ('hevy_worker_url', 'hevy_worker_secret');
select pg_temp.workout('dddddddd-0000-4000-8000-000000000025', now());
select pg_temp.publish('dddddddd-0000-4000-8000-000000000025');
select is(hevy.wake_worker(), false, 'without an address the worker is not started');
select vault.create_secret('http://127.0.0.1:1/never', 'hevy_worker_url'), vault.create_secret('test21', 'hevy_worker_secret');
select is(hevy.wake_worker(), true, 'with an address it is, when a job is due');

-- Removing the key stops everything that is not sent.
select pg_temp.ola('select remove_hevy_key()');
select is(
  (select array_agg(status) from hevy.sync_jobs where user_id = 'aaaaaaaa-0000-4000-8000-000000000021'), array['succeeded'],
  'without a key nothing waits to be sent'
);
select is(hevy.wake_worker(), false, 'and the worker is not started');

-- Given Hevy may have a workout, when the key is removed and saved again, then it is not sent twice.
select pg_temp.ola($$ select save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0003') $$);
select pg_temp.workout('dddddddd-0000-4000-8000-000000000026', now());
select pg_temp.publish('dddddddd-0000-4000-8000-000000000026');
create temp table unclear as select * from hevy.claim_job();
select hevy.mark_sending(workout_id, claim_id) from unclear;
select pg_temp.ola('select remove_hevy_key()');
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000026')).payload, null, 'without a key the notes of an unclear job are gone');
select pg_temp.ola($$ select save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0003') $$);
update workouts.workouts set notes = 'test21 again' where id = 'dddddddd-0000-4000-8000-000000000026';
select pg_temp.later();
select pg_temp.publish('dddddddd-0000-4000-8000-000000000026');
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000026')).status, 'skipped', 'and a change with a new key does not send it again');

-- Given a run that prepares a workout, when the workout changes, then no other run starts for the user.
select pg_temp.workout('dddddddd-0000-4000-8000-000000000027', now());
select pg_temp.publish('dddddddd-0000-4000-8000-000000000027');
create temp table preparing as select * from hevy.claim_job();
select pg_temp.later();
update workouts.workouts set notes = 'test21 newer' where id = 'dddddddd-0000-4000-8000-000000000027';
select pg_temp.publish('dddddddd-0000-4000-8000-000000000027');
select ok(not hevy.mark_sending((select workout_id from preparing), (select claim_id from preparing)), 'the run with the old version may not send it');
select is((select count(*)::int from hevy.claim_job()), 0, 'and another run waits until the lock is over');

-- A key that was replaced while the old one was in use.
update hevy.sync_jobs set locked_until = null where workout_id = 'dddddddd-0000-4000-8000-000000000027';
create temp table old_key as select * from hevy.claim_job();
update hevy.links set updated_at = now() + interval '1 second' where user_id = 'aaaaaaaa-0000-4000-8000-000000000021';
select hevy.finish_job(workout_id, claim_id, 'failed', null, 'key_rejected', true) from old_key;
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000027')).status, 'queued', 'a refusal of the old key does not stop the job');

-- Given runs that die, then the app is told, and after 20 tries it stops.
update hevy.sync_jobs set status = 'running', attempts = 19, last_error = null, locked_until = now() - interval '1 second'
where workout_id = 'dddddddd-0000-4000-8000-000000000027';
select is((select count(*)::int from hevy.claim_job()), 1, 'a dead run is followed by a new one');
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000027')).last_error, 'unexpected', 'and the app can tell');
update hevy.sync_jobs set locked_until = now() - interval '1 second' where workout_id = 'dddddddd-0000-4000-8000-000000000027';
select hevy.claim_job();
select is((pg_temp.job('dddddddd-0000-4000-8000-000000000027')).status, 'failed', 'but not after the 20th');

-- Access.
select ok(
  not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'hevy' and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))
  ),
  'app users can run none of the functions in hevy'
);
select ok(
  not has_function_privilege('anon', 'public.hevy_sync_status()', 'execute')
  and not has_function_privilege('anon', 'public.retry_hevy_sync()', 'execute'),
  'and nobody who is not signed in can ask for the status'
);
select is(
  (select count(*)::int from cron.job where jobname = 'hevy-wake-worker' and active), 1, 'the worker is scheduled once'
);

select * from finish();
rollback;
