LOCK TABLE queue_call_logs IN ACCESS EXCLUSIVE MODE;

WITH latest_calls AS (
    SELECT DISTINCT ON (queue_id) queue_id, id
    FROM queue_call_logs
    ORDER BY queue_id, call_number DESC
)
DELETE FROM queue_call_logs AS older
USING latest_calls AS latest
WHERE older.queue_id = latest.queue_id
  AND older.id <> latest.id;

ALTER TABLE queue_call_logs
    DROP CONSTRAINT queue_call_logs_queue_id_call_number_key,
    ADD CONSTRAINT queue_call_logs_queue_id_key UNIQUE (queue_id);
