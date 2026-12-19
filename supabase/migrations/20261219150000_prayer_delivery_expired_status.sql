-- A pending delivery that will never be attempted is not pending, it is expired.
--
-- On 2026-12-19, eleven deliveries created on 2026-11-21 were still `pending`, with no error and
-- no attempt, for a subscription that had been inactive since that night. The worker plans and
-- claims deliveries for active subscriptions only, so nothing ever claimed them and nothing ever
-- cancelled them: a queue reporting work it will never do, which is the same shape as a cron run
-- that reports success with nobody to send to.
--
-- The status set had no terminal state for "the moment passed and it was never attempted", so the
-- only options were to leave the row lying or to delete the record that it happened. This adds the
-- third option. It is a constraint, which is what the migration applier can prove.

alter table public.prayer_notification_deliveries
  drop constraint if exists prayer_notification_deliveries_status_check;

alter table public.prayer_notification_deliveries
  add constraint prayer_notification_deliveries_status_check
  check (status in ('pending', 'processing', 'sent', 'failed', 'cancelled', 'expired'));

comment on constraint prayer_notification_deliveries_status_check on public.prayer_notification_deliveries is
  'expired is terminal and means the prayer time passed without an attempt - it is not a failure and not a cancellation, and it is kept so the next reader can see the delivery never happened.';
