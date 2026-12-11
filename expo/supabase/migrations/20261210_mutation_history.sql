-- BioAnalyzer Phase 4 — Migration 01: Persistent Mutation History Table & RLS
-- Apply in Supabase SQL Editor after reviewing the Phase A Database Audit.
-- Safe to run on a clean database (uses IF NOT EXISTS and idempotent policy drops).

create table if not exists public.mutation_history (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Structure & mutation identity
  structure_name text not null check (char_length(trim(structure_name)) > 0),
  structure_identifier text,
  chain_id text not null check (char_length(chain_id) <= 2),
  residue_number integer not null,
  insertion_code text not null default '' check (char_length(insertion_code) <= 1),
  wild_type_residue text not null check (char_length(wild_type_residue) = 3),
  target_amino_acid text not null check (char_length(target_amino_acid) = 3),

  -- Execution status & timing
  status text not null check (status in ('completed', 'failed', 'cancelled')),
  runtime_seconds double precision check (runtime_seconds is null or runtime_seconds >= 0),
  frame_count integer not null default 0 check (frame_count >= 0),

  -- Scientific metrics, protocol, and backend stage timings (no large PDB blobs here)
  metrics jsonb,
  protocol jsonb,
  animation_protocol_note text,
  timeline_events jsonb not null default '[]'::jsonb,

  -- Error details (for failed / cancelled runs)
  error_kind text,
  error_message text,

  -- References to private Supabase Storage objects
  storage_bucket text not null default 'mutation-structures',
  wt_pdb_path text,
  mutant_pdb_path text,
  animation_frames_path text
);

-- Indexes for fast user-scoped, newest-first paginated history queries
create index if not exists idx_mutation_history_user_created
  on public.mutation_history (user_id, created_at desc);

create index if not exists idx_mutation_history_user_status
  on public.mutation_history (user_id, status, created_at desc);

-- Automatically maintain updated_at on row updates
create or replace function public.set_mutation_history_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_mutation_history_updated_at on public.mutation_history;
create trigger trg_mutation_history_updated_at
  before update on public.mutation_history
  for each row
  execute function public.set_mutation_history_updated_at();

-- Strict Row Level Security: only authenticated owners can access their rows
alter table public.mutation_history enable row level security;

revoke all on public.mutation_history from anon;
grant select, insert, update, delete on public.mutation_history to authenticated;

drop policy if exists "Users can view their own mutation history" on public.mutation_history;
create policy "Users can view their own mutation history"
  on public.mutation_history
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own mutation history" on public.mutation_history;
create policy "Users can insert their own mutation history"
  on public.mutation_history
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own mutation history" on public.mutation_history;
create policy "Users can update their own mutation history"
  on public.mutation_history
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own mutation history" on public.mutation_history;
create policy "Users can delete their own mutation history"
  on public.mutation_history
  for delete
  to authenticated
  using (auth.uid() = user_id);
