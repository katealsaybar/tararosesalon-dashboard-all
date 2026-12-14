-- dec_callback_rule.sql (14 Dec 2026, Kate: the notice is for blast chats where nobody has answered the client, "or automessage ang last reply").
-- APPLIED on Supabase gvijxenafoowajqktqvd on 14 Dec 2026. Replaces the first rule of dec_phone_callback.sql and dec_callback_wa.sql ("no person has ever answered") with:
--   a chat needs a call back when HER LAST MESSAGE has had no reply from a PERSON (an automatic reply does not count) for 60 minutes, she did not ask to stop, and she has no booking from today on.
--   It covers a chat nobody ever answered AND a chat she wrote to again later where only the flow answered. It clears when a person replies or she books.
-- dec_qa_unanswered_since(msgs) gives the time of her last message when no person message follows it, otherwise null.
-- dec_callback_notify(): a chat is told again if she writes again and goes unanswered (callback_notified_at older than her last message); batch key dec-callback-<chat id>-<her last message time>.
-- Both functions below are the live definitions. dec_qa_list also gives callback_due_at = her last message + 60 minutes.
create or replace function public.dec_qa_unanswered_since(p_msgs jsonb) returns timestamptz
language sql immutable as $$
  with lc as (select max((m ->> 'ts')::bigint) ts from jsonb_array_elements(coalesce(p_msgs, '[]'::jsonb)) m where m ->> 'w' = 'c')
  select case when lc.ts is not null and not exists (
           select 1 from jsonb_array_elements(coalesce(p_msgs, '[]'::jsonb)) m
           where m ->> 'w' = 's' and coalesce((m ->> 'auto')::boolean, false) = false and (m ->> 'ts')::bigint > lc.ts)
         then to_timestamp(lc.ts) end
  from lc
$$;

-- dec_callback_notify(): in the database, see: select pg_get_functiondef('public.dec_callback_notify()'::regprocedure);
-- dec_qa_list(text):     in the database, see: select pg_get_functiondef('public.dec_qa_list(text)'::regprocedure);
-- (pasted in full when applied on 14 Dec 2026; the callback column is  public.dec_qa_unanswered_since(c.msgs) <= now() - interval '60 minutes' and not removal and no booking from today on)
