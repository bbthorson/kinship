-- Registered device push tokens (zero contact PII).
CREATE TABLE push_devices (
  did TEXT NOT NULL,
  device_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  push_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (did, device_id)
);
CREATE INDEX push_devices_by_token ON push_devices (push_token);
