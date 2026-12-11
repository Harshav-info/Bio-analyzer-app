-- BioAnalyzer Phase 4 — Migration 02: Private Storage Bucket & RLS for Mutation Structures
-- Stores WT PDB, Mutant PDB, and genuine OpenMM animation frames outside PostgreSQL rows.
-- Object key convention: {user_id}/{mutation_id}/{wild_type.pdb | mutant.pdb | animation_frames.json}

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'mutation-structures',
  'mutation-structures',
  false,
  10485760, -- 10 MB per object
  array['text/plain', 'application/json', 'chemical/x-pdb']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS policies on storage.objects: enforce per-user folder isolation via auth.uid()
drop policy if exists "Users can read own mutation structures" on storage.objects;
create policy "Users can read own mutation structures"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'mutation-structures'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can upload own mutation structures" on storage.objects;
create policy "Users can upload own mutation structures"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'mutation-structures'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can update own mutation structures" on storage.objects;
create policy "Users can update own mutation structures"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'mutation-structures'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'mutation-structures'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own mutation structures" on storage.objects;
create policy "Users can delete own mutation structures"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'mutation-structures'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
