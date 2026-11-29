/* Sem dependências externas. Os cálculos clínicos permanecem no modelo Power BI. */
'use strict';
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numberBR = value => value === null || value === undefined || value === '' ? null : typeof value === 'number' ? value : Number(String(value).replace(/\./g,'').replace(',','.').replace('%','').trim());
const fmt = value => value === null || value === undefined || value === '' ? '—' : new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0}).format(Number(value));
const pct = value => value === null || value === undefined || value === '' ? '—' : new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value));
const shades = ['#24545C','#247F8A','#62A4AC','#A8CDD1'];
const indicatorNames = ['Primeira consulta','Tratamento concluído','Taxa de exodontias','Escovação supervisionada','Procedimentos preventivos','Tratamento atraumático'];
const ceoCodes = ['BAS_TOTAL','BAS_RESTAURADORES','ENDO_TOTAL','ENDO_RAIZES','PERIO_TOTAL','CIR_TOTAL'];
const ceoNames = ['Básicos','Restauradores','Endodontia','Três ou mais raízes','Periodontia','Cirurgia'];
let base={schemaVersion:1,updatedAt:null,records:[]}, current=null, demonstrating=false;
function validate(input){
  if(input?.schemaVersion!==1||!Array.isArray(input.records))throw new Error('Formato inválido. Use a base JSON do portal ou o CSV da consulta fornecida.');
  if(input.records.length>20000)throw new Error('A base excede o limite de registros.');
  const seen=new Set();
  for(const r of input.records){
    if(!/^\d{6,7}$/.test(String(r.ibge))||typeof r.municipio!=='string'||!Number.isInteger(r.ano)||r.ano<2000||r.ano>2100||![1,2,3].includes(r.quadrimestre)||typeof r.equipe!=='string'||!Array.isArray(r.rows))throw new Error('Há um registro com identificação incompleta ou período inválido.');
    const k=[r.ibge,r.ano,r.quadrimestre,r.equipe].join('|');if(seen.has(k))throw new Error('Há documentos duplicados para município, período e equipe.');seen.add(k);
    for(const row of r.rows){if(typeof row.Secao!=='string'||typeof row.Item!=='string')throw new Error('Uma linha não informa Secao e Item.');for(const col of ['Valor','Numerador','Denominador','Resultado'])if(typeof row[col]==='number'&&!Number.isFinite(row[col]))throw new Error('Valor numérico inválido.');}
    if(!r.rows.some(x=>x.Secao==='geral')||!r.rows.some(x=>x.Secao==='presenca'))throw new Error('Faltam os dados gerais ou a identificação dos serviços.');
  }return input;
}
function parseRawNumber(value){
  if(value === '' || value === null || value === undefined)return null;
  if(typeof value === 'number')return Number.isFinite(value)?value:null;
  const text=String(value).trim();
  const normalized=text.includes(',')?text.replace(/\./g,'').replace(',','.'):text;
  const parsed=Number(normalized);
  return text!==''&&Number.isFinite(parsed)?parsed:null;
}
function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');const first=text.split(/\r?\n/,1)[0];const sep=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':',';
  const rows=[];let row=[],cell='',quote=false;
  for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){cell+='"';i++;}else quote=!quote;}else if(c===sep&&!quote){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell='';}else cell+=c;}
  if(quote)throw new Error('CSV com aspas não fechadas.');row.push(cell);if(row.some(Boolean))rows.push(row);
  const headers=(rows.shift()||[]).map(x=>x.replace(/^.*\[([^\]]+)\]$/,'$1').trim());
  for(const key of ['IBGE','Municipio','Ano','Quadrimestre','Equipe','Secao','Item'])if(!headers.includes(key))throw new Error('CSV sem a coluna '+key+'. Use a consulta de exportação do portal.');
  const records=new Map();
  for(const values of rows){if(values.length!==headers.length)throw new Error('CSV com quantidade de colunas inconsistente.');const obj=Object.fromEntries(headers.map((h,i)=>[h,values[i]]));const key=[obj.IBGE,obj.Ano,obj.Quadrimestre,obj.Equipe].join('|');if(!records.has(key))records.set(key,{ibge:obj.IBGE,municipio:obj.Municipio,ano:Number(obj.Ano),quadrimestre:Number(obj.Quadrimestre),equipe:obj.Equipe,rows:[]});const r={};for(const h of ['Secao','Item','Mes','Ordem','Numerador','Denominador','Resultado','Conceito','Valor','Texto'])r[h]=obj[h]??'';for(const h of ['Ordem','Valor','Resultado'])if(r[h]!==''&&parseRawNumber(r[h])!==null)r[h]=parseRawNumber(r[h]);records.get(key).rows.push(r);}
  return {schemaVersion:1,updatedAt:new Date().toISOString(),records:[...records.values()]};
}
function options(id,values,old){const el=$(id);el.replaceChildren(...values.map(([value,label])=>new Option(label,value)));el.disabled=!values.length;if(values.some(x=>String(x[0])===old))el.value=old;}
function populate(changed='all'){
  const old=Object.fromEntries(['municipio','ano','quadrimestre','equipe'].map(k=>[k,$(k).value]));
  if(changed==='all')options('municipio',[...new Map(base.records.map(r=>[r.ibge,r.municipio])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')),old.municipio);
  let filtered=base.records.filter(r=>r.ibge===$('municipio').value);
  options('ano',[...new Set(filtered.map(r=>r.ano))].sort((a,b)=>b-a).map(a=>[a,a]),old.ano);
  filtered=filtered.filter(r=>r.ano===Number($('ano').value));
  options('quadrimestre',[...new Set(filtered.map(r=>r.quadrimestre))].sort().map(q=>[q,q+'º quadrimestre']),old.quadrimestre);
  filtered=filtered.filter(r=>r.quadrimestre===Number($('quadrimestre').value));
  options('equipe',[...new Set(filtered.map(r=>r.equipe))].sort((a,b)=>a===''?-1:b===''?1:a.localeCompare(b,'pt-BR')).map(e=>[e,e||'Todas as equipes']),old.equipe);
  current=filtered.find(r=>r.equipe===$('equipe').value)||null;render();
}
function rows(section){return (current?.rows||[]).filter(r=>r.Secao===section);}
function get(section,item){return rows(section).find(r=>r.Item===item);}
function text(section,item){return get(section,item)?.Texto||'—';}
function present(service){const r=get('presenca',service);return r&&Number(r.Valor)===1;}
function header(page,subtitle){return `<div class="sheet-top"><span>SAÚDE BUCAL · ALAGOAS</span><span>${page} / 2</span></div><h2>Relatório situacional municipal</h2><div class="subtitle">${subtitle}</div>${demonstrating?'<div class="demo-stamp">EXEMPLO DE DIAGRAMAÇÃO · DADOS FICTÍCIOS</div>':''}`;}
function footer(){return `<div class="sheet-footer"><span>Fontes: Ministério da Saúde · CNES · Cadastros de referência<br>Metodologia eSB: NT nº 8/2026 · Bases: ${esc(base.updatedAt?new Date(base.updatedAt).toLocaleDateString('pt-BR'):'não informada')}</span><span>Emissão: ${new Date().toLocaleDateString('pt-BR')}</span></div>`;}
function context(){return `<div class="context"><strong>${esc(current.municipio)}</strong><span>${current.quadrimestre}º quadrimestre / ${current.ano}</span></div>`;}
function legend(colors,labels){return `<div class="legend">${labels.map((m,i)=>`<span><i style="--color:${colors[i]}"></i>${esc(m)}</span>`).join('')}</div>`;}
function svg(content,label,width=400,height=120){return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">${content}</svg>`;}
function combo(data){
  const w=260,h=110,p=18,bottom=88,usable=65;const nums=data.map(r=>numberBR(r.Numerador)),dens=data.map(r=>numberBR(r.Denominador)),results=data.map(r=>numberBR(r.Resultado));
  if(![...nums,...dens,...results].some(v=>v!==null))return '<div class="absence">Sem dados no período</div>';
  const max=Math.max(1,...[...nums,...dens].filter(v=>v!==null)),maxR=Math.max(1,...results.filter(v=>v!==null));let out=`<path d="M${p},${bottom}H${w-3}" stroke="#dce8eb" fill="none"/>`;
  const step=(w-p-5)/4, points=[];
  data.forEach((r,i)=>{const x=p+step*(i+.5),a=nums[i],d=dens[i],v=results[i];if(d!==null)out+=`<rect x="${x-2}" y="${bottom-d/max*usable}" width="11" height="${d/max*usable}" fill="#A6CEE3"/>`;if(a!==null)out+=`<rect x="${x-13}" y="${bottom-a/max*usable}" width="11" height="${a/max*usable}" fill="#0070C0"/>`;if(v!==null){const y=bottom-v/maxR*usable;points.push([x,y]);out+=`<circle cx="${x}" cy="${y}" r="2.5" fill="#A67C00"/><text x="${x}" y="${Math.max(10,y-7)}" text-anchor="middle" font-size="8" fill="#41575d">${esc(r.Resultado)}</text>`;}else points.push(null);out+=`<text x="${x}" y="104" text-anchor="middle" font-size="8" fill="#637b80">${esc(String(r.Mes).split('/')[0])}</text>`;});
  let path='';points.forEach((p,i)=>{if(p)path+=(i&&points[i-1]?'L':'M')+p.join(',');});return svg(`<path d="${path}" stroke="#A67C00" stroke-width="1.6" fill="none"/>`+out,'Evolução mensal do numerador, denominador e resultado',w,h);
}
function indicator(code,index){const all=rows('indicador').filter(r=>r.Item===code),monthly=all.filter(r=>r.Mes!=='Consolidado').sort((a,b)=>a.Ordem-b.Ordem),cons=all.find(r=>r.Mes==='Consolidado');const cols=[...monthly,...(cons?[cons]:[])];return `<div class="indicator"><div class="indicator-label"><b>${code}</b>${indicatorNames[index]}</div><div class="indicator-body"><table><thead><tr><th></th>${cols.map(r=>`<th class="num">${esc(r.Mes)}</th>`).join('')}</tr></thead><tbody>${[['Numerador','Numerador'],['Denominador','Denominador'],['Resultado','Resultado'],['Conceito','Conceito']].map(([label,key])=>`<tr><td>${label}</td>${cols.map(r=>`<td class="num">${esc(r[key]!==''?r[key]:'—')}</td>`).join('')}</tr>`).join('')}</tbody></table><div class="scores">Peso: ${[2,2,2,1,2,1][index]} &nbsp; Nota: ${esc(get('nota',code)?.Texto||'—')}</div></div><div class="chart-box">${combo(monthly)}</div></div>`;}
function configuration(){const structures=['eSF','eAP','eSB 40h','eSB 20h / 30h','UOM'],states=['Credenciadas','Homologadas','Pagas'];return `<div class="reference">${esc(text('geral','financeira'))}</div><div class="config"><table><tr><th>Estrutura</th>${states.map(s=>`<th class="num">${s}</th>`).join('')}</tr>${structures.map(s=>`<tr><td>${s}</td>${states.map(t=>`<td class="num">${esc(get('estrutura',s+'|'+t)?.Texto||'—')}</td>`).join('')}</tr>`).join('')}</table><table><tr><th>Descrição</th><th class="num">Quantidade</th></tr>${rows('detalhe').map(r=>`<tr><td>${esc(r.Item)}</td><td class="num">${esc(r.Texto||'—')}</td></tr>`).join('')}</table></div><div class="presence"><span>CEO: ${present('CEO')?'Sim':'Não'}</span><span class="gold">LRPD: ${present('LRPD')?'Sim':'Não'}</span><span class="green">SESB: ${present('SESB')?'Sim':'Não'}</span></div>`;}
function monthNames(){return [0,1,2,3].map(i=>new Intl.DateTimeFormat('pt-BR',{month:'short',year:'numeric'}).format(new Date(current.ano,(current.quadrimestre-1)*4+i,1)).replace('.','').replace(' de ','/'));}
function ceo(){if(!present('CEO'))return '<div class="absence">Município sem o serviço</div>';let html=`<div class="ceo-identities"><table><thead><tr><th>Estabelecimento</th><th>Tipo</th><th>RCPD</th></tr></thead><tbody>${rows('cadastroCEO').map(r=>`<tr><td>${esc(r.Texto)}</td><td>${esc(r.Conceito)}</td><td>${esc(r.Mes)}</td></tr>`).join('')}</tbody></table></div>`;
  for(let i=0;i<6;i++){const code=ceoCodes[i],r=get('ceo',code)||{},monthly=rows('ceoMensal').filter(x=>x.Item===code).sort((a,b)=>a.Ordem-b.Ordem);const values=monthly.map(x=>x.Valor===''?null:Number(x.Valor));const total=values.reduce((a,b)=>a+(b??0),0);let x=0;let out='';monthly.forEach((m,j)=>{const v=values[j];if(v===null||v===0)return;const width=total>0?v/total*400:0;out+=`<rect x="${x}" y="8" width="${width}" height="31" fill="${shades[Math.max(0,Math.min(3,Number(m.Ordem)-1))]}" stroke="white" stroke-width="1.5"/>`;if(width>24)out+=`<text x="${x+width/2}" y="28" text-anchor="middle" font-size="12" fill="${Number(m.Ordem)===4?'#24545c':'white'}">${fmt(v)}</text>`;x+=width;});const a=r.Resultado===''||r.Resultado===undefined?null:Number(r.Resultado);const color=a===null?'#64748b':a<.5?'#C00000':a<.8?'#9C7500':'#548235';html+=`<div class="service-row"><div class="service-name">${ceoNames[i]}</div><div class="service-kpi"><div>Produção: <strong>${fmt(r.Valor)}</strong></div><div>Meta: <strong>${fmt(r.Denominador)}</strong></div><div>Alcance: <strong style="color:${color}">${pct(a)}</strong></div></div><div class="service-chart">${svg(out||'<text x="200" y="28" text-anchor="middle" font-size="12" fill="#64748b">Sem produção informada</text>','Produção mensal — '+ceoNames[i],400,48)}</div></div>`;}
  return html+legend(shades,monthNames())+'<div class="sheet-note">Restauradores e três ou mais raízes são componentes dos respectivos grupos. Verde a partir de 80% é sinalização de acompanhamento; a meta corresponde a 100%.</div>';
}
function monthly(section,color,limits=false){const data=rows(section).sort((a,b)=>a.Ordem-b.Ordem),w=690,h=152,left=limits?35:15,bottom=123,top=15,step=(w-left-10)/4;const lo=numberBR(get('lrpd','inferior')?.Valor),hi=numberBR(get('lrpd','superior')?.Valor);const max=Math.max(1,...data.map(r=>Number(r.Valor)||0),...(limits?[lo||0,hi||0]:[]))*1.18;let out=`<path d="M${left},${bottom}H${w}" stroke="#dce8eb"/>`;if(limits)for(const [v,c] of [[lo,'#64748b'],[hi,'#A67C00']])if(v!==null){const y=bottom-v/max*(bottom-top);out+=`<path d="M${left},${y}H${w}" stroke="${c}" stroke-dasharray="4 4"/><text x="${left-7}" y="${y+4}" text-anchor="end" font-size="11" fill="${c}">${fmt(v)}</text>`;}
  for(let i=0;i<4;i++){const r=data.find(r=>Number(r.Ordem)===i+1),x=left+step*(i+.5),v=!r||r.Valor===''?null:Number(r.Valor),bh=(v??0)/max*(bottom-top);let fill=color;if(limits&&r&&/^#[0-9a-f]{6}$/i.test(r.Conceito||''))fill=r.Conceito;if(v!==null){out+=`<rect x="${x-28}" y="${bottom-bh}" width="56" height="${bh}" rx="1.5" fill="${fill}"/><text x="${x}" y="${bottom-bh-5}" text-anchor="middle" font-size="11" fill="#334155">${fmt(v)}</text>`;}out+=`<text x="${x}" y="144" text-anchor="middle" font-size="11" fill="#64748b">${esc(monthNames()[i])}</text>`;}
  return svg(out,'Produção mensal',w,h);
}
function render(){
  $('empty').hidden=!!current;$('document').innerHTML='';$('print').disabled=!current||demonstrating;$('download-data').disabled=!base.records.length||demonstrating;
  if(!current){$('status').textContent='Nenhuma base de resultados publicada. Importe os dados para preencher o formulário.';return;}
  $('status').textContent=demonstrating?'Exemplo fictício para conferir a diagramação. A impressão e a exportação de dados estão desativadas.':`Documento disponível: ${current.municipio} · ${current.quadrimestre}º quadrimestre/${current.ano}. A seleção de equipe afeta somente os indicadores eSB.`;
  const first=`${header(1,'Dados gerais e indicadores')}<div class="section-title">01 &nbsp; DADOS GERAIS</div>${context()}<div class="stats">${[['Competência dos indicadores','competencia'],['Cobertura municipal','cobertura'],['População de referência','populacao']].map(([label,key])=>`<div class="stat"><small>${label}</small><strong>${esc(text('geral',key))}</strong></div>`).join('')}</div><div class="section-title">02 &nbsp; CONFIGURAÇÃO DOS SERVIÇOS</div>${configuration()}<div class="section-title blue">03 &nbsp; INDICADORES DE SAÚDE BUCAL</div><div class="team-label"><span>Equipe: ${esc(current.equipe||'Todas as equipes')}</span><span>A seleção de equipe afeta somente esta seção.</span></div>${legend(['#0070C0','#A6CEE3','#A67C00'],['Numerador','Denominador','Resultado (%)'])}${indicatorNames.map((_,i)=>indicator('B'+(i+1),i)).join('')}<div class="sheet-note">${esc(text('geral','periodo'))} Resultados e conceitos reproduzidos do modelo; não são médias simples dos percentuais mensais.</div>${footer()}`;
  const second=`${header(2,'Serviços especializados')}${context()}<div class="section-title">04 &nbsp; CENTROS DE ESPECIALIDADES ODONTOLÓGICAS</div>${ceo()}<div class="section-title gold">05 &nbsp; LABORATÓRIO REGIONAL DE PRÓTESE DENTÁRIA</div>${present('LRPD')?`<div class="service-meta"><span>Faixa cadastrada: ${esc(text('lrpd','faixa'))}</span><span>Produção no período: <b>${fmt(get('lrpd','total')?.Valor)}</b></span></div><div class="monthly-plot">${monthly('lrpdMensal','#A67C00',true)}</div><div class="sheet-note">Produção consolidada. Os limites seguem a faixa cadastrada; na 4ª faixa, 150 é referência de planejamento e não um limite superior oficial.</div>`:'<div class="absence">Município sem o serviço</div>'}<div class="section-title green">06 &nbsp; SERVIÇO DE ESPECIALIDADES EM SAÚDE BUCAL</div>${present('SESB')?`<div class="service-meta"><span>Produção consolidada mensal</span></div><div class="monthly-plot">${monthly('sesbMensal','#39887D')}</div><div class="sheet-note">Identificação pelo histórico de custeio federal até o fim do período selecionado.</div>`:'<div class="absence">Município sem o serviço</div>'}${footer()}`;
  $('document').innerHTML=`<article class="sheet" aria-label="Folha 1">${first}</article><article class="sheet" aria-label="Folha 2">${second}</article>`;
  requestAnimationFrame(checkOverflow);
}
function checkOverflow(){let bad=false;for(const sheet of document.querySelectorAll('.sheet')){const footer=sheet.querySelector('.sheet-footer'),boundary=footer.getBoundingClientRect().top;for(const el of sheet.children)if(el!==footer&&el.getBoundingClientRect().bottom>boundary-2)bad=true;const identities=sheet.querySelector('.ceo-identities');if(identities&&identities.scrollHeight>identities.clientHeight+1)bad=true;sheet.classList.toggle('overflow-warning',bad);}if(bad){$('status').textContent='O conteúdo excedeu a área A4. Reduza o conteúdo ou ajuste a diagramação antes de imprimir; nenhum dado deve ser cortado.';$('status').classList.add('error');$('print').disabled=true;}else $('status').classList.remove('error');return !bad;}
async function decodeBase(input){
  if(input?.encoding==='gzip-base64'){
    if(typeof DecompressionStream==='undefined')throw new Error('Atualize o navegador para carregar a base compactada.');
    const bytes=Uint8Array.from(atob(input.payload),c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    input=await new Response(stream).json();
  }
  return validate(input);
}
async function load(){try{const response=await fetch('dados.json',{cache:'no-cache'});if(!response.ok)throw new Error('Não foi possível carregar dados.json.');base=await decodeBase(await response.json());populate();}catch(e){$('status').textContent=e.message;$('status').classList.add('error');$('empty').hidden=false;}}
for(const id of ['municipio','ano','quadrimestre','equipe'])$(id).addEventListener('change',()=>populate(id));
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{const form=b.dataset.view==='form';$('form-view').hidden=!form;$('panel-view').hidden=form;document.querySelectorAll('[data-view]').forEach(x=>x.classList.toggle('active',x===b));}));
$('print').addEventListener('click',()=>{if(current&&!demonstrating&&checkOverflow())window.print();});
$('import').addEventListener('change',async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>40*1024*1024)throw new Error('Arquivo maior que 40 MB.');const data=await file.text();base=await decodeBase(file.name.toLowerCase().endsWith('.csv')?parseCSV(data):JSON.parse(data));demonstrating=false;populate();}catch(err){$('status').textContent=err.message;$('status').classList.add('error');}finally{e.target.value='';}});
$('download-data').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(base,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='dados.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('demo').addEventListener('click',()=>{if(!confirm('Abrir um exemplo com dados fictícios? Ele serve somente para conferir a diagramação.'))return;demonstrating=true;base=demoData();populate();});
function demoData(){const rows=[];const add=(Secao,Item,rest={})=>rows.push({Secao,Item,...rest});for(const [k,v]of Object.entries({competencia:'ago/2026',cobertura:'Referência ilustrativa',populacao:'Dados fictícios',financeira:'Referência financeira ilustrativa',periodo:'Exemplo de quadrimestre completo.'}))add('geral',k,{Texto:v});for(const s of ['CEO','LRPD','SESB'])add('presenca',s,{Valor:1});for(const s of ['eSF','eAP','eSB 40h','eSB 20h / 30h','UOM'])for(const t of ['Credenciadas','Homologadas','Pagas'])add('estrutura',s+'|'+t,{Texto:'5'});for(const s of ['40h — Modalidade I','40h — Modalidade II','20h semanais','30h semanais','Mod. I — Quilombolas/Assentados','Mod. II — Quilombolas/Assentados'])add('detalhe',s,{Texto:'0'});for(let i=1;i<=6;i++){for(let m=0;m<5;m++)add('indicador','B'+i,{Mes:m===4?'Consolidado':['mai/2026','jun/2026','jul/2026','ago/2026'][m],Ordem:m,Numerador:m===4?'1.000':String(200+m*20),Denominador:'2.000',Resultado:'12,50%',Conceito:'Exemplo'});add('nota','B'+i,{Texto:'—'});}add('cadastroCEO','0000000',{Texto:'Estabelecimento ilustrativo',Conceito:'Tipo II',Mes:'Não'});ceoCodes.forEach(c=>{add('ceo',c,{Valor:440,Denominador:400,Resultado:1.1});for(let i=1;i<=4;i++)add('ceoMensal',c,{Ordem:i,Valor:110});});add('lrpd','faixa',{Texto:'81 a 120 próteses/mês'});add('lrpd','inferior',{Valor:81});add('lrpd','superior',{Valor:120});add('lrpd','total',{Valor:350});for(let i=1;i<=4;i++){add('lrpdMensal','producao',{Ordem:i,Valor:50+i*15});add('sesbMensal','producao',{Ordem:i,Valor:200+i*100});}return{schemaVersion:1,updatedAt:new Date().toISOString(),records:[{ibge:'270000',municipio:'MUNICÍPIO ILUSTRATIVO',ano:2026,quadrimestre:2,equipe:'',rows}]};}
load();




