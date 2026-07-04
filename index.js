import Sequelize from 'sequelize';
import MigrationEngine from './migration-engine/index.js';
import dotenv from 'dotenv';
import { defineModels } from './test-models.js';
import readline from 'readline';

dotenv.config();


const sequelize = new Sequelize(
  process.env.POSTGRES_DB || process.env.POSTGRES_NAME || 'chess',
  process.env.POSTGRES_USER || 'postgres',
  String(process.env.POSTGRES_PASSWORD || ''),
  {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    dialect: 'postgres',
    logging: false,

    pool: {
      max: 80,    
      min: 10, 
      acquire: 30000,
      idle: 10000
    }
  }
);

async function startApp() {
  try {
    // Test database connection
    await sequelize.authenticate();

    // Define models
    const models = defineModels(sequelize);

    // IMPORTANT: Sync models to ensure they're registered
    // This is needed to access model attributes
    // We use sync({ force: false }) to just register models without creating tables
    await sequelize.sync({ force: false });

    // Now models should be available

    // Run migration engine
    const engine = new MigrationEngine(sequelize, {
      migrationsDir: './migrations',
      dryRun: false,
      autoApprove: false
    });
    
    await engine.run();
    
    console.log('Migration completed successfully!');
    
    
  } catch (error) {
    console.error('Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  }
}

startApp();