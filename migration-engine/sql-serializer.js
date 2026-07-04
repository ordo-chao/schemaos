// Unified SQL serializer for PostgreSQL
import { DataTypes } from 'sequelize';

function isUUIDV4(value) {
  if (!value) return false;
  if (value === DataTypes.UUIDV4) return true;
  if (typeof value === 'string') {
    const str = value.toUpperCase();
    return str === 'UUIDV4' || str.includes('UUIDV4');
  }
  if (typeof value === 'object' && value !== null) {
    if (value.key === 'UUIDV4') return true;
    if (value.toString && value.toString().includes('UUIDV4')) return true;
  }
  return false;
}

function isUUIDV1(value) {
  if (!value) return false;
  if (value === DataTypes.UUIDV1) return true;
  if (typeof value === 'string') {
    const str = value.toUpperCase();
    return str === 'UUIDV1' || str.includes('UUIDV1');
  }
  if (typeof value === 'object' && value !== null) {
    if (value.key === 'UUIDV1') return true;
    if (value.toString && value.toString().includes('UUIDV1')) return true;
  }
  return false;
}

function isNow(value) {
  if (!value) return false;
  if (value === DataTypes.NOW) return true;
  if (typeof value === 'string') {
    const str = value.toUpperCase();
    return str === 'NOW' || str === 'CURRENT_TIMESTAMP' || str.includes('NOW');
  }
  if (typeof value === 'object' && value !== null) {
    if (value.key === 'NOW') return true;
    if (value.toString && value.toString().includes('NOW')) return true;
  }
  return false;
}

export function serializeColumnType(column) {
  const typeKey = column.type?.key || column.type || column.dataType || 'TEXT';
  const typeStr = String(typeKey).toUpperCase();
  
  if (column.enumValues && column.enumValues.length > 0) {
    return column.enumName || `${column.table || 'table'}_${column.name}_enum`;
  }
  
  const typeMap = {
    'UUID': 'UUID',
    'ENUM': 'ENUM',
    'JSON': 'JSONB',
    'JSONB': 'JSONB',
    'TIMESTAMP': 'TIMESTAMP WITH TIME ZONE',
    'TIMESTAMP WITH TIME ZONE': 'TIMESTAMP WITH TIME ZONE',
    'DATE': 'DATE',
    'DATEONLY': 'DATE',
    'INTEGER': 'INTEGER',
    'BIGINT': 'BIGINT',
    'BOOLEAN': 'BOOLEAN',
    'TEXT': 'TEXT',
    'STRING': 'VARCHAR(255)',
    'FLOAT': 'FLOAT',
    'DOUBLE': 'DOUBLE PRECISION',
    'DECIMAL': 'DECIMAL',
    'REAL': 'REAL',
    'SMALLINT': 'SMALLINT',
    'BLOB': 'BYTEA',
    'GEOMETRY': 'GEOMETRY',
    'ARRAY': 'ARRAY',
    'CHAR': 'CHAR',
    'CITEXT': 'CITEXT'
  };
  
  if (typeStr.includes('VARCHAR') || typeStr.includes('STRING')) {
    const match = typeStr.match(/VARCHAR\((\d+)\)|STRING\((\d+)\)/);
    if (match) {
      const length = match[1] || match[2];
      return `VARCHAR(${length})`;
    }
    return 'VARCHAR(255)';
  }
  
  if (typeStr.includes('CHAR') && !typeStr.includes('VARCHAR')) {
    const match = typeStr.match(/CHAR\((\d+)\)/);
    if (match) {
      return `CHAR(${match[1]})`;
    }
    return 'CHAR';
  }
  
  return typeMap[typeStr] || typeStr;
}

export function serializeDefaultValue(column) {
  const value = column.defaultValue;
  const typeKey = column.type?.key || column.type || column.dataType || 'TEXT';
  const typeStr = String(typeKey).toUpperCase();
  
  if (value === null || value === undefined) {
    return null;
  }
  
  if (typeof value === 'function') {
    console.warn(`  Cannot serialize function default for column ${column.name}`);
    return null;
  }
  
  if (typeStr === 'UUID' || typeStr.includes('UUID')) {
    if (isUUIDV4(value)) return 'gen_random_uuid()';
    if (isUUIDV1(value)) return 'uuid_generate_v1()';
    if (typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      return `'${value}'`;
    }
    console.warn(`  Invalid default value for UUID column ${column.name}: ${value}`);
    return null;
  }
  
  if (typeStr === 'ENUM' || (column.enumValues && column.enumValues.length > 0)) {
    if (typeof value === 'string') return `'${value}'`;
    return `'${String(value)}'`;
  }
  
  if (typeStr === 'JSONB' || typeStr === 'JSON') {
    if (Array.isArray(value)) {
      if (value.length === 0) return "'[]'::jsonb";
      return `'${JSON.stringify(value)}'::jsonb`;
    }
    if (typeof value === 'object' && value !== null) {
      if (Object.keys(value).length === 0) return "'{}'::jsonb";
      return `'${JSON.stringify(value)}'::jsonb`;
    }
    if (typeof value === 'string') {
      if (value === '[]' || value === '{}') return `'${value}'::jsonb`;
      return `'${value}'::jsonb`;
    }
    return null;
  }
  
  if (typeStr.includes('TIMESTAMP') || typeStr === 'DATE') {
    if (isNow(value)) return 'CURRENT_TIMESTAMP';
    if (typeof value === 'string') return `'${value}'`;
    return null;
  }
  
  if (typeStr === 'BOOLEAN') {
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'string') {
      const str = value.toLowerCase();
      if (str === 'true' || str === 'false') return str;
      if (str === '1' || str === '0') return str === '1' ? 'true' : 'false';
    }
    if (typeof value === 'number') return value ? 'true' : 'false';
    return String(value);
  }
  
  if (typeStr === 'INTEGER' || typeStr === 'BIGINT' || typeStr === 'SMALLINT') {
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return `'${value}'`;
    return String(value);
  }
  
  if (typeStr === 'TEXT' || typeStr.includes('VARCHAR') || typeStr === 'STRING') {
    if (typeof value === 'string') return `'${value}'`;
    return `'${String(value)}'`;
  }
  
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value === 'object' && value !== null) {
    if (Array.isArray(value)) {
      if (value.length === 0) return "'[]'::jsonb";
      return `'${JSON.stringify(value)}'::jsonb`;
    }
    if (Object.keys(value).length === 0) return "'{}'::jsonb";
    return `'${JSON.stringify(value)}'::jsonb`;
  }
  
  return String(value);
}

export function normalizeColumnForSerialization(column) {
  const normalized = {
    name: column.field || column.name,
    type: column.type || column.dataType || 'TEXT',
    allowNull: column.allowNull !== false,
    primaryKey: column.primaryKey || false,
    autoIncrement: column.autoIncrement || false,
    unique: column.unique || false,
    propertyName: column.name
  };
  
  if (column.values && column.values.length > 0) {
    normalized.enumValues = column.values;
    normalized.enumName = column.enumName || `${column.table || 'table'}_${normalized.name}_enum`;
    normalized.type = 'ENUM';
  }
  
  if (column.defaultValue !== undefined && column.defaultValue !== null) {
    const defaultVal = serializeDefaultValue({
      ...normalized,
      defaultValue: column.defaultValue
    });
    if (defaultVal !== null) {
      normalized.defaultValue = defaultVal;
    }
  }
  
  return normalized;
}

export function getColumnTypeSQL(column) {
  if (column.enumValues && column.enumValues.length > 0) {
    return column.enumName || `${column.table || 'table'}_${column.name}_enum`;
  }
  return serializeColumnType(column);
}

export function getColumnDefinitionSQL(column) {
  const type = getColumnTypeSQL(column);
  let def = `${column.name} ${type}`;
  
  if (!column.allowNull) def += ' NOT NULL';
  if (column.defaultValue && column.defaultValue !== null) def += ` DEFAULT ${column.defaultValue}`;
  if (column.primaryKey) def += ' PRIMARY KEY';
  if (column.autoIncrement) def += ' GENERATED BY DEFAULT AS IDENTITY';
  
  return def;
}