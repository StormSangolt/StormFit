-- #150: support failure set kind alongside normal, warmup and drop.
alter type workouts.set_kind add value if not exists 'failure';
