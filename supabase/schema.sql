-- ============================================================
-- Kurashi - Supabase schema
-- Eseguire nel SQL Editor del progetto Supabase.
-- Si può rieseguire da cima a fondo quante volte si vuole: non
-- tocca i dati già salvati e non dà errori "esiste già".
-- Ogni riga appartiene a un utente (user_id) e le policy RLS
-- permettono di leggere/scrivere SOLO le proprie righe.
-- ============================================================

create extension if not exists "pgcrypto";

-- ------------------------------------------------------------
-- OBIETTIVI (breve = 1 mese, medio = 4 mesi, lungo = 1 anno o più)
-- ------------------------------------------------------------
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  area text not null default 'progetti',
  horizon text not null default 'short' check (horizon in ('short','medium','long')),
  description text,
  start_date date not null default current_date,
  due_date date not null default (current_date + 30),
  -- usato solo se l'obiettivo non ha né milestone né abitudini collegate
  manual_progress int not null default 0 check (manual_progress between 0 and 100),
  status text not null default 'active' check (status in ('active','done','archived')),
  notion_page_id text,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid references goals(id) on delete cascade, -- vuoto = esame indipendente
  title text not null,
  done boolean not null default false,
  done_at timestamptz,
  position int not null default 0,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- ABITUDINI
--   kind = 'check' (sì/no) oppure 'qty' (quantitativa: target + unità)
--   days = giorni della settimana in cui è prevista (1 = lunedì ... 7 = domenica)
--   goal_id = obiettivo a cui contribuisce
-- ------------------------------------------------------------
create table if not exists habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  area text not null default 'salute',
  kind text not null default 'check' check (kind in ('check','qty')),
  target numeric(10,2) not null default 1,
  step numeric(10,2) not null default 1,
  unit text,
  days int[] not null default '{1,2,3,4,5,6,7}',
  goal_id uuid references goals(id) on delete set null,
  start_date date not null default current_date,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id uuid not null references habits(id) on delete cascade,
  log_date date not null,
  value numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (habit_id, log_date)
);

-- ------------------------------------------------------------
-- FOCUS: ogni sessione del timer, da dedicare a un obiettivo, un'abitudine o un esame.
-- completed = false se è stata interrotta prima della fine.
-- ------------------------------------------------------------
create table if not exists focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  duration_min int not null,
  completed boolean not null default false,
  goal_id uuid references goals(id) on delete set null,
  habit_id uuid references habits(id) on delete set null,
  label text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- BENESSERE
-- ------------------------------------------------------------
create table if not exists mood_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  logged_at timestamptz not null default now(),
  mood int check (mood between 1 and 5),
  energy int check (energy between 1 and 5),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sleep_date date not null,            -- la mattina in cui ti sei svegliato
  hours numeric(4,2) not null check (hours >= 0 and hours <= 24),
  quality int check (quality between 1 and 5),
  created_at timestamptz not null default now(),
  unique (user_id, sleep_date)
);

create table if not exists weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date date not null,
  kg numeric(5,2) not null check (kg > 0),
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create table if not exists workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workout_date date not null default current_date,
  kind text not null default 'Altro',
  minutes int not null default 30 check (minutes > 0),
  intensity int check (intensity between 1 and 5),
  note text,
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- LETTURA (bookmark Raindrop.io + link aggiunti a mano)
-- ------------------------------------------------------------
create table if not exists reading_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source text not null default 'manual',      -- 'manual' | 'raindrop'
  external_id text,
  title text not null,
  url text,
  cover text,
  status text not null default 'todo' check (status in ('todo','reading','done')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, source, external_id)
);

-- ------------------------------------------------------------
-- EVIDENZIAZIONI (dal second brain: Kindle, Raindrop...) per le "Riscoperte"
--   uid = id stabile (id Raindrop, oppure hash file+testo): rende la sync idempotente
--   La sync (scripts/sync_second_brain.py) scrive solo le colonne di contenuto;
--   favorite / muted / times_reviewed / last_reviewed_on li gestisce l'app.
-- ------------------------------------------------------------
create table if not exists highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  uid text not null,
  text text not null,
  note text,
  location text,                     -- "p. 7", oppure la data dell'evidenziazione
  source_title text not null,
  source_author text,
  source_url text,
  source_kind text,                  -- libro | articolo | video | nota ...
  source_file text,
  highlighted_at timestamptz,
  content_hash text,
  favorite boolean not null default false,
  muted boolean not null default false,
  times_reviewed int not null default 0,
  last_reviewed_on date,
  created_at timestamptz not null default now(),
  unique (user_id, uid)
);
create index if not exists highlights_source_idx on highlights (source_file);

-- ------------------------------------------------------------
-- ALIMENTAZIONE (piano dei pasti, senza calcoli nutrizionali)
--   foods         = ricettario: alimenti singoli (food), piatti con ingredienti (dish)
--                   e pasti salvati (meal), richiamabili in un tocco
--   meal_entries  = cosa mangi, in che giorno, a che pasto e quanto; "eaten" è la spunta
--   meal_templates= giorni o settimane salvati come modello da riapplicare
--   Le righe del piano copiano nome/quantità/ingredienti: modificare una ricetta
--   non cambia i giorni già pianificati.
-- ------------------------------------------------------------
create table if not exists foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null default 'food' check (kind in ('food','dish','meal')),
  name text not null,
  qty numeric(8,2),                          -- quantità di default (per un piatto: porzioni)
  unit text,                                 -- g | ml | pz | cucchiaio | cucchiaino | fetta | porzione
  items jsonb not null default '[]'::jsonb,  -- dish: ingredienti per 1 porzione; meal: righe del pasto
  favorite boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists meal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null,
  slot text not null check (slot in ('colazione','spuntino_mattina','pranzo','spuntino_pomeriggio','cena')),
  food_id uuid references foods(id) on delete set null,
  name text not null,
  qty numeric(8,2),
  unit text,
  items jsonb not null default '[]'::jsonb,
  eaten boolean not null default false,
  extra boolean not null default false,      -- fuori programma, aggiunto mentre mangi
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists meal_entries_date_idx on meal_entries (entry_date);

create table if not exists meal_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null default 'day' check (kind in ('day','week')),
  entries jsonb not null default '[]'::jsonb, -- [{ dow (1-7, solo settimana), slot, food_id, name, qty, unit, items }]
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- FINANZE: quanto si è speso in un mese per ogni voce. Una riga per mese e voce;
-- month è il primo del mese, category l'id della voce (settings.data.financeCats).
-- ------------------------------------------------------------
create table if not exists finance_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  category text not null,
  amount numeric(10,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, month, category)
);

-- ------------------------------------------------------------
-- IMPOSTAZIONI (una riga per utente, contenuto libero in JSON)
-- ------------------------------------------------------------
create table if not exists settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- SICUREZZA: RLS - solo le proprie righe, e solo dagli account di Kurashi.
-- Il progetto Supabase è condiviso con PDTravel, che ha altri account:
-- quelli possono fare login ma qui non leggono né scrivono nulla.
-- Le email autorizzate vivono in UN solo posto: la funzione kurashi_allowed()
-- (stesse email di USERS in js/config.js). Per cambiarle basta
-- modificarle qui e rieseguire il file. Ognuno vede solo le proprie righe.
-- ------------------------------------------------------------
create or replace function public.kurashi_allowed()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(lower(auth.jwt() ->> 'email') in ('leonardobolli@gmail.com', 'biagettimariachiara@gmail.com', '23leo07@gmail.com'), false)
$$;
revoke execute on function public.kurashi_allowed() from public, anon;
grant execute on function public.kurashi_allowed() to authenticated;

-- "(select …)" fa calcolare auth.uid() e il controllo dell'email una volta per query,
-- non una per riga (consiglio di Supabase per le prestazioni delle policy).
do $$
declare t text;
begin
  foreach t in array array[
    'goals','milestones','habits','habit_logs','focus_sessions',
    'mood_logs','sleep_logs','weight_logs','workouts','reading_items','highlights','settings',
    'foods','meal_entries','meal_templates','finance_entries'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "own rows" on %I', t);
    execute format(
      'create policy "own rows" on %I for all to authenticated '
      'using (user_id = (select auth.uid()) and (select public.kurashi_allowed())) '
      'with check (user_id = (select auth.uid()) and (select public.kurashi_allowed()))',
      t
    );
  end loop;
end $$;

-- ------------------------------------------------------------
-- IMPOSTAZIONI: salvataggio parziale. L'app manda solo le chiavi cambiate e il
-- server le unisce a quelle esistenti in un colpo solo: due dispositivi che
-- cambiano impostazioni diverse non si sovrascrivono a vicenda.
-- security invoker = gira con i permessi di chi chiama, quindi valgono le policy RLS.
-- ------------------------------------------------------------
create or replace function public.kurashi_settings_patch(patch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare merged jsonb;
begin
  if patch is null or jsonb_typeof(patch) <> 'object' then
    raise exception 'patch deve essere un oggetto JSON' using errcode = '22023';
  end if;
  insert into public.settings as s (user_id, data, updated_at)
  values ((select auth.uid()), patch, now())
  on conflict (user_id) do update
    set data = coalesce(s.data, '{}'::jsonb) || excluded.data,
        updated_at = now()
  returning s.data into merged;
  return merged;
end;
$$;
revoke execute on function public.kurashi_settings_patch(jsonb) from public, anon;
grant execute on function public.kurashi_settings_patch(jsonb) to authenticated;

-- ------------------------------------------------------------
-- REALTIME: le modifiche arrivano in tempo reale su tutti i dispositivi
-- ------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'goals','milestones','habits','habit_logs','focus_sessions',
    'mood_logs','sleep_logs','weight_logs','workouts','reading_items','highlights',
    'foods','meal_entries','meal_templates','finance_entries','settings'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then
      null; -- già presente
    end;
  end loop;
end $$;

create index if not exists habit_logs_date_idx on habit_logs (log_date);
create index if not exists focus_sessions_started_idx on focus_sessions (started_at);
create index if not exists mood_logs_logged_idx on mood_logs (logged_at);

-- ------------------------------------------------------------
-- MIGRAZIONI: colonne aggiunte dopo la prima versione. Sicuro rieseguirle.
-- ------------------------------------------------------------
-- Sottotappe: una tappa può avere tappe figlie (parent_id). Eliminando la tappa, spariscono anche le figlie.
alter table milestones add column if not exists parent_id uuid references milestones(id) on delete cascade;
create index if not exists milestones_parent_idx on milestones (parent_id);

-- Libri (da Goodreads o a mano): stessa tabella dei link da leggere, con pagine e avanzamento
alter table reading_items add column if not exists kind text not null default 'link';   -- link | book
alter table reading_items add column if not exists author text;
alter table reading_items add column if not exists pages int;
alter table reading_items add column if not exists current_page int not null default 0;
alter table reading_items add column if not exists goodreads_url text;

-- Obiettivi ricorrenti (es. "leggi un libro al mese"): un 4° orizzonte, con un periodo che si
-- rinnova da solo invece di inizio/scadenza fissi.
alter table goals drop constraint if exists goals_horizon_check;
alter table goals add constraint goals_horizon_check check (horizon in ('short','medium','long','recurring'));
alter table goals add column if not exists period text check (period in ('week','month','year'));

-- Gerarchia: un obiettivo a breve/medio termine può far parte di uno a orizzonte più lungo;
-- l'avanzamento del genitore fa la media anche di quello dei figli collegati.
alter table goals add column if not exists parent_goal_id uuid references goals(id) on delete set null;
create index if not exists goals_parent_idx on goals (parent_goal_id);

-- Obiettivo di peso (Benessere → Peso): se collegato, l'avanzamento tiene conto della distanza
-- dal peso di partenza (al peso registrato più vicino all'inizio dell'obiettivo) verso il "peso
-- ideale" impostato in Impostazioni (settings.data->>'weightTarget'), un'unica fonte di verità
-- invece di un numero duplicato qui.
alter table goals add column if not exists weight_linked boolean not null default false;

-- Esami (Studio): una tappa può essere marcata come esame, con tre fasi (primo studio, ripasso,
-- preparazione). Le sue sottotappe diventano gli argomenti di una fase; "phase" dice di quale.
alter table milestones add column if not exists is_exam boolean not null default false;
alter table milestones add column if not exists phase text check (phase in ('studio','ripasso','preparazione'));
alter table milestones add column if not exists exam_date date;
alter table milestones add column if not exists exam_cfu numeric(4,1);
alter table milestones add column if not exists exam_grade text;

-- Una sessione di focus può essere dedicata a un esame specifico (come già per obiettivo/abitudine)
alter table focus_sessions add column if not exists milestone_id uuid references milestones(id) on delete set null;

-- Sfondi personali (Impostazioni → Aspetto): foto già ridotte e in bianco e nero, in un bucket
-- privato. Ogni file sta in una cartella col proprio user id; solo l'account di Kurashi lo vede.
insert into storage.buckets (id, name, public) values ('kurashi-backgrounds', 'kurashi-backgrounds', false)
  on conflict (id) do nothing;
drop policy if exists "kurashi backgrounds own" on storage.objects;
create policy "kurashi backgrounds own" on storage.objects for all to authenticated
  using (bucket_id = 'kurashi-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.kurashi_allowed()))
  with check (bucket_id = 'kurashi-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.kurashi_allowed()));

-- ------------------------------------------------------------
-- PULIZIA (ATTENZIONE: elimina colonne e i loro dati, in modo definitivo).
-- Colonne del vecchio gioco del Focus (yokai, boss, XP, ryo) e il vecchio
-- "peso obiettivo" per obiettivo (ora è settings.data->>'weightTarget'):
-- l'app non le legge né le scrive più. Rieseguirlo non fa nulla se sono già sparite.
-- ------------------------------------------------------------
alter table focus_sessions
  drop column if exists xp,
  drop column if exists ryo,
  drop column if exists creature,
  drop column if exists boss,
  drop column if exists dmg;
alter table goals drop column if exists weight_target;

-- Fa riconoscere subito le tabelle nuove all'API
notify pgrst, 'reload schema';

-- Abitudini ricorrenti: oltre ai giorni della settimana, ogni N settimane, giorni del mese,
-- "il primo lunedì del mese", ogni N giorni, o N volte a settimana/mese (vedi Calc.rep in js/calc.js).
-- Senza valore resta il comportamento di sempre (solo h.days).
alter table habits add column if not exists repeat jsonb;

-- Studio: esami senza obiettivo (goal_id vuoto) e ore di studio previste
alter table milestones alter column goal_id drop not null;
alter table milestones add column if not exists exam_hours numeric(6,1);

-- Studio: esami in preparazione (preferiti) e sessioni settimanali [{ id, dow, time, min }]
alter table milestones add column if not exists exam_fav boolean not null default false;
alter table milestones add column if not exists exam_slots jsonb not null default '[]'::jsonb;

-- Lezioni degli esami (2026-12): ogni lezione è un argomento dell'esame (phase 'studio')
-- con numero, modulo e file; done = seguita, reviewed = ripassata.
-- Paniere e test arrivano come argomenti di 'preparazione' con lesson_file.
-- exam_folder = nome della cartella dell'esame sul Mac; exam_lesson_min = minuti per lezione.
alter table milestones add column if not exists lesson_no int;
alter table milestones add column if not exists lesson_module text;
alter table milestones add column if not exists lesson_file text;
alter table milestones add column if not exists reviewed boolean not null default false;
alter table milestones add column if not exists reviewed_at timestamptz;
alter table milestones add column if not exists exam_folder text;
alter table milestones add column if not exists exam_lesson_min int;

-- Abitudini automatiche (2026-12): auto = { src, n?, kind?, since } — l'abitudine si completa da sola
-- quando vale la condizione (pasti, pagine lette, lezioni seguite, focus, allenamento, peso, umore, sonno).
-- page_log = pagine lette per giorno su ogni libro ({ "2026-12-17": 24 }), per «Leggo almeno N pagine».
alter table habits add column if not exists auto jsonb;
alter table reading_items add column if not exists page_log jsonb not null default '{}'::jsonb;
