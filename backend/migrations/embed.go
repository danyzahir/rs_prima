package migrations

import _ "embed"

// InitSchemaSQL contains the embedded PostgreSQL DDL for all 9 ERD tables.
//
//go:embed 001_init_schema.sql
var InitSchemaSQL string
