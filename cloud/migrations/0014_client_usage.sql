CREATE TABLE credential_client_usage (
  parent_id TEXT NOT NULL REFERENCES managed_credentials(id),
  member_id TEXT NOT NULL UNIQUE REFERENCES managed_credentials(id),
  client TEXT NOT NULL CHECK (client IN ('shadowrocket','clash')),
  PRIMARY KEY (parent_id, client),
  CHECK (parent_id <> member_id)
);
