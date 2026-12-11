#!/bin/sh
set -e

if [ "${AUTO_SEED:-false}" = "true" ]; then
  echo "Checking if initial database seed is required..."
  NEEDS_SEED=$(node -e "
    const mysql = require('mysql2/promise');
    (async () => {
      const conn = await mysql.createConnection({
        host: process.env.DB_HOST || 'mysql',
        port: Number(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'gst_billing',
      });
      try {
        const [rows] = await conn.query('SELECT password_hash FROM users WHERE id = 1 LIMIT 1');
        if (rows.length === 0 || String(rows[0].password_hash || '').includes('PLACEHOLDERSEEDHASH')) {
          process.stdout.write('yes');
        } else {
          process.stdout.write('no');
        }
      } finally {
        await conn.end();
      }
    })().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  ")

  if [ "$NEEDS_SEED" = "yes" ]; then
    echo "Fresh schema detected — running seed.js to initialize sample data and logins..."
    node /app/src/scripts/seed.js
  else
    echo "Database already initialized — skipping seed.js."
  fi
fi

exec "$@"
