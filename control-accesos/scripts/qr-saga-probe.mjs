// Se ejecuta en el contenedor por el smoke. Datos privados solo por stdin.
import { MongoClient } from 'mongodb';
import { MongoQrSagaStore } from './dist/src/adapters/out/mongo/qr-saga.repository.js';
import { SpringQrParticipant } from './dist/src/adapters/out/graphql/qr-participant.gateway.js';
import { SpringMemberGateway } from './dist/src/adapters/out/graphql/member.gateway.js';
import { QrSagaOrchestrator, SagaPending, SagaDefinitiveFailure } from './dist/src/application/qr-saga.js';
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const input=JSON.parse(raw);raw='';
const store=new MongoQrSagaStore(new MongoClient(process.env.MONGODB_URI),process.env.MONGODB_DATABASE);
const real=new SpringQrParticipant(process.env.SPRING_QR_SAGA_URL);
const members=new SpringMemberGateway(process.env.SPRING_GRAPHQL_URL);
let lost=false, candidateHash;
const participant={
  status:async(...args)=>{if(lost)throw new SagaPending();return real.status(...args);},
  prepare:async(...args)=>{const state=await real.prepare(...args);if(input.mode==='lose-prepare'){lost=true;throw new SagaPending();}return state;},
  confirm:async(...args)=>{const state=await real.confirm(...args);if(input.mode==='lose-confirm'){lost=true;throw new SagaPending();}return state;},
  cancel:(...args)=>real.cancel(...args)
};
try{
  await store.onModuleInit();
  const engine=new QrSagaOrchestrator(store,participant,members,process.env.QR_SAGA_SECRET,async()=>{
    candidateHash=(await store.get(input.sagaId))?.newHash;
    if(input.mode==='fail-after-register')throw new SagaDefinitiveFailure();
  });
  let outcome;
  try{await engine.execute(input.sagaId,input.member,{reference:'saga-fixture',accessToken:input.token});outcome='returned';}
  catch(error){outcome=error.constructor.name;}
  const saved=await store.get(input.sagaId);const active=await store.activeHash(input.member);
  console.log(JSON.stringify({state:saved?.state,outcome,newHashPresent:!!saved?.newHash,
    oldStillActive:active===saved?.oldHash,candidateActive:!!candidateHash&&active===candidateHash}));
}finally{input.token=undefined;await store.onModuleDestroy();}
