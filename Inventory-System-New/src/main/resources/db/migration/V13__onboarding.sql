-- F2 company onboarding: a new company goes through the setup wizard once.
ALTER TABLE companies
    ADD COLUMN industry     VARCHAR(40) NULL,
    ADD COLUMN onboarded_at DATETIME(6) NULL;

-- companies that already exist are set up already
UPDATE companies SET onboarded_at = COALESCE(created_at, NOW(6));
