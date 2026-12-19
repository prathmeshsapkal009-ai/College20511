-- Optional Supabase migration. Provision users via trusted admin SQL only.
begin;
create table profiles(id uuid primary key references auth.users, full_name text,email text,role text not null check(role in ('admin','investigator','analyst')), created_at timestamptz default now());
create table datasets(id uuid primary key default gen_random_uuid(), dataset_name text not null,source_url text,license text,record_count bigint,upload_date timestamptz default now(),processing_status text);
create table customers(dataset_id uuid references datasets,customer_id text,age_group text,created_at timestamptz default now(),primary key(dataset_id,customer_id));
create table merchants(dataset_id uuid references datasets,merchant_id text,category text,created_at timestamptz default now(),primary key(dataset_id,merchant_id));
create table transactions(transaction_id uuid primary key default gen_random_uuid(),dataset_id uuid not null references datasets,source_id text not null,customer_id text not null,merchant_id text not null,amount numeric check(amount>=0),category text,simulation_step integer,transaction_timestamp timestamptz,actual_fraud_label boolean,is_synthetic boolean not null,created_at timestamptz default now(),unique(dataset_id,source_id),foreign key(dataset_id,customer_id) references customers,foreign key(dataset_id,merchant_id) references merchants);
create index tx_step on transactions(dataset_id,simulation_step);
create index tx_customer on transactions(dataset_id,customer_id);
create index tx_merchant on transactions(dataset_id,merchant_id);
create table model_versions(model_id uuid primary key default gen_random_uuid(),model_version text unique,algorithm text,training_date timestamptz,precision numeric,recall numeric,f1_score numeric,roc_auc numeric,pr_auc numeric,deployment_status text);
create table predictions(id uuid primary key default gen_random_uuid(),transaction_id uuid references transactions,predicted_class text,risk_score numeric check(risk_score between 0 and 100),risk_level text,model_version text references model_versions(model_version),prediction_timestamp timestamptz default now(),explanation jsonb,unique(transaction_id,model_version));
create table entity_relationships(id uuid primary key default gen_random_uuid(),dataset_id uuid references datasets,source_entity_id text,source_entity_type text,target_entity_id text,target_entity_type text,relationship_type text,relationship_weight numeric);
create table investigations(case_id uuid primary key default gen_random_uuid(), transaction_id uuid not null references transactions,assigned_investigator uuid references profiles,priority text,status text,created_at timestamptz default now(),updated_at timestamptz default now(),unique(case_id,transaction_id));
create index assigned on investigations(assigned_investigator);
create table feedback(feedback_id uuid primary key default gen_random_uuid(),case_id uuid not null,transaction_id uuid not null,investigator_id uuid not null references profiles,review_outcome text,confirmed_label boolean,remarks text,confidence_level text,model_version text not null,reviewed_at timestamptz default now(),foreign key(case_id,transaction_id) references investigations(case_id,transaction_id),foreign key(transaction_id,model_version) references predictions(transaction_id,model_version));
create table drift_logs(drift_id uuid primary key default gen_random_uuid(),dataset_id uuid references datasets,feature_name text,reference_window text,current_window text,drift_statistic numeric,p_value numeric,severity text,drift_detected boolean,detected_at timestamptz default now());
create table audit_logs(id uuid primary key default gen_random_uuid(),user_id uuid references profiles,action text,entity_type text,entity_id text,timestamp timestamptz default now());
create function public.sx_role() returns text language sql stable security definer set search_path='' as $$select role from public.profiles where id=auth.uid()$$;
do $$declare t text;
begin
foreach t in array array['profiles','datasets','customers','merchants','transactions','model_versions','predictions','entity_relationships','investigations','feedback','drift_logs','audit_logs'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from anon, authenticated',t);
 execute format('grant select on %I to authenticated',t);
 execute format('create policy admin_read on %I for select to authenticated using(public.sx_role()=''admin'')',t);
 if t in ('datasets','model_versions','drift_logs') then
 execute format('create policy analytics on %I for select to authenticated using(public.sx_role() in (''investigator'',''analyst''))',t);
 end if;
end loop;
end$$;
create policy own_profile on profiles for select to authenticated using(id=auth.uid());
create policy own_cases on investigations for select to authenticated using(public.sx_role()='investigator' and assigned_investigator=auth.uid());
create policy own_reviews on feedback for select to authenticated using(investigator_id=auth.uid());
grant insert on feedback to authenticated;
create policy review on feedback for insert to authenticated with check(public.sx_role()='investigator' and investigator_id=auth.uid() and confirmed_label is null and exists(select 1 from investigations i where i.case_id=feedback.case_id and i.assigned_investigator=auth.uid()));
commit;
