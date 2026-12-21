-- 21 Dec 2026 (Kate: "usable across all salons"): a gift is used at any salon, so the sale no longer records one.
-- Applied to the live database the same day. gifts.salon now allows empty; its check (SAA, KCA, MC, AQ) still holds for any value that is set.
-- gift_save reads salon with nullif(..., ''), so the form sends nothing. gift_events.salon was already nullable.
-- The tracker still asks which salon a gift was redeemed at.
alter table public.gifts alter column salon drop not null;
-- gift_save: only the salon value in the insert changed, p ->> 'salon' became nullif(p ->> 'salon', ''). The full function is in this migration's run history.
