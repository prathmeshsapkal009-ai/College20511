-- Loaded only by the private, local Supabase database initializer.
\getenv password SENTINEL_APP_PASSWORD
alter role sentinelx_app login password :'password';
