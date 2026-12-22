-- Applied as the database administrator. Keep this schema outside the Data API.
begin;
do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'sentinelx_app') then
        create role sentinelx_app nologin nosuperuser nocreatedb nocreaterole nobypassrls;
    end if;
end
$$;
create schema if not exists sentinelx;
revoke all on schema sentinelx from public, anon, authenticated;
grant usage on schema sentinelx to sentinelx_app;
set local search_path = sentinelx, pg_catalog;

create table if not exists payments (
    rowid bigint generated always as identity,
    source text not null check (source in ('history','live','replay')),
    id text not null,
    ts text not null,
    customer text not null,
    account text not null,
    recipient text not null,
    device text not null,
    amount double precision not null check (amount > 0),
    channel text not null,
    category text not null,
    probability double precision not null check (probability between 0 and 1),
    route text not null,
    status text not null,
    payload text not null,
    vector bytea not null,
    label integer check (label in (0,1)),
    model text not null,
    primary key(source,id)
);
alter table payments add column if not exists signals text;
create index if not exists source_time on payments(source, ts, rowid);
create index if not exists cases on payments(source, status, route);
create index if not exists by_customer on payments(source, customer, ts);
create index if not exists by_account on payments(source, account, ts);
create index if not exists by_recipient on payments(source, recipient, ts);
create index if not exists by_device on payments(source, device, ts);
create table if not exists notes (
    rowid bigint generated always as identity primary key,
    source text not null, id text not null, at text not null,
    outcome text not null, remarks text not null, owner text not null
);
create index if not exists note_history on notes(source, id, rowid);
create table if not exists outbox (
    seq bigint generated always as identity primary key,
    topic text not null, event_key text not null, body text not null
);
create table if not exists metadata (version text primary key);
create table if not exists training_cases (
    id text primary key, reason text not null, saved text not null, features text not null,
    decision text not null default 'Pending' check (decision in ('Pending','Fraud','Legitimate','Excluded')),
    revision integer not null default 0
);
create index if not exists training_by_state on training_cases(decision, saved desc);
create table if not exists training_audit (
    id text references training_cases(id), revision integer, at text not null, decision text not null,
    reviewer text not null, evidence text not null, primary key(id,revision)
);

do $$
declare t text;
begin
    foreach t in array array['payments','notes','outbox','metadata','training_cases','training_audit']
    loop
        execute format('alter table sentinelx.%I enable row level security', t);
        execute format('revoke all on sentinelx.%I from public, anon, authenticated', t);
        execute format('drop policy if exists server_access on sentinelx.%I', t);
        execute format('create policy server_access on sentinelx.%I for all to sentinelx_app using (true) with check (true)', t);
    end loop;
end
$$;
grant select,insert on payments,notes,training_cases,training_audit,metadata,outbox to sentinelx_app;
grant update(status) on payments to sentinelx_app;
grant update(decision,revision) on training_cases to sentinelx_app;
grant delete on payments,metadata,outbox to sentinelx_app;
grant usage on all sequences in schema sentinelx to sentinelx_app;
commit;
