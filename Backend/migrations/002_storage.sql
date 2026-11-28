-- Parosiyo — 002 image storage
-- Public-read bucket for logos and menu photos. Files live under
-- "<restaurant_id>/..." and only that restaurant's owner/manager may write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media'
    and public.has_role(((storage.foldername(name))[1])::uuid, array['owner','manager']));
create policy media_update on storage.objects for update to authenticated
  using (bucket_id = 'media'
    and public.has_role(((storage.foldername(name))[1])::uuid, array['owner','manager']));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media'
    and public.has_role(((storage.foldername(name))[1])::uuid, array['owner','manager']));
