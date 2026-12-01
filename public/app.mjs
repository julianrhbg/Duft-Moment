import {stageModel} from './diffuser.mjs';
import {chooseAdaptive,nextQuestion,isMorning,sceneFor} from './engine.mjs';
import {groups,activities,intensities,sourceFallback} from './meta.mjs';
import {el,btn,icon,toast,api} from './ui.mjs';
import {openAdmin} from './admin.mjs';

const main=document.querySelector('#main');
const menu=document.querySelector('#menu');
const menuButton=document.querySelector('#menu-button');
const dialog=document.querySelector('#info-dialog');
let config,sources=sourceFallback,version=0,answers={},step=0,run=0,busy=false,controller;
let manualTime='',lastScene='',motionPaused=false,view='quiz';
let activeQuestion=null,questionTrail=[],alternativeIndex=0;
const infoButton=document.querySelector('#info-button');
function motionReduced(){return motionPaused||config?.settings.motion===false||matchMedia('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData===true;}
// The optional demo stays in the project, but has no visitor-facing entry point.
infoButton.addEventListener('click',showSources);

function now(){const d=new Date();if(manualTime){const[h,m]=manualTime.split(':').map(Number);d.setHours(h,m,0,0);}return d;}
function updateMotion(){const reduced=motionReduced();document.body.classList.toggle('motion-off',reduced);}
function closeMenu(){if(menu.open)menu.close();menuButton.setAttribute('aria-expanded','false');}
menu.addEventListener('close',()=>menuButton.setAttribute('aria-expanded','false'));
function showMenu(){
 if(menu.open)return closeMenu();
 menu.replaceChildren(
  el('div',{class:'menu-top'},el('span',{},'Menü'),btn('×',closeMenu,'icon-button',{'aria-label':'Menü schließen'})),
  btn('Neu beginnen',()=>home(),'menu-item'),
  btn('Anwendung & Quellen',()=>{closeMenu();showSources();},'menu-item'),
  btn(motionPaused?'Bewegung erlauben':'Bewegung pausieren',()=>{motionPaused=!motionPaused;updateMotion();closeMenu();},'menu-item'),
  el('details',{class:'clock-settings'},el('summary',{},'Uhrzeit anpassen'),
   el('label',{},'Uhrzeit für diesen Besuch',el('input',{type:'time',value:manualTime||now().toTimeString().slice(0,5),'aria-label':'Manuelle Uhrzeit',onchange:e=>{manualTime=e.target.value;clockChanged();}})),
   btn('Gerätezeit verwenden',()=>{manualTime='';clockChanged();closeMenu();},'text-button')),
  btn('Verwaltung',()=>{closeMenu();admin();},'menu-item'));
 menuButton.setAttribute('aria-expanded','true');menu.showModal();
}
menuButton.addEventListener('click',showMenu);
menu.addEventListener('click',e=>{if(e.target===menu){const r=menu.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeMenu();}});
document.querySelector('#home').addEventListener('click',()=>home());
document.querySelector('#close-dialog').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});

async function refresh(signal){
 const data=await api('/api/config',{signal,headers:version?{'If-None-Match':`"${version}"`}:{}});
 if(!data.unchanged){config=data.config;version=data.version;sources=data.sources;document.querySelector('#brand').textContent=config.settings.title;document.title=`${config.settings.title} — Duft finden`;updateMotion();}
 return config;
}
function focusMain(){requestAnimationFrame(()=>{if(document.querySelector('#opening:not([hidden])'))return;main.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});});}
let disposeModel=()=>{};
function mount(node,count=0){disposeModel();main.replaceChildren(node);const stage=node.querySelector('.light-body');if(stage)disposeModel=stageModel(stage,count,motionReduced);document.body.dataset.view=view;focusMain();}
function atmosphere(){
 const scene=sceneFor(config,now());lastScene=scene.id;
 return el('aside',{class:'atmosphere','aria-hidden':'true','data-time':scene.time},
  el('div',{class:'light-body'},el('div',{class:'lens-surface'},
   config.settings.images&&scene.id?el('img',{src:`/assets/${scene.id}.svg`,alt:'',width:1400,height:1800,decoding:'async',fetchpriority:'high',onerror:e=>e.currentTarget.remove()}):null),
   el('div',{class:'lens-rim'})),el('div',{class:'cast-shadow'}));
}
function layout(copy,cls){return el('div',{class:`composition ${cls} enter`},copy,atmosphere());}
function questionTitle(){return config.settings.tagline==='Was braucht dein Dazwischen?'?'Was hast du vor?':config.settings.tagline;}
function home(push=true){
 run++;controller?.abort();busy=false;step=0;answers={};questionTrail=[];activeQuestion=null;alternativeIndex=0;view='quiz';closeMenu();if(dialog.open)dialog.close();
 main.removeAttribute('aria-busy');if(push)history.replaceState({run,step:0},'','/');if(config)renderQuiz();
}
function flowState(){return {run,step,answers:{...answers},questionTrail:questionTrail.map(a=>({...a})),alternativeIndex};}
function forward(){step++;history.pushState(flowState(),'','/');renderQuiz();}
async function setActivity(activity){
 if(busy)return;const id=run;answers={activity,group:'any'};questionTrail=[];alternativeIndex=0;controller?.abort();controller=new AbortController();busy=true;
 main.setAttribute('aria-busy','true');main.querySelectorAll('.choice').forEach(b=>b.disabled=true);
 const error=main.querySelector('.flow-error');if(error)error.textContent='';
 const progressLabel=main.querySelector('.progress');if(progressLabel)progressLabel.setAttribute('aria-busy','true');
 try{await (version?refresh(controller.signal):startup);if(id===run)forward();}
 catch(e){if(e.name!=='AbortError'&&id===run){if(error)error.textContent='Der aktuelle Bestand ist nicht erreichbar. Bitte erneut versuchen.';if(progressLabel){progressLabel.textContent='Frage 1';progressLabel.removeAttribute('aria-busy');}}}
 finally{if(id===run){busy=false;main.removeAttribute('aria-busy');main.querySelectorAll('.choice').forEach(b=>b.disabled=false);}}
}
function stages(){return ['activity','intensity','character','note'];}
function setAfter(value){if(busy||!activeQuestion)return;questionTrail.push({...answers});answers[activeQuestion.key]=value;if(activeQuestion.key==='group')answers.characterAnswered=true;activeQuestion=null;result();}
function back(){if(step<=0)return home();if(step>=2&&questionTrail.length){answers=questionTrail.pop();step=2+questionTrail.length;}else{step=Math.max(0,step-1);if(step===1){answers={activity:answers.activity,intensity:answers.intensity,group:'any'};questionTrail=[];}}activeQuestion=null;history.pushState(flowState(),'','/');renderQuiz();}
function progress(){return el('div',{class:'flow-nav'},step>0?btn(el('span',{html:icon('back')}),back,'back-button',{'aria-label':'Zurück'}):el('span',{'aria-hidden':'true'}),el('span',{class:'progress'},`Frage ${step+1}`));}
function selectChoice(name,detail,fn,selected=false){return btn([el('span',{class:'choice-copy'},el('span',{class:'choice-name'},name),detail?el('small',{},detail):null),el('span',{class:'selection-mark','aria-hidden':'true'})],fn,`choice${selected?' selected':''}`,{'aria-pressed':selected});}
function renderQuiz(){
 if(!config)return;
 if(answers.activity==='wake'&&!isMorning(now())){answers={};step=0;toast('Aufwachen ist von 06:00 bis vor 11:00 Uhr verfügbar. Bitte wähle neu.');}
 view='quiz';const copy=el('section',{class:'copy'},progress());
 if(step===0){
  copy.append(config.settings.tagline==='Was braucht dein Dazwischen?'?el('h1',{},'Was hast ',el('br'),'du vor?'):el('h1',{},questionTitle()));
  const choices=el('div',{class:'choices activity-choices','aria-label':'Tätigkeit'});
  for(const[key,a]of Object.entries(activities)){
   if(key==='wake'&&!isMorning(now()))continue;
   choices.append(selectChoice(a.name,key==='wake'?'Nur morgens':null,()=>setActivity(key),answers.activity===key));
  }copy.append(choices);
 }else if(step>=2&&nextQuestion(config,answers)){
  const q=activeQuestion=nextQuestion(config,answers);copy.append(el('h1',{},q.title));
  const choices=el('div',{class:'choices'});for(const [value,label]of q.options)choices.append(selectChoice(label,null,()=>setAfter(value)));copy.append(choices);
 }else{
  copy.append(el('h1',{},'Wie',el('br'),'intensiv?'));
  const choices=el('div',{class:'choices intensity-choices','aria-label':'Intensität'});
  for(const[key,name]of Object.entries(intensities))choices.append(selectChoice(name,config.settings.defaultIntensity===key?'Voreinstellung':null,()=>result(key),answers.intensity===key));
  copy.append(choices);
  if(config.device.review!=='verified')copy.append(el('p',{class:'dose-note'},'Noch keine Tropfenmengen: Die Dosierungsgrundlage ist ungeprüft.'));
 }
 copy.append(el('div',{class:'flow-error',role:'alert'}));mount(layout(copy,`quiz step-${step}`));
}
async function result(intensity=answers.intensity){
 if(busy)return;answers.intensity=intensity;const id=run;controller?.abort();controller=new AbortController();busy=true;
 main.setAttribute('aria-busy','true');const action=main.querySelector('.result-actions .primary');if(action)action.textContent='Wird geprüft …';
 main.querySelectorAll('.choice,.result-actions button').forEach(b=>b.disabled=true);
 const error=main.querySelector('.flow-error');if(error)error.textContent='';
 try{
  await refresh(controller.signal);if(id!==run)return;
  if(view==='quiz'&&nextQuestion(config,answers)){step=2+questionTrail.length;history.pushState(flowState(),'','/');renderQuiz();return;}
  
  if(view==='result')alternativeIndex++;else alternativeIndex=0;
  const selected=chooseAdaptive(config,answers,{date:now(),alternativeIndex});
  if(selected.resetMorning){answers={};step=0;renderQuiz();return;}
  if(selected.empty){view='result';mount(layout(el('section',{class:'copy'},el('h1',{},'Gerade kein passender Duft.'),el('p',{class:'empty-detail'},selected.reason),btn('Auswahl ändern',()=>edit(0),'primary')),'empty'));return;}
  step=stages().length;view='result';history.pushState(flowState(),'','/');renderResult(selected,true);
 }catch(e){
  if(e.name!=='AbortError'&&id===run){const message='Der aktuelle Bestand ist nicht erreichbar. Bitte erneut versuchen.';if(error)error.textContent=message;else toast(message);if(action)action.textContent='Andere Mischung';}
 }finally{if(id===run){busy=false;main.removeAttribute('aria-busy');main.querySelectorAll('.choice,.result-actions button').forEach(b=>{if(b.dataset.only==='true')return;b.disabled=false;});}}
}
function edit(target=0){controller?.abort();busy=false;main.removeAttribute('aria-busy');if(dialog.open)dialog.close();step=target;history.pushState(flowState(),'','/');renderQuiz();}
function showSelection(){
 const choices=el('div',{class:'edit-choices'},selectChoice(activities[answers.activity].name,'Tätigkeit',()=>edit(0)));
 choices.append(selectChoice(intensities[answers.intensity],'Intensität',()=>{answers={activity:answers.activity,group:'any'};questionTrail=[];edit(1);}));
 choices.append(selectChoice('Duftwünsche ändern','',()=>{answers={activity:answers.activity,intensity:answers.intensity,group:'any'};questionTrail=[];activeQuestion=nextQuestion(config,answers);edit(activeQuestion?2:1);}));
 const box=document.querySelector('#dialog-content');box.replaceChildren(el('h2',{id:'dialog-title'},'Auswahl ändern'),choices);dialog.showModal();
}
function showNewOils(){
 const box=document.querySelector('#dialog-content');box.replaceChildren(el('h2',{id:'dialog-title'},'Neue Öle'));
 const ids=['on-guard','eucalyptus','valerian','holiday-peace'];
 for(const id of ids){const oil=config?.oils.find(o=>o.id===id);if(!oil)continue;
  const status=!oil.available?'Gerade leer':oil.excluded?'Vorübergehend ausgeschlossen':oil.review==='verified'?'Im Bestand':oil.review==='declared'?'Duftidee · Variante noch abgleichen':'Noch nicht freigegeben';
  box.append(el('p',{class:'new-oil'},el('strong',{},oil.name),el('span',{},oil.profile),el('small',{},status)));
 }
 const serenity=config?.oils.find(o=>o.id==='serenity');if(serenity?.available&&!serenity.excluded)box.append(el('p',{},'Serenity ist wieder da.'));
 box.append(el('p',{class:'help'},'Bei ungeklärter regionaler Diffuseranwendung bleiben es Verhältnisse, keine Tropfenangaben. Die Quellen findest du unter Info.'));
 if(!dialog.open)dialog.showModal();
}
function renderResult(selected,reveal=false){
 const previous=reveal&&!motionReduced()?main.querySelector('.copy'):null;
 const rect=previous?.getBoundingClientRect?.();
 const ghost=rect&&previous.cloneNode&&previous.animate?previous.cloneNode(true):null;
 const r=selected.recipe,dosed=!!selected.parts;
 const copy=el('section',{class:'copy'},el('h1',{},r.name));
 const parts=el('dl',{class:'recipe-parts','aria-label':dosed?'Geprüfte Tropfenmengen':'Mischungsverhältnis, keine Dosierung'});
 for(const p of selected.parts||r.parts){const oil=config.oils.find(o=>o.id===p.oil);parts.append(el('div',{class:'part'},el('dt',{class:'part-name'},oil.name),el('dd',{class:'part-amount'},dosed?p.drops:p.ratio,el('span',{},dosed?'Tropfen':p.ratio===1?'Teil':'Teile'))));}
 copy.append(parts);if(dosed)copy.append(el('p',{class:'dose-total'},'Insgesamt '+selected.parts.reduce((sum,p)=>sum+p.drops,0)+' Tropfen'));copy.append(el('p',{class:'scent-description'},r.description));
 if(!dosed)copy.append(el('div',{class:'recipe-note'},el('strong',{},'Verhältnis, keine Tropfenangabe.'),el('span',{},'Produkt- oder Geräteprüfung steht aus.'),btn('Details',()=>showSources(),'inline-link',{'aria-label':'Hinweise zur ungeprüften Dosierung'})));
 else copy.append(el('p',{class:'recipe-note'},'Wasser nur bis zur MAX-Markierung.',btn('Anwendung',()=>showSources(),'inline-link')));
 if(selected.fallback)copy.append(el('p',{class:'notice fallback'},'Alternative: Die Duftrichtung passt, die Tätigkeit ist diesem Rezept nicht ausdrücklich zugeordnet.'));
 const again=btn('Andere Mischung',()=>result(),'primary');
 
 copy.append(el('div',{class:'result-actions'},selected.alternatives?again:null,btn('Auswahl ändern',showSelection,'text-button')));

 copy.append(el('div',{class:'flow-error',role:'alert'}));mount(layout(copy,'result'),selected.parts?.reduce((sum,p)=>sum+p.drops,0)||0);
 if(ghost){
  ghost.inert=true;ghost.setAttribute('aria-hidden','true');ghost.classList.add('water-ghost');
  Object.assign(ghost.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px'});
  document.body.append(ghost);
  const out=ghost.animate([{opacity:.92,filter:'blur(0px)'},{opacity:0,filter:'blur(6px)',transform:'translateY(-5px)'}],{duration:245,easing:'ease-out',fill:'forwards'});
  out.finished.then(()=>ghost.remove(),()=>ghost.remove());
  copy.classList.add('water-reveal');
 }
 
}
function showSources(){
 const box=document.querySelector('#dialog-content');box.replaceChildren(
  el('h2',{id:'dialog-title'},'Anwendung & Quellen'),
  el('p',{},'Eigene redaktionelle Duftideen. Keine belegte Wirkung auf Schlaf, Konzentration oder Gesundheit.'),
  el('details',{class:'info-detail'},el('summary',{},'Prüfstand & Dosierung'),
   el('p',{},'Die Produkt- und Geräteangaben wurden aus der bisherigen Installation übernommen. Freigaben sind dokumentierte Verwaltungsentscheidungen, keine allgemeine Sicherheitsgarantie. Beachte konkrete Produktvarianten und regionale Unterschiede.'),
   el('p',{},'Nur bei dokumentierter Produkt- und Gerätegrundlage werden Tropfen angezeigt, sonst Verhältnisse. Ein Teil bedeutet nicht ein Tropfen. Die Stufen 2, 3 und 4 und die Grenze von 4 Tropfen sind interne Rezeptregeln, keine Herstellerhöchstmenge. Die Lucy-Anleitung nennt 2–3 Tropfen zum Einstieg; bei einem neuen Duft zurückhaltend beginnen.')),
  el('details',{class:'info-detail'},el('summary',{},'Vor der Anwendung'),
   el('p',{},'Beachte die Anleitung deines Geräts und das Etikett der konkreten Ölflasche. Nicht einnehmen und nicht als Hautanleitung verwenden. Bei empfindlichen Personen, Kindern, Schwangerschaft oder Tieren im Raum vorher fachlichen Rat einholen; bei Beschwerden die Anwendung beenden. Duft ersetzt kein Lüften.')),
  el('h3',{},'Ausgangsquellen'));
 for(const s of sources)box.append(el('a',{class:'source',href:s.url,target:'_blank',rel:'noopener noreferrer'},s.title,el('small',{},s.kind)));
 const reviewed=[...(config?.oils??[]).filter(o=>o.review==='verified').map(o=>({name:o.name,url:o.source,date:o.reviewedAt})),...(config?.device?.review==='verified'?[{name:config.device.name,url:config.device.source,date:config.device.reviewedAt}]:[])];
 if(reviewed.length){box.append(el('h3',{},'Dokumentierte Prüfungen'));for(const p of reviewed)box.append(el('a',{class:'source',href:p.url,target:'_blank',rel:'noopener noreferrer'},p.name,el('small',{},`Prüfdatum laut Verwaltung: ${p.date}`)));}
 box.append(el('details',{class:'info-detail'},el('summary',{},'Projekt & Darstellung'),el('p',{},'Keine offizielle Partnerschaft oder Freigabe durch doTERRA oder Stadler Form. Die saisonalen Landschaften sind eigene Illustrationen, keine Wetterdaten. Keine externen Medienanfragen und keine Standortabfrage. Quizantworten werden nicht dauerhaft gespeichert.')));
 if(!dialog.open)dialog.showModal();
}
async function admin(){
 disposeModel();
 run++;controller?.abort();answers={};view='admin';busy=false;main.removeAttribute('aria-busy');const adminRun=run;
 history.pushState({view:'admin'},'','#verwaltung');document.body.dataset.view='admin';
 await openAdmin(main,{onHome:home,isActive:()=>view==='admin'&&run===adminRun,onSaved:async()=>{version=0;await refresh();}});
}
function clockChanged(){
 if(!config)return;
 if(answers.activity==='wake'&&!isMorning(now())){controller?.abort();run++;busy=false;main.removeAttribute('aria-busy');answers={};step=0;history.replaceState({run,step},'','/');renderQuiz();toast('Es ist nicht mehr Morgen. Bitte wähle deine Tätigkeit neu.');}
 else if(view==='quiz')renderQuiz();else if(view==='result'){const scene=main.querySelector('.atmosphere');if(scene){const next=atmosphere();disposeModel();scene.replaceWith(next);disposeModel=stageModel(next.querySelector('.light-body'),0,motionReduced);}}
}
window.addEventListener('popstate',e=>{closeMenu();if(e.state?.overlay==='info'||location.hash==='#info'){showSources();return;}controller?.abort();busy=false;main.removeAttribute('aria-busy');if(dialog.open)dialog.close();if(location.hash==='#verwaltung')return admin();if(e.state?.run===run&&Number.isInteger(e.state.step)&&e.state.step>=0&&e.state.step<=stages().length&&(e.state.step===0||e.state.answers?.activity)){step=e.state.step;answers={...(e.state.answers||{})};questionTrail=(e.state.questionTrail||[]).map(a=>({...a}));activeQuestion=null;alternativeIndex=e.state.alternativeIndex||0;if(step===stages().length){view='result';const selected=chooseAdaptive(config,answers,{date:now(),alternativeIndex});if(selected.recipe)renderResult(selected);else home(false);}else renderQuiz();}else home(false);});
window.addEventListener('pageshow',e=>{if(e.persisted)home();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)clockChanged();});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',updateMotion);
setInterval(()=>{if(!config)return;if(answers.activity==='wake'&&!isMorning(now()))clockChanged();else if(view!=='admin'&&sceneFor(config,now()).id!==lastScene)clockChanged();},30000);
const startup=refresh();
for(const button of main.querySelectorAll('[data-start-activity]'))button.addEventListener('click',()=>setActivity(button.getAttribute('data-start-activity')));
try{const initialRun=run,startOnInfo=location.hash==='#info';await startup;if(location.hash==='#verwaltung')await admin();else if(run===initialRun&&!busy&&!answers.activity){home(true);if(startOnInfo)showSources();}}
catch{mount(el('section',{class:'login'},el('h1',{},'Bestand nicht erreichbar.'),el('p',{class:'error-box'},'Bitte versuche es erneut. Ohne aktuellen Bestand geben wir keine Empfehlung aus.'),btn('Erneut versuchen',()=>location.reload(),'primary')));}
