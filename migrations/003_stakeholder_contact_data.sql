-- Kontaktdaten am Stakeholder
ALTER TABLE stakeholders ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE stakeholders ADD COLUMN email TEXT NOT NULL DEFAULT '';
