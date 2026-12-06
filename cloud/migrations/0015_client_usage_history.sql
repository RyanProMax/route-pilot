CREATE TABLE credential_client_usage_history (
  parent_id TEXT NOT NULL,
  client TEXT NOT NULL,
  month TEXT NOT NULL,
  uplink INTEGER NOT NULL CHECK (uplink >= 0),
  downlink INTEGER NOT NULL CHECK (downlink >= 0),
  at INTEGER NOT NULL CHECK (at > 0),
  PRIMARY KEY (parent_id, client, month),
  FOREIGN KEY (parent_id, client) REFERENCES credential_client_usage(parent_id, client)
);
