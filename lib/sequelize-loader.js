import path from 'path';
import { pathToFileURL } from 'url';
import { createRequire } from 'module';
import chalk from 'chalk';

const require = createRequire(import.meta.url);

export async function getSequelizeInstance(config) {
  // Load the user's Sequelize instance from db.js
  if (!config.sequelize) {
    console.error(chalk.red('Config missing: sequelize'));
    console.log('   Specify the file that exports your Sequelize instance');
    console.log('   Example:');
    console.log('   export default {');
    console.log('     sequelize: "./Utils/db.js"');
    console.log('   }');
    process.exit(1);
  }
  
  const sequelizePath = path.resolve(process.cwd(), config.sequelize);
  console.log(chalk.gray(`Loading Sequelize instance from ${sequelizePath}`));
  
  try {
    // Import the user's db.js
    let module;
    try {
      const fileURL = pathToFileURL(sequelizePath);
      module = await import(fileURL);
    } catch (error) {
      // Fallback to CommonJS
      try {
        module = require(sequelizePath);
      } catch (requireError) {
        console.error(chalk.red(`Failed to load sequelize: ${requireError.message}`));
        process.exit(1);
      }
    }
    
    const sequelize = module.default || module;
    
    // Verify it's a Sequelize instance
    if (!sequelize || typeof sequelize.authenticate !== 'function') {
      console.error(chalk.red('❌ File must export a Sequelize instance'));
      console.log(`   Got: ${typeof sequelize}`);
      process.exit(1);
    }
    
    
    // Load models if specified
    if (config.models) {
      await loadModels(sequelize, config.models);
    }
    
    // Test connection
    try {
      await sequelize.authenticate();
    } catch (error) {
      console.error(chalk.red('Database connection failed:'), error.message);
      process.exit(1);
    }
    
    // Log loaded models
    const modelNames = Object.keys(sequelize.models);
    if (modelNames.length > 0) {
      console.log(chalk.gray(`Models loaded: ${modelNames.join(', ')}`));
    } else {
      console.log(chalk.yellow('No models were registered'));
    }
    console.log('');
    
    return sequelize;
    
  } catch (error) {
    console.error(chalk.red(`Failed to load sequelize: ${error.message}`));
    process.exit(1);
  }
}

async function loadModels(sequelize, modelsPath) {
  const fullPath = path.resolve(process.cwd(), modelsPath);
  console.log(chalk.gray(`Loading models from ${fullPath}`));
  
  try {
    // Import the user's Models/index.js
    let module;
    try {
      const fileURL = pathToFileURL(fullPath);
      module = await import(fileURL);
    } catch (error) {
      // Fallback to CommonJS
      try {
        module = require(fullPath);
      } catch (requireError) {
        console.error(chalk.red(`Failed to load models: ${requireError.message}`));
        process.exit(1);
      }
    }
    
    // If the module exports a function, call it with sequelize
    const exported = module.default || module;
    if (typeof exported === 'function') {
      await exported(sequelize);
    } else {
      // Otherwise, just importing the file should register models
      console.log(chalk.green(`Models imported from ${path.basename(fullPath)}`));
    }
    
    const modelNames = Object.keys(sequelize.models);
    if (modelNames.length > 0) {
    } else {
      console.log(chalk.yellow('No models were registered after import'));
      console.log('   Make sure your models call sequelize.define() during import');
    }
    
  } catch (error) {
    console.error(chalk.red(`Failed to load models: ${error.message}`));
    process.exit(1);
  }
}