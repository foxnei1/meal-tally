const $ = s=>document.querySelector(s)
const types=[
  {id:'aegean',name:'Aegean',type:'Fraunces + DM Sans', desc:'Coastal blue, soft shapes and a hand-drawn horizon.', colors:['143961','145EB0','C3E5FA','FFFEFA','F6BC49']},
  {id:'cove',name:'Cove',type:'Manrope', desc:'Deep blue, crisp numbers and compact meal lists.', colors:['052C47','005A81','93DDF1','F5F9FC','F9D681']},
  {id:'limone',name:'Limone',type:'Newsreader + DM Sans', desc:'Linen, lemon yellow and cobalt painted tiles.', colors:['193869','244798','CEDFF2','FFF9EB','F1C043']}
]
const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const titles=['Lentil + feta salad','Banana oat parfait','Greek chicken']
const photos=['assets/lentil-salad.png','assets/banana-parfait.png','assets/greek-chicken.png']
const times=['Meal 1','Snack','Dinner']
const dinners=['Lemon chicken','Pepper sirloin','Greek chicken','Salmon + greens','Garlic shrimp','Oregano chicken','Sirloin + chickpeas']
const modes=['Today','Week','Schedule','Styles']
const sample=()=>({A:{...previews.A.initial},B:{...previews.B.initial}})
let schedules=sample(), member='A', mode=location.hash==='#schedule'?2:0, selected=types.findIndex(t=>t.id==='cove'), note=''
let last={A:{fast:1,feast:6},B:{fast:1,feast:6}}
const fmt=n=>n.toLocaleString('en-US')
const cur=()=>schedules[member]
function localTime(value){
 const [h,m]=value.split(':').map(Number)
 return (h%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(h%24<12?' AM':' PM')
}
const rangeLabel=start=>localTime(start)+' – '+localTime(windows[start].end)
const timing=()=>cur().daily_18_6?'18:6 · '+rangeLabel(cur().window_start):'Flexible meal times'
const mealLabel=i=>times[i]+(cur().daily_18_6?' · '+localTime(windows[cur().window_start].times[i]):'')
const whatDay=(s,i)=>s.fast===i?'Fast':s.feast===i?'Feast':s.refeed===i?'Refeed':'Standard'
function info(m=member){
 const s=schedules[m],person=previews[m], [days,k]=person.schedules[[s.fast,s.feast,s.refeed].join(',')]
 return {days, ...person.details[k]}
}
const paths={
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l4 2.5"/>',
 Today:'<path d="M3 12a9 9 0 0 0 18 0ZM6 20h12M5 5l1.5 1.5M12 2v2M19 5l-1.5 1.5"/><path d="M7.6 12a4.4 4.4 0 0 1 8.8 0"/>',
 Week:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1"/>',
 Schedule:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
 down:'<path d="m6 9 6 6 6-6"/>',right:'<path d="m9 5 7 7-7 7"/>',arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>', reset:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
 fast:'<path d="M20.8 14A9 9 0 1 1 10 3.2 8 8 0 0 0 20.8 14Z"/>',
 feast:'<path d="M3 17h18M2 20h20M4 17a8 8 0 0 1 16 0M12 9V6m-2 0h4M5 4l1 1m13-1-1 1"/>',
 refeed:'<path d="M13 2 4 14h7l-1 8 10-12h-8Z"/>',
 group:'<circle cx="9" cy="8" r="3.4"/><path d="M2 20v-1a7 7 0 0 1 14 0v1M16 5a3 3 0 0 1 0 6m1 2a6 6 0 0 1 5 6v1"/>',
 check:'<path d="m5 12 4 4L19 6"/>'
}
const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[k]}</svg>`
const mark=`<svg width="36" height="34" viewBox="0 0 36 34" aria-hidden="true"><circle cx="18" cy="11" r="8" fill="#F5B838"/><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2 15q4-3 8 0t8 0 8 0 8 0" stroke="#fff" stroke-width="6"/><path d="M2 15q4-3 8 0t8 0 8 0 8 0M3 20q4-3 8 0t8 0 8 0 6 0M5 24q13 14 26 0M13 31h10"/></g></svg>`
const sea=`<svg class="sea" viewBox="0 0 360 186" preserveAspectRatio="none" aria-hidden="true">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#C5E7FC"/><stop offset="1" stop-color="#F9FAEC"/></linearGradient>
<g id="home"><path d="M0 4 15 0 26 4v20H0Z" fill="#AAC9E2"/><path d="M0 4h17v20H0z" fill="#FFFEF9"/><path d="M5 24V14q3-5 6 0v10" fill="#185EA2"/><path d="M19 10h4v6h-4z" fill="#266AB3"/></g>
<g id="tree"><path d="M0 3q-1-1 0-6" stroke="#314C61" stroke-width="1.8"/><path d="M0 0q-7-3 0-29Q7-5 0 0" fill="#376869"/></g></defs>
<path fill="url(#sky)" d="M0 0h360v186H0z"/>
<circle cx="230" cy="85" r="20" fill="#FFC450"/>
<path fill="#FFFDF6" opacity=".9" d="M111 65q11-5 17-3 17-13 35 1l12 2ZM230 50q8-5 16-3 18-11 29 1l15 2Z"/>
<path d="M0 143q17-10 34-5t39-1q24-7 46 1l14 6M130 144l50-13 19 1 18-7 14 4 20-3 32 18" fill="#9BC6E6"/>
<path d="M0 144h360v43H0z" fill="#4FAAD8"/><path d="M0 157q56-9 124 0t129 1l107 13v16H0" fill="#2588C7"/>
<path d="M0 172q35-12 111-4t155 2l94 7v10H0" fill="#1966B4"/>
<path d="M5 151h30m10 0h27m25-3h51m-29 12h42m-95 4h24m-80 12h50m87-1h20m56-24h35m-42 10h64M180 183h54m-74-33h16m-82 20h25" stroke="#F2FBFC" opacity=".8" stroke-linecap="round" stroke-width="1.4"/>
<path d="M199 123v29" stroke="#284F72"/><path d="M197 125l-15 25h15zm4 6v19h10Z" fill="#FFFDF1"/><path d="M180 152h34l-6 5h-24Z" fill="#153F71"/>
<path d="M219 143q28-11 47-28l20-6 18-27 40 8 16-13v99l-38-9-17-13-21 1-12-8Z" fill="#D6C2A1"/>
<path d="M226 143l27-6 19 4 13-15 49-29 26 2v67l-31-10-39-5-28-5Z" fill="#739486"/>
<use href="#tree" x="318" y="98"/><use href="#tree" x="346" y="85"/><use href="#tree" x="294" y="114"/>
<path d="M302 116V84l6-3 6 3v32Z" fill="#fff"/><path d="M301 85q7-19 14 0" fill="#246DB1"/>
<use href="#home" x="335" y="80"/><use href="#home" x="320" y="92"/>
<use href="#home" x="288" y="102"/><use href="#home" x="269" y="111"/>
<path d="M313 138V99h24l12 7v32Z" fill="#BDDBEE"/><path d="M311 136V98h26v38Z" fill="#FFFDF2"/>
<path d="M310 99c0-26 28-26 28 0Z" fill="#105AB0"/><path d="M312 98q2-16 13-18-8 6-8 18" fill="#4188CA"/>
<path d="M324 82V72m-4 4h8" stroke="#245FA3" stroke-width="1.6"/>
<path d="M319 136v-19q5-9 10 0v19" fill="#245699"/>
<use href="#home" x="299" y="120"/><use href="#home" x="251" y="119"/>
<use href="#tree" x="279" y="139"/><use href="#tree" x="341" y="142"/>
<path d="M288 168q10-19 31-16l18-10 23-3v48h-96Z" fill="#264D60"/>
<path d="M277 170h14v-6h12v-5h12v-6h11v-4h12" fill="none" stroke="#FFF9EC" stroke-width="3"/>
<path d="M169 86q4-1 9 4 1-6 8-7m-30 16q4 0 7 3 1-5 5-5" fill="none" stroke="#294E6B" stroke-width="1.4" stroke-linecap="round"/>
<path d="M0 182q105-6 173 0t187-5v10H0z" fill="#fffefa"/></svg>`
const citrus=`<svg class="citrus" viewBox="0 0 96 84" aria-hidden="true"><path d="M16 60Q36 6 82 13" fill="none" stroke="#184889" stroke-width="2.7"/><path d="M36 35Q5 27 5 6q28 0 31 29M48 23Q62 1 92 8 84 29 48 23m-2 1q-2-17-13-22-4 11 13 22M20 48Q26 22 2 26q2 18 18 22" fill="#215099"/><path d="M35 34 11 12m41 10L81 12M19 47 8 32" stroke="#f8ebd2" fill="none"/><path d="M48 30q14-7 23 1 16 11 8 28-5 7-10 11-6 7-18 7l-5 4-4-4Q24 72 26 55q2-15 15-21Z" fill="#F8C63F" stroke="#214687" stroke-width="1.9"/><path d="M39 68q-10-9-3-20" fill="none" stroke="#fff0a3" stroke-width="3" stroke-linecap="round"/><path d="M69 43l-1 2m5-1v2m-9 3-1 2m5 3v2" stroke="#ab7229" stroke-width="1.4"/></svg>`
const profiles=()=>`<button class="person" data-act="member" aria-label="Switch from Adult ${member} to Adult ${member==='A'?'B':'A'}"><b>${member}</b>Adult ${member}${icon('down')}</button>`
function brand(theme) {
 return `<header class="brand"><div>${theme===2?'':mark}Meal Tally</div>${profiles()}</header>`
}
const tabs=()=>`<nav class="tabs">${modes.slice(0,3).map((m,i)=>`<button data-act="go" data-i="${i}" aria-pressed="${mode===i}">${icon(m)}${m}</button>`).join('')}</nav>`
function nutrition(p){
 return `<div class="nutrients">${[[fmt(p.kcal),'Calories'],[p.protein+' g','Protein'],[p.fiber+' g','Fiber']].map(([n,a])=>`<div><b>${n}</b><span>${a}</span></div>`).join('')}</div>`
}
function plate(p,i,theme){
 const m=p.meals[i]
 return `<button class="meal" data-act="meal" data-i="${i}">
 <img alt="" src="${photos[i]}"><div class="mealtext"><span class="micro">${mealLabel(i)}</span><strong>${titles[i]}</strong></div><div class="kcals"><b>${m.kcal}</b> kcal</div>${icon("right")}</button>`
}
function portions(){
 return `<div class="split">${['A','B'].map(a=>`<div><b>${a}</b>${info(a).meals?.[2].items['Chicken breast']||'—'}</div>`).join('')}</div>`
}
function today(theme){
 let p=info(), type=whatDay(cur(),2), date='Tuesday, June 16'
 if(!p.meals) return brand(theme)+`<div class="inside empty">${theme===2?citrus:sea}<h2>${date}</h2><h3>${p.status==='fast'?'Fast day':'Review the menu'}</h3>
 <p>${p.status==='fast'?'No meals planned for Adult '+member+'. The other adult keeps their own schedule.':'The selected portions can’t meet a '+fmt(p.days[2])+' kcal target. Try a different meal or review the schedule.'}</p><button class="action" data-act="go" data-i="2">Edit schedule ${icon('arrow')}</button></div>`
 const badge=p.status==='approximate'?'Approximate':type+' day'
 if(theme===0) return `<div class="horizon">${sea}${brand(theme)}<div class="dateA"><span class="micro">JUNE 16 &nbsp; / &nbsp; ${badge}</span><h2>Tuesday</h2></div></div>
 ${nutrition(p)}
 <div class="content dayA">
 <button class="feature" data-act="meal" data-i="2">
 <div class="photo"><img src="${photos[2]}" alt="Greek chicken with quinoa, cucumber and feta"><span>${icon('group')}Dinner · ${info('A').meals && info('B').meals?'For two':'Solo'}</span></div>
 <div class="featureName"><h3>Greek chicken</h3>${icon('arrow')}</div>
 <div class="featFoot"><span>Cooked chicken</span>${portions()}</div>
 </button>
 <div class="earlier">${plate(p,0)}${plate(p,1)}</div>
 </div>`
 if(theme===1){
 const waves=Array.from({length:12},(_,i)=>`<path d="M-5 ${235+i*5} Q100 ${130+i*7} 204 ${207+i*5} T385 ${150+i*8}" />`).join('')
 let acc=0
 const ring=p.meals.map((meal,i)=>{let start=acc;acc+=meal.kcal/p.kcal*100
 return `<circle cx="65" cy="65" r="54" fill="none" pathLength="100" stroke="${['#FEFEFB','#85DBFC','#FFDA83'][i]}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${acc-start-4} 100" stroke-dashoffset="-${start}" transform="rotate(-85 65 65)"/>`}).join('')
 return `<div class="coveTop">${brand(theme)}
 <svg class="curves" width="100%" height="100%" viewBox="0 0 360 255" fill="none" stroke="#8FDCF8" opacity=".28" aria-hidden="true">${waves}</svg>
 <div class="cstats"><div><div class="micro">${date}</div><h2>${fmt(p.kcal)}<small> kcal</small></h2><div class="metric">${p.protein} g protein <i></i> ${p.fiber} g fiber</div></div>
 <div class="ring"><svg viewBox="0 0 130 130" role="img" aria-label="Energy share by meal">${ring}</svg><span><b>3</b> meals</span></div></div></div>
 <div class="content dayB"><div class="cHeading"><h3>Today's meals</h3><span>${badge}</span></div>
 ${p.meals.map((_,i)=>plate(p,i,theme)).join('')}
 <button data-act="go" data-i="1" class="action">View weekly targets ${icon('arrow')}</button></div>`
 }
 return `<div class="trim"></div>${brand(theme)}
 <div class="dayC"><div class="titleC"><span></span><span class="micro">${date}</span><span></span></div>
 <button class="dish" data-act="meal" data-i="2"><div class="dishpic"><img alt="Greek chicken bowl" src="${photos[2]}">${citrus}</div>
 <div class="micro">Dinner &nbsp; · &nbsp; ${p.meals[2].kcal} kcal</div><h2>Greek chicken</h2>
 <p>Quinoa, feta, cucumber &amp; oregano</p>
 <div class="portionLink">See portions ${icon('arrow')}</div></button>
 <div class="menuC">${[0,1].map(i=>`<button data-act="meal" data-i="${i}"><small>${times[i]}</small><span>${titles[i]}</span><i></i><b>${p.meals[i].kcal} kcal</b></button>`).join('')}</div>
 ${nutrition(p)}</div>`
}
function dailyWindow(){
 const s=cur(), start=s.window_start
 return `<section class="event daily"><div class="row"><div class="glyph">${icon('clock')}</div>
 <div><strong>Daily 18:6</strong>${s.daily_18_6?
 `<select aria-label="Daily eating window for Adult ${member}" data-act="window">${Object.keys(windows).map(t=>`<option value="${t}" ${start===t?'selected':''}>${rangeLabel(t)}</option>`).join('')}</select>`:
 '<small>Off · Flexible meal times</small>'}</div>
 <button class="switch" role="switch" aria-label="Daily 18:6 for Adult ${member}" aria-checked="${s.daily_18_6}" data-act="daily"><span></span></button>
 </div></section>`
}
function scheduleHint(){
 const s=cur()
 if(!s.daily_18_6)return s.fast<0?'Meal times are flexible every day.':names[s.fast]+' stays meal-free. Other days are flexible.'
 if(s.fast<0)return 'Every day, including feast and refeed days.'
 const w=windows[s.window_start]
 const prev=names[w.end==='24:00'?s.fast:(s.fast+6)%7].slice(0,3),next=names[(s.fast+1)%7].slice(0,3)
 return `Every eating day. ${w.gaps[s.fast]/60}h gap from ${prev} ${localTime(w.end)} to ${next} ${localTime(w.times[0])}.`
}
function weekdayPicker(kind){
 const k=cur()[kind], enabled=k!==-1, heading=kind==='fast'?'Fast day':'Feast day'
 return `<section class="event"><div class="row"><div class="glyph">${icon(kind)}</div><div><strong>${heading}</strong><small>${enabled?names[k]:'Off'}</small></div>
 <button class="switch" role="switch" aria-label="${heading} for Adult ${member}" aria-checked="${enabled}" data-act="toggle" data-kind="${kind}"><span></span></button></div>
 <div class="days" role="group" aria-label="${heading} weekday">${names.map((day,i)=>`<button data-act="day" data-kind="${kind}" data-i="${i}" ${enabled?'':'disabled'} aria-label="${day}" aria-pressed="${k===i}">${day.slice(0,2)}</button>`).join('')}</div></section>`
}
function pageTitle(title,theme){
 return `<div class="pageTitle"><span class="micro">June 14 – 20</span><h2>${title}</h2>${theme===2?citrus:''}</div>`
}
function strip(){
 const days=info().days
 return `<div class="bars">${days.map((v,i)=>`<div class="${whatDay(cur(),i)}"><span>${v}</span><i style="height:${v?v/3000*43:2}px"></i><b>${names[i].slice(0,2)}</b></div>`).join('')}</div>`
}
function schedule(theme){
 return brand(theme)+`<div class="inside schedule">${pageTitle('My schedule',theme)}
 <div class="profileTabs">${['A','B'].map(m=>`<button data-act="pick" aria-pressed="${member===m}" data-who="${m}">Adult ${m}</button>`).join('')}</div>
 ${dailyWindow()}${weekdayPicker("fast")}${weekdayPicker("feast")}
 <div class="refeed">${icon('refeed')}<label>Refeed day<select data-act="refeed" aria-label="Refeed day">${names.map((n,i)=>`<option ${cur().refeed===i?'selected':''} value="${i}">${n}</option>`).join('')}</select></label></div>
 <div class="notice ${note?'conflict':''}">${note||scheduleHint()}</div>
 <div class="micro">Daily targets &nbsp; / &nbsp; kcal</div>${strip()}</div>`
}
function week(theme){
 const p=info()
 return brand(theme)+`<div class="inside week">${pageTitle('This week',theme)}
 <div class="weeklabel"><strong>${fmt(p.days.reduce((a,b)=>a+b))} kcal</strong><span>${p.days.filter(Boolean).length} eating days</span></div>
 <div class="weekWindow">${icon('clock')} ${timing()}</div>${strip()}
 <div class="weekrows">${p.days.map((v,i)=>`<div class="wrow"><strong>${names[i].slice(0,3)}</strong><span>${v?dinners[i]:'No meals'}</span><b class="${whatDay(cur(),i)}">${whatDay(cur(),i)}</b></div>`).join('')}</div>
 <button class="action" data-act="go" data-i="2">Edit my schedule ${icon('Schedule')}</button></div>`
}
function system(theme){
 const dir=types[theme]
 return brand(theme)+`<div class="inside styles"><div class="micro">Type & color</div><h2>${dir.name}</h2><p>${dir.type}</p>
 <div class="samples">${dir.colors.map((hex,i)=>`<div><b style="background:#${hex}"></b><strong>${['Ink','Sea','Sky','Canvas','Sun'][i]}</strong><code>#${hex}</code></div>`).join('')}</div>
 <div class="micro">Meal row</div><div class="sampleRow">${info().meals?plate(info(),2):'No meal preview'}</div>
 <button class="action" data-act="go" data-i="2">Personal schedule ${icon('Schedule')}</button>
 <button class="secondary" data-act="go" data-i="0">Back to today ${icon('Today')}</button></div>`
}
function mealDialog(theme,i){
 const d=$('dialog')
 d.className=types[theme].id
 const a=info('A').meals?.[i].items, b=info('B').meals?.[i].items
 d.innerHTML=`<button class="close" aria-label="Close">${icon('close')}</button><img src="${photos[i]}" alt="">
 <div class="details"><div class="micro">Tuesday · ${mealLabel(i)}</div><h2 id="dialog-title">${titles[i]}</h2>
 <table><thead><tr><th>Ingredient</th><th>Adult A</th><th>Adult B</th></tr></thead>
 <tbody>${Object.keys(a||b).map(k=>`<tr><td>${k}</td><td>${a?.[k]||'—'}</td><td>${b?.[k]||'—'}</td></tr>`).join('')}</tbody></table>
 <p>${i===2?'Chicken and quinoa amounts are cooked weights.':i===0?'Lentil weights are cooked. Eggs and pitas are counted by piece.':'Oat weights are dry. Bananas are counted by piece.'}</p></div>`
 d.querySelector('button').onclick=()=>d.close()
 d.showModal()
}
function render(){
 const focus=document.activeElement, panel=focus?.closest('.study')?.dataset.id
 const token=focus?.dataset?.act?['act','i','kind','who'].filter(k=>focus.dataset[k]!=null).map(k=>'[data-'+k+'="'+focus.dataset[k]+'"]').join(''):''
 $('.modes').innerHTML=modes.map((m,i)=>`<button data-act="go" data-i="${i}" aria-pressed="${mode===i}">${m}</button>`).join('')
 $('.picker').innerHTML=types.map((t,i)=>`<button data-act="choose" data-i="${i}" aria-pressed="${selected===i}">${t.name}</button>`).join('')
 $('.board').innerHTML=types.map((t,i)=>`<section aria-label="${t.name}" data-id="${i}" class="study ${t.id} ${selected===i?'selected':''}">
 <div class="caption"><div><span>0${i+1}</span><h1>${t.name}</h1></div><div class="chips">${t.colors.map(h=>`<i style="background:#${h}"></i>`).join('')}</div></div>
 <div class="screen screen${mode}">${[today,week,schedule,system][mode](i)}${mode===0&&info().status==='approximate'?`<div class="difference">Approximate · ${info().kcal-info().days[2]} kcal over target</div>`:''}${tabs()}</div><p class="comment">${t.desc}</p></section>`).join('')
 if(token) $( (panel!=null?'.study[data-id="'+panel+'"] ':'')+token)?.focus({preventScroll:true})
}
function setDay(kind,day){
 const s=cur(), taken=Object.keys(s).find(k=>k!==kind&&s[k]===day)
 if(taken&&day>=0){
  note=names[day]+' is the '+taken+' day. Move it first or choose another day.'
  return
 }
 s[kind]=day
 if(day!==-1&&kind!=='refeed')last[member][kind]=day
}
function act(el){
 const {act,kind,who,i}=el.dataset
 const here=el.closest('.study')
 if(here)selected=+here.dataset.id
 note=''
 if(act==='go')mode=+i
 if(act==='choose')selected=+i
 if(act==='member')member=member==='A'?'B':'A'
 if(act==='pick')member=who
 if(act==='daily')cur().daily_18_6=!cur().daily_18_6
 if(act==='window')cur().window_start=el.value
 if(act==='meal')return mealDialog(selected,+i)
 if(act==='day')setDay(kind,+i)
 if(act==='refeed')setDay('refeed',+el.value)
 if(act==='toggle'){
   if(cur()[kind]!==-1)setDay(kind,-1)
   else{
    const d=last[member][kind]
    if(!Object.values(cur()).includes(d))setDay(kind,d)
    else{
     const free=names.findIndex((_,n)=>!Object.values(cur()).includes(n))
     setDay(kind,free)
     note=names[d]+' is taken. '+names[free]+' is selected. Pick any free day.'
    }
   }
 }
 render()
 $('#status').textContent=note||`Adult ${member}. ${timing()}. Fast ${names[cur().fast]||'off'}. Feast ${names[cur().feast]||'off'}. ${modes[mode]}.`
}
$('.mark').innerHTML=mark
$('#reset').innerHTML=icon('reset')+'Reset demo'
$('#reset').onclick=()=>{mode=0; member='A';schedules=sample();last={A:{fast:1,feast:6},B:{fast:1,feast:6}};note='';render()}
document.addEventListener('click',ev=>{
 const el=ev.target.closest('button[data-act]')
 if(el)act(el)
})
document.addEventListener('change',ev=>{if(ev.target.matches('select[data-act]'))act(ev.target)})
$('dialog').addEventListener('click',ev=>{if(ev.target===$('dialog'))$('dialog').close()})
render()
