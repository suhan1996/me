import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);
const ddl = await readFile(new URL('./postgres.sql', import.meta.url), 'utf8');
const statements = ddl.split(';').map(statement => statement.trim()).filter(Boolean);
await sql.transaction(statements.map(statement => sql.query(statement)));
console.log('Applied the private claims schema.');
