import path from 'path';
import fs from 'fs';
import { pathToFileURL } from 'url';
import { createRequire } from 'module';
import chalk from 'chalk';

const require = createRequire(import.meta.url);

export async function loadConfig(configPath) {
  const configFile = path.resolve(process.cwd(), configPath || './sequelize-migration.config.js');
  
  if (!fs.existsSync(configFile)) {
    console.log(chalk.yellow(`Config file not found: ${configFile}`));
    console.log('   Creating default config...');
    return createDefaultConfig();
  }
  
  try {
    let config;
    
    try {
      const fileURL = pathToFileURL(configFile);
      const module = await import(fileURL);
      config = module.default || module;
    } catch (error) {
      try {
        config = require(configFile);
      } catch (requireError) {
        console.error(chalk.red(`Failed to load config: ${requireError.message}`));
        process.exit(1);
      }
    }
    
    
    // Validate config
    if (!config.sequelize) {
      console.error(chalk.red('Config missing: sequelize'));
      console.log('   Specify the file that exports your Sequelize instance');
      console.log('   Example:');
      console.log('   export default {');
      console.log('     sequelize: "./Utils/db.js"');
      console.log('   }');
      process.exit(1);
    }
    
    return {
      sequelize: config.sequelize,
      models: config.models || null,
      migrationsDir: config.migrationsDir || './migrations'
    };
    
  } catch (error) {
    console.error(chalk.red(`Failed to load config: ${error.message}`));
    process.exit(1);
  }
}

function createDefaultConfig() {
  // Try to guess the common paths
  const sequelizePaths = [
    './Utils/db.js',
    './utils/db.js',
    './db.js',
    './src/db.js',
    './src/utils/db.js'
  ];
  
  let sequelizePath = './Utils/db.js';
  for (const path of sequelizePaths) {
    if (fs.existsSync(path)) {
      sequelizePath = path;
      break;
    }
  }
  
  const modelPaths = [
    './Models/index.js',
    './models/index.js',
    './src/Models/index.js',
    './src/models/index.js'
  ];
  
  let modelsPath = './Models/index.js';
  for (const path of modelPaths) {
    if (fs.existsSync(path)) {
      modelsPath = path;
      break;
    }
  }
  
  const defaultConfig = {
    sequelize: sequelizePath,
    models: modelsPath,
    migrationsDir: './migrations'
  };
  
  const configPath = path.join(process.cwd(), 'sequelize-migration.config.js');
  const configContent = `export default ${JSON.stringify(defaultConfig, null, 2)};`;
  fs.writeFileSync(configPath, configContent);
  console.log(chalk.green(`Created default config: ${configPath}`));
  
  return defaultConfig;
}