#!/usr/bin/env node
import { Command } from 'commander';
import chalk from 'chalk';
import { spawn } from 'child_process';
import { loadConfig } from '../lib/config-loader.js';
import { getSequelizeInstance } from '../lib/sequelize-loader.js';
import MigrationEngine from '../migration-engine/index.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pkg = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')
);

const BOX_WIDTH = 43;

function center(text, width) {
  const left = Math.floor((width - text.length) / 2);
  const right = width - text.length - left;
  return ' '.repeat(left) + text + ' '.repeat(right);
}

console.log(chalk.blue(`
╔${'═'.repeat(BOX_WIDTH)}╗
║${center(`SchemaOS v${pkg.version}`, BOX_WIDTH)}║
║${center('Automatic migrations for Sequelize', BOX_WIDTH)}║
╚${'═'.repeat(BOX_WIDTH)}╝
`));

const program = new Command();

program
  .name('schemaos')
  .description('Sequelize-native migration tool')
  .version(pkg.version);

// Command: generate
program
  .command('generate')
  .alias('diff')
  .description('Generate migration from model changes')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .option('-o, --output <dir>', 'Output directory for migrations')
  .option('--dry-run', 'Show what would be generated without writing files')
  .option('--silent', 'Suppress output')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: options.output || config.migrationsDir,
        dryRun: options.dryRun || false,
        autoApprove: false,
        silent: options.silent || false
      });
      
      await engine.generate();
    } catch (error) {
      if (!options.silent) {
        console.error(chalk.red('Error:'), error.message);
      }
      process.exit(1);
    }
  });

// Command: apply
program
  .command('apply')
  .description('Apply pending migrations')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .option('-m, --migrations <dir>', 'Migrations directory')
  .option('--auto-approve', 'Skip confirmation prompt')
  .option('--silent', 'Suppress output')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: options.migrations || config.migrationsDir,
        dryRun: false,
        autoApprove: options.autoApprove || false,
        silent: options.silent || false
      });
      
      await engine.apply();
    } catch (error) {
      if (!options.silent) {
        console.error(chalk.red('Error:'), error.message);
      }
      process.exit(1);
    }
  });

// Command: status
program
  .command('status')
  .description('Show migration status')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: config.migrationsDir
      });
      
      await engine.status();
    } catch (error) {
      console.error(chalk.red('Error:'), error.message);
      process.exit(1);
    }
  });

// Command: plan
program
  .command('plan')
  .description('Show execution plan without generating SQL')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: config.migrationsDir
      });
      
      await engine.plan();
    } catch (error) {
      console.error(chalk.red('Error:'), error.message);
      process.exit(1);
    }
  });

// Command: validate
program
  .command('validate')
  .description('Validate migration files')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .option('-m, --migrations <dir>', 'Migrations directory')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: options.migrations || config.migrationsDir
      });
      
      await engine.validate();
    } catch (error) {
      console.error(chalk.red('Error:'), error.message);
      process.exit(1);
    }
  });

// Command: dev - Development workflow
program
  .command('dev')
  .description('Synchronize database schema for development')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .option('--silent', 'Suppress output')
  .allowUnknownOption(true)
  .action(async (options) => {
    try {
      // Load config
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: config.migrationsDir,
        autoApprove: true,
        silent: options.silent || false
      });
      
      // Run dev workflow
      const hasChanges = await engine.dev();
      
      // Get the command to run (everything after --)
      const args = process.argv;
      const devIndex = args.indexOf('dev');
      const commandArgs = args.slice(devIndex + 1);
      
      // Find the -- separator
      const separatorIndex = commandArgs.indexOf('--');
      let commandToRun = null;
      let commandArgsToPass = [];
      
      if (separatorIndex !== -1) {
        commandToRun = commandArgs[separatorIndex + 1];
        commandArgsToPass = commandArgs.slice(separatorIndex + 2);
      }
      
      // If a command was provided, spawn it
      if (commandToRun) {
        
        const child = spawn(commandToRun, commandArgsToPass, {
          stdio: 'inherit',
          shell: true,
          env: { ...process.env }
        });
        
        child.on('exit', (code) => {
          process.exit(code || 0);
        });
        
        child.on('error', (err) => {
          console.error(chalk.red('Failed to start process:'), err.message);
          process.exit(1);
        });
      } else if (hasChanges) {
        // If there were changes but no command was provided, exit
        process.exit(0);
      }
      
    } catch (error) {
      if (!options.silent) {
        console.error(chalk.red('Error:'), error.message);
      }
      process.exit(1);
    }
  });

// Command: rollback
program
  .command('rollback')
  .description('Rollback the last migration')
  .option('-c, --config <path>', 'Path to config file', './sequelize-migration.config.js')
  .option('--auto-approve', 'Skip confirmation prompt')
  .action(async (options) => {
    try {
      const config = await loadConfig(options.config);
      const sequelize = await getSequelizeInstance(config);
      
      const engine = new MigrationEngine(sequelize, {
        migrationsDir: config.migrationsDir,
        autoApprove: options.autoApprove || false
      });
      
      await engine.rollback();
    } catch (error) {
      console.error(chalk.red('Error:'), error.message);
      process.exit(1);
    }
  });

program.parse(process.argv);

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}