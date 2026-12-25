-- social-service: the numbers on the profile of someone you follow (#271).
--
-- Runs as the caller, so the policy on social.feed_items decides which workouts count, exactly as in
-- the feed: nothing for someone who does not follow. Private workouts are left out for the owner too.

-- Counted here, so the phone never downloads every workout. The phone gives the times, since a week
-- starts at midnight where the reader is: p_week_starts is the start of each week, oldest first, and
-- the last one has no end.
--
-- {
--   "workouts": 12, "volumeKg": 4300.5,          (since p_volume_since; vague, see #259)
--   "weeks": [0, 2, ...],                        (workouts per week, as p_week_starts)
--   "exercises": [{                              (most trained first)
--     "exerciseId", "name", "workouts",
--     "heaviest": {"weightKg", "reps"} | null,
--     "mostReps": {"weightKg" | null, "reps"} | null
--   }]
-- }
create function social.profile_stats(p_user_id uuid, p_volume_since timestamptz, p_week_starts timestamptz[])
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as materialized (
    select f.workout_id, f.ended_at, f.summary, f.exercises
    from social.feed_items f
    where f.user_id = p_user_id and f.visibility <> 'private'
  ),
  weeks as (
    select w.week_start, w.position, lead(w.week_start) over (order by w.position) as week_end
    from unnest(p_week_starts) with ordinality as w (week_start, position)
  ),
  -- From the summary, which every row has. An exercise with only warm-ups has 0 sets there.
  trained as (
    select
      e ->> 'exerciseId' as exercise_id,
      count(distinct m.workout_id) as workouts,
      max(m.ended_at) as last_at,
      -- A renamed exercise is shown with its newest name.
      (array_agg(e ->> 'name' order by m.ended_at desc))[1] as name
    from mine m
    cross join lateral jsonb_path_query(m.summary, '$.exercises[*]') e
    where (e ->> 'sets')::integer > 0
    group by e ->> 'exerciseId'
  ),
  -- Same rules as the records in the app: warm-ups count (#145), and the weight is the logged one, never
  -- body weight. Assisted exercises have no records, and floors and steps are not reps.
  record_sets as materialized (
    select e ->> 'exerciseId' as exercise_id, (s ->> 'reps')::integer as reps, nullif((s ->> 'weightKg')::numeric, 0) as weight_kg
    from mine m
    cross join lateral jsonb_path_query(m.exercises, '$[*]') e
    cross join lateral jsonb_path_query(e, '$.sets[*]') s
    where e ->> 'type' in ('weight_reps', 'reps_only', 'bodyweight_weighted') and (s ->> 'reps')::integer > 0
  ),
  heaviest as (
    select distinct on (r.exercise_id) r.exercise_id, r.weight_kg, r.reps
    from record_sets r
    where r.weight_kg > 0
    order by r.exercise_id, r.weight_kg desc, r.reps desc
  ),
  most_reps as (
    select distinct on (r.exercise_id) r.exercise_id, r.weight_kg, r.reps
    from record_sets r
    order by r.exercise_id, r.reps desc, r.weight_kg desc nulls last
  )
  select jsonb_build_object(
    'workouts', (select count(*) from mine),
    'volumeKg', (
      select coalesce(sum((m.summary ->> 'totalVolumeKg')::numeric), 0) from mine m where m.ended_at >= p_volume_since
    ),
    'weeks', (
      select coalesce(jsonb_agg(
        (select count(*) from mine m where m.ended_at >= w.week_start and (w.week_end is null or m.ended_at < w.week_end))
        order by w.position
      ), '[]'::jsonb)
      from weeks w
    ),
    'exercises', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'exerciseId', t.exercise_id,
          'name', t.name,
          'workouts', t.workouts,
          'heaviest', case when h.exercise_id is not null then jsonb_build_object('weightKg', h.weight_kg, 'reps', h.reps) end,
          'mostReps', case when r.exercise_id is not null then jsonb_build_object('weightKg', r.weight_kg, 'reps', r.reps) end
        )
        order by t.workouts desc, t.last_at desc, t.name, t.exercise_id
      ), '[]'::jsonb)
      from trained t
      left join heaviest h using (exercise_id)
      left join most_reps r using (exercise_id)
    )
  );
$$;

revoke all on function social.profile_stats(uuid, timestamptz, timestamptz[]) from public, anon;
grant execute on function social.profile_stats(uuid, timestamptz, timestamptz[]) to authenticated;
