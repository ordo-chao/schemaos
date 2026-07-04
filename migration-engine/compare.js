// Internal migration tables that should never be compared
const INTERNAL_TABLES = new Set([
  'sequelizemigrations',
  'sequelize_meta',
  'SequelizeMeta',
  'SequelizeMigrations',
  'sequelize_migrations',
  '_migrations',
  'schema_migrations',
  'schemaMigrations',
  'atlas_schema_revisions',
  'flyway_schema_history',
  'knex_migrations',
  'knex_migrations_lock',
  'typeorm_metadata',
  'migrations'
]);

function compareSchemas(models, dbSchema) {
  const changes = [];
  
  if (Object.keys(models).length === 0) {
    console.log('No models to compare');
    return changes;
  }
  
  console.log(`Comparing ${Object.keys(models).length} models with database...`);
  
  for (const [modelName, model] of Object.entries(models)) {
    const tableName = model.tableName;
    const dbTable = dbSchema[tableName];
    
    if (INTERNAL_TABLES.has(tableName.toLowerCase())) {
      console.log(`Skipping internal table: ${tableName}`);
      continue;
    }
    
    if (!dbTable) {
      console.log(`Table "${tableName}" does not exist - will be created`);
      changes.push({
        action: 'CREATE_TABLE',
        table: tableName,
        model: model
      });
      continue;
    }
    
    console.log(`Table "${tableName}" exists, checking differences...`);
    
    const comparison = compareTableStructure(model, dbTable);
    
    if (comparison.isIdentical) {
      console.log(`Table "${tableName}" is already up to date`);
      continue;
    }
    
    if (comparison.needsRecreate) {
      console.log(`Table "${tableName}" needs to be recreated`);
      changes.push({
        action: 'DROP_TABLE',
        table: tableName,
        confirm: true
      });
      changes.push({
        action: 'CREATE_TABLE',
        table: tableName,
        model: model
      });
    } else {
      console.log(`Table "${tableName}" has minor differences`);
      changes.push(...comparison.changes);
    }
  }
  
  for (const [tableName] of Object.entries(dbSchema)) {
    if (INTERNAL_TABLES.has(tableName.toLowerCase())) {
      continue;
    }
    const exists = Object.values(models).some(m => m.tableName === tableName);
    if (!exists && !tableName.startsWith('Sequelize')) {
      console.log(`Table "${tableName}" exists in DB but not in models`);
      changes.push({
        action: 'DROP_TABLE',
        table: tableName,
        tableExists: true,
        confirm: true
      });
    }
  }
  
  return changes;
}

function compareTableStructure(model, dbTable) {
  const modelColumns = model.columns;
  const dbColumns = dbTable.columns;
  
  let needsRecreate = false;
  const changes = [];
  let isIdentical = true;
  
  console.log(`\nDetailed comparison for table: ${model.tableName}`);
  
  const renamedColumns = detectRenamedColumns(modelColumns, dbColumns);
  for (const [dbName, modelName] of Object.entries(renamedColumns)) {
    console.log(` Column "${dbName}" renamed to "${modelName}" - will rename`);
    isIdentical = false;
    changes.push({
      action: 'RENAME_COLUMN',
      table: model.tableName,
      oldName: dbName,
      newName: modelName,
      confirm: false
    });
  }
  
  for (const [colName, colDef] of Object.entries(modelColumns)) {
    if (Object.values(renamedColumns).includes(colName)) continue;
    
    if (!dbColumns[colName]) {
      isIdentical = false;
      console.log(`    Column "${colName}" missing in database - will be added`);
      changes.push({
        action: 'ADD_COLUMN',
        table: model.tableName,
        column: colDef
      });
      continue;
    }
    
    const dbCol = dbColumns[colName];
    
    const modelType = normalizeTypeForComparison(colDef.type);
    const dbType = normalizeTypeForComparison(dbCol.type);
    
    if (modelType !== dbType) {
      const isModelEnum = colDef.values && colDef.values.length > 0;
      const isDbEnum = dbCol.isEnum || dbType.includes('enum') || dbCol.type.includes('ENUM');
      
      console.log(`       Type mismatch for column "${colName}":`);
      console.log(`       Model type: ${modelType} (${colDef.type})`);
      console.log(`       DB type: ${dbType} (${dbCol.type})`);
      console.log(`       Is model enum: ${isModelEnum}`);
      console.log(`       Is DB enum: ${isDbEnum}`);
      
      if (isModelEnum && isDbEnum) {
        const modelEnumValues = Array.isArray(colDef.values) ? colDef.values : [];
        const dbEnumValues = Array.isArray(dbCol.enumValues) ? dbCol.enumValues : [];
        
        console.log(`       Model enum values: [${modelEnumValues.join(', ') || 'empty'}]`);
        console.log(`       DB enum values: [${dbEnumValues.join(', ') || 'empty'}]`);
        
        if (arraysEqual(modelEnumValues, dbEnumValues)) {
          console.log(`        Enum values match - treating as equivalent`);
        } else {
          console.log(`        Enum values differ - table needs recreation`);
          console.log(`          Model: ${modelEnumValues.length} values, DB: ${dbEnumValues.length} values`);
          needsRecreate = true;
          isIdentical = false;
        }
      } else if (isModelEnum || isDbEnum) {
        console.log(`        One is enum, other is not - table needs recreation`);
        needsRecreate = true;
        isIdentical = false;
      } else if (areTypesEquivalent(modelType, dbType)) {
        console.log(`        Types are equivalent - treating as match`);
      } else {
        console.log(`        Types are different - table needs recreation`);
        needsRecreate = true;
        isIdentical = false;
      }
    } else {
      console.log(`    Type match for column "${colName}": ${modelType} (${colDef.type})`);
    }
    
    if (colDef.primaryKey && !dbCol.is_primary_key) {
      console.log(`    Primary key mismatch for column "${colName}":`);
      console.log(`       Model: ${colDef.primaryKey}, DB: ${dbCol.is_primary_key}`);
      needsRecreate = true;
      isIdentical = false;
    }
    
    if (!colDef.primaryKey && colDef.allowNull !== dbCol.allowNull) {
      console.log(`     Nullable mismatch for column "${colName}":`);
      console.log(`       Model: ${colDef.allowNull}, DB: ${dbCol.allowNull}`);
      isIdentical = false;
      changes.push({
        action: 'ALTER_NULLABLE',
        table: model.tableName,
        column: colDef,
        oldAllowNull: dbCol.allowNull
      });
    }
    
    // Check default values - properly normalized
    if (!colDef.primaryKey && colDef.defaultValue !== undefined && colDef.defaultValue !== null) {
      const modelDefault = normalizeDefaultValueForComparison(colDef.defaultValue);
      const dbDefault = normalizeDefaultValueForComparison(dbCol.defaultValue);
      
      if (modelDefault === null && dbDefault === null) {
        // Both null - no change
      } else if (modelDefault === null || dbDefault === null) {
        console.log(`      Default value mismatch for column "${colName}":`);
        console.log(`       Model: ${modelDefault || 'null'}`);
        console.log(`       DB: ${dbDefault || 'null'}`);
        isIdentical = false;
        changes.push({
          action: 'ALTER_DEFAULT',
          table: model.tableName,
          column: colDef,
          oldDefault: dbCol.defaultValue
        });
      } else if (modelDefault !== dbDefault) {
        console.log(`      Default value mismatch for column "${colName}":`);
        console.log(`       Model: ${modelDefault}`);
        console.log(`       DB: ${dbDefault}`);
        isIdentical = false;
        changes.push({
          action: 'ALTER_DEFAULT',
          table: model.tableName,
          column: colDef,
          oldDefault: dbCol.defaultValue
        });
      }
    }
  }
  
  for (const [colName] of Object.entries(dbColumns)) {
    if (renamedColumns[colName]) continue;
    
    if (!modelColumns[colName]) {
      console.log(`     Extra column "${colName}" in database - will be dropped`);
      isIdentical = false;
      if (!dbColumns[colName].is_primary_key) {
        changes.push({
          action: 'DROP_COLUMN',
          table: model.tableName,
          column: { name: colName },
          confirm: true
        });
      }
    }
  }
  
  const modelIndexes = model.indexes || [];
  const dbIndexes = dbTable.indexes || [];
  
  
  for (const idx of modelIndexes) {
    const exists = dbIndexes.some(dbIdx => {
      const fieldsMatch = arraysEqual(dbIdx.fields, idx.fields);
      const uniqueMatch = dbIdx.unique === idx.unique;
      return fieldsMatch && uniqueMatch;
    });
    
    if (!exists) {
      console.log(`    Index missing in DB: ${idx.name || idx.fields.join('_')} (unique: ${idx.unique})`);
      isIdentical = false;
      changes.push({
        action: 'ADD_INDEX',
        table: model.tableName,
        index: idx
      });
    }
  }
  
  for (const dbIdx of dbIndexes) {
    if (dbIdx.name.includes('pkey')) continue;
    if (dbIdx.name.startsWith('pg_')) continue;
    
    const exists = modelIndexes.some(idx => {
      const fieldsMatch = arraysEqual(idx.fields, dbIdx.fields);
      const uniqueMatch = idx.unique === dbIdx.unique;
      return fieldsMatch && uniqueMatch;
    });
    
    if (!exists) {
      console.log(`    Extra index in DB: ${dbIdx.name} (unique: ${dbIdx.unique})`);
      isIdentical = false;
      changes.push({
        action: 'DROP_INDEX',
        table: model.tableName,
        index: dbIdx,
        confirm: true
      });
    }
  }
  
  console.log(`     Final result: isIdentical=${isIdentical}, needsRecreate=${needsRecreate}`);
  console.log(`     Changes: ${changes.length}`);
  
  return {
    isIdentical,
    needsRecreate,
    changes
  };
}

function detectRenamedColumns(modelColumns, dbColumns) {
  const renames = {};
  const modelNames = Object.keys(modelColumns);
  const dbNames = Object.keys(dbColumns);
  
  for (const dbName of dbNames) {
    if (modelColumns[dbName]) continue;
    
    const normalizedDb = normalizeColumnName(dbName);
    for (const modelName of modelNames) {
      const normalizedModel = normalizeColumnName(modelName);
      if (normalizedDb === normalizedModel && normalizedDb !== '') {
        renames[dbName] = modelName;
        break;
      }
    }
  }
  
  return renames;
}

function normalizeColumnName(name) {
  return name.replace(/_/g, '').toLowerCase();
}

function normalizeTypeForComparison(type) {
  if (!type) return '';
  return String(type)
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/with time zone/g, '')
    .replace(/without time zone/g, '')
    .replace(/character varying/g, 'varchar')
    .replace(/timestamp/g, 'timestamp')
    .trim();
}

function areTypesEquivalent(type1, type2) {
  const t1 = normalizeTypeForComparison(type1);
  const t2 = normalizeTypeForComparison(type2);
  
  if (t1.includes('timestamp') && t2.includes('timestamp')) return true;
  if (t1.includes('enum') && t2.includes('enum')) return true;
  if ((t1.includes('uuid') && t2.includes('varchar')) || 
      (t1.includes('varchar') && t2.includes('uuid'))) return true;
  
  return t1 === t2;
}

function normalizeDefaultValueForComparison(value) {
  if (value === null || value === undefined) return null;
  
  let str = String(value);
  
  // Handle PostgreSQL type casts like 'waiting'::games_status_enum
  str = str.replace(/::[\w"]+/g, '');
  
  // Remove quotes
  str = str.replace(/^'/, '').replace(/'$/, '');
  
  // Handle JSONB defaults - remove ::jsonb
  str = str.replace(/::jsonb/g, '');
  
  // Handle special values
  const normalized = str.toLowerCase().trim();
  if (normalized.includes('uuid') || 
      normalized.includes('gen_random_uuid') || 
      normalized.includes('uuid_generate_v4')) {
    return 'uuid';
  }
  if (normalized.includes('now') || 
      normalized.includes('current_timestamp') || 
      normalized.includes('clock_timestamp')) {
    return 'timestamp';
  }
  
  // For empty array/object, normalize to '[]' or '{}'
  if (str === '' || str === '[]' || str === '{}') {
    return str;
  }
  
  return str.trim();
}

function arraysEqual(a, b) {
  if (!a || !b) return a === b || (!a && !b);
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

export { compareSchemas };