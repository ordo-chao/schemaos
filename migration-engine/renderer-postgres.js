import { OperationTypes } from './operations.js';
import { getColumnDefinitionSQL, getColumnTypeSQL } from './sql-serializer.js';

export function renderPostgreSQL(operations, enums) {
  const sql = [];
  
  if (enums) {
    for (const [name, values] of enums) {
      sql.push(renderCreateEnum(name, values));
    }
  }
  
  const tableGroups = new Map();
  const otherOps = [];
  
  for (const op of operations) {
    if (op.table && ['ADD_COLUMN', 'DROP_COLUMN', 'ALTER_COLUMN_TYPE', 'ALTER_COLUMN_NULLABLE', 'ALTER_COLUMN_DEFAULT'].includes(op.type)) {
      if (!tableGroups.has(op.table)) {
        tableGroups.set(op.table, []);
      }
      tableGroups.get(op.table).push(op);
    } else {
      otherOps.push(op);
    }
  }
  
  for (const [table, ops] of tableGroups) {
    const rendered = renderBatchAlter(table, ops);
    if (rendered) {
      sql.push(rendered);
    }
  }
  
  for (const op of otherOps) {
    const rendered = renderOperation(op);
    if (rendered) {
      sql.push(rendered);
    }
  }
  
  return sql.join('\n\n');
}

function renderCreateEnum(name, values) {
  const valuesStr = values.map(v => `'${v}'`).join(', ');
  return `DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = '${name}') THEN
        CREATE TYPE ${name} AS ENUM (${valuesStr});
    END IF;
END $$;`;
}

function renderOperation(op) {
  switch (op.type) {
    case OperationTypes.CREATE_TABLE:
      return renderCreateTable(op);
    case OperationTypes.DROP_TABLE:
      return `DROP TABLE IF EXISTS ${op.table} CASCADE;`;
    case OperationTypes.ADD_COLUMN:
      return renderAddColumn(op);
    case OperationTypes.DROP_COLUMN:
      return renderDropColumn(op);
    case OperationTypes.ALTER_COLUMN_TYPE:
      return renderAlterColumnType(op);
    case OperationTypes.ALTER_COLUMN_NULLABLE:
      return renderAlterColumnNullable(op);
    case OperationTypes.ALTER_COLUMN_DEFAULT:
      return renderAlterColumnDefault(op);
    case OperationTypes.RENAME_COLUMN:
      return renderRenameColumn(op);
    case OperationTypes.ADD_INDEX:
      return renderAddIndex(op);
    case OperationTypes.DROP_INDEX:
      return `DROP INDEX IF EXISTS ${op.index.name} CASCADE;`;
    case OperationTypes.ADD_FOREIGN_KEY:
      return renderAddForeignKey(op);
    case OperationTypes.DROP_FOREIGN_KEY:
      return `ALTER TABLE ${op.table} DROP CONSTRAINT IF EXISTS ${op.foreignKey.name} CASCADE;`;
    default:
      console.warn(` Unknown operation type: ${op.type}`);
      return null;
  }
}

function renderCreateTable(op) {
  const lines = [`CREATE TABLE IF NOT EXISTS ${op.table} (`];
  const columnDefs = op.columns.map(col => `  ${getColumnDefinitionSQL(col)}`);
  lines.push(columnDefs.join(',\n'));
  lines.push(');');
  
  const indexLines = [];
  for (const idx of op.indexes || []) {
    const unique = idx.unique ? 'UNIQUE ' : '';
    const indexName = idx.name || `${op.table}_${idx.fields.join('_')}_idx`;
    indexLines.push(`CREATE ${unique}INDEX IF NOT EXISTS ${indexName} ON ${op.table} (${idx.fields.join(', ')});`);
  }
  
  return [...lines, ...indexLines].join('\n');
}

// FRAGMENTS - these are used inside ALTER TABLE and should NOT have semicolons
function renderAddColumn(op) {
  const col = op.column;
  const type = getColumnTypeSQL(col);
  let sql = `ADD COLUMN ${col.name} ${type}`;
  if (!col.allowNull) sql += ' NOT NULL';
  if (col.defaultValue && col.defaultValue !== null) sql += ` DEFAULT ${col.defaultValue}`;
  return sql;
}

function renderDropColumn(op) {
  return `DROP COLUMN IF EXISTS ${op.column}`;
}

function renderAlterColumnType(op) {
  return `ALTER COLUMN ${op.column} TYPE ${op.newType} USING ${op.column}::${op.newType}`;
}

function renderAlterColumnNullable(op) {
  const set = op.nullable ? 'DROP NOT NULL' : 'SET NOT NULL';
  return `ALTER COLUMN ${op.column} ${set}`;
}

function renderAlterColumnDefault(op) {
  if (op.defaultValue !== undefined && op.defaultValue !== null) {
    return `ALTER COLUMN ${op.column} SET DEFAULT ${op.defaultValue}`;
  } else {
    return `ALTER COLUMN ${op.column} DROP DEFAULT`;
  }
}

// STANDALONE STATEMENTS - these must end with semicolons
function renderRenameColumn(op) {
  return `ALTER TABLE ${op.table} RENAME COLUMN ${op.oldName} TO ${op.newName};`;
}

function renderAddIndex(op) {
  const idx = op.index;
  const unique = idx.unique ? 'UNIQUE ' : '';
  const indexName = idx.name || `${op.table}_${idx.fields.join('_')}_idx`;
  return `CREATE ${unique}INDEX IF NOT EXISTS ${indexName} ON ${op.table} (${idx.fields.join(', ')});`;
}

function renderAddForeignKey(op) {
  const fk = op.foreignKey;
  const constraintName = `fk_${op.table}_${fk.references.table}`;
  return `ALTER TABLE ${op.table} ADD CONSTRAINT ${constraintName} FOREIGN KEY (${fk.column}) REFERENCES ${fk.references.table}(${fk.references.key}) ON DELETE CASCADE ON UPDATE CASCADE;`;
}

function renderBatchAlter(table, ops) {
  if (ops.length === 0) return null;
  
  const statements = [];
  for (const op of ops) {
    let stmt;
    switch (op.type) {
      case 'ADD_COLUMN': stmt = renderAddColumn(op); break;
      case 'DROP_COLUMN': stmt = renderDropColumn(op); break;
      case 'ALTER_COLUMN_TYPE': stmt = renderAlterColumnType(op); break;
      case 'ALTER_COLUMN_NULLABLE': stmt = renderAlterColumnNullable(op); break;
      case 'ALTER_COLUMN_DEFAULT': stmt = renderAlterColumnDefault(op); break;
      default: continue;
    }
    if (stmt) statements.push(stmt);
  }
  
  if (statements.length === 0) return null;
  return `ALTER TABLE ${table}\n  ${statements.join(',\n  ')};`;
}