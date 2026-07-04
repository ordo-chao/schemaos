import { QueryTypes } from 'sequelize';

async function loadDatabaseSchema(sequelize) {
  const schema = {};
  
  // Get all tables
  const tables = await getTables(sequelize);
  
  if (tables.length === 0) {
    console.log('  ℹ️  No tables found in database');
    return schema;
  }
  
  console.log(`  📊 Found ${tables.length} table(s): ${tables.join(', ')}`);
  
  for (const table of tables) {
    const columns = await getColumns(sequelize, table);
    const indexes = await getIndexes(sequelize, table);
    const foreignKeys = await getForeignKeys(sequelize, table);
    
    schema[table] = {
      columns,
      indexes,
      foreignKeys
    };
  }
  
  return schema;
}

async function getTables(sequelize) {
  const query = `
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public'
    AND table_type = 'BASE TABLE'
    AND table_name != 'SequelizeMeta'
  `;
  
  const results = await sequelize.query(query, { type: QueryTypes.SELECT });
  return results.map(r => r.table_name);
}

async function getColumns(sequelize, table) {
  // Simplified query without complex joins
  const query = `
    SELECT
      c.column_name,
      c.data_type,
      c.udt_name,
      c.column_default,
      c.is_nullable,
      (
        SELECT array_agg(enumlabel ORDER BY enumsortorder)
        FROM pg_enum
        WHERE enumtypid = (
          SELECT oid
          FROM pg_type
          WHERE typname = c.udt_name
        )
      ) AS enum_values
    FROM information_schema.columns c
    WHERE c.table_name = :table
      AND c.table_schema = 'public'
  `;
  
  const results = await sequelize.query(query, {
    type: QueryTypes.SELECT,
    replacements: { table }
  });
  
  // Debug: Log raw results for games table
  if (table === 'games') {
    console.log('  🔍 Raw enum data for games table:');
    console.dir(results, { depth: null });
  }
  
  const columns = {};
  for (const col of results) {
    // Determine if this is an enum column
    const isEnum = col.data_type === 'USER-DEFINED' && col.udt_name;
    
    // --- FIXED ENUM PARSING ---
    let enumValues = [];
    
    if (col.enum_values) {
      if (Array.isArray(col.enum_values)) {
        // Already an array
        enumValues = col.enum_values;
      } else if (typeof col.enum_values === 'string') {
        // Parse PostgreSQL array string: '{waiting,active,completed,cancelled}'
        enumValues = col.enum_values
          .replace(/^\{/, '')  // Remove opening {
          .replace(/\}$/, '')  // Remove closing }
          .split(',')          // Split by comma
          .map(v => v.trim())  // Trim whitespace
          .filter(Boolean);    // Remove empty strings
      }
    }
    
    // Debug: Log what we parsed
    if (isEnum) {
      console.log(`    📝 Enum column "${col.column_name}":`);
      console.log(`       Raw value: ${col.enum_values}`);
      console.log(`       Parsed array: [${enumValues.join(', ') || 'empty'}]`);
      console.log(`       Array length: ${enumValues.length}`);
    }
    
    // Get primary key info
    const pkQuery = `
      SELECT 1
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
      WHERE tc.table_name = :table
        AND tc.table_schema = 'public'
        AND tc.constraint_type = 'PRIMARY KEY'
        AND kcu.column_name = :column
    `;
    
    const pkResult = await sequelize.query(pkQuery, {
      type: QueryTypes.SELECT,
      replacements: { table, column: col.column_name }
    });
    
    const isPrimaryKey = pkResult.length > 0;
    
    // Store the column info
    columns[col.column_name] = {
      name: col.column_name,
      type: isEnum ? col.udt_name : col.data_type.toUpperCase(),
      dataType: col.data_type,
      udtName: col.udt_name,
      allowNull: col.is_nullable === 'YES',
      defaultValue: col.column_default,
      isEnum: isEnum,
      is_primary_key: isPrimaryKey,
      enumValues: enumValues
    };
  }
  
  return columns;
}

async function getIndexes(sequelize, table) {
  const query = `
    SELECT 
      i.relname as index_name,
      a.attname as column_name,
      ix.indisunique as is_unique,
      ix.indisprimary as is_primary
    FROM pg_class t
    JOIN pg_index ix ON t.oid = ix.indrelid
    JOIN pg_class i ON i.oid = ix.indexrelid
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
    WHERE t.relname = :table
    AND t.relkind = 'r'
    AND i.relname NOT LIKE 'pg_%'
    AND i.relname NOT LIKE 'sql_%'
  `;
  
  const results = await sequelize.query(query, {
    type: QueryTypes.SELECT,
    replacements: { table }
  });
  
  const indexes = {};
  for (const idx of results) {
    if (!indexes[idx.index_name]) {
      indexes[idx.index_name] = {
        name: idx.index_name,
        fields: [],
        unique: idx.is_unique,
        isPrimary: idx.is_primary
      };
    }
    indexes[idx.index_name].fields.push(idx.column_name);
  }
  
  return Object.values(indexes);
}

async function getForeignKeys(sequelize, table) {
  const query = `
    SELECT
      tc.constraint_name,
      kcu.column_name,
      ccu.table_name AS foreign_table_name,
      ccu.column_name AS foreign_column_name
    FROM information_schema.table_constraints AS tc
    JOIN information_schema.key_column_usage AS kcu
      ON tc.constraint_name = kcu.constraint_name
    JOIN information_schema.constraint_column_usage AS ccu
      ON ccu.constraint_name = tc.constraint_name
    WHERE tc.constraint_type = 'FOREIGN KEY'
    AND tc.table_name = :table
    AND tc.table_schema = 'public'
  `;
  
  const results = await sequelize.query(query, {
    type: QueryTypes.SELECT,
    replacements: { table }
  });
  
  const fks = {};
  for (const fk of results) {
    if (!fks[fk.constraint_name]) {
      fks[fk.constraint_name] = {
        name: fk.constraint_name,
        column: fk.column_name,
        foreignTable: fk.foreign_table_name,
        foreignColumn: fk.foreign_column_name
      };
    }
  }
  
  return Object.values(fks);
}

export { loadDatabaseSchema };