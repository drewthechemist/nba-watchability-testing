-- Offline-only transport doubles. Never install on hosted database.
create schema hoop_private;
create schema net;
create schema vault;
create table vault.decrypted_secrets(name text primary key,decrypted_secret text);
insert into vault.decrypted_secrets values('hoop_scheduler_collector_secret',repeat('x',32)),('hoop_scheduler_anon_jwt','eyJfake.fake.fake');
create table net._http_response(id bigint primary key,status_code integer,timed_out boolean,error_msg text);
create table net.http_request_queue(id bigint primary key);
create table net.mock_requests(id bigint generated always as identity primary key,url text);
create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer) returns bigint language sql as $$
 insert into net.mock_requests(url) values(url) returning id;
$$;
create table hoop_private.scheduler(id integer primary key,enabled boolean not null default false,expires_at timestamptz not null default '-infinity',remaining integer not null default 0,next_dispatch timestamptz not null default '-infinity',last_request bigint);
insert into hoop_private.scheduler(id) values(1);
