import { createApp, ref, onMounted, onUnmounted, h } from 'vue';
import './style.css';
import { VisitPatterns } from './VisitPatterns';
import { GenerativeReports } from './GenerativeReports';
import { MonitoringAlerts } from './MonitoringAlerts';
let app;
export async function bootstrap() {}
export async function mount({domElement, session}) {
  app=createApp({setup(){
    const occupancy=ref(null), updated=ref(null), loading=ref(false), error=ref('');
    let timer, controller;
    async function refresh(){
      if(loading.value)return;
      loading.value=true;error.value='';controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),10000);
      try {
        const token=await session.accessToken();
        const response=await fetch('/api/analitica/ocupacion',{headers:{Authorization:'Bearer '+token},signal:controller.signal});
        if(!response.ok)throw new Error();
        const body=await response.json();
        if(!Number.isInteger(body.ocupacion)||body.ocupacion<0)throw new Error();
        occupancy.value=body.ocupacion;updated.value=new Date();
      }catch {error.value='No se pudo actualizar la ocupación. El último valor puede estar desactualizado.';}
      finally {clearTimeout(timeout);loading.value=false;}
    }
    onMounted(()=>{refresh();timer=setInterval(refresh,5000);});
    onUnmounted(()=>{clearInterval(timer);controller?.abort();});
    return()=>h('section',{class:'analytics-panel'},[
      h('p',{class:'analytics-kicker'},'BIBLIOTECA · ANALÍTICA Y REPORTES'),h('h1','Ocupación y Estadísticas'),
      h('p','Personas actualmente dentro de la biblioteca con ingreso confirmado.'),
      h('div',{class:'occupancy-card','aria-live':'polite'},[
        h('strong',{'data-testid':'occupancy-count'},occupancy.value===null?'—':String(occupancy.value)),
        h('span','visitas abiertas')]),
      loading.value?h('p',{role:'status'},'Actualizando ocupación…'):null,
      error.value?h('p',{role:'alert',class:'analytics-error'},error.value):null,
      h('p',{'data-testid':'occupancy-updated'},updated.value?'Actualizado: '+updated.value.toLocaleTimeString():'Sin actualización confirmada'),
      h('button',{onClick:refresh,disabled:loading.value},'Actualizar ocupación'),
      h(VisitPatterns,{session}),
      h(GenerativeReports,{session}),
      h(MonitoringAlerts,{session})
    ]);
  }});
  app.mount(domElement);
}
export async function unmount(){app?.unmount();app=undefined;}
