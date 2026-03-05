#!/usr/bin/env node
// =============================================================================
// Pet Insurance Analytics — Full Dataset Generator
// Generates ~230k+ rows of realistic insurance data
// Usage: node scripts/generate-full-dataset.js
// Env:   DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
// =============================================================================

import pg from 'pg';
const { Client } = pg;

const DB_URL = process.env.DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

// ── Seeded PRNG (Mulberry32) ───────────────────────────────────────────────
let _seed = 42;
function seed(s) { _seed = s | 0; }
function rand() {
  let t = (_seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function randInt(min, max) { return Math.floor(rand() * (max - min + 1)) + min; }
function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
function pickWeighted(items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function uuid() {
  const hex = () => Math.floor(rand() * 16).toString(16);
  const s = (n) => Array.from({ length: n }, hex).join('');
  return `${s(8)}-${s(4)}-4${s(3)}-${['8','9','a','b'][randInt(0,3)]}${s(3)}-${s(12)}`;
}
function randomDate(start, end) {
  const s = start.getTime();
  const e = end.getTime();
  return new Date(s + rand() * (e - s));
}
function fmtDate(d) {
  return d.toISOString().split('T')[0];
}
function addDays(d, days) {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

// ── Reference data ─────────────────────────────────────────────────────────
const TERRITORIES = [
  { code: 'US-CA', country: 'US', state: 'CA', region: 'US-West',     currency: 'USD', tax: { premium_tax_pct: 2.35 } },
  { code: 'US-TX', country: 'US', state: 'TX', region: 'US-South',    currency: 'USD', tax: { premium_tax_pct: 1.6 } },
  { code: 'US-NY', country: 'US', state: 'NY', region: 'US-Northeast',currency: 'USD', tax: { premium_tax_pct: 2.0 } },
  { code: 'US-FL', country: 'US', state: 'FL', region: 'US-Southeast',currency: 'USD', tax: { premium_tax_pct: 1.75 } },
  { code: 'US-WA', country: 'US', state: 'WA', region: 'US-Northwest',currency: 'USD', tax: { premium_tax_pct: 2.0 } },
  { code: 'CA-ON', country: 'CA', state: 'ON', region: 'CA-East',     currency: 'CAD', tax: { premium_tax_pct: 8.0, hst: 13 } },
  { code: 'CA-BC', country: 'CA', state: 'BC', region: 'CA-West',     currency: 'CAD', tax: { premium_tax_pct: 4.4 } },
  { code: 'GB',    country: 'GB', state: null,  region: 'UK',          currency: 'GBP', tax: { ipt_pct: 12.0 } },
];

const TERRITORY_WEIGHTS = [25, 18, 15, 12, 8, 10, 7, 5]; // % distribution for profiles

const UNDERWRITERS = ['Nationwide', 'Trupanion', 'Healthy Paws', 'Pets Best', 'Markel', 'Desjardins', 'RSA'];

const PRODUCT_DEFS = [
  // US products
  { uw: 'Nationwide',    name: 'Whole Pet with Wellness',  terrs: ['US-CA','US-TX','US-NY','US-FL','US-WA'], species: ['dog','cat'] },
  { uw: 'Nationwide',    name: 'Major Medical',            terrs: ['US-CA','US-TX','US-NY','US-FL','US-WA'], species: ['dog','cat','bird','rabbit'] },
  { uw: 'Trupanion',     name: 'Trupanion 90',             terrs: ['US-CA','US-TX','US-NY','US-WA'],         species: ['dog','cat'] },
  { uw: 'Healthy Paws',  name: 'Complete Coverage',         terrs: ['US-CA','US-NY','US-FL'],                  species: ['dog','cat'] },
  { uw: 'Pets Best',     name: 'BestBenefit Accident & Illness', terrs: ['US-TX','US-FL','US-WA'],            species: ['dog','cat','bird'] },
  { uw: 'Pets Best',     name: 'BestWellness',             terrs: ['US-CA','US-TX'],                          species: ['dog','cat'] },
  { uw: 'Markel',        name: 'Equine Major Medical',     terrs: ['US-CA','US-TX','US-NY','US-FL'],          species: ['horse'] },
  { uw: 'Markel',        name: 'Equine Mortality & Loss',  terrs: ['US-CA','US-TX'],                          species: ['horse'] },
  { uw: 'Markel',        name: 'Exotic Pet Essential',     terrs: ['US-CA','US-NY'],                          species: ['bird','rabbit','reptile','small_animal'] },
  // CA products
  { uw: 'Desjardins',    name: 'Pet Health Complete',       terrs: ['CA-ON','CA-BC'],                          species: ['dog','cat'] },
  { uw: 'Desjardins',    name: 'Pet Accident Only',         terrs: ['CA-ON','CA-BC'],                          species: ['dog','cat','bird'] },
  { uw: 'Trupanion',     name: 'Trupanion Canada',          terrs: ['CA-ON','CA-BC'],                          species: ['dog','cat'] },
  // GB products
  { uw: 'RSA',           name: 'Pet Protect Lifetime',      terrs: ['GB'],                                     species: ['dog','cat'] },
  { uw: 'RSA',           name: 'Pet Protect Annual',        terrs: ['GB'],                                     species: ['dog','cat','rabbit','small_animal'] },
  { uw: 'RSA',           name: 'Equine Elite',              terrs: ['GB'],                                     species: ['horse'] },
  { uw: 'Markel',        name: 'Exotic Specialist UK',      terrs: ['GB'],                                     species: ['bird','rabbit','reptile','small_animal','other'] },
];

const COVERAGE_TYPES = [
  'accident_illness', 'accident_only', 'wellness', 'dental', 'prescription',
  'behavioral', 'alternative_therapy', 'boarding', 'mortality', 'loss_of_use', 'surgical_only'
];

const DOG_BREEDS = [
  'Labrador Retriever','German Shepherd','Golden Retriever','French Bulldog','Bulldog',
  'Poodle','Beagle','Rottweiler','German Shorthaired Pointer','Dachshund',
  'Pembroke Welsh Corgi','Australian Shepherd','Yorkshire Terrier','Boxer','Great Dane',
  'Siberian Husky','Cavalier King Charles Spaniel','Doberman Pinscher','Miniature Schnauzer',
  'Shih Tzu','Boston Terrier','Bernese Mountain Dog','Pomeranian','Havanese',
  'Shetland Sheepdog','Brittany','English Springer Spaniel','Cocker Spaniel','Miniature Pinscher',
  'Border Collie','Vizsla','Maltese','Weimaraner','Chihuahua','Pug',
  'Rhodesian Ridgeback','Bichon Frise','Akita','Belgian Malinois','Collie',
  'Basset Hound','Newfoundland','Cane Corso','West Highland White Terrier',
  'Chesapeake Bay Retriever','Bull Terrier','Dalmatian','Samoyed','Whippet','Mixed Breed Dog'
];

const CAT_BREEDS = [
  'Domestic Shorthair','Domestic Longhair','Siamese','Persian','Maine Coon',
  'Ragdoll','Bengal','Abyssinian','Birman','Oriental Shorthair',
  'Sphynx','Scottish Fold','American Shorthair','Russian Blue','British Shorthair',
  'Norwegian Forest Cat','Burmese','Tonkinese','Exotic Shorthair','Devon Rex',
  'Cornish Rex','Savannah','Egyptian Mau','Turkish Angora','Manx',
  'Himalayan','Ragamuffin','Chartreux','Balinese','Mixed Breed Cat'
];

const HORSE_BREEDS = [
  'Thoroughbred','Quarter Horse','Arabian','Warmblood','Paint Horse',
  'Appaloosa','Morgan','Friesian','Clydesdale','Mustang',
  'Tennessee Walking Horse','Hanoverian','Andalusian','Standardbred','Draft Cross'
];

const EXOTIC_SPECIES_BREEDS = {
  bird: ['African Grey Parrot','Cockatiel','Budgerigar','Macaw','Cockatoo','Conure','Lovebird','Canary'],
  rabbit: ['Holland Lop','Mini Rex','Netherland Dwarf','Flemish Giant','Lionhead','Rex','Dutch'],
  reptile: ['Bearded Dragon','Leopard Gecko','Ball Python','Corn Snake','Blue-tongued Skink','Chameleon'],
  small_animal: ['Guinea Pig','Hamster','Ferret','Chinchilla','Hedgehog','Sugar Glider','Rat'],
  other: ['Potbelly Pig','Goat','Alpaca','Miniature Donkey']
};

const FIRST_NAMES = [
  'James','Mary','Robert','Patricia','John','Jennifer','Michael','Linda','David','Elizabeth',
  'William','Barbara','Richard','Susan','Joseph','Jessica','Thomas','Sarah','Charles','Karen',
  'Christopher','Lisa','Daniel','Nancy','Matthew','Betty','Anthony','Margaret','Mark','Sandra',
  'Donald','Ashley','Steven','Kimberly','Paul','Emily','Andrew','Donna','Joshua','Michelle',
  'Kenneth','Carol','Kevin','Amanda','Brian','Dorothy','George','Melissa','Timothy','Deborah',
  'Ronald','Stephanie','Edward','Rebecca','Jason','Sharon','Jeffrey','Laura','Ryan','Cynthia',
  'Jacob','Kathleen','Gary','Amy','Nicholas','Angela','Eric','Shirley','Jonathan','Anna',
  'Stephen','Brenda','Larry','Pamela','Justin','Emma','Scott','Nicole','Brandon','Helen',
  'Benjamin','Samantha','Samuel','Katherine','Raymond','Christine','Gregory','Debra','Frank','Rachel',
  'Alexander','Carolyn','Patrick','Janet','Jack','Catherine','Dennis','Maria','Jerry','Heather',
  'Tyler','Diane','Aaron','Ruth','Jose','Julie','Adam','Olivia','Nathan','Joyce',
  'Henry','Virginia','Douglas','Victoria','Zachary','Kelly','Peter','Lauren','Kyle','Christina',
  'Aiden','Joan','Ethan','Evelyn','Jeremy','Judith','Walter','Megan','Christian','Andrea',
  'Keith','Cheryl','Roger','Hannah','Terry','Jacqueline','Harry','Martha','Ralph','Gloria',
  'Sean','Teresa','Jesse','Ann','Austin','Sara','Arthur','Madison','Lawrence','Frances',
  'Dylan','Kathryn','Bryan','Janice','Joe','Jean','Albert','Abigail','Willie','Alice',
  'Gabriel','Judy','Logan','Sophia','Alan','Grace','Juan','Denise','Wayne','Amber',
  'Elijah','Doris','Randy','Marilyn','Roy','Danielle','Vincent','Beverly','Philip','Isabella',
  'Eugene','Theresa','Russell','Diana','Bobby','Natalie','Mason','Brittany','Carl','Charlotte',
  'Noah','Marie','Liam','Kayla','Oscar','Alexis','Adrian','Lori'
];

const LAST_NAMES = [
  'Smith','Johnson','Williams','Brown','Jones','Garcia','Miller','Davis','Rodriguez','Martinez',
  'Hernandez','Lopez','Gonzalez','Wilson','Anderson','Thomas','Taylor','Moore','Jackson','Martin',
  'Lee','Perez','Thompson','White','Harris','Sanchez','Clark','Ramirez','Lewis','Robinson',
  'Walker','Young','Allen','King','Wright','Scott','Torres','Nguyen','Hill','Flores',
  'Green','Adams','Nelson','Baker','Hall','Rivera','Campbell','Mitchell','Carter','Roberts',
  'Gomez','Phillips','Evans','Turner','Diaz','Parker','Cruz','Edwards','Collins','Reyes',
  'Stewart','Morris','Morales','Murphy','Cook','Rogers','Gutierrez','Ortiz','Morgan','Cooper',
  'Peterson','Bailey','Reed','Kelly','Howard','Ramos','Kim','Cox','Ward','Richardson',
  'Watson','Brooks','Chavez','Wood','James','Bennett','Gray','Mendoza','Ruiz','Hughes',
  'Price','Alvarez','Castillo','Sanders','Patel','Myers','Long','Ross','Foster','Jimenez'
];

const PET_NAMES_DOG = [
  'Buddy','Max','Charlie','Cooper','Rocky','Bear','Duke','Tucker','Jack','Bentley',
  'Milo','Leo','Zeus','Winston','Ollie','Finn','Murphy','Beau','Toby','Louie',
  'Teddy','Harley','Scout','Gus','Hank','Moose','Apollo','Diesel','Rex','Ace',
  'Luna','Bella','Daisy','Lucy','Sadie','Molly','Bailey','Maggie','Stella','Chloe',
  'Penny','Nala','Zoey','Lily','Lola','Roxy','Sophie','Rosie','Gracie','Willow'
];

const PET_NAMES_CAT = [
  'Oliver','Leo','Milo','Charlie','Simba','Max','Loki','Oscar','Jasper','Buddy',
  'Luna','Bella','Lily','Chloe','Kitty','Callie','Nala','Zoe','Cleo','Daisy',
  'Willow','Pepper','Sophie','Stella','Lucy','Gracie','Misty','Shadow','Smokey','Tiger',
  'Whiskers','Felix','Mittens','Oreo','Ginger','Salem','Boots','Biscuit','Pumpkin','Mochi'
];

const PET_NAMES_HORSE = [
  'Thunder','Spirit','Storm','Blaze','Shadow','Midnight','Apollo','Duke','Star','Ranger',
  'Fancy','Bella','Duchess','Lady','Grace','Daisy','Rosie','Willow','Ginger','Honey'
];

const PET_NAMES_EXOTIC = [
  'Coco','Kiwi','Mango','Sunny','Rio','Pip','Pepper','Nibbles','Biscuit','Peanut',
  'Snowball','Cotton','Patches','Marble','Ziggy','Spike','Rex','Noodle','Bean','Taco'
];

const DIAGNOSES = [
  'Skin infection / dermatitis','Ear infection','Gastrointestinal upset','Cruciate ligament tear',
  'Dental disease','Urinary tract infection','Allergic reaction','Foreign body ingestion',
  'Fracture','Soft tissue injury','Eye infection / conjunctivitis','Arthritis',
  'Cancer / neoplasia','Diabetes mellitus','Thyroid disease','Kidney disease',
  'Heart disease','Respiratory infection','Pancreatitis','Seizure disorder',
  'Hip dysplasia','Luxating patella','Intervertebral disc disease','Periodontal disease',
  'Abscess','Lacerations','Vomiting / diarrhea','Colic (equine)',
  'Lameness (equine)','Laminitis (equine)','Upper respiratory infection',
  'Feline lower urinary tract disease','Inflammatory bowel disease','Liver disease',
  'Cushing\'s disease','Addison\'s disease','Immune-mediated disease','Pyometra',
  'Gastric dilatation-volvulus','Corneal ulcer','Glaucoma','Cataracts',
  'Behavioral disorder','Anxiety disorder','Chronic pain','Wound care',
  'Post-surgical complications','Vaccine reaction','Parasite infection','Tick-borne illness'
];

const DENIAL_REASONS = [
  'Pre-existing condition','Waiting period not met','Cosmetic procedure',
  'Breed-specific exclusion','Annual limit exhausted','Sublimit exceeded',
  'Not a covered condition','Policy lapsed at time of service','Missing documentation',
  'Duplicate claim','Service date outside policy period','Excluded provider',
  'Experimental treatment','Preventive/routine care (no wellness)','Deductible not met',
  'Claim filed after deadline'
];

const DENIAL_CODES = [
  'EXC-001','EXC-002','EXC-003','EXC-004',
  'LIM-001','LIM-002','LIM-003',
  'MED-001','MED-002','MED-003','MED-004',
  'ADM-001','ADM-002','ADM-003','ADM-004'
];

const PAYMENT_METHODS = ['ach', 'check', 'wire', 'zelle', 'venmo', 'direct_deposit'];

// ── Helpers ────────────────────────────────────────────────────────────────
function progress(label, current, total) {
  if (current % Math.max(1, Math.floor(total / 20)) === 0 || current === total) {
    const pct = Math.round((current / total) * 100);
    process.stdout.write(`\r  ${label}: ${current.toLocaleString()}/${total.toLocaleString()} (${pct}%)`);
    if (current === total) process.stdout.write('\n');
  }
}

// ── Main generator ─────────────────────────────────────────────────────────
async function main() {
  seed(42);
  console.log('=== Pet Insurance Analytics Dataset Generator ===\n');
  console.log(`Connecting to: ${DB_URL.replace(/:[^:@]+@/, ':***@')}`);

  const client = new Client({ connectionString: DB_URL });
  await client.connect();
  console.log('Connected.\n');

  // ── Step 0: Apply schema ──────────────────────────────────────────────
  console.log('Step 0: Applying analytics schema...');
  
  // Drop existing analytics objects for idempotency
  await client.query(`
    DROP VIEW IF EXISTS public.v_claim_lifecycle CASCADE;
    DROP VIEW IF EXISTS public.v_active_policies CASCADE;
    DROP TABLE IF EXISTS public.claim_payments CASCADE;
    DROP TABLE IF EXISTS public.claim_events CASCADE;
    DROP TABLE IF EXISTS public.endorsements CASCADE;
    DROP TABLE IF EXISTS public.policies CASCADE;
    DROP TABLE IF EXISTS public.policy_quotes CASCADE;
    DROP TABLE IF EXISTS public.coverages CASCADE;
    DROP TABLE IF EXISTS public.products CASCADE;
    DROP TABLE IF EXISTS public.providers CASCADE;
    DROP TABLE IF EXISTS public.territories CASCADE;
    DROP TYPE IF EXISTS public.species_type CASCADE;
    DROP TYPE IF EXISTS public.policy_status CASCADE;
    DROP TYPE IF EXISTS public.endorsement_type CASCADE;
    DROP TYPE IF EXISTS public.claim_event_type CASCADE;
    DROP TYPE IF EXISTS public.payment_method_type CASCADE;
    DROP TYPE IF EXISTS public.coverage_type CASCADE;
    DROP TYPE IF EXISTS public.provider_type CASCADE;
  `);

  // Add is_admin column to profiles if not exists
  await client.query(`
    ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
  `);

  // Read and execute migration SQL
  const fs = await import('fs');
  const path = await import('path');
  const migrationPath = path.join(process.cwd(), 'migrations', '001-insurance-core-schema.sql');
  const migrationSQL = fs.readFileSync(migrationPath, 'utf8');
  await client.query(migrationSQL);
  console.log('  Schema applied successfully.\n');

  // Add admin RLS bypass policies
  console.log('  Adding admin RLS bypass policies...');
  const adminPolicyTables = [
    'territories', 'products', 'coverages', 'providers',
    'policy_quotes', 'policies', 'endorsements', 'claim_events', 'claim_payments'
  ];
  for (const tbl of adminPolicyTables) {
    await client.query(`
      DROP POLICY IF EXISTS "${tbl}_admin_all" ON public.${tbl};
      CREATE POLICY "${tbl}_admin_all" ON public.${tbl}
        FOR ALL TO authenticated
        USING (
          EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true)
        )
        WITH CHECK (
          EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true)
        );
    `);
  }
  // Also add admin bypass for existing tables
  for (const tbl of ['profiles', 'pets', 'claims']) {
    await client.query(`
      DROP POLICY IF EXISTS "${tbl}_admin_select" ON public.${tbl};
      CREATE POLICY "${tbl}_admin_select" ON public.${tbl}
        FOR SELECT TO authenticated
        USING (
          EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND is_admin = true)
        );
    `);
  }
  console.log('  Admin policies added.\n');

  // ── Step 1: Territories ───────────────────────────────────────────────
  console.log('Step 1: Inserting territories (8 rows)...');
  const territoryIds = {};
  for (const t of TERRITORIES) {
    const id = uuid();
    await client.query(
      `INSERT INTO public.territories (id, country, state_province, rating_region, currency, tax_rules)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (country, state_province) DO UPDATE SET rating_region = EXCLUDED.rating_region RETURNING id`,
      [id, t.country, t.state, t.region, t.currency, JSON.stringify(t.tax)]
    );
    territoryIds[t.code] = id;
  }
  console.log('  Done.\n');

  // ── Step 2: Products ──────────────────────────────────────────────────
  console.log('Step 2: Inserting products (16 rows)...');
  const productRows = [];
  for (const p of PRODUCT_DEFS) {
    // Pick first matching territory for this product
    const terrCode = p.terrs[0];
    const terrId = territoryIds[terrCode];
    const id = uuid();
    const speciesArr = `{${p.species.join(',')}}`;
    await client.query(
      `INSERT INTO public.products (id, territory_id, name, species_eligibility, underwriter, description, is_active, effective_date)
       VALUES ($1, $2, $3, $4::species_type[], $5, $6, true, '2022-01-01')`,
      [id, terrId, p.name, speciesArr, p.uw, `${p.uw} ${p.name} plan`]
    );
    productRows.push({ id, ...p, territoryId: terrId });
  }
  console.log('  Done.\n');

  // ── Step 3: Coverages ─────────────────────────────────────────────────
  console.log('Step 3: Inserting coverages (~43 rows)...');
  const coverageRows = [];
  let coverageCount = 0;
  for (const prod of productRows) {
    // Determine coverage types based on product name
    let covTypes = ['accident_illness'];
    if (prod.name.toLowerCase().includes('wellness')) covTypes.push('wellness');
    if (prod.name.toLowerCase().includes('accident only') || prod.name.toLowerCase().includes('accident & illness')) {
      // keep default
    }
    // Add some standard coverages
    covTypes.push('dental', 'prescription');
    if (prod.species.includes('dog') || prod.species.includes('cat')) {
      covTypes.push('behavioral', 'alternative_therapy');
    }
    if (prod.species.includes('horse')) {
      covTypes = ['accident_illness', 'mortality', 'loss_of_use', 'surgical_only'];
    }
    if (prod.name.includes('Exotic')) {
      covTypes = ['accident_illness', 'wellness', 'surgical_only'];
    }
    // Deduplicate
    covTypes = [...new Set(covTypes)];
    for (let i = 0; i < covTypes.length; i++) {
      const ct = covTypes[i];
      const id = uuid();
      const limit = ct === 'wellness' ? 500 : ct === 'dental' ? 1000 : ct === 'alternative_therapy' ? 750 : ct === 'mortality' ? 50000 : null;
      await client.query(
        `INSERT INTO public.coverages (id, product_id, coverage_type, label, annual_limit, waiting_period_days, reimbursement_pcts, deductible_options, sort_order)
         VALUES ($1, $2, $3::coverage_type, $4, $5, $6, $7, $8, $9)`,
        [id, prod.id, ct, `${ct.replace(/_/g, ' ')} coverage`, limit, ct === 'accident_illness' ? 14 : ct === 'wellness' ? 0 : 14,
         '{70,80,90}', '{250,500,1000}', i]
      );
      coverageRows.push({ id, productId: prod.id, type: ct });
      coverageCount++;
    }
  }
  console.log(`  Inserted ${coverageCount} coverages.\n`);

  // ── Step 4: Profiles ──────────────────────────────────────────────────
  const PROFILE_COUNT = 50000;
  console.log(`Step 4: Generating profiles (${PROFILE_COUNT.toLocaleString()} rows)...`);
  
  const profileIds = [];
  const profileTerritories = []; // track which territory each profile belongs to
  const batchSize = 2000;
  
  for (let batch = 0; batch < PROFILE_COUNT; batch += batchSize) {
    const end = Math.min(batch + batchSize, PROFILE_COUNT);
    const values = [];
    const params = [];
    let paramIdx = 1;
    
    for (let i = batch; i < end; i++) {
      const id = uuid();
      const firstName = pick(FIRST_NAMES);
      const lastName = pick(LAST_NAMES);
      const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@example.com`;
      const terrIdx = pickWeighted(
        Array.from({ length: TERRITORIES.length }, (_, k) => k),
        TERRITORY_WEIGHTS
      );
      
      profileIds.push(id);
      profileTerritories.push(TERRITORIES[terrIdx].code);
      
      values.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3})`);
      params.push(id, email, `${firstName} ${lastName}`, false);
      paramIdx += 4;
    }
    
    // Use service role to insert directly (bypasses RLS)
    await client.query(
      `INSERT INTO public.profiles (id, email, full_name, is_admin) VALUES ${values.join(',')} ON CONFLICT (id) DO NOTHING`,
      params
    );
    progress('Profiles', Math.min(end, PROFILE_COUNT), PROFILE_COUNT);
  }
  console.log('');

  // ── Step 5: Pets ──────────────────────────────────────────────────────
  const PET_COUNT = 80000;
  console.log(`Step 5: Generating pets (${PET_COUNT.toLocaleString()} rows)...`);
  
  const petRows = [];
  const speciesWeights = [52, 35, 6, 7]; // dog, cat, horse, exotic
  const speciesChoices = ['dog', 'cat', 'horse', 'exotic'];
  
  for (let batch = 0; batch < PET_COUNT; batch += batchSize) {
    const end = Math.min(batch + batchSize, PET_COUNT);
    const values = [];
    const params = [];
    let paramIdx = 1;
    
    for (let i = batch; i < end; i++) {
      const id = uuid();
      const ownerIdx = randInt(0, profileIds.length - 1);
      const userId = profileIds[ownerIdx];
      
      const speciesGroup = pickWeighted(speciesChoices, speciesWeights);
      let species, breed, petName;
      
      if (speciesGroup === 'dog') {
        species = 'dog';
        breed = pick(DOG_BREEDS);
        petName = pick(PET_NAMES_DOG);
      } else if (speciesGroup === 'cat') {
        species = 'cat';
        breed = pick(CAT_BREEDS);
        petName = pick(PET_NAMES_CAT);
      } else if (speciesGroup === 'horse') {
        species = 'horse';
        breed = pick(HORSE_BREEDS);
        petName = pick(PET_NAMES_HORSE);
      } else {
        const exSpecies = pick(['bird', 'rabbit', 'reptile', 'small_animal', 'other']);
        species = exSpecies;
        breed = pick(EXOTIC_SPECIES_BREEDS[exSpecies] || ['Mixed']);
        petName = pick(PET_NAMES_EXOTIC);
      }
      
      const ageYears = species === 'horse' ? randInt(1, 20) : randInt(0, 15);
      const insurer = pick(UNDERWRITERS);
      
      petRows.push({ id, userId, species, breed, ageYears, ownerTerr: profileTerritories[ownerIdx] });
      
      values.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3}, $${paramIdx+4})`);
      params.push(id, userId, petName, species, insurer);
      paramIdx += 5;
    }
    
    await client.query(
      `INSERT INTO public.pets (id, user_id, name, species, insurance_company) VALUES ${values.join(',')} ON CONFLICT (id) DO NOTHING`,
      params
    );
    progress('Pets', Math.min(end, PET_COUNT), PET_COUNT);
  }
  console.log('');

  // ── Step 6: Policies ──────────────────────────────────────────────────
  const POLICY_COUNT = 60000;
  console.log(`Step 6: Generating policies (${POLICY_COUNT.toLocaleString()} rows)...`);
  
  const policyRows = [];
  const policyStatuses = ['active', 'active', 'active', 'active', 'active', 'active', 'active', 'active', 'active',
                          'lapsed', 'lapsed', 'lapsed', 'lapsed',
                          'cancelled', 'cancelled', 'cancelled',
                          'expired', 'expired', 'expired', 'expired'];
  
  // Pick pets that get policies (75% of pets)
  const insuredPetIndices = shuffle(Array.from({ length: petRows.length }, (_, i) => i))
    .slice(0, POLICY_COUNT);
  
  for (let batch = 0; batch < POLICY_COUNT; batch += batchSize) {
    const end = Math.min(batch + batchSize, POLICY_COUNT);
    const values = [];
    const params = [];
    let paramIdx = 1;
    
    for (let i = batch; i < end; i++) {
      const petIdx = insuredPetIndices[i];
      const pet = petRows[petIdx];
      const id = uuid();
      
      // Find a suitable product for this pet's species and territory
      let eligibleProducts = productRows.filter(p => 
        p.species.includes(pet.species) || 
        (pet.species === 'bird' && p.species.includes('bird')) ||
        (pet.species === 'rabbit' && p.species.includes('rabbit')) ||
        (pet.species === 'reptile' && p.species.includes('reptile')) ||
        (pet.species === 'small_animal' && p.species.includes('small_animal')) ||
        (pet.species === 'other' && p.species.includes('other'))
      );
      if (eligibleProducts.length === 0) eligibleProducts = [productRows[0]];
      const product = pick(eligibleProducts);
      
      // Find territory for owner
      const terrCode = pet.ownerTerr;
      const terrId = territoryIds[terrCode] || territoryIds['US-CA'];
      
      const status = pick(policyStatuses);
      const effDate = randomDate(new Date('2022-01-01'), new Date('2025-06-01'));
      const expDate = addDays(effDate, 365);
      const premium = species_premium(pet.species, pet.ageYears);
      const deductible = pick([250, 500, 750, 1000]);
      const coInsurance = pick([70, 80, 90]);
      const limit = pet.species === 'horse' ? pick([25000, 50000, 100000]) : pick([5000, 10000, 15000, null]);
      const policyNum = `POL-${String(i + 1).padStart(6, '0')}`;
      
      const cancelDate = (status === 'cancelled') ? fmtDate(addDays(effDate, randInt(30, 300))) : null;
      
      policyRows.push({ id, petId: pet.id, userId: pet.userId, productId: product.id, terrId, status, premium, deductible, coInsurance, effDate, species: pet.species });
      
      values.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3}, $${paramIdx+4}, $${paramIdx+5}, $${paramIdx+6}, $${paramIdx+7}, $${paramIdx+8}, $${paramIdx+9}, $${paramIdx+10}, $${paramIdx+11}, $${paramIdx+12})`);
      params.push(
        id, pet.userId, pet.id, product.id, terrId,
        policyNum, status, fmtDate(effDate), fmtDate(expDate),
        premium, deductible, coInsurance, limit
      );
      if (cancelDate) {
        // We'll handle cancel_date separately
      }
      paramIdx += 13;
    }
    
    await client.query(
      `INSERT INTO public.policies (id, user_id, pet_id, product_id, territory_id, policy_number, status, effective_date, expiry_date, annual_premium, deductible, co_insurance, annual_limit)
       VALUES ${values.join(',')}
       ON CONFLICT (policy_number) DO NOTHING`,
      params
    );
    progress('Policies', Math.min(end, POLICY_COUNT), POLICY_COUNT);
  }
  console.log('');

  // ── Step 7: Claims ────────────────────────────────────────────────────
  const CLAIM_COUNT = 100000;
  console.log(`Step 7: Generating claims (${CLAIM_COUNT.toLocaleString()} rows)...`);
  
  const claimRows = [];
  // Claim outcome distribution: 58% approved, 10% partial, 20% denied, 12% in-flight
  const outcomeWeights = [58, 10, 20, 12];
  const outcomes = ['approved', 'partially_approved', 'denied', 'in_flight'];
  
  for (let batch = 0; batch < CLAIM_COUNT; batch += batchSize) {
    const end = Math.min(batch + batchSize, CLAIM_COUNT);
    const values = [];
    const params = [];
    let paramIdx = 1;
    
    for (let i = batch; i < end; i++) {
      const id = uuid();
      // Pick a policy
      const policy = policyRows[randInt(0, policyRows.length - 1)];
      const serviceDate = randomDate(new Date('2022-01-01'), new Date('2026-02-28'));
      const diagnosis = pick(DIAGNOSES);
      const outcome = pickWeighted(outcomes, outcomeWeights);
      
      // Amount varies by species
      let amount;
      if (policy.species === 'horse') {
        amount = randInt(500, 15000);
      } else if (policy.species === 'dog') {
        amount = randInt(75, 5000);
      } else if (policy.species === 'cat') {
        amount = randInt(50, 3500);
      } else {
        amount = randInt(30, 2000);
      }
      
      const filingStatus = outcome === 'in_flight' ? pick(['not_filed', 'filed']) :
                           outcome === 'approved' ? 'approved' :
                           outcome === 'partially_approved' ? 'approved' : 'denied';
      
      claimRows.push({ id, userId: policy.userId, petId: policy.petId, policyId: policy.id, 
                        terrId: policy.terrId, serviceDate, amount, outcome, diagnosis, filingStatus });
      
      values.push(`($${paramIdx}, $${paramIdx+1}, $${paramIdx+2}, $${paramIdx+3}, $${paramIdx+4}, $${paramIdx+5}, $${paramIdx+6}, $${paramIdx+7})`);
      params.push(id, policy.userId, policy.petId, fmtDate(serviceDate), diagnosis, amount, filingStatus, `CLN-${randInt(1000,9999)}`);
      paramIdx += 8;
    }
    
    await client.query(
      `INSERT INTO public.claims (id, user_id, pet_id, service_date, diagnosis, total_amount, filing_status, clinic_name)
       VALUES ${values.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      params
    );
    progress('Claims', Math.min(end, CLAIM_COUNT), CLAIM_COUNT);
  }
  console.log('');

  // ── Step 8: Claim Events ──────────────────────────────────────────────
  console.log(`Step 8: Generating claim events (~600,000 rows)...`);
  
  let eventCount = 0;
  const eventBatchSize = 1000;
  let eventValues = [];
  let eventParams = [];
  let epIdx = 1;
  
  async function flushEvents() {
    if (eventValues.length === 0) return;
    await client.query(
      `INSERT INTO public.claim_events (id, claim_id, policy_id, user_id, event_type, occurred_at, submitted_amount, approved_amount, denial_reason, denial_codes, notes, actor)
       VALUES ${eventValues.join(',')} ON CONFLICT (id) DO NOTHING`,
      eventParams
    );
    eventValues = [];
    eventParams = [];
    epIdx = 1;
  }
  
  for (let i = 0; i < claimRows.length; i++) {
    const claim = claimRows[i];
    const baseDate = claim.serviceDate;
    
    // Every claim gets FNOL
    const events = [];
    events.push({ type: 'fnol', daysAfter: 0 });
    events.push({ type: 'acknowledged', daysAfter: randInt(1, 3) });
    
    if (rand() < 0.3) {
      events.push({ type: 'docs_requested', daysAfter: randInt(3, 7) });
      events.push({ type: 'docs_received', daysAfter: randInt(7, 14) });
    }
    
    events.push({ type: 'under_review', daysAfter: randInt(5, 20) });
    
    if (claim.outcome === 'approved') {
      events.push({ type: 'approved', daysAfter: randInt(14, 45) });
      events.push({ type: 'payment_issued', daysAfter: randInt(20, 60) });
      if (rand() < 0.8) events.push({ type: 'closed', daysAfter: randInt(30, 90) });
    } else if (claim.outcome === 'partially_approved') {
      events.push({ type: 'partially_approved', daysAfter: randInt(14, 45) });
      events.push({ type: 'payment_issued', daysAfter: randInt(20, 60) });
      if (rand() < 0.7) events.push({ type: 'closed', daysAfter: randInt(30, 90) });
    } else if (claim.outcome === 'denied') {
      events.push({ type: 'denied', daysAfter: randInt(10, 30) });
      if (rand() < 0.1) {
        events.push({ type: 'reopened', daysAfter: randInt(30, 60) });
        events.push({ type: 'denied', daysAfter: randInt(40, 80) });
      }
      if (rand() < 0.6) events.push({ type: 'closed', daysAfter: randInt(20, 60) });
    } else {
      // in-flight: stop at under_review or earlier
    }
    
    for (const evt of events) {
      const evtId = uuid();
      const occurredAt = addDays(baseDate, evt.daysAfter);
      const denialReason = (evt.type === 'denied' || evt.type === 'partially_approved') ? pick(DENIAL_REASONS) : null;
      const denialCodes = denialReason ? `{${pick(DENIAL_CODES)}}` : '{}';
      const approvedAmt = (evt.type === 'approved' || evt.type === 'payment_issued') ? Math.round(claim.amount * (rand() * 0.3 + 0.6)) : 
                          (evt.type === 'partially_approved') ? Math.round(claim.amount * (rand() * 0.3 + 0.3)) : null;
      
      eventValues.push(`($${epIdx}, $${epIdx+1}, $${epIdx+2}, $${epIdx+3}, $${epIdx+4}::claim_event_type, $${epIdx+5}, $${epIdx+6}, $${epIdx+7}, $${epIdx+8}, $${epIdx+9}::text[], $${epIdx+10}, $${epIdx+11})`);
      eventParams.push(evtId, claim.id, claim.policyId, claim.userId, evt.type, occurredAt.toISOString(), claim.amount, approvedAmt, denialReason, denialCodes, `${evt.type} event`, pick(['system','adjuster-1','adjuster-2','adjuster-3']));
      epIdx += 12;
      eventCount++;
      
      if (eventValues.length >= eventBatchSize) {
        await flushEvents();
      }
    }
    
    if (i % 5000 === 0 || i === claimRows.length - 1) {
      progress('Claim Events', eventCount, claimRows.length * 6);
    }
  }
  await flushEvents();
  console.log(`  Total claim events: ${eventCount.toLocaleString()}\n`);

  // ── Step 9: Claim Payments ────────────────────────────────────────────
  console.log('Step 9: Generating claim payments (~43,500 rows)...');
  
  let paymentCount = 0;
  let payValues = [];
  let payParams = [];
  let ppIdx = 1;
  
  async function flushPayments() {
    if (payValues.length === 0) return;
    await client.query(
      `INSERT INTO public.claim_payments (id, claim_id, policy_id, user_id, payee_name, amount, currency, payment_method, payment_status, issued_date, cleared_date, reference_number)
       VALUES ${payValues.join(',')} ON CONFLICT (id) DO NOTHING`,
      payParams
    );
    payValues = [];
    payParams = [];
    ppIdx = 1;
  }
  
  for (let i = 0; i < claimRows.length; i++) {
    const claim = claimRows[i];
    if (claim.outcome !== 'approved' && claim.outcome !== 'partially_approved') continue;
    if (rand() > 0.64) continue; // ~64% of approved claims get payments -> ~43.5% of total
    
    const approvedAmt = claim.outcome === 'approved' 
      ? Math.round(claim.amount * (rand() * 0.3 + 0.6))
      : Math.round(claim.amount * (rand() * 0.3 + 0.3));
    
    const terrCode = Object.entries(territoryIds).find(([k, v]) => v === claim.terrId)?.[0] || 'US-CA';
    const currency = TERRITORIES.find(t => t.code === terrCode)?.currency || 'USD';
    
    // Some large claims get multiple payments
    const numPayments = approvedAmt > 3000 ? randInt(2, 3) : 1;
    let remaining = approvedAmt;
    
    for (let p = 0; p < numPayments; p++) {
      const payId = uuid();
      const payAmt = p < numPayments - 1 ? Math.round(remaining * (rand() * 0.3 + 0.3)) : remaining;
      remaining -= payAmt;
      if (payAmt <= 0) continue;
      
      const issuedDate = addDays(claim.serviceDate, randInt(20, 90));
      const clearedDate = addDays(issuedDate, randInt(3, 14));
      const method = pick(PAYMENT_METHODS);
      const refNum = `PAY-${String(paymentCount + 1).padStart(7, '0')}`;
      
      payValues.push(`($${ppIdx}, $${ppIdx+1}, $${ppIdx+2}, $${ppIdx+3}, $${ppIdx+4}, $${ppIdx+5}, $${ppIdx+6}, $${ppIdx+7}::payment_method_type, $${ppIdx+8}, $${ppIdx+9}, $${ppIdx+10}, $${ppIdx+11})`);
      payParams.push(payId, claim.id, claim.policyId, claim.userId, 'Insured', payAmt, currency, method, 'completed', fmtDate(issuedDate), fmtDate(clearedDate), refNum);
      ppIdx += 12;
      paymentCount++;
      
      if (payValues.length >= eventBatchSize) {
        await flushPayments();
      }
    }
    
    if (i % 10000 === 0) {
      progress('Payments', paymentCount, 43500);
    }
  }
  await flushPayments();
  console.log(`  Total payments: ${paymentCount.toLocaleString()}\n`);

  // ── Step 10: Demo user data ───────────────────────────────────────────
  console.log('Step 10: Seeding demo user data...');
  const DEMO_USER_ID = 'b0cf6b08-51da-46c3-b364-359b8f6f5c24';
  
  // Ensure demo profile exists with admin
  await client.query(`
    INSERT INTO public.profiles (id, email, full_name, is_admin)
    VALUES ($1, 'demo@petclaimhelper.com', 'Demo User', false)
    ON CONFLICT (id) DO UPDATE SET email = 'demo@petclaimhelper.com'
  `, [DEMO_USER_ID]);
  
  // Create 3 demo pets
  const demoPets = [
    { name: 'Buddy', species: 'dog', insurer: 'Healthy Paws' },
    { name: 'Whiskers', species: 'cat', insurer: 'Trupanion' },
    { name: 'Thunder', species: 'horse', insurer: 'Markel' },
  ];
  const demoPetIds = [];
  for (const dp of demoPets) {
    const petId = uuid();
    demoPetIds.push(petId);
    await client.query(
      `INSERT INTO public.pets (id, user_id, name, species, insurance_company)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING`,
      [petId, DEMO_USER_ID, dp.name, dp.species, dp.insurer]
    );
  }
  
  // Create 7 demo claims
  const demoClaims = [
    { pet: 0, diagnosis: 'Annual checkup and vaccines', amount: 350, status: 'approved', date: '2026-01-15' },
    { pet: 0, diagnosis: 'Skin infection / dermatitis', amount: 890, status: 'filed', date: '2026-02-10' },
    { pet: 0, diagnosis: 'Dental cleaning', amount: 1200, status: 'not_filed', date: '2026-02-28' },
    { pet: 1, diagnosis: 'Urinary tract infection', amount: 450, status: 'approved', date: '2026-01-20' },
    { pet: 1, diagnosis: 'Eye infection / conjunctivitis', amount: 275, status: 'filed', date: '2026-02-05' },
    { pet: 2, diagnosis: 'Lameness evaluation', amount: 2500, status: 'not_filed', date: '2026-02-15' },
    { pet: 2, diagnosis: 'Colic emergency', amount: 4800, status: 'approved', date: '2025-12-20' },
  ];
  for (const dc of demoClaims) {
    await client.query(
      `INSERT INTO public.claims (id, user_id, pet_id, service_date, diagnosis, total_amount, filing_status, clinic_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [uuid(), DEMO_USER_ID, demoPetIds[dc.pet], dc.date, dc.diagnosis, dc.amount, dc.status, 'Demo Vet Clinic']
    );
  }
  console.log('  Demo user data seeded.\n');

  // ── Step 11: Create admin user ────────────────────────────────────────
  console.log('Step 11: Setting up admin account...');
  // We need to create the admin user via Supabase auth API
  // For local dev with Supabase CLI, we insert directly
  const ADMIN_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
  
  // Create admin profile
  await client.query(`
    INSERT INTO public.profiles (id, email, full_name, is_admin)
    VALUES ($1, 'admin@petclaimhelper.com', 'Admin User', true)
    ON CONFLICT (id) DO UPDATE SET is_admin = true, email = 'admin@petclaimhelper.com'
  `, [ADMIN_ID]);
  console.log('  Admin profile created (is_admin=true).\n');

  // ── Summary ───────────────────────────────────────────────────────────
  console.log('=== Generation Complete ===\n');
  
  const counts = await client.query(`
    SELECT 
      (SELECT count(*) FROM public.territories) as territories,
      (SELECT count(*) FROM public.products) as products,
      (SELECT count(*) FROM public.coverages) as coverages,
      (SELECT count(*) FROM public.profiles) as profiles,
      (SELECT count(*) FROM public.pets) as pets,
      (SELECT count(*) FROM public.policies) as policies,
      (SELECT count(*) FROM public.claims) as claims,
      (SELECT count(*) FROM public.claim_events) as claim_events,
      (SELECT count(*) FROM public.claim_payments) as claim_payments
  `);
  
  const c = counts.rows[0];
  console.log('Table                  Rows');
  console.log('─────────────────────────────');
  console.log(`territories            ${Number(c.territories).toLocaleString()}`);
  console.log(`products               ${Number(c.products).toLocaleString()}`);
  console.log(`coverages              ${Number(c.coverages).toLocaleString()}`);
  console.log(`profiles               ${Number(c.profiles).toLocaleString()}`);
  console.log(`pets                   ${Number(c.pets).toLocaleString()}`);
  console.log(`policies               ${Number(c.policies).toLocaleString()}`);
  console.log(`claims                 ${Number(c.claims).toLocaleString()}`);
  console.log(`claim_events           ${Number(c.claim_events).toLocaleString()}`);
  console.log(`claim_payments         ${Number(c.claim_payments).toLocaleString()}`);
  
  const total = Object.values(c).reduce((a, b) => Number(a) + Number(b), 0);
  console.log(`─────────────────────────────`);
  console.log(`TOTAL                  ${total.toLocaleString()}\n`);

  await client.end();
  console.log('Done! Database connection closed.');
}

function species_premium(species, age) {
  const base = species === 'horse' ? randInt(1500, 6000) :
               species === 'dog' ? randInt(200, 800) :
               species === 'cat' ? randInt(150, 500) :
               randInt(80, 300);
  // Age factor
  const ageFactor = 1 + (age / 20) * 0.5;
  return Math.round(base * ageFactor * 100) / 100;
}

main().catch(err => {
  console.error('FATAL:', err);
  process.exit(1);
});
