CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE schedule_assignments
ADD CONSTRAINT schedule_assignments_no_overlap
EXCLUDE USING gist (
  technician_id WITH =,
  tstzrange(scheduled_start, scheduled_end, '[)') WITH &&
)
WHERE (status IN ('SCHEDULED', 'IN_PROGRESS'));
