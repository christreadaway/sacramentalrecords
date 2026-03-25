import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import db from './index.js';

// Seed the database with sample data for demo purposes

console.log('Seeding database...');

const now = new Date().toISOString();

// Create our parish
const ourParishId = uuidv4();
db.prepare(`
  INSERT OR REPLACE INTO parishes (id, name, diocese, address, city, state, zip_code, phone, email, domain, is_on_platform, created_at, updated_at)
  VALUES (?, 'St. Michael the Archangel Catholic Church', 'Diocese of Austin', '1500 University Ave', 'Austin', 'TX', '78701', '(512) 555-0100', 'office@stmichael-austin.org', 'stmichael-austin.org', 1, ?, ?)
`).run(ourParishId, now, now);

// Create some other parishes (for cross-parish notifications)
const parish2Id = uuidv4();
const parish3Id = uuidv4();

db.prepare(`
  INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, is_on_platform, created_at, updated_at)
  VALUES (?, 'St. Mary Cathedral', 'Diocese of Austin', '203 E 10th St', 'Austin', 'TX', '78701', '(512) 555-0200', 0, ?, ?)
`).run(parish2Id, now, now);

db.prepare(`
  INSERT INTO parishes (id, name, diocese, address, city, state, zip_code, phone, is_on_platform, created_at, updated_at)
  VALUES (?, 'Holy Cross Catholic Church', 'Diocese of Dallas', '4950 Bonnie View Rd', 'Dallas', 'TX', '75241', '(214) 555-0300', 0, ?, ?)
`).run(parish3Id, now, now);

// Create sample persons
const persons = [
  {
    id: uuidv4(),
    firstName: 'Maria',
    middleName: 'Elena',
    lastName: 'Garcia',
    dateOfBirth: '2015-03-15',
    placeOfBirth: 'Austin, TX',
    fatherName: 'Carlos Garcia',
    motherMaidenName: 'Rosa Martinez',
    baptismDate: '2015-06-21',
    baptismChurch: 'St. Michael the Archangel Catholic Church',
    baptismChurchCity: 'Austin',
    baptismParishId: ourParishId,
    baptismMinister: 'Fr. John Smith',
    baptismMinisterType: 'priest',
    baptismSponsors: 'Miguel and Ana Hernandez',
    isBaptizedHere: true,
    currentAddress: '456 Oak St, Austin, TX 78702',
  },
  {
    id: uuidv4(),
    firstName: 'James',
    middleName: 'Robert',
    lastName: 'Johnson',
    dateOfBirth: '2010-08-22',
    placeOfBirth: 'Dallas, TX',
    fatherName: 'Robert Johnson',
    motherMaidenName: 'Mary Williams',
    baptismDate: '2010-12-05',
    baptismChurch: 'Holy Cross Catholic Church',
    baptismChurchCity: 'Dallas',
    baptismMinister: 'Fr. Michael Brown',
    baptismMinisterType: 'priest',
    baptismSponsors: 'Thomas and Sarah Davis',
    isBaptizedHere: false,
    currentAddress: '789 Elm Ave, Austin, TX 78703',
  },
  {
    id: uuidv4(),
    firstName: 'Isabella',
    middleName: 'Rose',
    lastName: 'Martinez',
    confirmationName: 'Theresa',
    dateOfBirth: '2008-11-10',
    placeOfBirth: 'Austin, TX',
    fatherName: 'Juan Martinez',
    motherMaidenName: 'Carmen Lopez',
    baptismDate: '2009-02-14',
    baptismChurch: 'St. Michael the Archangel Catholic Church',
    baptismChurchCity: 'Austin',
    baptismParishId: ourParishId,
    baptismMinister: 'Fr. John Smith',
    baptismMinisterType: 'priest',
    baptismSponsors: 'Pedro and Maria Sanchez',
    isBaptizedHere: true,
    currentAddress: '123 Main St, Austin, TX 78701',
  },
  {
    id: uuidv4(),
    firstName: 'Michael',
    middleName: 'Anthony',
    lastName: 'Thompson',
    dateOfBirth: '1985-05-20',
    placeOfBirth: 'Houston, TX',
    fatherName: 'William Thompson',
    motherMaidenName: 'Patricia Clark',
    otherDenomination: 'Presbyterian',
    otherDenominationChurch: 'First Presbyterian Church',
    otherDenominationDate: '1985-08-15',
    professionOfFaithDate: '2024-03-30',
    isBaptizedHere: false,
    currentAddress: '555 Pine Rd, Austin, TX 78704',
  },
];

for (const person of persons) {
  db.prepare(`
    INSERT INTO persons (
      id, first_name, middle_name, last_name, confirmation_name,
      date_of_birth, place_of_birth, father_name, mother_maiden_name,
      current_address, baptism_date, baptism_church, baptism_church_city,
      baptism_parish_id, baptism_minister, baptism_minister_type, baptism_sponsors,
      other_denomination, other_denomination_church, other_denomination_date,
      profession_of_faith_date, is_baptized_here, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    person.id,
    person.firstName,
    person.middleName || null,
    person.lastName,
    person.confirmationName || null,
    person.dateOfBirth,
    person.placeOfBirth,
    person.fatherName,
    person.motherMaidenName,
    person.currentAddress || null,
    person.baptismDate || null,
    person.baptismChurch || null,
    person.baptismChurchCity || null,
    person.baptismParishId || null,
    person.baptismMinister || null,
    person.baptismMinisterType || null,
    person.baptismSponsors || null,
    person.otherDenomination || null,
    person.otherDenominationChurch || null,
    person.otherDenominationDate || null,
    person.professionOfFaithDate || null,
    person.isBaptizedHere ? 1 : 0,
    now,
    now
  );
}

// Create sacramental events
const events = [
  // Maria Garcia - Baptism
  {
    id: uuidv4(),
    personId: persons[0].id,
    sacramentType: 'baptism',
    date: '2015-06-21',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2015-BAP-042',
    details: JSON.stringify({ sponsors: 'Miguel and Ana Hernandez' }),
  },
  // Maria Garcia - First Communion
  {
    id: uuidv4(),
    personId: persons[0].id,
    sacramentType: 'first_communion',
    date: '2023-05-07',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2023-FC-018',
    details: JSON.stringify({ age: 8, residence: '456 Oak St, Austin, TX' }),
  },
  // James Johnson - First Communion (baptized elsewhere - needs notification)
  {
    id: uuidv4(),
    personId: persons[1].id,
    sacramentType: 'first_communion',
    date: '2018-05-06',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2018-FC-023',
    details: JSON.stringify({ age: 7, residence: '789 Elm Ave, Austin, TX' }),
  },
  // Isabella Martinez - Baptism
  {
    id: uuidv4(),
    personId: persons[2].id,
    sacramentType: 'baptism',
    date: '2009-02-14',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2009-BAP-007',
    details: JSON.stringify({ sponsors: 'Pedro and Maria Sanchez' }),
  },
  // Isabella Martinez - First Communion
  {
    id: uuidv4(),
    personId: persons[2].id,
    sacramentType: 'first_communion',
    date: '2016-05-01',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2016-FC-031',
    details: JSON.stringify({ age: 7 }),
  },
  // Isabella Martinez - Confirmation
  {
    id: uuidv4(),
    personId: persons[2].id,
    sacramentType: 'confirmation',
    date: '2024-04-20',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Bishop Joe Vasquez',
    ministerType: 'bishop',
    entryNumber: '2024-CON-015',
    details: JSON.stringify({ confirmationName: 'Theresa', sponsor: 'Maria Sanchez', bishopName: 'Bishop Joe Vasquez' }),
  },
  // Michael Thompson - Profession of Faith (RCIA convert)
  {
    id: uuidv4(),
    personId: persons[3].id,
    sacramentType: 'profession_of_faith',
    date: '2024-03-30',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2024-BAP-003',
    details: JSON.stringify({}),
  },
  // Michael Thompson - First Communion (Easter Vigil)
  {
    id: uuidv4(),
    personId: persons[3].id,
    sacramentType: 'first_communion',
    date: '2024-03-30',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Fr. John Smith',
    ministerType: 'priest',
    entryNumber: '2024-FC-002',
    details: JSON.stringify({ age: 38 }),
  },
  // Michael Thompson - Confirmation (Easter Vigil)
  {
    id: uuidv4(),
    personId: persons[3].id,
    sacramentType: 'confirmation',
    date: '2024-03-30',
    church: 'St. Michael the Archangel Catholic Church',
    churchCity: 'Austin',
    parishId: ourParishId,
    minister: 'Bishop Joe Vasquez',
    ministerType: 'bishop',
    entryNumber: '2024-CON-003',
    details: JSON.stringify({ confirmationName: 'Augustine', sponsor: 'David Miller', bishopName: 'Bishop Joe Vasquez' }),
  },
];

for (const event of events) {
  db.prepare(`
    INSERT INTO sacramental_events (
      id, person_id, sacrament_type, date, church, church_city,
      parish_id, minister, minister_type, entry_number, details,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    event.id,
    event.personId,
    event.sacramentType,
    event.date,
    event.church,
    event.churchCity || null,
    event.parishId || null,
    event.minister,
    event.ministerType,
    event.entryNumber,
    event.details,
    now,
    now
  );
}

// Create a sample notification (for James Johnson who was baptized at Holy Cross)
const notificationId = uuidv4();
db.prepare(`
  INSERT INTO notifications (
    id, sending_parish_id, receiving_parish_name,
    person_id, sacramental_event_id, sacrament_type, event_date,
    event_details, status, method, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'paper', ?, ?)
`).run(
  notificationId,
  ourParishId,
  'Holy Cross Catholic Church, Dallas',
  persons[1].id,
  events[2].id,
  'first_communion',
  '2018-05-06',
  JSON.stringify({
    personName: 'James Robert Johnson',
    sacramentType: 'first_communion',
    date: '2018-05-06',
    church: 'St. Michael the Archangel Catholic Church',
    minister: 'Fr. John Smith',
    entryNumber: '2018-FC-023',
  }),
  now,
  now
);

// Create parish domain record
db.prepare(`
  INSERT INTO parish_domains (id, parish_id, domain, created_at)
  VALUES (?, ?, 'stmichael-austin.org', ?)
`).run(uuidv4(), ourParishId, now);

// Create a demo user (password: "demo1234")
const demoUserId = uuidv4();
const demoPasswordHash = bcrypt.hashSync('demo1234', 12);
db.prepare(`
  INSERT INTO users (id, email, password_hash, first_name, last_name, role, parish_id, created_at, updated_at)
  VALUES (?, 'secretary@stmichael-austin.org', ?, 'Jane', 'Doe', 'secretary', ?, ?, ?)
`).run(demoUserId, demoPasswordHash, ourParishId, now, now);

console.log('Database seeded successfully!');
console.log(`Created:`);
console.log(`  - 3 parishes`);
console.log(`  - ${persons.length} persons`);
console.log(`  - ${events.length} sacramental events`);
console.log(`  - 1 pending notification`);
console.log(`  - 1 demo user (secretary@stmichael-austin.org / demo1234)`);
