-- Phase 6 step 4: why the review indexes matter, measured with EXPLAIN ANALYZE.
--
-- Run (Postgres in Docker must be up):
--   docker exec -i studybuddy-postgres psql -U studybuddy -d studybuddy -q < docs/sql/explain-review.sql
--
-- Everything happens inside one transaction that ends with ROLLBACK: the 200 demo users, their
-- 200,000 reviews and the dropped index are all gone afterwards (the last line prints 0).
-- Walkthrough: docs/phase-6-review.md, step 4.
begin;
-- 200 users, each: 1 document, 1 topic, 25 cards; every card has a state; 40 reviews per card.
insert into users (email, password_hash) select 'explain-' || g || '@example.com', 'x' from generate_series(1, 200) g;
insert into documents (user_id, title, source, file_path, status) select id, 'demo.txt', 'txt', 'none/' || id, 'ready' from users where email like 'explain-%';
insert into topics (document_id, position, name, summary) select id, 0, 'Demo', 'Demo' from documents where file_path like 'none/%' and title = 'demo.txt';
insert into cards (topic_id, front, back, created_by) select t.id, 'Q' || g, 'A', 'user' from topics t join documents d on d.id = t.document_id, generate_series(1, 25) g where d.title = 'demo.txt' and t.name = 'Demo';
insert into card_reviews (card_id, user_id, ease_factor, interval_days, repetitions, due_at, last_grade, last_reviewed_at)
  select c.id, d.user_id, 2.5, 6, 2, now() + (random() * 30 - 5) * interval '1 day', 4, now() - interval '1 day'
  from cards c join topics t on t.id = c.topic_id join documents d on d.id = t.document_id where d.title = 'demo.txt';
insert into reviews (card_id, user_id, grade, reviewed_at)
  select c.id, d.user_id, 4, now() - (random() * 365) * interval '1 day'
  from cards c join topics t on t.id = c.topic_id join documents d on d.id = t.document_id, generate_series(1, 40) g where d.title = 'demo.txt';
-- One heavy user (explain-7): 40 more documents of 100 cards, all due in the future except 1 in 100.
insert into documents (user_id, title, source, file_path, status) select u.id, 'heavy.txt', 'txt', 'none/h' || g, 'ready' from users u, generate_series(1, 40) g where u.email = 'explain-7@example.com';
insert into topics (document_id, position, name, summary) select id, 0, 'Heavy', 'Heavy' from documents where title = 'heavy.txt';
insert into cards (topic_id, front, back, created_by) select t.id, 'H' || g, 'A', 'user' from topics t, generate_series(1, 100) g where t.name = 'Heavy';
insert into card_reviews (card_id, user_id, ease_factor, interval_days, repetitions, due_at, last_grade, last_reviewed_at)
  select c.id, d.user_id, 2.5, 6, 2, case when random() < 0.01 then now() - interval '1 hour' else now() + interval '20 days' end, 4, now() - interval '1 day'
  from cards c join topics t on t.id = c.topic_id join documents d on d.id = t.document_id where t.name = 'Heavy';
analyze users; analyze documents; analyze topics; analyze cards; analyze card_reviews; analyze reviews;
select (select count(*) from reviews) as reviews, (select count(*) from card_reviews) as card_reviews;
select id as uid from users where email = 'explain-7@example.com' \gset

\echo '=== A. activity: one user''s reviews in the last year, WITH index reviews(user_id, reviewed_at)'
explain (analyze, costs off, timing on, summary on) select (reviewed_at at time zone 'Asia/Kolkata')::date, count(*) from reviews where user_id = :'uid' and reviewed_at >= now() - interval '366 days' group by 1;

\echo '=== B. the same WITHOUT that index'
drop index reviews_user_id_idx;
explain (analyze, costs off, timing on, summary on) select (reviewed_at at time zone 'Asia/Kolkata')::date, count(*) from reviews where user_id = :'uid' and reviewed_at >= now() - interval '366 days' group by 1;

\echo '=== C. due cards, filtered only through documents.user_id (step 2 first version)'
explain (analyze, costs off, timing on, summary on) select c.id from cards c join topics t on t.id = c.topic_id join documents d on d.id = t.document_id join card_reviews cr on cr.card_id = c.id where d.user_id = :'uid' and cr.due_at < now() + interval '1 day' order by cr.due_at limit 200;

\echo '=== D. due cards, also filtered on card_reviews.user_id (index card_reviews(user_id, due_at))'
explain (analyze, costs off, timing on, summary on) select c.id from cards c join topics t on t.id = c.topic_id join documents d on d.id = t.document_id join card_reviews cr on cr.card_id = c.id where d.user_id = :'uid' and cr.user_id = :'uid' and cr.due_at < now() + interval '1 day' order by cr.due_at limit 200;
rollback;
select count(*) as explain_users_left from users where email like 'explain-%';
