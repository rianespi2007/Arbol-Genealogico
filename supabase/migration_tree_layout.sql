-- ============================================================================
-- MIGRACIÓN: PERSISTENCIA COMPARTIDA DEL DISEÑO DEL ÁRBOL GENEALÓGICO
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase para que
-- la organización visual del árbol ajustada por el administrador se guarde
-- en PostgreSQL y se muestre automáticamente en el modo público.
-- ============================================================================

alter table public.family_settings
  add column if not exists tree_layout jsonb not null default '{"positions":{},"edgePrefs":{}}'::jsonb;
