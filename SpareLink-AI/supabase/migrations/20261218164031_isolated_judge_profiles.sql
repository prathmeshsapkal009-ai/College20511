-- Public walkthrough identifiers only. These profiles never grant a workspace session.
create schema sparelink_demo;
revoke all on schema sparelink_demo from public;
create table sparelink_demo.profiles (
    demo_id text primary key check (length(demo_id) = 64),
    email text unique not null,
    role text not null check (role in ('Factory','Supplier','Admin')),
    business_index integer not null check (business_index in (0,1)),
    enabled boolean not null default true
);
alter table sparelink_demo.profiles enable row level security;
revoke all on sparelink_demo.profiles from public, anon, authenticated;
grant usage on schema sparelink_demo to anon;
grant select on sparelink_demo.profiles to anon;
create policy enabled_walkthroughs on sparelink_demo.profiles for select to anon using (enabled);

-- SHA-256 of the namespaced public demo pair, never a company password.
insert into sparelink_demo.profiles (demo_id,email,role,business_index) values
('71be2597f3c52eb8baa74811b04be5b4270fbbf9545a993236aa7886c38ec1ac','factory@judge.test','Factory',0),
('9416b16e7846f19cc0a19f1f722a23fae4d714e7f653ca0cd71ce2c7613f7173','supplier@judge.test','Supplier',1),
('9da420bb0b8fece4908c7bf30ca3951027d6337211a50ce63e69a00af0f26b03','manager@sparelink.local','Factory',0),
('91f5d03012973de98346add8f5a038434d263e6890c69ccac55801b8b3bd41ea','supplier@sparelink.local','Supplier',1),
('3269c0635cd6b12be7098295a687542d081ea009953c01a7910f4e8a5bc3bd3f','admin@sparelink.local','Admin',0);

create function public.sparelink_demo_profile(profile_id text)
returns table(email text, role text, business_index integer)
language sql stable security invoker set search_path = ''
as $$
    select p.email, p.role, p.business_index
    from sparelink_demo.profiles p
    where p.demo_id = profile_id and p.enabled
$$;
revoke all on function public.sparelink_demo_profile(text) from public, anon, authenticated;
grant execute on function public.sparelink_demo_profile(text) to anon;
