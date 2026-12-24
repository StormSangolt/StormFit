begin;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'd@example.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'e@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d1", "role": "authenticated"}';

select lives_ok(
  $$
    insert into workouts.routines (id, owner_id, name, template_day_id)
    values ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 'Push', 'push')
    on conflict (id) do update set name = excluded.name, template_day_id = excluded.template_day_id
  $$,
  'the owner saves a routine with the ready-made day it came from'
);

select lives_ok(
  $$
    insert into workouts.routines (id, owner_id, name)
    values ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 'Press')
    on conflict (id) do update set name = excluded.name
  $$,
  'an older app version can rename it without knowing the column'
);

select results_eq(
  $$ select name, template_day_id from workouts.routines where id = '00000000-0000-4000-8000-0000000000f1' $$,
  $$ values ('Press'::text, 'push'::text) $$,
  'the renamed routine keeps its day'
);

select lives_ok(
  $$
    insert into workouts.routines (id, owner_id, name)
    values ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-0000-0000-0000000000d1', 'Mine')
  $$,
  'a routine works without a day'
);

select throws_ok(
  $$ update workouts.routines set template_day_id = '' where id = '00000000-0000-4000-8000-0000000000f2' $$,
  '23514',
  null,
  'an empty day is refused'
);

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d2", "role": "authenticated"}';

select is_empty(
  $$ select template_day_id from workouts.routines where id = '00000000-0000-4000-8000-0000000000f1' $$,
  'another user cannot read it'
);

select * from finish();
rollback;
