-- workout-service: the body weight behind the volume others see moves by up to 7 kg, not 5 (#276).
--
-- Followers can open a workout and see its sets (#270), so they can work this weight out from the
-- volume. It is drawn when the workout is published and only the volume is stored, so everyone who
-- sees the workout gets the same number, and the next workout gets another.
-- Still rounded to the nearest 10 kg first: without that, the average of many workouts is the real weight.
-- Workouts already published keep their volume. Grants stay as they were (create or replace).
create or replace function workouts.shared_body_weight_kg(p_user_id uuid, p_at timestamptz)
returns numeric
language sql
volatile
set search_path = ''
as $$
  select greatest(round(bm.weight_kg, -1), 10) + round((random() * 14 - 7)::numeric, 1)
  from workouts.body_measurements bm
  where bm.user_id = p_user_id and bm.weight_kg is not null
  order by
    bm.measured_at <= p_at desc,
    case when bm.measured_at <= p_at then p_at - bm.measured_at else bm.measured_at - p_at end,
    bm.updated_at desc,
    bm.id desc
  limit 1;
$$;
