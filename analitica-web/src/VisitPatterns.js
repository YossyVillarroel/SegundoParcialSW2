import { h, ref, onMounted, onUnmounted } from 'vue';

export const VisitPatterns={props:['session'],setup(props){
  const result=ref(null),loading=ref(false),error=ref('');
  let controller,timer,alive=true;
  async function refresh(){
    if(loading.value)return;
    loading.value=true;error.value='';controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),45000);
    try{
      const token=await props.session.accessToken();
      const response=await fetch('/api/analitica/patrones-visitas',{headers:{Authorization:'Bearer '+token},signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw new Error();
      const body=await response.json();
      if(!['listo','datos_insuficientes'].includes(body.estado)||!Number.isInteger(body.visitas_validas)||body.visitas_validas<0||!Array.isArray(body.grupos))throw new Error();
      if(body.estado==='listo'&&(!Number.isInteger(body.k)||body.k<2||body.grupos.length!==body.k||!Number.isFinite(body.silhouette)||body.silhouette < -1||body.silhouette > 1||body.grupos.some(g=>!Number.isInteger(g.cantidad)||g.cantidad<1||!Number.isFinite(g.duracion_mediana_minutos)||!Array.isArray(g.dias_frecuentes)||!Array.isArray(g.horarios_frecuentes))||body.grupos.reduce((n,g)=>n+g.cantidad,0)!==body.visitas_validas))throw new Error();
      if(alive)result.value=body;
    }catch{if(alive)error.value='No se pudieron calcular los patrones de visitas. Vuelve a intentar; el conteo de ocupación sigue siendo independiente.';}
    finally{clearTimeout(timeout);if(alive)loading.value=false;}
  }
  onMounted(()=>{refresh();timer=setInterval(refresh,60000);});
  onUnmounted(()=>{alive=false;clearInterval(timer);controller?.abort();});
  return()=>h('section',{class:'visit-patterns','aria-label':'Patrones de visitas','data-testid':'visit-patterns'},[
    h('h2','Patrones de Asistencia'),
    h('p','Horarios pico, días de mayor afluencia, duración promedio de visita y grupos de frecuencia (sin datos personales).'),
    loading.value?h('p',{role:'status'},'Analizando patrones de asistencia…'):null,
    error.value?h('p',{role:'alert',class:'analytics-error','data-testid':'patterns-error'},error.value):null,
    !loading.value&&!error.value&&result.value?h('div',{'data-testid':'patterns-result','data-state':result.value.estado},[
      result.value.simulado?h('strong',{'data-testid':'patterns-simulated'},'DEMOSTRACIÓN: datos simulados'):null,
      h('p',{'data-testid':'patterns-count'},`Visitas analizadas: ${result.value.visitas_validas}`),
      h('p',{class:'patterns-source'},`${result.value.nota||''}`),
      result.value.estado==='datos_insuficientes'?h('p',{'data-testid':'patterns-insufficient'},`Aún no hay suficientes visitas cerradas para agrupar tendencias. ${result.value.motivo}`)
        :h('div',[
          h('p',{'data-testid':'patterns-metrics'},`Grupos de frecuencia identificados: ${result.value.k} · Índice de cohesión: ${result.value.silhouette.toFixed(2)}`),
          h('div',{class:'pattern-groups'},result.value.grupos.map(group=>h('article',{class:'pattern-group',key:group.grupo,'data-testid':'pattern-group'},[
            h('h3',`Grupo de frecuencia ${group.grupo}`),h('p',`${group.cantidad} visitas registradas`),
            h('p','Días de mayor afluencia: '+group.dias_frecuentes.map(d=>`${d.dia} (${d.cantidad})`).join(', ')),
            h('p','Horarios pico: '+group.horarios_frecuentes.map(t=>`${t.franja} (${t.cantidad})`).join(', ')),
            h('p',`Duración promedio de visita: ${group.duracion_mediana_minutos} minutos`)
          ])))
        ]),
      h('p',{class:'patterns-source'},'Registros excluidos del análisis: '+Object.entries(result.value.descartes||{}).map(([k,v])=>`${k.replaceAll('_',' ')}: ${v}`).join(' · '))
    ]):null,
    h('button',{onClick:refresh,disabled:loading.value},'Actualizar patrones')
  ]);
}};
