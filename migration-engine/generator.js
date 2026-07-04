import { OperationTypes, createOperation } from './operations.js';
import { normalizeColumnForSerialization, getColumnTypeSQL } from './sql-serializer.js';

function generateOperations(changes) {
  const operations = [];
  const enums = new Map();
  
  if (!Array.isArray(changes)) {
    console.error('Invalid changes: expected array');
    return { operations, enums };
  }
  
  for (const change of changes) {
    switch (change.action) {
      case 'CREATE_TABLE':
        const createTableOp = generateCreateTable(change);
        operations.push(createTableOp);
        for (const col of createTableOp.columns) {
          if (col.enumValues && col.enumValues.length > 0) {
            const enumName = col.enumName || `${createTableOp.table}_${col.name}_enum`;
            enums.set(enumName, col.enumValues);
          }
        }
        break;
        
      case 'DROP_TABLE':
        operations.push(createOperation(OperationTypes.DROP_TABLE, {
          table: change.table
        }));
        break;
        
      case 'ADD_COLUMN':
        const addColOp = createOperation(OperationTypes.ADD_COLUMN, {
          table: change.table,
          column: normalizeColumnForSerialization({
            ...change.column,
            table: change.table
          })
        });
        operations.push(addColOp);
        if (change.column.values && change.column.values.length > 0) {
          const enumName = `${change.table}_${change.column.name}_enum`;
          enums.set(enumName, change.column.values);
        }
        break;
        
      case 'DROP_COLUMN':
        operations.push(createOperation(OperationTypes.DROP_COLUMN, {
          table: change.table,
          column: change.column.name
        }));
        break;
        
      case 'ALTER_TYPE':
        operations.push(createOperation(OperationTypes.ALTER_COLUMN_TYPE, {
          table: change.table,
          column: change.column.name,
          newType: getColumnTypeSQL(change.column),
          oldType: change.oldType
        }));
        break;
        
      case 'ALTER_NULLABLE':
        operations.push(createOperation(OperationTypes.ALTER_COLUMN_NULLABLE, {
          table: change.table,
          column: change.column.name,
          nullable: change.column.allowNull
        }));
        break;
        
      case 'ALTER_DEFAULT':
        // Default value is already normalized, just create the operation
        operations.push(createOperation(OperationTypes.ALTER_COLUMN_DEFAULT, {
          table: change.table,
          column: change.column.name,
          defaultValue: change.column.defaultValue
        }));
        break;
        
      case 'RENAME_COLUMN':
        operations.push(createOperation(OperationTypes.RENAME_COLUMN, {
          table: change.table,
          oldName: change.oldName,
          newName: change.newName
        }));
        break;
        
      case 'ADD_INDEX':
        operations.push(createOperation(OperationTypes.ADD_INDEX, {
          table: change.table,
          index: change.index
        }));
        break;
        
      case 'DROP_INDEX':
        operations.push(createOperation(OperationTypes.DROP_INDEX, {
          table: change.table,
          index: change.index
        }));
        break;
        
      case 'ADD_FOREIGN_KEY':
        operations.push(createOperation(OperationTypes.ADD_FOREIGN_KEY, {
          table: change.table,
          foreignKey: change.foreignKey
        }));
        break;
        
      default:
        console.warn(`Unknown action: ${change.action}`);
    }
  }
  
  return { operations, enums };
}

function generateCreateTable(change) {
  const { table, model } = change;
  const columns = Object.values(model.columns || {});
  
  const normalizedColumns = columns.map(col => {
    const normalized = normalizeColumnForSerialization({
      ...col,
      table: table
    });
    return normalized;
  });
  
  return createOperation(OperationTypes.CREATE_TABLE, {
    table,
    columns: normalizedColumns,
    indexes: model.indexes || []
  });
}

export { generateOperations };