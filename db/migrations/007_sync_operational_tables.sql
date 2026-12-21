-- Migration 007: Allow operational tables in farm_entities cloud sync
ALTER TABLE farm_entities DROP CONSTRAINT IF EXISTS farm_entities_entity_type_check;
ALTER TABLE farm_entities
  ADD CONSTRAINT farm_entities_entity_type_check
  CHECK (entity_type IN (
    'farm', 'animal', 'lot', 'pasture',
    'reproduction', 'milking', 'weight', 'health', 'finance',
    'inventory', 'nutrition_plan', 'farm_task', 'health_schedule'
  ));

INSERT INTO schema_migrations (version)
VALUES ('007_sync_operational_tables')
ON CONFLICT (version) DO NOTHING;
