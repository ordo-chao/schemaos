import { QueryTypes } from 'sequelize';

const MIGRATIONS_TABLE = 'SequelizeMigrations';

export async function initializeMigrationTable(sequelize) {
  const query = `
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      id SERIAL PRIMARY KEY,
      version VARCHAR(255) NOT NULL UNIQUE,
      name VARCHAR(255) NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      execution_time INTEGER
    );
  `;
  
  await sequelize.query(query);
  return MIGRATIONS_TABLE;
}

export async function getAppliedMigrations(sequelize) {
  await initializeMigrationTable(sequelize);
  
  const query = `
    SELECT version, name, checksum, applied_at, execution_time
    FROM ${MIGRATIONS_TABLE}
    ORDER BY applied_at ASC
  `;
  
  const results = await sequelize.query(query, { type: QueryTypes.SELECT });
  return results;
}

export async function isMigrationApplied(sequelize, version) {
  await initializeMigrationTable(sequelize);
  
  const query = `
    SELECT 1 FROM ${MIGRATIONS_TABLE}
    WHERE version = :version
  `;
  
  const results = await sequelize.query(query, {
    type: QueryTypes.SELECT,
    replacements: { version }
  });
  
  return results.length > 0;
}

export async function recordMigration(sequelize, version, name, checksum, executionTime) {
  await initializeMigrationTable(sequelize);
  
  const query = `
    INSERT INTO ${MIGRATIONS_TABLE} (version, name, checksum, execution_time)
    VALUES (:version, :name, :checksum, :executionTime)
  `;
  
  await sequelize.query(query, {
    replacements: { version, name, checksum, executionTime }
  });
}