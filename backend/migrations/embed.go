package migrations

import "embed"

// Files contains the versioned PostgreSQL migrations in filename order.
//
//go:embed *.sql
var Files embed.FS

// InitSchemaSQL is retained for local diagnostic programs.
var InitSchemaSQL = Files
