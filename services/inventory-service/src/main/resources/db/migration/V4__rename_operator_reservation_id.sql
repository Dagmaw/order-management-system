-- Correct the column name while preserving any existing assignments.
ALTER TABLE public.operator_reservation_access
    RENAME COLUMN reservatiopn_id TO reservation_id;