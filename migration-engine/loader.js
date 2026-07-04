import { normalizeModel } from './schema-normalizer.js';

function loadModels(sequelize) {
  const models = {};
  
  const modelNames = Object.keys(sequelize.models);
  
  if (modelNames.length === 0) {
    console.warn('  No models found in sequelize.models.');
    console.warn(' Make sure models are defined and imported before calling the migration engine.');
    return models;
  }
  
  console.log(` Found ${modelNames.length} model(s): ${modelNames.join(', ')}`);
  
  for (const [name, model] of Object.entries(sequelize.models)) {
    try {
      console.log(`   Processing model: ${name}`);
      
      // Normalize the model - this handles all Sequelize-specific details
      const normalized = normalizeModel(model);
      
      models[name] = normalized;
      
      console.log(`   Model ${name} loaded successfully (${Object.keys(normalized.columns).length} columns)`);
    } catch (error) {
      console.error(`   Error loading model ${name}:`, error.message);
      console.error('  Stack:', error.stack);
    }
  }
  
  return models;
}

export { loadModels };