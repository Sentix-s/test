/*
  Detailed content for technologies (tech), services (svc) and programs (pkg).
  Facts are based on manufacturers' published protocols (BTL, InMode, Canfield) and
  typical clinical practice. Edit freely: every language has the same keys.
*/
window.CONTENT = {
  order: {
    tech: ['emface', 'exion', 'emsculpt', 'limphastim', 'lumecca', 'morpheus', 'canfield', 'platforms'],
    svc: ['stemcells', 'peptides', 'prp', 'biohacking', 'iv', 'botox', 'fillers', 'threads', 'meso', 'checkup', 'genetics'],
    pkg: ['detox', 'platinum', 'biohack']
  },
  meta: {
    emface: { brand: '01 / BTL', name: 'EMFACE' },
    exion: { brand: '02 / BTL', name: 'EXION' },
    emsculpt: { brand: '03 / BTL', name: 'EMSCULPT NEO' },
    limphastim: { brand: '04 / BTL', name: 'LIMPHASTIM' },
    lumecca: { brand: '05 / InMode', name: 'LUMECCA PEAK' },
    morpheus: { brand: '06 / InMode', name: 'MORPHEUS 8' },
    canfield: { brand: '07 / Canfield', name: 'CANFIELD INTELLISTUDIO' },
    platforms: { brand: '08 / BTL & InMode', name: 'BTL & INMODE' },
    detox: { brand: '5 DAYS', name: 'Longevity Executive Detox' },
    platinum: { brand: '7 DAYS', name: 'Aesthetic Platinum Program' },
    biohack: { brand: '3 DAYS', name: 'Biohacking Starter' }
  },

  /* ============================== ENGLISH ============================== */
  en: {
    items: {
      emface: {
        tag: 'Needle-free facelift: lifts brows and cheeks, softens wrinkles and tones facial muscles in 20 minutes.',
        what: 'EMFACE is the first device that treats both the skin and the facial muscles in a single session. It is completely non-invasive — no needles, no anaesthesia and no recovery time.',
        how: 'Synchronised radiofrequency gently heats the skin to stimulate new collagen and elastin, while HIFES™ energy delivers thousands of precise contractions to the muscles that support the brows and cheeks. Toned muscles and firmer skin lift the face naturally.',
        for: ['First signs of ageing and loss of tone', 'Drooping brows and mid-face', 'Forehead and crow’s-feet wrinkles', 'Clients who want results without injections', 'Maintenance after fillers or threads'],
        areas: ['Forehead', 'Cheeks', 'Brow area', 'Under-chin (submental)'],
        facts: { session: '20 min', course: '4 sessions, 5–10 days apart', downtime: 'None', results: 'Visible after the course, best at ~3 months' },
        good: 'According to BTL clinical studies the course gives on average up to ~37% wrinkle reduction and a visible lifting effect. You can wear make-up and go straight back to work.'
      },
      exion: {
        tag: 'AI-controlled radiofrequency and ultrasound for firmer, smoother skin of the face and body.',
        what: 'EXION is a multi-applicator BTL platform for skin rejuvenation. Built-in artificial intelligence monitors skin temperature in real time to keep the treatment both effective and comfortable.',
        how: 'Monopolar RF heats the deeper layers of the skin to trigger collagen and elastin remodelling. On the face, RF is combined with targeted ultrasound, which BTL reports increases the skin’s own hyaluronic acid production (up to +224% in their studies) — without injections. The fractional applicator adds micro-needling for texture and scars.',
        for: ['Loose or crepey skin', 'Fine lines and dull complexion', 'Enlarged pores and uneven texture', 'Acne scars and stretch marks (fractional)', 'Body areas after weight loss'],
        areas: ['Face & neck', 'Décolleté', 'Abdomen', 'Arms', 'Thighs & buttocks'],
        facts: { session: '10–30 min, depending on area', course: '4 sessions, 1–2 weeks apart', downtime: 'None (1–3 days for fractional)', results: 'Progressive over 1–3 months' },
        good: 'The treatment feels like a warm massage. It combines well with EMFACE on the face and with EMSCULPT NEO on the body.'
      },
      emsculpt: {
        tag: 'Burns fat and builds muscle simultaneously — body contouring in 30 minutes, with no surgery.',
        what: 'EMSCULPT NEO is a body-contouring device that combines two energies in one applicator: radiofrequency for fat reduction and HIFEM+ electromagnetic energy for muscle building.',
        how: 'RF heats subcutaneous fat to a level at which fat cells are permanently damaged and cleared by the body. At the same time, HIFEM+ causes thousands of supramaximal muscle contractions — far more intense than any workout — which strengthen and thicken the muscle.',
        for: ['Stubborn fat resistant to diet and sport', 'Abdominal tone, including after pregnancy', 'Buttock lift and shaping', 'Athletes and active people', 'Arms and calves definition'],
        areas: ['Abdomen', 'Buttocks', 'Arms', 'Thighs', 'Calves'],
        facts: { session: '30 min', course: '4 sessions, 5–10 days apart', downtime: 'None', results: 'Visible from ~1 month, peak at ~3 months' },
        good: 'Manufacturer studies report on average ~30% fat reduction and ~25% muscle increase in the treated area. The procedure feels like an intense workout; you can return to normal activities immediately.'
      },
      limphastim: {
        tag: 'Advanced pneumatic lymphatic drainage — lightness, less swelling and faster recovery.',
        what: 'Lymphastim is a BTL pneumatic compression system for lymphatic drainage. Special garments with many air chambers apply a gentle, sequential pressure wave to the legs, abdomen or arms.',
        how: 'The chambers inflate one after another from the periphery towards the body, mimicking a manual lymphatic massage. This stimulates lymph and venous flow, helps remove excess fluid and metabolic by-products and relieves heaviness.',
        for: ['Swelling and heavy legs', 'Recovery after liposuction or body treatments', 'Fluid retention and cellulite', 'After long flights — ideal for medical tourists', 'Detox programs'],
        areas: ['Legs', 'Abdomen & hips', 'Arms'],
        facts: { session: '30–45 min', course: '6–10 sessions, 2–3 per week', downtime: 'None', results: 'Feeling of lightness after the first session' },
        good: 'A relaxing procedure performed lying down, fully clothed. Not performed in acute thrombosis, decompensated heart failure or acute inflammation.'
      },
      lumecca: {
        tag: 'The most powerful IPL for sun spots, redness and vessels — clear, even skin tone.',
        what: 'Lumecca (InMode) is an intense pulsed light (IPL) system with a high-power peak output that treats pigment and vascular lesions in fewer sessions than classic IPL.',
        how: 'Light energy is absorbed by melanin in pigment spots and haemoglobin in small vessels. The spots darken and flake off within 1–2 weeks, and vessels collapse and are cleared by the body.',
        for: ['Sun spots and age spots', 'Freckles and uneven tone', 'Redness and rosacea', 'Broken capillaries', 'Photo-ageing of face, neck and hands'],
        areas: ['Face', 'Neck', 'Décolleté', 'Hands', 'Shoulders'],
        facts: { session: '20–30 min', course: '1–3 sessions, 3–4 weeks apart', downtime: 'Minimal: redness 1–2 days, spots darken for ~1 week', results: 'After 1–3 weeks' },
        good: 'Best performed in autumn–winter. Avoid tanning before and after treatment and use SPF 50.'
      },
      morpheus: {
        tag: 'Fractional RF micro-needling: deep remodelling of skin and fat for tightening, texture and contour.',
        what: 'Morpheus8 (InMode) combines micro-needling with radiofrequency energy delivered at the tips of the needles. It works deeper than most rejuvenation devices — up to 4 mm on the face and up to 7–8 mm on the body.',
        how: 'Fine gold-plated needles create micro-channels and release RF energy at a precisely set depth. This contracts and remodels the collagen network and gently coagulates fat, producing tightening, smoother texture and a sharper jawline.',
        for: ['Skin laxity on face and neck', 'Jowls and loss of jawline definition', 'Acne scars and enlarged pores', 'Wrinkles and crepey skin', 'Stretch marks and loose skin on the body'],
        areas: ['Face', 'Neck & jawline', 'Under-eye area', 'Abdomen', 'Thighs & knees'],
        facts: { session: '30–60 min, with numbing cream', course: '1–3 sessions, 4–6 weeks apart', downtime: '2–5 days of redness and micro-marks', results: 'Develops over 3–6 months' },
        good: 'One of the most effective non-surgical tightening procedures. Suitable for all skin types. Results continue to improve for several months as collagen is rebuilt.'
      },
      canfield: {
        tag: 'Medical-grade 3D imaging: we see what is happening with your skin and track every change objectively.',
        what: 'Canfield IntelliStudio is a standardised clinical photography system used by leading aesthetic clinics. Identical lighting, distance and angles make photos taken months apart truly comparable.',
        how: 'The system captures the face or body from several fixed angles and creates a 3D model. Analysis software evaluates wrinkles, pigmentation, redness, texture and volume, so treatment can be planned precisely and results measured.',
        for: ['Every client before starting a plan', 'Monitoring device and injectable results', 'Planning contour and volume correction', 'Body-contouring progress tracking'],
        areas: ['Face', 'Body'],
        facts: { session: '10–15 min', course: 'Before treatment and at control visits', downtime: 'None', results: 'Immediately — report at the consultation' },
        good: 'Objective before/after photos help you and your doctor see real progress instead of relying on the mirror.'
      },
      platforms: {
        tag: 'Two world leaders in aesthetic technology under one roof — and protocols that combine them.',
        what: 'BTL (Czech Republic / USA) and InMode (Israel) are among the most clinically studied manufacturers in aesthetic medicine. Their devices are FDA-cleared and CE-marked and are used in leading clinics worldwide.',
        how: 'Different technologies work on different layers — muscle, fat, collagen, pigment, vessels. By combining them in one plan, we achieve results that no single device can provide: e.g. EMFACE + EXION for a lifted, glowing face, or EMSCULPT NEO + Lymphastim for body contouring.',
        for: ['Complex goals: lifting, texture and tone together', 'Clients wanting maximum result in a short stay', 'Medical tourists with limited time'],
        areas: ['Face', 'Body', 'Skin quality'],
        facts: { session: 'Depends on the combination', course: 'Individual plan', downtime: 'Usually none to minimal', results: 'Synergistic' },
        good: 'Your combination protocol is designed by the doctor after diagnostics on Canfield IntelliStudio.'
      },

      stemcells: {
        title: 'Stem cells & exosomes',
        tag: 'Regenerative therapy that supports the skin’s own repair and renewal processes.',
        what: 'Exosomes are tiny vesicles produced by stem cells that carry growth factors, proteins and signalling molecules. In aesthetic medicine they are used to boost skin regeneration and calm inflammation.',
        how: 'Exosome preparations are applied after micro-needling or Morpheus8, or introduced into the skin by injection, to enhance collagen production, accelerate recovery and improve skin quality.',
        for: ['Dull, tired, thinning skin', 'Faster recovery after RF micro-needling and laser', 'Post-acne marks and uneven texture', 'Hair thinning (scalp protocols)'],
        facts: { session: '30–60 min', course: '3–4 sessions, 3–4 weeks apart', downtime: '0–2 days', results: 'Progressive over 4–8 weeks' },
        good: 'Regenerative medicine is a rapidly evolving field. We use only certified preparations; suitability is assessed by the doctor individually.'
      },
      peptides: {
        title: 'Peptide therapy',
        tag: 'Short chains of amino acids that act as precise biological signals for repair and balance.',
        what: 'Peptides are natural regulatory molecules. Selected peptides are used to support skin regeneration, tissue repair, sleep, metabolism and recovery.',
        how: 'Depending on the goal, peptides are administered as injections, IV infusions or topical/meso protocols. The course is chosen after consultation and, where needed, laboratory tests.',
        for: ['Skin rejuvenation and repair', 'Recovery after training or illness', 'Energy, sleep and stress resilience', 'Part of longevity programs'],
        facts: { session: '10–40 min', course: 'Individual, usually 4–12 weeks', downtime: 'None', results: 'Gradual' },
        good: 'Peptide therapy is prescribed only by a doctor, taking into account your health status and medications.'
      },
      prp: {
        title: 'PRP (platelet-rich plasma)',
        tag: 'Your own blood plasma, concentrated with growth factors, to rejuvenate skin and strengthen hair.',
        what: 'PRP (plasmolifting) is a fully natural procedure. A small amount of your blood is processed in a centrifuge to obtain plasma enriched with platelets and growth factors.',
        how: 'The plasma is injected into the skin or scalp, where growth factors activate fibroblasts, improve micro-circulation and stimulate collagen and hair follicles.',
        for: ['Skin quality, tone and fine lines', 'Dark circles and thin under-eye skin', 'Hair loss and thinning', 'Acne scars (combined with micro-needling)'],
        facts: { session: '40–60 min', course: '3–4 sessions, 3–4 weeks apart', downtime: '1–2 days of slight redness', results: 'From 3–4 weeks' },
        good: 'Hypoallergenic, since the preparation is made from your own blood. Not performed in blood disorders, acute infections or during pregnancy.'
      },
      biohacking: {
        title: 'Biohacking',
        tag: 'A science-based approach to more energy, better sleep and slower biological ageing.',
        what: 'Biohacking in a medical setting means measuring key health markers and then optimising them with targeted interventions — from nutrition and supplements to IV therapy and recovery technologies.',
        how: 'We start with diagnostics (labs, body composition, lifestyle analysis), then build a personal protocol: NAD+, peptides, micronutrients, sleep and stress strategies, and controlled follow-up.',
        for: ['Fatigue, low energy, brain fog', 'Busy executives and frequent travellers', 'People who want to age slower', 'Athletes optimising recovery'],
        facts: { session: 'Consultation 60 min', course: 'Personal protocol', downtime: 'None', results: 'Energy often within weeks' },
        good: 'Every recommendation is based on your test results — no generic “stacks”.'
      },
      iv: {
        title: 'IV therapy',
        tag: 'Vitamins, minerals and antioxidants directly into the bloodstream — for energy, immunity and glow.',
        what: 'Intravenous drips deliver nutrients with close to 100% bioavailability, bypassing the digestive system. Formulas are chosen by the doctor according to your goal and test results.',
        how: 'A drip with a personalised cocktail (e.g. vitamin C, B-complex, magnesium, glutathione, NAD+) is administered in a comfortable chair under medical supervision.',
        for: ['Fatigue and stress', 'Jet lag and recovery after travel', 'Immune support', 'Skin glow (glutathione, vitamin C)', 'Detox and longevity programs'],
        facts: { session: '30–90 min (NAD+ longer)', course: '1 session or a course of 4–8', downtime: 'None', results: 'Often felt the same or next day' },
        good: 'Before the first infusion the doctor checks your health status; some formulas require lab tests.'
      },
      botox: {
        title: 'Botulinum toxin',
        tag: 'Smooths expression lines and refreshes the face while keeping natural mimicry.',
        what: 'Botulinum toxin type A is the gold-standard treatment for dynamic wrinkles. Certified preparations are used in micro-doses by a trained doctor.',
        how: 'The preparation temporarily relaxes the specific muscles that cause wrinkles. The skin above them smooths out, and new creases stop forming.',
        for: ['Forehead lines and frown lines', 'Crow’s feet', 'Brow lift', 'Bruxism and jaw slimming', 'Excessive sweating (hyperhidrosis)'],
        facts: { session: '15–30 min', course: 'One procedure, follow-up at 2 weeks', downtime: 'None (avoid sport and sauna for 24 h)', results: 'In 3–14 days, lasts 4–6 months' },
        good: 'A natural result is our priority — the face stays expressive, just rested.'
      },
      fillers: {
        title: 'Fillers',
        tag: 'Hyaluronic acid to restore volume, contour and hydration — subtle and natural.',
        what: 'Dermal fillers are gels based on hyaluronic acid, a substance naturally present in the skin. They restore lost volume and define facial contours.',
        how: 'The gel is injected with a fine needle or cannula into precisely selected layers. The result is visible immediately; hyaluronic acid gradually and naturally dissolves.',
        for: ['Lip augmentation and contour', 'Cheekbones and mid-face volume', 'Nasolabial folds', 'Chin and jawline definition', 'Under-eye hollows'],
        facts: { session: '30–60 min', course: 'Usually 1 procedure', downtime: '1–3 days of possible swelling', results: 'Immediately, lasts 6–18 months' },
        good: 'Hyaluronic fillers are reversible. We plan volume using 3D imaging to keep proportions harmonious.'
      },
      threads: {
        title: 'Thread lift',
        tag: 'Absorbable threads for a lifting effect and a stronger skin framework without surgery.',
        what: 'A thread lift uses absorbable threads (PDO, PLLA and others) that are placed under the skin to lift tissues and stimulate collagen.',
        how: 'Threads with cogs lift and fix soft tissues; smooth threads create a supportive collagen “mesh”. Over 6–12 months they dissolve, leaving the new collagen behind.',
        for: ['Jowls and blurred jawline', 'Drooping cheeks', 'Brow lift', 'Neck laxity', 'Clients not ready for surgery'],
        facts: { session: '45–60 min, local anaesthesia', course: '1 procedure', downtime: '5–7 days of possible swelling', results: 'Immediate lift, lasts 12–18 months' },
        good: 'After the procedure, avoid intense facial expressions, sport and sauna for 2 weeks.'
      },
      meso: {
        title: 'Mesotherapy',
        tag: 'Micro-injections of vitamins, hyaluronic acid and active ingredients for hydrated, radiant skin.',
        what: 'Mesotherapy delivers a cocktail of active ingredients directly into the skin, where creams cannot reach. Biorevitalisation with hyaluronic acid is one of its most popular forms.',
        how: 'Using very fine needles or a device, micro-doses are injected into the dermis, improving hydration, elasticity and micro-circulation.',
        for: ['Dehydrated, dull skin', 'Fine lines', 'Pigmentation (lightening cocktails)', 'Hair loss (scalp mesotherapy)', 'Preparation for an event'],
        facts: { session: '30–45 min', course: '3–6 sessions, 1–2 weeks apart', downtime: '1–2 days (small papules)', results: 'After 1–2 sessions' },
        good: 'An excellent complement to device treatments and peels.'
      },
      checkup: {
        title: 'Full body check-up',
        tag: 'A comprehensive health assessment in 1–2 days — the foundation of any longevity plan.',
        what: 'A structured medical check-up that combines laboratory tests, instrumental diagnostics and specialist consultations to give you a clear picture of your health.',
        how: 'Typically includes extended blood tests (hormones, vitamins, inflammation markers, metabolic profile), ECG, ultrasound, body composition analysis and a summary consultation with a personal plan.',
        for: ['Annual preventive check', 'Before starting a longevity or biohacking program', 'Medical tourists', 'Executives with limited time'],
        facts: { session: '1–2 days', course: 'Once a year recommended', downtime: 'None', results: 'Report with recommendations' },
        good: 'The content of the check-up is adapted to your age, sex and goals.'
      },
      genetics: {
        title: 'Genetic testing',
        tag: 'Your DNA as a guide: personalised nutrition, skin care and prevention.',
        what: 'Genetic tests analyse variants in genes related to metabolism, detoxification, inflammation, vitamin needs, skin ageing and disease risks.',
        how: 'A simple saliva or blood sample is sent to a certified laboratory. The doctor interprets the results and translates them into practical recommendations.',
        for: ['Building a truly personal longevity plan', 'Choosing nutrition and supplements', 'Understanding skin ageing predispositions', 'Family history of chronic disease'],
        facts: { session: '15 min sample collection', course: 'Once in a lifetime', downtime: 'None', results: 'In 2–4 weeks' },
        good: 'Your genes are not your destiny — but knowing them allows smarter prevention.'
      },

      detox: {
        tag: 'Five days to reset your body: deep diagnostics, IV therapy and anti-inflammatory protocols.',
        what: 'A program for busy people who want to understand their health and restore energy. It combines a full check-up with detox, anti-inflammatory and recovery therapies.',
        includes: ['Full body check-up with extended labs', 'Daily personalised IV therapy', 'Lymphastim lymphatic drainage', 'Anti-inflammatory nutrition plan', 'Final consultation and 3-month plan'],
        days: [['Day 1', 'Consultation, blood tests, body composition, 3D imaging'], ['Day 2', 'Instrumental diagnostics, first IV infusion, lymphatic drainage'], ['Day 3', 'IV therapy (antioxidants), lymphatic drainage, nutrition session'], ['Day 4', 'IV therapy (NAD+ or glutathione), recovery procedures'], ['Day 5', 'Results review, personal protocol and follow-up plan']],
        facts: { duration: '5 days, 2–4 hours per day', format: 'Individual', price: '' },
        good: 'We can help with hotel and transfer arrangements in Yerevan. Remote follow-up after you return home.'
      },
      platinum: {
        tag: 'Our signature program: comprehensive facial rejuvenation combined with wellness recovery.',
        what: 'Seven days for a visibly refreshed, lifted face and a rested body. The protocol combines the best non-surgical technologies with injectables and wellness therapies, planned on 3D imaging.',
        includes: ['Canfield 3D facial analysis before and after', 'EMFACE + EXION course', 'Morpheus8 or Lumecca (as indicated)', 'Injectables: botulinum toxin / fillers / PRP as indicated', 'IV glow therapy and lymphatic drainage'],
        days: [['Day 1', 'Consultation, 3D imaging, treatment plan'], ['Day 2', 'EMFACE + EXION, IV therapy'], ['Day 3', 'Morpheus8 or Lumecca, recovery care'], ['Day 4', 'Rest day — enjoy Yerevan'], ['Day 5', 'EMFACE + EXION, PRP / mesotherapy'], ['Day 6', 'Injectables as planned, lymphatic drainage'], ['Day 7', 'Control imaging, home-care and maintenance plan']],
        facts: { duration: '7 days', format: 'Individual', price: '' },
        good: 'Device courses are completed at home or on a return visit if needed; we send detailed instructions.'
      },
      biohack: {
        tag: 'A three-day energy boost: NAD+, peptides and mitochondrial support, based on your data.',
        what: 'An introduction to medical biohacking. In three days you get a snapshot of your biomarkers and a set of therapies aimed at cellular energy and recovery.',
        includes: ['Biohacking consultation and lab panel', 'NAD+ IV infusions', 'Peptide therapy (as indicated)', 'Micronutrient IV cocktail', 'Personal protocol for home'],
        days: [['Day 1', 'Consultation, labs, body composition, first NAD+ infusion'], ['Day 2', 'NAD+ infusion, peptide therapy, recovery'], ['Day 3', 'Micronutrient infusion, results review, home protocol']],
        facts: { duration: '3 days', format: 'Individual', price: '' },
        good: 'Ideal as a first step or as a recharge during a business trip.'
      }
    },
    faq: [
      ['Do I need a consultation before a procedure?', 'Yes. Every treatment starts with a consultation with a doctor: we discuss your goals, check contraindications and, if needed, do 3D imaging. This lets us choose the safest and most effective plan.'],
      ['Are the device procedures painful?', 'Most of them — EMFACE, EXION, EMSCULPT NEO, Lymphastim — are comfortable and need no anaesthesia. For Morpheus8 we use a numbing cream.'],
      ['When will I see results?', 'It depends on the procedure: injectables work in days, while collagen-stimulating devices show progressive results over 1–3 months. Every description on this site lists typical timelines.'],
      ['Can I combine several treatments?', 'Yes, and combinations often give the best results. The doctor will plan a safe sequence — this is especially convenient for medical tourists.'],
      ['How much do treatments cost?', 'The price depends on the area, number of sessions and your individual plan. Write to us on WhatsApp — we will advise and book a consultation.'],
      ['I live abroad. Can you help with my trip?', 'Yes. Our programs are designed for international clients: we can help plan dates, hotel and transfer, and provide remote follow-up after you return home.']
    ]
  },

  /* ============================== RUSSIAN ============================== */
  ru: {
    items: {
      emface: {
        tag: 'Лифтинг лица без игл: подтягивает брови и скулы, разглаживает морщины и тонизирует мышцы за 20 минут.',
        what: 'EMFACE — первый аппарат, который за одну процедуру воздействует одновременно на кожу и мимические мышцы. Полностью неинвазивно: без игл, анестезии и периода восстановления.',
        how: 'Синхронизированная радиочастота мягко прогревает кожу и запускает выработку коллагена и эластина, а энергия HIFES™ вызывает тысячи точных сокращений мышц, поддерживающих брови и щёки. Подтянутые мышцы и упругая кожа естественно приподнимают лицо.',
        for: ['Первые признаки старения и потеря тонуса', 'Опущение бровей и средней трети лица', 'Морщины на лбу и «гусиные лапки»', 'Тем, кто хочет результат без инъекций', 'Поддержка после филлеров и нитей'],
        areas: ['Лоб', 'Щёки', 'Зона бровей', 'Подбородок (субментальная зона)'],
        facts: { session: '20 мин', course: '4 процедуры с интервалом 5–10 дней', downtime: 'Не требуется', results: 'Заметен после курса, максимум — через ~3 месяца' },
        good: 'По данным клинических исследований BTL, курс в среднем даёт до ~37% уменьшения морщин и заметный эффект лифтинга. Можно сразу наносить макияж и возвращаться к работе.'
      },
      exion: {
        tag: 'Радиочастота и ультразвук под контролем ИИ — упругая и гладкая кожа лица и тела.',
        what: 'EXION — многофункциональная платформа BTL для омоложения кожи. Встроенный искусственный интеллект в реальном времени контролирует температуру кожи, делая процедуру эффективной и комфортной.',
        how: 'Монополярная RF-энергия прогревает глубокие слои кожи и запускает обновление коллагена и эластина. На лице RF сочетается с направленным ультразвуком, который, по данным BTL, увеличивает выработку собственной гиалуроновой кислоты (до +224% в исследованиях) — без инъекций. Фракционная насадка добавляет микронидлинг для текстуры и рубцов.',
        for: ['Дряблая, «жатая» кожа', 'Мелкие морщины и тусклый цвет лица', 'Расширенные поры и неровный рельеф', 'Постакне и растяжки (фракционная насадка)', 'Кожа тела после похудения'],
        areas: ['Лицо и шея', 'Декольте', 'Живот', 'Руки', 'Бёдра и ягодицы'],
        facts: { session: '10–30 мин в зависимости от зоны', course: '4 процедуры с интервалом 1–2 недели', downtime: 'Нет (1–3 дня для фракционной)', results: 'Нарастает в течение 1–3 месяцев' },
        good: 'Ощущается как тёплый массаж. Отлично сочетается с EMFACE для лица и с EMSCULPT NEO для тела.'
      },
      emsculpt: {
        tag: 'Сжигает жир и наращивает мышцы одновременно — коррекция фигуры за 30 минут без хирургии.',
        what: 'EMSCULPT NEO — аппарат для коррекции фигуры, объединяющий в одной насадке две энергии: радиочастоту для уменьшения жира и электромагнитную энергию HIFEM+ для укрепления мышц.',
        how: 'RF нагревает подкожный жир до температуры, при которой жировые клетки необратимо повреждаются и выводятся организмом. Одновременно HIFEM+ вызывает тысячи супрамаксимальных сокращений мышц — гораздо интенсивнее любой тренировки, — укрепляя и увеличивая мышцу.',
        for: ['Локальные жировые отложения, не уходящие с диетой и спортом', 'Тонус живота, в том числе после родов', 'Подтяжка и форма ягодиц', 'Спортсмены и активные люди', 'Рельеф рук и икр'],
        areas: ['Живот', 'Ягодицы', 'Руки', 'Бёдра', 'Икры'],
        facts: { session: '30 мин', course: '4 процедуры с интервалом 5–10 дней', downtime: 'Не требуется', results: 'Заметно через ~1 месяц, максимум — через ~3 месяца' },
        good: 'По данным исследований производителя — в среднем ~30% уменьшения жира и ~25% прироста мышц в зоне воздействия. Ощущается как интенсивная тренировка; сразу можно вернуться к обычной жизни.'
      },
      limphastim: {
        tag: 'Аппаратный пневматический лимфодренаж — лёгкость, меньше отёков и быстрое восстановление.',
        what: 'Lymphastim — система пневмокомпрессионного лимфодренажа BTL. Специальные манжеты с множеством воздушных камер создают мягкую последовательную волну давления на ноги, живот или руки.',
        how: 'Камеры наполняются одна за другой от периферии к центру, повторяя ручной лимфодренажный массаж. Это стимулирует отток лимфы и венозной крови, помогает вывести лишнюю жидкость и продукты обмена, снимает тяжесть.',
        for: ['Отёки и тяжесть в ногах', 'Восстановление после липосакции и процедур для тела', 'Задержка жидкости и целлюлит', 'После долгих перелётов — идеально для медтуристов', 'Детокс-программы'],
        areas: ['Ноги', 'Живот и бёдра', 'Руки'],
        facts: { session: '30–45 мин', course: '6–10 процедур, 2–3 раза в неделю', downtime: 'Не требуется', results: 'Лёгкость после первой процедуры' },
        good: 'Расслабляющая процедура в одежде, лёжа. Не проводится при остром тромбозе, декомпенсированной сердечной недостаточности и острых воспалениях.'
      },
      lumecca: {
        tag: 'Самый мощный IPL для пигментных пятен, покраснений и сосудов — чистый, ровный тон кожи.',
        what: 'Lumecca (InMode) — система интенсивного импульсного света (IPL) с высокой пиковой мощностью, которая устраняет пигментные и сосудистые изменения за меньшее число процедур, чем классический IPL.',
        how: 'Световая энергия поглощается меланином в пигментных пятнах и гемоглобином в мелких сосудах. Пятна темнеют и отшелушиваются за 1–2 недели, а сосуды «запаиваются» и утилизируются организмом.',
        for: ['Солнечные и возрастные пятна', 'Веснушки и неровный тон', 'Покраснения и розацеа', 'Сосудистые звёздочки', 'Фотостарение лица, шеи и кистей'],
        areas: ['Лицо', 'Шея', 'Декольте', 'Кисти рук', 'Плечи'],
        facts: { session: '20–30 мин', course: '1–3 процедуры с интервалом 3–4 недели', downtime: 'Минимально: покраснение 1–2 дня, пятна темнеют ~неделю', results: 'Через 1–3 недели' },
        good: 'Лучше проводить осенью и зимой. Избегайте загара до и после процедуры и используйте SPF 50.'
      },
      morpheus: {
        tag: 'Фракционный RF-микронидлинг: глубокое ремоделирование кожи и жира для лифтинга, текстуры и контура.',
        what: 'Morpheus8 (InMode) сочетает микроигольчатое воздействие с радиочастотной энергией, которая выделяется на кончиках игл. Работает глубже большинства аппаратов — до 4 мм на лице и до 7–8 мм на теле.',
        how: 'Тонкие позолоченные иглы создают микроканалы и отдают RF-энергию на точно заданной глубине. Это сокращает и перестраивает коллагеновый каркас и мягко коагулирует жир — кожа подтягивается, рельеф выравнивается, овал лица становится чётче.',
        for: ['Дряблость кожи лица и шеи', '«Брыли» и потеря чёткости овала', 'Постакне и расширенные поры', 'Морщины и «жатая» кожа', 'Растяжки и дряблая кожа тела'],
        areas: ['Лицо', 'Шея и линия челюсти', 'Зона под глазами', 'Живот', 'Бёдра и колени'],
        facts: { session: '30–60 мин, с анестезирующим кремом', course: '1–3 процедуры с интервалом 4–6 недель', downtime: '2–5 дней покраснения и микроследов', results: 'Развивается в течение 3–6 месяцев' },
        good: 'Одна из самых эффективных нехирургических процедур для подтяжки. Подходит для всех типов кожи. Результат улучшается несколько месяцев по мере обновления коллагена.'
      },
      canfield: {
        tag: 'Медицинская 3D-визуализация: видим состояние кожи и объективно фиксируем каждое изменение.',
        what: 'Canfield IntelliStudio — система стандартизированной клинической фотосъёмки, которую используют ведущие эстетические клиники. Одинаковые свет, расстояние и ракурсы делают снимки, сделанные с разницей в месяцы, действительно сопоставимыми.',
        how: 'Система снимает лицо или тело с нескольких фиксированных ракурсов и строит 3D-модель. Программный анализ оценивает морщины, пигментацию, покраснения, текстуру и объёмы — это позволяет точно спланировать лечение и измерить результат.',
        for: ['Каждому клиенту перед началом плана', 'Контроль результатов аппаратных и инъекционных процедур', 'Планирование коррекции контуров и объёмов', 'Отслеживание прогресса коррекции фигуры'],
        areas: ['Лицо', 'Тело'],
        facts: { session: '10–15 мин', course: 'До лечения и на контрольных визитах', downtime: 'Не требуется', results: 'Сразу — разбор на консультации' },
        good: 'Объективные фото «до/после» помогают вам и врачу видеть реальный прогресс, а не полагаться на зеркало.'
      },
      platforms: {
        tag: 'Два мировых лидера эстетических технологий под одной крышей — и протоколы, которые их объединяют.',
        what: 'BTL (Чехия / США) и InMode (Израиль) — одни из самых клинически изученных производителей в эстетической медицине. Их аппараты имеют одобрение FDA и маркировку CE и работают в ведущих клиниках мира.',
        how: 'Разные технологии работают на разных уровнях — мышцы, жир, коллаген, пигмент, сосуды. Объединяя их в одном плане, мы получаем результат, недостижимый для одного аппарата: например, EMFACE + EXION для подтянутого сияющего лица или EMSCULPT NEO + Lymphastim для коррекции фигуры.',
        for: ['Комплексные задачи: лифтинг, текстура и тон одновременно', 'Тем, кто хочет максимум результата за короткий срок', 'Медицинским туристам с ограниченным временем'],
        areas: ['Лицо', 'Тело', 'Качество кожи'],
        facts: { session: 'Зависит от комбинации', course: 'Индивидуальный план', downtime: 'Обычно нет или минимально', results: 'Синергичный' },
        good: 'Комбинированный протокол составляет врач после диагностики на Canfield IntelliStudio.'
      },

      stemcells: {
        title: 'Стволовые клетки и экзосомы',
        tag: 'Регенеративная терапия, поддерживающая собственные процессы восстановления и обновления кожи.',
        what: 'Экзосомы — микроскопические везикулы, которые выделяют стволовые клетки. Они переносят факторы роста, белки и сигнальные молекулы. В эстетической медицине их применяют для усиления регенерации кожи и снятия воспаления.',
        how: 'Препараты экзосом наносят после микронидлинга или Morpheus8 либо вводят инъекционно, чтобы усилить выработку коллагена, ускорить восстановление и улучшить качество кожи.',
        for: ['Тусклая, уставшая, истончённая кожа', 'Быстрое восстановление после RF-микронидлинга и лазера', 'Следы постакне и неровный рельеф', 'Истончение волос (протоколы для кожи головы)'],
        facts: { session: '30–60 мин', course: '3–4 процедуры с интервалом 3–4 недели', downtime: '0–2 дня', results: 'Нарастает за 4–8 недель' },
        good: 'Регенеративная медицина — быстро развивающаяся область. Мы используем только сертифицированные препараты; показания врач определяет индивидуально.'
      },
      peptides: {
        title: 'Пептидная терапия',
        tag: 'Короткие цепочки аминокислот — точные биологические сигналы для восстановления и баланса.',
        what: 'Пептиды — естественные регуляторные молекулы организма. Отдельные пептиды применяют для поддержки регенерации кожи, восстановления тканей, сна, обмена веществ и восстановления после нагрузок.',
        how: 'В зависимости от цели пептиды вводят инъекционно, внутривенно или в составе мезо- и наружных протоколов. Курс подбирается после консультации и при необходимости анализов.',
        for: ['Омоложение и восстановление кожи', 'Восстановление после тренировок или болезни', 'Энергия, сон и стрессоустойчивость', 'Часть программ долголетия'],
        facts: { session: '10–40 мин', course: 'Индивидуально, обычно 4–12 недель', downtime: 'Не требуется', results: 'Постепенно' },
        good: 'Пептидную терапию назначает только врач с учётом состояния здоровья и принимаемых препаратов.'
      },
      prp: {
        title: 'PRP (плазмолифтинг)',
        tag: 'Собственная плазма крови, богатая факторами роста, — для омоложения кожи и укрепления волос.',
        what: 'PRP-терапия — полностью натуральная процедура. Небольшое количество вашей крови обрабатывают в центрифуге и получают плазму, обогащённую тромбоцитами и факторами роста.',
        how: 'Плазму вводят в кожу или кожу головы; факторы роста активируют фибробласты, улучшают микроциркуляцию и стимулируют выработку коллагена и работу волосяных фолликулов.',
        for: ['Качество кожи, тон и мелкие морщины', 'Тёмные круги и тонкая кожа под глазами', 'Выпадение и истончение волос', 'Постакне (в сочетании с микронидлингом)'],
        facts: { session: '40–60 мин', course: '3–4 процедуры с интервалом 3–4 недели', downtime: '1–2 дня лёгкого покраснения', results: 'Через 3–4 недели' },
        good: 'Гипоаллергенно — препарат из вашей собственной крови. Не проводится при заболеваниях крови, острых инфекциях и беременности.'
      },
      biohacking: {
        title: 'Биохакинг',
        tag: 'Научный подход к энергии, качественному сну и замедлению биологического старения.',
        what: 'Медицинский биохакинг — это измерение ключевых показателей здоровья и их последующая оптимизация точечными методами: от питания и нутрицевтиков до IV-терапии и технологий восстановления.',
        how: 'Начинаем с диагностики (анализы, состав тела, образ жизни), затем составляем личный протокол: NAD+, пептиды, микронутриенты, стратегии сна и управления стрессом и контроль результатов.',
        for: ['Усталость, низкая энергия, «туман в голове»', 'Занятые руководители и частые путешественники', 'Тем, кто хочет стареть медленнее', 'Спортсменам для оптимизации восстановления'],
        facts: { session: 'Консультация 60 мин', course: 'Личный протокол', downtime: 'Не требуется', results: 'Прилив энергии часто уже через недели' },
        good: 'Все рекомендации основаны на ваших анализах — никаких шаблонных «стеков».'
      },
      iv: {
        title: 'IV-терапия',
        tag: 'Витамины, минералы и антиоксиданты прямо в кровь — для энергии, иммунитета и сияния кожи.',
        what: 'Внутривенные капельницы доставляют нутриенты с биодоступностью, близкой к 100%, минуя ЖКТ. Состав подбирает врач в зависимости от цели и анализов.',
        how: 'Капельница с персональным коктейлем (например, витамин C, комплекс B, магний, глутатион, NAD+) проводится в удобном кресле под контролем медперсонала.',
        for: ['Усталость и стресс', 'Джетлаг и восстановление после перелёта', 'Поддержка иммунитета', 'Сияние кожи (глутатион, витамин C)', 'Детокс- и longevity-программы'],
        facts: { session: '30–90 мин (NAD+ дольше)', course: '1 процедура или курс 4–8', downtime: 'Не требуется', results: 'Часто ощущается в тот же или на следующий день' },
        good: 'Перед первой капельницей врач оценивает состояние здоровья; для некоторых составов нужны анализы.'
      },
      botox: {
        title: 'Ботулинический токсин',
        tag: 'Разглаживает мимические морщины и освежает лицо, сохраняя естественную мимику.',
        what: 'Ботулинический токсин типа А — «золотой стандарт» коррекции мимических морщин. Используются сертифицированные препараты в микродозах, процедуру проводит обученный врач.',
        how: 'Препарат временно расслабляет конкретные мышцы, которые образуют морщины. Кожа над ними разглаживается, новые заломы перестают формироваться.',
        for: ['Морщины на лбу и межбровье', '«Гусиные лапки»', 'Подъём бровей', 'Бруксизм и коррекция овала (жевательные мышцы)', 'Повышенная потливость (гипергидроз)'],
        facts: { session: '15–30 мин', course: '1 процедура, контроль через 2 недели', downtime: 'Нет (24 ч без спорта и сауны)', results: 'Через 3–14 дней, держится 4–6 месяцев' },
        good: 'Естественный результат — наш приоритет: лицо остаётся живым, просто отдохнувшим.'
      },
      fillers: {
        title: 'Филлеры',
        tag: 'Гиалуроновая кислота для восстановления объёмов, контуров и увлажнения — деликатно и естественно.',
        what: 'Филлеры — гели на основе гиалуроновой кислоты, вещества, которое естественно присутствует в коже. Они восполняют утраченные объёмы и подчёркивают контуры лица.',
        how: 'Гель вводится тонкой иглой или канюлей в точно выбранные слои. Результат виден сразу; гиалуроновая кислота постепенно и естественно рассасывается.',
        for: ['Увеличение и контур губ', 'Скулы и объём средней трети лица', 'Носогубные складки', 'Подбородок и линия челюсти', 'Носослёзная борозда'],
        facts: { session: '30–60 мин', course: 'Обычно 1 процедура', downtime: '1–3 дня возможной отёчности', results: 'Сразу, держится 6–18 месяцев' },
        good: 'Гиалуроновые филлеры обратимы. Объёмы планируем по 3D-снимкам, чтобы сохранить гармонию пропорций.'
      },
      threads: {
        title: 'Нитевой лифтинг',
        tag: 'Рассасывающиеся нити для эффекта подтяжки и укрепления каркаса кожи без операции.',
        what: 'Нитевой лифтинг — введение рассасывающихся нитей (PDO, PLLA и др.) под кожу для подъёма тканей и стимуляции коллагена.',
        how: 'Нити с насечками приподнимают и фиксируют мягкие ткани, гладкие нити формируют поддерживающий коллагеновый «каркас». За 6–12 месяцев нити рассасываются, а новый коллаген остаётся.',
        for: ['«Брыли» и нечёткий овал', 'Опущение щёк', 'Подъём бровей', 'Дряблость шеи', 'Тем, кто не готов к операции'],
        facts: { session: '45–60 мин, местная анестезия', course: '1 процедура', downtime: '5–7 дней возможной отёчности', results: 'Лифтинг сразу, держится 12–18 месяцев' },
        good: 'После процедуры 2 недели следует избегать активной мимики, спорта и сауны.'
      },
      meso: {
        title: 'Мезотерапия',
        tag: 'Микроинъекции витаминов, гиалуроновой кислоты и активных компонентов — для увлажнённой, сияющей кожи.',
        what: 'Мезотерапия доставляет коктейль активных веществ прямо в кожу — туда, куда не проникают кремы. Биоревитализация гиалуроновой кислотой — одна из самых популярных её разновидностей.',
        how: 'Очень тонкими иглами или аппаратом в дерму вводятся микродозы препарата — улучшаются увлажнённость, эластичность и микроциркуляция.',
        for: ['Обезвоженная, тусклая кожа', 'Мелкие морщины', 'Пигментация (осветляющие коктейли)', 'Выпадение волос (мезотерапия кожи головы)', 'Подготовка к важному событию'],
        facts: { session: '30–45 мин', course: '3–6 процедур с интервалом 1–2 недели', downtime: '1–2 дня (небольшие папулы)', results: 'После 1–2 процедур' },
        good: 'Отличное дополнение к аппаратным процедурам и пилингам.'
      },
      checkup: {
        title: 'Полный check-up',
        tag: 'Комплексная оценка здоровья за 1–2 дня — фундамент любого плана долголетия.',
        what: 'Структурированное медицинское обследование, объединяющее лабораторные анализы, инструментальную диагностику и консультации специалистов, чтобы получить ясную картину вашего здоровья.',
        how: 'Обычно включает расширенные анализы крови (гормоны, витамины, маркеры воспаления, метаболический профиль), ЭКГ, УЗИ, анализ состава тела и итоговую консультацию с персональным планом.',
        for: ['Ежегодная профилактика', 'Перед началом программы долголетия или биохакинга', 'Медицинские туристы', 'Руководители с ограниченным временем'],
        facts: { session: '1–2 дня', course: 'Рекомендуется раз в год', downtime: 'Не требуется', results: 'Заключение с рекомендациями' },
        good: 'Состав check-up адаптируется под ваш возраст, пол и цели.'
      },
      genetics: {
        title: 'Генетическое тестирование',
        tag: 'Ваша ДНК как навигатор: персональное питание, уход за кожей и профилактика.',
        what: 'Генетические тесты анализируют варианты генов, связанных с обменом веществ, детоксикацией, воспалением, потребностью в витаминах, старением кожи и рисками заболеваний.',
        how: 'Простой образец слюны или крови отправляется в сертифицированную лабораторию. Врач интерпретирует результаты и превращает их в практические рекомендации.',
        for: ['Создание по-настоящему личного плана долголетия', 'Подбор питания и нутрицевтиков', 'Понимание предрасположенностей старения кожи', 'Семейная история хронических заболеваний'],
        facts: { session: '15 мин на забор образца', course: 'Один раз в жизни', downtime: 'Не требуется', results: 'Через 2–4 недели' },
        good: 'Гены — не приговор, но их знание позволяет выстроить более умную профилактику.'
      },

      detox: {
        tag: 'Пять дней перезагрузки: глубокая диагностика, IV-терапия и противовоспалительные протоколы.',
        what: 'Программа для занятых людей, которые хотят разобраться в своём здоровье и восстановить энергию. Объединяет полный check-up с детокс-, противовоспалительными и восстанавливающими методиками.',
        includes: ['Полный check-up с расширенными анализами', 'Ежедневная персональная IV-терапия', 'Лимфодренаж Lymphastim', 'Противовоспалительный план питания', 'Итоговая консультация и план на 3 месяца'],
        days: [['День 1', 'Консультация, анализы крови, состав тела, 3D-визуализация'], ['День 2', 'Инструментальная диагностика, первая капельница, лимфодренаж'], ['День 3', 'IV-терапия (антиоксиданты), лимфодренаж, консультация по питанию'], ['День 4', 'IV-терапия (NAD+ или глутатион), восстанавливающие процедуры'], ['День 5', 'Разбор результатов, личный протокол и план наблюдения']],
        facts: { duration: '5 дней, 2–4 часа в день', format: 'Индивидуально', price: '' },
        good: 'Поможем с отелем и трансфером в Ереване. Дистанционное сопровождение после возвращения домой.'
      },
      platinum: {
        tag: 'Наша флагманская программа: комплексное омоложение лица и wellness-восстановление.',
        what: 'Семь дней для заметно посвежевшего, подтянутого лица и отдохнувшего тела. Протокол объединяет лучшие нехирургические технологии с инъекционными методиками и wellness-терапией и планируется по 3D-снимкам.',
        includes: ['3D-анализ лица Canfield до и после', 'Курс EMFACE + EXION', 'Morpheus8 или Lumecca (по показаниям)', 'Инъекции: ботулотоксин / филлеры / PRP по показаниям', 'IV-терапия для сияния кожи и лимфодренаж'],
        days: [['День 1', 'Консультация, 3D-визуализация, план лечения'], ['День 2', 'EMFACE + EXION, IV-терапия'], ['День 3', 'Morpheus8 или Lumecca, восстанавливающий уход'], ['День 4', 'День отдыха — наслаждайтесь Ереваном'], ['День 5', 'EMFACE + EXION, PRP / мезотерапия'], ['День 6', 'Инъекции по плану, лимфодренаж'], ['День 7', 'Контрольная съёмка, план домашнего ухода и поддержки']],
        facts: { duration: '7 дней', format: 'Индивидуально', price: '' },
        good: 'При необходимости аппаратные курсы завершаются дома или при повторном визите — мы дадим подробные инструкции.'
      },
      biohack: {
        tag: 'Трёхдневный заряд энергии: NAD+, пептиды и поддержка митохондрий на основе ваших данных.',
        what: 'Знакомство с медицинским биохакингом. За три дня вы получаете срез своих биомаркеров и комплекс терапий, направленных на клеточную энергию и восстановление.',
        includes: ['Консультация по биохакингу и панель анализов', 'Капельницы NAD+', 'Пептидная терапия (по показаниям)', 'IV-коктейль микронутриентов', 'Личный протокол для дома'],
        days: [['День 1', 'Консультация, анализы, состав тела, первая капельница NAD+'], ['День 2', 'Капельница NAD+, пептидная терапия, восстановление'], ['День 3', 'Микронутриентная капельница, разбор результатов, домашний протокол']],
        facts: { duration: '3 дня', format: 'Индивидуально', price: '' },
        good: 'Идеально как первый шаг или как «перезарядка» во время деловой поездки.'
      }
    },
    faq: [
      ['Нужна ли консультация перед процедурой?', 'Да. Любое лечение начинается с консультации врача: обсуждаем цели, проверяем противопоказания и при необходимости делаем 3D-съёмку. Это позволяет подобрать самый безопасный и эффективный план.'],
      ['Больно ли делать аппаратные процедуры?', 'Большинство из них — EMFACE, EXION, EMSCULPT NEO, Lymphastim — комфортны и не требуют анестезии. Для Morpheus8 используется анестезирующий крем.'],
      ['Когда будет виден результат?', 'Зависит от процедуры: инъекции работают за дни, а аппараты, стимулирующие коллаген, дают нарастающий эффект в течение 1–3 месяцев. В каждом описании на сайте указаны типичные сроки.'],
      ['Можно ли совмещать несколько процедур?', 'Да, и комбинации часто дают лучший результат. Врач спланирует безопасную последовательность — это особенно удобно для медицинских туристов.'],
      ['Сколько стоят процедуры?', 'Стоимость зависит от зоны, количества процедур и вашего индивидуального плана. Напишите нам в WhatsApp — проконсультируем и запишем на приём.'],
      ['Я живу за границей. Поможете с поездкой?', 'Да. Наши программы созданы для международных клиентов: поможем спланировать даты, отель и трансфер, а после возвращения домой сопровождаем дистанционно.']
    ]
  },

  /* ============================== ARMENIAN ============================== */
  hy: {
    items: {
      emface: {
        tag: 'Դեմքի լիֆտինգ առանց ասեղների՝ բարձրացնում է հոնքերն ու այտերը, հարթեցնում կնճիռները և տոնուսավորում մկանները 20 րոպեում։',
        what: 'EMFACE-ը առաջին սարքն է, որը մեկ պրոցեդուրայի ընթացքում միաժամանակ ազդում է մաշկի և դիմային մկանների վրա։ Լիովին ոչ ինվազիվ է՝ առանց ասեղների, անզգայացման և վերականգնման շրջանի։',
        how: 'Սինխրոնացված ռադիոհաճախականությունը նրբորեն տաքացնում է մաշկը և խթանում կոլագենի ու էլաստինի արտադրությունը, իսկ HIFES™ էներգիան առաջացնում է հազարավոր ճշգրիտ կծկումներ հոնքերն ու այտերը պահող մկաններում։ Ամրացած մկաններն ու առաձգական մաշկը բնականորեն բարձրացնում են դեմքը։',
        for: ['Ծերացման առաջին նշաններ և տոնուսի կորուստ', 'Հոնքերի և դեմքի միջին հատվածի իջեցում', 'Ճակատի կնճիռներ և «ագռավի ոտքեր»', 'Նրանց, ովքեր ցանկանում են արդյունք առանց ներարկումների', 'Աջակցություն ֆիլլերներից և թելերից հետո'],
        areas: ['Ճակատ', 'Այտեր', 'Հոնքերի գոտի', 'Կզակի տակ'],
        facts: { session: '20 րոպե', course: '4 պրոցեդուրա՝ 5–10 օր ընդմիջումով', downtime: 'Չի պահանջվում', results: 'Տեսանելի է կուրսից հետո, առավելագույնը՝ ~3 ամսում' },
        good: 'BTL-ի կլինիկական հետազոտությունների համաձայն՝ կուրսը միջինում տալիս է կնճիռների մինչև ~37% նվազում և տեսանելի լիֆտինգ։ Կարելի է անմիջապես դիմահարդարվել և վերադառնալ աշխատանքի։'
      },
      exion: {
        tag: 'Ռադիոհաճախականություն և ուլտրաձայն՝ AI-ի հսկողությամբ, դեմքի և մարմնի ձիգ ու հարթ մաշկի համար։',
        what: 'EXION-ը BTL-ի բազմաֆունկցիոնալ հարթակ է մաշկի երիտասարդացման համար։ Ներկառուցված արհեստական բանականությունը իրական ժամանակում վերահսկում է մաշկի ջերմաստիճանը՝ պրոցեդուրան դարձնելով արդյունավետ և հարմարավետ։',
        how: 'Մոնոպոլյար RF էներգիան տաքացնում է մաշկի խորը շերտերը և խթանում կոլագենի ու էլաստինի նորացումը։ Դեմքի վրա RF-ը համակցվում է ուղղորդված ուլտրաձայնի հետ, որը, ըստ BTL-ի, ավելացնում է սեփական հիալուրոնաթթվի արտադրությունը (հետազոտություններում՝ մինչև +224%)՝ առանց ներարկումների։ Ֆրակցիոն գլխիկը ավելացնում է միկրոնիդլինգ՝ ռելիեֆի և սպիների համար։',
        for: ['Թուլացած, «ճմրթված» մաշկ', 'Մանր կնճիռներ և անփայլ դեմք', 'Լայնացած ծակոտիներ և անհարթ ռելիեֆ', 'Պոստակնե և ձգման գծեր (ֆրակցիոն)', 'Մարմնի մաշկ՝ նիհարելուց հետո'],
        areas: ['Դեմք և պարանոց', 'Դեկոլտե', 'Որովայն', 'Ձեռքեր', 'Ազդրեր և հետույք'],
        facts: { session: '10–30 րոպե՝ կախված գոտուց', course: '4 պրոցեդուրա՝ 1–2 շաբաթ ընդմիջումով', downtime: 'Չկա (ֆրակցիոնի դեպքում՝ 1–3 օր)', results: 'Աճում է 1–3 ամսվա ընթացքում' },
        good: 'Զգացողությունը նման է տաք մերսման։ Հիանալի համակցվում է EMFACE-ի հետ դեմքի համար և EMSCULPT NEO-ի հետ՝ մարմնի համար։'
      },
      emsculpt: {
        tag: 'Միաժամանակ այրում է ճարպը և զարգացնում մկանները՝ մարմնի ձևավորում 30 րոպեում՝ առանց վիրահատության։',
        what: 'EMSCULPT NEO-ն մարմնի ձևավորման սարք է, որը մեկ գլխիկում միավորում է երկու էներգիա՝ ռադիոհաճախականություն ճարպի նվազեցման համար և HIFEM+ էլեկտրամագնիսական էներգիա՝ մկանների ամրացման համար։',
        how: 'RF-ը տաքացնում է ենթամաշկային ճարպը այն ջերմաստիճանի, որի դեպքում ճարպային բջիջներն անդառնալիորեն վնասվում և դուրս են բերվում օրգանիզմից։ Միաժամանակ HIFEM+-ը առաջացնում է հազարավոր սուպրամաքսիմալ մկանային կծկումներ՝ ցանկացած մարզումից շատ ավելի ինտենսիվ։',
        for: ['Տեղային ճարպակուտակումներ, որոնք չեն անցնում դիետայով և սպորտով', 'Որովայնի տոնուս, այդ թվում՝ ծննդաբերությունից հետո', 'Հետույքի ձևավորում և բարձրացում', 'Մարզիկներ և ակտիվ մարդիկ', 'Ձեռքերի և սրունքների ռելիեֆ'],
        areas: ['Որովայն', 'Հետույք', 'Ձեռքեր', 'Ազդրեր', 'Սրունքներ'],
        facts: { session: '30 րոպե', course: '4 պրոցեդուրա՝ 5–10 օր ընդմիջումով', downtime: 'Չի պահանջվում', results: 'Տեսանելի է ~1 ամսից, առավելագույնը՝ ~3 ամսում' },
        good: 'Արտադրողի հետազոտությունների համաձայն՝ միջինում ~30% ճարպի նվազում և ~25% մկանային աճ։ Զգացողությունը նման է ինտենսիվ մարզման, կարելի է անմիջապես վերադառնալ սովորական կյանքին։'
      },
      limphastim: {
        tag: 'Ապարատային պնևմատիկ լիմֆոդրենաժ՝ թեթևություն, ավելի քիչ այտուցներ և արագ վերականգնում։',
        what: 'Lymphastim-ը BTL-ի պնևմոկոմպրեսիոն լիմֆոդրենաժի համակարգ է։ Բազմաթիվ օդային խցիկներով հատուկ մանժետները ստեղծում են ճնշման մեղմ, հաջորդական ալիք ոտքերի, որովայնի կամ ձեռքերի վրա։',
        how: 'Խցիկները լցվում են մեկը մյուսի հետևից՝ ծայրամասից դեպի կենտրոն՝ կրկնելով ձեռքով լիմֆոդրենաժային մերսումը։ Սա խթանում է լիմֆայի և երակային արյան արտահոսքը, օգնում հեռացնել ավելորդ հեղուկը և թեթևացնում ծանրությունը։',
        for: ['Այտուցներ և ոտքերի ծանրություն', 'Վերականգնում լիպոսակցիայից և մարմնի պրոցեդուրաներից հետո', 'Հեղուկի կուտակում և ցելյուլիտ', 'Երկար թռիչքներից հետո՝ իդեալական բժշկական զբոսաշրջիկների համար', 'Դետոքս ծրագրեր'],
        areas: ['Ոտքեր', 'Որովայն և ազդրեր', 'Ձեռքեր'],
        facts: { session: '30–45 րոպե', course: '6–10 պրոցեդուրա՝ շաբաթը 2–3 անգամ', downtime: 'Չի պահանջվում', results: 'Թեթևություն՝ առաջին պրոցեդուրայից հետո' },
        good: 'Հանգստացնող պրոցեդուրա՝ պառկած, հագուստով։ Չի կատարվում սուր թրոմբոզի, դեկոմպենսացված սրտային անբավարարության և սուր բորբոքումների դեպքում։'
      },
      lumecca: {
        tag: 'Ամենահզոր IPL-ը պիգմենտային բծերի, կարմրության և անոթների համար՝ մաքուր, հավասար մաշկի տոն։',
        what: 'Lumecca-ն (InMode) ինտենսիվ իմպուլսային լույսի (IPL) համակարգ է բարձր գագաթնային հզորությամբ, որը վերացնում է պիգմենտային և անոթային փոփոխությունները ավելի քիչ պրոցեդուրաներով, քան դասական IPL-ը։',
        how: 'Լույսի էներգիան կլանվում է պիգմենտային բծերի մելանինով և մանր անոթների հեմոգլոբինով։ Բծերը մգանում և թեփոտվում են 1–2 շաբաթում, իսկ անոթները «զոդվում» և դուրս են բերվում օրգանիզմից։',
        for: ['Արևային և տարիքային բծեր', 'Պեպեններ և անհավասար տոն', 'Կարմրություն և ռոզացեա', 'Անոթային ցանցեր', 'Դեմքի, պարանոցի և ձեռքերի ֆոտոծերացում'],
        areas: ['Դեմք', 'Պարանոց', 'Դեկոլտե', 'Ձեռքեր', 'Ուսեր'],
        facts: { session: '20–30 րոպե', course: '1–3 պրոցեդուրա՝ 3–4 շաբաթ ընդմիջումով', downtime: 'Նվազագույն՝ կարմրություն 1–2 օր, բծերը մգանում են ~1 շաբաթ', results: '1–3 շաբաթից' },
        good: 'Լավագույնն է կատարել աշնանը և ձմռանը։ Խուսափեք արևայրուքից պրոցեդուրայից առաջ և հետո, օգտագործեք SPF 50։'
      },
      morpheus: {
        tag: 'Ֆրակցիոն RF միկրոնիդլինգ՝ մաշկի և ճարպի խորը վերակառուցում ձգման, ռելիեֆի և կոնտուրի համար։',
        what: 'Morpheus8-ը (InMode) համակցում է միկրոասեղային ազդեցությունը ռադիոհաճախականային էներգիայի հետ, որն արտազատվում է ասեղների ծայրերում։ Աշխատում է ավելի խորը, քան սարքերի մեծ մասը՝ դեմքի վրա մինչև 4 մմ, մարմնի վրա՝ մինչև 7–8 մմ։',
        how: 'Բարակ ոսկեպատ ասեղները ստեղծում են միկրոալիքներ և RF էներգիա են հաղորդում ճշգրիտ սահմանված խորությամբ։ Սա կծկում և վերակառուցում է կոլագենային կմախքը և մեղմորեն կոագուլյացնում ճարպը՝ մաշկը ձգվում է, ռելիեֆը հարթվում, դեմքի օվալը դառնում ավելի հստակ։',
        for: ['Դեմքի և պարանոցի մաշկի թուլություն', 'Դեմքի օվալի հստակության կորուստ', 'Պոստակնե և լայնացած ծակոտիներ', 'Կնճիռներ և «ճմրթված» մաշկ', 'Ձգման գծեր և մարմնի թուլացած մաշկ'],
        areas: ['Դեմք', 'Պարանոց և ծնոտի գիծ', 'Աչքերի տակ', 'Որովայն', 'Ազդրեր և ծնկներ'],
        facts: { session: '30–60 րոպե՝ անզգայացնող քսուքով', course: '1–3 պրոցեդուրա՝ 4–6 շաբաթ ընդմիջումով', downtime: '2–5 օր կարմրություն և միկրոհետքեր', results: 'Զարգանում է 3–6 ամսվա ընթացքում' },
        good: 'Ձգման ամենաարդյունավետ ոչ վիրաբուժական պրոցեդուրաներից մեկը։ Հարմար է մաշկի բոլոր տեսակների համար։ Արդյունքը լավանում է մի քանի ամիս՝ կոլագենի նորացմանը զուգընթաց։'
      },
      canfield: {
        tag: 'Բժշկական 3D պատկերում՝ տեսնում ենք մաշկի վիճակը և օբյեկտիվորեն գրանցում յուրաքանչյուր փոփոխություն։',
        what: 'Canfield IntelliStudio-ն ստանդարտացված կլինիկական լուսանկարահանման համակարգ է, որն օգտագործում են առաջատար էսթետիկ կլինիկաները։ Նույն լույսը, հեռավորությունը և անկյունները ամիսների տարբերությամբ արված նկարները դարձնում են իսկապես համադրելի։',
        how: 'Համակարգը նկարահանում է դեմքը կամ մարմինը մի քանի ֆիքսված անկյուններից և ստեղծում 3D մոդել։ Ծրագրային վերլուծությունը գնահատում է կնճիռները, պիգմենտացիան, կարմրությունը, ռելիեֆը և ծավալները՝ թույլ տալով ճշգրիտ պլանավորել բուժումը և չափել արդյունքը։',
        for: ['Յուրաքանչյուր հաճախորդի՝ պլանից առաջ', 'Ապարատային և ներարկային պրոցեդուրաների արդյունքների հսկում', 'Կոնտուրների և ծավալների շտկման պլանավորում', 'Մարմնի ձևավորման առաջընթացի հետևում'],
        areas: ['Դեմք', 'Մարմին'],
        facts: { session: '10–15 րոպե', course: 'Բուժումից առաջ և հսկիչ այցերին', downtime: 'Չի պահանջվում', results: 'Անմիջապես՝ քննարկում խորհրդատվության ժամանակ' },
        good: 'Օբյեկտիվ «առաջ/հետո» լուսանկարները օգնում են ձեզ և բժշկին տեսնել իրական առաջընթացը՝ առանց հայելուն ապավինելու։'
      },
      platforms: {
        tag: 'Էսթետիկ տեխնոլոգիաների երկու համաշխարհային առաջատար մեկ հարկի տակ՝ և դրանք համակցող պրոտոկոլներ։',
        what: 'BTL-ը (Չեխիա / ԱՄՆ) և InMode-ը (Իսրայել) էսթետիկ բժշկության ամենաշատ կլինիկորեն ուսումնասիրված արտադրողներից են։ Նրանց սարքերն ունեն FDA հավանություն և CE նշում և աշխատում են աշխարհի առաջատար կլինիկաներում։',
        how: 'Տարբեր տեխնոլոգիաներն աշխատում են տարբեր շերտերում՝ մկաններ, ճարպ, կոլագեն, պիգմենտ, անոթներ։ Դրանք մեկ պլանում համակցելով՝ ստանում ենք արդյունք, որը հնարավոր չէ մեկ սարքով, օրինակ՝ EMFACE + EXION ձիգ ու փայլուն դեմքի համար կամ EMSCULPT NEO + Lymphastim՝ մարմնի ձևավորման համար։',
        for: ['Համալիր խնդիրներ՝ լիֆտինգ, ռելիեֆ և տոն միաժամանակ', 'Նրանց, ովքեր ցանկանում են առավելագույն արդյունք կարճ ժամկետում', 'Սահմանափակ ժամանակ ունեցող բժշկական զբոսաշրջիկներ'],
        areas: ['Դեմք', 'Մարմին', 'Մաշկի որակ'],
        facts: { session: 'Կախված է համակցությունից', course: 'Անհատական պլան', downtime: 'Սովորաբար չկա կամ նվազագույն է', results: 'Սիներգիկ' },
        good: 'Համակցված պրոտոկոլը կազմում է բժիշկը՝ Canfield IntelliStudio-ով ախտորոշումից հետո։'
      },

      stemcells: {
        title: 'Ցողունային բջիջներ և էկզոսոմներ',
        tag: 'Ռեգեներատիվ թերապիա, որն աջակցում է մաշկի վերականգնման և նորացման սեփական գործընթացներին։',
        what: 'Էկզոսոմները ցողունային բջիջների արտազատած մանրադիտակային վեզիկուլներ են, որոնք տեղափոխում են աճի գործոններ, սպիտակուցներ և ազդանշանային մոլեկուլներ։ Էսթետիկ բժշկությունում դրանք կիրառվում են մաշկի ռեգեներացիան ուժեղացնելու և բորբոքումը մեղմելու համար։',
        how: 'Էկզոսոմային պատրաստուկները քսվում են միկրոնիդլինգից կամ Morpheus8-ից հետո կամ ներարկվում են՝ կոլագենի արտադրությունը ուժեղացնելու, վերականգնումն արագացնելու և մաշկի որակը բարելավելու համար։',
        for: ['Անփայլ, հոգնած, բարակած մաշկ', 'Արագ վերականգնում RF միկրոնիդլինգից և լազերից հետո', 'Պոստակնեի հետքեր և անհարթ ռելիեֆ', 'Մազերի նոսրացում (գլխամաշկի պրոտոկոլներ)'],
        facts: { session: '30–60 րոպե', course: '3–4 պրոցեդուրա՝ 3–4 շաբաթ ընդմիջումով', downtime: '0–2 օր', results: 'Աճում է 4–8 շաբաթում' },
        good: 'Ռեգեներատիվ բժշկությունն արագ զարգացող ոլորտ է։ Մենք օգտագործում ենք միայն սերտիֆիկացված պատրաստուկներ, ցուցումները բժիշկը որոշում է անհատապես։'
      },
      peptides: {
        title: 'Պեպտիդային թերապիա',
        tag: 'Ամինաթթուների կարճ շղթաներ՝ ճշգրիտ կենսաբանական ազդանշաններ վերականգնման և հավասարակշռության համար։',
        what: 'Պեպտիդները օրգանիզմի բնական կարգավորիչ մոլեկուլներ են։ Առանձին պեպտիդներ կիրառվում են մաշկի ռեգեներացիայի, հյուսվածքների վերականգնման, քնի, նյութափոխանակության և ծանրաբեռնվածությունից հետո վերականգնման համար։',
        how: 'Կախված նպատակից՝ պեպտիդները ներարկվում են, ներերակային ներմուծվում կամ կիրառվում մեզո և արտաքին պրոտոկոլներում։ Կուրսն ընտրվում է խորհրդատվությունից և անհրաժեշտության դեպքում անալիզներից հետո։',
        for: ['Մաշկի երիտասարդացում և վերականգնում', 'Վերականգնում մարզումներից կամ հիվանդությունից հետո', 'Էներգիա, քուն և սթրեսակայունություն', 'Երկարակեցության ծրագրերի մաս'],
        facts: { session: '10–40 րոպե', course: 'Անհատական, սովորաբար 4–12 շաբաթ', downtime: 'Չի պահանջվում', results: 'Աստիճանաբար' },
        good: 'Պեպտիդային թերապիան նշանակում է միայն բժիշկը՝ հաշվի առնելով առողջական վիճակը և ընդունվող դեղերը։'
      },
      prp: {
        title: 'PRP (պլազմոլիֆտինգ)',
        tag: 'Աճի գործոններով հարուստ սեփական արյան պլազմա՝ մաշկի երիտասարդացման և մազերի ամրացման համար։',
        what: 'PRP թերապիան լիովին բնական պրոցեդուրա է։ Ձեր արյան փոքր քանակը մշակվում է ցենտրիֆուգում, և ստացվում է թրոմբոցիտներով ու աճի գործոններով հարստացված պլազմա։',
        how: 'Պլազման ներարկվում է մաշկի կամ գլխամաշկի մեջ, որտեղ աճի գործոնները ակտիվացնում են ֆիբրոբլաստները, բարելավում միկրոշրջանառությունը և խթանում կոլագենն ու մազային ֆոլիկուլները։',
        for: ['Մաշկի որակ, տոն և մանր կնճիռներ', 'Մուգ շրջանակներ և աչքերի տակ բարակ մաշկ', 'Մազաթափություն և նոսրացում', 'Պոստակնե (միկրոնիդլինգի հետ համակցված)'],
        facts: { session: '40–60 րոպե', course: '3–4 պրոցեդուրա՝ 3–4 շաբաթ ընդմիջումով', downtime: '1–2 օր թեթև կարմրություն', results: '3–4 շաբաթից' },
        good: 'Հիպոալերգեն է, քանի որ պատրաստուկը ձեր սեփական արյունից է։ Չի կատարվում արյան հիվանդությունների, սուր վարակների և հղիության դեպքում։'
      },
      biohacking: {
        title: 'Բիոհաքինգ',
        tag: 'Գիտական մոտեցում ավելի շատ էներգիայի, որակյալ քնի և կենսաբանական ծերացման դանդաղեցման համար։',
        what: 'Բժշկական բիոհաքինգը առողջության հիմնական ցուցանիշների չափումն է և դրանց հետագա օպտիմալացումը նպատակային մեթոդներով՝ սնունդից և սննդային հավելումներից մինչև IV թերապիա և վերականգնման տեխնոլոգիաներ։',
        how: 'Սկսում ենք ախտորոշումից (անալիզներ, մարմնի կազմ, ապրելակերպ), ապա կազմում ենք անհատական պրոտոկոլ՝ NAD+, պեպտիդներ, միկրոտարրեր, քնի և սթրեսի կառավարման ռազմավարություններ և արդյունքների հսկում։',
        for: ['Հոգնածություն, ցածր էներգիա, «մառախուղ գլխում»', 'Զբաղված ղեկավարներ և հաճախակի ճանապարհորդողներ', 'Նրանց, ովքեր ցանկանում են ավելի դանդաղ ծերանալ', 'Մարզիկներ՝ վերականգնման օպտիմալացման համար'],
        facts: { session: 'Խորհրդատվություն՝ 60 րոպե', course: 'Անհատական պրոտոկոլ', downtime: 'Չի պահանջվում', results: 'Էներգիան հաճախ՝ շաբաթների ընթացքում' },
        good: 'Բոլոր առաջարկությունները հիմնված են ձեր անալիզների վրա՝ առանց շաբլոնային լուծումների։'
      },
      iv: {
        title: 'IV թերապիա',
        tag: 'Վիտամիններ, միներալներ և հակաօքսիդանտներ անմիջապես արյան մեջ՝ էներգիայի, իմունիտետի և մաշկի փայլի համար։',
        what: 'Ներերակային կաթիլները սննդանյութերը հասցնում են գրեթե 100% կենսամատչելիությամբ՝ շրջանցելով մարսողական համակարգը։ Բաղադրությունն ընտրում է բժիշկը՝ ըստ նպատակի և անալիզների։',
        how: 'Անհատական կոկտեյլով կաթիլը (օրինակ՝ վիտամին C, B խումբ, մագնեզիում, գլուտատիոն, NAD+) կատարվում է հարմարավետ բազկաթոռում՝ բուժանձնակազմի հսկողությամբ։',
        for: ['Հոգնածություն և սթրես', 'Ջեթլագ և վերականգնում թռիչքից հետո', 'Իմունիտետի աջակցություն', 'Մաշկի փայլ (գլուտատիոն, վիտամին C)', 'Դետոքս և երկարակեցության ծրագրեր'],
        facts: { session: '30–90 րոպե (NAD+՝ ավելի երկար)', course: '1 պրոցեդուրա կամ 4–8-ի կուրս', downtime: 'Չի պահանջվում', results: 'Հաճախ զգացվում է նույն կամ հաջորդ օրը' },
        good: 'Առաջին կաթիլից առաջ բժիշկը գնահատում է առողջական վիճակը, որոշ բաղադրությունների համար անհրաժեշտ են անալիզներ։'
      },
      botox: {
        title: 'Բոտուլինային տոքսին',
        tag: 'Հարթեցնում է դիմային կնճիռները և թարմացնում դեմքը՝ պահպանելով բնական միմիկան։',
        what: 'A տիպի բոտուլինային տոքսինը դիմային կնճիռների շտկման «ոսկե ստանդարտն» է։ Օգտագործվում են սերտիֆիկացված պատրաստուկներ միկրոդոզաներով, պրոցեդուրան կատարում է պատրաստված բժիշկ։',
        how: 'Պատրաստուկը ժամանակավորապես թուլացնում է կնճիռներ առաջացնող կոնկրետ մկանները։ Դրանց վերևի մաշկը հարթվում է, և նոր ծալքեր այլևս չեն ձևավորվում։',
        for: ['Ճակատի և հոնքերի միջև կնճիռներ', '«Ագռավի ոտքեր»', 'Հոնքերի բարձրացում', 'Բրուքսիզմ և դեմքի օվալի շտկում', 'Ավելորդ քրտնարտադրություն (հիպերհիդրոզ)'],
        facts: { session: '15–30 րոպե', course: '1 պրոցեդուրա, հսկում 2 շաբաթից', downtime: 'Չկա (24 ժ առանց սպորտի և սաունայի)', results: '3–14 օրում, պահպանվում է 4–6 ամիս' },
        good: 'Բնական արդյունքը մեր առաջնահերթությունն է՝ դեմքը մնում է կենդանի, պարզապես հանգստացած։'
      },
      fillers: {
        title: 'Ֆիլլերներ',
        tag: 'Հիալուրոնաթթու՝ ծավալների, կոնտուրների և խոնավության վերականգնման համար՝ նրբորեն և բնական։',
        what: 'Ֆիլլերները հիալուրոնաթթվի հիմքով գելեր են. այդ նյութը բնականորեն առկա է մաշկում։ Դրանք լրացնում են կորցրած ծավալները և ընդգծում դեմքի կոնտուրները։',
        how: 'Գելը ներարկվում է բարակ ասեղով կամ կանյուլայով ճշգրիտ ընտրված շերտերում։ Արդյունքը տեսանելի է անմիջապես, հիալուրոնաթթուն աստիճանաբար և բնականորեն ներծծվում է։',
        for: ['Շուրթերի մեծացում և կոնտուր', 'Այտոսկրեր և դեմքի միջին հատվածի ծավալ', 'Քթաշրթնային ծալքեր', 'Կզակ և ծնոտի գիծ', 'Աչքերի տակի փոսորակներ'],
        facts: { session: '30–60 րոպե', course: 'Սովորաբար 1 պրոցեդուրա', downtime: '1–3 օր հնարավոր այտուց', results: 'Անմիջապես, պահպանվում է 6–18 ամիս' },
        good: 'Հիալուրոնային ֆիլլերները շրջելի են։ Ծավալները պլանավորում ենք 3D պատկերներով՝ համամասնությունների ներդաշնակությունը պահպանելու համար։'
      },
      threads: {
        title: 'Թելային լիֆտինգ',
        tag: 'Ներծծվող թելեր՝ ձգման էֆեկտի և մաշկի կմախքի ամրացման համար՝ առանց վիրահատության։',
        what: 'Թելային լիֆտինգը ներծծվող թելերի (PDO, PLLA և այլն) ներմուծումն է մաշկի տակ՝ հյուսվածքները բարձրացնելու և կոլագենը խթանելու համար։',
        how: 'Կտրվածքներով թելերը բարձրացնում և ամրացնում են փափուկ հյուսվածքները, հարթ թելերը ստեղծում են աջակցող կոլագենային «ցանց»։ 6–12 ամսում թելերը ներծծվում են, իսկ նոր կոլագենը մնում է։',
        for: ['Դեմքի օվալի անհստակություն', 'Այտերի իջեցում', 'Հոնքերի բարձրացում', 'Պարանոցի թուլություն', 'Նրանց, ովքեր պատրաստ չեն վիրահատության'],
        facts: { session: '45–60 րոպե, տեղային անզգայացում', course: '1 պրոցեդուրա', downtime: '5–7 օր հնարավոր այտուց', results: 'Լիֆտինգ՝ անմիջապես, պահպանվում է 12–18 ամիս' },
        good: 'Պրոցեդուրայից հետո 2 շաբաթ խուսափեք ակտիվ միմիկայից, սպորտից և սաունայից։'
      },
      meso: {
        title: 'Մեզոթերապիա',
        tag: 'Վիտամինների, հիալուրոնաթթվի և ակտիվ բաղադրիչների միկրոներարկումներ՝ խոնավ, փայլուն մաշկի համար։',
        what: 'Մեզոթերապիան ակտիվ նյութերի կոկտեյլը հասցնում է անմիջապես մաշկի մեջ՝ այնտեղ, ուր քսուքները չեն թափանցում։ Բիոռեվիտալիզացիան հիալուրոնաթթվով դրա ամենահայտնի տեսակներից է։',
        how: 'Շատ բարակ ասեղներով կամ սարքով դերմայի մեջ ներարկվում են պատրաստուկի միկրոդոզաներ՝ բարելավելով խոնավությունը, առաձգականությունը և միկրոշրջանառությունը։',
        for: ['Ջրազրկված, անփայլ մաշկ', 'Մանր կնճիռներ', 'Պիգմենտացիա (բացող կոկտեյլներ)', 'Մազաթափություն (գլխամաշկի մեզոթերապիա)', 'Նախապատրաստում կարևոր իրադարձության'],
        facts: { session: '30–45 րոպե', course: '3–6 պրոցեդուրա՝ 1–2 շաբաթ ընդմիջումով', downtime: '1–2 օր (փոքր պապուլաներ)', results: '1–2 պրոցեդուրայից հետո' },
        good: 'Հիանալի լրացում ապարատային պրոցեդուրաներին և պիլինգներին։'
      },
      checkup: {
        title: 'Ամբողջական check-up',
        tag: 'Առողջության համալիր գնահատում 1–2 օրում՝ երկարակեցության ցանկացած պլանի հիմքը։',
        what: 'Կառուցվածքային բժշկական հետազոտություն, որը միավորում է լաբորատոր անալիզները, գործիքային ախտորոշումը և մասնագետների խորհրդատվությունները՝ ձեր առողջության հստակ պատկերը ստանալու համար։',
        how: 'Սովորաբար ներառում է արյան ընդլայնված անալիզներ (հորմոններ, վիտամիններ, բորբոքման մարկերներ, մետաբոլիկ պրոֆիլ), ԷՍԳ, ՈՒՁՀ, մարմնի կազմի վերլուծություն և ամփոփիչ խորհրդատվություն՝ անհատական պլանով։',
        for: ['Տարեկան կանխարգելում', 'Երկարակեցության կամ բիոհաքինգի ծրագիր սկսելուց առաջ', 'Բժշկական զբոսաշրջիկներ', 'Սահմանափակ ժամանակ ունեցող ղեկավարներ'],
        facts: { session: '1–2 օր', course: 'Խորհուրդ է տրվում տարին մեկ անգամ', downtime: 'Չի պահանջվում', results: 'Եզրակացություն՝ առաջարկություններով' },
        good: 'Check-up-ի բովանդակությունը հարմարեցվում է ձեր տարիքին, սեռին և նպատակներին։'
      },
      genetics: {
        title: 'Գենետիկական թեստավորում',
        tag: 'Ձեր ԴՆԹ-ն որպես ուղեցույց՝ անհատական սնունդ, մաշկի խնամք և կանխարգելում։',
        what: 'Գենետիկ թեստերը վերլուծում են նյութափոխանակության, դետոքսիկացիայի, բորբոքման, վիտամինների պահանջի, մաշկի ծերացման և հիվանդությունների ռիսկերի հետ կապված գեների տարբերակները։',
        how: 'Թքի կամ արյան պարզ նմուշն ուղարկվում է սերտիֆիկացված լաբորատորիա։ Բժիշկը մեկնաբանում է արդյունքները և դրանք վերածում գործնական առաջարկությունների։',
        for: ['Իսկապես անհատական երկարակեցության պլանի ստեղծում', 'Սննդի և սննդային հավելումների ընտրություն', 'Մաշկի ծերացման նախատրամադրվածության հասկացում', 'Քրոնիկ հիվանդությունների ընտանեկան պատմություն'],
        facts: { session: '15 րոպե՝ նմուշառում', course: 'Մեկ անգամ կյանքում', downtime: 'Չի պահանջվում', results: '2–4 շաբաթում' },
        good: 'Գեները դատավճիռ չեն, բայց դրանց իմացությունը թույլ է տալիս ավելի խելացի կանխարգելում։'
      },

      detox: {
        tag: 'Հինգ օր վերաբեռնում՝ խորը ախտորոշում, IV թերապիա և հակաբորբոքային պրոտոկոլներ։',
        what: 'Ծրագիր զբաղված մարդկանց համար, ովքեր ցանկանում են հասկանալ իրենց առողջությունը և վերականգնել էներգիան։ Միավորում է ամբողջական check-up-ը դետոքս, հակաբորբոքային և վերականգնող մեթոդների հետ։',
        includes: ['Ամբողջական check-up՝ ընդլայնված անալիզներով', 'Ամենօրյա անհատական IV թերապիա', 'Lymphastim լիմֆոդրենաժ', 'Հակաբորբոքային սննդակարգ', 'Ամփոփիչ խորհրդատվություն և 3 ամսվա պլան'],
        days: [['Օր 1', 'Խորհրդատվություն, արյան անալիզներ, մարմնի կազմ, 3D պատկերում'], ['Օր 2', 'Գործիքային ախտորոշում, առաջին կաթիլ, լիմֆոդրենաժ'], ['Օր 3', 'IV թերապիա (հակաօքսիդանտներ), լիմֆոդրենաժ, սննդի խորհրդատվություն'], ['Օր 4', 'IV թերապիա (NAD+ կամ գլուտատիոն), վերականգնող պրոցեդուրաներ'], ['Օր 5', 'Արդյունքների քննարկում, անհատական պրոտոկոլ և հսկման պլան']],
        facts: { duration: '5 օր, օրական 2–4 ժամ', format: 'Անհատական', price: '' },
        good: 'Կօգնենք հյուրանոցի և տրանսֆերի հարցում Երևանում։ Հեռավար ուղեկցում՝ տուն վերադառնալուց հետո։'
      },
      platinum: {
        tag: 'Մեր առաջատար ծրագիրը՝ դեմքի համալիր երիտասարդացում և wellness վերականգնում։',
        what: 'Յոթ օր՝ տեսանելիորեն թարմացած, ձիգ դեմքի և հանգստացած մարմնի համար։ Պրոտոկոլը միավորում է լավագույն ոչ վիրաբուժական տեխնոլոգիաները ներարկային մեթոդների և wellness թերապիայի հետ և պլանավորվում է 3D պատկերներով։',
        includes: ['Canfield 3D դեմքի վերլուծություն՝ առաջ և հետո', 'EMFACE + EXION կուրս', 'Morpheus8 կամ Lumecca (ըստ ցուցումների)', 'Ներարկումներ՝ բոտուլոտոքսին / ֆիլլերներ / PRP ըստ ցուցումների', 'IV թերապիա մաշկի փայլի համար և լիմֆոդրենաժ'],
        days: [['Օր 1', 'Խորհրդատվություն, 3D պատկերում, բուժման պլան'], ['Օր 2', 'EMFACE + EXION, IV թերապիա'], ['Օր 3', 'Morpheus8 կամ Lumecca, վերականգնող խնամք'], ['Օր 4', 'Հանգստի օր՝ վայելեք Երևանը'], ['Օր 5', 'EMFACE + EXION, PRP / մեզոթերապիա'], ['Օր 6', 'Ներարկումներ ըստ պլանի, լիմֆոդրենաժ'], ['Օր 7', 'Հսկիչ նկարահանում, տնային խնամքի և աջակցության պլան']],
        facts: { duration: '7 օր', format: 'Անհատական', price: '' },
        good: 'Անհրաժեշտության դեպքում ապարատային կուրսերն ավարտվում են տանը կամ կրկնակի այցի ժամանակ՝ կտրամադրենք մանրամասն ցուցումներ։'
      },
      biohack: {
        tag: 'Եռօրյա էներգիայի լիցք՝ NAD+, պեպտիդներ և միտոքոնդրիալ աջակցություն՝ ձեր տվյալների հիման վրա։',
        what: 'Ծանոթություն բժշկական բիոհաքինգին։ Երեք օրում ստանում եք ձեր բիոմարկերների պատկերը և բջջային էներգիային ու վերականգնմանն ուղղված թերապիաների համալիր։',
        includes: ['Բիոհաքինգի խորհրդատվություն և անալիզների փաթեթ', 'NAD+ կաթիլներ', 'Պեպտիդային թերապիա (ըստ ցուցումների)', 'Միկրոտարրերի IV կոկտեյլ', 'Անհատական պրոտոկոլ տան համար'],
        days: [['Օր 1', 'Խորհրդատվություն, անալիզներ, մարմնի կազմ, առաջին NAD+ կաթիլ'], ['Օր 2', 'NAD+ կաթիլ, պեպտիդային թերապիա, վերականգնում'], ['Օր 3', 'Միկրոտարրերի կաթիլ, արդյունքների քննարկում, տնային պրոտոկոլ']],
        facts: { duration: '3 օր', format: 'Անհատական', price: '' },
        good: 'Իդեալական է որպես առաջին քայլ կամ «վերալիցքավորում» գործուղման ընթացքում։'
      }
    },
    faq: [
      ['Անհրաժե՞շտ է խորհրդատվություն պրոցեդուրայից առաջ։', 'Այո։ Ցանկացած բուժում սկսվում է բժշկի խորհրդատվությունից՝ քննարկում ենք նպատակները, ստուգում հակացուցումները և անհրաժեշտության դեպքում կատարում 3D նկարահանում։ Սա թույլ է տալիս ընտրել ամենաանվտանգ և արդյունավետ պլանը։'],
      ['Ցավո՞տ են ապարատային պրոցեդուրաները։', 'Դրանց մեծ մասը՝ EMFACE, EXION, EMSCULPT NEO, Lymphastim, հարմարավետ են և անզգայացում չեն պահանջում։ Morpheus8-ի համար օգտագործվում է անզգայացնող քսուք։'],
      ['Ե՞րբ կտեսնեմ արդյունքը։', 'Կախված է պրոցեդուրայից՝ ներարկումներն աշխատում են օրերի ընթացքում, իսկ կոլագենը խթանող սարքերը տալիս են աճող արդյունք 1–3 ամսվա ընթացքում։ Կայքի յուրաքանչյուր նկարագրությունում նշված են բնորոշ ժամկետները։'],
      ['Կարելի՞ է համակցել մի քանի պրոցեդուրա։', 'Այո, և համակցությունները հաճախ տալիս են լավագույն արդյունքը։ Բժիշկը կպլանավորի անվտանգ հաջորդականություն՝ սա հատկապես հարմար է բժշկական զբոսաշրջիկների համար։'],
      ['Որքա՞ն արժեն պրոցեդուրաները։', 'Արժեքը կախված է գոտուց, պրոցեդուրաների քանակից և ձեր անհատական պլանից։ Գրեք մեզ WhatsApp-ով՝ կխորհրդատվենք և կգրանցենք ընդունելության։'],
      ['Ապրում եմ արտերկրում։ Կօգնե՞ք ճանապարհորդության հարցում։', 'Այո։ Մեր ծրագրերը ստեղծված են միջազգային հաճախորդների համար՝ կօգնենք պլանավորել ամսաթվերը, հյուրանոցը և տրանսֆերը, իսկ տուն վերադառնալուց հետո ուղեկցում ենք հեռավար։']
    ]
  }
};
