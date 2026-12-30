-- =====================================================================
-- MAPSTUDIO PRO v5 — CLEAN SUPABASE SETUP (Copy-Paste into SQL Editor)
-- =====================================================================
-- WARNING: The DROP statements below delete existing tables with these names.
drop table if exists public.studio_routes cascade;
drop table if exists public.channel_profiles cascade;

create extension if not exists "pgcrypto";

-- 1) Channel Branding (Logo, Channel Name, Watermark, Accent Color)
create table public.channel_profiles (
  channel text primary key check (channel in ('jaunpur', 'up', 'bharat', 'routemath')),
  display_name text not null default '',
  watermark text not null default '',
  logo_url text not null default '',
  accent text not null default '#f59e0b',
  updated_at timestamptz not null default now()
);

-- 2) Saved Multi-Leg Routes, Hooks, Stops, Promo Banners & Camera Keyframes
create table public.studio_routes (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('jaunpur', 'up', 'bharat', 'routemath')),
  name text not null,
  summary_meta jsonb not null default '{}'::jsonb,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_studio_routes_channel_updated
  on public.studio_routes (channel, updated_at desc);

-- Security: Enable RLS so public/anon keys cannot access data.
-- Vercel API routes verify your STUDIO_PASSWORD cookie first, then use service_role.
alter table public.channel_profiles enable row level security;
alter table public.studio_routes enable row level security;
