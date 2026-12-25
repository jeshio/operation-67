-- Independent of game_accounts. Apply once as schema owner.
BEGIN;
CREATE TABLE audience (
  visitor uuid PRIMARY KEY,
  acquired date NOT NULL,
  source varchar(48) NOT NULL,
  campaign varchar(48) NOT NULL,
  content varchar(48) NOT NULL,
  first_play date,
  last_battle uuid,
  last_play timestamptz
);
CREATE INDEX audience_age ON audience(acquired);
CREATE INDEX audience_active ON audience(last_play);
CREATE TABLE audience_daily (
  visitor uuid REFERENCES audience ON DELETE CASCADE,
  day date NOT NULL,
  hangar boolean NOT NULL,
  played boolean NOT NULL,
  wave boolean NOT NULL,
  boss boolean NOT NULL,
  victory boolean NOT NULL,
  invite boolean NOT NULL,
  starts integer NOT NULL,
  seconds integer NOT NULL,
  PRIMARY KEY (visitor,day)
);
CREATE INDEX audience_dates ON audience_daily(day);
CREATE TABLE audience_rounds (
  visitor uuid REFERENCES audience ON DELETE CASCADE,
  battle uuid NOT NULL,
  PRIMARY KEY (visitor,battle)
);
CREATE TABLE audience_cost (
  day date NOT NULL,
  source varchar(48) NOT NULL,
  campaign varchar(48) NOT NULL,
  content varchar(48) NOT NULL,
  kopecks bigint NOT NULL CHECK (kopecks BETWEEN 0 AND 10000000000),
  PRIMARY KEY (day,source,campaign,content)
);
COMMIT;
