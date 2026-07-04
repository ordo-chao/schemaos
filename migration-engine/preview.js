import chalk from 'chalk';

function previewChanges(ir) {
  console.log('\n' + chalk.cyan('─'.repeat(50)));
  console.log(chalk.bold.cyan(' Migration Preview'));
  console.log(chalk.cyan('─'.repeat(50)) + '\n');
  
  const operations = ir.getOperations();
  
  if (operations.length === 0) {
    console.log(chalk.gray('No operations to preview'));
    return;
  }
  
  for (const op of operations) {
    const action = op.type.replace('_', ' ');
    console.log(chalk.yellow(`  ${action} on ${op.table || 'schema'}`));
    if (op.column) {
      console.log(chalk.gray(`    └─ ${typeof op.column === 'string' ? op.column : op.column.name}`));
    }
  }
  
  console.log('\n' + chalk.cyan('─'.repeat(50)) + '\n');
}

export { previewChanges };