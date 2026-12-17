-- =============================================================================
-- MSaada Development Seed Data (DUMMY DATA ONLY — DO NOT USE AS-IS IN PROD)
-- Replace all placeholders before launch (see ASSUMPTIONS.md).
-- =============================================================================

-- 1. App Config
INSERT INTO public.app_config (key, value)
VALUES
  (
    'national_helpline',
    '{"number": "PLACEHOLDER-VERIFY-1199", "note": "MUST BE VERIFIED BY PROJECT OWNER BEFORE LAUNCH"}'::jsonb
  ),
  (
    'service_hours',
    '{
      "timezone": "Africa/Nairobi",
      "days": [1, 2, 3, 4, 5],
      "openHour": 8,
      "openMinute": 0,
      "closeHour": 20,
      "closeMinute": 0,
      "displayLabel": "Mon to Fri, 8am to 8pm"
    }'::jsonb
  ),
  (
    'retention_days',
    '{"days": 30}'::jsonb
  ),
  (
    'privacy_notice',
    '{
      "en": "MSaada does not ask for your name. Your phone number is encrypted and never shown to counsellors—they only see a code like MS-4092. Message bodies from counsellor chats are deleted 30 days after a chat closes. Send STOP at any time to opt out.",
      "sw": "[NEEDS NATIVE REVIEW] MSaada haiulizi jina lako. Namba yako ya simu imefichwa na haionekani kwa washauri—wanaona tu namba ya rejea kama MS-4092. Tuma STOP wakati wowote kuondoka."
    }'::jsonb
  ),
  (
    'risk_keywords',
    '{"extraKeywords": ["hopeless", "cannot go on", "give up on life"]}'::jsonb
  )
ON CONFLICT (key) DO UPDATE SET
  value = EXCLUDED.value,
  updated_at = now();

-- 2. Verified Resources (6 topics — DUMMY placeholder copy clearly marked)
INSERT INTO public.verified_resources (
  topic_key, title, body_en, body_sw, source_name, reviewed_by, last_verified_at, active, sort_order
)
VALUES
  (
    'exam_stress',
    'Exam stress',
    'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Feeling pressure before CATs or semester exams is very common at university. Try breaking revision into 40-minute blocks with 10-minute breaks away from your screen. Eat regular meals, drink water, and talk with a classmate or tutor early if a unit feels overwhelming.',
    '[NEEDS NATIVE REVIEW] REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Kuhisi msongo kabla ya mitihani au CATs ni jambo la kawaida chuoni. Jaribu kugawanya masomo katika vipindi vya dakika 40 na mapumziko ya dakika 10.',
    'DeKUT Counselling Unit (Placeholder)',
    'Pending Counselling Unit Review',
    now() - interval '15 days',
    true,
    1
  ),
  (
    'sleep',
    'Sleep',
    'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Poor sleep makes stress and focus much harder. Aim for a steady wake-up time even on weekends, dim phone screens 30 minutes before bed, and avoid heavy caffeine late in the evening. If your mind is racing, write down tomorrow''s top two tasks on paper and set it aside.',
    '[NEEDS NATIVE REVIEW] REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Kukosa usingizi hufanya msongo kuwa mgumu zaidi. Jaribu kuamka muda uleule kila siku na punguza mwanga wa simu kabla ya kulala.',
    'DeKUT Counselling Unit (Placeholder)',
    'Pending Counselling Unit Review',
    now() - interval '20 days',
    true,
    2
  ),
  (
    'anxiety',
    'Anxiety',
    'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Anxiety can feel like a fast heartbeat, tight chest, or constant worry. When it spikes, try slow 4-4-6 breathing: breathe in for 4 seconds, hold for 4, and breathe out slowly for 6. Notice five things you can see and four you can touch right now.',
    '[NEEDS NATIVE REVIEW] REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Wasiwasi unaweza kuleta mapigo ya moyo ya haraka au hofu isiyoisha. Jaribu kuvuta pumzi polepole kwa sekunde 4, shikilia 4, na toa kwa sekunde 6.',
    'DeKUT Counselling Unit (Placeholder)',
    'Pending Counselling Unit Review',
    now() - interval '25 days',
    true,
    3
  ),
  (
    'low_mood',
    'Low mood',
    'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. When low mood lasts several days, small steps matter more than big fixes. Try stepping outside for 10 minutes of daylight, messaging one trusted friend, or keeping one simple routine like a shower and a meal. Reaching out to a counsellor early is a sign of strength.',
    '[NEEDS NATIVE REVIEW] REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Huzuni inapodumu siku kadhaa, hatua ndogo ni muhimu. Toka nje kwa dakika 10 au zungumza na rafiki unayemwamini.',
    'DeKUT Counselling Unit (Placeholder)',
    'Pending Counselling Unit Review',
    now() - interval '40 days',
    true,
    4
  ),
  (
    'helping_friend',
    'Helping a friend',
    'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. If a friend seems withdrawn or overwhelmed, listen without judging or rushing to fix things. Let them know you care, ask gently how they are coping, and offer to walk with them to the campus counselling unit or help them message MSaada. Remember to look after your own limits too.',
    '[NEEDS NATIVE REVIEW] REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Ikiwa rafiki yako anaonekana kuzidiwa na mawazo, msikilize bila kumhukumu na msaidie kuwasiliana na mshauri.',
    'DeKUT Counselling Unit (Placeholder)',
    'Pending Counselling Unit Review',
    now() - interval '10 days',
    true,
    5
  ),
  (
    'grief_loss',
    'Grief and loss',
    'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Grief has no fixed timetable—sadness, numbness, anger, and tiredness can all come in waves after losing someone or something important. Give yourself permission to rest, lean on trusted people or faith/community support, and speak with a counsellor if the weight feels too heavy to carry alone.',
    '[NEEDS NATIVE REVIEW] REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Huzuni ya kufiwa au kupoteza haina muda maalum. Jipe ruhusa ya kupumzika na kuzungumza na mshauri unapohitaji msaada.',
    'DeKUT Counselling Unit (Placeholder)',
    'Pending Counselling Unit Review',
    now() - interval '95 days',
    true,
    6
  )
ON CONFLICT (topic_key) DO NOTHING;

-- 3. Service Directory (5 dummy services — DeKUT Counselling Unit first)
INSERT INTO public.service_directory (name, type, phone, hours, location, last_verified_at, active, sort_order)
SELECT * FROM (
  VALUES
    (
      'DeKUT Campus Counselling Unit (PLACEHOLDER)',
      'Campus Counselling',
      '+254700000001 (VERIFY)',
      'Mon-Fri 8:00am - 5:00pm',
      'Dedan Kimathi University of Technology, Student Welfare Block, Nyeri',
      now() - interval '10 days',
      true,
      1
    ),
    (
      'Nyeri County Referral Hospital — Mental Health Unit (PLACEHOLDER)',
      'Public Hospital',
      '+254700000002 (VERIFY)',
      'Mon-Fri 8:00am - 5:00pm (24h Casualty)',
      'Nyeri Town, off Kenyatta Road',
      now() - interval '30 days',
      true,
      2
    ),
    (
      'Kenya Red Cross Tele-Counselling (PLACEHOLDER)',
      'National Helpline',
      '1199 (VERIFY)',
      '24 hours, 7 days',
      'Toll-free nationwide',
      now() - interval '20 days',
      true,
      3
    ),
    (
      'Befrienders Kenya (PLACEHOLDER)',
      'Crisis & Emotional Support',
      '+254722178177 (VERIFY)',
      'Daily 8:00am - 8:00pm',
      'Phone support nationwide',
      now() - interval '100 days',
      true,
      4
    ),
    (
      'NACADA Helpline (PLACEHOLDER)',
      'Substance & Counselling Support',
      '1192 (VERIFY)',
      '24 hours, 7 days',
      'Toll-free nationwide',
      now() - interval '45 days',
      true,
      5
    )
) AS v(name, type, phone, hours, location, last_verified_at, active, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.service_directory);

-- 4. Quick Replies (canned dashboard responses)
INSERT INTO public.quick_replies (title, body, sort_order, active)
SELECT * FROM (
  VALUES
    (
      'Warm greeting',
      'Hello, thank you for reaching out to MSaada. I am a trained counsellor here to listen and support you. Take your time—what is on your mind today?',
      1,
      true
    ),
    (
      'Grounding check-in',
      'Let us pause for one slow breath together. If you feel comfortable, can you share what feels heaviest right now so we can take it one step at a time?',
      2,
      true
    ),
    (
      'DeKUT Counselling Unit referral',
      'If you would also like an in-person or scheduled campus session, the DeKUT Counselling Unit is open Mon-Fri 8am-5pm at the Student Welfare Block. You do not have to share your details here unless you choose to contact them directly.',
      3,
      true
    )
) AS q(title, body, sort_order, active)
WHERE NOT EXISTS (SELECT 1 FROM public.quick_replies);

-- 5. Dummy Development Counsellor Accounts (Local Dev ONLY — password: "ChangeMeDev123!")
DO $$
DECLARE
  v_counselor_id uuid := '11111111-1111-4111-8111-111111111111';
  v_coordinator_id uuid := '22222222-2222-4222-8222-222222222222';
  v_admin_id uuid := '33333333-3333-4333-8333-333333333333';
  v_pw_hash text := crypt('ChangeMeDev123!', gen_salt('bf'));
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    INSERT INTO auth.users (
      id, instance_id, aud, role, email, encrypted_password,
      email_confirmed_at, confirmation_token, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    )
    VALUES
      (v_counselor_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'counselor1@msaada.local', v_pw_hash, now(), '', '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Grace W. (Dummy Counsellor)"}'::jsonb, now(), now()),
      (v_coordinator_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'coordinator1@msaada.local', v_pw_hash, now(), '', '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"David M. (Dummy Coordinator)"}'::jsonb, now(), now()),
      (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin1@msaada.local', v_pw_hash, now(), '', '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Amina K. (Dummy Admin)"}'::jsonb, now(), now())
    ON CONFLICT (id) DO NOTHING;

    -- Repair this known Auth field for existing dummy accounts created by older seed versions.
    UPDATE auth.users
    SET confirmation_token = ''
    WHERE id IN (v_counselor_id, v_coordinator_id, v_admin_id)
      AND confirmation_token IS NULL;

    INSERT INTO public.counselors (user_id, display_name, role, active)
    VALUES
      (v_counselor_id, 'Grace W. (Dummy Counsellor)', 'counselor', true),
      (v_coordinator_id, 'David M. (Dummy Coordinator)', 'coordinator', true),
      (v_admin_id, 'Amina K. (Dummy Admin)', 'admin', true)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
END
$$;
