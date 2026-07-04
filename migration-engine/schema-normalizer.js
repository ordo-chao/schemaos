import { DataTypes } from 'sequelize';

function normalizeDefaultForSchema(value, type) {
  if (value === null || value === undefined) {
    return null;
  }
  
  // Skip function defaults - they can't be serialized
  if (typeof value === 'function') {
    const fnStr = value.toString();
    if (fnStr.includes('UUIDV4') || fnStr.includes('uuid')) {
      return 'gen_random_uuid()';
    }
    if (fnStr.includes('NOW') || fnStr.includes('timestamp')) {
      return 'CURRENT_TIMESTAMP';
    }
    console.warn(`  Cannot serialize function default: ${fnStr.substring(0, 50)}...`);
    return null;
  }
  
  // Handle UUIDV4 string
  if (typeof value === 'string') {
    if (value === 'UUIDV4' || value === 'UUIDV1') {
      return 'gen_random_uuid()';
    }
    if (value === 'NOW' || value === 'CURRENT_TIMESTAMP') {
      return 'CURRENT_TIMESTAMP';
    }
    if (value === '[]') return "'[]'::jsonb";
    if (value === '{}') return "'{}'::jsonb";
    return `'${value}'`;
  }
  
  // Handle arrays
  if (Array.isArray(value)) {
    if (value.length === 0) return "'[]'::jsonb";
    return `'${JSON.stringify(value)}'::jsonb`;
  }
  
  // Handle objects
  if (typeof value === 'object') {
    if (Object.keys(value).length === 0) return "'{}'::jsonb";
    return `'${JSON.stringify(value)}'::jsonb`;
  }
  
  // Handle booleans
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  
  // Handle numbers
  if (typeof value === 'number') {
    return String(value);
  }
  
  return String(value);
}

export function normalizeModel(model) {
  const tableName = model.getTableName();
  const options = model.options || {};
  const attributes = model.getAttributes();
  
  const timestampFields = getTimestampFields(model);
  
  const columns = {};
  const indexes = [];
  const associations = {};
  
  for (const [propertyName, attribute] of Object.entries(attributes)) {
    let dbName = attribute.field || attribute.fieldName || propertyName;
    
    if (timestampFields[propertyName]) {
      dbName = timestampFields[propertyName];
    }
    
    const normalized = normalizeColumn(propertyName, attribute, dbName);
    columns[dbName] = normalized;
  }
  
  if (model._indexes) {
    for (const idx of model._indexes || []) {
      const indexFields = Array.isArray(idx.fields) ? idx.fields : [idx.fields];
      const fields = indexFields.map(f => {
        if (typeof f === 'string') {
          const attr = attributes[f];
          return attr ? (attr.field || attr.fieldName || f) : f;
        }
        return f.name || f.field || f;
      });
      
      indexes.push({
        name: idx.name || `${tableName}_${fields.join('_')}_idx`,
        fields: fields,
        unique: idx.unique || false,
        type: idx.type || 'BTREE'
      });
    }
  }
  
  if (model.associations) {
    for (const [name, assoc] of Object.entries(model.associations)) {
      associations[name] = {
        type: assoc.associationType,
        target: assoc.target.name,
        foreignKey: assoc.foreignKey,
        sourceKey: assoc.sourceKey,
        as: assoc.as
      };
    }
  }
  
  return {
    name: model.name,
    tableName: typeof tableName === 'string' ? tableName : tableName.tableName,
    columns,
    indexes,
    associations,
    timestamps: options.timestamps !== false,
    paranoid: options.paranoid || false,
    underscored: options.underscored || false,
    schema: options.schema || 'public'
  };
}

function getTimestampFields(model) {
  const options = model.options || {};
  const attributes = model.getAttributes();
  const timestampFields = {};
  
  if (options.timestamps !== false) {
    const createdAt = options.createdAt !== undefined ? options.createdAt : 'createdAt';
    if (createdAt !== false) {
      const attr = attributes[createdAt];
      if (attr) {
        timestampFields[createdAt] = attr.field || 
          (options.underscored ? 'created_at' : attr.fieldName || 'createdAt');
      }
    }
    
    const updatedAt = options.updatedAt !== undefined ? options.updatedAt : 'updatedAt';
    if (updatedAt !== false) {
      const attr = attributes[updatedAt];
      if (attr) {
        timestampFields[updatedAt] = attr.field || 
          (options.underscored ? 'updated_at' : attr.fieldName || 'updatedAt');
      }
    }
    
    if (options.paranoid) {
      const deletedAt = options.deletedAt !== undefined ? options.deletedAt : 'deletedAt';
      if (deletedAt !== false) {
        const attr = attributes[deletedAt];
        if (attr) {
          timestampFields[deletedAt] = attr.field || 
            (options.underscored ? 'deleted_at' : attr.fieldName || 'deletedAt');
        }
      }
    }
  }
  
  return timestampFields;
}

function normalizeColumn(propertyName, attribute, dbName) {
  const type = attribute.type;
  const normalizedType = normalizeType(type, attribute);
  
  let enumValues = null;
  if (type && type.values && type.values.length > 0) {
    enumValues = type.values;
  }
  
  const normalizedDefault = normalizeDefaultForSchema(attribute.defaultValue, type);
  
  return {
    name: dbName,
    propertyName: propertyName,
    type: normalizedType,
    rawType: type,
    allowNull: attribute.allowNull !== false,
    defaultValue: normalizedDefault,
    originalDefaultValue: attribute.defaultValue,
    primaryKey: attribute.primaryKey || false,
    autoIncrement: attribute.autoIncrement || false,
    unique: attribute.unique || false,
    values: enumValues,
    references: attribute.references ? {
      table: attribute.references.model,
      key: attribute.references.key || 'id'
    } : null
  };
}

function normalizeType(type, attribute) {
  if (!type) return 'TEXT';
  
  if (type instanceof DataTypes.STRING) {
    return type._length ? `VARCHAR(${type._length})` : 'VARCHAR(255)';
  }
  if (type instanceof DataTypes.INTEGER) return 'INTEGER';
  if (type instanceof DataTypes.BIGINT) return 'BIGINT';
  if (type instanceof DataTypes.BOOLEAN) return 'BOOLEAN';
  if (type instanceof DataTypes.DATE) return 'TIMESTAMP WITH TIME ZONE';
  if (type instanceof DataTypes.UUID) return 'UUID';
  if (type instanceof DataTypes.ENUM) return 'ENUM';
  if (type instanceof DataTypes.JSON) return 'JSONB';
  if (type instanceof DataTypes.ARRAY) {
    const inner = normalizeType(type.type);
    return `${inner}[]`;
  }
  if (type instanceof DataTypes.TEXT) return 'TEXT';
  if (type instanceof DataTypes.FLOAT) return 'FLOAT';
  if (type instanceof DataTypes.DECIMAL) return 'DECIMAL';
  if (type instanceof DataTypes.DATEONLY) return 'DATE';
  if (type instanceof DataTypes.TIME) return 'TIME';
  if (type instanceof DataTypes.GEOMETRY) return 'GEOMETRY';
  if (type instanceof DataTypes.JSONB) return 'JSONB';
  if (type instanceof DataTypes.BLOB) return 'BYTEA';
  if (type instanceof DataTypes.CHAR) {
    return type._length ? `CHAR(${type._length})` : 'CHAR';
  }
  
  const typeStr = type.toString();
  if (typeStr.includes('DataTypes.')) {
    return typeStr.replace('DataTypes.', '').toUpperCase();
  }
  
  return typeStr.toUpperCase();
}