(async () => {
  const c = new Mongo('mongodb://mongo:27017/?directConnection=true');
  await c.getDB('admin').auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD);
  try { const config = await c.getDB('admin').runCommand({ replSetGetConfig: 1 });
    if (config.config._id !== 'access-rs') throw new Error('Replica set inesperado');
  } catch (e) {
    if (e.code !== 94) throw e;
    await c.getDB('admin').runCommand({ replSetInitiate: { _id: 'access-rs', members: [{ _id: 0, host: 'mongo:27017' }] } });
  }
  for (let i=0; i<60; i++) {
    if ((await c.getDB('admin').runCommand({ hello: 1 })).isWritablePrimary) { print('Replica set listo; datos conservados.'); return; }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('No se eligio PRIMARY');
})().catch(() => { print('No se pudo inicializar replica set; diagnostico sensible omitido.'); quit(1); });
