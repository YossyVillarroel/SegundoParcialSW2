const { createLocalAccount, runWorker } = require('./create-local-admin.cjs');
const createLocalOperator = (api, input) => createLocalAccount(api, input, 'OPERADOR');
module.exports = { createLocalOperator };
if (require.main === module) runWorker(createLocalOperator);
