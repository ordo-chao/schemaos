// This file defines the intermediate representation for migrations
// It's database-agnostic and can be rendered to different SQL dialects

export const OperationTypes = {
  CREATE_TABLE: 'CREATE_TABLE',
  DROP_TABLE: 'DROP_TABLE',
  ADD_COLUMN: 'ADD_COLUMN',
  DROP_COLUMN: 'DROP_COLUMN',
  ALTER_COLUMN_TYPE: 'ALTER_COLUMN_TYPE',
  ALTER_COLUMN_NULLABLE: 'ALTER_COLUMN_NULLABLE',
  ALTER_COLUMN_DEFAULT: 'ALTER_COLUMN_DEFAULT',
  RENAME_COLUMN: 'RENAME_COLUMN',
  ADD_INDEX: 'ADD_INDEX',
  DROP_INDEX: 'DROP_INDEX',
  ADD_FOREIGN_KEY: 'ADD_FOREIGN_KEY',
  DROP_FOREIGN_KEY: 'DROP_FOREIGN_KEY',
  CREATE_ENUM: 'CREATE_ENUM',
  DROP_ENUM: 'DROP_ENUM',
  ALTER_ENUM_ADD_VALUE: 'ALTER_ENUM_ADD_VALUE',
  ALTER_ENUM_RENAME_VALUE: 'ALTER_ENUM_RENAME_VALUE'
};

export class MigrationIR {
  constructor() {
    this.operations = [];
    this.enums = new Map(); // name -> { values: [], type: 'postgres' }
  }

  addOperation(operation) {
    this.operations.push(operation);
    return this;
  }

  addEnum(name, values) {
    this.enums.set(name, { values, type: 'postgres' });
    return this;
  }

  getOperations() {
    return this.operations;
  }

  getEnums() {
    return this.enums;
  }

  // Optimize operations - merge multiple ALTER statements
  optimize() {
    const optimized = [];
    const tableChanges = new Map();

    for (const op of this.operations) {
      if (op.type === OperationTypes.ADD_COLUMN || 
          op.type === OperationTypes.DROP_COLUMN ||
          op.type === OperationTypes.ALTER_COLUMN_TYPE ||
          op.type === OperationTypes.ALTER_COLUMN_NULLABLE ||
          op.type === OperationTypes.ALTER_COLUMN_DEFAULT) {
        
        const key = op.table;
        if (!tableChanges.has(key)) {
          tableChanges.set(key, []);
        }
        tableChanges.get(key).push(op);
      } else {
        // Non-ALTER operations go directly
        optimized.push(op);
      }
    }

    // Add optimized ALTER operations
    for (const [table, ops] of tableChanges) {
      if (ops.length === 1) {
        optimized.push(ops[0]);
      } else {
        // Group multiple ALTER operations
        optimized.push({
          type: 'ALTER_TABLE_BATCH',
          table,
          operations: ops
        });
      }
    }

    this.operations = optimized;
    return this;
  }
}